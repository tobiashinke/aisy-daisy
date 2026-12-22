/* Aisy Daisy — regelmotor
 *
 * Ren logik. Ingen DOM, ingen grafik, ingen netværk.
 * Alt der kan afgøres af reglerne, afgøres her.
 *
 * Brættet
 * -------
 * 24 fysiske felter (0-23). Hver spiller har sin egen nummerering 1-24,
 * og de to nummereringer løber modsat:
 *   A: felt n  ->  fysisk n-1       (A1 = 0,  A24 = 23)
 *   B: felt n  ->  fysisk 24-n      (B1 = 23, B24 = 0)
 * Derfor er A's indslagssektion identisk med B's udslagssektion.
 *
 * Sektioner (i egen nummerering): 1-6, 7-12, 13-18, 19-24.
 * Sektion 1 = indslag. Sektion 4 = udslag.
 */

const START_PIECES = 15;
const MAX_PER_FIELD = 5;

// ---------------------------------------------------------------- hjælpere

function other(player) {
  return player === 'A' ? 'B' : 'A';
}

function phys(player, field) {
  return player === 'A' ? field - 1 : 24 - field;
}

function fieldOf(player, physical) {
  return player === 'A' ? physical + 1 : 24 - physical;
}

function inLastSection(field) {
  return field >= 19 && field <= 24;
}

// Terningværdi der kræves for at slå en brik ud fra et felt.
// Felt 24 ligger nærmest udgangen og slås ud med 1'er; felt 19 med 6'er.
function bearOffDie(field) {
  return 25 - field;
}

// ---------------------------------------------------------------- terninger

function makeRng(seed) {
  // En færdig terningefunktion kan gives udefra. Det er sådan serveren slår
  // terningerne: browseren får aldrig lov at bestemme et slag.
  if (typeof seed === 'function') return seed;
  if (seed === undefined) {
    return () => 1 + Math.floor(Math.random() * 6);
  }
  // Deterministisk til tests
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return 1 + (s >>> 16) % 6;
  };
}

// ---------------------------------------------------------------- tilstand

function createGame(options = {}) {
  const rng = makeRng(options.seed);
  const points = [];
  for (let i = 0; i < 24; i++) points.push({ owner: null, count: 0 });

  const state = {
    points,
    waiting: { A: START_PIECES, B: START_PIECES }, // endnu ikke slået ind
    bar: { A: 0, B: 0 },                            // slået hjem
    borne: { A: 0, B: 0 },                          // slået ud
    current: options.starts || 'A',
    winner: null,
    turn: null,
    log: [],
    spor: [],                                       // de seneste kast og træk
    sporNr: 0,
    _rng: rng,
  };

  startTurn(state, state.current);
  return state;
}

function startTurn(state, player) {
  state.current = player;
  state.turn = {
    player,
    stage: 'await-roll',   // await-roll | await-roll-one | moving | over
    pending: [],           // terningværdier der mangler at blive brugt
    followUp: null,        // null | 'roll2' | 'roll1AsDouble'
    barAttempts: 0,        // forsøg på at slå ind igen (max 3)
    enteredFromBar: false, // er mindst én brik slået ind i denne tur
    rolls: [],             // til turloggen
    moves: [],             // træk udført i denne tur (til animation)
  };
}

// ---------------------------------------------------------------- feltregler

/* Hvorfor kan man ikke slå ind? Fem egne brikker lukker feltet lige så
 * effektivt som to af modstanderens, men det ser ikke sådan ud fra
 * bordet. Beskeden skal sige hvilken af delene det er. */
function hvorfor(state, player, field) {
  const f = fieldState(state, player, field);
  if (f.kind === 'egen') return `felt ${field} er fuldt med fem egne brikker`;
  if (f.kind === 'spærret') return `felt ${field} er spærret af modstanderen`;
  return `felt ${field} er optaget`;
}

function fieldState(state, player, field) {
  const p = state.points[phys(player, field)];
  if (p.count === 0) return { kind: 'tom', count: 0 };
  if (p.owner === player) return { kind: 'egen', count: p.count };
  if (p.count === 1) return { kind: 'enlig-modstander', count: 1 };
  return { kind: 'spærret', count: p.count };
}

function canLandOn(state, player, field) {
  if (field < 1 || field > 24) return false;
  const f = fieldState(state, player, field);
  if (f.kind === 'tom') return true;
  if (f.kind === 'egen') return f.count < MAX_PER_FIELD;
  if (f.kind === 'enlig-modstander') return true; // slås hjem
  return false; // spærret
}

function allHome(state, player) {
  if (state.waiting[player] > 0 || state.bar[player] > 0) return false;
  let inLast = 0;
  for (let field = 19; field <= 24; field++) {
    const p = state.points[phys(player, field)];
    if (p.owner === player) inLast += p.count;
  }
  return inLast + state.borne[player] === START_PIECES;
}

