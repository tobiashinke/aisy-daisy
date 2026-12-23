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

const NAVNE = { A: T('navn.1'), B: T('navn.2') };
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
let åbning = { afgjort: false, vises: false, A: null, B: null, besked: '', kaster: 'A' };

const el = (id) => document.getElementById(id);

function erAI(p) { return tilstand === 'auto' || (tilstand === 'vs' && p === 'B'); }

// Online venter man på modstanderen, før man kan gøre noget
function venterPåModstander() { return tilstand === 'online' && store.venter; }

function sætNavne() {
  if (tilstand === 'online') {
    const n = store.navne || {};
    NAVNE.A = n.A || T('navn.1');
    NAVNE.B = n.B || T('navn.modstander');
    return;
  }
  // Spillerne kan skrive deres egne navne. Ens eget navn er det samme
  // overalt — også det, man spiller online under.
  const mit = (HUSK.læs('navn') || '').trim();
  const andens = (HUSK.læs('navn2') || '').trim();
  NAVNE.A = tilstand === 'auto' ? 'Computer 1' : (mit || T('navn.1'));
  NAVNE.B = tilstand === 'hotseat' ? (andens || T('navn.2'))
    : tilstand === 'auto' ? 'Computer 2' : T('navn.computer');
}

// ------------------------------------------------------------------ opbygning

function byggBræt() {
  const lav = (fysiske, retning) => {
    const række = document.createElement('div');
    række.className = 'row row--' + retning;
    fysiske.forEach((f, i) => {
      if (i === 6) {
        const bro = document.createElement('div');
        bro.className = 'ridge';
        række.appendChild(bro);
      }
      const p = document.createElement('button');
      p.className = 'point point--' + retning + (i % 2 ? ' point--alt' : '');
      p.dataset.phys = f;
      p.type = 'button';
      p.innerHTML = '<span class="point__tri"></span><span class="point__glow"></span>'
                  + '<span class="stack"></span>';
      p.addEventListener('click', () => tapFelt(+p.dataset.phys));
      række.appendChild(p);
    });
    return række;
  };
  el('top-row').replaceWith(lav(øverstRække, 'ned'));
  el('bottom-row').replaceWith(lav(nederstRække, 'op'));
  const rækker = document.querySelectorAll('.row');
  rækker[0].id = 'top-row';
  rækker[1].id = 'bottom-row';
}

// ------------------------------------------------------------------ perspektiv
/* Hver skærm viser brættet fra sin egen spillers side: ens egen indslags-
 * sektion nederst og ens egen bunke ved siden af den.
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
  // delt skærm: følger turen — og under opgøret den, der skal slå
  if (tilstand === 'hotseat') {
    return åbning.afgjort ? game.turn.player : (åbning.kaster || 'A');
  }
  return 'A';                                                    // mod computeren: altid ens egen side
}

function anvendVisning() {
  const nederst = visning === 'A' ? nederstRække : øverstRække;
  const øverst  = visning === 'A' ? øverstRække : nederstRække;
  const rækker = document.querySelectorAll('.row');
  [øverst, nederst].forEach((liste, i) => {
    const felter = rækker[i].querySelectorAll('.point');
    liste.forEach((fys, j) => {
      felter[j].dataset.phys = fys;
      delete felter[j].dataset.stak;   // feltet står for et andet punkt nu
    });
  });
  // Den ventende bunke ligger ved ens egen indslagssektion, altså nederst
  const skinne = document.querySelector('.rail');
  skinne.appendChild(el('pool-' + Engine.other(visning)));
  // Menuknappen skal blive liggende mellem de to bakker. Uden denne linje
  // skubber de to appendChild nedenfor den op øverst, hver gang brættet
  // vender.
  skinne.appendChild(el('btn-menu'));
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

// Brikker, der ligger fladt i en stak. De hjemslåede markeres, så man kan
// se forskel på en brik, der venter, og en der er slået hjem.
function kantBrikker(antal, ejer, hjem = 0) {
  let html = '';
  for (let i = 0; i < antal; i++) {
    const slåetHjem = i >= antal - hjem;
    html += `<span class="kant kant--${ejer}${slåetHjem ? ' kant--hjem' : ''}"></span>`;
  }
  return html;
}

/* En svævende brik hører til et greb, og en flyvende til en glidning.
 * Er hverken grebet eller glidningen i gang, er brikken efterladt — og
 * så bliver den liggende som en rund brik oven på de andre. */
function ryddSvævende() {
  if (!brikGreb) document.querySelectorAll('.brik-i-haand').forEach((e) => e.remove());
  if (!låst) document.querySelectorAll('.piece--fly').forEach((e) => e.remove());
}

/* Brættet som det sidst blev tegnet. Modstanderens træk kommer fra
 * serveren som en ny stilling, ikke som et træk, så forskellen må regnes
 * ud her. Det kan ikke gøres på selve game-objektet: ved egne træk bliver
 * det samme objekt rettet på stedet, så før og efter ville være ens. */
let sidsteStilling = null;

function stilling(g) {
  if (!g) return null;
  return {
    felter: g.points.map((f) => ({ ejer: f.owner, antal: f.count })),
    bar: { A: g.bar.A, B: g.bar.B },
    venter: { A: g.waiting.A, B: g.waiting.B },
    ude: { A: g.borne.A, B: g.borne.B },
  };
}

/* Hvilken brik flyttede sig? Null, hvis det ikke var præcis én — så tegnes
 * der bare om, og det er ærligere end at gætte på en animation. */
function ændring(før, nu) {
  if (!før || !nu) return null;
  const tab = [], vind = [];
  for (let i = 0; i < 24; i++) {
    const a = før.felter[i], b = nu.felter[i];
    if (a.ejer === b.ejer || !a.antal || !b.antal) {
      const d = (b.antal || 0) - (a.antal || 0);
      if (d === -1) tab.push({ sted: i, ejer: a.ejer });
      else if (d === 1) vind.push({ sted: i, ejer: b.ejer, ramte: false });
      else if (d !== 0) return null;
    } else if (a.antal === 1 && b.antal === 1) {
      vind.push({ sted: i, ejer: b.ejer, ramte: true });   // en brik blev slået hjem
    } else return null;
  }
  for (const s of ['A', 'B']) {
    if (nu.venter[s] === før.venter[s] - 1) tab.push({ sted: 'pulje', ejer: s });
    else if (nu.venter[s] !== før.venter[s]) return null;
    if (nu.bar[s] === før.bar[s] - 1) tab.push({ sted: 'pulje', ejer: s });
    else if (nu.bar[s] > før.bar[s] + 1) return null;      // +1 er den, der blev slået hjem
    if (nu.ude[s] === før.ude[s] + 1) vind.push({ sted: 'ude', ejer: s });
    else if (nu.ude[s] !== før.ude[s]) return null;
  }
  if (tab.length !== 1 || vind.length !== 1 || tab[0].ejer !== vind[0].ejer) return null;
  return { fra: tab[0].sted, til: vind[0].sted, ejer: vind[0].ejer, ramte: !!vind[0].ramte };
}

function punktEl(fys) { return document.querySelector(`.point[data-phys="${fys}"]`); }

/* Opgøret om, hvem der begynder, ligger på serveren — terningerne skal
 * komme derfra, ligesom alle andre terninger. Her spejles det ind i
 * åbningen, så brættet kan vise det på samme måde som på delt skærm. */
function spejlÅbning(g) {
  const åb = g.aabning;
  if (!åb) { åbning.afgjort = true; return; }   // et spil fra før opgøret fandtes

  const varAfgjort = åbning.afgjort;
  const varSlåOm = !!åbning.slåOm;
  if (varAfgjort && !åb.afgjort) {
    // Et nyt spil i samme rum: opgøret begynder forfra
    åbning.vises = false;
    åbning.besked = '';
    clearTimeout(åbningsUr); åbningsUr = null;
    harKastet = false;
    valgt = null;
  }
  åbning.A = åb.A;
  åbning.B = åb.B;
  åbning.afgjort = !!åb.afgjort;
  åbning.slåOm = !åb.afgjort && åb.A !== null && åb.B !== null;
  // Den, der mangler at slå, er den, terningen ligger klar hos
  // — først en selv. Begge kan slå samtidig; ingen skal vente på den anden.
  const mig = store.minSide() || 'A';
  åbning.kaster = åb[mig] === null || åb[other(mig)] !== null ? mig : other(mig);

  if (åbning.afgjort && !varAfgjort && !førsteSvar) {
    // Hvorfor den ene begynder, skal siges — ellers ser det ud som om
    // spillet bare valgte en af dem
    åbning.besked = T('start.vinder', { navn: NAVNE[g.turn.player] });
    meld(åbning.besked, true);
    åbning.vises = true;        // begge terninger bliver liggende et øjeblik
    clearTimeout(åbningsUr);
    åbningsUr = setTimeout(afslutÅbning, 1800);
  } else if (åbning.slåOm && !varSlåOm) {
    åbning.besked = T('start.lige');
    meld(åbning.besked);
  }
}

function tegn() {
  ryddSvævende();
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
    // Markeringen lægges sidst i stakken, så den altid ligger oven på de brikker der står der
    // Brikkerne bygges kun om, når feltet faktisk har ændret sig. Før blev
    // alle 24 felter revet ned og bygget op ved hver eneste optegning.
    const nøgle = punkt.count ? punkt.count + ':' + punkt.owner : '0';
    if (p.dataset.stak !== nøgle) {
      p.querySelector('.stack').innerHTML = punkt.count ? brikker(punkt.count, punkt.owner) : '';
      p.dataset.stak = nøgle;
    }
    p.classList.toggle('is-source', kanVælges.has(felt) && !valgt);
    p.classList.toggle('is-selected', !!valgt && valgt.slags === 'felt' && valgt.felt === felt);
    p.classList.toggle('is-target', erMål);
    p.classList.toggle('is-exit', felt >= 19);
    p.disabled = !(kanVælges.has(felt) || erMål || (valgt && valgt.slags === 'felt' && valgt.felt === felt));
  });

  // Bakkerne i skinnen: de brikker, der mangler at komme ind, og de brikker,
  // der er slået ud igen. De kommer tilbage samme sted, de kom fra.
  for (const s of ['A', 'B']) {
    const pulje = el('pool-' + s);
    const udenfor = game.waiting[s] + game.bar[s];
    pulje.setAttribute('aria-label',
      `${NAVNE[s]}: ${udenfor} brikker udenfor` + (game.bar[s] ? `, heraf ${game.bar[s]} slået hjem` : '')
      + (game.borne[s] ? `, ${game.borne[s]} af 15 slået ud` : ''));
    pulje.querySelector('.tray__pieces').innerHTML = kantBrikker(game.borne[s] + udenfor, s, game.bar[s]);
    // Ringen vises, når man selv er ved og har brikker, der skal ind
    const skalInd = s === spiller && igang && !game.winner && udenfor > 0;
    pulje.classList.toggle('er-tur', skalInd);
    pulje.classList.toggle('is-hit', skalInd && game.waiting[s] === 0);
    pulje.classList.toggle('is-target', !!målUdslag && s === spiller);
    pulje.classList.toggle('is-source', s === spiller && puljeKanVælges && !valgt);
    pulje.classList.toggle('is-selected', s === spiller && !!valgt && valgt.slags === 'pulje');
    pulje.disabled = !(s === spiller && (puljeKanVælges || målUdslag || (valgt && valgt.slags === 'pulje')));
  }

  // Før åbningskastet er der ingen tur endnu. På delt skærm slår de to
  // efter hinanden, og så skal der stå, hvem der er ved.
  el('turn-name').textContent = igang ? tur(NAVNE[spiller])
    : hverSinTerning() ? `${NAVNE[åbning.kaster || 'A']} slår`
    : T('start.alle');
  el('turn-dot').className = 'dot dot--' + spiller;
  el('turn-dot').hidden = !igang;
  tegnTerninger();
  tegnKnapper();
  meldNytILoggen();
  visStatus();

  visSlut();
  opdaterMenu();

  planlægAI();
}

/* Kortet midt på skærmen, når spillet er vundet — eller når modstanderen
 * har lukket det. Den sidste brik får lov at lande først. */
let slutUr = null;

function visSlut() {
  const kort = el('slut');
  const slut = !!(game.winner || game.lukket);
  if (!slut) {
    clearTimeout(slutUr); slutUr = null;
    kort.hidden = true;
    return;
  }
  // En sejr er en sejr, også selvom modstanderen lukker bagefter
  const vandt = !!game.winner;
  const navn = NAVNE[game.winner || game.lukket];
  sætTekst(el('slut-titel'), råTekst(vandt ? 'vinder.titel' : 'lukket.titel', { navn }));
  sætTekst(el('slut-tekst'), råTekst(!vandt ? 'lukket.tekst'
    : erAI(game.winner) ? 'vinder.tekst.computer' : 'vinder.tekst'));
  el('btn-again').textContent = T(game.lukket ? 'lukket.knap' : 'vinder.igen');
  if (!kort.hidden || slutUr) return;
  slutUr = setTimeout(() => {
    slutUr = null;
    if (game.winner || game.lukket) kort.hidden = false;
  }, vandt ? 700 : 0);
}

