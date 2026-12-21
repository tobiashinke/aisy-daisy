// POST /api/deltag — meld dig på et spil med dets kode. Du får plads B.
const { svar, deltagISpil, læsKrop, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return svar(res, 405, { fejl: 'Brug POST.' });
  try {
    const { kode, navn } = læsKrop(req);
    if (!kode) return svar(res, 400, { fejl: 'Der mangler en kode.' });
    svar(res, 200, await deltagISpil({ kode, navn }));
  } catch (e) { svarFejl(res, e); }
};
