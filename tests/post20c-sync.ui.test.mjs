import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css'};
const evidence=`
 import {openGame as original} from './firebase-sdk.mjs';
 export async function openGame(...args){
  const transport=await original(...args);
  let hold=false, queued=[], dropAck=false, ackWrites=0;
  globalThis.testPhoneDelivery={
   delay(){hold=true;},
   release(){hold=false;for(const cb of queued.splice(0))cb();},
   queued(){return queued.length;},
   dropNextAck(){dropAck=true;ackWrites=0;},
   ackWrites(){return ackWrites;}
  };
  return {...transport,write(path,value){
   if(path.endsWith('/gameAcks/'+transport.uid)){
    ackWrites++;
    if(dropAck){dropAck=false;return Promise.reject(Error('Simulated lost ACK request'));}
   }
   return transport.write(path,value);
  },subscribe(path,value,fail){
   return transport.subscribe(path,v=>{
    if(hold&&path.endsWith('/gamePrivate/'+transport.uid))queued.push(()=>value(v));
    else value(v);
   },fail);
  }};
 }
`;
test('POST-20-C · real tablet and 3 phones retain authorized screen during delayed private frame and pause on true disconnect',{timeout:150000},async()=>{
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
  await tc.addInitScript(()=>{const original=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=x=>x instanceof Uint32Array&&x.length===1?(x[0]=9,x):original(x);});
  tablet=await tc.newPage();const phone=await pc.newPage();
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
  const ready=p=>p.locator('#surface').getAttribute('data-ready').then(v=>v==='true');
  await tablet.locator('#begin-managed').click();
  await wait(async()=> (await Promise.all(phones.map(ready))).every(Boolean),'initial phones ready');
  await phone.evaluate(()=>{
   window.testPhoneDelivery.delay();
   window.testPhoneDelivery.dropNextAck();
   window.initialStats=[...document.querySelectorAll('#surface h2')].find(x=>x.textContent==='Scheda personaggio');
   window.pauseHeadlines=0;
   new MutationObserver(()=>{
    if(document.querySelector('#surface').textContent.includes('Attendi che la partita sia pronta'))
     window.pauseHeadlines++;
   }).observe(document.querySelector('#surface'),{childList:true,subtree:true});
  });
  await hit(tablet,'Inizia il primo turno');
  await wait(async()=>await phone.locator('#surface').getAttribute('data-sync')==='updating'&&await phone.evaluate(()=>window.testPhoneDelivery.queued()>0),'public/private skew presented as an update');
  assert.ok(await phone.evaluate(()=>window.initialStats?.isConnected),'same mounted, previously authorized character node');
  assert.equal(await phone.evaluate(()=>document.querySelector('#extra').dataset.syncLock==='true'),true);
  assert.equal(await phone.evaluate(()=>window.pauseHeadlines),0);
  assert.equal(await tablet.getByRole('heading',{name:'Partita sospesa',exact:true}).isVisible(),false);
  await phone.waitForTimeout(750);
  assert.ok(await phone.evaluate(()=>window.initialStats?.isConnected),'authorized card is retained for slow delivery');
  await phone.evaluate(()=>window.testPhoneDelivery.release());
  await wait(()=>ready(phone),'private frame applied and lost ACK retried, command gate reopened');
  assert.equal(await phone.evaluate(()=>window.testPhoneDelivery.ackWrites()),2);
  assert.equal(await phone.evaluate(()=>document.querySelector('#extra').dataset.syncLock==='true'),false);
  assert.equal(await phone.evaluate(()=>window.pauseHeadlines),0);
  await phones[2].evaluate(()=>document.dispatchEvent(new Event('freeze')));
  await wait(async()=>/in pausa/.test(await tablet.locator('#managed-phase').textContent()),'actual presence drop paused the tablet');
  await wait(async()=>await phone.locator('#surface').getAttribute('data-sync')==='paused','actual pause gated phone');
  assert.equal(await phone.getByRole('heading',{name:'Scheda personaggio',exact:true}).count(),0);
  await phones[2].locator('#retry').click();
  await wait(async()=> (await Promise.all(phones.map(ready))).every(Boolean),'fresh agreement after presence return');
  assert.equal(await phone.getByRole('heading',{name:'Scheda personaggio',exact:true}).count(),1);
  console.log('Verified 750 ms projection skew with stable character DOM and no false pause; simulated terminal suspension removed real presence and erased stale private DOM; resumption required fresh sync.');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{
  await Promise.all([tabletBrowser?.close(),phoneBrowser?.close()]);
  await new Promise(ok=>server.close(ok));
 }
});