// ---------------------------------------------------------------- lovlige træk

function legalMoves(state) {
  const t = state.turn;
  if (!t || t.stage !== 'moving' || state.winner) return [];
  const player = t.player;
  const dice = [...new Set(t.pending)];
  const moves = [];

  for (const die of dice) {
    // 1. Brikker slået hjem skal ind først.
    if (state.bar[player] > 0) {
      if (canLandOn(state, player, die)) {
        moves.push({ type: 'reenter', from: null, to: die, die });
      }
      continue; // intet andet er muligt, så længe en brik er slået hjem
    }

    // 2. Indslagsfasen: alle 15 skal ind, før nogen rejser videre.
    if (state.waiting[player] > 0) {
      if (canLandOn(state, player, die)) {
        moves.push({ type: 'enter', from: null, to: die, die });
      }
      continue;
    }

    // 3. Rejsen og udslaget.
    for (let field = 1; field <= 24; field++) {
      const p = state.points[phys(player, field)];
      if (p.owner !== player || p.count === 0) continue;

      if (inLastSection(field)) {
        // Brikker i sidste sektion kan kun slås ud, ikke flyttes.
        if (allHome(state, player) && bearOffDie(field) === die) {
          moves.push({ type: 'bearoff', from: field, to: null, die });
        }
        continue;
      }

      const target = field + die;
      if (target <= 24 && canLandOn(state, player, target)) {
        moves.push({ type: 'move', from: field, to: target, die });
      }
    }
  }
  return moves;
}

// ---------------------------------------------------------------- kast

function roll(state) {
  const t = state.turn;
  if (state.winner) throw new Error('Spillet er slut');
  if (t.stage === 'await-roll-one') return rollOne(state);
  if (t.stage !== 'await-roll') throw new Error('Der er træk tilbage at bruge');

  const player = t.player;
  const d1 = state._rng();
  const d2 = state._rng();
  const isDouble = d1 === d2;
  const isAisy = (d1 === 1 && d2 === 2) || (d1 === 2 && d2 === 1);
  t.rolls.push({ dice: [d1, d2], isDouble, isAisy });
  huskKast(state, player, [d1, d2]);

  // Brik slået hjem: kun dobbeltslag eller Aisy Daisy hjælper. Tre forsøg.
  if (state.bar[player] > 0 && !t.enteredFromBar) {
    if (isAisy) {
      t.pending = [1, 2];
      t.followUp = 'roll1AsDouble';
      t.stage = 'moving';
      log(state, `${player} slog Aisy Daisy og kan slå ind`);
      // Er både felt 1 og 2 spærret, går de to træk tabt — men trin 2 gælder stadig.
      return settleIfStuck(state);
    }
    if (isDouble) {
      if (canLandOn(state, player, d1)) {
        t.pending = [d1, d1, d1, d1];
        t.followUp = 'roll2';
        t.stage = 'moving';
        log(state, `${player} slog dobbelt ${d1} og kan slå ind`);
        return state;
      }
      // Dobbeltslaget kan ikke bruges, fordi feltet er spærret: kastet går tabt.
      t.barAttempts++;
      log(state, `${player} slog dobbelt ${d1}, men ${hvorfor(state, player, d1)} — kastet går tabt`);
      return afterFailedBarRoll(state);
    }
    t.barAttempts++;
    log(state, `${player} slog ${d1} og ${d2} — ingen indslag`);
    return afterFailedBarRoll(state);
  }

  if (isAisy) {
    t.pending = [1, 2];
    t.followUp = 'roll1AsDouble';
    t.stage = 'moving';
    log(state, `${player} slog Aisy Daisy!`);
  } else if (isDouble) {
    t.pending = [d1, d1, d1, d1];
    t.followUp = 'roll2';
    t.stage = 'moving';
    log(state, `${player} slog dobbelt ${d1} — fire træk`);
  } else {
    t.pending = [d1, d2];
    t.followUp = null;
    t.stage = 'moving';
    log(state, `${player} slog ${d1} og ${d2}`);
  }
  settleIfStuck(state);
  return state;
}

function afterFailedBarRoll(state) {
  const t = state.turn;
  if (t.barAttempts >= 3) {
    log(state, `${t.player} brugte alle tre forsøg — turen går videre`);
    return endTurn(state);
  }
  t.stage = 'await-roll';
  return state;
}

// Aisy Daisy trin 2: én terning, der gælder som et dobbeltslag.
/* Kan slaget ikke bruges, er turen gået videre, før nogen har set det — og
 * turens egne slag er væk. Nummeret gør, at en skærm kan se, om det er et
 * slag, den allerede har vist. */
function huskKast(state, player, dice) {
  const nr = ((state.sidsteKast && state.sidsteKast.nr) || 0) + 1;
  state.sidsteKast = { nr, player, dice };
  spor(state, { p: player, k: dice });
}

