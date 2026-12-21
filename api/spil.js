// GET /api/spil?kode=XXXXXX&plads=YYYY — hent spillets tilstand.
const { svar, hentSpil, tilSvar, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  try {
    const { kode, plads } = req.query || {};
    if (!kode) return svar(res, 400, { fejl: 'Der mangler en spilkode.' });
    const { række, side } = await hentSpil(String(kode), plads ? String(plads) : null);
    svar(res, 200, tilSvar(række, side));
  } catch (e) { svarFejl(res, e); }
};
