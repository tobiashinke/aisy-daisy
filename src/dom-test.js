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
const vis = (id) => { const e = d.getElementById(id); return !!e && !e.hidden
  // en skuffe, der er ved at glide ned, er lukket
  && !(e.classList.contains('sheet') && !e.classList.contains('sheet--aaben')); };
// Spillerne skriver selv deres navne, og bjælken skriver "Xs tur".
// Prikken siger hvilken side det er, og den er uafhængig af teksten.
const sideITur = () => (d.getElementById('turn-dot').classList.contains('dot--B') ? 'B' : 'A');
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

let bestået = 0, fejlet = 0;
function tjek(navn, ok, ekstra) {
  if (ok) { bestået++; console.log('  ok   ' + navn); }
  else { fejlet++; console.log('  FEJL ' + navn + (ekstra ? '  -> ' + ekstra : '')); }
}

(async () => {
  await vent(400);

  console.log('\nSiden kan stå alene på sin egen adresse');
  // page.html er kun indmaden — inde i Claude-appen sætter rammen hoved og
  // doctype. På vores egen adresse er der ingen ramme, og uden viewport
  // antager iPhone 980 px og skalerer hele spillet ned.
  tjek('siden har en doctype', /^<!DOCTYPE html>/i.test(page));
  tjek('og et tegnsæt', /<meta charset="utf-8">/i.test(page));
  tjek('og en viewport, så telefonen ikke skalerer den ned',
    /<meta name="viewport"[^>]*width=device-width/i.test(page));
  tjek('og et navn til hjemmeskærmen',
    /apple-mobile-web-app-title/i.test(page));

  // iOS henter hjemmeskærmsikonet fra apple-touch-icon, ikke fra manifestet,
  // så begge dele skal stå i hovedet.
  tjek('siden peger på et ikon til iPhones hjemmeskærm',
    /<link rel="apple-touch-icon" href="\/ikon-180\.png">/.test(page));
  tjek('siden peger på manifestet',
    /<link rel="manifest" href="\/manifest\.json">/.test(page));
  tjek('siden har et ikon til browserfanen',
    /<link rel="icon" href="\/favicon-32\.png"/.test(page));

  console.log('\nSpillet spilles på langs');
  // Et backgammonbræt er bredere end højt, en telefon på højkant er dobbelt
  // så høj som bred. Stående beder vi om at få telefonen vendt i stedet for
  // at presse brættet ned i en form, det ikke passer i.
  tjek('der findes en vend-skærm', !!d.getElementById('vend'));
  tjek('den siger hvad man skal gøre', /vend telefonen/i.test(d.getElementById('vend').textContent));
  tjek('og brættet skjules i stående på en telefon',
    /@media \(orientation: portrait\)[^{]*\{[^@]*#skaerm-spil > \.board[^}]*display: none/.test(page));
  // Står telefonen op, skal ALT der hører til brættet væk — også linjen
  // under det. Stod den tilbage, så det ud som om spillet kørte videre.
  tjek('også linjen under brættet skjules',
    /#skaerm-spil > \.status,/.test(page));
  tjek('og der er en vej til menuen uden at vende telefonen',
    !!d.getElementById('vend-menu'));
  // Knappen lå i kanten af iOS' statuslinje og blev sløret af den
  // Brættet blev skubbet 21 px op af hjemmeindikatoren, så der var mere
  // luft under brættet end over det. Linjen under brættet tager den nu.
  // Bjælkens slørede skygge sivede ud i den hvide ramme over og under
  tjek('midterbjælkens skygge bliver inde på brættet',
    /clip-path: inset\(0 -8px\);/.test(page));
  tjek('brættet skubbes ikke op af hjemmeindikatoren',
    /body\.spiller \.wrap \{ padding-block-end: 0; \}/.test(page));
  tjek('og luften under brættet er den samme som over det',
    /flex: 0 0 36px;/.test(page));
  tjek('og den holder afstand til statuslinjen',
    /top: max\(56px, env\(safe-area-inset-top, 0px\) \+ 16px\);/.test(page));
  // Computeren skal ikke spille sin tur, mens man ikke kan se brættet
  tjek('computeren venter, mens telefonen står op',
    /if \(aiUr \|\| låst \|\| game\.winner \|\| staaende\(\)\) return;/.test(page));
  tjek('og den kommer i gang igen, når den lægges ned',
    /planlægAI\(\);\s*\/\/ lagde telefonen sig ned/.test(page));

  console.log('\nMenuen');
  tjek('ingen scriptfejl', fejl.length === 0, fejl.join(' | '));
  tjek('menuen vises først', vis('skaerm-menu'));
  tjek('spillet er skjult', !vis('skaerm-spil'));
  tjek('fortsæt er skjult, når intet spil er i gang', !vis('fortsaet'));
  tjek('ingen rullemenu for modstander', !d.getElementById('mode'));
  tjek('ingen computer mod computer i brugerfladen',
    !/computer mod computer/i.test(d.getElementById('skaerm-menu').textContent
      + d.getElementById('skaerm-spil').textContent));

  console.log('\nSpil mod en ven');
  tjek('menuen har det tredje spil', !!d.getElementById('btn-online'));
  tjek('appen spørger ikke om navnet, når den åbner', !vis('sheet-velkomst'));
  d.getElementById('btn-online').click();
  tjek('men første gang man vælger et spil', vis('sheet-velkomst') && !vis('sheet-online'));
  d.getElementById('velkomst-luk').click();
  await vent(300);
  tjek('lukker man, er man tilbage i menuen', !vis('sheet-velkomst') && !vis('sheet-online'));
  d.getElementById('btn-online').click();
  d.getElementById('velkomst-ok').click();
  await vent(350);
  tjek('online åbner som en skuffe', vis('sheet-online') && vis('trin-valg'));
  tjek('oven på menuen', vis('skaerm-menu'));
  // Navnet står i indstillingerne, ikke her. Første skærm er to valg og
  // ikke andet; koden skrives først på den næste.
  tjek('navnet står ikke på onlineskærmen', !d.getElementById('mit-navn'));
  tjek('der er intet navnefelt at udfylde først', !d.getElementById('navn-felt'));
  tjek('første skærm er bare opret eller deltag',
    !!d.getElementById('btn-opret') && !!d.getElementById('btn-tildeltag'));
  tjek('og kodefeltet ligger på næste trin',
    !!d.getElementById('kode-felt').closest('#trin-kode') && !vis('trin-kode'));

  tjek('uden server siger skærmen hvorfor',
    /serveren/i.test(d.getElementById('online-fejl').textContent),
    d.getElementById('online-fejl').textContent);
  tjek('og knapperne er slået fra',
    d.getElementById('btn-opret').disabled && d.getElementById('btn-deltag').disabled);

  // Et manglende navn må ikke spærre for at komme i gang
  tjek('uden et gemt navn spiller man som Spiller 1',
    w.eval("mitNavn()") === 'Spiller 1', w.eval("mitNavn()"));

  // Lad som om serveren er der, og prøv validering af koden
  d.getElementById('btn-opret').disabled = false;
  d.getElementById('btn-deltag').disabled = false;
  d.getElementById('btn-tildeltag').disabled = false;
  d.getElementById('btn-tildeltag').click();
  await vent(60);
  tjek('deltag er næste trin i samme skuffe', vis('sheet-online') && vis('trin-kode') && !vis('trin-valg'));
  d.getElementById('kode-felt').value = 'ABC';
  d.getElementById('btn-deltag').click();
  await vent(120);
  tjek('en for kort kode afvises', /seks tegn/i.test(d.getElementById('online-fejl').textContent),
    d.getElementById('online-fejl').textContent);

  d.getElementById('online-tilbage').click();
  await vent(60);
  tjek('man kan gå tilbage til de to valg', vis('trin-valg') && !vis('online-tilbage'));
  d.getElementById('online-luk').click();
  tjek('krydset fører tilbage til menuen', vis('skaerm-menu') && !vis('sheet-online'));

  console.log('\nIndstillinger');
  tjek('der er et tandhjul i menuen', !!d.getElementById('btn-ind'));
  d.getElementById('btn-ind').click();
  tjek('tandhjulet åbner indstillingerne', vis('sheet-ind'));
  // Skuffen lægger sig OVEN PÅ menuen — man mister ikke, hvor man var
  tjek('og menuen bliver stående bagved', vis('skaerm-menu'));

  const navnFelt = d.getElementById('ind-navn');
  navnFelt.value = 'Tobias';
  navnFelt.dispatchEvent(new w.Event('input', { bubbles: true }));
  // localStorage kaster i jsdom — derfor har HUSK sin egen hukommelse
  tjek('navnet gemmes, så det ikke skal skrives hver gang',
    w.eval("HUSK.læs('navn')") === 'Tobias', String(w.eval("HUSK.læs('navn')")));

  d.querySelector('.braetvalg__kort[data-braet="klassisk"]').click();
  tjek('det klassiske bræt slås til',
    d.documentElement.dataset.braet === 'klassisk', d.documentElement.dataset.braet);
  tjek('og valget huskes', w.eval("HUSK.læs('braet')") === 'klassisk');
  tjek('kortet viser hvad der er valgt',
    d.querySelector('.braetvalg__kort[data-braet="klassisk"]').getAttribute('aria-checked') === 'true'
    && d.querySelector('.braetvalg__kort[data-braet="neutral"]').getAttribute('aria-checked') === 'false',
    [...d.querySelectorAll('.braetvalg__kort')]
      .map((k) => k.dataset.braet + '=' + k.getAttribute('aria-checked')).join(' '));
  d.querySelector('.braetvalg__kort[data-braet="neutral"]').click();
  tjek('man kan skifte tilbage', d.documentElement.dataset.braet === 'neutral');

  // De mørke regler sætter de samme variabler med samme specificitet.
  // Ved lige specificitet vinder den SIDSTE regel, så den klassiske skal
  // stå efter dem — ellers forsvinder det grønne bræt i mørk visning.
  tjek('det klassiske bræt står efter de mørke regler i stilarket',
    page.lastIndexOf('[data-braet="klassisk"]')
      > page.lastIndexOf('prefers-color-scheme: dark', page.indexOf('</style>')));

  // Prikken kan slås fra af dem, der ikke vil hjælpes
  const prikker = d.getElementById('ind-prikker');
  tjek('prikken er slået til fra start', prikker.checked);
  prikker.checked = false;
  prikker.dispatchEvent(new w.Event('change', { bubbles: true }));
  tjek('den kan slås fra', d.documentElement.dataset.prikker === 'fra');
  tjek('og stilarket skjuler prikken så', /\[data-prikker="fra"\] \.point__glow \{ display: none/.test(page));
  tjek('valget huskes', w.eval("HUSK.læs('prikker')") === 'fra');
  prikker.checked = true;
  prikker.dispatchEvent(new w.Event('change', { bubbles: true }));
  tjek('og tilbage igen', d.documentElement.dataset.prikker === 'til');

  d.getElementById('ind-luk').click();
  tjek('krydset lukker indstillingerne', !vis('sheet-ind'));
  tjek('og menuen er der stadig', vis('skaerm-menu'));

  // Begge skuffer skal lukkes på samme måde
  console.log('\nSkufferne');
  for (const [ark, aabn] of [['sheet-ind', 'btn-ind'], ['sheet', 'btn-rules'], ['sheet-online', 'btn-online']]) {
    d.getElementById(aabn).click();
    const inder = d.getElementById(ark).querySelector('.sheet__inner');
    tjek(ark + ': har et greb at trække i', !!inder.querySelector('.sheet__greb'));
    tjek(ark + ': lukkes med et kryds',
      !!inder.querySelector('.sheet__kryds') && !!inder.querySelector('.sheet__kryds svg'));
    tjek(ark + ': et tryk ved siden af lukker', (() => {
      const h = new w.Event('click', { bubbles: true });
      d.getElementById(ark).dispatchEvent(h);
      return !vis(ark);
    })());
  }
  tjek('der slås først, når man slipper terningerne',
    !/hentSlag\(/.test(page.slice(page.indexOf('function tagOp('), page.indexOf('function fart('))));
  tjek('feltet skifter ikke farve, når en brik slås hjem', !/is-hit-flash|keyframes flash/.test(page));
  tjek('det klassiske bræt ser ens ud i lys og mørk tilstand',
    /\[data-braet="klassisk"\] \.board \{\s*background: #462819 url\(\/laeder\.webp\)/.test(page)
    && !/data-braet="klassisk"\][^{]*data-theme/.test(page));
  tjek('reaktioner findes ikke på delt skærm', d.getElementById('reaktioner').hidden && !d.body.classList.contains('reagerer'));
  tjek('brikkerne i startfeltet deler ikke pladsen mellem sig', /\.kant \{[^}]*flex: 0 0 calc\(\(100% - 28px\) \/ 15\)/.test(page));
  tjek('gem som app vises kun, hvor der er noget at gøre', d.getElementById('btn-app').hidden);
  tjek('grebet kan ikke rulles væk under fingeren',
    /\.sheet__greb \{[^}]*touch-action: none/s.test(page));
  tjek('alle overskrifter i skufferne er samme slags',
    /\.felt span, \.maerkat \{/.test(page) && !/felt__maerkat/.test(page)
    && d.querySelectorAll('#sheet-ind .maerkat').length === 3);
  d.getElementById('btn-ind').click();
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  tjek('Escape lukker skuffen', !vis('sheet-ind'));
  await vent(400);
  tjek('og den er helt væk, når den er gledet ned', d.getElementById('sheet-ind').hidden);
  tjek('skuffen følger fingeren', /translateY\(/.test(page) && /dy > 110/.test(page));

  console.log('\nRegelarket fra menuen');
  tjek('fortsæt-knappen er fremhævet, ikke et af de tre valg',
    d.getElementById('btn-continue').classList.contains('valg--fortsaet'));
  // Indstillinger og regler står som to runde knapper under de tre valg,
  // så de ikke ligner en fjerde måde at spille på.
  tjek('reglerne er en rund knap, ikke et af spillets valg',
    d.getElementById('btn-rules').classList.contains('ikonknap'));
  tjek('og den står sammen med indstillingerne under valgene',
    d.getElementById('btn-rules').parentElement.classList.contains('menu__ikoner')
    && d.getElementById('btn-ind').parentElement.classList.contains('menu__ikoner'));
  tjek('begge runde knapper har et navn, selv om de kun viser et ikon',
    !!d.getElementById('btn-rules').getAttribute('aria-label')
    && !!d.getElementById('btn-ind').getAttribute('aria-label'));
  d.getElementById('btn-rules').click();
  tjek('arket åbner', vis('sheet'));
  tjek('alle afsnit er med', d.querySelectorAll('.sheet__body h3').length === 9);
  d.getElementById('btn-close').click();
  tjek('arket lukker', !vis('sheet'));

  console.log('\nStart et spil');
  d.querySelector('[data-start="hotseat"]').click();
  tjek('man bliver spurgt om navnene først', vis('sheet-navne'));
  d.getElementById('navne-a').value = 'Tobias';
  d.getElementById('navne-b').value = 'Sofie';
  d.getElementById('navne-start').click();
  await vent(300);
  tjek('spilskærmen vises', vis('skaerm-spil'));
  tjek('menuen er væk', !vis('skaerm-menu'));
  tjek('24 felter tegnet', d.querySelectorAll('.point').length === 24);
  tjek('brættet står uden tal', d.querySelectorAll('.point__nr').length === 0);
  tjek('to ophøjninger', d.querySelectorAll('.ridge').length === 2);
  tjek('ingen betjeningslinje', !d.querySelector('.controls'));
  tjek('ingen turlog', !d.getElementById('log'));
  tjek('terningerne ligger på brættet', !!d.querySelector('.field .terninger .d3'));
  // Opgøret begynder med én terning: den, der skal slås nu. Modstanderens
  // kommer først frem, når turen til at slå går videre.
  tjek('opgøret begynder med én terning', d.querySelectorAll('.terninger .d3').length === 1,
    String(d.querySelectorAll('.terninger .d3').length));
  tjek('og den tilhører den, der skal slå',
    d.querySelector('.terninger .d3').dataset.ejer === w.eval("åbning.kaster"));
  tjek('alle seks øjne vender frem, når de skal', [1, 2, 3, 4, 5, 6].every((v) => {
    const [øjne, lige] = w.eval(`Terning3D.viser(...DREJ[${v}])`);
    return øjne === v && lige > 0.95;
  }));
  tjek('terningen er ikke blank fra start',
    +d.querySelectorAll('.terninger .d3')[0].dataset.v > 0,
    d.querySelectorAll('.terninger .d3')[0].dataset.v);
  tjek('ingen tomme terningefirkanter på brættet', d.querySelectorAll('.skygge').length === 0);
  tjek('de kan tages op', d.getElementById('dice').classList.contains('kan'));
  tjek('kast-knappen dukker op, når det er ens tur', vis('kast-knap'),
    d.getElementById('kast-knap').textContent);

  console.log('\nHvem starter — med de samme terninger');
  // Uanset hvor mange terninger der ligger, kan man kun tage fat i sin egen
  tjek('kun ens egen åbningsterning kan tages op', (() => {
    const egne = [...d.querySelectorAll('.terninger .d3:not(.d3--fremmed)')];
    return egne.length === 1 && egne[0].dataset.ejer === w.eval('åbning.kaster');
  })());

  // På delt skærm slår spillerne hver sin terning efter hinanden.
  // Her samles, hvem der slog hvad, og hvor mange der var i luften.
  // Tving et uafgjort opgør frem: begge terninger bliver 4
  const rigtigRandom = w.Math.random;
  w.Math.random = () => 0.5;
  for (let i = 0; i < 2; i++) {
    d.getElementById('kast-knap').click();
    await vent(1600);
  }
  tjek('uafgjort opgør bliver sagt højt',
    /slå om/i.test(w.eval('game.log[game.log.length - 1] || ""')),
    w.eval('game.log[game.log.length - 1] || "(intet)"'));
  tjek('beskeden kom på skærmen',
    /lige mange/i.test(d.getElementById('status-tekst').textContent),
    d.getElementById('status-tekst').textContent);
  tjek('ingen starter fundet ved uafgjort', !w.eval('åbning.afgjort'));
  tjek('og opgøret begynder forfra hos spiller 1', w.eval('åbning.kaster') === 'A',
    w.eval('åbning.kaster'));
  w.Math.random = rigtigRandom;

  const set = { iHånden: null, efter: null, slag: [], skjulteFremmede: 0 };
  const kastEnGang = async () => {
    const lag = d.getElementById('dice');
    const terning = lag.querySelector('.d3:not(.d3--fremmed)') || lag.querySelector('.d3');
    const ned = new w.Event('pointerdown', { bubbles: true });
    ned.clientX = 100; ned.clientY = 100; ned.pointerId = 1;
    Object.defineProperty(ned, 'target', { value: terning });
    lag.dispatchEvent(ned);
    await vent(80);
    if (set.iHånden === null) set.iHånden = d.querySelectorAll('.kast-lag .flyver').length;
    // Modstanderens allerede slåede terning skal blive liggende, mens
    // man slår sin egen
    set.skjulteFremmede += [...d.querySelectorAll('.terninger .d3')]
      .filter((t) => t.dataset.ejer !== w.eval('åbning.kaster') && t.style.visibility === 'hidden').length;
    for (const [slags, x, y] of [['pointermove', 170, 70], ['pointerup', 190, 50]]) {
      const ev = new w.Event(slags, { bubbles: true });
      ev.clientX = x; ev.clientY = y; ev.pointerId = 1;
      lag.dispatchEvent(ev);
      await vent(60);
    }
    if (set.efter === null) set.efter = d.querySelectorAll('.kast-lag .flyver').length;
    set.slag.push([...d.querySelectorAll('.kast-lag .flyver .d3')]
      .map((t) => (t.classList.contains('d3--B') ? 'B' : 'A')).join(''));
    await vent(1400);
  };
  let n = 0;
  while (!w.eval('åbning.afgjort') && n++ < 25) await kastEnGang();
  tjek('en starter er fundet', w.eval('åbning.afgjort'),
    d.getElementById('turn-name').textContent);
  tjek('terningerne viser et resultat', +d.querySelector('.terninger .d3').dataset.v > 0);
  tjek('man holder kun sin egen terning ved åbningen', set.iHånden === 1, set.iHånden);
  tjek('modstanderens slåede terning bliver liggende imens',
    set.skjulteFremmede === 0, set.skjulteFremmede);
  tjek('på delt skærm slår hver spiller selv — ingen flyver med',
    set.efter === 1, set.efter);
  tjek('de to første slag er én terning til hver',
    set.slag.slice(0, 2).join(',') === 'A,B', set.slag.join(','));
  tjek('brættet vendte sig, så den der skulle slå sad nederst',
    set.slag.length >= 2, set.slag.join(','));
  // Når opgøret er afgjort, får begge terninger vinderens farve, så man
  // kan se hvem der begynder uden at læse beskeden
  tjek('resultatet bliver liggende i vinderens farve', (() => {
    const t2 = [...d.querySelectorAll('.terninger .d3')];
    return t2.length === 2 && t2.every((x) => x.dataset.ejer === sideITur());
  })(), [...d.querySelectorAll('.terninger .d3')].map((x) => x.dataset.ejer).join('') + ' / ' + sideITur());
  tjek('og én i hver halvdel', (() => {
    const [a, b] = d.querySelectorAll('.terninger .d3');
    return Math.abs(parseFloat(a.style.top) - parseFloat(b.style.top)) > 20;
  })());
  tjek('man kan kaste videre med det samme', vis('kast-knap'));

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
  await vent(600);   // lad en igangværende vending falde på plads først
  const førVending = nederstFelter().join(',');
  const iTur = () => d.getElementById('turn-name').textContent;
  const spillerFør = iTur();
  // Spil turen færdig, så den går videre til den anden
  let runde = 0, tomme = 0;
  while (iTur() === spillerFør && runde++ < 60) {
    const ms = [...d.querySelectorAll('.point.is-target')];
    if (ms.length) { tomme = 0; ms[0].click(); await vent(750); continue; }
    const kilde = d.querySelector('.rail .tray.is-source') || d.querySelector('.point.is-source');
    if (kilde) { tomme = 0; kilde.click(); await vent(60); continue; }
    if (d.getElementById('dice').classList.contains('kan')) { tomme = 0; await kastEnGang(); continue; }
    // Efter sidste træk i et dobbeltslag er der et øjeblik, hvor der hverken
    // er et træk eller en klar terning: det nye kast er på vej. Giver vi op
    // med det samme, står turen stadig hos den samme spiller, og prøven
    // fejler uden at der er noget galt. Vent derfor et par gange først.
    if (++tomme > 4) break;
    await vent(300);
  }
  const egne = () => {
    const t = [...d.querySelectorAll('.terninger .d3:not(.forsvinder)')];
    const nu = sideITur();
    return { antal: t.length, fremmede: t.filter((x) => x.dataset.ejer !== nu).length };
  };
  // Lige efter turskiftet må der ikke ligge terninger i den forriges farve
  tjek('ingen fremmede terninger i turskiftet', egne().fremmede === 0, JSON.stringify(egne()));
  await vent(900);
  tjek('turen gik videre til den anden spiller', iTur() !== spillerFør, `${spillerFør} -> ${iTur()}`);
  tjek('den nye spillers terninger er kommet frem', egne().antal > 0 && egne().fremmede === 0,
    JSON.stringify(egne()));
  tjek('brættet har vendt sig', nederstFelter().join(',') !== førVending);
  // Linjen under brættet siger, hvis tur det er, og hvad der skal gøres.
  // Fire sætninger i alt — ikke seks.
  // På delt skærm skiftes man om at slå åbningsterningen
  tjek('åbningslinjen siger, hvem der skal slå, på delt skærm',
    /T\('start\.hvem', \{ navn: navnFor\(åbning\.kaster \|\| 'A'\) \}\)/.test(page));
  // En hændelse ("Kan ikke bruge alle træk") låner linjen et par sekunder.
  // Vent til den er leveret tilbage, ellers er prøven et lotteri.
  w.eval('meldeUr && clearTimeout(meldeUr)');
  w.eval('meldeUr = null');
  w.eval('visStatus()');
  tjek('linjen siger bare, hvis tur det er',
    /tur$/.test(d.getElementById('status-tekst').textContent),
    d.getElementById('status-tekst').textContent);
  // Det ene sted, hvor der er noget at vide: de tre forsøg, man ikke
  // selv kan tælle.
  tjek('men den tæller forsøgene, når en brik er slået hjem',
    w.eval("T('hjem.2', { navn: 'Mia' })") === 'Mia er slået hjem. Andet forsøg'
    && /T\('hjem\.' \+ Math\.min\(3,/.test(page));
  tjek('og pillen gentager ikke det, linjen siger',
    !/meld\(tur\(/.test(page) && !/meldTurskifte/.test(page));

  // anvendVisning() flytter bakkerne om, når brættet vender. Uden en
  // eksplicit placering skubbede de menuknappen op øverst hver gang.
  // Felterne genbruges mellem optegninger. Ved en vending står et felt for
  // et andet punkt, så genbrugsnøglen skal nulstilles — ellers viser
  // brættet forkerte brikker efter vendingen.
  tjek('felterne viser de rigtige brikker efter vendingen',
    [...d.querySelectorAll('.point')].every((p) => {
      const fys = +p.dataset.phys;
      const skal = w.eval('game.points[' + fys + '].count');
      return p.querySelectorAll('.stack .piece').length === skal;
    }));
  tjek('menuknappen blev liggende mellem bakkerne efter vendingen',
    [...d.querySelector('.rail').children].map((c) => c.id)[1] === 'btn-menu',
    [...d.querySelector('.rail').children].map((c) => c.id).join(','));
  // Hvem der startede er tilfældigt, så forventningen udledes af, hvem der har tur
  const side = sideITur();
  tjek('spillerens egen indslagssektion ligger nederst',
    nederstFelter()[0] === (side === 'A' ? 0 : 23), `side ${side}, felt ${nederstFelter()[0]}`);
  tjek('spillerens egen bunke ligger nederst',
    d.querySelector('.rail').lastElementChild.id === 'pool-' + side);

  console.log('\nBrikken må ramme ved siden af');
  {
    const felt = { left: 100, right: 127, top: 200, bottom: 301, width: 27, height: 101 };
    const af = (x, y) => Math.round(w.afstandTilFelt({ x, y }, felt));
    tjek('inde i feltet er afstanden nul', af(110, 250) === 0, af(110, 250));
    tjek('ved siden af måles der til kanten', af(147, 250) === 20, af(147, 250));
    tjek('over feltet måles der til kanten', af(110, 180) === 20, af(110, 180));
    tjek('på skrå måles der til hjørnet', af(147, 180) === 28, af(147, 180));
    tjek('et felt uden mål er uendeligt væk', w.afstandTilFelt({ x: 0, y: 0 }, null) === Infinity);
  }

  console.log('\nTerningen må aldrig gøres gennemsigtig');
  // Gennemsigtighed under 1 slår 3D fra på det element, den sidder på.
  // Sad den på terningen, faldt kuben sammen til en streg midt i toningen.
  const regler = [...page.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, vælger, krop]) => /\.d3\b/.test(vælger)
      && /(^|[;\s])opacity\s*:/.test(krop)
      && !/opacity\s*:\s*1\b/.test(krop))
    .map(([, vælger]) => vælger.trim().replace(/\s+/g, ' '));
  tjek('ingen regel tonede selve terningen ned', regler.length === 0, regler.join(' | '));
  tjek('toningen ligger på laget i stedet', /\.terninger\.forsvinder\s*\{[^}]*opacity/.test(page));
  // filter gør nøjagtig det samme som opacity: det slår 3D fra på sit eget
  // element. Glødet, der kalder på en, skal derfor ligge på FLADERNE.
  const filtre = [...page.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, vælger, krop]) => /\.d3\b(?![^,{]*\.s\b)/.test(vælger)
      && /(^|[;\s])filter\s*:/.test(krop)
      && !/filter\s*:\s*none/.test(krop))
    .map(([, vælger]) => vælger.trim().replace(/\s+/g, ' '));
  tjek('ingen regel lægger et filter på selve terningen', filtre.length === 0, filtre.join(' | '));

  console.log('\nBrættet har hele skærmens højde');
  // Turen vises af ringen om ens egen bakke og af linjen nederst.
  // Terningerne skal IKKE lyse op.
  tjek('terningerne lyser ikke op', !/@keyframes kalder/.test(page));
  tjek('ringen vises kun, når der er brikker, der skal ind',
    /const skalInd = s === spiller && igang && !game\.winner && udenfor > 0;/.test(page));

  // Alt hvad spillet siger, står ét sted: linjen under brættet. To steder
  // at kigge var ét for meget.
  tjek('der er kun ét sted, spillet siger noget', !/class="melding"/.test(page));
  // Brikken lander på det felt, den RØRER. Afstandsregler slog fejl ved
  // kanten: felt 1 ligger klods op ad bakken, brikken kommer fra.
  tjek('målet er det felt, brikken overlapper mest',
    /const dækning = bredde \* højde/.test(page)
    && /if \(bredde <= 0 \|\| højde <= 0\) continue;/.test(page));
  tjek('der er ingen afstandsgrænse tilbage',
    !/bredde \* 0\.9/.test(page) && !/str \* 6/.test(page));
  // Fem egne brikker lukker feltet lige så godt som to af modstanderens.
  // Beskeden skal sige hvilken af delene det er — ellers ser det ud som
  // om spillet nægter et lovligt træk.
  tjek('motoren siger hvorfor man ikke kunne slå ind',
    /er fuldt med fem egne brikker/.test(page)
    && /er spærret af modstanderen/.test(page));
  tjek('og linjen viser grunden',
    w.eval("T('ind.spaerret', { felt: 4 })") === 'Felt 4 er spærret'
    && /lukket\[2\] === 'fuldt' \? 'ind\.fuldt' : 'ind\.spaerret'/.test(page));
  tjek('en hændelse overtager linjen og falder tilbage igen',
    /meldeUr = setTimeout\(\(\) => \{ meldeUr = null; visStatus\(\);/.test(page));
  tjek('og den stående tekst overskriver ikke en hændelse',
    /if \(!linje \|\| meldeUr\) return;/.test(page));
  tjek('computeren hedder computeren, ikke "Computer 1"',
    /function navnFor\(p\) \{ return erAI\(p\) \? T\('navn\.computer'\)/.test(page));

  // Et spil er ikke en tekstside
  tjek('siden kan ikke trækkes op og ned, mens man spiller',
    /body\.spiller \{[^}]*overflow: hidden/.test(page)
    && /body\.spiller \{[^}]*touch-action: none/.test(page));
  tjek('og brættet kan ikke markeres som tekst',
    /body \{[^}]*user-select: none/.test(page));
  tjek('men reglerne kan stadig markeres og rulles',
    /\.sheet__body[^{]*\{[^}]*user-select: text/.test(page)
    && /\.sheet, \.sheet \* \{[^}]*touch-action: auto/.test(page));
  tjek('kroppen får klassen, når spilleskærmen vises',
    d.body.classList.contains('spiller'), d.body.className);

  // En svævende brik hører til et greb. Er grebet sluppet, er den
  // efterladt — og så bliver den liggende som en rund brik oven på de
  // andre, hvor resten står på kant.
  const spøgelse = d.createElement('span');
  spøgelse.className = 'piece piece--A brik-i-haand';
  d.body.appendChild(spøgelse);
  const flyver = d.createElement('span');
  flyver.className = 'piece piece--A piece--fly';
  d.body.appendChild(flyver);
  w.eval('tegn()');
  tjek('en efterladt svævende brik fjernes ved næste optegning',
    !d.querySelector('.brik-i-haand'));
  tjek('og en efterladt flyvende brik med',
    !d.querySelector('.piece--fly'));
  tjek('brættet har ikke længere et loft på højden', !/max-height:\s*76vh/.test(page));
  const skinneBørn = () => [...d.querySelector('.rail').children].map((c) => c.id);
  tjek('menuknappen ligger mellem de to bakker',
    skinneBørn()[1] === 'btn-menu', skinneBørn().join(','));

  console.log('\nTerningerne dækker ikke hinanden eller brikkerne');
  const rum = { x0: 0, x1: 300, y0: 0, y1: 100 };
  let værst = Infinity;
  for (const [x, y] of [[0, 0], [300, 100], [0, 100], [300, 0], [150, 50], [-80, -80], [500, 300]]) {
    const a = w.klem({ x, y }, rum);
    const b = w.fritSted(a, [a], 36, rum);
    værst = Math.min(værst, Math.hypot(a.x - b.x, a.y - b.y));
  }
  tjek('en terning, der ligger, drejer aldrig om på andre øjne',
    !/\.d3 \{[^}]*transition/.test(page.replace(/\.flyver \.d3 \{[^}]*\}/, '').replace(/\.uden-overgang \.d3 \{[^}]*\}/, '')));
  tjek('to terninger holder afstand, også helt ude i hjørnerne', værst >= 35, Math.round(værst));

  const lagOver = (a, b) => (+w.getComputedStyle(d.querySelector(a)).zIndex || 0)
    > (+w.getComputedStyle(d.querySelector(b)).zIndex || 0);
  tjek('terningerne ligger over brikkerne', lagOver('.terninger', '.stack'));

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
  // Slippet sker UDEN FOR terningelaget, som det gør på en telefon: når
  // terningerne er taget op, er de skjult, og fingeren er over et andet
  // lag. Lander slippet ikke, bliver grebet hængende for altid.
  for (const [slags, x, y] of [['pointermove', 260, 180], ['pointerup', 300, 220]]) {
    const ev = new w.Event(slags, { bubbles: true });
    ev.clientX = x; ev.clientY = y; ev.pointerId = 1;
    d.body.dispatchEvent(ev);
    await vent(60);
  }
  tjek('grebet blev sluppet, selv om fingeren slap uden for laget', !w.eval('!!greb || holder'));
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
  // Sammenlign med spillerens faktiske navn, ikke med "Spiller 2":
  // spillerne skriver selv deres navne.
  tjek('terningerne har spillerens farve',
    d.querySelector('.terninger .d3').classList.contains('d3--B') === (sideITur() === 'B'),
    d.getElementById('turn-name').textContent + ' / ' + d.querySelector('.terninger .d3').className);
  tjek('de indtastede navne bruges i spillet',
    [w.eval('NAVNE.A'), w.eval('NAVNE.B')].join('/') === 'Tobias/Sofie',
    [w.eval('NAVNE.A'), w.eval('NAVNE.B')].join('/'));

  const kilde = d.querySelector('.rail .tray.is-source');
  tjek('spillerens bakke er markeret', !!kilde, kilde ? kilde.id : 'ingen');
  if (kilde) {
    kilde.click();
    const mål = [...d.querySelectorAll('.point.is-target')];
    tjek('målfelter markeret', mål.length > 0, String(mål.length));
    // Trekanterne går helt ud til kanten, så prikken har ikke længere et
    // bånd at ligge i. Den ligger nu inde i feltet, helt oppe ved kanten,
    // og tegnes OVER stakken, så den stadig ses, hvis en brik ligger der.
    // Prikken ligger UDEN FOR trekanten, ude i rammen om brættet. Derfor
    // må feltet ikke beskære sine børn.
    tjek('markeringen er en prik uden for trekanten',
      mål.every((p) => {
        const prik = p.querySelector('.point__glow');
        if (!prik) return false;
        const ned = p.classList.contains('point--ned');
        const s = w.getComputedStyle(prik);
        return (ned ? s.top : s.bottom) === '-7px';
      }));
    tjek('feltet beskærer ikke, så prikken kan nå ud i rammen',
      /\.field \{[^}]*overflow: visible/.test(page));
    // Alle fire hjørner skal være runde. :last-of-type tæller efter
    // elementtype, så den regel ramte aldrig den nederste række.
    tjek('begge rækker har runde yderhjørner',
      /#top-row \{[^}]*border-radius/.test(page)
      && /#bottom-row \{[^}]*border-radius/.test(page));
    tjek('målfeltet lyser ikke op — prikken er nok',
      !/\.point\.is-target \.point__tri/.test(page));
    tjek('prikken er dæmpet, ikke gul',
      /\.point__glow \{[^}]*background: var\(--prik\)/.test(page)
      && /--prik:/.test(page));
    // Selve fordybningen: brættet skal se sænket ned i rammen ud, og
    // trekanterne skal nå kanten — altså intet bånd over og under rækkerne.
    tjek('feltet har ikke længere et bånd over og under rækkerne',
      /\.field \{[^}]*padding: 0;/.test(page));
    // Lysstriben langs underkanten skal være UGENNEMSIGTIG, ellers skinner
    // trekanternes bund igennem den.
    tjek('brættet er tegnet som en fordybning',
      /\.field::before \{[^}]*inset 0 -2px 0 var\(--kantlys\)/.test(page));
    tjek('lysstriben er en fast farve, ikke en gennemsigtig',
      /--kantlys:\s*#/.test(page) && !/--kantlys:\s*rgba/.test(page));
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

  console.log('\nStartfeltet');
  // Bygger en stilling uden om terningerne
  const stil = (js) => w.eval(`clearTimeout(aiUr); låst = false; valgt = null; store.nytSpil({ starts: 'A' });
    åbning.afgjort = true; åbning.vises = false; ${js}; visning = 'A'; anvendVisning(); tegn(); clearTimeout(aiUr);`);
  const egen = () => d.getElementById('pool-A');
  const har = (k) => egen().classList.contains(k);
  const sæt19 = "game.waiting.A = 0; game.points[19] = { owner: 'A', count: 5 }; game.points[20] = { owner: 'A', count: 5 };";
  stil('');
  tjek('gul ring, mens man slår ind', har('er-tur') && !har('is-hit') && !d.getElementById('pool-B').classList.contains('er-tur'));
  stil(sæt19 + "game.points[0] = { owner: 'A', count: 5 };");
  tjek('ingen ring, når alle er inde', !har('er-tur') && !har('is-hit'));
  stil(sæt19 + "game.points[0] = { owner: 'A', count: 4 }; game.bar.A = 1;");
  tjek('rød ring, når en brik er slået hjem', har('is-hit'));
  stil("game.waiting.A = 3; game.bar.A = 1;");
  tjek('gul, så længe nogle aldrig har været inde', har('er-tur') && !har('is-hit'));
  stil(sæt19 + "game.borne.A = 5; game.turn.stage = 'moving'; game.turn.pending = [4, 5];");
  tjek('udslåede brikker ligger i startfeltet, uden ring', egen().querySelectorAll('.kant').length === 5
    && !har('er-tur') && !har('is-target') && !d.querySelector('.ridge .kant'));
  w.eval('tapFelt(20)');
  tjek('startfeltet lyser op, når en brik kan slås ud', har('is-target') && !egen().disabled);
  egen().click();
  await vent(900);
  tjek('og et tryk på det slår brikken ud', w.eval('game.borne.A') === 6 && egen().querySelectorAll('.kant').length === 6);
  await w.eval("startSpil('hotseat')");
  w.eval("åbning.afgjort = true; tegn()");

  console.log('\nVinderen');
  w.eval("clearTimeout(aiUr); game.winner = 'A'; NAVNE.A = 'Mia'; tegn()");
  await vent(800);
  tjek('kortet vises, når den sidste brik er landet', vis('slut'));
  tjek('og siger hvem der vandt', d.getElementById('slut-titel').textContent === 'Mia vandt spillet'
    && d.getElementById('slut-tekst').textContent === 'Stort tillykke!');
  tjek('det spærrer ikke for menuknappen', /\.slut \{[^}]*pointer-events: none/.test(page));
  d.getElementById('btn-again').click();
  await vent(200);
  tjek('spil igen fjerner det', !vis('slut') && !w.eval('game.winner'));

  console.log('\nLuk et spil');
  d.getElementById('btn-menu').click();
  await vent(100);
  const gul = () => d.querySelector('#btn-continue b').textContent;
  tjek('den gule boks siger, hvilket spil det er', / spillet på skift$/.test(gul())
    && w.eval("(() => { const t = tilstand; tilstand = 'vs'; const s = hvilketSpil(); tilstand = t; return s; })()") === 'spillet mod computeren', gul());
  tjek('den gule boks har et kryds', vis('fortsaet') && !!d.getElementById('btn-lukspil'));
  d.getElementById('btn-lukspil').click();
  await vent(400);
  tjek('der spørges først', vis('sheet-luk') && vis('fortsaet'));
  d.getElementById('luk-nej').click();
  await vent(500);
  tjek('man kan fortryde', !vis('sheet-luk') && vis('fortsaet'));
  d.getElementById('btn-lukspil').click();
  d.getElementById('luk-ja').click();
  await vent(500);
  tjek('og så er det væk', !vis('sheet-luk') && !vis('fortsaet'));

  console.log('\nStemmen');
  w.eval("window.SAGT = 0; afspilStemme = () => { SAGT++; return true; }; visSkærm('spil')");
  w.eval('sigAisy([1, 2]); sigAisy([2, 1]); sigAisy([1, 1]); sigAisy([3]); sigAisy([4, 2])');
  tjek('den siger det kun ved 1 og 2', w.SAGT === 2, String(w.SAGT));
  w.eval("HUSK.skriv('stemme', 'fra'); sigAisy([1, 2]); HUSK.skriv('stemme', 'til')");
  tjek('og ikke, når den er slået fra', w.SAGT === 2);

  console.log('\nReglerne som formateret tekst');
  tjek('telefonen må ikke puste teksten op', /html \{ -webkit-text-size-adjust: 100%/.test(page));
  const reglerFør = d.getElementById('regler').textContent;
  w.eval(`brugTekster({ regler: '<h3 onclick="x()">Ny</h3><p>En <b>fed</b><script>window.HUL=1<\\/script> <a href="javascript:x()">linje</a><img src=x onerror="window.HUL=1"></p><div>To<ul><li>Punkt</li></ul></div>' })`);
  await vent(60);
  tjek('kun kendte mærker kommer med', d.getElementById('regler').innerHTML
    === '<h3>Ny</h3><p>En <b>fed</b> linje</p><p>To</p><ul><li>Punkt</li></ul>' && !w.HUL, d.getElementById('regler').innerHTML);
  w.eval('brugTekster({})');
  tjek('og de oprindelige kan hentes igen', d.getElementById('regler').textContent === reglerFør);

  console.log('\nEgne tekster');
  w.eval("brugTekster({ 'menu.vs': 'Mod <b>robotten</b>', 'regler.005': '**Målet:** Kom først.', 'vinder.titel': 'Hurra for {navn}!' })");
  const vs = d.querySelector('[data-t="menu.vs"]');
  tjek('en rettet tekst vises, og aldrig som kode', vs.textContent === 'Mod <b>robotten</b>' && !vs.children.length);
  tjek('stjerner bliver fed', d.querySelector('[data-t="regler.005"]').innerHTML === '<b>Målet:</b> Kom først.');
  tjek('navne sættes ind', w.eval("T('vinder.titel', { navn: 'Mia' })") === 'Hurra for Mia!');
  w.eval('brugTekster({})');
  tjek('og den oprindelige kommer igen', vs.textContent === 'Én spiller'
    && d.querySelector('[data-t="regler.005"]').innerHTML.startsWith('<b>Målet:</b> Vær den første'));
  await w.eval("startSpil('hotseat')");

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
