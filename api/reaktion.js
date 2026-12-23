// POST /api/reaktion — en emoji, der vises stort på modstanderens skærm.
const { svar, ændreSpil, læsKrop, svarFejl } = require('../lib/spil.js');

const KENDTE = ['klap', 'grin', 'chok', 'hjerte'];

module.exports = async (req, res) => {
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, plads, e } = læsKrop(req);
    if (!kode || !plads || !KENDTE.includes(e)) return svar(res, 400, { fejl: 'Der mangler noget.' });
    // Kun den seneste fra hver gemmes. Tidspunktet er også dens nummer.
    await ændreSpil(String(kode), String(plads), (game, side) => {
      game.reaktion = { ...game.reaktion, [side]: { nr: Date.now(), e } };
      return null;
    }, { uansetTur: true, ogsåEfterSlut: true });
    svar(res, 200, { sendt: true });
  } catch (f) { svarFejl(res, f); }
};
