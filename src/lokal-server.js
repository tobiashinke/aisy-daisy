/* En lokal udgave af serveren, så et rigtigt onlinespil kan spilles igennem
 * her i værkstedet. Den kører de SAMME filer i api/ som Vercel kører — kun
 * databasen er byttet ud med en i hukommelsen. Ellers ville fejl i ruterne
 * først vise sig ude hos dem, der spiller.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

// ---------------------------------------------------------------- databasen

const tabeller = { spil: [], spil_pladser: [], haendelser: [] };
let næsteId = 1;

const passer = (række, filtre) => filtre.every(([felt, værdi]) => række[felt] === værdi);

function byg(navn) {
  const b = {
    _filtre: [],
    _handling: null,
    _krop: null,
    select() { return b; },
    limit() { return b; },
    eq(felt, værdi) { b._filtre.push([felt, værdi]); return b; },
    insert(krop) { b._handling = 'insert'; b._krop = krop; return b; },
    update(krop) { b._handling = 'update'; b._krop = krop; return b; },
    kør() {
      const t = tabeller[navn];
      if (b._handling === 'insert') {
        const nye = (Array.isArray(b._krop) ? b._krop : [b._krop])
          .map((r) => ({ id: næsteId++, seq: 0, vinder: null, taget: false, ...r }));
        t.push(...nye);
        return { data: nye[0], error: null };
      }
      const ramte = t.filter((r) => passer(r, b._filtre));
      if (b._handling === 'update') {
        ramte.forEach((r) => Object.assign(r, b._krop));
        return { data: ramte[0] || null, error: null };
      }
      return { data: ramte[0] || null, error: null, alle: ramte };
    },
    maybeSingle() { return Promise.resolve(b.kør()); },
    then(løs, afvis) { return Promise.resolve(b.kør()).then(løs, afvis); },
  };
  return b;
}

const falskDb = () => ({ from: (navn) => byg(navn) });

// Ruterne henter klienten selv. Byt den ud, før de indlæses.
const indlæs = Module._load;
Module._load = function (anmodet, ...rest) {
  if (anmodet === '@supabase/supabase-js') return { createClient: falskDb };
  return indlæs.apply(this, [anmodet, ...rest]);
};
process.env.SUPABASE_URL = 'lokal';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'lokal';

// ---------------------------------------------------------------- ruterne

const rod = path.join(__dirname, 'aisy-daisy');
const ruter = {};
for (const fil of fs.readdirSync(path.join(rod, 'api'))) {
  ruter['/api/' + fil.replace(/\.js$/, '')] = require(path.join(rod, 'api', fil));
}

const typer = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
                '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };

const server = http.createServer(async (req, res) => {
  const adresse = new URL(req.url, 'http://x');
  const rute = ruter[adresse.pathname];

  if (rute) {
    let rå = '';
    for await (const bid of req) rå += bid;
    req.body = rå;
    req.query = Object.fromEntries(adresse.searchParams);
    res.status = (kode) => { res.statusCode = kode; return res; };
    res.json = (krop) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(krop));
    };
    try { await rute(req, res); }
    catch (e) {
      res.statusCode = 500;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ fejl: 'Ruten kastede: ' + e.message }));
    }
    return;
  }

  const fil = path.join(__dirname, { '/': 'aisy-daisy.html', '/tekster': 'tekster.html' }[adresse.pathname] || adresse.pathname);
  fs.readFile(fil, (fejl, data) => {
    if (fejl) { res.statusCode = 404; res.end('ikke fundet'); return; }
    res.setHeader('content-type', typer[path.extname(fil)] || 'application/octet-stream');
    res.setHeader('cache-control', 'no-store');
    res.end(data);
  });
});

server.listen(+process.argv[2] || 8800, () => console.log('klar'));
