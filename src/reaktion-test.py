# To browsere: reaktioner midt i spillet må hverken sinke eller forstyrre det
import os,subprocess,time,random,sys
from playwright.sync_api import sync_playwright
os.environ.setdefault("NO_PROXY","127.0.0.1,localhost")
ud=sys.argv[1] if len(sys.argv)>1 else '/tmp'
srv=subprocess.Popen(["node",os.path.join(os.path.dirname(os.path.abspath(__file__)),"lokal-server.js"),"8931"],stdout=subprocess.DEVNULL);time.sleep(1.5);U='http://127.0.0.1:8931'
fejl=[]
def tjek(n,ok,mere=''):
    print('  ok  ' if ok else '  FEJL',n,mere); ok or fejl.append(n)
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch();S=[]
    for n,br,t in(('Tobias','klassisk','dark'),('Mia','neutral','light')):
        p=b.new_context(viewport={"width":852,"height":393},device_scale_factor=2,color_scheme=t).new_page();p.on('pageerror',lambda e:fejl.append(str(e)))
        p.goto(U);p.evaluate("([n,b])=>{localStorage['aisy.navn']=n;localStorage['aisy.braet']=b}",[n,br]);p.reload();p.wait_for_timeout(500);p.click('#btn-online');p.wait_for_timeout(500);S.append(p)
    A,B=S;A.click('#btn-opret');A.wait_for_timeout(700);k=A.inner_text('#kode-vist').strip()
    tjek('ingen knapper, mens man venter',A.locator('#reaktioner').is_hidden())
    B.click('#btn-tildeltag');B.wait_for_timeout(400);B.fill('#kode-felt',k);B.click('#btn-deltag');B.wait_for_timeout(1500)
    tjek('knapperne er der hos begge',all(p.locator('#reaktioner').is_visible() for p in S))
    for p in S:
        r=p.evaluate("()=>{const a=document.querySelector('.board').getBoundingClientRect(),k=[...document.querySelectorAll('#reaktioner button')].map(e=>e.getBoundingClientRect());return [a.right,k[0].left,k[0].right,k[0].top,k[3].bottom,innerWidth,innerHeight]}")
        tjek('de ligger uden for brættet og inde på skærmen',r[0]<=r[1] and r[2]<=r[5] and r[3]>=0 and r[4]<=r[6],str([round(x) for x in r]))
    def send(p,i): p.locator('#reaktioner button').nth(i).click()
    tider=[]
    for p,o,i in((A,B,1),(B,A,3)):
        t=time.time();send(p,i);egen=p.locator('#reaktion-egen').is_visible();o.wait_for_selector('#reaktion:not([hidden])',timeout=5000);tider.append(round(time.time()-t,2))
        tjek('ens egen flyver af sted, og forveksles ikke med modstanderens',egen and p.locator('#reaktion').is_hidden())
        o.wait_for_timeout(500);o.screenshot(path=f'{ud}/reak{i}.png');o.wait_for_timeout(2200);tjek('begge forsvinder igen',o.locator('#reaktion').is_hidden() and p.locator('#reaktion-egen').is_hidden())
    print('   fremme efter sek:',tider)
    # uden net skal man have det at vide
    A.context.set_offline(True);send(A,0);A.wait_for_timeout(500);tjek('uden net får man besked','nåede ikke frem' in A.inner_text('#status-tekst') or 'forbindelse' in A.inner_text('#status-tekst'),A.inner_text('#status-tekst'));A.context.set_offline(False);A.wait_for_timeout(7000)
    # billeder undervejs
    send(B,3)
    for f,ms in enumerate((60,200,500,350)): B.wait_for_timeout(ms);B.screenshot(path=f'{ud}/egen{f}.png')
    B.wait_for_timeout(1500)
    # et langt spil med reaktioner på kryds og tværs
    for p in S: p.evaluate("()=>{window.VIST=0;const f=visReaktion;store.lytReaktion(()=>VIST++)}")
    sendt=[0,0];traek=kast=greb=0;t=time.time()
    while time.time()-t<100:
        for n,p in enumerate(S):
            if random.random()<.12 and p.evaluate("()=>!sendtUr"): send(p,random.randrange(4));sendt[n]+=1
            if p.evaluate("()=>kanKaste()&&!åbning.vises"):
                d=p.locator('#dice .d3:not(.d3--fremmed)').first.bounding_box()
                if d: p.mouse.move(d['x']+9,d['y']+9);p.mouse.down();p.mouse.move(d['x']+50,d['y']-20,steps=4);p.mouse.up();kast+=1;p.wait_for_timeout(1300)
            elif p.evaluate("()=>!låst&&åbning.afgjort&&store.kanHandle(game.turn.player)&&game.turn.stage==='moving'"):
                m=p.evaluate("()=>{const l=Engine.legalMoves(game).filter(m=>m.type==='move');return l.length?l[0]:null}")
                før=p.evaluate("()=>game.sporNr")
                if m and random.random()<.5:
                    # løft en brik, få en reaktion i hovedet, og sæt den
                    f=p.evaluate("([a,b])=>[a,b].map(n=>{const e=document.querySelector('.point[data-phys=\"'+Engine.phys(game.turn.player,n)+'\"]');const q=(e.querySelector('.piece:last-of-type')||e).getBoundingClientRect(),r=e.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2,r.x+r.width/2,r.y+r.height/2]})",[m['from'],m['to']])
                    p.mouse.move(f[0][0],f[0][1]);p.mouse.down();p.mouse.move(f[1][2]-20,f[1][3],steps=4)
                    o=S[1-n]
                    if o.evaluate("()=>!sendtUr"): send(o,random.randrange(4));sendt[1-n]+=1;p.wait_for_timeout(350)
                    p.mouse.move(f[1][2],f[1][3],steps=3);p.mouse.up();greb+=1;p.wait_for_timeout(250)
                    if p.evaluate("()=>game.sporNr")==før: fejl.append('brikken blev tabt af en reaktion')
                else: p.evaluate("()=>udfør(Engine.legalMoves(game)[0])")
                traek+=1;p.wait_for_timeout(450)
    A.wait_for_timeout(3000)
    vist=[p.evaluate("()=>VIST") for p in S]
    tjek('alle reaktioner nåede frem',vist==[sendt[1],sendt[0]],f'sendt {sendt} vist hos A,B {vist}')
    tjek('begge ser samme bræt',A.evaluate("()=>JSON.stringify(game.points)")==B.evaluate("()=>JSON.stringify(game.points)"))
    print('   kast',kast,'træk',traek,'heraf med en reaktion under grebet',greb)
    for p in S: tjek('intet blev væk',p.evaluate("()=>game.sporNr===store.game.sporNr&&!store.udenNet()"))
    A.evaluate("()=>{document.body.classList.add('kamera-hoejre')}");A.wait_for_timeout(200);A.screenshot(path=f'{ud}/reakv.png')
    A.click('#btn-menu');A.wait_for_timeout(300);tjek('væk i menuen',A.locator('#reaktioner').is_hidden());A.screenshot(path=f'{ud}/reakm.png')
    b.close()
finally: srv.terminate()
print('ALT BESTÅET' if not fejl else fejl)
