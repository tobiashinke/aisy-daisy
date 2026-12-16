/* Aisy Daisy — laget mellem brættet og spiltilstanden.
 *
 * Brættet må ikke vide, om tilstanden ligger i hukommelsen eller på en server.
 * Derfor går alt, der ændrer et spil, gennem et store med den samme flade.
 * Der er ingen fortryd: et træk står fast, præcis som ved bordet når brikken
 * er sluppet.
 *
 *   store.game          den aktuelle spiltilstand (læs kun)
 *   store.kast()        slå terningerne
 *   store.træk(m)       udfør et træk
 *   store.nytSpil(o)
 *   store.kanHandle(p)  må denne skærm flytte for spiller p?
 *   store.lyt(f)        kaldes hver gang tilstanden ændrer sig
 *
 * Alle handlinger er async. Lokalt svarer de med det samme; over netværket
 * svarer de, når serveren har godkendt. Brættet mærker ikke forskellen.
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

    // På én skærm spiller man begge sider.
    kanHandle() { return true; },
    minSide() { return game.turn.player; },

    async nytSpil(o = {}) { game = Engine.createGame(o); meld(); return game; },
    async kast() { Engine.roll(game); meld(); return game; },
    async træk(m) { Engine.applyMove(game, m); meld(); return game; },
    lyt(f) { lyttere.add(f); return () => lyttere.delete(f); },
  };
}

// ------------------------------------------------------------------ server
/* Serveren er eneste skribent. Skærmen beder om et kast eller et træk og får
 * den nye tilstand tilbage — den regner den aldrig selv ud. Derfor kan en
 * genindlæsning midt i et kast ikke give et nyt slag.
 *
 * `plads` er koden fra linket. Den afgør, hvilken side man sidder på.
 * `abonner` er valgfri: en funktion, der kalder tilbage, når rækken ændrer
 * sig (Supabase realtime), så modstanderens træk kommer af sig selv.
 */

function createRemoteStore({ kode, plads, basis = '', abonner = null }) {
  let game = null;
  let side = null;      // 'A' | 'B' — hvilken side denne skærm sidder på
  let fejl = null;
  let sidsteSeq = -1;
  const lyttere = new Set();
  const meld = () => lyttere.forEach((f) => f(game));

  async function kald(rute, krop) {
    const adresse = krop
      ? `${basis}/api/${rute}`
      : `${basis}/api/${rute}?kode=${encodeURIComponent(kode)}&plads=${encodeURIComponent(plads)}`;
    const svar = await fetch(adresse, {
      method: krop ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json' },
      body: krop ? JSON.stringify({ kode, plads, ...krop }) : undefined,
    });
    const data = await svar.json().catch(() => ({}));
    if (!svar.ok) {
      fejl = data.fejl || 'Serveren svarede ikke som forventet.';
      meld();
      throw new Error(fejl);
    }
    fejl = null;
    if (typeof data.seq === 'number') {
      // Et ældre svar må ikke overskrive en nyere tilstand.
      if (data.seq < sidsteSeq) return game;
      sidsteSeq = data.seq;
    }
    side = data.side ?? side;
    game = data.game;
    meld();
    return game;
  }

  return {
    slags: 'server',
    get game() { return game; },
    get fejl() { return fejl; },

    // Man må kun flytte for sin egen side, og kun når det er ens tur.
    kanHandle(p) { return side !== null && p === side; },
    minSide() { return side; },

    async hent() { return kald('spil', null); },
    async nytSpil() { return kald('nyt', {}); },
    async kast() { return kald('kast', {}); },
    async træk(m) { return kald('traek', { move: m }); },

    lyt(f) {
      lyttere.add(f);
      return () => lyttere.delete(f);
    },

    start() {
      if (abonner) {
        abonner((række) => {
          if (!række || typeof række.seq !== 'number') return;
          if (række.seq <= sidsteSeq) return;
          sidsteSeq = række.seq;
          game = række.game;
          meld();
        });
      }
      return this.hent();
    },
  };
}

if (typeof module !== 'undefined') module.exports = { createLocalStore, createRemoteStore };
if (typeof window !== 'undefined') Object.assign(window, { createLocalStore, createRemoteStore });
