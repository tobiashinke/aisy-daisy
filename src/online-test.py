"""Et helt onlinespil mellem to browsere mod de rigtige api-ruter."""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

for n in ("NODE_OPTIONS", "NODE_PATH", "NODE_COMPILE_CACHE", "PLAYWRIGHT_NODEJS_PATH"):
    os.environ.pop(n, None)
os.environ.setdefault("NO_PROXY", "127.0.0.1,localhost")
BASE = "http://127.0.0.1:8801"
ud, fejl = {}, []


def tjek(navn, betingelse):
    ud[navn] = bool(betingelse)
    if not betingelse:
        fejl.append(navn)


def kom_ind(p, adresse):
    p.goto(adresse)
    p.wait_for_timeout(500)


def vælg(p, knap):
    """Vælg et spil i menuen, og svar på navnet første gang."""
    p.click(knap)
    p.wait_for_timeout(500)
    if p.locator('.sheet--aaben#sheet-velkomst').count():
        p.click('#velkomst-ok')
        p.wait_for_timeout(800)


def stilling(p):
    return p.evaluate("""() => [...document.querySelectorAll('.point')]
        .map(q => [+q.dataset.phys, q.querySelectorAll('.piece--A').length + 'a' + q.querySelectorAll('.piece--B').length + 'b'])
        .sort((a, b) => a[0] - b[0]).map(r => r[1]).join(',')""")


def slå(p):
    """Tag en terning og kast den, som man gør med fingeren."""
    t = p.locator('.terninger .d3:not(.d3--fremmed)').first
    b = t.bounding_box()
    if not b:
        return False
    x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
    p.mouse.move(x, y); p.mouse.down()
    p.mouse.move(x + 70, y - 50, steps=6)
    p.mouse.up()
    p.wait_for_timeout(1400)
    return True


def træk(p):
    """Vælg et lovligt træk og klik præcis der, som en spiller der ved hvad hun vil."""
    m = p.evaluate("""() => {
        const t = Engine.legalMoves(game);
        if (!t.length) return null;
        const m = t[Math.floor(Math.random() * t.length)], s = game.turn.player;
        return window.__m = { type: m.type, spiller: s,
                 fra: m.from === null ? null : Engine.phys(s, m.from),
                 til: m.type === 'bearoff' ? null : Engine.phys(s, m.to) };
    }""")
    if not m:
        return False
    p.evaluate("() => { window.eval('valgt = null'); window.eval('tegn()'); }")
    p.wait_for_timeout(120)
    kilde = '#pool-' + m['spiller'] if m['fra'] is None else '.point[data-phys="%d"]' % m['fra']
    mål = '#pool-' + m['spiller'] if m['type'] == 'bearoff' else '.point[data-phys="%d"]' % m['til']
    try:
        p.click(kilde, force=True)
        p.wait_for_timeout(250)
        p.click(mål, force=True)
    except Exception:
        return False
    p.wait_for_timeout(900)
    return True


