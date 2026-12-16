// GET /api/spil?kode=XXXXXX&plads=YYYY — hent spillets tilstand.
const { hentSpil, tilSvar, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  try {
    const { kode, plads } = req.query || {};
    if (!kode) return res.status(400).json({ fejl: 'Der mangler en spilkode.' });
    const { række, side } = await hentSpil(String(kode), plads ? String(plads) : null);
    res.status(200).json(tilSvar(række, side));
  } catch (e) { svarFejl(res, e); }
};
