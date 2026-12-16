/* Aisy Daisy — brættet.
 * Al regellogik ligger i Engine. Her er kun visning og berøring.
 *
 * Brættets geometri på skærmen:
 *   Nederste række, venstre -> højre: fysisk felt 0..11
 *   Øverste række,  venstre -> højre: fysisk felt 23..12
 * Så løber rejsen uafbrudt: ud ad bunden, op i højre side, tilbage langs toppen.
 * A slår ind nederst til venstre og slår ud øverst til venstre. B gør det modsatte.
 * Midt i hver række sidder ophøjningen, hvor de udslåede brikker lægges.
 *
 * Navnene nedenfor må ikke hedde top eller bund alene: `top` findes allerede som
 * indbygget egenskab i browseren, og en const med samme navn stopper hele scriptet.
 */

const NAVNE = { A: 'Spiller 1', B: 'Spiller 2' };
const nederstRække = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const øverstRække = [23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12];

// Alt, der ændrer spillet, går gennem store — ikke direkte i motoren.
// Det er dét, der gør, at det samme bræt kan køre lokalt og over en server.
let store = createLocalStore();
let game = store.game;
store.lyt((g) => { game = g; });

let valgt = null;          // null | {slags:'pulje'} | {slags:'felt', felt:n}
let låst = false;          // mens en brik glider
let tilstand = 'hotseat';  // hotseat | vs | auto
let aiUr = null;
let åbning = { afgjort: false, A: null, B: null, besked: '' };

const el = (id) => document.getElementById(id);

function erAI(p) { return tilstand === 'auto' || (tilstand === 'vs' && p === 'B'); }

function sætNavne() {
  NAVNE.A = tilstand === 'auto' ? 'Computer 1' : 'Spiller 1';
  NAVNE.B = tilstand === 'hotseat' ? 'Spiller 2' : tilstand === 'auto' ? 'Computer 2' : 'Computeren';
}

// ------------------------------------------------------------------ opbygning

function byggBræt() {
  const lav = (fysiske, retning, bakkeId) => {
    const række = document.createElement('div');
    række.className = 'row row--' + retning;
    fysiske.forEach((f, i) => {
      if (i === 6) {
        const bakke = document.createElement('button');
        bakke.className = 'ridge';
        bakke.id = bakkeId;
        bakke.type = 'button';
        bakke.innerHTML = '<span class="ridge__label"></span><span class="ridge__pieces"></span>';
        // id'et skifter, når brættet vender — så det læses ved klikket, ikke her
        bakke.addEventListener('click', () => tapBakke(bakke.id.slice(-1)));
        række.appendChild(bakke);
      }
      const p = document.createElement('button');
      p.className = 'point point--' + retning + (i % 2 ? ' point--alt' : '');
      p.dataset.phys = f;
      p.type = 'button';
      p.innerHTML = '<span class="point__tri"></span><span class="point__glow"></span>'
                  + '<span class="point__nr"></span><span class="stack"></span>';
      p.addEventListener('click', () => tapFelt(+p.dataset.phys));
      række.appendChild(p);
    });
    return række;
  };
  el('top-row').replaceWith(lav(øverstRække, 'ned', 'off-A'));
  el('bottom-row').replaceWith(lav(nederstRække, 'op', 'off-B'));
  const rækker = document.querySelectorAll('.row');
  rækker[0].id = 'top-row';
  rækker[1].id = 'bottom-row';
}

// ------------------------------------------------------------------ perspektiv
/* Hver skærm viser brættet fra sin egen spillers side: ens egen indslags-
 * sektion nederst, ens egen udslagsbakke øverst, ens egen bunke forneden.
 *
 * På en delt skærm vender pladen, når turen går videre: der sidder to
 * mennesker ved den samme enhed, og hver af dem skal se sin egen bane
 * nederst. Vendingen er samtidig turskiftet — man kan se på brættet, at
 * det er blevet ens tur, uden at læse et navn.
 *
 * Online ligger perspektivet fast: der er kun én spiller ved skærmen, og
 * en plade, der vender af sig selv, ville være forvirrende.
 *
 * Spiller 2's rejse er en spejling af spiller 1's, så et perspektivskift
 * er ikke andet end at de to rækker bytter plads.
 */

let visning = 'A';

function ønsketVisning() {
  if (store.slags === 'server') return store.minSide() || 'A';   // sin egen plads
  if (tilstand === 'hotseat') return game.turn.player;           // delt skærm: følger turen
  return 'A';                                                    // mod computeren: altid ens egen side
}