/* Terningerne ligger på brættet som genstande, ikke som ikoner i en linje.
 * De er ægte terninger i rummet, og den side, der skal vises, drejes frem.
 * Det er dét, der gør, at de kan trille undervejs. */

// Hvordan terningen skal drejes, for at en given side vender frem
const DREJ = {
  1: [0, 0], 2: [0, -90], 3: [-90, 0],
  4: [90, 0], 5: [0, 90], 6: [0, 180],
};

function lavTerning(ejer) {
  const t = document.createElement('span');
  t.className = 'd3' + (ejer ? ' d3--' + ejer : '');
  const skygge = (klasse) => {
    const b = document.createElement('b');
    b.className = klasse;
    return b;
  };
  t.append(skygge('terning-skygge'), skygge('terning-skygge terning-skygge--luft'), document.createElement('canvas'));
  return t;
}

// Terningens bredde. Regnes ud her, så lærredet ikke skal måles i hvert billede
const terningMål = () => Math.max(22, Math.min(31, window.innerWidth * 0.0275));

/* Farverne hører til brættet og til lys eller mørk tilstand */
let farveNøgle = '', farver = null;
function terningFarver(erB) {
  const rod = document.documentElement;
  const nøgle = `${rod.dataset.braet}|${window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : ''}`;
  if (nøgle !== farveNøgle || !farver) {
    const stil = getComputedStyle(rod);
    const rgb = (navn, ellers) => {
      const h = /^#([0-9a-f]{6})$/i.exec(stil.getPropertyValue(navn).trim());
      return h ? [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)) : ellers;
    };
    farver = { lys: rgb('--lys', [250, 248, 243]), mørk: rgb('--mørk', [32, 36, 42]) };
    farveNøgle = nøgle;
  }
  return { nøgle, krop: erB ? farver.mørk : farver.lys, prik: erB ? [246, 242, 232] : [22, 23, 26] };
}

/* Tegn terningen, som den vender lige nu. `rx` og `ry` er dens drejning,
 * `løft` dens højde over brættet. Skyggen glider væk og bliver svagere, jo
 * højere terningen er. I luften tegnes den lidt grovere; det ses ikke. */
function stilTerning(kube, rx, ry, løft = 0, iLuften = false) {
  const erB = kube.classList.contains('d3--B');
  const d = terningMål();
  const tæt = Math.min(iLuften ? 2 : 3, window.devicePixelRatio || 1);
  const { nøgle, krop, prik } = terningFarver(erB);
  const [nær, løs, lærred] = kube.children;
  kube._vinkel = [rx, ry];
  const mat = document.documentElement.dataset.braet !== 'klassisk';

  const aftryk = [rx.toFixed(1), ry.toFixed(1), erB, d, tæt, nøgle].join();
  if (kube._aftryk !== aftryk) {
    const bred = Math.round(d * tæt * Terning3D.RAND);
    if (lærred.width !== bred) { lærred.width = bred; lærred.height = bred; }
    const ctx = kube._ctx || (kube._ctx = lærred.getContext && lærred.getContext('2d'));
    if (ctx) {
      kube._aftryk = aftryk;
      Terning3D.tegn(ctx, bred, d * tæt, rx, ry, krop, prik, !iLuften, mat);
    }
  }
  const h = Math.min(1, løft / 160), oppe = Math.min(1, løft / 30);
  lærred.style.transform = `translateY(${-løft}px)`;
  [nær, løs].forEach((e) => {
    e.style.transform = `translate(${5 + h * 16}%, ${11 + h * 22}%) scale(${1 + h * 0.2})`;
  });
  // Tæt og skarp, når den ligger. Blød og svag, når den er i luften
  nær.style.opacity = (0.72 * (1 - oppe)).toFixed(3);
  løs.style.opacity = (oppe * (0.8 - h * 0.45)).toFixed(3);
}

function lægTerning(kube, v, ekstra = 0) {
  const [x, y] = DREJ[v] || DREJ[1];
  stilTerning(kube, x + ekstra * 0.3, y + ekstra);
}

// Hvor terningerne ligger. Ens egen halvdel er altid den nederste.
// Modstanderens terninger lander i hans halvdel, ens egne i ens egen
let fremmedeSteder = [{ x: 60, y: 22 }, { x: 74, y: 26 }];
function stederFor(ejer) { return erFremmed(ejer) ? fremmedeSteder : terningSteder; }
function erFremmed(ejer) { return tilstand === 'online' && ejer !== visning; }
let terningSteder = [{ x: 60, y: 66 }, { x: 74, y: 71 }];

/* Åbningskastet er én terning til hver spiller, og man skal kunne se dem
 * samtidig. Derfor ligger de i hver sin halvdel, i hver sin farve. */
/* Den del af brættet, terningerne må lande på: spillerens egen halvdel,
 * altså den nederste. Procent af feltet. */
function egetRum(ejer) {
  if (erFremmed(ejer)) return { x0: 8, x1: 88, y0: 14, y1: 45 };
  return { x0: 8, x1: 88, y0: 55, y1: 86 };
}

function åbningsSteder() {
  const mig = visning;
  return [
    { x: 66, y: mig === 'A' ? 66 : 22, ejer: 'A' },
    { x: 66, y: mig === 'A' ? 22 : 66, ejer: 'B' },
  ];
}

/* Terningerne skifter ikke farve, mens de ligger på brættet. Når turen er
 * spillet færdig, tones den forrige spillers terninger ud; et øjeblik
 * efter tones den nye spillers ind. Farveskiftet sker altså, mens der
 * ikke er terninger at se. */
let terningSkifte = null;

/* Toningen ligger på LAGET, aldrig på terningen selv: gennemsigtighed
 * under 1 slår 3D fra på det element, den sidder på, og så falder kuben
 * sammen til en streg. Elementerne huskes hver for sig, så en terning
 * fra det næste kast ikke bliver fjernet sammen med de gamle. */
function fjernTerninger(lag) {
  if (lag.classList.contains('forsvinder')) return;
  const gamle = [...lag.querySelectorAll('.d3')];
  if (!gamle.length) return;
  lag.classList.add('forsvinder');
  setTimeout(() => gamle.forEach((d) => d.remove()), 260);
}

/* De terninger, man faktisk kan se — et lag på vej ud tæller ikke med. */
function synligeTerninger(lag) {
  return lag.classList.contains('forsvinder') ? [] : [...lag.querySelectorAll('.d3')];
}

