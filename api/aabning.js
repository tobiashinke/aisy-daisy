// POST /api/aabning — slå din ene terning om, hvem der begynder.
// Terningen slås her, som alle andre terninger i spillet.
const { svar, ændreSpil, læsKrop, svarFejl, fejl, terning, Engine, varm } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method === 'GET') return varm(res);
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, plads } = læsKrop(req);
    if (!kode || !plads) return svar(res, 400, { fejl: 'Der mangler kode eller plads.' });

    const ud = await ændreSpil(String(kode), String(plads), (game, side) => {
      const åb = game.aabning || (game.aabning = { A: null, B: null, afgjort: false });
      if (åb.afgjort) throw fejl(409, 'I har allerede slået om, hvem der begynder.');

      // Stod det lige sidst, begynder opgøret forfra med dette slag
      if (åb.A !== null && åb.B !== null) { åb.A = null; åb.B = null; }
      if (åb[side] !== null) throw fejl(409, 'Du har slået. Nu venter vi på den anden.');

      åb[side] = terning();
      // Tæller slagene, så den andens skærm kan se, at der er slået igen
      åb.slag = åb.slag || { A: 0, B: 0 };
      åb.slag[side]++;
      const a = åb.A, b = åb.B;
      if (a === null || b === null || a === b) {
        return { slags: 'aabning', data: { side, øjne: åb[side], uafgjort: a === b } };
      }

      const vinder = a > b ? 'A' : 'B';
      const frisk = Engine.createGame({ starts: vinder, rng: terning });
      frisk.aabning = { A: a, B: b, afgjort: true, slag: åb.slag };
      return { slags: 'aabning', data: { side, øjne: åb[side], vinder }, erstat: frisk };
    }, { uansetTur: true });

    svar(res, 200, ud);
  } catch (e) { svarFejl(res, e); }
};
