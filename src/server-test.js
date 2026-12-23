/* Spiller et helt spil igennem mod de rigtige api-ruter, uden browser.
 * Hurtigt nok til at nå frem til en vinder, så "Spil igen" kan prøves.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const Engine = require(path.join(__dirname, 'engine.js'));

const PORT = 8815;
const BASE = `http://127.0.0.1:${PORT}`;
const prøver = [];
const tjek = (navn, ok) => { prøver.push([navn, !!ok]); };

async function kald(rute, krop) {
  const svar = await fetch(BASE + '/api/' + rute, {
    method: krop ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    body: krop ? JSON.stringify(krop) : undefined,
  });
  const data = await svar.json();
  if (!svar.ok) { const e = new Error(data.fejl || svar.status); e.status = svar.status; throw e; }
  return data;
}

(async () => {
  const server = spawn('node', [path.join(__dirname, 'lokal-server.js'), String(PORT)], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 1500));
  try {
    const ny = await kald('nyt', { navn: 'Tobias' });
    const med = await kald('deltag', { kode: ny.kode, navn: 'Kusinen' });
    const plads = { A: ny.plads, B: med.plads };
    tjek('ens navne skilles ad', await (async () => {
      const a = await kald('nyt', { navn: 'Tobias' });
      const b = await kald('deltag', { kode: a.kode, navn: 'tobias' });
      return b.navne.A === 'Tobias' && b.navne.B === 'tobias 2';
    })());
    tjek('serveren venter med at svare, til der er sket noget', await (async () => {
      const a = await kald('nyt', { navn: 'A' });
      const t0 = Date.now();
      const svar = kald(`spil?kode=${a.kode}&plads=${a.plads}&efter=0&venter=1`);
      setTimeout(() => kald('deltag', { kode: a.kode, navn: 'B' }), 700);
      const s = await svar;
      const gik = Date.now() - t0;
      return s.navne.B === 'B' && gik >= 650 && gik < 1500;
    })());
    tjek('sporet kan spilles op igen til samme stilling', (() => {
      const E = require('./engine.js');
      const g = E.createGame({ starts: 'A', seed: 7 });
      const start = E.dehydrate(g);
      const alle = [];
      for (let i = 0; i < 60 && !g.winner; i++) {
        const l = E.legalMoves(g);
        if (l.length) E.applyMove(g, l[0]); else E.roll(g);
        alle.push(g.spor[g.spor.length - 1]);
      }
      const øjne = alle.flatMap((h) => h.k || []);
      const igen = E.hydrate(start, () => øjne.shift());
      alle.forEach((h) => (h.k ? E.roll(igen) : E.applyMove(igen, h.m)));
      return alle.every((h, i) => h.nr === i + 1) && g.spor.length <= 24
        && JSON.stringify(E.dehydrate(igen)) === JSON.stringify(E.dehydrate(g));
    })());
    tjek('et lukket spil er lukket for begge', await (async () => {
      const a = await kald('nyt', { navn: 'A' });
      const b = await kald('deltag', { kode: a.kode, navn: 'B' });
      const f = await kald(`spil?kode=${a.kode}&plads=${a.plads}`);
      await kald('luk', { kode: a.kode, plads: b.plads });
      const s = await kald(`spil?kode=${a.kode}&plads=${a.plads}`);
      const nej = await kald('aabning', { kode: a.kode, plads: a.plads }).catch((e) => e);
      return s.game.lukket === 'B' && s.seq > f.seq && nej.status === 409;
    })());
    tjek('en lukket kode kan ikke bruges', await (async () => {
      const a = await kald('nyt', { navn: 'A' });
      await kald('luk', { kode: a.kode, plads: a.plads });
      const nej = await kald('deltag', { kode: a.kode, navn: 'B' }).catch((e) => e);
      return nej.message === 'Det spil er lukket.';
    })());
    tjek('tekster kan ikke rettes uden koden', await (async () => {
      const nej = await kald('tekster', { kode: 'forkert', tekster: { aisy: 'Hak' } }).catch((e) => e);
      return nej.status === 403 && Object.keys((await kald('tekster')).tekster).length === 0;
    })());
    tjek('ruterne kan vækkes uden at røre spillet', await (async () => {
      const før = JSON.stringify(await kald(`spil?kode=${ny.kode}&plads=${ny.plads}`));
      const svar = await Promise.all(['kast', 'traek', 'aabning'].map((r) => kald(r)));
      return svar.every((s) => s.klar) && før === JSON.stringify(await kald(`spil?kode=${ny.kode}&plads=${ny.plads}`));
    })());
    tjek('en reaktion når frem med det samme, også på modstanderens egen tur', await (async () => {
      const a = await kald('nyt', { navn: 'A' });
      const b = await kald('deltag', { kode: a.kode, navn: 'B' });
      const f = await kald(`spil?kode=${a.kode}&plads=${b.plads}`);
      const venter = kald(`spil?kode=${a.kode}&plads=${b.plads}&efter=${f.seq}`);
      await kald('reaktion', { kode: a.kode, plads: a.plads, e: 'grin' });
      const s = await venter;
      const nej = await kald('reaktion', { kode: a.kode, plads: a.plads, e: '<b>' }).catch((e) => e);
      return s.game.reaktion.A.e === 'grin' && !s.game.reaktion.B && nej.status === 400;
    })());
    tjek('intet går tabt, når begge gør noget samtidig', await (async () => {
      const a = await kald('nyt', { navn: 'A' });
      const b = await kald('deltag', { kode: a.kode, navn: 'B' });
      const f = await kald(`spil?kode=${a.kode}&plads=${a.plads}`);
      await Promise.all([kald('aabning', { kode: a.kode, plads: a.plads }), kald('aabning', { kode: a.kode, plads: b.plads }),
        kald('reaktion', { kode: a.kode, plads: a.plads, e: 'klap' }), kald('reaktion', { kode: a.kode, plads: b.plads, e: 'hjerte' })]);
      const s = await kald(`spil?kode=${a.kode}&plads=${a.plads}`);
      return s.seq === f.seq + 4;   // reaktionerne kan ryge ved et nyt spil, terningerne må ikke
    })());
    tjek('de to får hver sin plads', ny.plads !== med.plads);

    // --- opgøret om, hvem der begynder
    let stand = med;
    let omslag = 0;
    for (let i = 0; i < 40 && !stand.game.aabning.afgjort; i++) {
      const mangler = stand.game.aabning.A === null ? 'A'
        : stand.game.aabning.B === null ? 'B' : (omslag++, 'A');
      stand = await kald('aabning', { kode: ny.kode, plads: plads[mangler] });
    }
    const åb = stand.game.aabning;
    tjek('opgøret blev afgjort', åb.afgjort);
    tjek('den med flest øjne begynder',
      stand.game.turn.player === (åb.A > åb.B ? 'A' : 'B'));

    let nægtet = false;
    try { await kald('aabning', { kode: ny.kode, plads: plads.A }); }
    catch (e) { nægtet = e.status === 409; }
    tjek('man kan ikke slå om igen, når det er afgjort', nægtet);

    // --- spil til ende
    let game = Engine.hydrate(stand.game, 1);
    let kast = 0, træk = 0;
    for (let i = 0; i < 4000 && !game.winner; i++) {
      const mig = plads[game.turn.player];
      if (game.turn.stage === 'await-roll' || game.turn.stage === 'await-roll-one') {
        stand = await kald('kast', { kode: ny.kode, plads: mig });
        kast++;
      } else {
        const lovlige = Engine.legalMoves(game);
        if (!lovlige.length) { stand = await kald('kast', { kode: ny.kode, plads: mig }); kast++; }
        else {
          stand = await kald('traek', { kode: ny.kode, plads: mig, move: lovlige[0] });
          træk++;
        }
      }
      game = Engine.hydrate(stand.game, 1);
    }
    tjek('spillet nåede en vinder', !!game.winner);
    console.log(`  spillet igennem: ${kast} kast, ${træk} træk, ${omslag} omslag, vinder ${game.winner}`);

    // --- spil igen i samme rum
    const igen = await kald('igen', { kode: ny.kode, plads: plads.B });
    let forkert = false;
    tjek('nyt spil uden vinder', !igen.game.winner);
    tjek('brættet er ryddet', igen.game.waiting.A === Engine.START_PIECES);
    tjek('og opgøret begynder forfra',
      igen.game.aabning && !igen.game.aabning.afgjort
      && igen.game.aabning.A === null && igen.game.aabning.B === null);
    tjek('seq tæller videre, så modparten opdager det', igen.seq > stand.seq);

    // modstanderen må ikke trække på min tur — prøvet i det NYE spil
    const efterIgen = Engine.hydrate(igen.game, 1);
    try {
      await kald('kast', { kode: ny.kode, plads: plads[Engine.other(efterIgen.turn.player)] });
    } catch (e) { forkert = e.status === 409 || e.status === 400; }
    tjek('man kan ikke handle, når det ikke er ens tur', forkert);

    let forTidligt = false;
    try { await kald('igen', { kode: ny.kode, plads: plads.A }); }
    catch (e) { forTidligt = e.status === 409; }
    tjek('man kan ikke starte forfra midt i et spil', forTidligt);
  } finally {
    server.kill();
  }

  const fejlede = prøver.filter(([, ok]) => !ok);
  for (const [navn, ok] of prøver) console.log((ok ? '  ok   ' : '  FEJL ') + navn);
  console.log(fejlede.length ? `${fejlede.length} fejlede` : `${prøver.length} bestået, 0 fejlet`);
  process.exit(fejlede.length ? 1 : 0);
})();
