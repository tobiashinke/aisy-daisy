# Aisy Daisy

Familiespillet som app. Spilles på et backgammonbræt, to spillere, 15 brikker hver.

Reglerne er familiens egne og ligger i appen under **Spilleregler**.

---

## Hvad der ligger hvor

| Sti | Hvad |
|---|---|
| `index.html` | Hele spillet i én fil. Den, Vercel serverer. Bygget — redigér den ikke i hånden |
| `src/` | Kilderne. Det er her, man retter |
| `src/engine.js` | Regelmotoren. Ren logik — ingen skærm, intet netværk |
| `src/store.js` | Laget mellem bræt og spiltilstand. Lokalt eller over serveren |
| `src/ui.js` | Brættet: tegning og berøring |
| `src/page.html` | Siden uden om, med regelarket |
| `src/tekster.js` | Alle tekster uden for reglerne, med nøgle og oprindelig ordlyd |
| `tekster.html` | Siden `/tekster`, hvor teksterne rettes. Bygget fra `src/tekster-side.html` |
| `api/tekster.js` | Gemmer rettelserne i tabellen `spil` under koden `TEKSTER`. Slet ikke den række ved oprydning |
| `api/` | Serverruterne |
| `lib/` | Fælles serverlogik og en kopi af motoren |
| `supabase/skema.sql` | Databasen |
| `api/vaagen.js` | Rører databasen én gang i døgnet, så Supabase ikke sætter den på pause |

### Byg og test

```bash
npm install
node src/byg.js      # sætter engine + store + ui ind i page.html -> index.html
node src/test.js     # 47 regeltests
node src/dom-test.js # 93 tests af hele siden i en hovedløs browser
```

`index.html` bliver skrevet af `byg.js`. Retter man direkte i den, forsvinder
rettelsen ved næste byg.

---

## Opsætning

### 1. Supabase

Opret et projekt. Gå til **SQL Editor → New query**, indsæt hele
`supabase/skema.sql`, og kør den.

Hent derefter under **Project Settings → API**:

- Project URL
- `service_role`-nøglen

> `service_role` omgår alle adgangsregler. Den må kun ligge i Vercel og i din
> egen `.env.local`. Aldrig i en side, aldrig i et commit.

Free-planen er rigelig: to spillere fylder ingenting. Men et gratis projekt
sættes på pause efter en uge uden aktivitet, og så holder spillet op med at
virke, indtil nogen starter det igen. Derfor kører `api/vaagen.js` som
cron-job én gang i døgnet og læser én række. Det er nok til at holde
projektet vågent.

### 2. Vercel

Forbind repoet. Der er ingen byggeproces — Vercel serverer `index.html` som
den er og gør `api/`-filerne til funktioner.

Læg de to værdier ind under **Settings → Environment Variables**:

```
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
```

Cron-jobbet står i `vercel.json` og kører af sig selv. Vil man lukke ruten
for andre end Vercel, kan man sætte `CRON_SECRET` — så kræver den den nøgle.
Uden den er ruten åben, men den læser kun én række og skriver intet.

### 3. Lokalt

```bash
cp .env.example .env.local   # udfyld
npx vercel dev
```

---

## Hvordan et spil hænger sammen

Et spil har én kort kode, der står i adressen, og to **pladskoder** — én til
hver spiller. Pladskoden afgør, hvilken side man sidder på. Der er ingen konti
og ingen adgangskoder: linket er adgangen.

```
https://…/?spil=K7M4PQ&plads=R9XT2WBN4KQA
```

Pladskoderne ligger i deres egen tabel, som ingen browser kan læse. Havde de
ligget sammen med spillet, kunne enhver med linket se modstanderens kode i
realtidsopdateringen.

### Terningerne slås på serveren

Det er grunden til, at der overhovedet er en server.

Browseren beder om et kast. Serveren slår terningerne med `crypto.randomInt`,
kører motoren, gemmer resultatet og sender den nye tilstand tilbage. Siden
regner aldrig selv — den animerer kun det, serveren allerede har bestemt.

Derfor kan man ikke genindlæse midt i et kast og få et nyt. Databasen har med
vilje ingen skrivepolitik: `anon`-nøglen må læse et spil og aldrig ændre det.
Kun serviceneøglen i API-ruterne skriver.

### Der er ingen fortryd

Et træk står fast, så snart brikken er sluppet. Spiller man hver for sig, er
trækket hos modstanderen i samme øjeblik, og et kast, man kan rulle om, er
ikke et kast.

---

## Hvis spillet skal ændres

Regelændringer hører hjemme i `src/engine.js` og ingen andre steder. Motoren
kører både i browseren og på serveren — `lib/engine.js` er en kopi, og den
skal holdes i trit:

```bash
cp src/engine.js lib/engine.js
```

Kør `src/test.js` efter enhver regelændring. Testene dækker indslag,
spærring, hjemslåning, genindslag med tre forsøg, dobbeltslag, Aisy Daisy i
alle tre trin, udslag med præcis værdi og et helt gennemspillet parti.

## Ikonet på hjemmeskærmen

`src/ikon.svg` er kilden: to terninger, der viser 1 og 2 — spillets eget slag,
som det har navn efter. `src/ikon-maskbar.svg` er den samme tegning med motivet
skaleret ind til de inderste 72 %, fordi Android beskærer ikonet til cirkel,
firkant eller dråbe efter telefonens tema.

PNG-filerne i roden er lavet ud fra de to SVG'er. De er gemt uden
gennemsigtighed med vilje: iOS gør gennemsigtige felter sorte.

iOS henter ikke hjemmeskærmsikonet fra `manifest.json` — det bruger
`<link rel="apple-touch-icon">`. Begge dele skal derfor være der, og
`dom-test.js` holder øje med, at de står i hovedet.

`manifest.json` sætter `orientation` til `landscape`, så spillet åbner på langs
på Android. iOS ser bort fra det felt og bruger vend-skærmen i stedet.
