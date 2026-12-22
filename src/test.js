const E = require('./engine.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FEJL ' + name + (extra ? '  -> ' + extra : '')); }
}

// Hjælper: sæt brættet op direkte, uden at spille sig derhen.
function setup(spec = {}) {
  const g = E.createGame({ seed: 1 });
  for (let i = 0; i < 24; i++) { g.points[i] = { owner: null, count: 0 }; }
  g.waiting = { A: 0, B: 0 };
  g.bar = { A: 0, B: 0 };
  g.borne = { A: 0, B: 0 };
  for (const [player, fields] of Object.entries(spec.pieces || {})) {
    for (const [field, count] of Object.entries(fields)) {
      g.points[E.phys(player, +field)] = { owner: player, count };
    }
  }
  Object.assign(g.waiting, spec.waiting || {});
  Object.assign(g.bar, spec.bar || {});
  Object.assign(g.borne, spec.borne || {});
  g.current = spec.current || 'A';
  g.turn.player = g.current;
  g.turn.stage = 'moving';
  g.turn.pending = spec.pending || [];
  g.turn.followUp = spec.followUp || null;
  return g;
}

function moveSet(g) {
  return legal(g).map(m => `${m.type}:${m.from ?? '-'}>${m.to ?? 'ud'}(${m.die})`).sort();
}
const legal = E.legalMoves;

console.log('\nBrættets geometri');
check('A1 og B24 er samme felt', E.phys('A', 1) === E.phys('B', 24));
check('A24 og B1 er samme felt', E.phys('A', 24) === E.phys('B', 1));
check('A og B bevæger sig modsat', E.phys('A', 5) === 4 && E.phys('B', 5) === 19);
check('felt 24 slås ud med 1er', E.bearOffDie(24) === 1);
check('felt 19 slås ud med 6er', E.bearOffDie(19) === 6);

console.log('\nIndslag');
{
  const g = setup({ waiting: { A: 15 }, pending: [2, 5] });
  const m = moveSet(g);
  check('2 og 5 giver indslag på felt 2 og 5', m.join() === 'enter:->2(2),enter:->5(5)', m.join());
  E.applyMove(g, { type: 'enter', from: null, to: 2, die: 2 });
  check('brik landet på felt 2', g.points[E.phys('A', 2)].count === 1);
  check('14 brikker venter stadig', g.waiting.A === 14);
}
{
  const g = setup({ waiting: { A: 15 }, pieces: { B: { 23: 2 } }, pending: [2, 5] });
  // B's felt 23 = fysisk 1 = A's felt 2 -> spærret for A
  check('spærret felt kan ikke slås ind på',
    legal(g).every(m => m.to !== 2), JSON.stringify(moveSet(g)));
}
{
  const g = setup({ waiting: { A: 10 }, pieces: { A: { 3: 5 } }, pending: [3, 4] });
  check('maks 5 brikker pr. felt', legal(g).every(m => m.to !== 3), JSON.stringify(moveSet(g)));
}
{
  const g = setup({ waiting: { A: 1 }, pieces: { A: { 4: 3 } }, pending: [6, 2] });
  check('under indslag kan brikker ikke rejse videre',
    legal(g).every(m => m.type === 'enter'), JSON.stringify(moveSet(g)));
}

