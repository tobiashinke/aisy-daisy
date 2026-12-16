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
      p.innerHTML = '<span class="point__tri"></span><span class="point__nr"></span><span class="stack"></span>';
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
    p.querySelector('.stack').innerHTML =
      (punkt.count ? brikker(punkt.count, punkt.owner) : '') + (erMål ? '<span class="ghost"></span>' : '');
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
  tegnLog();

  el('banner').hidden = !game.winner;
  if (game.winner) el('banner-text').textContent = `${NAVNE[game.winner]} har slået alle 15 brikker ud.`;
  opdaterMenu();

  planlægAI();
}

// Terningerne vises som de blev slået — to ved et dobbeltslag, ikke fire.
// Antallet af træk, der er tilbage, står ved siden af.
function tegnTerninger() {
  const t = game.turn;
  const boks = el('dice');
  const træk = el('moves');
  const sidste = t.rolls[t.rolls.length - 1];

  // Før det første rigtige kast viser terningerne åbningskastet.
  if (!sidste) {
    if (åbning.A) {
      boks.innerHTML = terning(åbning.A) + terning(åbning.B);
      træk.className = 'moves moves--start';
      træk.textContent = åbning.besked || '';
    } else {
      boks.innerHTML = terning(0) + terning(0);
      træk.className = 'moves';
      træk.innerHTML = '';
    }
    return;
  }
  træk.className = 'moves';

  const fireTræk = sidste.isDouble || sidste.single;
  const tilbage = t.pending.length;
  boks.innerHTML = sidste.dice.map((v) => terning(v, !t.pending.includes(v))).join('');
  if (fireTræk) {
    let prikker = '';
    for (let i = 0; i < 4; i++) prikker += `<i${i < tilbage ? ' class="on"' : ''}></i>`;
    træk.innerHTML = `<u>${prikker}</u>${tilbage} tilbage`;
  } else {
    træk.innerHTML = '';
  }
}

function terning(v, brugt) {
  const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][v];
  let celler = '';
  for (let i = 0; i < 9; i++) celler += `<i${pips.includes(i) ? ' class="on"' : ''}></i>`;
  return `<span class="die${brugt ? ' die--used' : ''}" aria-label="${v}">${celler}</span>`;
}

function tegnKnapper() {
  const t = game.turn;
  const kastbar = kanKaste();
  const kaster = el('throw');
  kaster.disabled = !kastbar;
  kaster.classList.toggle('is-ready', kastbar);

  const vink = el('dice-hint');
  if (!åbning.afgjort) {
    vink.hidden = !kastbar;
    vink.textContent = åbning.A
      ? 'Kast igen — I slog lige mange'
      : 'Kast om hvem der begynder: tag terningerne, og slip';
  } else {
    vink.hidden = !(kastbar && !harKastet);
    vink.textContent = t.stage === 'await-roll-one'
      ? 'Tag den ene terning, og slip'
      : 'Tag terningerne, og slip for at kaste';
  }

  el('thinking').hidden = !(åbning.afgjort && erAI(t.player) && !game.winner);
  el('thinking').textContent = `${NAVNE[t.player]} tænker…`;
  el('attempts').hidden = !(åbning.afgjort && game.bar[t.player] > 0 && t.barAttempts > 0 && !t.enteredFromBar);
  el('attempts').textContent = `Forsøg ${Math.min(t.barAttempts + 1, 3)} af 3`;
}