function anvendVisning() {
  const nederst = visning === 'A' ? nederstRække : øverstRække;
  const øverst  = visning === 'A' ? øverstRække : nederstRække;
  const rækker = document.querySelectorAll('.row');
  [øverst, nederst].forEach((liste, i) => {
    const felter = rækker[i].querySelectorAll('.point');
    liste.forEach((fys, j) => { felter[j].dataset.phys = fys; });
  });
  // Udslagsbakken hører til den række, hvor spillerens sidste sektion ligger
  rækker[0].querySelector('.ridge').id = 'off-' + visning;
  rækker[1].querySelector('.ridge').id = 'off-' + Engine.other(visning);
  // Den ventende bunke ligger ved ens egen indslagssektion, altså nederst
  const skinne = document.querySelector('.rail');
  skinne.appendChild(el('pool-' + Engine.other(visning)));
  skinne.appendChild(el('pool-' + visning));
}

let vender = false;

function sikrVisning(animer) {
  const ønsket = ønsketVisning();
  if (ønsket === visning || vender) return;

  const dæmpet = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!animer || dæmpet) {
    visning = ønsket;
    anvendVisning();
    return;
  }

  // Pladen drejes om sin vandrette akse, og indholdet byttes, mens den står på kant.
  vender = true;
  const plade = document.querySelector('.field');
  plade.classList.add('vender');
  setTimeout(() => { visning = ønsket; anvendVisning(); tegn(); }, 250);
  setTimeout(() => { plade.classList.remove('vender'); vender = false; }, 520);
}

// ------------------------------------------------------------------ visning
// ------------------------------------------------------------------ visning

// På brættet ses brikken oppefra. I bakkerne står den oprejst på kant,
// som den gør i et rigtigt bræt.
function brikker(antal, ejer) {
  let html = '';
  for (let i = 0; i < antal; i++) html += `<span class="piece piece--${ejer}"></span>`;
  return html;
}

function kantBrikker(antal, ejer, flad) {
  let html = '';
  const ekstra = flad ? ' kant--flad' : '';
  for (let i = 0; i < antal; i++) html += `<span class="kant kant--${ejer}${ekstra}"></span>`;
  return html;
}

function tegn() {
  if (!låst && !hånd) sikrVisning(true);
  const t = game.turn;
  const spiller = t.player;
  const igang = åbning.afgjort;
  const træk = (låst || !igang) ? [] : Engine.legalMoves(game);

  const kanVælges = new Set();
  const puljeKanVælges = træk.some((m) => m.type === 'enter' || m.type === 'reenter');
  træk.forEach((m) => { if (m.from !== null) kanVælges.add(m.from); });

  let mål = [];
  if (valgt && valgt.slags === 'pulje') {
    mål = træk.filter((m) => m.type === 'enter' || m.type === 'reenter');
  } else if (valgt && valgt.slags === 'felt') {
    mål = træk.filter((m) => m.from === valgt.felt);
  }
  const målFelter = new Map();
  let målUdslag = null;
  mål.forEach((m) => {
    if (m.type === 'bearoff') målUdslag = m;
    else målFelter.set(m.to, m);
  });

  // Felterne
  document.querySelectorAll('.point').forEach((p) => {
    const fys = +p.dataset.phys;
    const felt = Engine.fieldOf(spiller, fys);
    const punkt = game.points[fys];
    const erMål = målFelter.has(felt);
    p.querySelector('.point__nr').textContent = felt;
    // Markeringen lægges sidst i stakken, så den altid ligger oven på de brikker der står der
    p.querySelector('.stack').innerHTML = punkt.count ? brikker(punkt.count, punkt.owner) : '';
    p.classList.toggle('is-source', kanVælges.has(felt) && !valgt);
    p.classList.toggle('is-selected', !!valgt && valgt.slags === 'felt' && valgt.felt === felt);
    p.classList.toggle('is-target', erMål);
    p.classList.toggle('is-exit', felt >= 19);
    p.disabled = !(kanVælges.has(felt) || erMål || (valgt && valgt.slags === 'felt' && valgt.felt === felt));
  });

  // De ventende brikker i skinnen, og de udslåede på ophøjningen
  for (const s of ['A', 'B']) {
    const pulje = el('pool-' + s);
    const udenfor = game.waiting[s] + game.bar[s];
    pulje.querySelector('.tray__label').textContent = NAVNE[s] + ' venter';
    pulje.querySelector('.tray__pieces').innerHTML =
      udenfor ? kantBrikker(udenfor, s, false) : '<span class="tray__empty">alle inde</span>';
    pulje.querySelector('.tray__count').textContent =
      game.bar[s] > 0 ? `${udenfor} · ${game.bar[s]} slået hjem` : `${udenfor}`;
    pulje.classList.toggle('is-hit', game.bar[s] > 0);
    pulje.classList.toggle('is-source', s === spiller && puljeKanVælges && !valgt);
    pulje.classList.toggle('is-selected', s === spiller && !!valgt && valgt.slags === 'pulje');
    pulje.disabled = !(s === spiller && (puljeKanVælges || (valgt && valgt.slags === 'pulje')));

    const bakke = el('off-' + s);
    bakke.querySelector('.ridge__label').textContent = `${game.borne[s]}/15`;
    bakke.querySelector('.ridge__pieces').innerHTML = kantBrikker(game.borne[s], s, true);
    bakke.title = `${NAVNE[s]}: ${game.borne[s]} af 15 slået ud`;
    bakke.classList.toggle('is-target', !!målUdslag && s === spiller);
    bakke.disabled = !(målUdslag && s === spiller);
  }

  // Før åbningskastet har ingen tur endnu — så står der ikke et navn.
  el('turn-name').textContent = igang ? NAVNE[spiller] : 'Hvem begynder?';
  el('turn-dot').className = 'dot dot--' + spiller;
  el('turn-dot').hidden = !igang;
  tegnTerninger();
  tegnKnapper();
  meldNytILoggen();

  el('banner').hidden = !game.winner;
  if (game.winner) el('banner-text').textContent = `${NAVNE[game.winner]} har slået alle 15 brikker ud.`;
  opdaterMenu();

  planlægAI();
}

