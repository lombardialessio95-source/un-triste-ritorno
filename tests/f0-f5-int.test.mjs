import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
// Only the test server wraps the tablet SDK. Phone, Auth, DB, Rules and IDB are real.
const faultAdapter=`
import {openGame as original} from './firebase-sdk.mjs';
export async function openGame(role,active){
 const t=await original(role,active);
 globalThis.f6={next:null,dropRead:false,faults:[],tablet:t};
 return {...t,update:async(path,values)=>{
  const f=globalThis.f6,mode=f.next;
  if(!values.gamePublic||!mode||(mode==='receipt'&&!Object.keys(values).some(k=>k.startsWith('gameReceipts/'))))return t.update(path,values);
  f.next=null;f.faults.push(mode);
  if(mode==='disconnect')t.connection(false);
  if(!['before','disconnect'].includes(mode))await t.update(path,values);
  f.dropRead=true;
  throw Error('Test: injected missing write confirmation');
 },readServer:async(path,signal)=>{
  if(globalThis.f6.dropRead&&path.endsWith('/gamePublic')){
   globalThis.f6.dropRead=false;throw Error('Test: injected first readback loss');
  }
  return t.readServer(path,signal);
 }};
}
`;
const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
test('F6-C: real tablet and three phones, lost publication before and after commit, pause, replacement and durable backup',{timeout:180000},async()=>{
 const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!path.startsWith(root+sep))return res.writeHead(403).end();const name=path.slice(root.length);
    const body=name==='/network/f6-test-transport.mjs'?faultAdapter:name==='/ui/game-tablet.js'?(await readFile(path,'utf8')).replace('../network/firebase-sdk.mjs','../network/f6-test-transport.mjs'):await readFile(path);
    res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'}).end(body);}catch{res.writeHead(404).end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),contexts=[],errors=[];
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
  await tablet.locator('#names').fill('Alfa\nBeta\nGamma');
  await tablet.locator('#new-campaign').click();
  const codes=[];
  for(let i=0;i<3;i++){await tablet.locator('#code-dialog').waitFor({state:'visible'});const code=await tablet.locator('#personal-code').textContent();assert.match(code,/^[a-f0-9]{32}$/);codes.push(code);await tablet.locator('#code-delivered').click();}
  await tablet.locator('#start-room').click({timeout:20000});
  await wait(async()=>/^[A-F0-9]{16}$/.test(await tablet.locator('#managed-room').textContent()),'room');
  let room=await tablet.locator('#managed-room').textContent();const campaign=await tablet.locator('#campaign-id').inputValue(),seats=await tablet.locator('#stable-player option').evaluateAll(x=>x.map(o=>o.value));
  async function associate(p,i,label){
   await p.locator('#room').fill(room);await p.locator('#name').fill(label);await p.locator('#join').click();
   await wait(async()=>await tablet.locator('#pending-player option').evaluateAll((o,n)=>o.some(x=>x.textContent.startsWith(n+' (')),label),'join '+label);
   const uid=await tablet.locator('#pending-player option').evaluateAll((o,n)=>o.find(x=>x.textContent.startsWith(n+' (')).value,label);
   await tablet.locator('#pending-player').selectOption(uid);await tablet.locator('#stable-player').selectOption(seats[i]);await tablet.locator('#recovery-code').fill(codes[i]);await tablet.locator('#recover-seat').click();
   await wait(async()=>/Posto associato/.test(await p.locator('#status').textContent()),'binding '+label);
   return uid;
  }
  const uids=[];for(let i=0;i<3;i++)uids.push(await associate(phones[i],i,['Alfa','Beta','Gamma'][i]));
  assert.equal(new Set(uids).size,3);
  await tablet.locator('#begin-managed').click();
  const retryPublication=async(reconnect=false)=>{
   await wait(async()=>/Sincronizzazione sospesa/.test(await tablet.locator('#game-sync-alert').textContent()),'gameplay publication frozen');
   if(reconnect)await tablet.evaluate(()=>f6.tablet.connection(true));
   await tablet.locator('#retry-managed').click();
  };
  await wait(async()=>await tablet.getByRole('button',{name:'Inizia il primo turno',exact:true}).isEnabled().catch(()=>false),'initial gameplay projection confirmed');
  await tablet.evaluate(()=>{f6.next='disconnect';});
  await hit(tablet,'Inizia il primo turno');
  await retryPublication(true);
  await hit(tablet,'Vai all’ammutinamento');await hit(tablet,'Apri la consultazione');
  async function vote(p){
   for(let attempt=0;attempt<4;attempt++){
    const b=p.getByRole('button',{name:'Non chiedere ammutinamento',exact:true});
    await b.click({timeout:20000});
    await wait(async()=>await p.locator('#surface').getAttribute('data-ready')==='true','vote receipt and aligned view');
    if(await b.count()===0)return;
   }
   throw Error('Vote not consolidated');
  }
  await vote(phones[1]);
  const voted=await phones[1].locator('#surface').getAttribute('data-stamp');
  await wait(async()=>await phones[2].locator('#surface').getAttribute('data-stamp')===voted&&await phones[2].locator('#surface').getAttribute('data-ready')==='true','second voter fresh view');
  await vote(phones[2]);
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
  await wait(async()=>await phones[0].locator('#status').textContent()==='Esito: accepted','route accepted');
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
  const download=tablet.waitForEvent('download');await tablet.locator('#export-backup').click();const file=await (await download).path();const backup=JSON.parse(await readFile(file,'utf8'));assert.equal(backup.schema,4);assert.equal(backup.generation,1);assert.equal(backup.domain.snapshot.campaign.ship.fuel,9);
  assert.equal(backup.campaignId,campaign);
  // A fresh authenticated identity replaces a departed phone. No other client's
  // view or host-only action is delivered through that terminal.
  await phones[2].close();await wait(async()=>await tablet.locator('#managed-phase').textContent()==='suspended','presence pause');
  const replacement=await page('/game-phone.html',{width:390,height:844});await associate(replacement,2,'Gamma nuovo');
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled().catch(()=>false),'replacement realignment');
  assert.doesNotMatch(await replacement.locator('body').innerText(),/Obiettivo riservato.*Alfa/);
  await tablet.reload();await tablet.locator('#campaign-id').fill(campaign);await tablet.locator('#open-campaign').click();
  await wait(async()=>await tablet.locator('#export-backup').isEnabled(),'cold restore');
  const second=tablet.waitForEvent('download');await tablet.locator('#export-backup').click();const restored=JSON.parse(await readFile(await (await second).path(),'utf8'));assert.deepEqual(restored,backup);
  // Import the exported archive explicitly, preserve the same tablet identity,
  // and reopen a fresh remote room with the original player IDs.
  const previousRoom=room;await tablet.reload();
  tablet.on('dialog',d=>d.accept());
  await tablet.locator('#backup-file').setInputFiles({name:'campaign.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await tablet.locator('#import-backup').click();
  await wait(async()=>await tablet.locator('#start-room').isEnabled(),'backup import');
  await tablet.locator('#start-room').click();
  await wait(async()=>/^[A-F0-9]{16}$/.test(await tablet.locator('#managed-room').textContent()),'restored room');
  room=await tablet.locator('#managed-room').textContent();assert.notEqual(room,previousRoom);
  const resumed=[phones[0],phones[1],replacement];
  for(let i=0;i<3;i++){await resumed[i].reload();await associate(resumed[i],i,'Ripresa '+i);}
  await tablet.locator('#begin-managed').click();
  await wait(async()=>await tablet.getByRole('button',{name:'Apri il turno seguente',exact:true}).isEnabled().catch(()=>false),'restored multiplayer boundary');
  // Contested transfer: two distinct present humans and a consolidated majority.
  await tablet.getByRole('heading',{name:'Amministrazione equipaggio',exact:true}).waitFor({state:'visible'});
  await tablet.getByRole('combobox',{name:'Posto da trasferire',exact:true}).selectOption('s1');
  await tablet.getByRole('combobox',{name:'Nuovo controllante',exact:true}).selectOption(seats[2]);
  await tablet.getByLabel('Proposta contestata',{exact:true}).check();
  await hit(tablet,'Trasferisci definitivamente il posto');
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
  const third=tablet.waitForEvent('download');await tablet.locator('#export-backup').click();const adminBackup=JSON.parse(await readFile(await (await third).path(),'utf8'));
  assert.equal(adminBackup.generation,2);assert.equal(adminBackup.domain.snapshot.campaign.slots.find(s=>s.id==='s1').holder,seats[2]);
  assert.deepEqual(adminBackup.domain.snapshot.galaxy,backup.domain.snapshot.galaxy);
  // Explicit last-resort recovery: no phase or turn seen only in RAM is retained.
  await tablet.evaluate(()=>{f6.next='before';});
  await hit(tablet,'Apri il turno seguente');
  await wait(async()=>await tablet.locator('#restore-managed').isVisible(),'explicit stored fallback offered');
  await hit(tablet,'Riprendi dall’ultimo salvataggio');
  await wait(async()=>await tablet.locator('#start-room').isEnabled(),'last valid consolidated state reopened');
  assert.equal(await tablet.locator('#managed-room').textContent(),'');
  const fourth=tablet.waitForEvent('download');await tablet.locator('#export-backup').click();
  assert.deepEqual(JSON.parse(await readFile(await (await fourth).path(),'utf8')),adminBackup);
  assert.deepEqual(errors,[]);
 }catch(e){
  console.log('F0-F5 test diagnostic',JSON.stringify({tabletPhase:await tablet.locator('#managed-phase').textContent().catch(()=>null),sync:await tablet.locator('#game-sync-alert').textContent().catch(()=>null),tabletStatus:await tablet.locator('#campaign-status').textContent().catch(()=>null),admin:await tablet.locator('#game-admin').innerText().catch(()=>null),phoneStatus:await Promise.all(phones.map(p=>p.locator('#status').textContent().catch(()=>null))),errors}));
  throw e;
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});
