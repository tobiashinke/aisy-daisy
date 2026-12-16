// POST /api/traek — serveren afgør, om trækket er lovligt, og udfører det.
const { ændreSpil, læsKrop, svarFejl, Engine } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ fejl: 'Brug POST.' });
  try {
    const { kode, plads, move } = læsKrop(req);
    if (!kode || !plads) return res.status(400).json({ fejl: 'Der mangler kode eller plads.' });
    if (!move || typeof move !== 'object') return res.status(400).json({ fejl: 'Der mangler et træk.' });

    const svar = await ændreSpil(String(kode), String(plads), (game) => {
      // applyMove tjekker selv, at trækket er blandt de lovlige.
      Engine.applyMove(game, {
        type: String(move.type),
        from: move.from === null || move.from === undefined ? null : Number(move.from),
        to: move.to === null || move.to === undefined ? null : Number(move.to),
        die: Number(move.die),
      });
      return { slags: 'traek', data: { move } };
    });
    res.status(200).json(svar);
  } catch (e) { svarFejl(res, e); }
};