/* Terningerne ligger på brættet som genstande, ikke som ikoner i en linje.
 * De er ægte terninger i rummet: seks sider, og den side, der skal vises,
 * drejes frem. Det er dét, der gør, at de kan trille undervejs. */

const SIDER = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

// Hvordan terningen skal drejes, for at en given side vender frem
const DREJ = {
  1: [0, 0], 2: [0, -90], 3: [-90, 0],
  4: [90, 0], 5: [0, 90], 6: [0, 180],
};

function lavTerning(ejer) {
  const t = document.createElement('span');
  t.className = 'd3' + (ejer ? ' d3--' + ejer : '');
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const side = document.createElement('i');
    side.className = 's s' + n;
    for (let i = 0; i < 9; i++) {
      const pip = document.createElement('i');
      if (SIDER[n].includes(i)) pip.className = 'on';
      side.appendChild(pip);
    }
    t.appendChild(side);
  }
  return t;
}

/* Kun en antydning af hældning. Ser man terningen for meget fra siden, kan
 * man ikke læse, hvad den landede på — og det er hele pointen med den. */
function drej(v, ekstra = 0) {
  const [x, y] = DREJ[v] || DREJ[1];
  return `rotateX(-7deg) rotateY(9deg) rotateX(${x + ekstra * 0.3}deg) rotateY(${y + ekstra}deg)`;
}

// Hvor terningerne ligger. Ens egen halvdel er altid den nederste.
let terningSteder = [{ x: 60, y: 66 }, { x: 74, y: 71 }];

/* Åbningskastet er én terning til hver spiller, og man skal kunne se dem
 * samtidig. Derfor ligger de i hver sin halvdel, i hver sin farve. */
function åbningsSteder() {
  const egenNederst = visning;
  return [
    { x: 66, y: egenNederst === 'A' ? 66 : 22, ejer: 'A' },
    { x: 66, y: egenNederst === 'A' ? 22 : 66, ejer: 'B' },
  ];
}

function tegnTerninger() {
  const t = game.turn;
  const lag = el('dice');
  const sidste = t.rolls[t.rolls.length - 1];

  const åbner = !åbning.afgjort;

  // Hvilke værdier vises? Før første kast viser de noget, så man kan se hvad det er.
  let værdier, ejere, steder;
  if (åbner) {
    værdier = [åbning.A || 5, åbning.B || 2];
    ejere = ['A', 'B'];
    steder = åbningsSteder();
  } else {
    værdier = sidste ? (sidste.single ? [sidste.dice[0]] : sidste.dice) : [5, 2];
    ejere = værdier.map(() => t.player);
    steder = terningSteder;
  }

  while (lag.querySelectorAll('.d3').length > værdier.length) lag.querySelector('.d3').remove();
  while (lag.querySelectorAll('.d3').length < værdier.length) lag.appendChild(lavTerning());

  const kastbar = kanKaste();
  lag.classList.toggle('kan', kastbar);

  const rest = sidste && !åbner ? [...t.pending] : [];
  lag.querySelectorAll('.d3').forEach((d, i) => {
    const v = værdier[i];
    const sted = steder[i] || steder[0];
    d.style.left = sted.x + '%';
    d.style.top = sted.y + '%';
    if (!greb) d.style.transform = drej(v, sted.vri || 0);
    d.dataset.v = v;
    d.classList.toggle('d3--B', ejere[i] === 'B');

    // En brugt terning falmer. Ved dobbeltslag tæller prikkerne i stedet.
    let brugt = false;
    if (sidste && !åbner && !sidste.isDouble && !sidste.single) {
      const j = rest.indexOf(v);
      if (j >= 0) rest.splice(j, 1); else brugt = true;
    }
    d.classList.toggle('brugt', brugt);
  });

  tegnTrækTilbage(sidste, t.pending.length);
  tegnSkyggeterninger();
}