function tegnTerninger() {
  const t = game.turn;
  const lag = el('dice');
  const sidste = t.rolls[t.rolls.length - 1];

  const åbner = !åbning.afgjort || åbning.vises;

  // Hvilke værdier vises? Før første kast viser de noget, så man kan se hvad det er.
  let værdier, ejere, steder;
  if (åbner) {
    // Under opgøret ligger kun de terninger, der er slået — og den, der
    // skal slås nu. Modstanderens kommer først frem, når det er dens tur.
    const kaster = åbning.kaster || 'A';
    const med = ['A', 'B'].filter((p) => åbning[p] !== null || (p === kaster && !erFremmed(p)));
    const alle = åbningsSteder();
    // Er opgøret afgjort, får begge terninger vinderens farve — så kan
    // man se, hvem der begynder, uden at læse beskeden
    ejere = åbning.vises ? med.map(() => t.player) : med;
    værdier = med.map((p) => åbning[p] || (p === 'A' ? 5 : 2));
    steder = med.map((p) => alle.find((x) => x.ejer === p));
  } else {
    // Modstanderens terninger er der først, når han har slået. Lå der to
    // tilfældige øjne og ventede, lignede de hans slag.
    værdier = sidste ? sidste.dice : (erFremmed(t.player) ? [] : [5, 2]);
    ejere = værdier.map(() => t.player);
    steder = stederFor(t.player);
  }

  // Ingen terninger er slået endnu i denne tur. Ligger der stadig nogen
  // fra den forrige spiller, skal de væk, før de nye kommer frem.
  if (!åbner && !sidste) {
    const liggende = synligeTerninger(lag);
    if (liggende.length && liggende[0].dataset.ejer !== t.player) {
      fjernTerninger(lag);
      clearTimeout(terningSkifte);
      terningSkifte = setTimeout(() => { terningSkifte = null; tegn(); }, 280);
      tegnTrækTilbage(null, 0);
      return;
    }
    if (!liggende.length && terningSkifte) {   // brættet er tomt imens
      tegnTrækTilbage(null, 0);
      return;
    }
  }
  lag.classList.remove('forsvinder');   // noget skal vises: laget er fremme

  while (lag.querySelectorAll('.d3').length > værdier.length) lag.querySelector('.d3').remove();
  while (lag.querySelectorAll('.d3').length < værdier.length) lag.appendChild(lavTerning());

  lag.classList.toggle('kan', kanKaste());

  const rest = sidste && !åbner ? [...t.pending] : [];
  lag.querySelectorAll('.d3').forEach((d, i) => {
    const v = værdier[i];
    const sted = steder[i] || steder[0];
    d.style.left = sted.x + '%';
    d.style.top = sted.y + '%';
    d.dataset.v = v;
    d.dataset.ejer = ejere[i];
    d.classList.toggle('d3--B', ejere[i] === 'B');
    if (!greb) lægTerning(d, v, sted.vri || 0);
    // Ved åbningen er det kun ens egen terning, man kan tage fat i
    d.classList.toggle('d3--fremmed', !åbning.afgjort && ejere[i] !== visning);
  });

  tegnTrækTilbage(sidste, t.pending.length);
  sidsteStilling = stilling(game);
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
  const sted = stederFor(game.turn.player)[0];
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

/* Alt hvad spillet siger, står ét sted: linjen under brættet. Sker der
 * noget, overtager det linjen et par sekunder, og så falder den tilbage
 * til hvis tur det er. To steder at kigge var ét for meget. */
function meld(tekst, stor) {
  const linje = el('status'), felt = el('status-tekst');
  if (!felt) return;
  felt.textContent = tekst;
  linje.className = 'status' + (stor ? ' status--stor' : '');
  linje.hidden = false;
  clearTimeout(meldeUr);
  meldeUr = setTimeout(() => { meldeUr = null; visStatus(); }, stor ? 2600 : 2000);
}

/* Den lave linje under brættet. Prikken er den vigtigste del: på delt
 * skærm kan man ellers ikke se, hvilken farve man selv spiller med. */
function visStatus() {
  const linje = el('status'), tekst = el('status-tekst');
  if (!linje || meldeUr) return;      // en hændelse har linjen lige nu
  if (!game) { linje.hidden = true; return; }
  tekst.textContent = statusTekst();
  linje.className = 'status';
  linje.hidden = !tekst.textContent;
}

/* Linjen skal kunne læses uden at man læser den, så den siger som regel
 * bare hvis tur det er. Om man skal slå eller trække kan man se på
 * brættet. Det ene sted, hvor der er noget at vide, er når en brik er
 * slået hjem: dér har man tre forsøg, og det tæller man ikke selv. */
function statusTekst() {
  if (game.winner) return T('vinder.linje', { navn: navnFor(game.winner) });
  if (game.lukket) return '';
  // Uden forbindelse sker der ingenting, når man trykker. Sig det.
  if (store.udenNet && store.udenNet()) return T('net.vaek');
  // På delt skærm skiftes man om at slå åbningsterningen, så dér skal der
  // stå hvem. Spiller man mod computeren eller online, slår man kun sin
  // egen, og så er der ingen at tage fejl af.
  if (!åbning.afgjort) {
    return hverSinTerning()
      ? T('start.hvem', { navn: navnFor(åbning.kaster || 'A') })
      : T('start.alle');
  }
  const spiller = game.turn.player;
  const navn = navnFor(spiller);
  if (kanKaste() && game.bar[spiller] > 0) {
    return T('hjem.' + Math.min(3, (game.turn.barAttempts || 0) + 1), { navn });
  }
  return tur(navn);
}

// "Computer 1s tur" er ikke dansk. Ved bordet er den bare computeren.
function navnFor(p) { return erAI(p) ? T('navn.computer') : NAVNE[p]; }


function meldNytILoggen() {
  if (game.log.length <= sidsteLog) { sidsteLog = game.log.length; return; }
  const linje = game.log[game.log.length - 1]
    .replace(/\bA\b/g, NAVNE.A).replace(/\bB\b/g, NAVNE.B);
  sidsteLog = game.log.length;
  // Motorens linjer er skrevet til en log. I pillen er der plads til en
  // kort sætning, så de vigtigste får deres egen.
  // Pillen siger kun det, linjen under brættet IKKE allerede siger. Hvis
  // tur det er, hvem der begynder, og hvem der vandt, står dér.
  // Aisy Daisy er spillets egen regel, og den eneste, hvor man pludselig
  // har flere træk end terningerne viser. Beskeden kommer alligevel, så
  // den må lige så godt sige hvad der sker.
  if (/Aisy Daisy/.test(linje)) return meld(T('aisy'), true);
  if (/kan ikke bruge resten/.test(linje)) return meld(T('traek.rest'));
  // Hvorfor man ikke kunne slå ind, er det eneste sted hvor forskellen
  // betyder noget: fem egne brikker lukker feltet lige så godt som to af
  // modstanderens, men fra bordet ser det ud som om der er frit.
  const lukket = /men felt (\d+) er (fuldt|spærret)/.exec(linje);
  if (lukket) return meld(T(lukket[2] === 'fuldt' ? 'ind.fuldt' : 'ind.spaerret', { felt: lukket[1] }));
  if (/ingen indslag/.test(linje)) return meld(T('ind.nej'));
  if (/alle tre forsøg/.test(linje)) return meld(T('hjem.brugt'));
  if (/slå om/.test(linje)) return meld(T('start.lige'));
}

/* "Tobias' tur", ikke bare "Tobias" — ellers ligner det en mærkat på
 * spilleren og ikke en besked om, hvem der er ved. */
function tur(navn) {
  return T('tur', { navns: navn + (/[sxzSXZ]$/.test(navn) ? "'" : 's') });
}

function tegnKnapper() {
  const t = game.turn;
  // Knappen dukker op, når det er ens tur, og forsvinder, når der er kastet.
  // Den er både en knap og den tydeligste besked om, at man er på.
  const knap = el('kast-knap');
  const kastbar = kanKaste() && !greb;
  knap.hidden = !kastbar;
  vækServeren();
  tegnReaktioner();
  // Kort og altid det samme, så navnet i midten kan blive i midten
  knap.textContent = 'Kast';

  if (åbning.afgjort && erAI(t.player) && !game.winner) {
    el('turn-name').textContent = NAVNE[t.player] + ' tænker…';
  }
}

// ------------------------------------------------------------------ åbningskast
/* Det første kast i spillet bruger de samme terninger som alle andre kast.
 * Man lærer ét greb og bruger det hele vejen igennem. */

/* Hvem begynder? Hver spiller slår sin egen terning. På delt skærm gør
 * de det efter hinanden — det er dét, opgøret er. Mod computeren og
 * online slår modstanderen sin af sig selv. */
function hverSinTerning() { return tilstand === 'hotseat' || tilstand === 'online'; }

function afgørStart() {
  const slag = () => 1 + Math.floor(Math.random() * 6);
  const mig = åbning.kaster;

  åbning[mig] = slag();
  if (hverSinTerning() && åbning[other(mig)] === null) {
    // Den anden mangler at slå sin
    åbning.kaster = other(mig);
    åbning.besked = `${NAVNE[åbning.kaster]} slår`;
    return null;
  }
  if (!hverSinTerning()) åbning[other(mig)] = slag();

  const a = åbning.A, b = åbning.B;
  if (a === b) {
    // Tallene bliver stående, til næste slag begynder: ellers har
    // terningen i luften intet tal at lande på
    åbning.slåOm = true;
    åbning.kaster = 'A';          // opgøret begynder forfra hos spiller 1
    åbning.besked = 'slå om';
    return null;
  }
  const starter = a > b ? 'A' : 'B';
  åbning.besked = `${NAVNE[starter]} begynder`;
  åbning.afgjort = true;
  åbning.vises = true;   // de to kast bliver liggende, til man har set dem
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
  valgtVedGreb = false;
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
  const netop = valgtVedGreb;
  valgtVedGreb = false;
  if (!spilbar() || s !== game.turn.player) return;
  const træk = Engine.legalMoves(game);
  // Er der valgt en brik, som kan slås ud, er bakken dér, den skal hen
  const ud = valgt && valgt.slags === 'felt'
    && træk.find((x) => x.type === 'bearoff' && x.from === valgt.felt);
  if (ud) return udfør(ud);
  if (!træk.some((m) => m.type === 'enter' || m.type === 'reenter')) return;
  // Valgte grebet bunken lige nu, er dette samme tryk — så skal det ikke
  // slås fra igen. Et nyt tryk bagefter fortryder som før.
  valgt = valgt && valgt.slags === 'pulje' && !netop ? null : { slags: 'pulje' };
  tegn();
}

/* Brikken løftes, når man holder den, og følger fingeren. Udgangsfeltet
 * tones ned, så man kan se, hvor den kom fra. Slipper man over et muligt
 * felt, lander den dér. Slipper man andre steder, går den tilbage.
 *
 * Et almindeligt tryk virker stadig: tryk på brikken, tryk på feltet. */

let brikGreb = null;
let netopFlyttet = false;   // så et slip ikke også tæller som et tryk
/* Et tryk på bakken er to hændelser: pointerdown vælger bunken, og click
 * kommer bagefter. Uden dette slog click valget fra igen, og så kunne man
 * kun flytte en brik ud af bunken ved at trække den — et tryk gjorde intet. */
let valgtVedGreb = false;

function feltUnder(x, y) {
  const e = document.elementFromPoint(x, y);
  return e ? e.closest('.point, .tray') : null;
}

/* Man sigter med den brik, man kan SE. Den svæver et stykke over
 * fingerspidsen, så brikken må ikke afgøres af, hvad der er under
 * fingeren — det er omkring 20 px længere nede, og det er tit nok til
 * at ramme et andet felt eller helt ved siden af. */
function sigtePunkt(x, y) {
  return { x, y: y - (brikGreb ? brikGreb.str * 0.4 : 0) };
}

/* Afstanden fra et punkt til et felt. Nul, når man er inde i feltet. */
function afstandTilFelt(p, r) {
  if (!r || !r.width) return Infinity;
  const dx = Math.max(r.left - p.x, 0, p.x - r.right);
  const dy = Math.max(r.top - p.y, 0, p.y - r.bottom);
  return Math.hypot(dx, dy);
}

function påBrættet(p) {
  const b = document.querySelector('.board');
  const r = b && b.getBoundingClientRect();
  return !!r && r.width > 0 && p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
}

/* Det felt, brikken lander på: det man peger på, ellers det nærmeste
 * lovlige. Rammer man ved siden af, skal trækket ikke smides væk —
 * felterne er smallere end en fingerspids. */
/* Brikken lander på det felt, den RØRER — altså hvor den svævende brik
 * og feltets firkant overlapper. Rører den flere, vinder det felt, den
 * dækker mest af. Rører den ingen, går den tilbage, hvor den kom fra.
 *
 * Det er den tredje regel på to dage, og den første der ikke kan tage
 * fejl ved kanten. Afstand i brikbredder rakte flere felter. Afstand i
 * feltbredder var bedre, men "slip den, hvor du tog den = fortryd" slog
 * fejl netop ved felt 1: det felt ligger klods op ad bakken, brikken
 * kommer fra, så genindslaget på en 1'er blev læst som en fortrydelse.
 * Overlap kender ingen af de problemer: enten rører brikken feltet,
 * eller også gør den ikke. */
function målFor(x, y, træk) {
  const p = sigtePunkt(x, y);
  const halv = (brikGreb ? brikGreb.str : 24) / 2;
  const brik = { v: p.x - halv, h: p.x + halv, t: p.y - halv, b: p.y + halv };
  const spiller = game.turn.player;
  let bedst = null;
  for (const m of træk) {
    const e = m.type === 'bearoff'
      ? el('pool-' + spiller)
      : document.querySelector(`.point[data-phys="${Engine.phys(spiller, m.to)}"]`);
    if (!e) continue;
    const r = e.getBoundingClientRect();
    if (!r.width) continue;
    const bredde = Math.min(brik.h, r.right) - Math.max(brik.v, r.left);
    const højde = Math.min(brik.b, r.bottom) - Math.max(brik.t, r.top);
    if (bredde <= 0 || højde <= 0) continue;       // brikken rører ikke feltet
    const dækning = bredde * højde;
    if (!bedst || dækning > bedst.dækning) bedst = { m, e, dækning };
  }
  return bedst;
}

function lovligeTræk(g) {
  const fra = g.kilde.slags === 'pulje' ? null : g.kilde.felt;
  return Engine.legalMoves(game).filter((m) => m.from === fra);
}

/* Vis undervejs, hvilket felt brikken ville lande på. */
function visNærmeste(x, y) {
  const bud = brikGreb ? målFor(x, y, lovligeTræk(brikGreb)) : null;
  document.querySelectorAll('.er-naermest').forEach((e) => e.classList.remove('er-naermest'));
  if (bud) bud.e.classList.add('er-naermest');
}

/* Hvorfor kan den brik ikke rykke? Terningerne, der er tilbage, er svaret. */
function forklarUdenTræk(kilde) {
  if (kanKaste()) return meld(T('traek.foerst'));
  const øjne = [...new Set(game.turn.pending)].sort((a, b) => a - b);
  const liste = øjne.join(' eller ');
  if (kilde.slags === 'pulje') {
    meld(liste ? T('traek.ind', { øjne: liste }) : T('traek.ind.alle'));
  } else {
    meld(liste ? T('traek.ryk', { øjne: liste }) : T('traek.ryk.alle'));
  }
}

function kobBrikker() {
  const bræt = document.querySelector('.board');

  bræt.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.d3') || e.target.closest('.kast-knap')) return;
    if (!spilbar()) return;
    // Rører en finger mere skærmen, mens man holder en brik, ville det
    // gamle greb blive overskrevet og dets svævende brik aldrig fjernet.
    if (brikGreb) {
      brikGreb.flyder.remove();
      brikGreb.vært.classList.remove('er-loeftet');
      brikGreb = null;
    }

    const spiller = game.turn.player;
    const træk = Engine.legalMoves(game);
    const pulje = e.target.closest('.tray');
    const p = e.target.closest('.point');

    // Er der valgt en brik, og kan den lægges her, er trykket svaret på
    // HVORHEN — så skal det ikke løfte den brik, der allerede ligger her.
    if (valgt && p) {
      const hertil = Engine.fieldOf(spiller, +p.dataset.phys);
      const fra = valgt.slags === 'pulje' ? null : valgt.felt;
      if (hertil !== fra && træk.some((m) => m.from === fra && m.to === hertil)) return;
    }

    let kilde = null, øverst = null, vært = null;

    /* Man skal kunne løfte sin egen brik, også når den ikke kan rykke
     * nogen steder hen. Før sad den bom fast, og så ligner det en app,
     * der hænger — ikke et træk, der ikke er lovligt. Den løftes, falder
     * tilbage, og linjen under brættet siger hvorfor. En brik uden træk
     * løftes på præcis samme måde som en, der kan rykke. */
    if (pulje && pulje.id === 'pool-' + spiller
        && game.waiting[spiller] + game.bar[spiller] > 0) {   // de udslåede er færdige
      const kanInd = træk.some((m) => m.type === 'enter' || m.type === 'reenter');
      kilde = { slags: 'pulje', uden: !kanInd };
      øverst = pulje.querySelector('.kant:last-of-type');
      vært = pulje;
    } else if (p) {
      const felt = Engine.fieldOf(spiller, +p.dataset.phys);
      const minBrik = p.querySelector('.stack .piece--' + spiller);
      if (træk.some((m) => m.from === felt)) {
        kilde = { slags: 'felt', felt };
        øverst = p.querySelector('.stack .piece:last-of-type');
        vært = p;
      } else if (minBrik) {
        kilde = { slags: 'felt', felt, uden: true };
        øverst = p.querySelector('.stack .piece:last-of-type');
        vært = p;
      }
    }
    if (!kilde) return;

    valgt = kilde;
    valgtVedGreb = true;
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

  // Bevægelse og slip følges på vinduet: slipper man lige uden for
  // brættet, skal brikken stadig lande, ikke bare falde tilbage
  window.addEventListener('pointermove', (e) => {
    if (!brikGreb) return;
    if (Math.hypot(e.clientX - brikGreb.x0, e.clientY - brikGreb.y0) > 5) brikGreb.flyttet = true;
    flytBrik(e.clientX, e.clientY);
    visNærmeste(e.clientX, e.clientY);
  });

  const slip = (e) => {
    if (!brikGreb) return;
    const g = brikGreb;
    brikGreb = null;
    g.flyder.remove();
    g.vært.classList.remove('er-loeftet');
    document.querySelectorAll('.er-naermest').forEach((x) => x.classList.remove('er-naermest'));

    if (g.kilde.uden) {
      valgt = null;          // ellers blev mærkerne væk på dem, der KAN rykke
      valgtVedGreb = false;
      forklarUdenTræk(g.kilde);
      tegn();
      return;
    }

    // Et tryk uden bevægelse er et valg — det klarer det almindelige klik.
    if (!g.flyttet) { tegn(); return; }

    netopFlyttet = true;
    valgtVedGreb = false;
    setTimeout(() => { netopFlyttet = false; }, 0);

    const bud = målFor(e.clientX, e.clientY, lovligeTræk(g));
    if (bud) return udfør(bud.m, { x: e.clientX, y: e.clientY });
    valgt = null;
    tegn();
  };
  window.addEventListener('pointerup', slip);
  window.addEventListener('pointercancel', slip);
}

function flytBrik(x, y) {
  if (!brikGreb) return;
  brikGreb.flyder.style.left = (x - brikGreb.str / 2) + 'px';
  brikGreb.flyder.style.top = (y - brikGreb.str * 0.9) + 'px';
}

/* `slipPunkt` er der, hvor fingeren slap brikken. Har man trukket den
 * derhen, skal den lægge sig på plads derfra — ikke flyve tilbage til
 * udgangspunktet og hen igen. Har man trykket i stedet, rejser den den
 * fulde vej, så man kan se hvorfra og hvortil. */
async function udfør(m, slipPunkt) {
  const spiller = game.turn.player;
  const fraRect = slipPunkt
    ? { left: slipPunkt.x, top: slipPunkt.y, width: 0, height: 0 }
    : (m.from === null
        ? el('pool-' + spiller)
        : document.querySelector(`.point[data-phys="${Engine.phys(spiller, m.from)}"]`)
      ).getBoundingClientRect();

  valgt = null;
  const vis = () => {
    tegn();
    const tilEl = m.type === 'bearoff'
      ? el('pool-' + spiller)
      : document.querySelector(`.point[data-phys="${Engine.phys(spiller, m.to)}"]`);
    glid(fraRect, tilEl, spiller);
  };

  // Over netværket har butikken allerede vist trækket, så brikken skal
  // bevæge sig nu — ikke når serveren svarer. Lokalt er der intet at vente
  // på, og dér tegnes der som før, efter at trækket er udført.
  const svar = store.træk(m);
  if (store.slags === 'server') vis();
  try {
    await svar;
  } catch (e) {
    tegn();
    return;
  }
  if (store.slags !== 'server') vis();
}

// Brikken glider fra sit gamle sted til sit nye.
function glid(fraRect, tilEl, spiller) {
  const fraFinger = fraRect.width === 0;
  const dæmpet = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (dæmpet) return;
  const brik = tilEl.querySelector('.piece:last-of-type') || [...tilEl.querySelectorAll('.kant:not(.kant--hjem)')].pop();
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
    låst = false;
    tegn();
    visNæste();
  };
  if (fraFinger) fly.style.transitionDuration = '.16s';
  fly.addEventListener('transitionend', færdig, { once: true });
  setTimeout(() => { if (document.body.contains(fly)) færdig(); }, fraFinger ? 240 : 600);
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
  if (låst || game.winner || venterPåModstander()) return false;
  if (!åbning.afgjort) {
    if (tilstand === 'auto') return false;
    // Online slår man kun sin egen terning — og kun én gang, til der er
    // slået om. Ellers stod knappen og lyste, mens man ventede.
    if (tilstand === 'online') {
      const mig = (store.minSide && store.minSide()) || visning;
      return åbning.slåOm || åbning[mig] === null;
    }
    return true;
  }
  if (erAI(game.turn.player)) return false;
  if (!store.kanHandle(game.turn.player)) return false;
  const fase = game.turn.stage;
  return fase === 'await-roll' || fase === 'await-roll-one';
}

