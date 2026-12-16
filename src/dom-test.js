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
  tjek('ingen særskilt åbningsbjælke', !d.getElementById('opening'));
  tjek('terningerne kan kastes med det samme', !d.getElementById('throw').disabled);
  tjek('vinket forklarer åbningskastet',
    /hvem der begynder/i.test(d.getElementById('dice-hint').textContent));
  tjek('blanke terninger før første kast',
    d.querySelectorAll('#dice .die').length === 2 &&
    d.querySelectorAll('#dice .die i.on').length === 0);

  console.log('\nHvem starter — med de samme terninger');
  const kastEnGang = async () => {
    const k = d.getElementById('throw');
    for (const [slags, x, y] of [['pointerdown', 100, 100], ['pointermove', 170, 70], ['pointerup', 190, 50]]) {
      const ev = new w.Event(slags, { bubbles: true });
      ev.clientX = x; ev.clientY = y; ev.pointerId = 1;
      k.dispatchEvent(ev);
      await vent(60);
    }
    await vent(1300);
  };
  let n = 0;
  while (!d.querySelector('.moves--start') && n++ < 5) await kastEnGang();
  tjek('åbningskastet viser to terninger', d.querySelectorAll('#dice .die i.on').length > 0);
  n = 0;
  while (/kast igen/i.test(d.getElementById('dice-hint').textContent) && n++ < 25) await kastEnGang();
  tjek('en starter er fundet',
    /begynder/.test(d.querySelector('.moves--start') ? d.querySelector('.moves--start').textContent : ''));
  tjek('starteren står i loggen',
    [...d.querySelectorAll('#log li')].some((l) => /begynder/.test(l.textContent)));

  console.log('\nBakkerne');
  tjek('alle 15 brikker vises', d.querySelectorAll('#pool-A .kant').length === 15);
  tjek('brikkerne i bakken står på kant', d.querySelectorAll('#pool-A .piece').length === 0);
  tjek('ingen "+N" afkortning', d.querySelectorAll('.piece__more').length === 0);

  console.log('\nDelt skærm: brættet vender med turen');
  const nederstFelter = () => [...d.querySelectorAll('.row')[1].querySelectorAll('.point')]
    .map((p) => +p.dataset.phys);
  const førVending = nederstFelter().join(',');
  const iTur = () => d.getElementById('turn-name').textContent;
  const spillerFør = iTur();
  // Spil turen færdig, så den går videre til den anden
  let runde = 0;
  while (iTur() === spillerFør && runde++ < 30) {
    const ms = [...d.querySelectorAll('.point.is-target')];
    if (ms.length) { ms[0].click(); await vent(750); continue; }
    const kilde = d.querySelector('.rail .tray.is-source') || d.querySelector('.point.is-source');
    if (kilde) { kilde.click(); await vent(60); continue; }
    if (!d.getElementById('throw').disabled) { await kastEnGang(); continue; }
    break;
  }
  await vent(900);
  tjek('turen gik videre til den anden spiller', iTur() !== spillerFør, `${spillerFør} -> ${iTur()}`);
  tjek('brættet har vendt sig', nederstFelter().join(',') !== førVending);
  // Hvem der startede er tilfældigt, så forventningen udledes af, hvem der har tur
  const side = iTur() === 'Spiller 1' ? 'A' : 'B';
  tjek('spillerens egen indslagssektion ligger nederst',
    nederstFelter()[0] === (side === 'A' ? 0 : 23), `side ${side}, felt ${nederstFelter()[0]}`);
  tjek('spillerens egen udslagsbakke ligger øverst',
    d.querySelectorAll('.row')[0].querySelector('.ridge').id === 'off-' + side);
  tjek('spillerens egen bunke ligger nederst',
    d.querySelector('.rail').lastElementChild.id === 'pool-' + side);

  console.log('\nTilbage til menuen og ind igen');
  d.getElementById('btn-menu').click();
  tjek('menuen vises', vis('skaerm-menu'));
  tjek('fortsæt tilbydes nu', vis('btn-continue'));
  d.getElementById('btn-continue').click();
  tjek('tilbage i spillet', vis('skaerm-spil'));

  console.log('\nTurens kast, med det samme greb');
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
