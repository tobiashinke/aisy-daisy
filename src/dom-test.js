/* Kører hele siden i en hovedløs browser og spiller den som en finger ville.
 * Fanger den slags, regeltestene ikke kan se: at scriptet slet ikke starter,
 * at en knap er død, at en markering lander det forkerte sted.
 */
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const page = fs.readFileSync('/home/claude/aisy-daisy.html', 'utf8');
const fejl = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => fejl.push(e.message));
const dom = new JSDOM(
  `<!doctype html><html><head><meta charset="utf-8"></head><body>${page}</body></html>`,
  { runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc }
);
const w = dom.window, d = w.document;
const vis = (id) => { const e = d.getElementById(id); return !!e && !e.hidden; };
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

let bestået = 0, fejlet = 0;
function tjek(navn, ok, ekstra) {
  if (ok) { bestået++; console.log('  ok   ' + navn); }
  else { fejlet++; console.log('  FEJL ' + navn + (ekstra ? '  -> ' + ekstra : '')); }
}

(async () => {
  await vent(400);

  console.log('\nSiden starter');
  tjek('ingen scriptfejl', fejl.length === 0, fejl.join(' | '));
  tjek('24 felter tegnet', d.querySelectorAll('.point').length === 24);
  tjek('to ophøjninger', d.querySelectorAll('.ridge').length === 2);
  tjek('regelarket er lukket ved start', !vis('sheet'));
  tjek('åbningskastet vises', vis('opening'));
  tjek('kast-knappen er skjult indtil da', !vis('btn-roll'));

  console.log('\nRegelarket');
  d.getElementById('btn-rules').click();
  tjek('arket åbner', vis('sheet'));
  tjek('alle afsnit er med', d.querySelectorAll('.sheet__body h3').length === 9);
  d.getElementById('btn-close').click();
  tjek('arket lukker', !vis('sheet'));

  console.log('\nHvem starter');
  let n = 0;
  while (vis('opening') && n++ < 25) { d.getElementById('btn-start').click(); await vent(30); }
  tjek('åbningen afgøres', !vis('opening'));
  tjek('kast-knappen kommer frem', vis('btn-roll'));
  tjek('starteren står i loggen',
    [...d.querySelectorAll('#log li')].some((l) => /begynder/.test(l.textContent)));

  console.log('\nBakkerne');
  tjek('alle 15 brikker vises', d.querySelectorAll('#pool-A .piece').length === 15);
  tjek('ingen "+N" afkortning', d.querySelectorAll('.piece__more').length === 0);

  console.log('\nEn tur gennem laget mellem bræt og tilstand');
  d.getElementById('btn-roll').click();
  await vent(600);
  tjek('terninger vist', d.querySelectorAll('#dice .die').length >= 1);

  const kilde = d.querySelector('.rail .tray.is-source');
  tjek('spillerens bakke er markeret', !!kilde, kilde ? kilde.id : 'ingen');
  if (kilde) {
    kilde.click();
    const mål = [...d.querySelectorAll('.point.is-target')];
    tjek('målfelter markeret', mål.length > 0, String(mål.length));
    tjek('markeringen ligger sidst i stakken, aldrig under en brik',
      mål.every((p) => {
        const sidst = p.querySelector('.stack').lastElementChild;
        return sidst && sidst.className.includes('ghost');
      }));
    if (mål.length) {
      const førBrikker = d.querySelectorAll('.point .piece').length;
      mål[0].click();
      await vent(800);
      tjek('trækket landede på brættet',
        d.querySelectorAll('.point .piece').length === førBrikker + 1);
    }
  }

  console.log('\nComputeren spiller selv');
  const mode = d.getElementById('mode');
  mode.value = 'auto';
  mode.dispatchEvent(new w.Event('change'));
  const før = d.querySelectorAll('#log li').length;
  await vent(6000);
  const efter = d.querySelectorAll('#log li').length;
  tjek('spillet skrider frem af sig selv', efter > før, `${før} -> ${efter}`);
  tjek('stadig ingen fejl', fejl.length === 0, [...new Set(fejl)].join(' | '));

  console.log(`\n${bestået} bestået, ${fejlet} fejlet\n`);
  process.exit(fejlet ? 1 : 0);
})();
