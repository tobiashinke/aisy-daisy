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
     .replace('/*UI*/',    () => fs.readFileSync('ui.js', 'utf8'));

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