console.log('\nRejsen, spærring og hjemslåning');
{
  const g = setup({ pieces: { A: { 5: 1 }, B: { 20: 1 } }, pending: [4] });
  // B's felt 20 = fysisk 4 = A's felt 5? nej: phys(B,20)=4 -> A's felt 5. Brug felt 9 i stedet.
  const g2 = setup({ pieces: { A: { 5: 1 }, B: { 16: 1 } }, pending: [4] });
  // phys(B,16) = 8 = A's felt 9
  check('kan lande på enlig modstanderbrik',
    legal(g2).some(m => m.to === 9), JSON.stringify(moveSet(g2)));
  E.applyMove(g2, { type: 'move', from: 5, to: 9, die: 4 });
  check('modstanderbrik slået hjem', g2.bar.B === 1);
  check('feltet er nu A\'s', g2.points[E.phys('A', 9)].owner === 'A');
}
{
  const g = setup({ pieces: { A: { 5: 1 }, B: { 16: 2 } }, pending: [4] });
  check('to modstanderbrikker spærrer', legal(g).length === 0, JSON.stringify(moveSet(g)));
}
{
  const g = setup({ pieces: { A: { 5: 1 } }, pending: [4, 3] });
  // Samme brik med begge terninger skal gå i to trin
  E.applyMove(g, { type: 'move', from: 5, to: 9, die: 4 });
  check('andet trin tilbydes fra det nye felt',
    legal(g).some(m => m.from === 9 && m.to === 12), JSON.stringify(moveSet(g)));
}

console.log('\nSlå ind igen');
{
  const g = E.createGame({ seed: 7 });
  g.bar.A = 1; g.waiting.A = 14;
  g.turn.stage = 'await-roll';
  // Rul til vi rammer et kast
  const before = g.current;
  E.roll(g);
  check('tur med hjemslået brik bruger forsøg eller giver træk',
    g.turn.barAttempts > 0 || g.turn.pending.length > 0 || g.current !== before);
}
{
  const g = setup({ bar: { A: 2 }, waiting: { A: 5 }, pending: [3, 3, 3, 3] });
  check('kun genindslag er muligt, når en brik er slået hjem',
    legal(g).every(m => m.type === 'reenter'), JSON.stringify(moveSet(g)));
  E.applyMove(g, { type: 'reenter', from: null, to: 3, die: 3 });
  check('én brik ind igen', g.bar.A === 1);
  check('stadig kun genindslag', legal(g).every(m => m.type === 'reenter'));
  E.applyMove(g, { type: 'reenter', from: null, to: 3, die: 3 });
  check('begge brikker inde', g.bar.A === 0);
  check('nu er almindeligt indslag muligt',
    legal(g).some(m => m.type === 'enter'), JSON.stringify(moveSet(g)));
}

console.log('\nTre forsøg');
{
  // Konstrueret kast: ingen dobbelt, ingen Aisy Daisy -> tre forsøg og turen går videre
  const g = E.createGame();
  g.bar.A = 1; g.waiting.A = 14; g.current = 'A';
  g.turn = { player: 'A', stage: 'await-roll', pending: [], followUp: null,
             barAttempts: 0, enteredFromBar: false, rolls: [], moves: [] };
  let dice = [[3, 4], [5, 6], [2, 6]];
  let i = 0;
  g._rng = () => { const pair = dice[Math.floor(i / 2)]; const v = pair[i % 2]; i++; return v; };
  E.roll(g); check('forsøg 1 brugt', g.turn.barAttempts === 1);
  E.roll(g); check('forsøg 2 brugt', g.turn.barAttempts === 2);
  E.roll(g); check('efter tre forsøg går turen videre', g.current === 'B');
}
{
  // Dobbeltslag på spærret felt: kastet går tabt og tæller som et forsøg
  const g = E.createGame();
  g.bar.A = 1; g.waiting.A = 14;
  g.points[E.phys('B', 20)] = { owner: 'B', count: 3 }; // = A's felt 5
  g.turn = { player: 'A', stage: 'await-roll', pending: [], followUp: null,
             barAttempts: 0, enteredFromBar: false, rolls: [], moves: [] };
  g._rng = () => 5;
  E.roll(g);
  check('spærret dobbeltslag går tabt', g.turn.barAttempts === 1 && g.turn.pending.length === 0);
}

