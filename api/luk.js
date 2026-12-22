// POST /api/luk — en af spillerne lukker spillet. Den anden får det at vide.
const { svar, ændreSpil, læsKrop, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, plads } = læsKrop(req);
    if (!kode || !plads) return svar(res, 400, { fejl: 'Der mangler kode eller plads.' });
    const ud = await ændreSpil(String(kode), String(plads), (game, side) => {
      game.lukket = side;
      return { slags: 'luk', data: { side } };
    }, { uansetTur: true, ogsåEfterSlut: true });
    svar(res, 200, ud);
  } catch (e) { svarFejl(res, e); }
};
