/* Alle tekster i spillet, samlet ét sted.
 *
 * Hver linje: nøgle, hvor teksten står, og den oprindelige tekst. Det i
 * krøllede parenteser sættes ind af spillet. Egne rettelser ligger i
 * databasen og hentes, når siden åbnes; findes der ingen, bruges disse.
 * Reglerne står i page.html, og byg.js læser dem derfra. */
const TEKSTGRUPPER = [
  ['Menuen', [
    ['menu.under', 'Under navnet', 'Et familiespil for to'],
    ['menu.online', 'Online, overskrift', 'Online med venner'],
    ['menu.online.under', 'Online, forklaring', 'Spil med hinanden, hvor I end er'],
    ['menu.online.nede', 'Online, når serveren ikke svarer', 'Kan ikke nå serveren lige nu'],
    ['menu.skift', 'På skift, overskrift', 'På skift'],
    ['menu.skift.under', 'På skift, forklaring', 'I deler én telefon og skiftes'],
    ['menu.vs', 'Én spiller, overskrift', 'Én spiller'],
    ['menu.vs.under', 'Én spiller, forklaring', 'Spil mod computeren'],
    ['menu.app', 'Knappen nederst', 'Gem som app'],
    ['menu.fortsaet', 'Gul boks, spillet er i gang', 'Fortsæt {spil}'],
    ['menu.tilbage', 'Gul boks, spillet er ikke begyndt', 'Tilbage til {spil}'],
    ['menu.spil.online', 'Gul boks, {spil} når det er online', 'onlinespillet mod {navn}'],
    ['menu.spil.skift', 'Gul boks, {spil} når det er på skift', 'spillet på skift'],
    ['menu.spil.vs', 'Gul boks, {spil} når det er mod computeren', 'spillet mod computeren'],
    ['menu.tilbage.under', 'Gul boks, spillet er ikke begyndt, forklaring', 'I har ikke slået om, hvem der begynder'],
    ['menu.kode', 'Gul boks, mens man venter på modstanderen', 'Vis koden igen'],
    ['menu.kode.under', 'Gul boks, mens man venter, forklaring', 'Venter på din modstander'],
  ]],
  ['Luk et spil', [
    ['luk.titel', 'Spørgsmålet', 'Luk spillet?'],
    ['luk.tekst', 'På skift og mod computeren', 'Det kan ikke åbnes igen.'],
    ['luk.tekst.online', 'Online', 'Det bliver også lukket for {navn} og kan ikke åbnes igen.'],
    ['luk.tekst.venter', 'Online, før modstanderen er kommet', 'Koden holder op med at virke.'],
    ['luk.ja', 'Knappen, der lukker', 'Luk spillet'],
    ['luk.nej', 'Knappen, der fortryder', 'Behold spillet'],
  ]],
  ['Når spillet er slut', [
    ['vinder.titel', 'Overskrift', '{navn} vandt spillet'],
    ['vinder.tekst', 'Under overskriften', 'Stort tillykke!'],
    ['vinder.tekst.computer', 'Under overskriften, når computeren vinder', 'Bedre held næste gang.'],
    ['vinder.igen', 'Knappen', 'Spil igen'],
    ['vinder.linje', 'Linjen under brættet', '{navn} vandt'],
    ['lukket.titel', 'Når modstanderen har lukket spillet', '{navn} har lukket spillet'],
    ['lukket.tekst', 'Når modstanderen har lukket, forklaring', 'I kan starte et nyt fra menuen.'],
    ['lukket.knap', 'Når modstanderen har lukket, knappen', 'Til menuen'],
  ]],
  ['Linjen under brættet', [
    ['tur', 'Hvis tur det er', '{navns} tur'],
    ['start.hvem', 'Før spillet, på skift og online', '{navn} slår om, hvem der begynder'],
    ['start.alle', 'Før spillet, mod computeren', 'Slå om, hvem der begynder'],
    ['start.vinder', 'Når det er afgjort online', '{navn} har flest øjne og begynder'],
    ['start.lige', 'Når I slår det samme', 'Lige mange øjne — slå om'],
    ['aisy', 'Ved 1 og 2', 'Aisy Daisy!'],
    ['hjem.1', 'Slået hjem, første kast', '{navn} er slået hjem. Første forsøg'],
    ['hjem.2', 'Slået hjem, andet kast', '{navn} er slået hjem. Andet forsøg'],
    ['hjem.3', 'Slået hjem, tredje kast', '{navn} er slået hjem. Tredje forsøg'],
    ['hjem.brugt', 'Når alle tre kast er brugt', 'Tre forsøg brugt'],
    ['ind.nej', 'Når kastet ikke kan slå en brik ind', 'Kan ikke slå ind'],
    ['ind.fuldt', 'Når feltet har fem egne brikker', 'Felt {felt} er fuldt'],
    ['ind.spaerret', 'Når modstanderen spærrer feltet', 'Felt {felt} er spærret'],
    ['traek.rest', 'Når resten af slaget går tabt', 'Kan ikke bruge alle træk'],
    ['traek.foerst', 'Når man tager en brik før terningerne', 'Slå terningerne først'],
    ['traek.ind', 'Når en brik ikke kan slås ind', 'Du kan ikke slå ind med {øjne}'],
    ['traek.ind.alle', 'Når en brik ikke kan slås ind, uden øjne', 'Du kan ikke slå ind'],
    ['traek.ryk', 'Når en brik ikke kan rykke', 'Den kan ikke rykke {øjne}'],
    ['traek.ryk.alle', 'Når en brik ikke kan rykke, uden øjne', 'Den brik kan ikke rykke'],
    ['net.vaek', 'Uden forbindelse', 'Ingen forbindelse — prøver igen'],
    ['net.kast', 'Når kastet ikke nåede frem', 'Slaget nåede ikke frem. Prøv igen'],
  ]],
  ['Navne', [
    ['navn.1', 'Spiller uden navn', 'Spiller 1'],
    ['navn.2', 'Den anden spiller uden navn', 'Spiller 2'],
    ['navn.computer', 'Computeren', 'Computeren'],
    ['navn.modstander', 'Modstander uden navn', 'Modstanderen'],
    ['navn.titel', 'Første gang, overskrift', 'Hvad hedder du?'],
    ['navn.tekst', 'Første gang, forklaring', 'Navnet står under brættet, så I kan se, hvis tur det er.'],
    ['navn.dit', 'Over feltet', 'Dit navn'],
    ['navn.videre', 'Første gang, knappen', 'Videre'],
    ['navn.hvem', 'På skift, overskrift', 'Hvem spiller?'],
    ['navn.start', 'På skift, knappen', 'Start spillet'],
  ]],
  ['Online', [
    ['online.opret', 'Knap', 'Opret nyt spil'],
    ['online.deltag', 'Knap og overskrift', 'Deltag i spil'],
    ['online.kode', 'Over kodefeltet', 'Koden du har fået'],
    ['online.ind', 'Knappen under kodefeltet', 'Deltag'],
    ['online.oprettet', 'Overskrift, når spillet er oprettet', 'Spillet er oprettet'],
    ['online.giv', 'Over koden', 'Giv koden til den, du skal spille mod.'],
    ['online.kopier', 'Knap', 'Kopiér link'],
    ['online.kopieret', 'Knappen lige efter', 'Linket er kopieret'],
    ['online.venter', 'Nederst', 'Venter på din modstander…'],
    ['fejl.kort', 'Fejl: koden er for kort', 'Koden er på seks tegn.'],
    ['fejl.ukendt', 'Fejl: koden findes ikke', 'Den kode findes ikke. Tjek den igen.'],
    ['fejl.optaget', 'Fejl: spillet har to spillere', 'Der sidder allerede nogen på den plads.'],
    ['fejl.lukket', 'Fejl: spillet er lukket', 'Det spil er lukket.'],
    ['fejl.server', 'Fejl: ingen forbindelse', 'Kunne ikke nå serveren. Prøv igen om lidt.'],
    ['fejl.kopier', 'Fejl: linket kunne ikke kopieres', 'Kunne ikke kopiere. Læs koden højt i stedet.'],
    ['fejl.igen', 'Fejl: spil igen virkede ikke', 'Kunne ikke starte et nyt spil'],
  ]],
  ['Indstillinger', [
    ['ind.titel', 'Overskrift', 'Indstillinger'],
    ['ind.hjaelp', 'Over kontakten', 'Hjælp til placering'],
    ['ind.prik', 'Ved kontakten', 'Vis prik ved mulige felter'],
    ['ind.lyd', 'Over den anden kontakt', 'Lyd'],
    ['ind.stemme', 'Ved den anden kontakt', 'Sig Aisy Daisy højt'],
    ['ind.braet', 'Over billederne', 'Brættet'],
    ['ind.neutral', 'Under billedet', 'Neutralt'],
    ['ind.klassisk', 'Under billedet', 'Klassisk'],
  ]],
  ['Gem som app', [
    ['app.safari', 'Når siden ikke er åbnet i Safari', 'Åbn siden i Safari først. Herfra kan den ikke gemmes.'],
    ['app.1', 'Trin 1', 'Tryk på Del'],
    ['app.1.under', 'Trin 1, forklaring', 'Kan du ikke se den, ligger den under de tre prikker.'],
    ['app.2', 'Trin 2', 'Vælg Føj til hjemmeskærm'],
    ['app.2.under', 'Trin 2, forklaring', 'Den ligger længere nede på listen.'],
    ['app.3', 'Trin 3', 'Tryk på Tilføj'],
    ['app.3.under', 'Trin 3, forklaring', 'Så ligger Aisy Daisy mellem dine andre apps og fylder hele skærmen.'],
  ]],
  ['Når telefonen står op', [
    ['vend.titel', 'Overskrift', 'Vend telefonen'],
    ['vend.tekst', 'Forklaring', 'Aisy Daisy spilles på langs — så er der plads til hele brættet.'],
    ['vend.menu', 'Knappen øverst', '‹ Menu'],
  ]],
];