// Modstanderens terningeplads, skåret ned i brættet på den modsatte halvdel
function tegnSkyggeterninger() {
  const lag = el('dice');
  let skygger = lag.querySelectorAll('.skygge');
  if (skygger.length !== 2) {
    lag.querySelectorAll('.skygge').forEach((s) => s.remove());
    for (let i = 0; i < 2; i++) {
      const s = document.createElement('span');
      s.className = 'skygge';
      lag.appendChild(s);
    }
    skygger = lag.querySelectorAll('.skygge');
  }
  const skjul = !åbning.afgjort;   // under åbningen har begge halvdele en rigtig terning
  skygger.forEach((s, i) => {
    s.hidden = skjul;
    const sted = terningSteder[i] || terningSteder[0];
    s.style.left = sted.x + '%';
    s.style.top = (100 - sted.y - 10) + '%';
  });
}

function tegnTrækTilbage(sidste, tilbage) {
  const lag = el('dice');
  let prikker = lag.querySelector('.traek-tilbage');
  const fire = sidste && (sidste.isDouble || sidste.single);
  if (!fire) { if (prikker) prikker.remove(); return; }
  if (!prikker) {
    prikker = document.createElement('span');
    prikker.className = 'traek-tilbage';
    lag.appendChild(prikker);
  }
  const sted = terningSteder[0];
  prikker.style.left = sted.x + '%';
  prikker.style.top = (sted.y + 13) + '%';
  prikker.innerHTML = Array.from({ length: 4 }, (_, i) => `<i${i < tilbage ? ' class="on"' : ''}></i>`).join('');
}

// ------------------------------------------------------------------ meldinger
/* En kort besked hen over brættet, når noget sker. Den erstatter turloggen:
 * man får at vide hvad der skete, i det øjeblik det sker, i stedet for at
 * skulle lede efter det i en liste. */

let sidsteLog = 0;
let meldeUr = null;

function meld(tekst, stor) {
  const m = el('melding');
  m.textContent = tekst;
  m.className = 'melding' + (stor ? ' stor' : '');
  m.hidden = false;
  clearTimeout(meldeUr);
  meldeUr = setTimeout(() => { m.hidden = true; }, stor ? 2600 : 2000);
}

function meldNytILoggen() {
  if (game.log.length <= sidsteLog) { sidsteLog = game.log.length; return; }
  const linje = game.log[game.log.length - 1]
    .replace(/\bA\b/g, NAVNE.A).replace(/\bB\b/g, NAVNE.B);
  sidsteLog = game.log.length;
  // Kun det, der er værd at afbryde for
  if (/Aisy Daisy/.test(linje)) return meld('Aisy Daisy!', true);
  if (/begynder|går videre|går tabt|vinder|forsøg/i.test(linje)) meld(linje);
}

function tegnKnapper() {
  const t = game.turn;
  // Knappen dukker op, når det er ens tur, og forsvinder, når der er kastet.
  // Den er både en knap og den tydeligste besked om, at man er på.
  const knap = el('kast-knap');
  const kastbar = kanKaste() && !greb;
  knap.hidden = !kastbar;
  knap.textContent = !åbning.afgjort
    ? 'Kast om hvem der begynder'
    : t.stage === 'await-roll-one' ? 'Kast én terning' : 'Kast terningerne';

  if (åbning.afgjort && erAI(t.player) && !game.winner) {
    el('turn-name').textContent = NAVNE[t.player] + ' tænker…';
  }
}

// ------------------------------------------------------------------ åbningskast
/* Det første kast i spillet bruger de samme terninger som alle andre kast.
 * Man lærer ét greb og bruger det hele vejen igennem. */

function afgørStart() {
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  åbning.A = a;
  åbning.B = b;
  if (a === b) {
    åbning.besked = 'Lige mange øjne – kast igen';
    return null;
  }
  const starter = a > b ? 'A' : 'B';
  åbning.besked = `${NAVNE[starter]} begynder`;
  åbning.afgjort = true;
  return starter;
}

// ------------------------------------------------------------------ berøring

function spilbar() {
  if (netopFlyttet) return false;
  return åbning.afgjort && !låst && !game.winner
    && !erAI(game.turn.player)
    && store.kanHandle(game.turn.player);
}

function tapFelt(fys) {
  if (!spilbar()) return;
  const spiller = game.turn.player;
  const felt = Engine.fieldOf(spiller, fys);
  const træk = Engine.legalMoves(game);

  if (valgt) {
    const kilde = valgt.slags === 'pulje' ? null : valgt.felt;
    const m = træk.find((x) => x.from === kilde && x.to === felt);
    if (m) return udfør(m);
  }
  if (træk.some((m) => m.from === felt)) {
    valgt = { slags: 'felt', felt };
    tegn();
    return;
  }
  valgt = null;
  tegn();
}

function tapPulje(s) {
  if (!spilbar() || s !== game.turn.player) return;
  const træk = Engine.legalMoves(game);
  if (!træk.some((m) => m.type === 'enter' || m.type === 'reenter')) return;
  valgt = valgt && valgt.slags === 'pulje' ? null : { slags: 'pulje' };
  tegn();
}

