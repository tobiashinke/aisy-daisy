// POST /api/igen — nyt spil i samme rum, når der er fundet en vinder.
// Koden og pladserne bliver, så ingen skal sende en ny kode rundt.
const { svar, ændreSpil, læsKrop, svarFejl, fejl, terning, Engine } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, plads } = læsKrop(req);
    if (!kode || !plads) return svar(res, 400, { fejl: 'Der mangler kode eller plads.' });

    const ud = await ændreSpil(String(kode), String(plads), (game, side) => {
      if (!game.winner) throw fejl(409, 'Spillet er ikke slut endnu.');
      const frisk = Engine.createGame({ starts: 'A', rng: terning });
      // Nyt spil, nyt opgør om hvem der begynder
      frisk.aabning = { A: null, B: null, afgjort: false };
      return { slags: 'igen', data: { side }, erstat: frisk };
    }, { uansetTur: true, ogsåEfterSlut: true });

    svar(res, 200, ud);
  } catch (e) { svarFejl(res, e); }
};
