// POST /api/nyt — opret et spil. Den, der opretter, tager plads A.
const { svar, opretSpil, læsKrop, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { navn } = læsKrop(req);
    svar(res, 200, await opretSpil({ navn }));
  } catch (e) { svarFejl(res, e); }
};
