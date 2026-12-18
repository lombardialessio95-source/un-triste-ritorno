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
 export async function openGame(...args){const result=await original(...args);globalThis.post12proof=result;return result;}
`;
test('POST-16 · ordinary tablet and 3 phones open the planet dungeon after authorized dispatch',{timeout:150000},async()=>{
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
  await tablet.locator('#begin-managed').click();await hit(tablet,'Inizia il primo turno');
  for(const p of phones.slice(1)) await hit(p,'Non chiedere ammutinamento');
  const coord=await tablet.evaluate(async()=>{
   const db=await new Promise((ok,fail)=>{const r=indexedDB.open('utr-f0-e-a-local-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
   try{
    const rows=await new Promise((ok,fail)=>{const r=db.transaction('authority').objectStore('authority').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
    const {campaign,galaxy:g}=JSON.parse(rows[0].proof).domain.snapshot;
    if(campaign.crewFormat!=='reduced-v1'||campaign.slots.length!==3)throw Error('Incorrect reduced crew persisted');
    return Object.keys(g.locations).find(c=>g.locations[c]==='planet'&&!g.visited.includes(c));
   }finally{db.close();}
  });
  assert.match(coord,/^[1-9]{3}$/);
  await hit(tablet,'Settore '+coord[0]);await hit(tablet,coord+' · candidata');
  assert.equal(await tablet.getByRole('button',{name:'Conferma salto'}).count(),0);
  if(coord[0]!=='1')await hit(phone,'Settore '+coord[0]);
  await hit(phone,coord+' · candidata');await hit(phone,'Conferma rotta');
  const crew=phone.locator('fieldset.expedition-launch');
  await crew.getByRole('button',{name:'Comandante / Medico',exact:true}).click();
  assert.equal(await crew.getByRole('button',{name:'Comandante / Medico',exact:true}).getAttribute('aria-pressed'),'true');
  await crew.getByRole('button',{name:'Invia e sbarca',exact:true}).click();
  const map=tablet.locator('#game-dungeon');
  await map.getByRole('region',{name:'Planimetria conosciuta'}).waitFor();
  await wait(async()=>await map.locator('svg title').filter({hasText:'Equipaggio: Comandante'}).count()===1,'captain on projected map');
  if(process.env.POST16_ONLINE_SCREENSHOT)await tablet.screenshot({path:process.env.POST16_ONLINE_SCREENSHOT});
  await hit(phone,'Entra nella stanza 2');await hit(phone,'Entra nella stanza 3');
  await hit(phone,'Raccogli carburante');await hit(phone,'Entra nella stanza 4');
  await hit(phone,'Attacca il nemico 1 · 30 PV');await hit(phone,'Attacca il nemico 1 · 10 PV');
  for(const action of ['Entra nella stanza 3','Entra nella stanza 2','Torna all’ingresso','Rientra sulla nave'])await hit(phone,action);
  await wait(async()=>await map.isHidden(),'captain returned to ship');
  for(const action of ['Termina attività di bordo','Intercetta trasmissione','Vai al rientro'])await hit(tablet,action);
  await hit(phone,'Conferma fine turno');
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled(),'end-of-turn checkpoint');
  await phones[2].close();
  await wait(async()=>/in pausa/.test(await tablet.locator('#managed-phase').textContent()),'pause on lost terminal');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{
  await Promise.all([tabletBrowser?.close(),phoneBrowser?.close()]);
  await new Promise(ok=>server.close(ok));
 }
});