function antalTerninger() {
  // Ved åbningen kaster man kun sin egen terning. Modstanderens kommer
  // ind fra deres side af brættet — ellers ser det ud, som om én person
  // kaster begge, og det er ikke det, der sker.
  if (!åbning.afgjort) return 1;
  return game.turn.stage === 'await-roll-one' ? 1 : 2;
}

// --- i hånden og i luften -------------------------------------------
/* Terningerne er små genstande med deres egen bane. Hver har position,
 * højde over bordet, fart og drej om to akser — og en skygge under sig,
 * der fortæller hvor højt den er.
 *
 * Tyngdekraften trækker dem ned, de hopper, mister fart, og når slaget er
 * afgjort, drejer de det sidste stykke om på det tal, der blev slået.
 * Tallet findes ikke i animationen: den venter på det.
 */

/* Terningen kastes MOD brættet, ikke op i luften. Den forlader hånden på
 * vej nedad, rammer pladen tidligt og skrider ud til sit sted.
 * Vandret er banen styret, så den hverken skyder forbi målet eller skal
 * trækkes tilbage bagefter. Lodret er fri fysik — men den stiger aldrig
 * over hånden, og det er dét, der gør kastet fladt. */
const TYNGDE = 0.013;      // px pr. millisekund i anden
const HOP = 0.58;          // hvor meget fart en terning beholder i et hop
const RULLETID = 260;      // så længe ruller den mindst, før den må lægge sig
const VENTEFART = 0.34;    // så meget fart holder den, mens den venter på sit tal
const HVILETID = 850;      // så længe ligger et slag, turen er gået videre fra
const AFSÆT = -0.02;       // den slippes på vej ned, ikke opad

let kastUr = null;
let terninger = [];        // dem der er i luften eller i hånden
let holder = false;
let sidsteRamme = 0;

function dæmpet() {
  return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function lavFlyver(ejer) {
  const f = document.createElement('div');
  f.className = 'flyver';
  const kube = lavTerning(ejer);
  f.appendChild(kube);
  return { f, kube };
}

function åbnHånden() {
  hånd = document.createElement('div');
  hånd.className = 'kast-lag';
  document.body.appendChild(hånd);
}

function tagOp(x, y) {
  afslutÅbning();
  // Prikkerne hører til det kast, der ligger på brættet. Tager man
  // terningerne op igen, blev de ellers stående, hvor terningerne lå.
  const gamlePrikker = el('dice').querySelector('.traek-tilbage');
  if (gamlePrikker) gamlePrikker.remove();
  const antal = antalTerninger();
  const ejere = åbning.afgjort
    ? Array.from({ length: antal }, () => game.turn.player)
    : [visning];   // ens egen side ligger altid nederst

  åbnHånden();
  // Skjul de terninger, der kommer i luften — og kun dem. På delt skærm
  // slår modstanderen selv, så deres allerede slåede terning skal blive
  // liggende. Mod computeren og online flyver deres med, og så skal den
  // væk: ellers blev den gamle terning liggende ved siden af den nye,
  // når man slog om efter lige mange øjne.
  const mine = new Set(ejere);
  if (!åbning.afgjort && !hverSinTerning()) mine.add(other(ejere[0]));
  el('dice').querySelectorAll('.d3').forEach((d) => {
    if (mine.has(d.dataset.ejer)) d.style.visibility = 'hidden';
  });

  terninger = [];
  for (let i = 0; i < antal; i++) {
    const { f, kube } = lavFlyver(ejere[i]);
    hånd.appendChild(f);
    terninger.push({
      el: f, kube, ejer: ejere[i],
      x: x + (i - (antal - 1) / 2) * 34, y,
      z: 34, vx: 0, vy: 0, vz: 0,
      rx: Math.random() * 360, ry: Math.random() * 360,
      vrx: 0.12, vry: 0.18,
      mål: null, hvilende: false,
      åbner: !åbning.afgjort, forsinkelse: 0,
    });
  }

  greb = { mål: { x, y }, spor: [{ t: performance.now(), x, y }] };
  holder = true;
  sidsteRamme = performance.now();
  tegnFlyvere();
  kastUr = requestAnimationFrame(ramme);
}

function fart() {
  const nu = performance.now();
  const spor = greb.spor.filter((p) => nu - p.t < 110);
  if (spor.length < 2) return { x: 0, y: 0 };
  const a = spor[0], b = spor[spor.length - 1];
  const dt = Math.max(16, b.t - a.t);
  return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
}

// --- banen -----------------------------------------------------------

function ramme(nu) {
  const dt = Math.min(34, nu - sidsteRamme);
  sidsteRamme = nu;

  if (holder) {
    // Terningerne hænger efter fingeren og ruller langsomt i hånden
    terninger.forEach((d, i) => {
      const forskydning = (i - (terninger.length - 1) / 2) * 34;
      const følg = 1 - Math.pow(0.7, dt / 16.7);    // ens på 60 og 120 Hz
      d.x += ((greb.mål.x + forskydning) - d.x) * følg;
      d.y += (greb.mål.y - d.y) * følg;
      d.z += (36 - d.z) * følg * 0.67;
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
    });
  } else {
    terninger.forEach((d) => {
      if (d.hvilende) return;

      // Modstanderens terning venter et øjeblik, så de to kast ikke
      // falder sammen til ét
      if (d.forsinkelse > 0) {
        d.forsinkelse -= dt;
        if (d.forsinkelse > 0) return;
        d.el.style.visibility = '';
      }

      d.t += dt;

      // Lodret: den falder mod pladen og hopper lavt et par gange
      d.vz -= TYNGDE * dt;
      d.z += d.vz * dt;
      if (d.z <= 0) {
        d.z = 0;
        if (Math.abs(d.vz) > TYNGDE * 30) d.vz = -d.vz * HOP;
        else d.vz = d.landing ? 0 : 0.2;      // den rasler, til den må lægge sig
      }

      if (d.landing) { lægSig(d, dt); return; }

      /* Den ruller mod sit sted, men når det ikke helt, og den holder
       * aldrig op med at rulle. Før stod den stille på en tilfældig side,
       * når svaret lod vente på sig — det lignede et slag, og så skiftede
       * den øjne bagefter. */
      const p = 0.9 * (1 - Math.exp(-d.t / 170));
      d.x = d.x0 + (d.x1 - d.x0) * p;
      d.y = d.y0 + (d.y1 - d.y0) * p;
      const f = rullefart(d);
      d.rx += d.vrx * f * dt;
      d.ry += d.vry * f * dt;

      if (d.mål !== null && d.t >= RULLETID) læg(d);
    });
  }

  tegnFlyvere();

  if (terninger.length && terninger.every((d) => d.hvilende)) {
    landet();
    return;
  }
  kastUr = requestAnimationFrame(ramme);
}

function rullefart(d) { return Math.max(VENTEFART, Math.exp(-d.t / 420)); }

/* Så langt skal den dreje for at vise sit tal: altid videre i samme
 * retning, og mindst så langt, at den kan bremse blødt. */
function restvej(fra, til, fart, tid) {
  const vej = fart < 0 ? -1 : 1;
  let rest = ((til - fra) * vej % 360 + 360) % 360;
  while (rest < Math.abs(fart) * tid / 3) rest += 360;
  return rest * vej;
}

/* Nu kendes tallet. Landingen begynder med præcis den fart, terningen har,
 * og slutter i ro på det rigtige — der er ikke noget knæk imellem. */
function læg(d) {
  const [tx, ty] = DREJ[d.mål] || DREJ[1];
  const f = rullefart(d);
  const vrx = d.vrx * f, vry = d.vry * f;
  let tid = 360;
  const længst = Math.max(Math.abs(restvej(d.rx, tx, vrx, tid) / vrx), Math.abs(restvej(d.ry, ty, vry, tid) / vry));
  tid = Math.max(320, Math.min(560, 1.9 * længst));
  const glid = 0.9 * Math.exp(-d.t / 170) / 170;
  const led = (fra, rest, fart) => ({ fra, til: fra + rest, fart: fart * tid });
  d.landing = {
    t: 0, tid: dæmpet() ? 1 : tid,
    x: led(d.x, d.x1 - d.x, (d.x1 - d.x0) * glid),
    y: led(d.y, d.y1 - d.y, (d.y1 - d.y0) * glid),
    rx: led(d.rx, restvej(d.rx, tx, vrx, tid), vrx),
    ry: led(d.ry, restvej(d.ry, ty, vry, tid), vry),
  };
}

function lægSig(d, dt) {
  const l = d.landing;
  l.t += dt;
  const k = Math.min(1, l.t / l.tid);
  // Hermite: kendt fart ind, ingen fart ud
  const a = k * k * (3 - 2 * k), b = k * (1 - k) * (1 - k);
  for (const led of ['x', 'y', 'rx', 'ry']) {
    d[led] = l[led].fra + (l[led].til - l[led].fra) * a + l[led].fart * b;
  }
  if (k >= 1) { d.z = 0; d.hvilende = true; }
}

function tegnFlyvere() {
  terninger.forEach((d) => {
    d.el.style.transform = `translate3d(${d.x}px, ${d.y}px, 0)`;
    const k = d.landing ? Math.min(1, d.landing.t / d.landing.tid) : 0;
    const løft = Math.max(0, d.z) * (1 - k * k);     // nede, når den ligger
    stilTerning(d.kube, d.rx, d.ry, løft, !d.hvilende);
  });
}

/* Hold et punkt inde på den del af brættet, terningerne må lande på. */
function klem(p, rum) {
  return {
    x: Math.max(rum.x0, Math.min(rum.x1, p.x)),
    y: Math.max(rum.y0, Math.min(rum.y1, p.y)),
  };
}

/* Det, en terning helst ikke skal lande oven på: brikkerne og broen i
 * midten. Et tal, der ligger på en brik, kan man ikke læse. */
function hindringer() {
  const felt = document.querySelector('.field');
  if (!felt) return [];
  return [...felt.querySelectorAll('.piece, .ridge')]
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > 0);
}

/* Er der frit her? Både fri af brikker og bro og af de andre terninger. */
function frit(p, halv, spærret, taget, afstand) {
  for (const r of spærret) {
    if (p.x + halv > r.left && p.x - halv < r.right
      && p.y + halv > r.top && p.y - halv < r.bottom) return false;
  }
  return taget.every((t) => Math.hypot(p.x - t.x, p.y - t.y) >= afstand - 1);
}

/* Det nærmeste frie sted ved det, man sigtede efter. Findes der intet
 * frit, tages det bedste bud, der i det mindste ikke dækker en anden
 * terning — brættet kan være så fyldt, at der ikke er en ren plet. */
