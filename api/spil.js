// GET /api/spil?kode=XXXXXX&plads=YYYY — hent spillets tilstand.
//
// Med &efter=<seq> venter svaret, til der er sket noget nyt (højst syv
// sekunder). Så ser man modstanderens træk, i det øjeblik det er gjort, i
// stedet for næste gang der spørges. Med &venter=1 er det nye, at
// modstanderen er kommet.
const { svar, db, hentSpil, tilSvar, svarFejl } = require('../lib/spil.js');

const LÆNGST = 7000;     // funktionen må højst leve i ti sekunder
const PAUSE = 250;

module.exports = async (req, res) => {
  try {
    const { kode, plads, efter, venter } = req.query || {};
    if (!kode) return svar(res, 400, { fejl: 'Der mangler en spilkode.' });
    let { række, side } = await hentSpil(String(kode), plads ? String(plads) : null);

    const kendt = Number(efter);
    if (efter !== undefined && Number.isInteger(kendt) && side) {
      const nyt = (r) => r.seq !== kendt || (venter === '1' && !!r.navn_b);
      let væk = false;
      if (res.on) res.on('close', () => { væk = true; });
      const start = Date.now();
      while (!nyt(række) && !væk && Date.now() - start < LÆNGST) {
        await new Promise((r) => setTimeout(r, PAUSE));
        const { data } = await db().from('spil').select('seq, navn_b').eq('id', række.id).maybeSingle();
        if (data && nyt(data)) ({ række } = await hentSpil(String(kode), null));
      }
      if (væk) return;
    }
    svar(res, 200, tilSvar(række, side));
  } catch (e) { svarFejl(res, e); }
};
