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
  async kald(rute, krop, signal) {
    const svar = await fetch('/api/' + rute, {
      method: krop ? 'POST' : 'GET',
      // Spillets tilstand må aldrig komme fra en gemt kopi. Serveren siger
      // det samme, men et GET uden dette kan nå at blive gemt undervejs.
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: krop ? JSON.stringify(krop) : undefined,
      signal,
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

  // Vågn op, om lidt skal du bruges. Går det galt, gør det ingenting
  varm(rute) { API.kald(rute).catch(() => {}); },

  opret(navn) { return API.kald('nyt', { navn }); },
  deltag(kode, navn) { return API.kald('deltag', { kode, navn }); },
  hent(kode, plads, ekstra = '', signal) {
    return API.kald('spil?kode=' + encodeURIComponent(kode) + '&plads=' + encodeURIComponent(plads || '') + ekstra, undefined, signal);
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

  /* En reaktion fra modstanderen vises én gang, og kun hvis den er frisk —
   * tager man telefonen op efter ti minutter, er det for sent at grine.
   * Sandt, hvis reaktionen er det eneste nye. */
  const reaktionsLyttere = new Set();
  let setReaktion = null;
  const uden = (g) => JSON.stringify({ ...g, reaktion: undefined });

  function nyReaktion(g) {
    const r = (g.reaktion && g.reaktion[side === 'A' ? 'B' : 'A']) || {};
    const nr = r.nr || 0, før = setReaktion;
    setReaktion = nr;
    if (før !== null && nr && nr !== før && Math.abs(Date.now() - nr) < 30000) {
      reaktionsLyttere.forEach((f) => f(r.e));
    }
    return !!game && JSON.stringify(g.reaktion) !== JSON.stringify(game.reaktion) && uden(g) === uden(game);
  }

  function modtag(data) {
    if (!data) return;
    if (typeof data.seq === 'number' && data.seq < seq) return;   // et ældre svar
    if (data.side) side = data.side;
    if (data.game && nyReaktion(data.game)) {
      // Kun en reaktion: brættet er det samme og skal ikke røres
      seq = data.seq;
      game.reaktion = data.game.reaktion;
      fejl = null;
      return;
    }
    const før = aftryk();
    if (typeof data.seq === 'number') seq = data.seq;
    if (data.side) side = data.side;
    if (data.navne) navne = data.navne;
    if (data.game) game = data.game;
    fejl = null;
    if (aftryk() !== før) meld();
  }

  /* Mens man venter på den anden, holder serveren på spørgsmålet, til der
   * er sket noget. Der er altid højst ét spørgsmål i luften: gør man selv
   * noget, eller lægges telefonen væk, trækkes det tilbage. */
  let spørger = null;
  let runde = 0;
  let stoppet = false;

  function afbryd() {
    runde++;
    clearTimeout(ur);
    if (spørger) { const s = spørger; spørger = null; s.abort(); }
  }

  // Sandt, hvis serveren selv holdt på svaret
  async function hent(længe = false) {
    if (skriver > 0 || stoppet) return false;     // vores eget svar er på vej og er nyere
    const nr = skriveNr;
    const s = typeof AbortController === 'undefined' ? null : new AbortController();
    // Skifter telefonen net, kan et spørgsmål hænge i luften for evigt
    const nød = s && setTimeout(() => s.abort(), 12000);
    spørger = s;
    const ekstra = længe && seq >= 0 ? '&efter=' + seq + (navne && navne.B ? '' : '&venter=1') : '';
    const start = Date.now();
    try {
      const data = await API.hent(kode, plads, ekstra, s ? s.signal : undefined);
      if (nr !== skriveNr || skriver > 0 || stoppet) return false;   // vi har trukket imens
      if (udenNet) { udenNet = false; meld(); }     // forbindelsen er tilbage
      const nyt = data && data.seq !== seq;
      modtag(data);
      return !!ekstra && (nyt || Date.now() - start > 1000);
    } catch (e) {
      if (spørger === s && !stoppet) noterFejl(e);  // ellers trak vi det selv tilbage
      return false;
    } finally {
      clearTimeout(nød);
      if (spørger === s) spørger = null;
    }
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
    afbryd();
    const p = kø.then(() => API.kald(rute, krop)).then((data) => {
      if (udenNet) { udenNet = false; meld(); }
      if (skriver > 1) seq = data.seq;
      else modtag(data);
    }).finally(() => {
      skriver--;
      if (!skriver) planlæg(0);
    });
    kø = p.catch(() => {});
    return p;
  }

  // Også på ens egen tur: modstanderen kan sende en reaktion eller lukke spillet
  function planlæg(pause) {
    clearTimeout(ur);
    if (stoppet) return;
    const min = ++runde;
    const skjult = typeof document !== 'undefined' && document.hidden;
    const længe = !skjult;
    ur = setTimeout(async () => {
      const holdt = await hent(længe);
      if (min === runde) planlæg(holdt ? 50 : undefined);
    }, pause !== undefined && længe ? pause : (skjult ? 15000 : (længe ? 1000 : 6000)));
  }

  function skiftSynlig() {
    if (stoppet) return;
    afbryd();
    if (!document.hidden) hent();
    planlæg();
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

    /* Luk spillet for begge. Man er allerede på vej væk, så svaret ventes
     * der ikke på — uden net er det lukket her, og det må række. */
    luk() {
      kø.then(() => API.kald('luk', { kode, plads })).catch(() => {});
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
    lytReaktion(f) { reaktionsLyttere.add(f); },

    // Uden om køen: et grin må aldrig sinke et kast
    reager(e) { API.kald('reaktion', { kode, plads, e }).catch(() => {}); },

    start() {
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', skiftSynlig);
      return hent().then(() => planlæg(0));
    },
    stop() {
      stoppet = true;
      afbryd();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', skiftSynlig);
    },
  };
}

if (typeof module !== 'undefined') module.exports = { createLocalStore, createRemoteStore, API };
if (typeof window !== 'undefined') Object.assign(window, { createLocalStore, createRemoteStore, API });
