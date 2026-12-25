import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist');
const mime={'.svg':'image/svg+xml','.webp':'image/webp','.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
const evidence=`
 import {openGame as original} from './firebase-sdk.mjs';
 export async function openGame(...args){const result=await original(...args);globalThis.post12proof=result;return result;}
`;
for(const scenario of [{seed:1,coord:'111',title:'Il debito alieno',intro:/nove dopo cinque turni/},{seed:2,coord:'112',title:'Un carico alla deriva',intro:/container di rifornimenti/}])
test('POST-20 · schermata stabile: '+scenario.title,{timeout:150000},async()=>{
 const server=createServer(async(req,res)=>{
  try{const p=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(p)]??'application/octet-stream');
   if(p.endsWith('/network/post12-evidence.mjs'))return res.end(evidence);
   const body=await readFile(p);
   res.end(/\/ui\/game-(tablet|phone)\.js$/.test(p)?String(body).replace('../network/firebase-sdk.mjs','../network/post12-evidence.mjs'):body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 const options=process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{};
 const errors=[],external=[];
 let tabletBrowser,phoneBrowser,tablet;
 const wait=async(fn,label)=>{const end=Date.now()+15000;while(!await fn().catch(()=>false)){
  if(Date.now()>end)throw Error(label+' '+JSON.stringify(errors)+' '+(await tablet?.locator('body').innerText()).slice(0,1200));
  await new Promise(r=>setTimeout(r,80));
 }};
 const hit=async(page,name)=>page.getByRole('button',{name,exact:true}).click({timeout:12000}).catch(async e=>{throw Error(name+': '+(await page.locator('body').innerText()).slice(0,2000),{cause:e});});
 try{
  [tabletBrowser,phoneBrowser]=await Promise.all([chromium.launch(options),chromium.launch(options)]);
  async function context(browser,viewport){
   const c=await browser.newContext({serviceWorkers:'block',viewport});
   const local=url=>new URL(url).hostname==='127.0.0.1'&&[String(server.address().port),'9000','9099'].includes(new URL(url).port);
   await c.route('**/*',r=>local(r.request().url())?r.continue():(external.push(new URL(r.request().url()).origin),r.abort()));
   await c.routeWebSocket(/.*/,w=>local(w.url())?w.connectToServer():(external.push(new URL(w.url()).origin),w.close()));
   await c.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:undefined});Object.defineProperty(navigator,'clipboard',{value:undefined});});
   return c;
  }
  const tc=await context(tabletBrowser,{width:1250,height:850}),pc=await context(phoneBrowser,{width:390,height:844});
  await tc.addInitScript(seed=>{const original=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=x=>x instanceof Uint32Array&&x.length===1?(x[0]=seed,x):original(x);},scenario.seed);
  tablet=await tc.newPage();tablet.on('dialog',d=>d.accept());const phone=await pc.newPage();
  for(const p of [tablet,phone]){p.setDefaultTimeout(7500);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});}

  await tablet.goto(origin+'/game-tablet.html');await tablet.locator('#choose-new').click();
  await tablet.locator('#campaign-name').fill('Spedizione ordinaria');
  await tablet.locator('#new-campaign').click();await tablet.locator('#new-campaign').click();
  const names=['Ada','Bruno','Carla'];
  for(const [i,n] of names.entries()) await tablet.locator('#player-name-'+(i+1)).fill(n);
  await tablet.locator('#new-campaign').click();await tablet.locator('#new-campaign').click();
  await tablet.locator('#share-invite').click();await tablet.locator('#invite-link').waitFor();
  const link=await tablet.locator('#invite-link').inputValue();
  const phones=[phone,...await Promise.all([1,2].map(async()=>await (await context(phoneBrowser,{width:390,height:844})).newPage()))];
  for(const [i,p] of phones.entries()){
   await p.goto(link);await p.locator('#phone-seat').selectOption({label:names[i]});await p.locator('#join').click();await hit(tablet,'Conferma '+names[i]);
  }
  await tablet.locator('#begin-managed').click();await hit(tablet,'Inizia il primo turno');
  // F01: no opening mutiny on the first turn.
  for(const p of phones.slice(1)) assert.equal(await p.getByRole('button',{name:'Non chiedere ammutinamento',exact:true}).count(),0);
  const coord=scenario.coord;
  await hit(tablet,'Settore '+coord[0]);await hit(tablet,coord+' · candidata');
  await hit(tablet,'Conferma salto');
  const title=tablet.locator('#post20-event-title');
  await title.filter({hasText:scenario.title}).waitFor();
  await tablet.locator('#post17-event-art').waitFor();
  await wait(async()=>await tablet.locator('#post17-event-art').evaluate(el=>el.complete&&el.naturalWidth>0),'event art loaded');
  assert.match(await tablet.locator('#post20-event-intro').innerText(),scenario.intro);
  const proceed=tablet.getByRole('button',{name:scenario.seed===2?'OK':'Prosegui',exact:true});
  if(scenario.seed===1){
   assert.equal(await proceed.count(),0);
   await tablet.locator('#post20-event-instruction').waitFor();
   const advice=phones[1].getByRole('button',{name:'Suggerisci: Rinuncia',exact:true}).first();
   await advice.waitFor();
   const guide=phones[1].locator('.f5-event-guide');
   assert.match(await guide.innerText(),/consiglio/);
   assert.match(await guide.innerText(),/nove dopo cinque turni/);
   assert.equal(await phones[2].locator('.f5-event-guide').count(),0);
   assert.equal(await tablet.locator('.flight-path [aria-current=step]').textContent(),'Arrivo');
   await advice.click();
   assert.equal(await proceed.count(),0);
   await phones[0].getByRole('button',{name:'Rinuncia',exact:true}).first().click();
  }
  await proceed.waitFor();
  if(scenario.seed===2){
   const alert=tablet.locator('[data-event-alert="positive"]');
   await alert.getByText(/Evento favorevole/).waitFor();
   assert.match(await alert.innerText(),/\d+ → \d+/);
   const sound=alert.getByRole('button',{name:'Disattiva suoni evento'});
   await sound.click();
   assert.equal(await alert.getByRole('button',{name:'Attiva suoni evento'}).getAttribute('aria-pressed'),'false');
  }
  await tablet.locator('#post20-event-result').waitFor();
  // Observe after automatic-control delay: result must still be readable.
  await new Promise(r=>setTimeout(r,1400));
  assert.equal(await title.isVisible(),true);
  assert.equal(await proceed.isEnabled(),true);
  if(process.env.POST20_EVENT_SHOTS)await tablet.screenshot({path:process.env.POST20_EVENT_SHOTS+'/evento-'+scenario.seed+'.png',type:'png'});
  await proceed.click();
  await hit(tablet,'Termina attività di bordo');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{
  await Promise.all([tabletBrowser?.close(),phoneBrowser?.close()]);
  await new Promise(ok=>server.close(ok));
 }
});
