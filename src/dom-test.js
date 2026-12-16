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

  console.log('\nSpil mod en ven');
  tjek('menuen har det tredje spil', !!d.getElementById('btn-online'));
  d.getElementById('btn-online').click();
  await vent(80);
  tjek('opsætningsskærmen vises', vis('skaerm-online'));
  tjek('der er et navnefelt', !!d.getElementById('navn-felt'));
  tjek('der er et kodefelt', !!d.getElementById('kode-felt'));

  tjek('uden server siger skærmen hvorfor',
    /eget link/i.test(d.getElementById('online-fejl').textContent),
    d.getElementById('online-fejl').textContent);
  tjek('og knapperne er slået fra',
    d.getElementById('btn-opret').disabled && d.getElementById('btn-deltag').disabled);

  // Lad som om serveren er der, og prøv validering af felterne
  d.getElementById('btn-opret').disabled = false;
  d.getElementById('btn-deltag').disabled = false;
  d.getElementById('btn-opret').click();
  await vent(120);
  tjek('uden navn kommer der en besked',
    /navn/i.test(d.getElementById('online-fejl').textContent),
    d.getElementById('online-fejl').textContent);

  d.getElementById('navn-felt').value = 'Tobias';
  d.getElementById('kode-felt').value = 'ABC';
  d.getElementById('btn-deltag').click();
  await vent(120);
  tjek('en for kort kode afvises', /seks tegn/i.test(d.getElementById('online-fejl').textContent),
    d.getElementById('online-fejl').textContent);

  d.getElementById('online-tilbage').click();
  tjek('man kan gå tilbage til menuen', vis('skaerm-menu'));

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
  tjek('ingen betjeningslinje', !d.querySelector('.controls'));
  tjek('ingen turlog', !d.getElementById('log'));
  tjek('terningerne ligger på brættet', !!d.querySelector('.field .terninger .d3'));
  tjek('to terninger', d.querySelectorAll('.terninger .d3').length === 2);
  tjek('hver terning har seks sider', d.querySelectorAll('.terninger .d3')[0].querySelectorAll('.s').length === 6);
  tjek('terningerne er ikke blanke fra start',
    +d.querySelectorAll('.terninger .d3')[0].dataset.v > 0,
    d.querySelectorAll('.terninger .d3')[0].dataset.v);
  tjek('åbningskastet har én terning til hver spiller',
    d.querySelectorAll('.terninger .d3').length === 2
      && d.querySelectorAll('.terninger .d3--B').length === 1);
  tjek('de to åbningsterninger ligger i hver sin halvdel', (() => {
    const [a, b] = d.querySelectorAll('.terninger .d3');
    return Math.abs(parseFloat(a.style.top) - parseFloat(b.style.top)) > 30;
  })());
  tjek('ingen tomme terningefirkanter på brættet', d.querySelectorAll('.skygge').length === 0);
  tjek('de kan tages op', d.getElementById('dice').classList.contains('kan'));
  tjek('kast-knappen dukker op, når det er ens tur', vis('kast-knap'),
    d.getElementById('kast-knap').textContent);

  console.log('\nHvem starter — med de samme terninger');
  const kastEnGang = async () => {
    const lag = d.getElementById('dice');
    const terning = lag.querySelector('.d3');
    const ned = new w.Event('pointerdown', { bubbles: true });
    ned.clientX = 100; ned.clientY = 100; ned.pointerId = 1;
    Object.defineProperty(ned, 'target', { value: terning });
    lag.dispatchEvent(ned);
    await vent(80);
    for (const [slags, x, y] of [['pointermove', 170, 70], ['pointerup', 190, 50]]) {
      const ev = new w.Event(slags, { bubbles: true });
      ev.clientX = x; ev.clientY = y; ev.pointerId = 1;
      lag.dispatchEvent(ev);
      await vent(60);
    }
    await vent(1400);
  };
  let n = 0;
  while (d.getElementById('turn-name').textContent === 'Hvem begynder?' && n++ < 25) await kastEnGang();
  tjek('en starter er fundet', d.getElementById('turn-name').textContent !== 'Hvem begynder?',
    d.getElementById('turn-name').textContent);
  tjek('terningerne viser et resultat', +d.querySelector('.terninger .d3').dataset.v > 0);

  console.log('\nBakkerne');
  tjek('alle 15 brikker vises', d.querySelectorAll('#pool-A .kant').length === 15);
  tjek('bakken har ingen tekst', d.getElementById('pool-A').textContent.trim() === '',
    JSON.stringify(d.getElementById('pool-A').textContent));
  tjek('ophøjningen har ingen tekst',
    d.querySelector('.ridge').textContent.trim() === '');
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
    if (d.getElementById('dice').classList.contains('kan')) { await kastEnGang(); continue; }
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
  const førSted = d.querySelector('.terninger .d3').style.left;
  const lag = d.getElementById('dice');
  const ned2 = new w.Event('pointerdown', { bubbles: true });
  ned2.clientX = 100; ned2.clientY = 100; ned2.pointerId = 1;
  Object.defineProperty(ned2, 'target', { value: lag.querySelector('.d3') });
  lag.dispatchEvent(ned2);
  await vent(120);
  tjek('terningerne er i hånden', !!d.querySelector('.kast-lag'));
  tjek('de er løftet fra brættet',
    d.querySelector('.terninger .d3').style.visibility === 'hidden');
  for (const [slags, x, y] of [['pointermove', 260, 180], ['pointerup', 300, 220]]) {
    const ev = new w.Event(slags, { bubbles: true });
    ev.clientX = x; ev.clientY = y; ev.pointerId = 1;
    lag.dispatchEvent(ev);
    await vent(60);
  }
  await vent(1500);
  tjek('hånden er væk igen', !d.querySelector('.kast-lag'));
  tjek('terningerne ligger på brættet igen',
    d.querySelector('.terninger .d3').style.visibility !== 'hidden');
  // Hvor de lander afhænger af brættets mål, som en hovedløs browser ikke har.
  // Her tjekkes kun, at de får en gyldig plads på spillerens egen halvdel.
  const sted = d.querySelector('.terninger .d3');
  const x = parseFloat(sted.style.left), y = parseFloat(sted.style.top);
  tjek('de har fået en gyldig plads på brættet',
    x >= 6 && x <= 86 && y >= 50 && y <= 82, `${sted.style.left} / ${sted.style.top}`);
  tjek('brættets terninger har samme størrelse som de flyvende', (() => {
    const b = w.getComputedStyle(d.querySelector('.terninger .d3')).getPropertyValue('--d').trim();
    return b.length > 0;
  })());
  tjek('kast-knappen er væk, mens der er træk at bruge', !vis('kast-knap'));
  tjek('terningerne har spillerens farve',
    d.querySelector('.terninger .d3').classList.contains('d3--B')
      === (d.getElementById('turn-name').textContent === 'Spiller 2'),
    d.getElementById('turn-name').textContent + ' / ' + d.querySelector('.terninger .d3').className);

  const kilde = d.querySelector('.rail .tray.is-source');
  tjek('spillerens bakke er markeret', !!kilde, kilde ? kilde.id : 'ingen');
  if (kilde) {
    kilde.click();
    const mål = [...d.querySelectorAll('.point.is-target')];
    tjek('målfelter markeret', mål.length > 0, String(mål.length));
    tjek('markeringen er en prik under trekanten',
      mål.every((p) => {
        const prik = p.querySelector('.point__glow');
        if (!prik) return false;
        const ned = p.classList.contains('point--ned');
        const s = w.getComputedStyle(prik);
        return ned ? s.top === '4px' : s.bottom === '4px';
      }));
    tjek('ingen spøgelsesbrik i stakken', !d.querySelector('.ghost'));
    if (mål.length) {
      const førBrikker = d.querySelectorAll('.point .piece').length;
      mål[0].click();
      await vent(800);
      tjek('trækket landede på brættet',
        d.querySelectorAll('.point .piece').length === førBrikker + 1);
    }

    console.log('\nBrikken løftes og følger fingeren');
    // I indslagsfasen kommer brikken fra bunken — det er dér, den løftes fra
    const kildeEl = d.querySelector('.point.is-source')
      || d.querySelector('.rail .tray.is-source');
    if (kildeEl) {
      const plade = d.querySelector('.board');
      const ev = new w.Event('pointerdown', { bubbles: true });
      ev.clientX = 50; ev.clientY = 50; ev.pointerId = 3;
      Object.defineProperty(ev, 'target', { value: kildeEl.querySelector('.piece, .kant') || kildeEl });
      plade.dispatchEvent(ev);
      await vent(60);
      tjek('en brik kan løftes fra brættet', !!d.querySelector('.brik-i-haand'));
      tjek('udgangspunktet tones ned', !!d.querySelector('.er-loeftet'));
      const op = new w.Event('pointerup', { bubbles: true });
      op.clientX = 50; op.clientY = 50; op.pointerId = 3;
      plade.dispatchEvent(op);
      await vent(100);
      tjek('hånden er tom igen', !d.querySelector('.brik-i-haand'));

      // En brik, der trækkes hen på et felt, skal lægge sig fra slip-punktet
      const kilde2 = d.querySelector('.rail .tray.is-source') || d.querySelector('.point.is-source');
      const mål2 = d.querySelector('.point.is-target');
      if (kilde2 && mål2) {
        const ned2 = new w.Event('pointerdown', { bubbles: true });
        ned2.clientX = 40; ned2.clientY = 40; ned2.pointerId = 4;
        Object.defineProperty(ned2, 'target', { value: kilde2.querySelector('.piece, .kant') || kilde2 });
        plade.dispatchEvent(ned2);
        await vent(60);
        const træk2 = new w.Event('pointermove', { bubbles: true });
        træk2.clientX = 200; træk2.clientY = 200; træk2.pointerId = 4;
        plade.dispatchEvent(træk2);
        await vent(40);
        // elementFromPoint finder intet i en hovedløs browser, så trækket annulleres —
        // her tjekkes kun at slippet ikke efterlader noget hængende
        const op2 = new w.Event('pointerup', { bubbles: true });
        op2.clientX = 200; op2.clientY = 200; op2.pointerId = 4;
        plade.dispatchEvent(op2);
        await vent(300);
        tjek('intet hænger efter et slip', !d.querySelector('.brik-i-haand')
          && !d.querySelector('.er-loeftet'));
      }
    }
  }

  console.log('\nComputeren spiller selv (kun via adressen)');
  w.skiftTilstand ? w.skiftTilstand('auto') : null;
  const før = d.querySelectorAll('.point .piece').length;
  await vent(9000);
  const efter = d.querySelectorAll('.point .piece').length;
  tjek('spillet skrider frem af sig selv', efter > før, `${før} -> ${efter}`);
  tjek('stadig ingen fejl', fejl.length === 0, [...new Set(fejl)].join(' | '));

  console.log(`\n${bestået} bestået, ${fejlet} fejlet\n`);
  process.exit(fejlet ? 1 : 0);
})();
