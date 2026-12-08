import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist'),mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
test('tablet plus three independent phone contexts: real gameplay, pause, replacement and backup',{timeout:180000},async()=>{
 const server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!path.startsWith(root+sep))return res.writeHead(403).end();res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'}).end(await readFile(path));}catch{res.writeHead(404).end();}});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch(),contexts=[],errors=[];
 const page=async(path,viewport)=>{const c=await browser.newContext({viewport,acceptDownloads:true});contexts.push(c);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+path);return p;};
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
  await hit(tablet,'Inizia il primo turno');await hit(tablet,'Vai all’ammutinamento');await hit(tablet,'Apri la consultazione');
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
  assert.match(coord,/^[1-9]{3}$/);await route.fill(coord);
  // A new draw must retain the typed destination.
  await phones[0].locator('#retry').click();
  await wait(async()=>await phones[0].locator('#surface').getAttribute('data-ready')==='true','route view realigned');
  assert.equal(await route.inputValue(),coord);
  await hit(phones[0],'Proponi rotta');
  await wait(async()=>await phones[0].locator('#status').textContent()==='Esito: accepted','route accepted');
  await hit(tablet,'Vai alle attività di bordo');
  await hit(tablet,'Termina attività di bordo');
  await hit(tablet,'Intercetta trasmissione');await hit(tablet,'Vai al rientro');await hit(tablet,'Prosegui: Rientro');
  await hit(phones[0],'Conferma fine turno');
  await hit(tablet,'Prosegui: Penalità dello specchio');await hit(tablet,'Prosegui: Debito alieno');await hit(tablet,'Prosegui: Recupero del carburante');await hit(tablet,'Verifica condizioni finali');await hit(tablet,'Prosegui: Scadenze');await hit(tablet,'Consolida il turno');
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
  assert.deepEqual(errors,[]);
 }catch(e){
  console.log('F0-F5 test diagnostic',JSON.stringify({tabletPhase:await tablet.locator('#managed-phase').textContent().catch(()=>null),tabletStatus:await tablet.locator('#campaign-status').textContent().catch(()=>null),admin:await tablet.locator('#game-admin').innerText().catch(()=>null),phoneStatus:await Promise.all(phones.map(p=>p.locator('#status').textContent().catch(()=>null))),errors}));
  throw e;
 }finally{await browser.close();await new Promise(ok=>server.close(ok));}
});
