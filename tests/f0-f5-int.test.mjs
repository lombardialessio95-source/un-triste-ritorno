import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {createCampaign,downloadCampaign} from './post-a-helpers.mjs';
// Only the test server wraps the tablet SDK. Phone, Auth, DB, Rules and IDB are real.
const faultAdapter=`
import {openGame as original} from './firebase-sdk.mjs';
export async function openGame(role,active){
 const t=await original(role,active);
 globalThis.f6={next:null,dropRead:false,faults:[],tablet:t,holdInbox:false};
 return {...t,update:async(path,values)=>{
  const f=globalThis.f6,mode=f.next;
  if(!values.gamePublic||!mode||(mode==='receipt'&&!Object.keys(values).some(k=>k.startsWith('gameReceipts/'))))return t.update(path,values);
  f.next=null;f.faults.push(mode);
  if(mode==='disconnect')t.connection(false);
  if(!['before','disconnect'].includes(mode))await t.update(path,values);
  f.dropRead=true;
  throw Error('Test: injected missing write confirmation');
 },readServer:async(path,signal)=>{
  while(globalThis.f6.holdInbox&&path.endsWith('/gameInbox')&&!signal?.aborted)await new Promise(r=>setTimeout(r,20));
  if(globalThis.f6.dropRead&&path.endsWith('/gamePublic')){
   globalThis.f6.dropRead=false;throw Error('Test: injected first readback loss');
  }
  return t.readServer(path,signal);
 }};
}
`;
const slowPhoneAdapter=`
import {openGame as original} from './firebase-sdk.mjs';
export async function openGame(role,active){
 const t=await original(role,active);
 globalThis.postBCPhone={ack:null};
 return {...t,write:async(path,value)=>{
  if(path.includes('/gameAcks/')){
   while(globalThis.postBCPhone.ack&&value!==globalThis.postBCPhone.ack)await new Promise(r=>setTimeout(r,20));
  }
  return t.write(path,value);
 }};
}
`;
const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
test('POST-B-C: Chromium tablet and three phones; slow view ACK, simultaneous votes and F6 recovery',{timeout:180000},async()=>{
 const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!path.startsWith(root+sep))return res.writeHead(403).end();const name=path.slice(root.length);
    const body=name==='/network/f6-test-transport.mjs'?faultAdapter:name==='/network/postbc-slow-phone.mjs'?slowPhoneAdapter
      :name==='/ui/game-phone.js'?(await readFile(path,'utf8')).replace('../network/firebase-sdk.mjs','../network/postbc-slow-phone.mjs')
      :name==='/ui/game-tablet.js'?(await readFile(path,'utf8')).replace('../network/firebase-sdk.mjs','../network/f6-test-transport.mjs'):await readFile(path);
    res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'}).end(body);}catch{res.writeHead(404).end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});}
 catch(e){await new Promise(ok=>server.close(ok));throw e;}
 const contexts=[],errors=[];
 const localURL=url=>{const u=new URL(url);return u.hostname==='127.0.0.1'&&[String(server.address().port),'9000','9099'].includes(u.port);};
 const page=async(path,viewport)=>{
  const c=await browser.newContext({viewport,acceptDownloads:true,serviceWorkers:'block'});contexts.push(c);
  // Explicitly isolate all page traffic from public Firebase or other hosts.
  await c.route('**/*',r=>localURL(r.request().url())?r.continue():r.abort());
  await c.routeWebSocket(/.*/,w=>{if(localURL(w.url()))w.connectToServer();else w.close();});
  const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+path);return p;};
 const wait=async(fn,label)=>{const deadline=Date.now()+20000;while(!await fn()){if(Date.now()>deadline)throw Error('Timeout: '+label+'; '+JSON.stringify(errors));await new Promise(ok=>setTimeout(ok,100));}};
 const hit=async(p,label)=>{const b=p.getByRole('button',{name:label,exact:true});await b.click({timeout:20000});};
 const tablet=await page('/game-tablet.html',{width:1280,height:800});
 const phones=await Promise.all(Array.from({length:3},()=>page('/game-phone.html',{width:390,height:844})));
 try{
  const names=['Alfa','Beta','Gamma'];
  await createCampaign(tablet,'Ritorno di prova',names);
  const tContext=tablet.context();
  await tablet.evaluate(()=>{Object.defineProperty(navigator,'share',{value:undefined,configurable:true});Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});});
  await tContext.addInitScript(()=>{Object.defineProperty(navigator,'share',{value:undefined,configurable:true});Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});});
  const getLink=async()=>{await tablet.locator('#share-invite').click();await tablet.locator('#invite-link').waitFor();return tablet.locator('#invite-link').inputValue();};
  const link=await getLink(),key=new URL(link).hash.slice(8);
  const getRoom=async()=> (await tablet.evaluate(k=>f6.tablet.readServer('campaignInvites/'+k+'/entry'),key))?.room;
  let room=await getRoom();assert.match(room,/^[A-F0-9]{16}$/);
  const initial=JSON.parse(await readFile(await downloadCampaign(tablet),'utf8')),campaign=initial.campaignId,seats=initial.players.map(p=>p.playerId);
  async function associate(p,i,approve){
   const label=names[i];
   // A real navigation also invalidates the previous room's listeners.
   await p.goto('about:blank');await p.goto(link);
   await p.locator('#phone-seat').selectOption({label});await p.locator('#join').click();
   if(approve)await tablet.getByRole('button',{name:(approve==='replace'?'Sostituisci telefono di ':'Conferma ')+label,exact:true}).click();
   await wait(async()=>await p.locator('#surface').isVisible(),'binding '+label);
  }
  for(let i=0;i<3;i++)await associate(phones[i],i,true);
  await tablet.locator('#begin-managed').click();
  const retryPublication=async(reconnect=false)=>{
   await wait(async()=>/La partita è ferma/.test(await tablet.locator('#game-sync-alert').textContent()),'gameplay publication frozen');
   if(reconnect)await tablet.evaluate(()=>f6.tablet.connection(true));
   await tablet.locator('#retry-managed').click();
  };
  await wait(async()=>await tablet.getByRole('button',{name:'Inizia il primo turno',exact:true}).isEnabled().catch(()=>false),'initial gameplay projection confirmed');
  await tablet.evaluate(()=>{f6.next='disconnect';});
  await hit(tablet,'Inizia il primo turno');
  await retryPublication(true);
  await wait(async()=>await phones[2].locator('#surface').getAttribute('data-ready')==='true','third phone restored before delayed view');
  // The phone is still connected and generation-aligned; only its
  // acknowledgement of each fresh gameplay view is intentionally late.
  const before=await phones[2].locator('#surface').getAttribute('data-stamp');
  assert.ok(before);
  await phones[2].evaluate(stamp=>{postBCPhone.ack=stamp;},before);
  await hit(tablet,'Vai all’ammutinamento');
  await wait(async()=>await phones[2].locator('#surface').getAttribute('data-ready')==='false','third phone delayed ACK');
  await hit(tablet,'Apri la consultazione');
  assert.equal(await phones[2].locator('#surface').getAttribute('data-ready'),'false');
  await phones[2].evaluate(()=>{postBCPhone.ack=null;});
  const noVote='Non chiedere ammutinamento';
  await wait(async()=>(await Promise.all(phones.slice(1).map(p=>p.getByRole('button',{name:noVote,exact:true}).isEnabled().catch(()=>false)))).every(Boolean),'both voters ready');
  const stamp=await phones[1].locator('#surface').getAttribute('data-stamp');
  assert.equal(await phones[2].locator('#surface').getAttribute('data-stamp'),stamp);
  // Pause only the host's read of the inbox so both normal phone writes
  // reach Firebase against the same projection before either is applied.
  await tablet.evaluate(()=>{f6.holdInbox=true;});
  try{
   await Promise.all(phones.slice(1).map(p=>hit(p,noVote)));
   const count=async()=>await tablet.evaluate(async({room,stamp})=>{
    const inbox=await f6.tablet.readServer('rooms/'+room+'/gameInbox');
    return Object.values(inbox??{}).flatMap(Object.values).filter(x=>x.stamp===stamp&&JSON.parse(x.payload).id==='request:no').length;
   },{room,stamp});
   await wait(async()=>await count()===2,'two votes queued on same stamp');
  }finally{await tablet.evaluate(()=>{f6.holdInbox=false;});}
  await wait(async()=>(await Promise.all(phones.slice(1).map(p=>p.locator('#status').textContent()))).every(s=>s==='Scelta confermata.'),'both original votes confirmed without reentry');
  await hit(tablet,'Consolida esito');await hit(tablet,'Prosegui: Procedure di bordo');
  // Keep deterministic destination kind (merchant), but avoid the hidden winner
  // by using the trusted consolidated tablet archive solely in the test.
  const coord=await tablet.evaluate(async()=>{
   const db=await new Promise((ok,fail)=>{const r=indexedDB.open('utr-f0-e-a-local-v1',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});
   const rows=await new Promise((ok,fail)=>{const r=db.transaction('authority').objectStore('authority').getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error);});db.close();
   const cp=JSON.parse(rows[0].proof);const g=cp.domain.snapshot.galaxy;
   return Object.keys(g.locations).find(c=>g.locations[c]==='merchant'&&c!==g.current);
  });
  await wait(async()=>await phones[0].locator('#surface').getAttribute('data-ready')==='true'&&await phones[0].getByLabel('Coordinata',{exact:true}).isVisible().catch(()=>false),'commander route view');
  const route=phones[0].getByLabel('Coordinata',{exact:true});
  assert.match(coord,/^[1-9]{3}$/);
  await wait(async()=>{if(await route.inputValue().catch(()=>null)===coord)return true;await route.fill(coord,{timeout:1000}).catch(()=>{});return false;},'typed destination registered');
  // A new draw must retain the typed destination.
  await phones[0].locator('#retry').click();
  await wait(async()=>await phones[0].locator('#surface').getAttribute('data-ready')==='true','route view realigned');
  assert.equal(await route.inputValue(),coord);
  await tablet.evaluate(()=>{f6.next='receipt';});
  await hit(phones[0],'Proponi rotta');
  await retryPublication();
  await wait(async()=>await phones[0].locator('#status').textContent()==='Scelta confermata.','route accepted');
  await hit(tablet,'Vai alle attività di bordo');
  await hit(tablet,'Termina attività di bordo');
  await hit(tablet,'Intercetta trasmissione');await hit(tablet,'Vai al rientro');await hit(tablet,'Prosegui: Rientro');
  await hit(phones[0],'Conferma fine turno');
  await hit(tablet,'Prosegui: Penalità dello specchio');await hit(tablet,'Prosegui: Debito alieno');await hit(tablet,'Prosegui: Recupero del carburante');await hit(tablet,'Verifica condizioni finali');await hit(tablet,'Prosegui: Scadenze');
  await wait(async()=>await tablet.getByRole('button',{name:'Consolida il turno',exact:true}).isEnabled().catch(()=>false),'ready for durable boundary');
  await tablet.evaluate(()=>{f6.next='after';});
  await hit(tablet,'Consolida il turno');
  await retryPublication();
  assert.deepEqual(await tablet.evaluate(()=>f6.faults),['disconnect','receipt','after']);
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled().catch(()=>false),'saved boundary');
  const backup=JSON.parse(await readFile(await downloadCampaign(tablet),'utf8'));assert.equal(backup.schema,4);assert.equal(backup.generation,1);assert.equal(backup.domain.snapshot.campaign.ship.fuel,9);
  assert.equal(backup.campaignId,campaign);assert.equal(backup.domain.snapshot.campaignLabel.name,'Ritorno di prova');
  // A fresh authenticated identity replaces a departed phone. No other client's
  // view or host-only action is delivered through that terminal.
  await phones[2].close();await wait(async()=>(await tablet.locator('#managed-phase').textContent()).includes('in pausa'),'presence pause');
  const replacement=await page('/game-phone.html',{width:390,height:844});await associate(replacement,2,'replace');
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled().catch(()=>false),'replacement realignment');
  assert.doesNotMatch(await replacement.locator('body').innerText(),/Obiettivo riservato.*Alfa/);
  await tablet.reload();await tablet.locator('#choose-resume').click();await tablet.getByRole('radio',{name:/Ritorno di prova/}).check();await tablet.locator('#open-campaign').click();
  await wait(async()=>await tablet.locator('#export-backup').isEnabled(),'cold restore');
  const restored=JSON.parse(await readFile(await downloadCampaign(tablet),'utf8'));assert.deepEqual(restored,backup);
  // Import the exported archive explicitly, preserve the same tablet identity,
  // and reopen a fresh remote room with the original player IDs.
  const previousRoom=room;await tablet.reload();
  tablet.on('dialog',d=>d.accept());
  await tablet.locator('#choose-import').click();
  await tablet.locator('#backup-file').setInputFiles({name:'campaign.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await tablet.locator('#import-backup').click();
  assert.equal(await getLink(),link);
  room=await getRoom();assert.notEqual(room,previousRoom);
  const resumed=[phones[0],phones[1],replacement];
  for(let i=0;i<3;i++){await associate(resumed[i],i,false);}
  await tablet.locator('#begin-managed').click();
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled().catch(()=>false),'restored multiplayer boundary');
  // Contested transfer: two distinct present humans and a consolidated majority.
  await tablet.getByRole('heading',{name:'Gestisci equipaggio',exact:true}).waitFor({state:'visible'});
  await tablet.getByRole('combobox',{name:'Personaggio da affidare',exact:true}).selectOption('s1');
  await tablet.getByRole('combobox',{name:'A chi?',exact:true}).selectOption(seats[2]);
  await tablet.getByLabel('Qualcuno non è d’accordo: metti ai voti',{exact:true}).check();
  await hit(tablet,'Assegna il personaggio in modo definitivo');
  await tablet.getByText('Proposta in votazione:',{exact:false}).waitFor({state:'visible'});
  for(const p of resumed.slice(0,2)){
   const b=p.getByRole('button',{name:'Amministrazione: Approva',exact:true});
   await b.click({timeout:20000});
   await wait(async()=>await p.locator('#surface').getAttribute('data-ready')==='true'&&await b.count()===0,'administrative vote confirmed');
   const stamp=await p.locator('#surface').getAttribute('data-stamp');
   await wait(async()=> (await Promise.all(resumed.map(x=>x.locator('#surface').getAttribute('data-stamp')))).every(x=>x===stamp),'all projections aligned');
  }
  await hit(tablet,'Verifica la maggioranza amministrativa');
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled().catch(()=>false),'administration saved');
  const adminBackup=JSON.parse(await readFile(await downloadCampaign(tablet),'utf8'));
  assert.equal(adminBackup.generation,2);assert.equal(adminBackup.domain.snapshot.campaign.slots.find(s=>s.id==='s1').holder,seats[2]);
  assert.deepEqual(adminBackup.domain.snapshot.galaxy,backup.domain.snapshot.galaxy);
  // Explicit last-resort recovery: no phase or turn seen only in RAM is retained.
  await tablet.evaluate(()=>{f6.next='before';});
  await hit(tablet,'Apri il turno seguente');
  await wait(async()=>await tablet.locator('#restore-managed').isVisible(),'explicit stored fallback offered');
  await hit(tablet,'Riprendi dall’ultimo salvataggio');
  assert.equal(await getLink(),link);assert.notEqual(await getRoom(),room);
  assert.deepEqual(JSON.parse(await readFile(await downloadCampaign(tablet),'utf8')),adminBackup);
  assert.deepEqual(errors,[]);
 }catch(e){
  console.log('F0-F5 test diagnostic',JSON.stringify({tabletPhase:await tablet.locator('#managed-phase').textContent().catch(()=>null),sync:await tablet.locator('#game-sync-alert').textContent().catch(()=>null),tabletStatus:await tablet.locator('#campaign-status').textContent().catch(()=>null),admin:await tablet.locator('#game-admin').innerText().catch(()=>null),phoneStatus:await Promise.all(phones.map(p=>p.locator('#status').textContent().catch(()=>null))),errors}));
  throw e;
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});
