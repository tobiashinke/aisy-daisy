// POST /api/nyt — opret et spil. Den, der opretter, tager plads A.
const { opretSpil, læsKrop, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ fejl: 'Brug POST.' });
  try {
    const { navn } = læsKrop(req);
    res.status(200).json(await opretSpil({ navn }));
  } catch (e) { svarFejl(res, e); }
};