function tegnLog() {
  el('log').innerHTML = game.log.slice(-40).reverse()
    .map((l) => `<li>${l.replace(/\bA\b/g, NAVNE.A).replace(/\bB\b/g, NAVNE.B)}</li>`).join('');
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

/* Terningerne tages op, følger fingeren og kastes, når man slipper.
 *
 * Kastet er afgjort, før de lander: det er store.kast(), der bestemmer, og
 * over netværket sker det på serveren. Animationen viser kun resultatet —
 * den finder det ikke på. Derfor kan man ikke ryste sig til et bedre slag.
 */

let harKastet = false;   // skjuler vinket, når man har forstået det
let greb = null;         // terningerne mens de er i hånden
let hånd = null;         // det element, der følger fingeren
let rulleUr = null;

function kanKaste() {
  if (låst || game.winner) return false;
  // Åbningskastet: alle må tage terningerne, for ingen har tur endnu.
  if (!åbning.afgjort) return tilstand !== 'auto';
  if (erAI(game.turn.player)) return false;
  if (!store.kanHandle(game.turn.player)) return false;
  const fase = game.turn.stage;
  return fase === 'await-roll' || fase === 'await-roll-one';
}

function antalTerninger() {
  if (!åbning.afgjort) return 2;      // én til hver spiller
  return game.turn.stage === 'await-roll-one' ? 1 : 2;
}

// --- hånden ---------------------------------------------------------

function tagOp(x, y) {
  const hjem = el('dice').getBoundingClientRect();
  hånd = document.createElement('div');
  hånd.className = 'haand';
  hånd.innerHTML = Array.from({ length: antalTerninger() }, () => terning(1 + Math.floor(Math.random() * 6))).join('');
  document.body.appendChild(hånd);
  el('throw').classList.add('er-i-haanden');

  greb = {
    hjem,
    mål: { x, y },
    nu: { x, y },
    vinkel: 0,
    spor: [{ t: performance.now(), x, y }],
    flyttet: false,
  };
  flyt();
  rulleUr = setInterval(ryst, 70);
  rammeUr = requestAnimationFrame(følg);
}

let rammeUr = null;

function ryst() {
  if (!hånd) return;
  hånd.querySelectorAll('.die').forEach((d) => {
    d.outerHTML = terning(1 + Math.floor(Math.random() * 6));
  });
}

function flyt() {
  if (!hånd || !greb) return;
  const b = hånd.getBoundingClientRect();
  hånd.style.left = (greb.nu.x - b.width / 2) + 'px';
  hånd.style.top = (greb.nu.y - b.height / 2) + 'px';
  hånd.style.transform = `rotate(${greb.vinkel}deg) scale(1.12)`;
}

// Terningerne hænger en smule efter fingeren. Det er dét, der får dem til at
// føles som noget, man holder, i stedet for noget, der sidder fast på den.
function følg() {
  if (!greb) return;
  greb.nu.x += (greb.mål.x - greb.nu.x) * 0.3;
  greb.nu.y += (greb.mål.y - greb.nu.y) * 0.3;
  greb.vinkel = Math.max(-18, Math.min(18, (greb.mål.x - greb.nu.x) * 1.4));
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
  const hjem = greb.hjem;
  const fra = { x: greb.nu.x, y: greb.nu.y };
  greb = null;
  cancelAnimationFrame(rammeUr);

  låst = true;
  harKastet = true;
  tegnKnapper();

  // Slaget bestilles nu. Resultatet er afgjort, mens terningerne er i luften.
  const erÅbning = !åbning.afgjort;
  const svar = erÅbning ? Promise.resolve(afgørStart()) : store.kast().catch(() => null);

  const længde = Math.min(190, Math.hypot(v.x, v.y) * 7);
  const retning = Math.hypot(v.x, v.y) < 0.6 ? { x: 0.3, y: -1 } : { x: v.x, y: v.y };
  const n = Math.hypot(retning.x, retning.y) || 1;
  const top = { x: fra.x + retning.x / n * længde, y: fra.y + retning.y / n * længde - 40 };
  const slut = { x: hjem.left + hjem.width / 2, y: hjem.top + hjem.height / 2 };

  await animerFlugt(fra, top, slut);
  clearInterval(rulleUr); rulleUr = null;

  const starter = await svar;
  if (erÅbning && starter) {
    await store.nytSpil({ starts: starter });
    game.log.push(åbning.besked);
  }
  if (hånd) { hånd.remove(); hånd = null; }
  el('throw').classList.remove('er-i-haanden');

  valgt = null;
  låst = false;
  tegn();
  el('dice').querySelectorAll('.die').forEach((d) => d.classList.add('die--landet'));
}

function animerFlugt(fra, top, slut) {
  return new Promise((færdig) => {
    const start = performance.now();
    const tid = 620;
    const skridt = (nu) => {
      const t = Math.min(1, (nu - start) / tid);
      // en blød bue: ud mod toppunktet, derefter ned i bakken
      const e = t < 1 ? 1 - Math.pow(1 - t, 2.2) : 1;
      const p1 = { x: fra.x + (top.x - fra.x) * Math.min(1, e * 2), y: fra.y + (top.y - fra.y) * Math.min(1, e * 2) };
      const k = Math.max(0, (e - 0.5) * 2);
      const x = p1.x + (slut.x - p1.x) * k;
      const y = p1.y + (slut.y - p1.y) * k;
      if (hånd) {
        const b = hånd.getBoundingClientRect();
        hånd.style.left = (x - b.width / 2) + 'px';
        hånd.style.top = (y - b.height / 2) + 'px';
        hånd.style.transform = `rotate(${(1 - e) * 420}deg) scale(${1.12 - e * 0.12})`;
      }
      if (t < 1) requestAnimationFrame(skridt);
      else færdig();
    };
    requestAnimationFrame(skridt);
  });
}

// Computeren kaster også — bare uden en finger.
function kast() {
  if (!åbning.afgjort || låst || game.winner) return;
  const r = el('dice').getBoundingClientRect();
  tagOp(r.left + r.width / 2, r.top + r.height / 2);
  setTimeout(() => kastes({ x: (Math.random() - 0.5) * 6, y: -3 }), 160);
}

// --- berøring -------------------------------------------------------

function kobTerninger() {
  const kaster = el('throw');

  kaster.addEventListener('pointerdown', (e) => {
    if (!kanKaste()) return;
    e.preventDefault();
    try { kaster.setPointerCapture(e.pointerId); } catch (err) { /* ikke alle visninger */ }
    tagOp(e.clientX, e.clientY);
  });

  kaster.addEventListener('pointermove', (e) => {
    if (!greb) return;
    greb.mål = { x: e.clientX, y: e.clientY };
    greb.spor.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (greb.spor.length > 8) greb.spor.shift();
    if (Math.hypot(e.clientX - greb.spor[0].x, e.clientY - greb.spor[0].y) > 6) greb.flyttet = true;
  });

  const slip = () => { if (greb) kastes(fart()); };
  kaster.addEventListener('pointerup', slip);
  kaster.addEventListener('pointercancel', slip);

  // Tastatur og hjælpeteknologi: et almindeligt tryk kaster også.
  kaster.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && kanKaste()) { e.preventDefault(); kast(); }
  });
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
document.querySelectorAll('[data-start]').forEach((b) => {
  b.addEventListener('click', () => startSpil(b.dataset.start));
});
el('btn-continue').addEventListener('click', () => { visSkærm('spil'); tegn(); });
el('btn-menu').addEventListener('click', () => visSkærm('menu'));
el('btn-again').addEventListener('click', () => startSpil(tilstand));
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
