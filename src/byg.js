/* Sætter motor, lager og bræt ind i siden og skriver aisy-daisy.html.
 *
 * page.html er kun indmaden. Den har hverken <html>, <head> eller doctype,
 * for inde i Claude-appens ramme sættes de af rammen. Serveret alene fra
 * vores egen adresse er der ingen ramme — og uden en viewport-besked
 * antager iPhone, at siden er 980 px bred, og skalerer hele spillet ned,
 * så alt bliver bittesmå. Derfor pakkes siden ind her.
 */
const fs = require('fs');

let p = fs.readFileSync('page.html', 'utf8');
p = p.replace('/*ENGINE*/', () => fs.readFileSync('engine.js', 'utf8'))
     .replace('/*STORE*/', () => fs.readFileSync('store.js', 'utf8'))
     .replace('/*RIGTEKST*/', () => fs.readFileSync('rigtekst.js', 'utf8'))
     .replace('/*TEKSTER*/', () => fs.readFileSync('tekster.js', 'utf8'))
     .replace('/*TERNING*/', () => fs.readFileSync('terning3d.js', 'utf8'))
     .replace('/*UI*/',    () => fs.readFileSync('ui.js', 'utf8'));

// ------------------------------------------------------------------ teksterne
/* Listen til siden, hvor teksterne rettes: dem fra tekster.js og reglerne,
 * som står i page.html. Står en tekst begge steder, skal de være ens. */
const { TEKSTGRUPPER } = require('./tekster.js');
const ren = (h) => h.replace(/<b>(.*?)<\/b>/g, '**$1**').replace(/<[^>]+>/g, '');
const kendte = new Map(TEKSTGRUPPER.flatMap(([, f]) => f.map(([k, , std]) => [k, std])));
const regler = {};      // stykkerne hver for sig: rettelser fra før reglerne blev ét felt
for (const m of p.matchAll(/<(\w+)([^>]*?) data-t="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
  const [, , , nøgle, indhold] = m;
  const tekst = ren(indhold);
  if (!nøgle.startsWith('regler.')) {
    if (kendte.get(nøgle) !== tekst) throw new Error(`${nøgle}: "${tekst}" passer ikke med tekster.js`);
    continue;
  }
  regler[nøgle] = tekst;
}
// Selve reglerne rettes som ét stykke formateret tekst
const rig = /<div class="sheet__body" id="regler">([\s\S]*?)\n    <\/div>/.exec(p)[1].replace(/\s+/g, ' ').trim();
const liste = [...TEKSTGRUPPER, ['Spilleregler', [
  ['regler.001', 'Overskrift', regler['regler.001']],
  ['regler', 'Reglerne', rig],
]]];
const nøgler = liste.flatMap(([, f]) => f.map(([k]) => k));
if (new Set(nøgler).size !== nøgler.length) throw new Error('to tekster har samme nøgle');
for (const m of fs.readFileSync('ui.js', 'utf8').matchAll(/\bT\('([^']+)'[,)]/g)) {
  if (!kendte.has(m[1])) throw new Error('ukendt tekst: ' + m[1]);
}
const standard = { ...regler, ...Object.fromEntries(liste.flatMap(([, f]) => f.map(([k, , std]) => [k, std]))) };
fs.writeFileSync('tekst-standard.json', JSON.stringify(standard, null, 1) + '\n');
fs.writeFileSync('tekster.html', fs.readFileSync('tekster-side.html', 'utf8')
  .replace('/*RIGTEKST*/', () => fs.readFileSync('rigtekst.js', 'utf8'))
  .replace('/*LISTE*/', () => JSON.stringify(liste).replace(/</g, '\\u003c')));
console.log('tekster:', nøgler.length);

// Det, der hører til i hovedet, flyttes derop
p = p.replace(/^<title>.*?<\/title>\n/, '')
     .replace(/^<meta name="claude:[^>]*>\n/m, '');

const side = `<!DOCTYPE html>
<html lang="da">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Aisy Daisy</title>
<meta name="description" content="Familiespillet Aisy Daisy. To spillere, 15 brikker hver.">
<meta name="theme-color" content="#f3f4f6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0e1013" media="(prefers-color-scheme: dark)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Aisy Daisy">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="format-detection" content="telephone=no">
<link rel="icon" href="/favicon-32.png" sizes="32x32">
<link rel="apple-touch-icon" href="/ikon-180.png">
<link rel="manifest" href="/manifest.json">
<meta name="claude:viewport-fit-sides" content="cover">
</head>
<body>
${p}
</body>
</html>
`;

fs.writeFileSync('aisy-daisy.html', side);
console.log('aisy-daisy.html:', (side.length / 1024).toFixed(1) + ' KB');
