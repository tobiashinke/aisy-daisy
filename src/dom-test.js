/* Kører hele siden i en hovedløs browser og spiller den som en finger ville.
 * Fanger den slags, regeltestene ikke kan se: at scriptet slet ikke starter,
 * at en knap er død, at en markering lander det forkerte sted.
 */
const fs = require('fs');
const { JSDOM, VirtualConsole } = require('jsdom');

const page = fs.readFileSync('/home/claude/aisy-daisy.html', 'utf8');
const fejl = [];
const vc = new VirtualConsole();
// "Not implemented" er noget, den hovedløse browser ikke kan — ikke en fejl i siden.
vc.on('jsdomError', (e) => {
  if (!/Not implemented/i.test(e.message)) fejl.push(e.message);
});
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

  console.log('\nMenuen');
  tjek('ingen scriptfejl', fejl.length === 0, fejl.join(' | '));
  tjek('menuen vises først', vis('skaerm-menu'));
  tjek('spillet er skjult', !vis('skaerm-spil'));
  tjek('fortsæt er skjult, når intet spil er i gang', !vis('btn-continue'));
  tjek('ingen rullemenu for modstander', !d.getElementById('mode'));
  tjek('ingen computer mod computer i brugerfladen',
    !/computer mod computer/i.test(d.getElementById('skaerm-menu').textContent
      + d.getElementById('skaerm-spil').textContent));

  console.log('\nRegelarket fra menuen');
  d.getElementById('btn-rules').click();
  tjek('arket åbner', vis('sheet'));
  tjek('alle afsnit er med', d.querySelectorAll('.sheet__body h3').length === 9);
  d.getElementById('btn-close').click();
  tjek('arket lukker', !vis('sheet'));

  console.log('\nStart et spil');
  d.querySelector('[data-start="hotseat"]').click();
  await vent(300);
  tjek('spilskærmen vises', vis('skaerm-spil'));
  tjek('menuen er væk', !vis('skaerm-menu'));
  tjek('24 felter tegnet', d.querySelectorAll('.point').length === 24);
  tjek('to ophøjninger', d.querySelectorAll('.ridge').length === 2);
  tjek('åbningskastet vises', vis('opening'));
  tjek('terningerne kan ikke kastes før åbningen', d.getElementById('throw').disabled);
  tjek('blanke terninger før første kast',
    d.querySelectorAll('#dice .die').length === 2 &&
    d.querySelectorAll('#dice .die i.on').length === 0);

  console.log('\nHvem starter');
  let n = 0;
  while (vis('opening') && n++ < 25) { d.getElementById('btn-start').click(); await vent(30); }
  tjek('åbningen afgøres', !vis('opening'));
  tjek('terningerne kan nu tages', !d.getElementById('throw').disabled);
  tjek('vinket vises første gang', vis('dice-hint'));
  tjek('starteren står i loggen',
    [...d.querySelectorAll('#log li')].some((l) => /begynder/.test(l.textContent)));

  console.log('\nBakkerne');
  tjek('alle 15 brikker vises', d.querySelectorAll('#pool-A .kant').length === 15);
  tjek('brikkerne i bakken står på kant', d.querySelectorAll('#pool-A .piece').length === 0);
  tjek('ingen "+N" afkortning', d.querySelectorAll('.piece__more').length === 0);

  console.log('\nTilbage til menuen og ind igen');
  d.getElementById('btn-menu').click();
  tjek('menuen vises', vis('skaerm-menu'));
  tjek('fortsæt tilbydes nu', vis('btn-continue'));
  d.getElementById('btn-continue').click();
  tjek('tilbage i spillet', vis('skaerm-spil'));

  console.log('\nTerningerne tages op og kastes');
  const kaster = d.getElementById('throw');
  const ned = new w.Event('pointerdown', { bubbles: true });
  ned.clientX = 100; ned.clientY = 100; ned.pointerId = 1;
  kaster.dispatchEvent(ned);
  await vent(120);
  tjek('terningerne er i hånden', !!d.querySelector('.haand'));
  tjek('terningerne i linjen er gemt imens', kaster.classList.contains('er-i-haanden'));

  const flyt = new w.Event('pointermove', { bubbles: true });
  flyt.clientX = 190; flyt.clientY = 60; flyt.pointerId = 1;
  kaster.dispatchEvent(flyt);
  await vent(80);

  const op = new w.Event('pointerup', { bubbles: true });
  op.clientX = 210; op.clientY = 40; op.pointerId = 1;
  kaster.dispatchEvent(op);
  await vent(1400);
  tjek('hånden er væk igen', !d.querySelector('.haand'));
  tjek('terningerne er tilbage i linjen', !kaster.classList.contains('er-i-haanden'));
  tjek('der er slået', d.querySelectorAll('#dice .die i.on').length > 0);
  tjek('vinket er væk efter første kast', !vis('dice-hint'));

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

  console.log('\nComputeren spiller selv (kun via adressen)');
  w.skiftTilstand ? w.skiftTilstand('auto') : null;
  const før = d.querySelectorAll('#log li').length;
  await vent(6000);
  const efter = d.querySelectorAll('#log li').length;
  tjek('spillet skrider frem af sig selv', efter > før, `${før} -> ${efter}`);
  tjek('stadig ingen fejl', fejl.length === 0, [...new Set(fejl)].join(' | '));

  console.log(`\n${bestået} bestået, ${fejlet} fejlet\n`);
  process.exit(fejlet ? 1 : 0);
})();