const TEKST_STD = {};
TEKSTGRUPPER.forEach(([, felter]) => felter.forEach(([k, , std]) => { TEKST_STD[k] = std; }));
let TEKST_EGNE = {};

/* Slå en tekst op. T('vinder.titel', { navn: 'Mia' }) */
function T(nøgle, ind = {}) {
  return råTekst(nøgle, ind).replace(/\*\*/g, '');
}

// Med stjernerne, til de steder, der kan vise fed
function råTekst(nøgle, ind = {}) {
  const s = TEKST_EGNE[nøgle] || TEKST_STD[nøgle] || '';
  return s.replace(/\{([a-zæøå]+)\}/gi, (hele, n) => (n in ind ? ind[n] : hele));
}

/* Serverens fejl kommer som færdig tekst. Er det en af dem på listen, bruges
 * den rettede udgave. */
function fejltekst(besked) {
  const k = Object.keys(TEKST_STD).find((n) => n.startsWith('fejl.') && TEKST_STD[n] === besked);
  return k ? T(k) : besked;
}

/* **fed** bliver fed. Alt andet sættes ind som ren tekst, aldrig som kode. */
function sætTekst(e, tekst) {
  e.textContent = '';
  tekst.split(/\*\*(.+?)\*\*/).forEach((del, i) => {
    if (!del) return;
    if (i % 2) { const b = document.createElement('b'); b.textContent = del; e.appendChild(b); }
    else e.appendChild(document.createTextNode(del));
  });
}