console.log('\nDobbeltslag');
{
  const g = E.createGame();
  g.waiting.A = 15; g.waiting.B = 15;
  g.turn.stage = 'await-roll';
  g._rng = () => 4;
  E.roll(g);
  check('dobbelt giver fire træk', g.turn.pending.length === 4);
  check('dobbelt fører til nyt kast bagefter', g.turn.followUp === 'roll2');
  for (let n = 0; n < 4; n++) {
    E.applyMove(g, { type: 'enter', from: null, to: 4, die: 4 });
  }
  check('fire brikker slået ind på felt 4', g.points[E.phys('A', 4)].count === 4);
  check('spilleren skal kaste igen', g.turn.stage === 'await-roll' && g.current === 'A');
}

console.log('\nAisy Daisy');
{
  const g = E.createGame();
  g.waiting.A = 15; g.waiting.B = 15;
  g.turn.stage = 'await-roll';
  const seq = [1, 2, 5];
  let i = 0;
  g._rng = () => seq[i++];
  E.roll(g);
  check('Aisy Daisy giver 1 og 2', g.turn.pending.join() === '1,2');
  E.applyMove(g, { type: 'enter', from: null, to: 1, die: 1 });
  E.applyMove(g, { type: 'enter', from: null, to: 2, die: 2 });
  check('derefter kastes én terning', g.turn.stage === 'await-roll-one');
  E.roll(g);
  check('den ene terning gælder som dobbelt', g.turn.pending.join() === '5,5,5,5');
  check('og turen fortsætter med to terninger bagefter', g.turn.followUp === 'roll2');
}
{
  // Eksemplet fra reglerne: tre brikker slået hjem, Aisy Daisy slår alle tre ind
  const g = E.createGame();
  g.bar.A = 3; g.waiting.A = 12;
  g.turn = { player: 'A', stage: 'await-roll', pending: [], followUp: null,
             barAttempts: 0, enteredFromBar: false, rolls: [], moves: [] };
  const seq = [1, 2, 6];
  let i = 0;
  g._rng = () => seq[i++];
  E.roll(g);
  E.applyMove(g, { type: 'reenter', from: null, to: 1, die: 1 });
  E.applyMove(g, { type: 'reenter', from: null, to: 2, die: 2 });
  check('to brikker ind på 1 og 2', g.bar.A === 1);
  E.roll(g); // den ene terning = dobbelt 6
  E.applyMove(g, { type: 'reenter', from: null, to: 6, die: 6 });
  check('tredje brik ind med dobbeltslaget', g.bar.A === 0);
  check('tre træk tilbage af dobbeltslaget', g.turn.pending.length === 3);
}

console.log('\nUdslag');
{
  const g = setup({ pieces: { A: { 20: 2, 22: 1 } }, borne: { A: 12 }, pending: [5, 3] });
  check('felt 20 slås ud med 5er', legal(g).some(m => m.type === 'bearoff' && m.from === 20 && m.die === 5),
    JSON.stringify(moveSet(g)));
  check('felt 22 slås ud med 3er', legal(g).some(m => m.type === 'bearoff' && m.from === 22 && m.die === 3));
  check('ingen flytning inde i sidste sektion', legal(g).every(m => m.type === 'bearoff'),
    JSON.stringify(moveSet(g)));
}
{
  const g = setup({ pieces: { A: { 20: 1 } }, borne: { A: 14 }, pending: [6] });
  check('højere værdi kan ikke bruges til udslag', legal(g).length === 0, JSON.stringify(moveSet(g)));
}
{
  const g = setup({ pieces: { A: { 12: 1, 20: 1 } }, borne: { A: 13 }, pending: [5] });
  check('ingen udslag før alle brikker er i sidste sektion',
    legal(g).every(m => m.type !== 'bearoff'), JSON.stringify(moveSet(g)));
}
{
  const g = setup({ pieces: { A: { 24: 1 } }, borne: { A: 14 }, pending: [1, 4] });
  E.applyMove(g, { type: 'bearoff', from: 24, to: null, die: 1 });
  check('sidste brik ude giver sejr', g.winner === 'A');
}

