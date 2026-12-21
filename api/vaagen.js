/* GET /api/vaagen — holder databasen vågen.
 *
 * Supabase sætter et gratis projekt på pause efter en uge uden aktivitet.
 * Sker det, holder spillet op med at virke, indtil nogen logger ind og
 * starter projektet igen — og det opdager man først, når man gerne vil
 * spille. Et cron-job rører databasen én gang i døgnet, så det ikke sker.
 *
 * Den læser én række og skriver ingenting.
 */
const { db, svarFejl } = require('../lib/spil.js');

module.exports = async (req, res) => {
  // Vercel sender denne, hvis CRON_SECRET er sat. Er den ikke sat, er ruten
  // åben — den koster et enkelt opslag og afslører intet.
  const hemmelighed = process.env.CRON_SECRET;
  if (hemmelighed && req.headers.authorization !== `Bearer ${hemmelighed}`) {
    return res.status(401).json({ fejl: 'Nej.' });
  }
  try {
    const { error } = await db().from('spil').select('kode').limit(1);
    if (error) throw error;
    res.status(200).json({ vågen: true, tid: new Date().toISOString() });
  } catch (e) { svarFejl(res, e); }
};
