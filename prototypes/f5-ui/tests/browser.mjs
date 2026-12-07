import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {tablet,phone,sectorCells} from '../data.js';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const allowed=new Map([['index.html','text/html'],['ui.css','text/css'],['main.js','text/javascript'],['data.js','text/javascript'],['personal.js','text/javascript']]);
const server=createServer(async(req,res)=>{
 const name=(req.url||'/').slice(1)||'index.html';
 if(!allowed.has(name)){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':allowed.get(name)+'; charset=utf-8'});
 res.end(await fs.readFile(path.join(root,name)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port+'/';
const screenshots=process.env.UI_EVIDENCE;
let browser;const report={pass:[],fail:[],metrics:{},screenshots:[],matrix:[]};
async function test(name,fn){try{await fn();report.pass.push(name);}catch(e){report.fail.push([name,String(e)]);}}
const routes=[...tablet.map(x=>['tablet',...x]),...phone.map(x=>['phone',...x])];
function instrument(){
 const orig=EventTarget.prototype.addEventListener;
 const m={listeners:0,timeouts:0,intervals:0,frames:0};
 for(const [name,key] of [['setTimeout','timeouts'],['setInterval','intervals'],['requestAnimationFrame','frames']]){
  const old=window[name];window[name]=(...args)=>{m[key]++;return old.call(window,...args);};
 }
 EventTarget.prototype.addEventListener=function(...args){m.listeners++;return orig.apply(this,args);};
 Object.defineProperty(window,'__testCounters',{value:m});
}
async function go(page,type,id){await page.evaluate(hash=>location.hash=hash,type+'/'+id);await page.locator('#view[data-screen="'+type+'/'+id+'"]').waitFor();}
async function matrix(page,type,id,title){
 await go(page,type,id);
 assert.equal(await page.locator('h1').innerText(),title);
 assert.equal(await page.locator('#routes a[aria-current=page]').count(),1);
 assert.equal(await page.locator('#routes a').count(),type==='tablet'?12:14);
 const a=await page.evaluate(()=>{
  const rect=(el)=>el.getBoundingClientRect();
  const act=[...document.querySelectorAll('button:not(:disabled), .button, .top a, #routes a, input, .scroll')];
  const touch=act.filter(x=>rect(x).height<43.95||rect(x).width<43.95).map(x=>x.textContent);
  const clipped=(el)=>{
   const bounds=rect(el);let l=bounds.left,r=bounds.right,t=bounds.top,b=bounds.bottom;
   for(let p=el.parentElement;p;p=p.parentElement){
    const c=getComputedStyle(p),q=rect(p);
    if(c.overflowX==='auto'||c.overflowX==='hidden'){l=Math.max(l,q.left);r=Math.min(r,q.right);}
    if(c.overflowY==='hidden'){t=Math.max(t,q.top);b=Math.min(b,q.bottom);}
   }return [l,r,t,b];
  };
  const overlaps=[];const items=act.map(el=>[el,clipped(el)]);
  for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
    const [x,a]=items[i],[y,b]=items[j];
    if(x.contains(y)||y.contains(x))continue;
    if(Math.min(a[1],b[1])-Math.max(a[0],b[0])>1&&Math.min(a[3],b[3])-Math.max(a[2],b[2])>1)overlaps.push([x.textContent,y.textContent]);
  }
  const route=document.querySelector('#routes [aria-current=page]'), nav=document.querySelector('#routes');
  const currentRouteVisible=rect(route).left>=rect(nav).left-1 && rect(route).right<=rect(nav).right+1;
  const parse=x=>x.match(/[0-9.]+/g)?.slice(0,3).map(Number);
  const lum=x=>x.map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
  let minContrast=21;const deficiencies=[];
  for(const el of document.querySelectorAll('h1,h2,p,label,.muted,.tag,.badge,.eyebrow,button:not(:disabled),#routes a,input,.top a')){
   if(!el.textContent.trim() && !el.matches('input'))continue;
   const fg=parse(getComputedStyle(el).color);
   let bg;
   for(let p=el;p;p=p.parentElement){const c=getComputedStyle(p).backgroundColor;if(c!=='rgba(0, 0, 0, 0)'&&c!=='transparent'){bg=parse(c);break;}}
   if(!fg||!bg)continue;
   const [u,v]=[lum(fg),lum(bg)].sort((a,b)=>b-a), ratio=(u+.05)/(v+.05);
   minContrast=Math.min(minContrast,ratio);if(ratio<4.5)deficiencies.push([el.textContent,ratio]);
  }
  return {overflow:document.documentElement.scrollWidth-innerWidth,minContrast,deficiencies,touch,overlaps,currentRouteVisible};
 });
 assert(a.overflow<=1,'overflow pagina '+a.overflow);
 assert.deepEqual(a.deficiencies,[],'contrasto insufficiente');
 assert.deepEqual(a.touch,[],'bersagli troppo piccoli');
 assert.deepEqual(a.overlaps,[],'controlli sovrapposti');
 assert(a.currentRouteVisible,'voce attuale nascosta nella navigazione');
 return a;
}
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.UI_BROWSER?{executablePath:process.env.UI_BROWSER}:{})});
 report.browser=browser.version();
 const devices=[['desktop',1440,900,false],['tablet-orizz',1024,768,true],['tablet-vert',768,1024,true],['phone-vert',360,800,true],['phone-orizz',800,360,true],['phone-stretto',320,640,true],['phone-stretto-orizz',640,320,true],['phone-375',375,667,true],['phone-390',390,844,true],['phone-414',414,896,true],['phone-430',430,932,true],['phone-430-orizz',932,430,true]];
 let min=21,n=0;
 for(const [name,width,height,touch] of devices){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch});
  await ctx.addInitScript(instrument);
  const page=await ctx.newPage(), net=[],errors=[];
  page.on('request',r=>net.push(r.url()));page.on('pageerror',err=>errors.push(err.message));
  await page.goto(base);
  for(const [type,id,title] of routes){
   const row={profile:name,width,height,route:type+'/'+id,title,status:'failed'};
   await test(name+' '+type+'/'+id,async()=>{try{const a=await matrix(page,type,id,title);min=Math.min(min,a.minContrast);n++;Object.assign(row,{status:'passed',contrast:Number(a.minContrast.toFixed(2)),overflow:a.overflow,currentRouteVisible:a.currentRouteVisible});}catch(e){row.error=String(e);throw e;}});
   report.matrix.push(row);
  }
  await test(name+' assenza errori e rete esterna',()=>{assert.deepEqual(errors,[]);assert(net.every(url=>url.startsWith(base)));});
  await ctx.close();
 }
 report.metrics.layout={views:routes.length,profiles:devices.length,samples:n,minContrast:Number(min.toFixed(2)),controlMinHeightCssPx:44,controlMinWidthCssPx:44,intentionalNestedScrolling:true};
 const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:true});
 await ctx.addInitScript(instrument);const page=await ctx.newPage(),req=[];
 page.on('request',r=>req.push(r.url()));await page.goto(base);
 const open=(t,i)=>go(page,t,i);
 await test('mappa: 9 settori, 729 coordinate, stati e scelta esclusa',async()=>{
  await open('tablet','galassia');const coords=new Set();
  for(let i=1;i<=9;i++){
   await page.getByRole('button',{name:'Settore '+i,exact:true}).tap();
   await page.getByRole('heading',{name:'Settore '+i,exact:true}).waitFor();
   const cells=await page.locator('[data-action=coordinate]').evaluateAll(x=>x.map(y=>y.dataset.value));
   assert.equal(cells.length,81);for(const cell of cells)coords.add(cell);
   assert(cells.every(c=>c.startsWith(String(i))));
  }
  assert.equal(coords.size,729);
  const excluded=page.locator('[data-kind=esclusa]').first();await excluded.tap();assert.equal(await excluded.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-kind=visitata]').first().isDisabled(),true);
 });
 await test('dungeon: cinque temi, tre indicatori visibili, sbocco ignoto senza nemici',async()=>{
  await open('tablet','dungeon');for(const b of await page.locator('[data-action=theme]').all()){await b.tap();assert.equal(await b.getAttribute('aria-pressed'),'true');}
  assert.equal(await page.locator('.room.hostile .enemy').count(),3);for(let n=1;n<=6;n++){await page.getByRole('button',{name:n+' nemici',exact:true}).tap(); assert.equal(await page.locator('.room.hostile .enemy').count(),n);}await page.getByRole('button',{name:'3 nemici',exact:true}).tap();assert.equal(await page.locator('.unknown .enemy').count(),0);
 });
 await test('plancia fredda e passaggi privati: dati segregati, guardia e ritorno',async()=>{
  assert.equal(req.some(u=>u.includes('personal.js')),false);
  await open('phone','indagine');assert.match(await page.locator('main').innerText(),/Non autorizzato/);
  assert.equal(req.some(u=>u.includes('personal.js')),false);
  await page.getByRole('button',{name:'Capitana Mara'}).tap();await page.getByText('F4-PRIVATO-INDAGINE',{exact:false}).waitFor();
  await open('phone','messaggi');assert.match(await page.locator('main').innerText(),/F4-PRIVATO-CAPITANO/);
  await page.getByRole('button',{name:'Tecnico Neri'}).tap();await page.getByText('F4-PRIVATO-TECNICO',{exact:false}).waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(),/F4-PRIVATO-CAPITANO|F4-PRIVATO-INDAGINE/);
  await open('tablet','diario');assert.doesNotMatch(await page.locator('body').innerText(),/F4-PRIVATO/);
 });
 await test('tastiera: focus e navigazione reale con link',async()=>{
  await open('tablet','menu');const a=page.getByRole('link',{name:'Apri lobby'});
  await a.focus();await page.keyboard.press('Enter');await page.locator('#view[data-screen="tablet/lobby"]').waitFor();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'view');
  await open('phone','scheda');await page.locator('.skip').focus();await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'view');
  assert.equal(await page.evaluate(()=>location.hash),'#phone/scheda');
 });
 await test('accesso, pausa, errore e riallineamento con touch',async()=>{
  await open('phone','accesso');await page.getByRole('button',{name:'Continua nella demo'}).tap();
  await page.locator('#view[data-screen="phone/personaggi"]').waitFor();await open('phone','pausa');
  for(const part of ['Errore','Riallineamento','Pausa']){const b=page.getByRole('button',{name:part,exact:true});await b.tap();assert.equal(await b.getAttribute('aria-pressed'),'true');}
  await page.getByRole('link',{name:'Apri riconnessione'}).tap();await page.locator('#view[data-screen="phone/riconnessione"]').waitFor();
 });
 await test('decisione di rotta: guardia ed esclusione coordinate inaccessibili',async()=>{
  await open('phone','decisione');assert.equal(await page.locator('form[data-form=rotta]').count(),0);
  await page.getByRole('button',{name:'Capitana Mara'}).tap();const coord=page.getByLabel('Coordinata (tre cifre da 1 a 9)');
  for(const [v,expect] of [['112',/non selezionabile/],['116',/valida per anteprima/]]){await coord.fill(v);await page.getByRole('button',{name:'Verifica anteprima'}).tap();assert.match(await page.locator('#status').innerText(),expect);}
 });
 await test('scheda voto non duplicabile dimostrativamente',async()=>{
  await open('phone','voto');await page.getByRole('button',{name:'Sì',exact:true}).tap();
  assert.equal(await page.getByRole('button',{name:'No',exact:true}).isDisabled(),true);await open('tablet','voti');
  assert.doesNotMatch(await page.locator('main').innerText(),/scelta dimostrativa sigillata/i);
 });
 await test('stanza e combattimento simulati: cambio contesto, scelta e PV nemico',async()=>{
  await open('phone','pianeta');await page.getByRole('button',{name:'Vai all’officina'}).tap();
  await page.getByRole('heading',{name:'Stanza: Officina'}).waitFor();
  await page.getByRole('link',{name:'Apri combattimento'}).tap();await page.locator('#view[data-screen="phone/combattimento"]').waitFor();
  await page.getByRole('button',{name:/Nemico 2/}).tap();await page.getByRole('button',{name:'Difesa',exact:true}).tap();
  assert.match(await page.locator('main').innerText(),/Scelta dimostrativa: Difesa/);
  assert.match(await page.locator('main').innerText(),/Nemico 2 · PV 60/);
 });
 await test('consultivo pubblico: dissenso senza voto individuale',async()=>{
  await open('tablet','voti');await page.getByRole('button',{name:'Simula suggerimento: proseguire'}).tap();
  await page.getByRole('button',{name:'Simula decisione: ritirarsi'}).tap();await page.getByText('La decisione diverge dal suggerimento.').waitFor();
 });
 await test('tutta la navigazione tramite link reali e ritorno dal finale',async()=>{
  for(const [type,items] of [['tablet',tablet],['phone',phone]]){
   await page.locator('[data-device='+type+']').tap();
   await page.locator('#view[data-screen="'+type+'/'+items[0][0]+'"]').waitFor();
   for(const [id,title] of items){
    await page.locator('#routes a[href="#'+type+'/'+id+'"]').tap();
    await page.locator('#view[data-screen="'+type+'/'+id+'"]').waitFor();
    assert.equal(await page.locator('h1').innerText(),title);
    if(type==='tablet')assert.doesNotMatch(await page.locator('body').innerText(),/F4-PRIVATO/);
   }
  }
  await page.locator('[data-device=tablet]').tap();
  await page.locator('#routes a[href="#tablet/finale"]').tap();
  await page.locator('#view[data-screen="tablet/finale"]').waitFor();
  assert.match(await page.locator('main').innerText(),/Esito collettivo: vittoria/);
  await page.getByRole('link',{name:'Torna al menu'}).tap();
  await page.locator('#view[data-screen="tablet/menu"]').waitFor();
 });
 await test('ridimensionamento verticale/orizzontale: sezione attiva resta visibile',async()=>{
  await open('phone','pausa');
  for(const [width,height] of [[320,640],[640,320],[430,932],[932,430],[1024,768]]){
   await page.setViewportSize({width,height});
   await page.waitForFunction(()=>{
    const nav=document.querySelector('#routes').getBoundingClientRect();
    const item=document.querySelector('#routes a[aria-current=page]').getBoundingClientRect();
    return item.left>=nav.left-1&&item.right<=nav.right+1;
   });
   assert.equal(await page.locator('#view').getAttribute('data-screen'),'phone/pausa');
  }
 });
 await test('passaggio profilo: nessuna ricevuta della precedente indagine e ritorno pubblico',async()=>{
  await open('phone','indagine');const captain=page.getByRole('button',{name:'Capitana Mara'});
  if(await captain.getAttribute('aria-pressed')!=='true')await captain.tap();
  await page.getByRole('button',{name:'Interroga Vera'}).tap();
  assert.match(await page.locator('#status').innerText(),/Interroga Vera/);
  await page.getByRole('button',{name:'Tecnico Neri'}).tap();
  await page.getByRole('heading',{name:'Non autorizzato'}).waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(),/Interroga Vera|F4-PRIVATO/);
  await open('tablet','finale');
  assert.equal(await page.locator('#status').innerText(),'');
 });
 await test('errore di caricamento fixture riservata: fallback neutro e nav pubblica',async()=>{
  const cold=await ctx.newPage(),errors=[];
  try{
   cold.on('pageerror',err=>errors.push(err.message));
   await cold.route('**/personal.js', route=>route.abort('failed'));
   await cold.goto(base+'#phone/messaggi');
   await cold.getByRole('heading',{name:'Contenuto non disponibile'}).waitFor();
   assert.equal(await cold.locator('h1').innerText(),'Messaggi e obiettivi');
   assert.doesNotMatch(await cold.locator('body').innerText(),/F4-PRIVATO/);
   await cold.locator('[data-device=tablet]').tap();
   await cold.locator('#view[data-screen="tablet/menu"]').waitFor();
   assert.deepEqual(errors,[]);
  }finally{await cold.close();}
 });
 const devtools=await ctx.newCDPSession(page);await devtools.send('Performance.enable');await devtools.send('HeapProfiler.enable');
 async function stats(){
  await devtools.send('HeapProfiler.collectGarbage');
  const metrics=Object.fromEntries((await devtools.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  const dom=await devtools.send('Memory.getDOMCounters');
  return {heap:metrics.JSHeapUsedSize,nodes:dom.nodes,listeners:dom.jsEventListeners,taskMs:1000*metrics.TaskDuration,liveElements:await page.evaluate(()=>document.querySelectorAll('*').length),counters:await page.evaluate(()=>window.__testCounters)};
 }
 await test('tenuta: 120 transizioni e 300 ms inattivi, metriche CDP',async()=>{
  await open('tablet','menu');await new Promise(r=>setTimeout(r,300));const start=await stats(),times=[];
  for(let i=0;i<120;i++){const t=performance.now();const [type,id]=routes[i%routes.length];await open(type,id);times.push(performance.now()-t);}
  await open('tablet','menu');const end=await stats();await new Promise(r=>setTimeout(r,300));const idle=await stats();
  times.sort((a,b)=>a-b);
  report.metrics.churn={start,end,idle,transitions:120,medianMs:Number(times[59].toFixed(2)),p95Ms:Number(times[113].toFixed(2)),taskDeltaMs:Number((end.taskMs-start.taskMs).toFixed(2)),idleTaskDeltaMs:Number((idle.taskMs-end.taskMs).toFixed(2)),heapDelta:end.heap-start.heap};
  assert.deepEqual(end.counters,start.counters,'listener o timer registrati durante la navigazione');
  assert.deepEqual(idle.counters,end.counters,'listener o timer registrati durante inattività');
  assert.equal(end.listeners,start.listeners); assert.equal(idle.listeners,end.listeners);
  assert.equal(end.liveElements,start.liveElements,'DOM collegato al rientro non equivalente');
  assert.equal(idle.liveElements,start.liveElements,'DOM collegato assestato non equivalente');
  assert(idle.nodes<=start.nodes+12,'DOM nativo non stabilizzato dopo la stessa attesa');
  assert(idle.heap<start.heap+2_000_000,'soglia diagnostica heap');
 });
 if(screenshots){
  await fs.mkdir(screenshots,{recursive:true});
  for(const [t,i,w,h,mode] of [['tablet','galassia',1024,768],['tablet','dungeon',1024,768],['tablet','evento',768,1024],['phone','scheda',360,800],['phone','combattimento',360,800],['phone','pausa',800,360,'errore'],['phone','riconnessione',320,640,'allineamento'],['tablet','finale',430,932]]){
   await page.setViewportSize({width:w,height:h});await open(t,i);
   if(mode)await page.locator('[data-action=session][data-value='+mode+']').tap();
   const fn=t+'-'+i+'.png';await page.screenshot({path:path.join(screenshots,fn),fullPage:true,animations:'disabled'});report.screenshots.push(fn);
  }
 }
 await ctx.close();
}catch(e){report.fail.push(['avvio/esecuzione browser',String(e)]);}
finally{await browser?.close();await new Promise(r=>server.close(r));}
assert.equal(sectorCells(1).length,81);
console.log(JSON.stringify({passed:report.pass.length,failed:report.fail.length,...report},null,2));
process.exitCode=report.fail.length?1:0;
