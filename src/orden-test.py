# B er langsom til at høre nyt: hendes telefon får flere ting i ét svar. Rækkefølgen skal være som den skete.
import os,subprocess,time,json
from playwright.sync_api import sync_playwright
os.environ.setdefault("NO_PROXY","127.0.0.1,localhost")
srv=subprocess.Popen(["node","/home/claude/lokal-server.js","8861"],stdout=subprocess.DEVNULL);time.sleep(1.5);U='http://127.0.0.1:8861'
try:
  with sync_playwright() as pw:
    b=pw.chromium.launch();S=[]
    for n in 'AB':
        p=b.new_context(viewport={"width":844,"height":390}).new_page();p.on('pageerror',lambda e,n=n:print('KASTER',n,e));p.goto(U);p.evaluate(f"()=>{{localStorage['aisy.navn']='{n}'}}");p.reload();p.wait_for_timeout(500);p.click('#btn-online');p.wait_for_timeout(500);S.append(p)
    A,B=S;A.click('#btn-opret');A.wait_for_timeout(700);k=A.inner_text('#kode-vist').strip();B.click('#btn-tildeltag');B.wait_for_timeout(400);B.fill('#kode-felt',k);B.click('#btn-deltag');B.wait_for_timeout(1500)
    for p in S: p.evaluate("""()=>{window.SET=[];const fk=fremmedKast;fremmedKast=function(s){const r=fk(s);if(r&&!s.åbner)SET.push('k'+s.dice.join(''));return r};
      const gl=glid;glid=function(a,t,sp){if(sp!==store.minSide())SET.push('m');return gl.apply(this,arguments)};
      window.SANDT=[];window.fejl=0}""")
    sandt={}
    tung={'v':False}
    def forsink(p):
        # svar på modstanderens ting forsinkes, så flere samles i ét
        p.route('**/api/spil?**',lambda r:(time.sleep(0),r.continue_())[1])
    t=time.time();samlet=[0,0]
    def laeg(p):
        for h in p.evaluate("()=>(store.game.spor||[])"): sandt[h['nr']]=h
    def handl(p):
        if p.evaluate("()=>kanKaste()&&!åbning.vises"):
            d=p.locator('#dice .d3:not(.d3--fremmed)').first.bounding_box()
            if d: p.mouse.move(d['x']+9,d['y']+9);p.mouse.down();p.mouse.move(d['x']+50,d['y']-20,steps=4);p.mouse.up();p.wait_for_function("()=>!hånd&&!låst",timeout=8000);laeg(p);return True
        elif p.evaluate("()=>!låst&&!hånd&&åbning.afgjort&&store.kanHandle(game.turn.player)&&game.turn.stage==='moving'"):
            p.evaluate("()=>udfør(Engine.legalMoves(game)[0])");p.wait_for_timeout(500);laeg(p);return True
        return False
    while time.time()-t<170 and len(sandt)<75:
        for p,o in((A,B),(B,A)):
            # modstanderens telefon er "døv", mens p gør op til fire ting
            if p.evaluate("()=>åbning.afgjort&&!åbning.vises&&store.kanHandle(game.turn.player)&&!ventende"):
                o.evaluate("()=>{window.H=window.H||API.hent;API.hent=async(...a)=>{const s=await H(...a);while(window.DOEV)await new Promise(r=>setTimeout(r,50));return s.seq>=0?H(a[0],a[1],'',undefined):s};window.DOEV=true}")
                n=0
                while n<4 and handl(p): n+=1
                o.evaluate("()=>{window.DOEV=false}")
                o.wait_for_function("()=>!ventende&&!hånd&&!låst&&!trinUr",timeout=20000);o.wait_for_timeout(500)
                try:o.wait_for_function("n=>game.sporNr>=n&&!ventende&&!hånd&&!låst",arg=max(sandt),timeout=20000)
                except Exception: print('hang',o.evaluate("()=>[game.sporNr,!!ventende,!!hånd,låst,!!trinUr,åbning.vises,store.game.sporNr]"),max(sandt))
            else: handl(p)
        A.wait_for_timeout(80)
    A.wait_for_timeout(1500)
    for navn,p,anden in(('A',A,'B'),('B',B,'A')):
        rigtig=['k'+''.join(map(str,h['k'])) if 'k' in h else 'm' for _,h in sorted(sandt.items()) if h['p']==anden]
        ser=p.evaluate("()=>SET")
        print(navn,'ser rigtig rækkefølge:',ser==rigtig,len(ser),len(rigtig)); 
        if ser!=rigtig: print(rigtig[:40]);print(ser[:40])
    print('enige:',A.evaluate("()=>JSON.stringify(game.points)")==B.evaluate("()=>JSON.stringify(game.points)"),'hændelser',len(sandt))
    b.close()
finally: srv.terminate()