function tapBakke(s) {
  if (!spilbar() || s !== game.turn.player) return;
  if (!valgt || valgt.slags !== 'felt') return;
  const m = Engine.legalMoves(game).find((x) => x.type === 'bearoff' && x.from === valgt.felt);
  if (m) udfør(m);
}

/* Brikken løftes, når man holder den, og følger fingeren. Udgangsfeltet
 * tones ned, så man kan se, hvor den kom fra. Slipper man over et muligt
 * felt, lander den dér. Slipper man andre steder, går den tilbage.
 *
 * Et almindeligt tryk virker stadig: tryk på brikken, tryk på feltet. */

let brikGreb = null;
let netopFlyttet = false;   // så et slip ikke også tæller som et tryk

function feltUnder(x, y) {
  const e = document.elementFromPoint(x, y);
  return e ? e.closest('.point, .ridge') : null;
}

function kobBrikker() {
  const bræt = document.querySelector('.board');

  bræt.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.d3') || e.target.closest('.kast-knap')) return;
    if (!spilbar()) return;

    const spiller = game.turn.player;
    const træk = Engine.legalMoves(game);
    const pulje = e.target.closest('.tray');
    const p = e.target.closest('.point');

    let kilde = null, øverst = null, vært = null;

    // I indslagsfasen kommer brikken fra bunken, ikke fra brættet.
    if (pulje && pulje.id === 'pool-' + spiller
        && træk.some((m) => m.type === 'enter' || m.type === 'reenter')) {
      kilde = { slags: 'pulje' };
      øverst = pulje.querySelector('.kant:last-of-type');
      vært = pulje;
    } else if (p) {
      const felt = Engine.fieldOf(spiller, +p.dataset.phys);
      if (træk.some((m) => m.from === felt)) {
        kilde = { slags: 'felt', felt };
        øverst = p.querySelector('.stack .piece:last-of-type');
        vært = p;
      }
    }
    if (!kilde) return;

    valgt = kilde;
    tegn();

    const r = (øverst || vært).getBoundingClientRect();
    const str = Math.max(18, kilde.slags === 'pulje' ? r.height || 22 : r.width || 22);
    const flyder = document.createElement('span');
    flyder.className = 'piece piece--' + spiller + ' brik-i-haand';
    flyder.style.width = str + 'px';
    flyder.style.height = str + 'px';
    document.body.appendChild(flyder);

    brikGreb = { kilde, vært, flyder, str, flyttet: false, x0: e.clientX, y0: e.clientY };
    vært.classList.add('er-loeftet');
    flytBrik(e.clientX, e.clientY);
  });

  bræt.addEventListener('pointermove', (e) => {
    if (!brikGreb) return;
    if (Math.hypot(e.clientX - brikGreb.x0, e.clientY - brikGreb.y0) > 5) brikGreb.flyttet = true;
    flytBrik(e.clientX, e.clientY);
  });

  const slip = (e) => {
    if (!brikGreb) return;
    const g = brikGreb;
    brikGreb = null;
    g.flyder.remove();
    g.vært.classList.remove('er-loeftet');

    // Et tryk uden bevægelse er et valg — det klarer det almindelige klik.
    if (!g.flyttet) { tegn(); return; }

    netopFlyttet = true;
    setTimeout(() => { netopFlyttet = false; }, 0);

    const fra = g.kilde.slags === 'pulje' ? null : g.kilde.felt;
    const træk = Engine.legalMoves(game).filter((m) => m.from === fra);
    const mål = feltUnder(e.clientX, e.clientY);

    if (mål && mål.classList.contains('ridge') && mål.id === 'off-' + game.turn.player) {
      const ud = træk.find((m) => m.type === 'bearoff');
      if (ud) return udfør(ud);
    } else if (mål && mål.classList.contains('point')) {
      const felt = Engine.fieldOf(game.turn.player, +mål.dataset.phys);
      const m = træk.find((x) => x.to === felt);
      if (m) return udfør(m);
    }
    valgt = null;
    tegn();
  };
  bræt.addEventListener('pointerup', slip);
  bræt.addEventListener('pointercancel', slip);
}

function flytBrik(x, y) {
  if (!brikGreb) return;
  brikGreb.flyder.style.left = (x - brikGreb.str / 2) + 'px';
  brikGreb.flyder.style.top = (y - brikGreb.str * 0.9) + 'px';
}

async function udfør(m) {
  const spiller = game.turn.player;
  const fraEl = m.from === null
    ? el('pool-' + spiller)
    : document.querySelector(`.point[data-phys="${Engine.phys(spiller, m.from)}"]`);
  const fraRect = fraEl.getBoundingClientRect();

  valgt = null;
  try {
    await store.træk(m);
  } catch (e) {
    tegn();
    return;
  }
  tegn();

  const tilEl = m.type === 'bearoff'
    ? el('off-' + spiller)
    : document.querySelector(`.point[data-phys="${Engine.phys(spiller, m.to)}"]`);
  glid(fraRect, tilEl, spiller, m.hit);
}

