/* Aisy Daisy — laget mellem brættet og spiltilstanden.
 *
 * Brættet må ikke vide, om tilstanden ligger i hukommelsen eller på en server.
 * Derfor går alt, der ændrer et spil, gennem et store med den samme flade:
 *
 *   store.game          den aktuelle spiltilstand (læs kun)
 *   store.kast()        slå terningerne
 *   store.træk(m)       udfør et træk
 *   store.kanHandle(p)  må denne skærm flytte for spiller p?
 *   store.lyt(f)        kaldes hver gang tilstanden ændrer sig
 *
 * Der er ingen fortryd: et træk står fast, præcis som ved bordet når brikken
 * er sluppet.
 *
 * Alle handlinger er async. Lokalt svarer de med det samme; over netværket
 * svarer de, når serveren har godkendt.
 *
 * Én undtagelse: over netværket viser træk() stillingen efter trækket med
 * det samme og retter ind, når serveren svarer. Motoren er den samme begge
 * steder, så et lovligt træk giver samme stilling — og brikken skal ikke
 * stå stille, mens svaret er undervejs. Terningerne gør IKKE det samme.
 * De kommer fra serveren, og det er hele grunden til, at den findes.
 */

// ------------------------------------------------------------------ lokalt

function createLocalStore(options = {}) {
  let game = Engine.createGame(options);
  const lyttere = new Set();
  const meld = () => lyttere.forEach((f) => f(game));

  return {
    slags: 'lokal',
    get game() { return game; },
    get fejl() { return null; },
    get navne() { return null; },
    get venter() { return false; },

    kanHandle() { return true; },     // på én skærm spiller man begge sider
    minSide() { return game.turn.player; },

    async nytSpil(o = {}) { game = Engine.createGame(o); meld(); return game; },
    async kast() { Engine.roll(game); meld(); return game; },
    async træk(m) { Engine.applyMove(game, m); meld(); return game; },

    lyt(f) { lyttere.add(f); return () => lyttere.delete(f); },
    start() { return Promise.resolve(game); },
    stop() {},
  };
}

// ------------------------------------------------------------------ serveren

const API = {
  async kald(rute, krop) {
    const svar = await fetch('/api/' + rute, {
      method: krop ? 'POST' : 'GET',
      // Spillets tilstand må aldrig komme fra en gemt kopi. Serveren siger
      // det samme, men et GET uden dette kan nå at blive gemt undervejs.
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: krop ? JSON.stringify(krop) : undefined,
    });
    let data = {};
    try { data = await svar.json(); } catch (e) { /* ikke JSON */ }
    if (!svar.ok) {
      const e = new Error(data.fejl || 'Serveren svarede ikke som forventet.');
      e.fraServeren = true;      // serveren svarede — nettet er altså i orden
      throw e;
    }
    return data;
  },

  opret(navn) { return API.kald('nyt', { navn }); },
  deltag(kode, navn) { return API.kald('deltag', { kode, navn }); },
  hent(kode, plads) {
    return API.kald('spil?kode=' + encodeURIComponent(kode) + '&plads=' + encodeURIComponent(plads || ''));
  },

  // Findes serveren overhovedet? Udgaven, der kun er en side, har ingen API.
  async findes() {
    try {
      const svar = await fetch('/api/spil?kode=_', { headers: { accept: 'application/json' } });
      return (svar.headers.get('content-type') || '').includes('json');
    } catch (e) {
      return false;
    }
  },
};

/* Serveren er eneste skribent. Skærmen beder om et kast eller et træk og får
 * den nye tilstand tilbage — den regner den aldrig selv ud. Derfor kan en
 * genindlæsning midt i et kast ikke give et nyt slag.
 *
 * Modstanderens træk hentes ved at spørge serveren med jævne mellemrum.
 * Det er ikke så elegant som en åben forbindelse, men det har ingen
 * afhængigheder, det fejler forudsigeligt, og i et spil hvor man skiftes, er
 * to sekunder ikke til at mærke.
 */
