// POST /api/traek — serveren afgør, om trækket er lovligt, og udfører det.
const { svar, ændreSpil, læsKrop, svarFejl, Engine, varm } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method === 'GET') return varm(res);
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, plads, move } = læsKrop(req);
    if (!kode || !plads) return svar(res, 400, { fejl: 'Der mangler kode eller plads.' });
    if (!move || typeof move !== 'object') return svar(res, 400, { fejl: 'Der mangler et træk.' });

    // NB: må ikke hedde svar — det skygger for svar()-funktionen herover,
    // og så fejler svaret, EFTER at trækket er skrevet i databasen.
    const ud = await ændreSpil(String(kode), String(plads), (game) => {
      // applyMove tjekker selv, at trækket er blandt de lovlige.
      Engine.applyMove(game, {
        type: String(move.type),
        from: move.from === null || move.from === undefined ? null : Number(move.from),
        to: move.to === null || move.to === undefined ? null : Number(move.to),
        die: Number(move.die),
      });
      return { slags: 'traek', data: { move } };
    });
    svar(res, 200, ud);
  } catch (e) { svarFejl(res, e); }
};
