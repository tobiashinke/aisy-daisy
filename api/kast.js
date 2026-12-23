// POST /api/kast — serveren slår terningerne. Browseren får kun resultatet.
const { svar, ændreSpil, læsKrop, svarFejl, Engine, varm } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method === 'GET') return varm(res);
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, plads } = læsKrop(req);
    if (!kode || !plads) return svar(res, 400, { fejl: 'Der mangler kode eller plads.' });

    // NB: må ikke hedde svar — det skygger for svar()-funktionen herover,
    // og så fejler svaret, EFTER at trækket er skrevet i databasen.
    const ud = await ændreSpil(String(kode), String(plads), (game) => {
      const t = game.turn;
      if (t.stage !== 'await-roll' && t.stage !== 'await-roll-one') {
        const e = new Error('Der er træk tilbage at bruge.'); e.status = 409; throw e;
      }
      Engine.roll(game);
      const sidste = t.rolls[t.rolls.length - 1];
      return { slags: 'kast', data: { terninger: sidste ? sidste.dice : [] } };
    });
    svar(res, 200, ud);
  } catch (e) { svarFejl(res, e); }
};
