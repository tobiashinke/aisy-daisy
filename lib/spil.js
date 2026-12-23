/* Fælles logik for API-ruterne.
 *
 * Her ligger den regel, hele serveropsætningen findes for: browseren beder om
 * et kast eller et træk, serveren regner det ud og skriver resultatet. Siden
 * regner aldrig selv — og kan derfor ikke slå om ved at genindlæse.
 */

const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const Engine = require('./engine.js');

// ------------------------------------------------------------------ database

// Klienten genbruges mellem kald, så forbindelsen til databasen er åben i
// forvejen. Funktionerne kører i Dublin (vercel.json), ved siden af databasen.
let klient = null;

function db() {
  if (klient) return klient;
  const url = process.env.SUPABASE_URL;
  const nøgle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !nøgle) {
    throw Object.assign(new Error('Databasen er ikke sat op.'), { status: 500 });
  }
  klient = createClient(url, nøgle, { auth: { persistSession: false } });
  return klient;
}

// ------------------------------------------------------------------ koder

// Uden I, l, O, 0 og 1 — så kan en kode læses højt uden misforståelser.
const BOGSTAVER = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function kode(længde) {
  const bytes = crypto.randomBytes(længde);
  let ud = '';
  for (let i = 0; i < længde; i++) ud += BOGSTAVER[bytes[i] % BOGSTAVER.length];
  return ud;
}

// Terningerne slås her, på serveren, med en rigtig tilfældighedskilde.
const terning = () => 1 + crypto.randomInt(6);

// ------------------------------------------------------------------ fejl

function fejl(status, besked) {
  return Object.assign(new Error(besked), { status });
}

// ------------------------------------------------------------------ hent

async function hentSpil(kodeStr, pladsKode) {
  const s = db();

  const { data: række, error } = await s
    .from('spil').select('*').eq('kode', kodeStr).maybeSingle();
  if (error) throw fejl(500, 'Kunne ikke hente spillet.');
  if (!række) throw fejl(404, 'Det spil findes ikke. Tjek linket.');

  let side = null;
  if (pladsKode) {
    const { data: plads } = await s
      .from('spil_pladser').select('plads')
      .eq('spil_id', række.id).eq('kode', pladsKode).maybeSingle();
    side = plads ? plads.plads : null;
  }
  return { række, side };
}

// Det, en browser må få at vide. Pladskoderne er ikke med.
function tilSvar(række, side) {
  return {
    kode: række.kode,
    seq: række.seq,
    game: række.tilstand,
    vinder: række.vinder,
    navne: { A: række.navn_a, B: række.navn_b },
    side,
  };
}

// ------------------------------------------------------------------ skriv

/* Henter spillet, lader `ændr` køre motoren på det, og skriver tilbage.
 * Skrivningen kræver, at seq stadig er den, vi læste — ellers har nogen
 * andet ændret spillet imens, og vi svarer med den nye tilstand i stedet
 * for at overskrive den. */
/* Gør begge noget i samme øjeblik, taber den ene kapløbet om at gemme. Så
 * læses spillet forfra, og handlingen udføres igen på den nye stilling. Før
 * blev den tabt uden et ord. */
async function ændreSpil(kodeStr, pladsKode, ændr, valg = {}) {
  for (let forsøg = 0; forsøg < 5; forsøg++) {
    const ud = await prøvÆndring(kodeStr, pladsKode, ændr, valg);
    if (ud) return ud;
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 40));
  }
  throw fejl(503, 'Der er travlt lige nu. Prøv igen.');
}

async function prøvÆndring(kodeStr, pladsKode, ændr, valg) {
  const s = db();
  const { række, side } = await hentSpil(kodeStr, pladsKode);

  if (!side) throw fejl(403, 'Det link giver ikke adgang til at flytte i dette spil.');
  // "Spil igen" er netop noget, man gør, NÅR spillet er slut
  if (række.vinder && !valg.ogsåEfterSlut) throw fejl(409, 'Spillet er slut.');

  const game = Engine.hydrate(række.tilstand, terning);
  if (game.lukket) throw fejl(409, 'Det spil er lukket.');
  // Opgøret om, hvem der begynder, hører ikke til nogens tur — begge slår.
  if (!valg.uansetTur && game.turn.player !== side) throw fejl(409, 'Det er ikke din tur.');

  const hændelse = ændr(game, side);
  // Afgøres opgøret, begynder spillet forfra hos vinderen. Intet er sket
  // på brættet endnu, så en frisk tilstand er den enkleste og sikreste vej.
  const ny = (hændelse && hændelse.erstat) || game;
  if (ny !== game && game.reaktion) ny.reaktion = game.reaktion;   // en emoji skal overleve et nyt spil

  const nySeq = række.seq + 1;
  const { data: opdateret, error } = await s
    .from('spil')
    .update({
      tilstand: Engine.dehydrate(ny),
      vinder: ny.winner || null,
      seq: nySeq,
      'rørt': new Date().toISOString(),
    })
    .eq('id', række.id)
    .eq('seq', række.seq)
    .select()
    .maybeSingle();

  if (error) throw fejl(500, 'Kunne ikke gemme trækket.');
  if (!opdateret) return null;      // nogen nåede det først

  if (hændelse) {
    await s.from('haendelser').insert({
      spil_id: række.id, seq: nySeq, slags: hændelse.slags,
      spiller: side, data: hændelse.data || {},
    });
  }
  return tilSvar(opdateret, side);
}

