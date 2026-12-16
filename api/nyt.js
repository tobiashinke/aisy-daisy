// POST /api/nyt — opretter et spil og giver to links tilbage, ét til hver plads.
const { opretSpil, læsKrop, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ fejl: 'Brug POST.' });
  try {
    const { navnA, navnB, starter } = læsKrop(req);
    const spil = await opretSpil({ navnA, navnB, starter });
    res.status(200).json(spil);
  } catch (e) { svarFejl(res, e); }
};