// Brikken glider fra sit gamle sted til sit nye.
function glid(fraRect, tilEl, spiller, ramte) {
  const dæmpet = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (dæmpet) return;
  const brik = tilEl.querySelector('.piece:last-of-type') || tilEl.querySelector('.borne:last-of-type');
  const tilRect = (brik || tilEl).getBoundingClientRect();
  const fly = document.createElement('span');
  fly.className = 'piece piece--' + spiller + ' piece--fly';
  const str = Math.max(12, brik ? brik.offsetWidth : 24);
  fly.style.width = fly.style.height = str + 'px';
  fly.style.left = (fraRect.left + fraRect.width / 2 - str / 2) + 'px';
  fly.style.top = (fraRect.top + fraRect.height / 2 - str / 2) + 'px';
  document.body.appendChild(fly);
  if (brik) brik.style.visibility = 'hidden';
  låst = true;
  tegnKnapper();

  const dx = tilRect.left + tilRect.width / 2 - (fraRect.left + fraRect.width / 2);
  const dy = tilRect.top + tilRect.height / 2 - (fraRect.top + fraRect.height / 2);
  requestAnimationFrame(() => { fly.style.transform = `translate(${dx}px, ${dy}px)`; });

  const færdig = () => {
    fly.remove();
    if (brik) brik.style.visibility = '';
    if (ramte) {
      tilEl.classList.add('is-hit-flash');
      setTimeout(() => tilEl.classList.remove('is-hit-flash'), 600);
    }
    låst = false;
    tegn();
  };
  fly.addEventListener('transitionend', færdig, { once: true });
  setTimeout(() => { if (document.body.contains(fly)) færdig(); }, 600);
}

/* Terningerne tages op fra brættet, følger fingeren og kastes, når man slipper.
 * De lander dér, hvor de blev kastet hen, og bliver liggende, indtil slaget
 * er brugt — som de gør ved et rigtigt bord.
 *
 * Kastet er afgjort, før de lander: det er store.kast(), der bestemmer, og
 * over netværket sker det på serveren. Animationen viser kun resultatet.
 */

let harKastet = false;
let greb = null;
let hånd = null;
let rulleUr = null;
let rammeUr = null;

function kanKaste() {
  if (låst || game.winner) return false;
  if (!åbning.afgjort) return tilstand !== 'auto';
  if (erAI(game.turn.player)) return false;
  if (!store.kanHandle(game.turn.player)) return false;
  const fase = game.turn.stage;
  return fase === 'await-roll' || fase === 'await-roll-one';
}

function antalTerninger() {
  if (!åbning.afgjort) return 2;
  return game.turn.stage === 'await-roll-one' ? 1 : 2;
}

// --- i hånden -------------------------------------------------------

function tagOp(x, y) {
  const antal = antalTerninger();
  const fra = el('dice').querySelectorAll('.d3');

  hånd = document.createElement('div');
  hånd.className = 'haand';
  const ejere = åbning.afgjort
    ? Array.from({ length: antal }, () => game.turn.player)
    : ['A', 'B'];
  for (let i = 0; i < antal; i++) hånd.appendChild(lavTerning(ejere[i]));
  document.body.appendChild(hånd);
  fra.forEach((d) => { d.style.visibility = 'hidden'; });

  greb = { mål: { x, y }, nu: { x, y }, vinkel: 0, spor: [{ t: performance.now(), x, y }] };
  flyt();
  rulleUr = setInterval(ryst, 90);
  ryst();
  rammeUr = requestAnimationFrame(følg);
}

function ryst() {
  if (!hånd) return;
  hånd.querySelectorAll('.d3').forEach((d) => {
    d.style.transition = 'transform .12s linear';
    d.style.transform = drej(1 + Math.floor(Math.random() * 6), Math.random() * 60 - 30);
  });
}

function flyt() {
  if (!hånd || !greb) return;
  const b = hånd.getBoundingClientRect();
  hånd.style.left = (greb.nu.x - b.width / 2) + 'px';
  hånd.style.top = (greb.nu.y - b.height / 2) + 'px';
}

// Terningerne hænger en smule efter fingeren. Det er dét, der får dem til at
// føles som noget, man holder, i stedet for noget, der sidder fast på den.
function følg() {
  if (!greb) return;
  greb.nu.x += (greb.mål.x - greb.nu.x) * 0.3;
  greb.nu.y += (greb.mål.y - greb.nu.y) * 0.3;
  flyt();
  rammeUr = requestAnimationFrame(følg);
}