// ------------------------------------------------------------------ opret

/* Den, der opretter spillet, tager plads A. Plads B står ledig, indtil
 * nogen bruger koden. Opretteren får aldrig modstanderens pladskode at se —
 * den udleveres først, når modstanderen selv melder sig. */
async function opretSpil({ navn } = {}) {
  const s = db();
  const game = Engine.createGame({ starts: 'A', rng: terning });
  // Hvem der begynder, afgøres af et opgør mellem de to — ikke af, hvem
  // der oprettede spillet. Indtil det er slået, betyder turen ingenting.
  game.aabning = { A: null, B: null, afgjort: false };

  const spilKode = kode(6);
  const pladsA = kode(14);
  const pladsB = kode(14);

  const { data: række, error } = await s.from('spil').insert({
    kode: spilKode,
    tilstand: Engine.dehydrate(game),
    navn_a: (navn || '').trim().slice(0, 24) || null,
  }).select().maybeSingle();
  if (error) throw fejl(500, 'Kunne ikke oprette spillet.');

  const { error: pladsFejl } = await s.from('spil_pladser').insert([
    { spil_id: række.id, plads: 'A', kode: pladsA, taget: true },
    { spil_id: række.id, plads: 'B', kode: pladsB, taget: false },
  ]);
  if (pladsFejl) throw fejl(500, 'Kunne ikke oprette pladserne.');

  return { kode: spilKode, plads: pladsA, side: 'A', game: Engine.dehydrate(game) };
}

/* Modstanderen melder sig med spilkoden og får plads B. */
async function deltagISpil({ kode: spilKode, navn } = {}) {
  const s = db();
  const { data: række, error } = await s
    .from('spil').select('*').eq('kode', String(spilKode || '').toUpperCase().trim()).maybeSingle();
  if (error) throw fejl(500, 'Kunne ikke slå koden op.');
  if (!række) throw fejl(404, 'Den kode findes ikke. Tjek den igen.');
  if (række.tilstand && række.tilstand.lukket) throw fejl(409, 'Det spil er lukket.');

  const { data: plads } = await s.from('spil_pladser')
    .select('*').eq('spil_id', række.id).eq('plads', 'B').maybeSingle();
  if (!plads) throw fejl(500, 'Spillet mangler en plads.');
  if (plads.taget) throw fejl(409, 'Der sidder allerede nogen på den plads.');

  await s.from('spil_pladser').update({ taget: true })
    .eq('spil_id', række.id).eq('plads', 'B');
  // Hedder de det samme, kan ingen se, hvis tur det er
  let navnB = (navn || '').trim().slice(0, 24) || null;
  if (navnB && navnB.toLowerCase() === (række.navn_a || '').toLowerCase()) navnB = navnB.slice(0, 22) + ' 2';
  const { data: opdateret } = await s.from('spil')
    .update({ navn_b: navnB, 'rørt': new Date().toISOString() })
    .eq('id', række.id).select().maybeSingle();

  return { ...tilSvar(opdateret || række, 'B'), plads: plads.kode };
}

// ------------------------------------------------------------------ hjælp til ruterne

function læsKrop(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

/* Spillets tilstand må ALDRIG gemmes undervejs. Uden dette står et GET
 * uden cache-styring, og så kan browseren, Vercels kant eller et
 * mobilselskabs proxy levere et gammelt svar — og man ser ikke
 * modstanderens træk. */
function svar(res, status, krop) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.status(status).json(krop);
}

function svarFejl(res, e) {
  const status = e && e.status ? e.status : 500;
  svar(res, status, { fejl: e && e.message ? e.message : 'Noget gik galt.' });
}

/* Vækker funktionen og dens forbindelse til databasen, uden at røre noget
 * spil. Skærmen kalder den, når det bliver ens tur, så det første kast ikke
 * skal vente på, at serveren vågner. */
async function varm(res) {
  try { await db().from('spil').select('kode').limit(1); } catch (e) { /* kun et puf */ }
  svar(res, 200, { klar: true });
}

module.exports = {
  varm, db, kode, terning, fejl, hentSpil, tilSvar, ændreSpil, opretSpil, deltagISpil,
  læsKrop, svar, svarFejl, Engine,
};
