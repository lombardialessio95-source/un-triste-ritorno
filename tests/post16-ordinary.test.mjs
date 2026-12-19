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
test('POST-19 · ordinaria: 3 telefoni, doppio comando personale, spedizione interattiva e pausa reale',{timeout:150000},async()=>{
 const server=createServer(async(req,res)=>{
  try{const p=resolve(root,'.'+new URL(req.url,'http://127.0.0.1').pathname);if(!p.startsWith(root+sep))throw Error();
   res.setHeader('content-type',mime[extname(p)]??'application/octet-stream');
   if(p.endsWith('/network/post12-evidence.mjs'))return res.end(evidence);
   if(p.endsWith('/game/f5/post19-domain.mjs'))return res.end(`
    import {prepareGame as real,DOMAIN_VERSION} from './session-port.js';
    export {SessionMotor,DOMAIN_VERSION} from './session-port.js';
    import {genesisDomain} from '../../saves/persistent.js';
    export async function prepareGame(...args){
      const p=await real(...args),cp=p.checkpoint,snapshot=structuredClone(cp.domain.snapshot);
      snapshot.effects.dualFrom=0;
      return {...p,checkpoint:await genesisDomain(cp.campaignId,cp.players,DOMAIN_VERSION,snapshot)};
    }`);
   const body=await readFile(p);
   res.end(/\/ui\/game-(tablet|phone)\.js$/.test(p)?String(body).replace('../network/firebase-sdk.mjs','../network/post12-evidence.mjs').replace('../game/f5/session-port.js','../game/f5/post19-domain.mjs'):body);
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
  await hit(tablet,'Conferma salto');
  const second=phones[1].getByRole('button',{name:'Approva '+coord,exact:true});
  await second.waitFor();
  if(process.env.POST19_DUAL_SHOT)await phones[1].screenshot({path:process.env.POST19_DUAL_SHOT,fullPage:true});
  assert.equal(await phone.getByRole('group',{name:'Settori galattici'}).count(),0);
  assert.equal(await phone.getByRole('button',{name:'Approva '+coord,exact:true}).count(),0);
  assert.equal(await phones[2].getByRole('button',{name:'Approva '+coord,exact:true}).count(),0);
  assert.equal(await tablet.locator('#post19-launch').isHidden(),true,'no launch until the second decision');
  await second.click();
  const crew=tablet.locator('#post19-launch fieldset.expedition-launch');
  await crew.getByRole('button',{name:'Comandante / Medico',exact:true}).click();
  assert.equal(await crew.getByRole('button',{name:'Comandante / Medico',exact:true}).getAttribute('aria-pressed'),'true');
  await hit(tablet,'Invia e sbarca');
  const map=tablet.locator('#game-dungeon');
  await map.getByRole('region',{name:'Planimetria conosciuta'}).waitFor();
  await wait(async()=>await map.locator('svg title').filter({hasText:'Equipaggio: Comandante'}).count()===1,'captain on projected map');
  await hit(tablet,'Scegli Comandante / Medico dall’equipaggio');
  await wait(async()=>await map.locator('svg [aria-label="Spostati in stanza 2"]').isVisible(),'available neighboring room');
  if(process.env.POST16_ONLINE_SCREENSHOT)await tablet.screenshot({path:process.env.POST16_ONLINE_SCREENSHOT});
  const at=n=>wait(async()=>await map.locator('svg title').filter({hasText:new RegExp('^Stanza '+n+' · Equipaggio: Comandante')}).count()===1,'sbarco nella stanza '+n);
  await map.locator('svg [aria-label="Spostati in stanza 2"]').click();await at(2);
  assert.equal(await phone.getByRole('button',{name:'Entra nella stanza 3',exact:true}).count(),0);
  await hit(tablet,'Entra nella stanza 3');await at(3);
  await hit(tablet,'Raccogli risorsa');await hit(tablet,'Entra nella stanza 4');await at(4);
  await hit(tablet,'Attacca il nemico 1');
  await hit(tablet,'Attacca il nemico 1');
  for(const [action,n] of [['Entra nella stanza 3',3],['Entra nella stanza 2',2],['Torna all’ingresso',1]]){
   await hit(tablet,action);await at(n);
  }
  await hit(tablet,'Rientra sulla nave');
  await wait(async()=>await map.isHidden(),'captain returned to ship');
  for(const action of ['Termina attività di bordo','Intercetta trasmissione','Vai al rientro'])await hit(tablet,action);
  await hit(tablet,'Conferma fine turno');
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled(),'end-of-turn checkpoint');
  await phones[2].close();
  await wait(async()=>/in pausa/.test(await tablet.locator('#managed-phase').textContent()),'pause on lost terminal');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 }finally{
  await Promise.all([tabletBrowser?.close(),phoneBrowser?.close()]);
  await new Promise(ok=>server.close(ok));
 }
});