function createRemoteStore({ kode, plads, start }) {
  let game = start && start.game ? start.game : null;
  let side = start && start.side ? start.side : null;
  let navne = start && start.navne ? start.navne : { A: null, B: null };
  let seq = start && typeof start.seq === 'number' ? start.seq : -1;
  let fejl = null;
  let ur = null;
  /* Hver gang vi selv skriver til serveren, tæller denne op. En forespørgsel,
   * der blev sendt FØR vores eget træk, kender ikke trækket — tog vi dens
   * svar, ville brikken flyve tilbage på plads, og det gjorde den: svaret
   * havde samme seq som før, og kun ældre seq blev kasseret. */
  let skriveNr = 0;
  let skriver = 0;
  /* Mister telefonen nettet, rettede spillet sig selv, når det kom
   * tilbage — men imens fik man intet at vide. Man trykkede, og der skete
   * ingenting. Her skelnes der mellem "serveren sagde nej" og "jeg kunne
   * slet ikke få fat i serveren". */
  let udenNet = false;
  const lyttere = new Set();
  const meld = () => lyttere.forEach((f) => f(game));

  // Hvad der kan være ændret siden sidst. Uden dette meldte hvert eneste
  // svar, også de mange hvor intet var sket — og så tegnede brættet sig
  // om hvert andet sekund, midt i det hele.
  const aftryk = () => [seq, side, navne && navne.A, navne && navne.B, fejl].join('|');

  function modtag(data) {
    if (!data) return;
    if (typeof data.seq === 'number' && data.seq < seq) return;   // et ældre svar
    const før = aftryk();
    if (typeof data.seq === 'number') seq = data.seq;
    if (data.side) side = data.side;
    if (data.navne) navne = data.navne;
    if (data.game) game = data.game;
    fejl = null;
    if (aftryk() !== før) meld();
  }

  async function hent() {
    if (skriver > 0) return;          // vores eget svar er på vej og er nyere
    const nr = skriveNr;
    try {
      const data = await API.hent(kode, plads);
      if (nr !== skriveNr || skriver > 0) return;   // vi har trukket imens
      if (udenNet) { udenNet = false; meld(); }     // forbindelsen er tilbage
      modtag(data);
    } catch (e) { noterFejl(e); }
  }

  // Omkring en skrivning er serveren den eneste, der ved besked. Alt, der
  // var undervejs imens, kasseres.
  function noterFejl(e) {
    udenNet = !e.fraServeren;
    fejl = e.message;
    meld();
  }

  /* Skrivninger sendes én ad gangen, i den rækkefølge de blev gjort. Flytter
   * man to brikker hurtigt efter hinanden, kender svaret på den første ikke
   * den anden — så kun svaret på den SIDSTE får lov at sætte stillingen. */
  let kø = Promise.resolve();
  function skriv(rute, krop) {
    skriveNr++;
    skriver++;
    clearTimeout(ur);
    const p = kø.then(() => API.kald(rute, krop)).then((data) => {
      if (udenNet) { udenNet = false; meld(); }
      if (skriver > 1) seq = data.seq;
      else modtag(data);
    }).finally(() => {
      skriver--;
      if (!skriver) planlæg();
    });
    kø = p.catch(() => {});
    return p;
  }

  // Spørg tit, mens man venter på den anden. Spørg sjældent, når man selv er i tur.
  function planlæg() {
    clearTimeout(ur);
    const skjult = typeof document !== 'undefined' && document.hidden;
    // Venter man på, at modstanderen melder sig, er det ikke ens tur i
    // nogen brugbar forstand — og dét svar er det eneste, der betyder
    // noget lige nu. Før blev det regnet som egen tur, så opretteren
    // kunne sidde seks sekunder på venteskærmen, efter den anden var kommet.
    const venterPåAnden = !navne || !navne.B;
    const minTur = !venterPåAnden && game && side && game.turn.player === side;
    // Mens man venter på den anden, er pausen det, spillet føles som. Den
    // var på 2,2 sekunder, og et træk kunne altså stå stille så længe,
    // før man så det. Nu hvor uændrede svar ikke tegner brættet om,
    // koster det ikke noget at spørge oftere.
    const pause = skjult ? 15000 : (minTur ? 6000 : 1000);
    ur = setTimeout(async () => { await hent(); planlæg(); }, pause);
  }

  return {
    slags: 'server',
    kode,
    get game() { return game; },
    get fejl() { return fejl; },
    udenNet() { return udenNet; },
    get navne() { return navne; },
    get venter() { return !navne || !navne.B; },   // modstanderen er ikke kommet endnu

    kanHandle(p) { return side !== null && p === side && !!navne && !!navne.B; },
    minSide() { return side; },

    async nytSpil() { return game; },   // online oprettes et nyt spil fra menuen

    async kast() {
      try { await skriv('kast', { kode, plads }); }
      catch (e) { noterFejl(e); }
      return game;
    },

    // Nyt spil i samme rum, med samme kode og pladser
    async igen() {
      await skriv('igen', { kode, plads });
      return game;
    },

    // Opgøret om, hvem der begynder: din ene terning, slået på serveren
    async åbning() {
      await skriv('aabning', { kode, plads });
      return game;
    },

    /* Trækket vises med det samme, uden at vente på serveren. Motoren er
     * den samme her og på serveren, så et lovligt træk giver samme
     * stilling begge steder. Svaret overskriver alligevel stillingen, når
     * det kommer, så er de to alligevel uenige, vinder serveren.
     * Terningerne gør IKKE det samme: de bliver ved med at komme fra
     * serveren, og det er hele grunden til, at den findes. */
    async træk(m) {
      const før = game ? JSON.parse(JSON.stringify(game)) : null;
      let vist = false;
      try {
        if (game) { Engine.applyMove(game, m); vist = true; meld(); }
      } catch (e) { /* kan ikke vises i forvejen — så venter vi på serveren */ }
      try { await skriv('traek', { kode, plads, move: m }); }
      catch (e) {
        if (vist) game = før;        // serveren sagde nej — tilbage til før
        noterFejl(e);
        if (!skriver) { seq = -1; hent(); }   // få serverens stilling igen
      }
      return game;
    },

    lyt(f) { lyttere.add(f); return () => lyttere.delete(f); },

    start() {
      planlæg();
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => { if (!document.hidden) hent(); });
      }
      return hent();
    },
    stop() { clearTimeout(ur); ur = null; },
  };
}

if (typeof module !== 'undefined') module.exports = { createLocalStore, createRemoteStore, API };
if (typeof window !== 'undefined') Object.assign(window, { createLocalStore, createRemoteStore, API });