console.log('\nTabte træk');
{
  const g = setup({ pieces: { A: { 5: 1 }, B: { 16: 2, 15: 2 } }, pending: [4, 5] });
  // A's felt 9 og 10 er begge spærret
  check('ingen lovlige træk findes', legal(g).length === 0, JSON.stringify(moveSet(g)));
  E.settle(g);
  check('ingen lovlige træk -> turen går videre', g.current === 'B');
}
{
  // Aisy Daisy hvor både felt 1 og 2 er spærret: de to træk går tabt,
  // men trin 2 (den ene terning som dobbeltslag) gælder stadig.
  const g = E.createGame();
  g.bar.A = 1; g.waiting.A = 14;
  g.points[E.phys('B', 24)] = { owner: 'B', count: 2 }; // = A's felt 1
  g.points[E.phys('B', 23)] = { owner: 'B', count: 2 }; // = A's felt 2
  g.turn = { player: 'A', stage: 'await-roll', pending: [], followUp: null,
             barAttempts: 0, enteredFromBar: false, rolls: [], moves: [] };
  const seq = [1, 2];
  let i = 0;
  g._rng = () => seq[i++] ?? 4;
  E.roll(g);
  check('spærret Aisy Daisy går videre til den ene terning', g.turn.stage === 'await-roll-one',
    g.turn.stage);
}
console.log('\nHelt spil (to tilfældige spillere, 200 ture)');
{
  const g = E.createGame({ seed: 42 });
  let guard = 0;
  while (!g.winner && guard < 20000) {
    guard++;
    if (g.turn.stage === 'await-roll' || g.turn.stage === 'await-roll-one') {
      E.roll(g);
      continue;
    }
    const ms = E.legalMoves(g);
    if (ms.length === 0) break;
    E.applyMove(g, ms[Math.floor(Math.random() * ms.length)]);
  }
  check('spillet når frem til en vinder uden at gå i stå', !!g.winner,
    'stoppede efter ' + guard + ' skridt, A ude: ' + g.borne.A + ', B ude: ' + g.borne.B);
}

// ------------------------------------------------- genindslag med dobbelt
// Rapporteret fra et rigtigt parti: slået hjem, dobbelt 1, "og der var
// frit" — men brikken kom ikke ind. Felt 1 og felt 5 skal behandles ens,
// og fem egne brikker skal lukke feltet lige så godt som to af
// modstanderens.
{
  const opstil = (felt, ejer, antal) => {
    const g = E.createGame({ seed: 3 });
    g.bar.A = 1; g.waiting.A = 0;
    if (antal) { const q = g.points[E.phys('A', felt)]; q.owner = ejer; q.count = antal; }
    g.turn = { player: 'A', stage: 'moving', pending: Array(4).fill(felt), followUp: 'roll2',
               barAttempts: 0, enteredFromBar: false, rolls: [[felt, felt]], moves: [] };
    return g;
  };
  for (const felt of [1, 2, 3, 4, 5, 6]) {
    check('dobbelt ' + felt + ' slår ind på et frit felt',
      E.legalMoves(opstil(felt, null, 0)).length === 1);
    check('dobbelt ' + felt + ' slår ind, hvor der står fire egne',
      E.legalMoves(opstil(felt, 'A', 4)).length === 1);
    check('dobbelt ' + felt + ' er lukket ude af fem egne',
      E.legalMoves(opstil(felt, 'A', 5)).length === 0);
    check('dobbelt ' + felt + ' er lukket ude af to modstandere',
      E.legalMoves(opstil(felt, 'B', 2)).length === 0);
  }
  // og beskeden skal sige hvilken af de to grunde det er
  const sig = (ejer, antal) => {
    const g = E.createGame({ seed: 3 });
    g.bar.A = 1; g.waiting.A = 0;
    const q = g.points[E.phys('A', 1)]; q.owner = ejer; q.count = antal;
    g.turn = { player: 'A', stage: 'await-roll', pending: [], followUp: null,
               barAttempts: 0, enteredFromBar: false, rolls: [], moves: [] };
    g._rng = () => 1;
    E.roll(g);
    return g.log[g.log.length - 1];
  };
  check('fem egne brikker kaldes fulde, ikke spærrede',
    /fuldt med fem egne brikker/.test(sig('A', 5)), sig('A', 5));
  check('modstanderens brikker kaldes spærrede',
    /spærret af modstanderen/.test(sig('B', 2)), sig('B', 2));
}