function findPlads(ønsket, taget, afstand, rum, spærret, halv) {
  const start = klem(ønsket, rum);
  if (frit(start, halv, spærret, taget, afstand)) return start;
  let bedst = null, nærmest = Infinity;
  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 6; j++) {
      const p = {
        x: rum.x0 + (rum.x1 - rum.x0) * i / 12,
        y: rum.y0 + (rum.y1 - rum.y0) * j / 6,
      };
      if (!frit(p, halv, spærret, taget, afstand)) continue;
      const afst = Math.hypot(p.x - start.x, p.y - start.y);
      if (afst < nærmest) { nærmest = afst; bedst = p; }
    }
  }
  return bedst || fritSted(taget[0] || start, taget, afstand, rum);
}

/* Et sted ved siden af de andre terninger, hvor denne kan ses for sig.
 * Prøver rundt om i otte retninger og tager den første, der både er
 * inde på brættet og fri af de øvrige. */
function fritSted(nær, taget, afstand, rum) {
  for (let grad = 0; grad < 360; grad += 45) {
    const r = grad * Math.PI / 180;
    const p = klem({ x: nær.x + Math.cos(r) * afstand, y: nær.y + Math.sin(r) * afstand }, rum);
    if (taget.every((t) => Math.hypot(p.x - t.x, p.y - t.y) >= afstand - 1)) return p;
  }
  return klem({ x: nær.x + afstand, y: nær.y }, rum);
}

/* Brættets terninger sidder efter deres øverste venstre hjørne, de
 * flyvende efter deres midtpunkt. Den halve terning er forskellen. */
function halvTerning() {
  return ((terninger[0] ? terninger[0].kube : document.querySelector('.d3'))?.offsetWidth || 28) / 2;
}

/* Hvor en åbningsterning skal lande: ved ejer, ikke ved rækkefølge — den
 * ene ligger i hånden, den anden kommer flyvende fra den anden side. */
function åbningsMål(plade, steder, ejer, i) {
  const s = steder.find((p) => p.ejer === ejer) || steder[i] || steder[0];
  // Ingen skønnede tillæg her: den halve terning ER forskellen mellem
  // hjørne og midtpunkt, og den er målt, ikke gættet.
  const halv = halvTerning();
  return {
    x: plade.left + plade.width * s.x / 100 + halv,
    y: plade.top + plade.height * s.y / 100 + halv,
  };
}

/* Modstanderens åbningskast. Den kommer ind over kanten på deres egen
 * halvdel, et øjeblik efter ens eget — to kast, ikke ét. */
function modstanderKaster(plade, steder, harMål) {
  const min = terninger[0];
  const ejer = other(min.ejer);
  const { f, kube } = lavFlyver(ejer);
  f.style.visibility = 'hidden';
  hånd.appendChild(f);

  // Uden mål på brættet (en visning uden layout) kaster den stadig —
  // bare på må og få, så forløbet er det samme.
  const mål = harMål ? åbningsMål(plade, steder, ejer, 1)
    : { x: min.x + 40, y: min.y - 140 };
  const fra = harMål
    ? { x: plade.left + plade.width * (0.26 + Math.random() * 0.12),
        y: plade.top - plade.height * 0.3 }
    : { x: min.x - 20, y: min.y - 300 };
  const vri = () => (1.1 + Math.random() * 1.1) * (Math.random() < 0.5 ? -1 : 1);
  const d = {
    el: f, kube, ejer, åbner: true,
    x: fra.x, y: fra.y, z: 34, vz: AFSÆT,
    x0: fra.x, y0: fra.y, x1: mål.x, y1: mål.y, t: 0,
    rx: Math.random() * 360, ry: Math.random() * 360,
    vrx: vri(), vry: vri(),
    forsinkelse: dæmpet() ? 0 : 260,
    mål: null, hvilende: false,
  };
  if (dæmpet()) { d.t = RULLETID; d.z = 0; d.vz = 0; d.vrx = 0; d.vry = 0; f.style.visibility = ''; }
  terninger.push(d);
}

// --- kastet ---------------------------------------------------------

let kastToken = 0;         // et afbrudt kast må ikke vågne igen, når svaret kommer
let aktueltSlag = null;    // det slag, der er i luften

/* Hent slaget på serveren. Null, hvis det ikke nåede frem. */
async function hentSlag(erÅbning) {
  const mig = store.minSide();
  const nr = (g) => (g && g.sidsteKast ? g.sidsteKast.nr : 0);
  try {
    if (erÅbning) {
      await store.åbning();
      return { ejer: mig, dice: [store.game.aabning[mig]], åbner: true };
    }
    const før = nr(store.game);
    await store.kast();
    return nr(store.game) !== før ? { ejer: mig, dice: store.game.sidsteKast.dice } : null;
  } catch (e) {
    return null;
  }
}

/* Hvor terningerne skal lande: ved det, man sigtede efter, men inde på den
 * rigtige halvdel, fri af brikkerne og aldrig oven i hinanden. */
function landingspladser(plade, base, antal, ejer) {
  const r = egetRum(ejer);
  const rum = {
    x0: plade.left + plade.width * r.x0 / 100, x1: plade.left + plade.width * r.x1 / 100,
    y0: plade.top + plade.height * r.y0 / 100, y1: plade.top + plade.height * r.y1 / 100,
  };
  const halv = halvTerning();
  const afstand = halv * 3;            // midte til midte: halvanden terning
  const spærret = hindringer();
  const start = base || { x: (rum.x0 + rum.x1) / 2, y: (rum.y0 + rum.y1) / 2 };
  const taget = [];
  for (let i = 0; i < antal; i++) {
    const ønsket = i === 0 ? start : { x: taget[0].x + afstand, y: taget[0].y };
    taget.push(findPlads(ønsket, taget, afstand, rum, spærret, halv));
  }
  return taget;
}

function sendAfsted(d, mål) {
  const vri = () => (1.1 + Math.random() * 1.1) * (Math.random() < 0.5 ? -1 : 1);
  Object.assign(d, { x0: d.x, y0: d.y, x1: mål.x, y1: mål.y, t: 0, vz: AFSÆT, vrx: vri(), vry: vri(), landing: null });
  if (dæmpet()) Object.assign(d, { t: RULLETID, z: 0, vz: 0 });
}

async function kastes(v) {
  if (!greb || !holder) return;
  const token = ++kastToken;
  greb = null;
  holder = false;

  låst = true;
  harKastet = true;
  tegnKnapper();

  const erÅbning = !åbning.afgjort && !åbning.vises;
  if (erÅbning && åbning.slåOm) {       // nyt opgør: ryd det uafgjorte
    åbning.A = null; åbning.B = null; åbning.slåOm = false;
  }
  const online = store.slags === 'server';
  // Først nu, hvor man slipper. Blev der slået, mens man holdt terningerne,
  // så modstanderen slaget, før det var kastet.
  const svar = online ? hentSlag(erÅbning) : (erÅbning ? Promise.resolve(afgørStart()) : store.kast().catch(() => null));

  const plade = document.querySelector('.field').getBoundingClientRect();
  const harMål = plade.width > 0 && plade.height > 0;
  const steder = erÅbning ? åbningsSteder() : null;
  let sigte;
  if (!harMål) {
    sigte = terninger.map((d) => ({ x: d.x + v.x * 120, y: d.y + v.y * 120 }));
  } else if (steder) {
    sigte = terninger.map((d, i) => åbningsMål(plade, steder, d.ejer, i));
  } else {
    // Dér, hvor man kastede dem hen. Lagde man dem bare, midt på egen halvdel.
    const fart = Math.hypot(v.x, v.y);
    const længde = Math.min(300, fart * 240);
    const først = terninger[0];
    const base = fart < 0.12 ? null
      : { x: først.x + v.x / fart * længde, y: først.y + v.y / fart * længde };
    sigte = landingspladser(plade, base, terninger.length, terninger[0].ejer);
  }
  terninger.forEach((d, i) => sendAfsted(d, sigte[i]));
  if (erÅbning && !hverSinTerning()) modstanderKaster(plade, steder, harMål);

  // Slaget afgøres, mens de er i luften. Terningerne lægger sig først,
  // når svaret er der — så animationen kan ikke finde på et tal.
  const resultat = await svar;
  if (token !== kastToken) return;        // man er gået fra brættet imens

  if (online) {
    if (!resultat) return kastetGlippede();
    aktueltSlag = resultat;
    terninger.forEach((d, i) => { d.mål = resultat.dice[i] || resultat.dice[0]; });
    return;
  }

  if (erÅbning) {
    if (resultat) await store.nytSpil({ starts: resultat });
    // Også et uafgjort opgør skal siges højt — før blev beskeden kun
    // lagt frem, når der VAR fundet en starter, så "slå om" sagde intet
    if (resultat || åbning.slåOm) game.log.push(åbning.besked);
    aktueltSlag = null;
    terninger.forEach((d) => { d.mål = åbning[d.ejer]; });
    return;
  }
  const k = game.sidsteKast;
  aktueltSlag = { ejer: k.player, dice: k.dice };
  terninger.forEach((d, i) => { d.mål = k.dice[i] || k.dice[0]; });
}

/* Serveren svarede ikke. Terningerne lægges tilbage — de viser ikke et tal,
 * for der er ikke noget. */
function kastetGlippede() {
  slipGrebet();
  if (!store.udenNet()) meld(T('net.kast'));
}

/* Modstanderens kast. Det flyver præcis som ens eget, bare ind fra hans
 * side, og her kendes tallet på forhånd. */
function fremmedKast(slag) {
  const plade = document.querySelector('.field').getBoundingClientRect();
  if (!plade.width || dæmpet()) return false;     // brættet er ikke fremme
  if (åbning.vises) { clearTimeout(åbningsUr); åbningsUr = null; åbning.vises = false; }

  kastToken++;
  låst = true;
  valgt = null;
  aktueltSlag = slag;
  åbnHånden();
  el('dice').querySelectorAll('.d3, .traek-tilbage').forEach((d) => {
    if (!slag.åbner || d.dataset.ejer === slag.ejer) d.style.visibility = 'hidden';
  });
  const x = plade.left + plade.width * (0.3 + Math.random() * 0.4);
  terninger = slag.dice.map((v, i) => {
    const { f, kube } = lavFlyver(slag.ejer);
    hånd.appendChild(f);
    return {
      el: f, kube, ejer: slag.ejer, åbner: !!slag.åbner, mål: v,
      x: x + i * 34, y: plade.top - 60, z: 40,
      rx: Math.random() * 360, ry: Math.random() * 360, hvilende: false, forsinkelse: 0,
    };
  });
  const mål = slag.åbner
    ? [åbningsMål(plade, åbningsSteder(), slag.ejer, 0)]
    : landingspladser(plade, { x: x + (Math.random() - 0.5) * 160, y: plade.top + plade.height * 0.3 },
      terninger.length, slag.ejer);
  terninger.forEach((d, i) => sendAfsted(d, mål[i]));
  tegnFlyvere();
  tegnKnapper();
  sidsteRamme = performance.now();
  kastUr = requestAnimationFrame(ramme);
  return true;
}

/* Spillet siger "Aisy Daisy", når 1 og 2 lægger sig — på begge telefoner.
 * En iPhone spiller kun lyd, efter at man har rørt skærmen, så lyden åbnes
 * ved det første tryk. Filen hentes samtidig, så den er klar i tide. */
let lyd = null;
let stemme = null;

function åbnLyd() {
  if (HUSK.læs('stemme') === 'fra') return;
  const Lyd = window.AudioContext || window.webkitAudioContext;
  if (!Lyd || typeof fetch === 'undefined') return;
  if (!lyd) {
    try { lyd = new Lyd(); } catch (e) { return; }
    fetch('/aisy-daisy.mp3')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('ingen lyd'))))
      .then((b) => new Promise((løs, afvis) => lyd.decodeAudioData(b, løs, afvis)))
      .then((b) => { stemme = b; })
      .catch(() => {});                     // uden lyden spilles der bare videre
  }
  // Har telefonen været låst, eller kom der et opkald, er lyden lukket igen
  if (lyd.state !== 'running') lyd.resume().catch(() => {});
}
['pointerup', 'touchend', 'click'].forEach((h) => window.addEventListener(h, åbnLyd, { capture: true, passive: true }));

function afspilStemme() {
  if (!lyd || !stemme || lyd.state !== 'running') return false;
  const kilde = lyd.createBufferSource();
  kilde.buffer = stemme;
  kilde.connect(lyd.destination);
  kilde.start();
  return true;
}

function sigAisy(øjne) {
  if (øjne.length !== 2 || øjne[0] + øjne[1] !== 3) return false;
  if (HUSK.læs('stemme') === 'fra' || document.hidden || el('skaerm-spil').hidden) return false;
  return afspilStemme();
}

/* De ligger stille. Kunne slaget ikke bruges, er turen allerede gået videre,
 * og brættet ville fjerne dem med det samme — så bliver de liggende lidt. */
function landet() {
  cancelAnimationFrame(kastUr);
  kastUr = null;
  const t = ((aktueltSlag && aktueltSlag.efter) || ventende || game).turn;
  const sidste = t.rolls[t.rolls.length - 1];
  const ligger = !aktueltSlag || aktueltSlag.åbner
    || (t.player === aktueltSlag.ejer && sidste && sidste.dice.join() === aktueltSlag.dice.join());
  if (ligger) return færdigKastet();
  const token = kastToken;
  setTimeout(() => { if (token === kastToken) færdigKastet(); }, HVILETID);
}

