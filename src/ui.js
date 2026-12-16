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
let åbning = { afgjort: false };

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
        bakke.addEventListener('click', () => tapBakke(bakkeId.slice(-1)));
        række.appendChild(bakke);
      }
      const p = document.createElement('button');
      p.className = 'point point--' + retning + (i % 2 ? ' point--alt' : '');
      p.dataset.phys = f;
      p.type = 'button';
      p.innerHTML = '<span class="point__tri"></span><span class="point__nr"></span><span class="stack"></span>';
      p.addEventListener('click', () => tapFelt(f));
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

  el('turn-name').textContent = NAVNE[spiller];
  el('turn-dot').className = 'dot dot--' + spiller;
  tegnÅbning();
  tegnTerninger();
  tegnKnapper();
  tegnLog();

  el('banner').hidden = !game.winner;
  if (game.winner) el('banner-text').textContent = `${NAVNE[game.winner]} har slået alle 15 brikker ud.`;
  opdaterMenu();

  planlægAI();
}

function tegnÅbning() {
  const p = el('opening');
  p.hidden = åbning.afgjort;
  if (åbning.afgjort) return;
  const res = el('opening-res');
  if (!åbning.A) { res.innerHTML = ''; return; }
  res.innerHTML =
    `${NAVNE.A} ${terning(åbning.A)} &nbsp; ${NAVNE.B} ${terning(åbning.B)}` +
    (åbning.besked ? ` &nbsp; <b>${åbning.besked}</b>` : '');
}

// Terningerne vises som de blev slået — to ved et dobbeltslag, ikke fire.
// Antallet af træk, der er tilbage, står ved siden af.
function tegnTerninger() {
  const t = game.turn;
  const boks = el('dice');
  const sidste = t.rolls[t.rolls.length - 1];
  if (!sidste || !åbning.afgjort) {
    boks.innerHTML = '<span class="dice__hint">' +
      (åbning.afgjort ? 'Kast for at begynde' : 'Spillet er ikke begyndt') + '</span>';
    return;
  }
  const fireTræk = sidste.isDouble || sidste.single;
  const tilbage = t.pending.length;
  let html = sidste.dice.map((v) => terning(v, !t.pending.includes(v))).join('');
  if (fireTræk) {
    let prikker = '';
    for (let i = 0; i < 4; i++) prikker += `<i${i < tilbage ? ' class="on"' : ''}></i>`;
    html += `<span class="moves"><u>${prikker}</u>${tilbage} tilbage</span>`;
  }
  boks.innerHTML = html;
}

function terning(v, brugt) {
  const pips = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]][v];
  let celler = '';
  for (let i = 0; i < 9; i++) celler += `<i${pips.includes(i) ? ' class="on"' : ''}></i>`;
  return `<span class="die${brugt ? ' die--used' : ''}" aria-label="${v}">${celler}</span>`;
}

function tegnKnapper() {
  const t = game.turn;
  const kast = el('btn-roll');
  if (!åbning.afgjort) {
    kast.hidden = true;
  } else {
    const slut = !!game.winner || erAI(t.player);
    if (t.stage === 'await-roll-one') {
      kast.hidden = false; kast.disabled = slut; kast.textContent = 'Kast én terning';
    } else if (t.stage === 'await-roll') {
      kast.hidden = false; kast.disabled = slut; kast.textContent = t.rolls.length ? 'Kast igen' : 'Kast';
    } else {
      kast.hidden = true;
    }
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

async function slåOmStart() {
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  åbning.A = a; åbning.B = b;
  if (a === b) {
    åbning.besked = 'Lige mange øjne – slå igen.';
    tegn();
    return;
  }
  const starter = a > b ? 'A' : 'B';
  åbning.besked = '';
  åbning.afgjort = true;
  valgt = null;
  await store.nytSpil({ starts: starter });
  game.log.push(`${starter} slog højest og begynder`);
  tegn();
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

function kast() {
  if (låst || game.winner || !åbning.afgjort) return;
  const boks = el('dice');
  boks.classList.add('is-rolling');
  låst = true;
  tegnKnapper();
  setTimeout(async () => {
    // Terningerne ruller, mens svaret er på vej. Over netværket er det
    // serveren, der slår dem — animationen lander på det, den har bestemt.
    try {
      await store.kast();
    } catch (e) {
      // fejlen vises af tegn() via store.fejl
    }
    valgt = null;
    låst = false;
    boks.classList.remove('is-rolling');
    tegn();
  }, 420);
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
    if (tilstand === 'auto') aiUr = setTimeout(() => { aiUr = null; slåOmStart(); }, 400);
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
  åbning = { afgjort: false };
  valgt = null;
  låst = false;
  spilIGang = true;
  await store.nytSpil();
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
el('btn-start').addEventListener('click', slåOmStart);
el('btn-roll').addEventListener('click', kast);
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