// Et slag, der ikke kan bruges, skal stadig kunne vises
{
  const g = E.createGame({ seed: 3 });
  g.bar.A = 1; g.turn.barAttempts = 2;
  const kast = [3, 5]; g._rng = () => kast.shift();
  E.roll(g);
  check('turen er gået videre efter tredje forsøg', g.turn.player === 'B' && !g.turn.rolls.length);
  check('men slaget huskes', g.sidsteKast.nr === 1 && g.sidsteKast.player === 'A' && g.sidsteKast.dice.join() === '3,5');
}

// ---------------------------------------------------------------- online
// Over netværket vises et træk med det samme og rettes ind, når serveren
// svarer. Terningerne gør IKKE det samme.
async function onlinePrøver() {
  console.log('\nOnline: trækket vises uden at vente på serveren');
  global.Engine = E;
  const { createRemoteStore } = require('./store.js');

  // Motoren vil have et rigtigt kast bag sig, ellers er der ingen træk
  const spil = () => { const g = E.createGame({ seed: 7 }); E.roll(g); return g; };

  let svarer, kaldt = [];
  global.fetch = async (url, o) => {
    kaldt.push(url);
    const ud = await svarer(url, o);
    if (ud.fejl) return { ok: false, json: async () => ud };
    return { ok: true, json: async () => ud };
  };

  // 1) serveren svarer langsomt — brættet må ikke stå stille imens
  let slip;
  svarer = () => new Promise((r) => { slip = r; });
  const s1 = createRemoteStore({ kode: 'ABCD', plads: 'x',
    start: { game: spil(), side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, seq: 1 } });
  s1.stop();
  const træk = E.legalMoves(s1.game)[0];
  const terningerFørTræk = JSON.stringify(s1.game.turn.pending);
  const førAntal = s1.game.points.reduce((n, p) => n + p.count, 0);
  const løfte = s1.træk(træk);
  check('trækket er vist, før serveren har svaret',
    JSON.stringify(s1.game.turn.pending) !== terningerFørTræk,
    terningerFørTræk + ' -> ' + JSON.stringify(s1.game.turn.pending));
  check('og brikken er landet på brættet',
    s1.game.points.reduce((n, p) => n + p.count, 0) === førAntal + 1,
    førAntal + ' -> ' + s1.game.points.reduce((n, p) => n + p.count, 0));
  await null;                       // skrivninger sendes gennem en kø
  slip({ seq: 2, game: spil() });
  await løfte;
  check('serverens svar overtager, når det kommer',
    JSON.stringify(s1.game.turn.pending) === terningerFørTræk,
    JSON.stringify(s1.game.turn.pending));

  // 1b) to hurtige træk: svaret på det første må ikke slette det andet
  {
    const server = spil();
    const g = JSON.parse(JSON.stringify(server));
    let nr = 1, iGang = 0, samtidig = 0;
    svarer = async (url, o) => {
      samtidig = Math.max(samtidig, ++iGang);
      await new Promise((r) => setTimeout(r, 10));
      E.applyMove(server, JSON.parse(o.body).move);
      iGang--;
      return { seq: ++nr, game: JSON.parse(JSON.stringify(server)) };
    };
    const s = createRemoteStore({ kode: 'ABCD', plads: 'x',
      start: { game: g, side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, seq: 1 } });
    const antal = [];
    const tæl = (q) => q.points.reduce((n, f) => n + f.count, 0);
    s.lyt((q) => antal.push(tæl(q)));
    const a1 = s.træk(E.legalMoves(s.game)[0]);
    const a2 = s.træk(E.legalMoves(s.game)[0]);
    await Promise.all([a1, a2]); s.stop();
    check('to hurtige træk sendes ét ad gangen', samtidig === 1, String(samtidig));
    check('og ingen af brikkerne flyver tilbage', antal.every((n, i) => !i || n >= antal[i - 1]) && tæl(s.game) === 2, antal.join());
  }

  // 2) serveren siger nej — stillingen skal tilbage
  svarer = async () => ({ fejl: 'Ikke din tur.' });
  const s2 = createRemoteStore({ kode: 'ABCD', plads: 'x',
    start: { game: spil(), side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, seq: 1 } });
  s2.stop();
  const før2 = JSON.stringify(s2.game);
  await s2.træk(E.legalMoves(s2.game)[0]);
  check('et afvist træk ruller tilbage', JSON.stringify(s2.game) === før2);
  check('og fejlen kommer frem', !!s2.fejl, String(s2.fejl));

  // 3) terningerne må aldrig vises i forvejen
  kaldt = [];
  let kastetLokalt = false;
  svarer = async () => { kastetLokalt = false; return { seq: 3, game: spil() }; };
  const s3 = createRemoteStore({ kode: 'ABCD', plads: 'x',
    start: { game: spil(), side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, seq: 1 } });
  s3.stop();
  const terningerFør = JSON.stringify(s3.game.turn.dice);
  const kastLøfte = s3.kast();
  check('terningerne er uændrede, indtil serveren har slået',
    JSON.stringify(s3.game.turn.dice) === terningerFør && !kastetLokalt);
  await kastLøfte;

  // 4) uændrede svar må ikke melde — ellers tegnes brættet om hele tiden
  const s4 = createRemoteStore({ kode: 'ABCD', plads: 'x',
    start: { game: spil(), side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, seq: 5 } });
  s4.stop();
  let meldinger = 0;
  s4.lyt(() => { meldinger++; });
  svarer = async () => ({ seq: 5, side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, game: spil() });
  await s4.kast();
  check('et svar uden nyt melder ikke', meldinger === 0, String(meldinger));
  svarer = async () => ({ seq: 6, side: 'A', navne: { A: 'Tobias', B: 'Sofie' }, game: spil() });
  await s4.kast();
  check('et svar med nyt melder', meldinger === 1, String(meldinger));

  delete global.fetch;
}