function færdigKastet() {

  // Hvor de endte, bliver hvor de ligger på brættet
  const plade = document.querySelector('.field').getBoundingClientRect();
  // Den flyvende terning sidder efter sit midtpunkt, brættets efter sit
  // øverste venstre hjørne. Uden denne halve terning rykker den sig i
  // overleveringen — det ligner et hop, lige når den er faldet til ro.
  const halv = halvTerning();
  // Åbningens to terninger ligger i hver sin halvdel. Dem husker vi ikke som
  // de steder, spillets egne terninger skal lande.
  if (plade.width > 0 && åbning.afgjort && !terninger.some((d) => d.åbner)) {
    // Grænserne er de samme som sigtets, og måles ligesom det på
    // midtpunktet. Blandede man de to, blev terningen skubbet ved
    // overleveringen, og det lignede et hop.
    const halvX = halv / plade.width * 100;
    const halvY = halv / plade.height * 100;
    const ejer = terninger[0].ejer;
    const r = egetRum(ejer);
    const steder = terninger.map((d) => ({
      x: Math.max(r.x0, Math.min(r.x1, (d.x - plade.left) / plade.width * 100)) - halvX,
      y: Math.max(r.y0, Math.min(r.y1, (d.y - plade.top) / plade.height * 100)) - halvY,
      vri: 0,
    }));
    if (erFremmed(ejer)) fremmedeSteder = steder; else terningSteder = steder;
  }

  // Brættets terninger overtager præcis dér, hvor de flyvende endte —
  // uden overgang, så skiftet ikke kan ses.
  const lag = el('dice');
  lag.classList.add('uden-overgang');
  lag.querySelectorAll('.d3, .traek-tilbage').forEach((d) => { d.style.visibility = ''; });

  if (aktueltSlag && !aktueltSlag.åbner) sigAisy(aktueltSlag.dice);
  const luft = hånd;
  hånd = null;
  terninger = [];
  aktueltSlag = null;
  valgt = null;
  låst = false;
  if (ventende) visNæste(); else tegn();
  void lag.offsetWidth;            // tving browseren til at tegne, før vi slipper

  if (luft) luft.remove();
  requestAnimationFrame(() => {
    lag.classList.remove('uden-overgang');
    // Nu er hånden tom, så brættet må gerne vende, hvis turen er gået videre
    tegn();
  });
}

/* Åbningens to terninger ligger og venter et øjeblik, så man kan nå at se
 * begge kast. Bagefter bliver brættet til et almindeligt bræt. */
let åbningsUr = null;

function afslutÅbning() {
  clearTimeout(åbningsUr); åbningsUr = null;
  if (!åbning.vises) return;
  åbning.vises = false;
  if (ventende) visNæste(); else tegn();
}

// Computeren kaster også — bare uden en finger.
function kast() {
  if (låst || game.winner || greb) return;
  const plade = document.querySelector('.field').getBoundingClientRect();
  const x = plade.width ? plade.left + plade.width * 0.3 : 100;
  const y = plade.height ? plade.top + plade.height * 0.62 : 100;
  tagOp(x, y);
  setTimeout(() => kastes({ x: 0.35 + Math.random() * 0.3, y: -0.12 }), 260);
}

/* Læg terningerne fra sig uden at kaste dem. Bruges, når man forlader
 * brættet midt i et greb. */
function slipGrebet() {
  if (!greb && !hånd) return;
  cancelAnimationFrame(kastUr);
  kastToken++;
  greb = null; holder = false; låst = false;
  terninger = [];
  if (hånd) { hånd.remove(); hånd = null; }
  el('dice').querySelectorAll('.d3, .traek-tilbage').forEach((d) => { d.style.visibility = ''; });
  tegn();
  visNæste();
}

// --- berøring -------------------------------------------------------

function kobTerninger() {
  const lag = el('dice');

  lag.addEventListener('pointerdown', (e) => {
    const terning = e.target.closest('.d3');
    if (!terning || !kanKaste()) return;
    // Modstanderens åbningsterning kaster de selv
    if (!åbning.afgjort && terning.dataset.ejer !== visning) return;
    e.preventDefault();
    try { lag.setPointerCapture(e.pointerId); } catch (err) { /* ikke alle visninger */ }
    tagOp(e.clientX, e.clientY);
  });

  // Også bevægelsen skal følges uden for laget — ellers står terningerne
  // stille i hånden, så snart fingeren er ude over kanten
  window.addEventListener('pointermove', (e) => {
    if (!greb) return;
    greb.mål = { x: e.clientX, y: e.clientY };
    greb.spor.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (greb.spor.length > 8) greb.spor.shift();
  });

  /* Slippet skal fanges, uanset HVOR fingeren slipper. Når man tager
   * terningerne op, skjules de og erstattes af flyvende terninger i et
   * andet lag — så er det ikke længere terningen, fingeren er over, og
   * et slip uden for laget nåede aldrig herind. Så blev grebet hængende:
   * terningerne drejede videre i luften, knappen forsvandt, og det
   * overlevede turen til menuen. */
  const slip = () => { if (greb && holder) kastes(fart()); };
  window.addEventListener('pointerup', slip);
  window.addEventListener('pointercancel', slip);
  lag.addEventListener('lostpointercapture', slip);
  // Skifter man app eller faneblad midt i et greb, skal de også af sted
  window.addEventListener('blur', slip);
  document.addEventListener('visibilitychange', () => { if (document.hidden) slip(); });
}

