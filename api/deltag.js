// POST /api/deltag — meld dig på et spil med dets kode. Du får plads B.
const { deltagISpil, læsKrop, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ fejl: 'Brug POST.' });
  try {
    const { kode, navn } = læsKrop(req);
    if (!kode) return res.status(400).json({ fejl: 'Der mangler en kode.' });
    res.status(200).json(await deltagISpil({ kode, navn }));
  } catch (e) { svarFejl(res, e); }
};