function fart() {
  const nu = performance.now();
  const spor = greb.spor.filter((p) => nu - p.t < 110);
  if (spor.length < 2) return { x: 0, y: 0 };
  const a = spor[0], b = spor[spor.length - 1];
  const dt = Math.max(16, b.t - a.t);
  return { x: (b.x - a.x) / dt * 16, y: (b.y - a.y) / dt * 16 };
}

// --- kastet ---------------------------------------------------------

async function kastes(v) {
  if (!greb) return;
  const fra = { x: greb.nu.x, y: greb.nu.y };
  greb = null;
  cancelAnimationFrame(rammeUr);

  låst = true;
  harKastet = true;

  const erÅbning = !åbning.afgjort;
  const svar = erÅbning ? Promise.resolve(afgørStart()) : store.kast().catch(() => null);

  // Hvor lander de? Der, hvor de blev kastet hen — men inde på ens egen halvdel.
  const plade = document.querySelector('.field').getBoundingClientRect();
  const harMål = plade.width > 0 && plade.height > 0;
  const længde = Math.min(260, Math.hypot(v.x, v.y) * 9);
  const n = Math.hypot(v.x, v.y) || 1;
  const sigte = Math.hypot(v.x, v.y) < 0.6
    ? { x: plade.left + plade.width * 0.7, y: plade.top + plade.height * 0.72 }
    : { x: fra.x + v.x / n * længde, y: fra.y + v.y / n * længde };

  const pct = (værdi, lav, høj) => Math.max(lav, Math.min(høj, værdi));
  const landing = harMål
    ? [0, 1].map((i) => ({
        x: pct((sigte.x - plade.left) / plade.width * 100 + (i ? 11 : -2), 6, 84),
        y: pct((sigte.y - plade.top) / plade.height * 100 + (i ? 4 : -2), 54, 80),
        vri: Math.random() * 50 - 25,
      }))
    : [0, 1].map((i) => ({ x: 58 + i * 12, y: 64 + i * 5, vri: Math.random() * 50 - 25 }));

  const top = { x: (fra.x + sigte.x) / 2, y: Math.min(fra.y, sigte.y) - 70 };
  await animerFlugt(fra, top, sigte);
  clearInterval(rulleUr); rulleUr = null;

  const starter = await svar;
  if (erÅbning && starter) {
    await store.nytSpil({ starts: starter });
    game.log.push(åbning.besked);
  }

  terningSteder = landing;
  if (hånd) { hånd.remove(); hånd = null; }
  el('dice').querySelectorAll('.d3').forEach((d) => { d.style.visibility = ''; });

  valgt = null;
  låst = false;
  tegn();
}

function animerFlugt(fra, top, slut) {
  return new Promise((færdig) => {
    const start = performance.now();
    const tid = 640;
    const skridt = (nu) => {
      const t = Math.min(1, (nu - start) / tid);
      const e = 1 - Math.pow(1 - t, 2.2);
      // bue: op mod toppunktet, derefter ned i bordet
      const x = (1 - e) * (1 - e) * fra.x + 2 * (1 - e) * e * top.x + e * e * slut.x;
      const y = (1 - e) * (1 - e) * fra.y + 2 * (1 - e) * e * top.y + e * e * slut.y;
      if (hånd) {
        const b = hånd.getBoundingClientRect();
        hånd.style.left = (x - b.width / 2) + 'px';
        hånd.style.top = (y - b.height / 2) + 'px';
      }
      if (t < 1) requestAnimationFrame(skridt);
      else færdig();
    };
    requestAnimationFrame(skridt);
  });
}

// Computeren kaster også — bare uden en finger.
function kast() {
  if (låst || game.winner || greb) return;
  const plade = document.querySelector('.field').getBoundingClientRect();
  tagOp(plade.left + plade.width * 0.66, plade.top + plade.height * 0.7);
  setTimeout(() => kastes({ x: (Math.random() - 0.5) * 7, y: -2.5 }), 220);
}

// --- berøring -------------------------------------------------------

function kobTerninger() {
  const lag = el('dice');

  lag.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.d3') || !kanKaste()) return;
    e.preventDefault();
    try { lag.setPointerCapture(e.pointerId); } catch (err) { /* ikke alle visninger */ }
    tagOp(e.clientX, e.clientY);
  });

  lag.addEventListener('pointermove', (e) => {
    if (!greb) return;
    greb.mål = { x: e.clientX, y: e.clientY };
    greb.spor.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (greb.spor.length > 8) greb.spor.shift();
  });

  const slip = () => { if (greb) kastes(fart()); };
  lag.addEventListener('pointerup', slip);
  lag.addEventListener('pointercancel', slip);
}

async function nytSpil() {
  clearTimeout(aiUr); aiUr = null;
  åbning = { afgjort: false };
  valgt = null;
  låst = false;
  await store.nytSpil();
  tegn();
}

// ------------------------------------------------------------------ modstander
/* Computeren vælger ét træk ad gangen efter en håndfuld tommelfingerregler.
 * Den tænker ikke flere træk frem — den er en sparringspartner, ikke en mester. */

