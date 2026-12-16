// POST /api/kast — serveren slår terningerne. Browseren får kun resultatet.
const { ændreSpil, læsKrop, svarFejl, Engine } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ fejl: 'Brug POST.' });
  try {
    const { kode, plads } = læsKrop(req);
    if (!kode || !plads) return res.status(400).json({ fejl: 'Der mangler kode eller plads.' });

    const svar = await ændreSpil(String(kode), String(plads), (game) => {
      const t = game.turn;
      if (t.stage !== 'await-roll' && t.stage !== 'await-roll-one') {
        const e = new Error('Der er træk tilbage at bruge.'); e.status = 409; throw e;
      }
      Engine.roll(game);
      const sidste = t.rolls[t.rolls.length - 1];
      return { slags: 'kast', data: { terninger: sidste ? sidste.dice : [] } };
    });
    res.status(200).json(svar);
  } catch (e) { svarFejl(res, e); }
};
