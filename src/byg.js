const fs = require('fs');
let p = fs.readFileSync('page.html', 'utf8');
p = p.replace('/*ENGINE*/', () => fs.readFileSync('engine.js', 'utf8'))
     .replace('/*STORE*/', () => fs.readFileSync('store.js', 'utf8'))
     .replace('/*UI*/',    () => fs.readFileSync('ui.js', 'utf8'));
fs.writeFileSync('aisy-daisy.html', p);
console.log('aisy-daisy.html:', (p.length / 1024).toFixed(1) + ' KB');