function vurder(m, spiller) {
  if (m.type === 'bearoff') return 1000;
  if (m.type === 'reenter') return 800;

  const mål = Engine.fieldState(game, spiller, m.to);
  let s = 0;

  if (mål.kind === 'enlig-modstander') s += 130;
  if (mål.kind === 'egen' && mål.count === 1) s += 50;
  if (mål.kind === 'tom') s -= 14;
  if (mål.kind === 'egen' && mål.count >= 4) s -= 20;

  if (m.from !== null) {
    const fra = Engine.fieldState(game, spiller, m.from);
    if (fra.count === 2) s -= 40;
    if (fra.count === 1) s += 18;
  }

  if (m.type === 'move') {
    s += m.to * 0.7;
    if (m.to >= 19) s += 10;
  }
  if (m.type === 'enter') s += 4 - Math.abs(m.to - 4) * 0.5;
  return s;
}

function planlægAI() {
  if (aiUr || låst || game.winner) return;
  if (!åbning.afgjort) {
    if (tilstand === 'auto') aiUr = setTimeout(() => { aiUr = null; kast(); }, 400);
    return;
  }
  if (!erAI(game.turn.player)) return;
  aiUr = setTimeout(aiTræk, tilstand === 'auto' ? 260 : 520);
}

function aiTræk() {
  aiUr = null;
  if (låst || game.winner || !åbning.afgjort || !erAI(game.turn.player)) return;
  const t = game.turn;
  if (t.stage === 'await-roll' || t.stage === 'await-roll-one') return kast();

  const spiller = t.player;
  const træk = Engine.legalMoves(game);
  if (!træk.length) return;
  let bedst = træk[0], top = -Infinity;
  træk.forEach((m) => {
    const s = vurder(m, spiller) + Math.random() * 9;
    if (s > top) { top = s; bedst = m; }
  });
  udfør(bedst);
}

function skiftTilstand(v) {
  clearTimeout(aiUr); aiUr = null;
  tilstand = v;
  sætNavne();
  valgt = null;
  tegn();
}

// ------------------------------------------------------------------ skærme

let spilIGang = false;

function visSkærm(hvilken) {
  el('skaerm-menu').hidden = hvilken !== 'menu';
  el('skaerm-spil').hidden = hvilken !== 'spil';
  if (hvilken === 'menu') opdaterMenu();
  if (window.scrollY) window.scrollTo(0, 0);
}

function opdaterMenu() {
  const knap = el('btn-continue');
  if (!knap) return;
  const kan = spilIGang && !game.winner;
  knap.hidden = !kan;
  if (kan) {
    el('continue-sub').textContent = åbning.afgjort
      ? `${NAVNE[game.turn.player]} er i tur`
      : 'Spillet er ikke begyndt endnu';
  }
  // Kun én knap ad gangen skal være den fremhævede.
  document.querySelectorAll('.menu__valg .valg').forEach((b) => {
    b.classList.toggle('valg--stærk', kan ? b.id === 'btn-continue' : b.dataset.start === 'hotseat');
  });
}

async function startSpil(hvilken) {
  skiftTilstand(hvilken);
  clearTimeout(aiUr); aiUr = null;
  åbning = { afgjort: false, A: null, B: null, besked: '' };
  valgt = null;
  låst = false;
  spilIGang = true;
  harKastet = false;
  await store.nytSpil();
  visning = ønsketVisning();
  anvendVisning();   // ved spillets start sættes den uden animation
  visSkærm('spil');
  tegn();
}

// ------------------------------------------------------------------ regelarket

function visRegler(åben) {
  el('sheet').hidden = !åben;
}

// ------------------------------------------------------------------ opstart

byggBræt();
['A', 'B'].forEach((s) => el('pool-' + s).addEventListener('click', () => tapPulje(s)));
kobTerninger();
kobBrikker();
el('kast-knap').addEventListener('click', kast);
document.querySelectorAll('[data-start]').forEach((b) => {
  b.addEventListener('click', () => startSpil(b.dataset.start));
});
el('btn-continue').addEventListener('click', () => { visSkærm('spil'); tegn(); });
el('btn-menu').addEventListener('click', () => visSkærm('menu'));
el('btn-rules').addEventListener('click', () => visRegler(true));
el('btn-rules-2').addEventListener('click', () => visRegler(true));
el('btn-close').addEventListener('click', () => visRegler(false));
el('sheet').addEventListener('click', (e) => { if (e.target === el('sheet')) visRegler(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') visRegler(false); });
// Computer mod computer er et testværktøj, ikke et valg i spillet.
// Den tændes med ?auto=1 i adressen.
if (/[?&]auto=1\b/.test(location.search)) {
  tilstand = 'auto';
  sætNavne();
  startSpil('auto');
} else {
  sætNavne();
  visSkærm('menu');
  tegn();
}