// ---------------------------------------------------------------- serveren
// Spillets tilstand må aldrig komme fra en gemt kopi: et GET uden
// cache-styring kan browseren, Vercels kant eller et mobilselskabs proxy
// gemme, og så ser man ikke modstanderens træk.
{
  const fs = require('fs'), sti = __dirname + '/aisy-daisy/api';
  const ruter = fs.existsSync(sti) ? fs.readdirSync(sti).filter((f) => f.endsWith('.js')) : [];
  check('der findes api-ruter at tjekke', ruter.length >= 5, String(ruter.length));
  for (const r of ruter) {
    const kode = fs.readFileSync(sti + '/' + r, 'utf8');
    check(r + ' svarer gennem svar(), så no-store altid kommer med',
      !/res\.status\(/.test(kode), r);
  }
  const lib = fs.readFileSync(__dirname + '/aisy-daisy/lib/spil.js', 'utf8');
  check('funktionerne kører ved siden af databasen (Irland)',
    JSON.parse(fs.readFileSync(__dirname + '/aisy-daisy/vercel.json', 'utf8')).regions.join() === 'dub1');
  check('svar() sætter no-store', /Cache-Control[^\n]*no-store/.test(lib));
  const store = fs.readFileSync(__dirname + '/store.js', 'utf8');
  check('browseren beder heller ikke om en gemt kopi', /cache: 'no-store'/.test(store));
}

onlinePrøver().then(() => {
  console.log(`\n${pass} bestået, ${fail} fejlet\n`);
  process.exit(fail ? 1 : 0);
});