const oprindelig = new Map();       // så en slettet rettelse kan rulles tilbage

function brugTekster(egne) {
  TEKST_EGNE = egne && typeof egne === 'object' ? egne : {};
  // Reglerne er ét stykke formateret tekst. Er de ikke rettet, bruges sidens egne
  const regler = document.getElementById('regler');
  if (regler) {
    if (!oprindelig.has(regler)) oprindelig.set(regler, regler.innerHTML);
    if (TEKST_EGNE.regler) regler.replaceChildren(rensRig(TEKST_EGNE.regler));
    else if (regler.dataset.rettet) regler.innerHTML = oprindelig.get(regler);
    regler.dataset.rettet = TEKST_EGNE.regler ? 'ja' : '';
  }
  document.querySelectorAll('[data-t]').forEach((e) => {
    if (!oprindelig.has(e)) oprindelig.set(e, e.innerHTML);
    const egen = TEKST_EGNE[e.dataset.t];
    if (egen) sætTekst(e, egen); else e.innerHTML = oprindelig.get(e);
  });
  document.querySelectorAll('.sheet__inner').forEach((s) => {
    const h = s.querySelector('h2');
    if (h) s.setAttribute('aria-label', h.textContent);
  });
}

if (typeof module !== 'undefined') module.exports = { TEKSTGRUPPER };