/* De seneste kast og træk i den rækkefølge, de skete. Når to ting frem til
 * modstanderens skærm på samme tid, kan stillingen alene ikke sige, hvad
 * der kom først. */
const SPORLÆNGDE = 24;

function spor(state, h) {
  state.sporNr = (state.sporNr || 0) + 1;
  state.spor = (state.spor || []).slice(1 - SPORLÆNGDE);
  state.spor.push({ nr: state.sporNr, ...h });
}

function rollOne(state) {
  const t = state.turn;
  const v = state._rng();
  t.rolls.push({ dice: [v], isDouble: true, isAisy: false, single: true });
  huskKast(state, t.player, [v]);
  t.pending = [v, v, v, v];
  t.followUp = 'roll2';
  t.stage = 'moving';
  log(state, `${t.player} kastede én terning: ${v} — gælder som dobbelt`);
  settleIfStuck(state);
  return state;
}

// ---------------------------------------------------------------- træk

function applyMove(state, move) {
  const t = state.turn;
  if (t.stage !== 'moving') throw new Error('Der skal kastes først');

  const legal = legalMoves(state);
  const match = legal.find(
    (m) => m.type === move.type && m.from === move.from && m.to === move.to && m.die === move.die
  );
  if (!match) throw new Error('Ulovligt træk');

  const player = t.player;
  let hit = false;

  if (match.type === 'reenter' || match.type === 'enter') {
    if (match.type === 'reenter') state.bar[player]--;
    else state.waiting[player]--;
    hit = placeOn(state, player, match.to);
    if (match.type === 'reenter') t.enteredFromBar = true;
  } else if (match.type === 'move') {
    removeFrom(state, player, match.from);
    hit = placeOn(state, player, match.to);
  } else if (match.type === 'bearoff') {
    removeFrom(state, player, match.from);
    state.borne[player]++;
  }

  t.pending.splice(t.pending.indexOf(match.die), 1);
  t.moves.push({ ...match, hit });
  spor(state, { p: player, m: { type: match.type, from: match.from, to: match.to, die: match.die } });

  if (state.borne[player] === START_PIECES) {
    state.winner = player;
    t.stage = 'over';
    log(state, `${player} har slået alle brikker ud og vinder!`);
    return state;
  }

  if (t.pending.length === 0) return resolveFollowUp(state);
  settleIfStuck(state);
  return state;
}

function placeOn(state, player, field) {
  const p = state.points[phys(player, field)];
  if (p.owner && p.owner !== player) {
    // Præcis én modstanderbrik: den slås hjem.
    state.bar[p.owner] += p.count;
    p.count = 0;
    p.owner = null;
    p.owner = player;
    p.count = 1;
    return true;
  }
  p.owner = player;
  p.count++;
  return false;
}

function removeFrom(state, player, field) {
  const p = state.points[phys(player, field)];
  p.count--;
  if (p.count === 0) p.owner = null;
}

// Hvis ingen af de resterende terninger kan bruges, går de tabt.
function settleIfStuck(state) {
  const t = state.turn;
  if (t.stage !== 'moving') return state;
  if (legalMoves(state).length > 0) return state;
  if (t.pending.length > 0) {
    log(state, `${t.player} kan ikke bruge resten af slaget — trækkene går tabt`);
    t.pending = [];
  }
  return resolveFollowUp(state);
}

function resolveFollowUp(state) {
  const t = state.turn;
  if (t.followUp === 'roll1AsDouble') {
    t.followUp = 'roll2';
    t.stage = 'await-roll-one';
    return state;
  }
  if (t.followUp === 'roll2') {
    t.followUp = null;
    t.stage = 'await-roll';
    return state;
  }
  return endTurn(state);
}

function endTurn(state) {
  state.turn.stage = 'over';
  startTurn(state, other(state.current));
  return state;
}

function log(state, text) {
  state.log.push(text);
  return state;
}

// ---------------------------------------------------------------- eksport

// Spiltilstanden gemmes som JSON. Terningefunktionen kan ikke gemmes med,
// så den sættes på igen, når tilstanden hentes op fra databasen.
function hydrate(obj, rng) {
  const state = typeof obj === 'string' ? JSON.parse(obj) : obj;
  state._rng = makeRng(rng);
  return state;
}

function dehydrate(state) {
  const { _rng, ...rest } = state;
  return JSON.parse(JSON.stringify(rest));
}

const Engine = {
  createGame, roll, applyMove, legalMoves, settle: settleIfStuck,
  hydrate, dehydrate,
  fieldState, allHome, phys, fieldOf, bearOffDie, inLastSection, other,
  START_PIECES, MAX_PER_FIELD,
};

if (typeof module !== 'undefined') module.exports = Engine;
if (typeof window !== 'undefined') window.Engine = Engine;