async function nytSpil() {
  clearTimeout(aiUr); aiUr = null;
  clearTimeout(åbningsUr); åbningsUr = null;
  åbning = { afgjort: false, vises: false, A: null, B: null, besked: '', kaster: 'A' };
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

/* Hvor længe computeren venter, så man kan nå at se, hvad den gør. */
const AI_FØR_KAST = 1100;     // efter turen er gået videre, før den slår
const AI_MELLEM_TRÆK = 1600;  // 600 ms glidning + 1 s til at nå at se den lande

/* Står telefonen op, kan man ikke se brættet, og så skal computeren
 * vente. Ellers spiller den hele sin tur, mens skærmen siger "vend
 * telefonen", og man har misset det hele, når man vender tilbage. */
function staaende() {
  return !!(window.matchMedia
    && window.matchMedia('(orientation: portrait) and (max-width: 1024px)').matches);
}

function planlægAI() {
  if (aiUr || låst || game.winner || staaende()) return;
  if (!åbning.afgjort) {
    if (tilstand === 'auto') aiUr = setTimeout(() => { aiUr = null; kast(); }, 400);
    return;
  }
  if (!erAI(game.turn.player)) return;
  if (åbning.vises) {
    aiUr = setTimeout(() => { aiUr = null; afslutÅbning(); planlægAI(); }, 1300);
    return;
  }
  // Computeren skal kunne følges med øjnene. En brik er 600 ms om at
  // glide på plads, så 520 ms betød, at næste træk begyndte, før det
  // forrige var landet — og en dobbelt blev til fire træk oven i hinanden.
  const skalKaste = game.turn.stage === 'await-roll' || game.turn.stage === 'await-roll-one';
  aiUr = setTimeout(aiTræk, tilstand === 'auto' ? 300 : (skalKaste ? AI_FØR_KAST : AI_MELLEM_TRÆK));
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
  // Ingen tilstand fra brættet må følge med over på en anden skærm
  if (hvilken !== 'spil') slipGrebet();
  ['menu', 'spil'].forEach((navn) => {
    el('skaerm-' + navn).hidden = hvilken !== navn;
  });
  if (hvilken === 'menu') opdaterMenu();
  else lukAlleArk();             // går spillet i gang, er skufferne færdige
  // Mens man spiller, må siden ikke kunne trækkes op og ned
  document.body.classList.toggle('spiller', hvilken === 'spil');
  tegnReaktioner();
  if (window.scrollY) window.scrollTo(0, 0);
}

// Den gule boks skal sige, hvilket af de tre slags spil der venter
function hvilketSpil() {
  if (tilstand === 'online') return T('menu.spil.online', { navn: NAVNE[other(store.minSide() || 'A')] });
  return T(tilstand === 'hotseat' ? 'menu.spil.skift' : 'menu.spil.vs');
}

function opdaterMenu() {
  const knap = el('btn-continue');
  if (!knap) return;
  const kan = spilIGang && !game.winner && !game.lukket;
  el('fortsaet').hidden = !kan;
  if (!kan) return;
  const titel = knap.querySelector('b'), under = el('continue-sub');
  if (venterPåModstander()) {
    titel.textContent = T('menu.kode');
    under.textContent = T('menu.kode.under');
  } else if (åbning.afgjort) {
    titel.textContent = T('menu.fortsaet', { spil: hvilketSpil() });
    under.textContent = tur(NAVNE[game.turn.player]);
  } else {                       // man kan ikke fortsætte noget, der ikke er begyndt
    titel.textContent = T('menu.tilbage', { spil: hvilketSpil() });
    under.textContent = T('menu.tilbage.under');
  }
}

/* Luk et spil fra menuen. Online får modstanderen det at vide — ellers sad
 * han og ventede på et træk, der aldrig kommer. */
function spørgOmLuk() {
  el('luk-tekst').textContent = tilstand !== 'online' ? T('luk.tekst')
    : venterPåModstander() ? T('luk.tekst.venter')
    : T('luk.tekst.online', { navn: NAVNE[other(store.minSide() || 'A')] });
  visArk('sheet-luk', true);
}

function lukSpil() {
  visArk('sheet-luk', false);
  if (tilstand === 'online') store.luk();
  rydSpil();
  opdaterMenu();
}

// Væk med spillet, uden at begynde på et nyt
function rydSpil() {
  slipGrebet();
  ventende = null;
  clearTimeout(trinUr); trinUr = null;
  clearTimeout(aiUr); aiUr = null;
  clearTimeout(åbningsUr); åbningsUr = null;
  if (store.slags === 'server') {
    store.stop();
    glemSpillet();
    // Stod koden i adressen, ville en genindlæsning åbne det lukkede spil
    if (/[?&]spil=/.test(location.search)) history.replaceState(null, '', location.pathname);
    store = createLocalStore();
    store.lyt((g) => { game = g; });
    aktivKode = '';
    skiftTilstand('hotseat');
  }
  spilIGang = false;
}

async function startSpil(hvilken) {
  slipGrebet();
  ventende = null;
  clearTimeout(trinUr); trinUr = null;
  if (store.slags === 'server') {
    store.stop();
    glemSpillet();        // man er gået videre til noget andet
    store = createLocalStore();
    store.lyt((g) => { game = g; });
  }
  skiftTilstand(hvilken);
  clearTimeout(aiUr); aiUr = null;
  clearTimeout(åbningsUr); åbningsUr = null;
  åbning = { afgjort: false, vises: false, A: null, B: null, besked: '', kaster: 'A' };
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

// ------------------------------------------------------------------ mod en ven
/* To mennesker, to skærme, intet login.
 *
 * Den ene starter et spil og får en kode på seks tegn. Koden er adgangen:
 * den anden skriver den ind — eller åbner linket, hvor den står i forvejen.
 *
 * Hver spiller får sin egen hemmelige pladskode, som bliver i browseren.
 * Den, der opretter, ser aldrig modstanderens. Så kan man ikke komme til
 * at dele et link, der lader nogen spille ens egne træk.
 */

let harServer = null;   // null = ikke undersøgt endnu

/* Gemmer i browseren, men husker det også i selve sessionen: et privat
 * vindue må ikke betyde, at navnene forsvinder, mens man spiller. */
const HUSK = {
  _her: {},
  læs(nøgle) {
    try {
      const v = localStorage.getItem('aisy.' + nøgle);
      if (v !== null) return v;
    } catch (e) { /* privat vindue */ }
    return nøgle in this._her ? this._her[nøgle] : null;
  },
  skriv(nøgle, værdi) {
    this._her[nøgle] = værdi;
    try { localStorage.setItem('aisy.' + nøgle, værdi); } catch (e) { /* privat vindue */ }
  },
};

/* Navnet står i indstillingerne, ikke på onlineskærmen. Har man ikke
 * skrevet noget, spiller man som Spiller 1 — det skal ikke spærre for at
 * komme i gang. */
/* Uden et navn hed BEGGE "Spiller 1", og så kunne man ikke se, hvem
 * beskederne handlede om. Den, der deltager, er Spiller 2. */
function mitNavn(standard = T('navn.1')) {
  return (HUSK.læs('navn') || '').trim() || standard;
}

function onlineFejl(besked) {
  const p = el('online-fejl');
  p.hidden = !besked;
  p.textContent = besked ? fejltekst(besked) : '';
}

/* Online er én skuffe med tre trin. Før var det tre hele skærme, mens alt
 * andet var skuffer — og så vidste man ikke, hvor man var. */
const TRIN = { valg: 'menu.online', kode: 'online.deltag', venter: 'online.oprettet' };
let onlineTrin = 'valg';
let aktivKode = '';

function visTrin(trin) {
  const inder = el('sheet-online').querySelector('.sheet__inner');
  const før = inder.offsetHeight;
  onlineTrin = trin;
  onlineFejl('');
  Object.keys(TRIN).forEach((t) => { el('trin-' + t).hidden = t !== trin; });
  el('online-titel').textContent = T(TRIN[trin]);
  inder.setAttribute('aria-label', T(TRIN[trin]));
  el('online-tilbage').hidden = trin !== 'kode';
  if (trin === 'venter') el('kode-vist').textContent = aktivKode;
  if (!arkÅbent('sheet-online')) { visArk('sheet-online', true); return; }
  // Er trinnet højere eller lavere, glider skuffen til sin nye højde
  const flyt = inder.offsetHeight - før;
  if (flyt && inder.animate && !roligt()) {
    inder.animate([{ transform: `translateY(${flyt}px)` }, { transform: 'none' }],
      { duration: 320, easing: 'cubic-bezier(.32, .72, 0, 1)' });
  }
}

function visDeltag() {
  el('kode-felt').value = '';
  visTrin('kode');
}

function venterPåModstander() {
  return tilstand === 'online' && !!store.navne && !store.navne.B && !!aktivKode;
}

async function undersøgServer() {
  if (harServer !== null) return harServer;
  harServer = await API.findes();
  if (!harServer) {
    el('online-sub').textContent = T('menu.online.nede');
  }
  return harServer;
}

async function visOnline() {
  visTrin('valg');

  // Uden server kan man se skærmen, men ikke oprette noget. Sig hvorfor.
  const klar = await undersøgServer();
  el('btn-opret').disabled = !klar;
  el('btn-tildeltag').disabled = !klar;
  el('btn-deltag').disabled = !klar;
  if (!klar) {
    onlineFejl(TEKST_STD['fejl.server']);
  }
}

async function opretSpil() {
  const navn = mitNavn();
  el('btn-opret').disabled = true;
  onlineFejl('');
  try {
    const svar = await API.opret(navn);
    HUSK.skriv('plads.' + svar.kode, svar.plads);
    huskSpillet(svar.kode);
    åbneSpil(svar.kode, svar.plads, svar);
    // Lukkede man skuffen imens, står koden under "Vis koden igen" i menuen
    if (arkÅbent('sheet-online')) visTrin('venter');
    opdaterMenu();
  } catch (e) {
    onlineFejl(e.message);
  } finally {
    el('btn-opret').disabled = false;
  }
}

async function deltagISpil(kodeFraLink) {
  const navn = mitNavn(T('navn.2'));
  const kode = (kodeFraLink || el('kode-felt').value || '').trim().toUpperCase();
  if (kode.length < 4) { onlineFejl(TEKST_STD['fejl.kort']); return; }
  el('btn-deltag').disabled = true;
  onlineFejl('');
  try {
    const svar = await API.deltag(kode, navn);
    HUSK.skriv('plads.' + kode, svar.plads);
    huskSpillet(kode);
    åbneSpil(kode, svar.plads, svar);
    visSkærm('spil');
    tegn();
  } catch (e) {
    onlineFejl(e.message);
  } finally {
    el('btn-deltag').disabled = false;
  }
}

function åbneSpil(kode, plads, start) {
  store.stop();
  clearTimeout(aiUr); aiUr = null;
  tilstand = 'online';
  aktivKode = kode;
  store = createRemoteStore({ kode, plads, start });
  store.lyt(fraServeren);
  store.lytReaktion(visReaktion);
  /* Serveren sendte stillingen med i svaret, men den stod kun i butikken.
   * Brættet viste derfor det FORRIGE spil — typisk et mod computeren —
   * indtil det første svar fra pollingen kom, og man kunne nå at røre ved
   * det. Derfor hentes den ind med det samme. */
  ventende = null;
  clearTimeout(trinUr); trinUr = null;
  førsteSvar = true;
  fraServeren(store.game);
  store.start();
}

/* Serverens stillinger vises én ting ad gangen. Er en terning i luften eller
 * en brik på vej, venter den nyeste stilling, til det er færdigt. */
let ventende = null;
let vistKast = 0;          // det kast i sporet, der lige har været i luften
let trinUr = null;         // et lille ophold mellem et kast og det næste træk
let vistSlag = 0;          // og på modstanderens sidste slag i opgøret
let førsteSvar = false;    // det, der lå i forvejen, skal ikke spilles op igen

function fraServeren(g) {
  if (!g) return;
  ventende = g;
  visNæste();
}

/* Det næste, der skete, siden brættet sidst blev tegnet. Motoren er den samme
 * som serverens, så stillingerne imellem kan regnes ud her, og hvert kast og
 * hvert træk vises for sig i den rækkefølge, de skete. Null betyder: gå
 * direkte til den nyeste stilling. */
const HØJST_BAGUD = 12;    // har man været væk længe, springes der frem

function næsteTrin(g) {
  if (førsteSvar || !g.spor || !g.spor.length) return null;
  if (game.aabning && !game.aabning.afgjort && g.aabning && g.aabning.afgjort) {
    // Opgøret er afgjort, og der er allerede sket mere. Afgørelsen vises først.
    const første = g.spor.find((h) => h.nr === 1);
    if (!første) return null;
    const frisk = Engine.createGame({ starts: første.p });
    frisk.aabning = g.aabning;
    return { game: frisk, h: null, sidste: false };
  }
  const nr = game.sporNr || 0;
  const h = g.spor.find((x) => x.nr === nr + 1);
  if (!h || g.sporNr - nr > HØJST_BAGUD) return null;
  if (g.sporNr === h.nr) return { game: g, h, sidste: true };
  try {
    const øjne = h.k ? h.k.slice() : [];
    const kopi = Engine.hydrate(Engine.dehydrate(game), () => øjne.shift());
    if (h.k) Engine.roll(kopi); else Engine.applyMove(kopi, h.m);
    return kopi.sporNr === h.nr ? { game: kopi, h, sidste: false } : null;
  } catch (e) {
    return null;
  }
}

function visNæste() {
  while (ventende && !låst && !hånd && !trinUr) {
    const g = ventende;
    const anden = other(store.minSide() || 'A');
    const slag = (g.aabning && g.aabning.slag && g.aabning.slag[anden]) || 0;
    const nytSlag = slag > vistSlag && !førsteSvar;
    vistSlag = slag;
    // Terningerne først, på det bræt man kender. Stillingen bagefter.
    if (nytSlag && g.aabning[anden]
        && fremmedKast({ ejer: anden, dice: [g.aabning[anden]], åbner: true })) return;

    const trin = næsteTrin(g);
    const kaster = !!(trin && trin.h && trin.h.k && trin.h.p === anden);
    if (kaster && vistKast !== trin.h.nr) {
      if (åbning.vises) return;             // afslutÅbning() tager den herfra
      vistKast = trin.h.nr;
      if (fremmedKast({ ejer: anden, dice: trin.h.k, efter: trin.game })) return;
      sigAisy(trin.h.k);                    // terningerne flyver ikke, men det skal stadig siges
    }
    vistKast = 0;
    if (!trin || trin.sidste) ventende = null;
    anvend(trin ? trin.game : g);
    // Er der mere på vej, skal man kunne nå at læse øjnene først
    if (ventende && kaster) {
      trinUr = setTimeout(() => { trinUr = null; visNæste(); }, 400);
    }
  }
}

function anvend(g) {
  // Hvad har modstanderen gjort siden sidste optegning?
  const flyt = ændring(sidsteStilling, stilling(g));
  game = g;
  spejlÅbning(g);
  førsteSvar = false;
  spilIGang = true;
  if (arkÅbent('sheet-online') && onlineTrin === 'venter' && store.navne && store.navne.B) {
    visSkærm('spil');           // modstanderen er kommet
  }
  sætNavne();
  if (!el('skaerm-menu').hidden) opdaterMenu();
  tegn();
  // Egne træk glider allerede fra udfør(). Det er modstanderens, der
  // manglede: hans brikker stod bare et nyt sted ved næste optegning.
  if (flyt && flyt.ejer !== store.minSide()) {
    const fraEl = typeof flyt.fra === 'number' ? punktEl(flyt.fra) : el('pool-' + flyt.ejer);
    const tilEl = typeof flyt.til === 'number' ? punktEl(flyt.til) : el('pool-' + flyt.ejer);
    if (fraEl && tilEl) glid(fraEl.getBoundingClientRect(), tilEl, flyt.ejer);
  }
}

/* Er det nu, jeg skal kaste, vækkes serveren imens. En funktion, der har
 * sovet, og en mobil, der skal finde nettet, kan ellers koste et halvt
 * sekund — og det blev brugt på, at terningerne rullede videre. */
let varmetDa = 0;

function vækServeren() {
  if (store.slags !== 'server' || !kanKaste() || Date.now() - varmetDa < 25000) return;
  varmetDa = Date.now();
  if (!åbning.afgjort) return API.varm('aabning');
  API.varm('kast');
  API.varm('traek');
}

/* Reaktioner. Online kan man ikke se hinanden, så et tryk viser en stor
 * emoji midt på modstanderens skærm. På delt skærm findes de ikke. */
let reaktionUr = null;
let sendtUr = null;

function tegnReaktioner() {
  const kan = store.slags === 'server' && !venterPåModstander() && !game.lukket && !el('skaerm-spil').hidden;
  el('reaktioner').hidden = !kan;
  document.body.classList.toggle('reagerer', kan);
}

function sendReaktion(knap) {
  if (sendtUr || store.slags !== 'server') return;       // én ad gangen, så det ikke bliver til støj
  store.reager(knap.dataset.e).catch(() => meld(T('net.emoji')));
  visEgenReaktion(knap);
  knap.classList.add('sendt');
  el('reaktioner').classList.add('venter');
  sendtUr = setTimeout(() => {
    sendtUr = null;
    knap.classList.remove('sendt');
    el('reaktioner').classList.remove('venter');
  }, 1500);
}

let egenUr = null;

function visEgenReaktion(knap) {
  const lag = el('reaktion-egen'), tegn = document.createElement('span');
  const k = knap.getBoundingClientRect();
  tegn.textContent = knap.textContent;
  tegn.style.setProperty('--fra-x', `${k.left + k.width / 2 - window.innerWidth / 2}px`);
  tegn.style.setProperty('--fra-y', `${k.top + k.height / 2 - window.innerHeight / 2}px`);
  lag.replaceChildren(tegn);
  lag.hidden = false;
  clearTimeout(egenUr);
  egenUr = setTimeout(() => { lag.hidden = true; lag.replaceChildren(); }, 1500);
}

function visReaktion(e) {
  const knap = document.querySelector(`#reaktioner [data-e="${e}"]`);
  if (!knap || el('skaerm-spil').hidden) return;
  const stor = el('reaktion'), tegn = document.createElement('span');
  tegn.textContent = knap.textContent;
  stor.replaceChildren(tegn);
  stor.hidden = false;
  clearTimeout(reaktionUr);
  reaktionUr = setTimeout(() => { stor.hidden = true; stor.replaceChildren(); }, 2200);
}

document.querySelectorAll('#reaktioner button').forEach((k) => {
  k.addEventListener('click', () => sendReaktion(k));
});

// Hvilken side sidder kameraet i? -90 er med toppen af telefonen til højre
function findKamera() { document.body.classList.toggle('kamera-hoejre', window.orientation === -90); }
window.addEventListener('orientationchange', findKamera);
findKamera();

let kopiUr = null;
function kopiérLink() {
  const link = location.origin + location.pathname + '?spil=' + aktivKode;
  const nej = () => onlineFejl(TEKST_STD['fejl.kopier']);
  if (!navigator.clipboard || !navigator.clipboard.writeText) return nej();
  navigator.clipboard.writeText(link).then(() => {
    // Kvitteringen står på selve knappen, så skuffen ikke skifter højde
    el('btn-kopier').textContent = T('online.kopieret');
    clearTimeout(kopiUr);
    kopiUr = setTimeout(() => { el('btn-kopier').textContent = T('online.kopier'); }, 2200);
  }, nej);
}

/* iOS lukker en webapp bag om ryggen på en, og så var spillet væk for
 * den, der ikke havde linket: pladsen var gemt, men ikke hvilket spil man
 * sad i. Nu huskes det, og menuen tilbyder at gå tilbage. */
function huskSpillet(kode) {
  HUSK.skriv('online', JSON.stringify({ kode, da: Date.now() }));
}

function glemSpillet() {
  HUSK.skriv('online', '');
}

const TOLV_TIMER = 12 * 60 * 60 * 1000;

async function genoptagOnline() {
  let gemt;
  try { gemt = JSON.parse(HUSK.læs('online') || 'null'); } catch (e) { gemt = null; }
  if (!gemt || !gemt.kode) return false;
  // Et spil fra i forgårs skal ikke dukke op af sig selv
  if (!gemt.da || Date.now() - gemt.da > TOLV_TIMER) { glemSpillet(); return false; }

  const plads = HUSK.læs('plads.' + gemt.kode);
  if (!plads) { glemSpillet(); return false; }

  try {
    const data = await API.hent(gemt.kode, plads);
    if (!data || !data.game || data.game.lukket) { glemSpillet(); return false; }
    åbneSpil(gemt.kode, plads, data);
    opdaterMenu();          // nu står der "Fortsæt spillet" i menuen
    return true;
  } catch (e) {
    glemSpillet();          // spillet findes ikke længere
    return false;
  }
}

// Åbner nogen et link med en kode i, skal de bare skrive deres navn
async function kodeFraAdressen() {
  const m = /[?&]spil=([A-Za-z0-9]{4,8})/.exec(location.search);
  if (!m) return false;
  const kode = m[1].toUpperCase();
  if (!(await undersøgServer())) return false;

  const gemt = HUSK.læs('plads.' + kode);
  if (gemt) {
    // Vi har spillet før på denne enhed — gå direkte ind
    åbneSpil(kode, gemt);
    visSkærm('spil');
    tegn();
    return true;
  }
  visDeltag();
  el('kode-felt').value = kode;
  return true;
}

// ------------------------------------------------------------------ regelarket

const LUK = {};        // sådan lukkes hver skuffe
const arkUr = {};

function roligt() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function arkÅbent(id) { return el(id).classList.contains('sheet--aaben'); }

/* Skuffen skal findes på siden, før den kan glide op, og først væk igen,
 * når den er gledet ned. Derfor to trin hver vej. */
function visArk(id, åben) {
  const ark = el(id);
  clearTimeout(arkUr[id]);
  if (åben) {
    ark.hidden = false;
    void ark.offsetWidth;              // tegn den nede, før den sendes op
    ark.classList.add('sheet--aaben');
  } else if (!ark.hidden) {
    if (ark.contains(document.activeElement)) document.activeElement.blur();
    ark.classList.remove('sheet--aaben');
    arkUr[id] = setTimeout(() => { ark.hidden = true; }, 320);
  }
}

function lukAlleArk() {
  Object.keys(LUK).forEach((id) => { if (arkÅbent(id)) LUK[id](); });
}

/* Alle skuffer lukkes på samme måde: krydset, et tryk ved siden af,
 * Escape — eller ved at trække skuffen ned. Man griber kun i grebet og
 * bjælken; resten skal kunne rulles. */
function kobSkuffe(id, luk, krydsId) {
  LUK[id] = luk;
  const ark = el(id);
  el(krydsId).addEventListener('click', luk);
  const inder = ark.querySelector('.sheet__inner');
  let y0 = null, dy = 0;

  const tag = (e) => {
    if (e.target.closest('button')) return;      // krydset er en knap
    y0 = e.clientY;
    dy = 0;
    inder.style.transition = 'none';
  };
  const flyt = (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    inder.style.transform = 'translateY(' + dy + 'px)';
  };
  const slip = () => {
    if (y0 === null) return;
    y0 = null;
    inder.style.transition = '';
    inder.style.transform = '';
    if (dy > 110) luk();          // trukket langt nok ned
  };

  ark.querySelectorAll('.sheet__greb, .sheet__bar').forEach((g) => {
    g.addEventListener('pointerdown', tag);
  });
  window.addEventListener('pointermove', flyt);
  window.addEventListener('pointerup', slip);
  window.addEventListener('pointercancel', slip);
  ark.addEventListener('click', (e) => { if (e.target === ark) luk(); });
}

function visRegler(åben) {
  visArk('sheet', åben);
}

// ------------------------------------------------------------------ opstart

byggBræt();
['A', 'B'].forEach((s) => el('pool-' + s).addEventListener('click', () => tapPulje(s)));
kobTerninger();
kobBrikker();
el('kast-knap').addEventListener('click', kast);
/* Hvem spiller? Et lille trin før spillet, hvor man skriver navnene.
 * De huskes, så det kun er ét tryk næste gang. */
let ventendeForm = 'hotseat';

/* Kun på skift spørges der om navne — dér er der to mennesker, og det
 * andet navn kender appen ikke. Mod computeren står ens eget navn i
 * indstillingerne, så der er ingen grund til at spørge igen. */
function spørgOmNavne(form) {
  if (form !== 'hotseat') return medNavn(() => startSpil(form));
  ventendeForm = form;
  el('navne-a').value = HUSK.læs('navn') || '';
  el('navne-b').value = HUSK.læs('navn2') || '';
  visArk('sheet-navne', true);
}

function startMedNavne() {
  HUSK.skriv('navn', (el('navne-a').value || '').trim());
  if (ventendeForm === 'hotseat') HUSK.skriv('navn2', (el('navne-b').value || '').trim());
  startSpil(ventendeForm);
}

/* Vendes telefonen, skifter brættet form. Tegn det om, så terninger og
 * brikker står rigtigt med det samme — men ikke midt i et kast. */
let vendUr = null;
el('vend-menu').addEventListener('click', () => visSkærm('menu'));

// Vendes telefonen tilbage, skal computeren i gang igen
window.addEventListener('orientationchange', () => setTimeout(planlægAI, 300));
window.addEventListener('resize', () => {
  clearTimeout(vendUr);
  vendUr = setTimeout(() => {
    if (hånd || brikGreb || el('skaerm-spil').hidden) return;
    tegn();
    planlægAI();        // lagde telefonen sig ned igen, skal computeren videre
  }, 120);
});

document.querySelectorAll('[data-start]').forEach((b) => {
  b.addEventListener('click', () => spørgOmNavne(b.dataset.start));
});
el('navne-start').addEventListener('click', startMedNavne);
kobSkuffe('sheet-navne', () => visArk('sheet-navne', false), 'navne-luk');
el('navne-a').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (ventendeForm === 'hotseat') el('navne-b').focus(); else startMedNavne();
});
el('navne-b').addEventListener('keydown', (e) => { if (e.key === 'Enter') startMedNavne(); });
el('btn-continue').addEventListener('click', () => {
  if (venterPåModstander()) return visTrin('venter');
  visSkærm('spil');
  tegn();
});
el('btn-menu').addEventListener('click', () => visSkærm('menu'));
el('btn-lukspil').addEventListener('click', spørgOmLuk);
el('luk-ja').addEventListener('click', lukSpil);
el('luk-nej').addEventListener('click', () => visArk('sheet-luk', false));
kobSkuffe('sheet-luk', () => visArk('sheet-luk', false), 'luk-luk');
el('btn-online').addEventListener('click', () => medNavn(visOnline));
kobSkuffe('sheet-online', () => visArk('sheet-online', false), 'online-luk');
el('btn-tildeltag').addEventListener('click', () => { visDeltag(); el('kode-felt').focus(); });
el('online-tilbage').addEventListener('click', visOnline);