server = subprocess.Popen(["node", "/home/claude/lokal-server.js", "8801"],
                          stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
time.sleep(2)
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        A = b.new_context(viewport={"width": 844, "height": 390}).new_page()
        B = b.new_context(viewport={"width": 844, "height": 390}).new_page()
        fejllinjer = []
        def svarlog(svar, n):
            if svar.status >= 400 and '/api/' in svar.url and 'kode=_' not in svar.url:
                try: krop = svar.text()[:160]
                except Exception: krop = '?'
                fejllinjer.append('%s %s %s %s' % (n, svar.status, svar.url.split('/api/')[1][:30], krop))
        for side, navn in ((A, 'A'), (B, 'B')):
            side.on("pageerror", lambda e, n=navn: fejllinjer.append(n + ' kastede: ' + str(e)))
            side.on("response", lambda s, n=navn: svarlog(s, n))

        # B har spillet mod computeren først — det var dét spil, der dukkede op
        kom_ind(B, BASE)
        vælg(B, '[data-start="vs"]'); B.wait_for_timeout(700)
        for _ in range(14):     # først slås der om, hvem der begynder
            if stilling(B).replace('0a0b', '').replace(',', '') != '':
                break
            if B.evaluate("() => document.getElementById('dice').classList.contains('kan')"):
                slå(B)
            elif not træk(B):
                B.wait_for_timeout(600)
        computerstilling = stilling(B)
        tjek('spillet mod computeren har brikker på brættet at kende det på',
             computerstilling.replace('0a0b', '').replace(',', '') != '')
        B.click('#btn-menu'); B.wait_for_timeout(300)

        # A opretter
        kom_ind(A, BASE)
        vælg(A, '#btn-online'); A.wait_for_timeout(600)
        A.click('#btn-opret'); A.wait_for_timeout(900)
        kode = A.locator('#kode-vist').inner_text().strip()
        tjek('A får en kode på seks tegn', len(kode) == 6)

        # B deltager
        vælg(B, '#btn-online'); B.wait_for_timeout(500)
        tjek('første skærm er bare opret eller deltag',
             B.locator('#btn-opret').is_visible() and B.locator('#btn-tildeltag').is_visible()
             and not B.locator('#kode-felt').is_visible())
        B.click('#btn-tildeltag'); B.wait_for_timeout(500)
        tjek('kodefeltet er tomt — ingen pladsholder at forveksle med koden',
             B.locator('#kode-felt').input_value() == ''
             and not B.locator('#kode-felt').get_attribute('placeholder'))
        joins = []
        B.on("request", lambda r: r.url.endswith('/api/deltag') and joins.append(r.url))
        B.fill('#kode-felt', kode)
        B.press('#kode-felt', 'Enter')          # tasten på telefonen hedder "Go"
        B.wait_for_timeout(2500)

        ud['antal deltag-kald'] = len(joins)
        tjek('der sendes kun ét deltag-kald', len(joins) == 1)
        tjek('B lander på spillet', not B.locator('#skaerm-spil').is_hidden())
        tjek('og ikke i det gamle spil mod computeren', stilling(B) != computerstilling)
        tjek('A kommer med over fra venteskærmen', not A.locator('#skaerm-spil').is_hidden())
        tjek('de to ser samme stilling', stilling(A) == stilling(B))

        # --- opgøret om, hvem der begynder: hver slår sin egen terning
        tjek('ingen kan flytte, før opgøret er slået', A.locator('.is-source').count() == 0)
        slag = 0
        for _ in range(12):
            if A.evaluate("() => window.eval('åbning.afgjort')"):
                break
            for s in (A, B):
                if s.evaluate("() => window.eval('kanKaste()')"):
                    slå(s)
                    slag += 1
                    A.wait_for_timeout(1300)
                    B.wait_for_timeout(1300)
        åbnet = lambda p: p.evaluate("() => JSON.stringify({afgjort: window.eval('åbning.afgjort'), a: window.eval('åbning.A'), b: window.eval('åbning.B'), itur: window.eval('game.turn.player')})")
        oA, oB = json.loads(åbnet(A)), json.loads(åbnet(B))
        ud['åbningsslag'] = slag
        ud['opgøret'] = '%s mod %s' % (oA['a'], oA['b'])
        tjek('opgøret blev afgjort', oA['afgjort'] and oB['afgjort'])
        tjek('begge ser de samme to øjne', oA['a'] == oB['a'] and oA['b'] == oB['b'])
        tjek('den med flest øjne begynder', oA['itur'] == ('A' if oA['a'] > oA['b'] else 'B'))
        tjek('de to er enige om, hvem der begynder', oA['itur'] == oB['itur'])

        # Hvem er hvem?
        sider = {'A': A.evaluate("() => window.eval('store.minSide()')"),
                 'B': B.evaluate("() => window.eval('store.minSide()')")}
        tjek('de sidder på hver sin plads', sider['A'] != sider['B'])

        # --- spil nogle ture
        kastede_ind, gled, terningkast, træk_gjort = 0, 0, 0, [0]
        kan = lambda p: p.evaluate("() => window.eval('store.kanHandle(game.turn.player)')") \
                        and not p.evaluate("() => window.eval('!!game.winner')")
        for runde in range(int(os.environ.get('RUNDER', 400))):
            # Turen kan være på vej over netværket. Vent på den.
            i_tur = None
            for _ in range(16):
                if kan(A): i_tur = A; break
                if kan(B): i_tur = B; break
                A.wait_for_timeout(500)
            if not i_tur:
                ud['hvorfor_stop'] = 'ingen kunne handle i runde %d' % runde
                break
            anden = B if i_tur is A else A

            if i_tur.evaluate("() => document.getElementById('dice').classList.contains('kan')"):
                # Ser modstanderen terningerne komme flyvende?
                anden.evaluate("() => { window.__fløj = false; }")
                anden.evaluate("""() => {
                  new MutationObserver((m) => { for (const r of m) for (const n of r.addedNodes)
                    if (n.classList && n.classList.contains('kast-lag')) window.__fløj = true;
                  }).observe(document.body, { childList: true });
                }""")
                if not slå(i_tur):
                    ud['hvorfor_stop'] = 'kunne ikke slå i runde %d' % runde
                    break
                terningkast += 1
                anden.wait_for_timeout(1600)
                if anden.evaluate("() => !!window.__fløj"):
                    kastede_ind += 1
                continue

            før = stilling(i_tur)
            anden.evaluate("() => { window.__glid = 0; new MutationObserver((m) => { for (const r of m) for (const n of r.addedNodes) if (n.classList && n.classList.contains('piece--fly')) window.__glid++; }).observe(document.body, { childList: true }); }")
            if not træk(i_tur):
                tilstand_nu = lambda: i_tur.evaluate(
                    "() => JSON.stringify({laast: window.eval('låst'), kilder: document.querySelectorAll('.is-source').length, lovlige: Engine.legalMoves(game).length, spilbar: window.eval('spilbar()')})")
                straks = tilstand_nu()
                i_tur.wait_for_timeout(3000)
                senere = tilstand_nu()
                ud['fastlåst'] = {'straks': straks, 'efter 3 sek': senere}
                ud['hvorfor_stop'] = 'intet træk muligt i runde %d: %s' % (runde, i_tur.evaluate(
                    "() => JSON.stringify({itur: window.eval('game.turn.player'), stage: window.eval('game.turn.stage'), pending: window.eval('JSON.stringify(game.turn.pending)'), kilder: document.querySelectorAll('.is-source').length, lovlige: window.eval('JSON.stringify(Engine.legalMoves(game).length)')})"))
                break
            efter = stilling(i_tur)
            if efter == før:
                # Et træk, der ikke gør noget, er en fejl — ikke noget at springe over
                fejl.append('et lovligt træk gjorde ingenting i runde %d: %s' % (runde, i_tur.evaluate("()=>JSON.stringify({sidst:window.__m,valgt,status:document.getElementById('status-tekst').textContent,øverst:window.__m&&(()=>{const e=document.querySelector(`.point[data-phys=\"${window.__m.til}\"]`);if(!e)return null;const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2).className})()})")))
                break
            træk_gjort[0] += 1
            i_tur.wait_for_timeout(2600)        # længere end en pollrunde
            if stilling(i_tur) != efter:
                fejl.append('træk nr. %d fløj tilbage' % træk_gjort[0])
            anden.wait_for_timeout(1500)
            if stilling(anden) != efter:
                fejl.append('træk nr. %d nåede ikke over til modstanderen' % træk_gjort[0])
            if anden.evaluate("() => window.__glid || 0"):
                gled += 1

        ud['terningkast'] = terningkast
        ud['træk'] = træk_gjort[0]
        if int(os.environ.get('RUNDER', 400)) >= 100:
            tjek('der blev spillet et helt spil', træk_gjort[0] >= 40 and terningkast >= 20)
        tjek('ingen træk fløj tilbage, og alle nåede over', not fejl)
        ud['kast set flyve ind'] = kastede_ind
        ud['træk set glide'] = gled
        tjek('modstanderens terninger kastes ind', kastede_ind >= max(1, terningkast - 1))
        tjek('modstanderens brikker glider på plads', gled >= max(1, træk_gjort[0] // 2))
        tjek('ingen fejl i konsollen', not fejllinjer)
        ud['konsol'] = fejllinjer[:6]
        b.close()
finally:
    server.terminate()

print(json.dumps(ud, ensure_ascii=False, indent=1))
print(('FEJLEDE: ' + ', '.join(fejl)) if fejl else 'ALT BESTÅET')
sys.exit(1 if fejl else 0)
