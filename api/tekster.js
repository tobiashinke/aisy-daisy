/* Tekster, der er rettet på siden /tekster.
 *
 * GET  giver alle rettelserne. Spillet henter dem, når det åbnes.
 * POST gemmer dem og kræver koden. Kun kodens fingeraftryk står her, og
 *      koden er lang og tilfældig, så den kan ikke regnes ud baglæns.
 *
 * Rettelserne ligger i én række i tabellen spil under en kode, intet spil kan
 * få: spilkoder er på seks tegn. Så skulle databasen ikke laves om. */
const crypto = require('node:crypto');
const { db, svar, læsKrop, svarFejl, fejl } = require('../lib/spil.js');
const STANDARD = require('../lib/tekst-standard.json');

const FINGERAFTRYK = 'd2cc606518cbe091168f61e2dc857786e9552d07650737e3fd529bdd2b7901a4';
const RÆKKE = 'TEKSTER';
const LÆNGST = 2000;
const LÆNGSTE_REGLER = 40000;

/* Reglerne er formateret tekst. Kun de få kendte mærker slipper igennem, og
 * uden attributter. Siderne renser også selv, før de viser den. */
const MÆRKE = /^<\/?(h3|h4|p|b|em|ul|ol|li|table|tr|th|td|br)>$/;
const rensRig = (v) => v.replace(/<[^>]*>?/g, (m) => (MÆRKE.test(m) ? m : ''));

const passer = (kode) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(kode || '')).digest(), Buffer.from(FINGERAFTRYK, 'hex'));

async function hent() {
  const { data, error } = await db().from('spil').select('*').eq('kode', RÆKKE).maybeSingle();
  if (error) throw fejl(500, 'Kunne ikke hente teksterne.');
  return data;
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') {
      const række = await hent();
      return svar(res, 200, { tekster: (række && række.tilstand) || {} });
    }
    if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug GET eller POST.' });

    const { kode, tekster } = læsKrop(req);
    if (!passer(kode)) return svar(res, 403, { fejl: 'Koden passer ikke.' });
    if (tekster === undefined) return svar(res, 200, { adgang: true });

    // Kun kendte tekster, og kun dem, der er lavet om
    const rene = {};
    for (const [k, v] of Object.entries(tekster || {})) {
      if (!Object.hasOwn(STANDARD, k) || typeof v !== 'string') continue;
      if (k === 'regler' && v.length > LÆNGSTE_REGLER) throw fejl(413, 'Reglerne er for lange.');
      const t = k === 'regler' ? rensRig(v).trim() : v.replace(/\s+/g, ' ').trim().slice(0, LÆNGST);
      if (t && t !== STANDARD[k]) rene[k] = t;
    }
    const række = await hent();
    const { error } = række
      ? await db().from('spil').update({ tilstand: rene, 'rørt': new Date().toISOString() }).eq('kode', RÆKKE)
      : await db().from('spil').insert({ kode: RÆKKE, tilstand: rene });
    if (error) throw fejl(500, 'Kunne ikke gemme teksterne.');
    svar(res, 200, { tekster: rene });
  } catch (e) { svarFejl(res, e); }
};