/* Navnet spørges, første gang man vælger et spil — ikke når appen åbnes,
 * for så når man ikke at se, hvad det er for en app. Har man skrevet det i
 * indstillingerne, spørges der ikke. På delt skærm spørger "Hvem spiller?"
 * allerede om begge navne. Lukker man skuffen, er man tilbage, hvor man
 * var; "Videre" uden et navn er også et svar. */
let efterNavn = null;

function medNavn(videre) {
  if (HUSK.læs('spurgt-om-navn') || (HUSK.læs('navn') || '').trim()) return videre();
  efterNavn = videre;
  el('velkomst-navn').value = '';
  visArk('sheet-velkomst', true);
}

function gemVelkomst() {
  if (!arkÅbent('sheet-velkomst')) return;      // to hurtige tryk er ét svar
  const navn = (el('velkomst-navn').value || '').trim();
  if (navn) HUSK.skriv('navn', navn);
  HUSK.skriv('spurgt-om-navn', 'ja');
  const videre = efterNavn;
  visArk('sheet-velkomst', false);
  if (videre) setTimeout(videre, 200);          // lad skuffen glide ned først
}

el('velkomst-ok').addEventListener('click', gemVelkomst);
el('velkomst-navn').addEventListener('keydown', (e) => { if (e.key === 'Enter') gemVelkomst(); });
kobSkuffe('sheet-velkomst', () => { efterNavn = null; visArk('sheet-velkomst', false); }, 'velkomst-luk');
el('btn-opret').addEventListener('click', opretSpil);
el('btn-deltag').addEventListener('click', () => medNavn(deltagISpil));

el('btn-again').addEventListener('click', spilIgen);

async function spilIgen() {
  if (game.lukket) {          // modstanderen er gået
    rydSpil();
    return visSkærm('menu');
  }
  if (tilstand !== 'online') return startSpil(tilstand);
  const knap = el('btn-again');
  knap.disabled = true;
  try {
    await store.igen();     // serveren bygger et nyt spil i samme rum
  } catch (e) {
    meld(e.message ? fejltekst(e.message) : T('fejl.igen'));
  } finally {
    knap.disabled = false;
  }
}
el('btn-kopier').addEventListener('click', kopiérLink);
el('kode-felt').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); medNavn(deltagISpil); }
});
el('btn-rules').addEventListener('click', () => visRegler(true));

// ---------------------------------------------------------------- indstillinger
/* Navnet og brættets udseende huskes, så man ikke skal vælge dem hver gang. */

function sætBræt(valg) {
  const v = valg === 'klassisk' ? 'klassisk' : 'neutral';
  document.documentElement.dataset.braet = v;
  // Hent billederne nu, så bordet ligger klar, når spillet åbnes
  if (v === 'klassisk') ['/bord.webp', '/laeder.webp'].forEach((b) => { new Image().src = b; });
  document.querySelectorAll('.braetvalg__kort').forEach((k) => {
    k.setAttribute('aria-checked', String(k.dataset.braet === v));
  });
  return v;
}

function visIndstillinger(åben) {
  if (åben) {
    el('ind-navn').value = HUSK.læs('navn') || '';
    sætBræt(HUSK.læs('braet'));
    el('ind-prikker').checked = HUSK.læs('prikker') !== 'fra';
    el('ind-stemme').checked = HUSK.læs('stemme') !== 'fra';
  }
  visArk('sheet-ind', åben);
}

el('btn-ind').addEventListener('click', () => visIndstillinger(true));
kobSkuffe('sheet-ind', () => visIndstillinger(false), 'ind-luk');
// Alt gemmes, mens man skriver. "Færdig" på tastaturet skal bare lukke det.
el('ind-navn').addEventListener('keydown', (e) => { if (e.key === 'Enter') el('ind-navn').blur(); });

/* Gem som app. En iPhone lader ikke siden gøre det selv — den kan kun vise,
 * hvor man trykker. Andre browsere har deres egen boks, og så bruges den.
 * Er appen allerede gemt, er knappen der ikke. */
let gemBoks = null;
{
  const erApp = navigator.standalone === true
    || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  // Links åbnet inde i Messenger, Instagram og lignende
  const indlejret = apple && (/FBAN|FBAV|Instagram|Line\//.test(ua) || !/Safari\//.test(ua));
  el('btn-app').hidden = erApp || !apple;
  el('app-safari').hidden = !indlejret;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    gemBoks = e;
    el('btn-app').hidden = erApp;
  });
  window.addEventListener('appinstalled', () => { el('btn-app').hidden = true; });
}
kobSkuffe('sheet-app', () => visArk('sheet-app', false), 'app-luk');
el('btn-app').addEventListener('click', () => {
  if (!gemBoks) return visArk('sheet-app', true);
  gemBoks.prompt();
  gemBoks = null;                     // boksen kan kun bruges én gang
  el('btn-app').hidden = true;
});

/* Prikken i rammen viser, hvor brikken kan lægges. Den kan slås fra af
 * dem, der kender spillet og ikke vil hjælpes. */
function sætPrikker(på) {
  document.documentElement.dataset.prikker = på ? 'til' : 'fra';
  return på;
}
el('ind-prikker').addEventListener('change', () => {
  HUSK.skriv('prikker', sætPrikker(el('ind-prikker').checked) ? 'til' : 'fra');
});
sætPrikker(HUSK.læs('prikker') !== 'fra');
el('ind-stemme').addEventListener('change', () => {
  HUSK.skriv('stemme', el('ind-stemme').checked ? 'til' : 'fra');
  if (el('ind-stemme').checked) { åbnLyd(); afspilStemme(); }     // så man hører, hvad man slår til
});
el('ind-navn').addEventListener('input', () => {
  HUSK.skriv('navn', (el('ind-navn').value || '').trim());
});
document.querySelectorAll('.braetvalg__kort').forEach((k) => {
  k.addEventListener('click', () => HUSK.skriv('braet', sætBræt(k.dataset.braet)));
});
sætBræt(HUSK.læs('braet'));
kobSkuffe('sheet', () => visRegler(false), 'btn-close');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') lukAlleArk(); });
/* Egne tekster. De gemte bruges med det samme, så intet skifter for øjnene
 * af en; de nyeste hentes imens og er på plads et øjeblik efter. */
function gemteTekster() {
  try { return JSON.parse(HUSK.læs('tekster') || '{}'); } catch (e) { return {}; }
}

async function hentTekster() {
  if (typeof fetch === 'undefined') return;
  let egne;
  try { egne = (await API.kald('tekster')).tekster; } catch (e) { return; }
  const nye = JSON.stringify(egne || {});
  if (nye === (HUSK.læs('tekster') || '{}')) return;
  HUSK.skriv('tekster', nye);
  brugTekster(egne);
  sætNavne();
  if (arkÅbent('sheet-online')) el('online-titel').textContent = T(TRIN[onlineTrin]);
  if (el('skaerm-spil').hidden) opdaterMenu(); else tegn();
}
brugTekster(gemteTekster());
sætNavne();
hentTekster();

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
  // Findes serveren? Og kom nogen ind via et link med en kode i?
  kodeFraAdressen().then(async (gik) => {
    if (gik) return;
    if (await undersøgServer()) await genoptagOnline();
  });
}
