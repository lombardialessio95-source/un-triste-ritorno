import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';
import {mkdir} from 'node:fs/promises';
import {serve} from './server.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
let browser,server,origin;
before(async()=>{({server,origin}=await serve());browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});console.log('Chromium', browser.version());});
after(async()=>{await browser?.close();server?.close()});
const path=process.env.DEMO_EVIDENCE;
async function lab(page,db){
  await page.goto(origin+'/lab.mjs');
  await page.evaluate(async db=>{
    const mod=await import('/lab.mjs');window.ReceiptView=mod.ReceiptView;window.ResumeLab=mod.ResumeLab;
    window.clock=100;window.codes={};window.lab=await ResumeLab.connect(db,{now:()=>clock,testOnly:true});
    window.post=async(id,uid='u-'+id)=>lab.recover(await lab.permit(uid,id,codes[id]));
    window.all=async(ids)=>{for(const id of ids)await post(id);for(const id of ids)lab.ack('u-'+id);return lab.resume();};
    window.mutate=async changes=>{const dbx=await new Promise((ok,no)=>{const a=indexedDB.open(db);a.onsuccess=()=>ok(a.result);a.onerror=()=>no(a.error);});
      try{await new Promise((ok,no)=>{const t=dbx.transaction('checkpoint','readwrite');const o=t.objectStore('checkpoint');
        for(const [k,v] of Object.entries(changes))o.put(v,k);
        t.oncomplete=ok;t.onerror=t.onabort=()=>no(t.error);});}finally{dbx.close();}};
  },db);
}
const ids=n=>Array.from({length:n},(_,i)=>'p'+(i+1));
for(const n of [3,12])test(n+' posti: sospensione RAM, scrittura reale, scheda chiusa, ripresa e nuovi terminali',async t=>{
  const c=await browser.newContext();try{
   const p=await c.newPage();await lab(p,'restart'+n);
   const datap=await p.evaluate(async people=>{
    const start=performance.now();await lab.create(people.length,(id,code)=>codes[id]=code);
    const createMs=performance.now()-start;
    const t0=performance.now(); const active=await all(people);const rebindInitialMs=performance.now()-t0;
    const scope=lab.scope('u-p1'),c1=lab.command(scope,'before');
    const t1=performance.now(); const saved=await lab.consolidate();const writeMs=performance.now()-t1;
    const c2=lab.command(scope,'unconsolidated');clock=2100;
    const before=lab.board();lab.disconnect('u-p1');clock=10000;
    const during=lab.board(),blocked=lab.command(scope,'during');
    const premature=lab.resume(),wrongAck=lab.ack('u-p2',scope);
    for(const id of people)lab.ack('u-'+id);
    const resumed=lab.resume(),after=lab.board();
    return {codes,scope,c1,c2,saved,before,during,after,blocked,premature,wrongAck,resumed,active,createMs,rebindInitialMs,writeMs};
   },ids(n));
   assert.equal(datap.active,true);assert.equal(datap.saved.effects,1);assert.equal(datap.after.effects,2);
   assert.equal(datap.during.phase,'paused');assert.equal(datap.after.epoch,datap.before.epoch);
   assert.equal(datap.during.remainingMs,58000);assert.equal(datap.after.remainingMs,58000);
   assert.equal(datap.c1,'committed');assert.equal(datap.c2,'committed');assert.notEqual(datap.blocked,'committed');
   assert.equal(datap.wrongAck,false);assert.equal(datap.premature,false);assert.equal(datap.resumed,true);
   await p.close();const q=await c.newPage();await lab(q,'restart'+n);
   const cold=await q.evaluate(async ({people,old,c})=>{
    codes=c;const t=performance.now(); const restored=await lab.restore();const restoreMs=performance.now()-t;
    const beforeProjection=lab.scope('u-p1');const t1=performance.now();
    const statuses=[];for(const id of people)statuses.push((await post(id)).status);
    const recoveryMs=performance.now()-t1;const unreal=lab.resume();
    const t2=performance.now();let acks=0;for(const id of people)if(lab.ack('u-'+id))acks++;
    const active=lab.resume();const barrierMs=performance.now()-t2;
    const stale=lab.command(old,'unconsolidated'),p1=lab.scope('u-p1');
    return {restored, active,unreal,beforeProjection,stale,valid:statuses.every(s=>s==='committed'),
      p1Own:p1.personal.objective==='obiettivo-demo-1',p1Holds:p1.characters.some(x=>x.title==='p2'),
      p1Others:JSON.stringify(p1).includes('obiettivo-demo-2'),state:lab.board(),restoreMs,recoveryMs,barrierMs,acks};
   },{people:ids(n),old:datap.scope,c:datap.codes});
   assert.equal(cold.restored.effects,1);assert.equal(cold.restored.fuel,11);
   assert.notEqual(cold.restored.epoch,datap.before.epoch);assert.equal(cold.beforeProjection,null);
   assert.ok(cold.p1Own&&cold.p1Holds&&!cold.p1Others&&cold.active&&cold.valid);
   assert.equal(cold.acks,n);assert.equal(cold.unreal,false);assert.notEqual(cold.stale,'committed');assert.equal(cold.state.effects,1);
   t.diagnostic(JSON.stringify({n,createMs:datap.createMs,writeMs:datap.writeMs,bytes:datap.saved.bytes,restoreMs:cold.restoreMs,recoveryMs:cold.recoveryMs,barrierMs:cold.barrierMs,associations:n,acknowledgements:n,local:true}));
  }finally{await c.close();}
});
test('IDB: copia corrotta, fallback, entrambe corrotte, backup esterno, schema incompatibile',async()=>{
 const c=await browser.newContext(),d=await browser.newContext();
 try{
  const p=await c.newPage();await lab(p,'damage');
  const data=await p.evaluate(async ()=>{
   await lab.create(3,(id,code)=>codes[id]=code);await all(['p1','p2','p3']);await lab.consolidate();
   const raw=await lab.exportBackup();lab.close();await mutate({'slot-1':'danneggiato'});
   lab=await ResumeLab.connect('damage');const fallback=await lab.restore();lab.close();
   await mutate({'slot-0':'danneggiato'});lab=await ResumeLab.connect('damage');let blocked;
   try{await lab.restore();}catch(e){blocked=e.code;}
   await lab.importBackup(raw,true);const imported=await lab.restore();lab.close();
   const {canonical,sha}=await import('/sav/schema.mjs');
   const wrapper=JSON.parse(raw),body=JSON.parse(wrapper.body);body.version=99;
   wrapper.body=canonical(body);wrapper.sha256=await sha(wrapper.body);
   // genuine IDB, controlled corruption/foreign-schema injection preserving digest
   await mutate({'slot-1':canonical(wrapper)});
   lab=await ResumeLab.connect('damage');let incompatible;
   try{await lab.importBackup(raw,true);}catch(e){incompatible=e.code;}
   return {fallback,blocked,imported,incompatible,raw};
  });
  assert.equal(data.fallback.storage,'fallback');assert.equal(data.fallback.turn,1);assert.equal(data.blocked,'no-valid-copy');
  assert.equal(data.incompatible,'version-on-device');assert.equal(data.imported.turn,2);
  const q=await d.newPage();await lab(q,'damage');
  assert.equal(await q.evaluate(async raw=>{await lab.importBackup(raw,true);return (await lab.restore()).turn;},data.raw),2);
 }finally{await c.close();await d.close();}
});
test('Contesa e ricevuta tardiva, esito di recupero e checkpoint incerti, retry dello stesso candidato',async()=>{
 const c=await browser.newContext();try{
  const p=await c.newPage();await lab(p,'contention');
  const r=await p.evaluate(async()=>{
    await lab.create(3,(id,code)=>codes[id]=code);await all(['p1','p2','p3']);
    const old=lab.scope('u-p1'),apply=lab.command(old,'r1');
    const view=new ReceiptView();view.enable(old);view.intend('r1');
    let delayed;const receipt=lab.receipt(old,'r1');
    const verify=view.verify(()=>new Promise(r=>delayed=r),s=>!!lab.scope(s.uid));lab.disconnect(old.uid);
    const [a,b]=await Promise.all([lab.permit('new-a','p1',codes.p1),lab.permit('new-b','p1',codes.p1)]);
    const statusA=lab.recover(a,{loseReply:true}).status;const statusB=lab.recover(b).status;
    const before=lab.resume();delayed(receipt);const stale=await verify;
    const retry=lab.recover(a).status;
    const next2=await lab.permit('new-b','p2',codes.p2);
    const stopped=lab.recover(next2,{uncertainBeforeCommit:true}).status;const before2=lab.resume();
    const again=lab.recover(next2).status;
    for(const uid of ['new-a','new-b','u-p3'])lab.ack(uid);
    const resumed=lab.resume();
    let write;try{await lab.consolidate('lost-ack');}catch(e){write=e.code;}
    const writeBlocked=lab.resume();const committed=await lab.consolidate();
    return {apply,statusA,statusB,before,stale,retry,stopped,before2,again,resumed,oldGone:!lab.scope(old.uid),write,writeBlocked,committed};
   });
   assert.deepEqual([r.apply,r.statusA,r.statusB,r.retry,r.stopped,r.again,r.write],['committed','uncertain','uncertain','committed','uncertain','committed','outcome-unknown']);
   assert.ok(r.resumed&&r.oldGone&&!r.before&&!r.before2&&!r.stale&&!r.writeBlocked);assert.equal(r.committed.effects,1);assert.equal(r.committed.answer,'already-committed');
 }finally{await c.close();}
});
test('174: superstiti dopo eliminazioni fittizie, non deroga per assenze',async()=>{
 const c=await browser.newContext();try{
 for(const [i,opt] of [{eliminated:['p2','p3']},{eliminated:['p3']},{absent:['p3']},{absent:['p4']}].entries()){
  const p=await c.newPage();await lab(p,'survivors'+i);
  const r=await p.evaluate(async ([i,opt])=>{
    await lab.create(i===3?4:3,(id,code)=>codes[id]=code,opt);
    const people=Object.keys(codes).filter(id=>!opt.absent?.includes(id));
    lab.close();lab=await ResumeLab.connect('survivors'+i);await lab.restore();
    const normal=await all(people);
    return {normal,people:lab.board().playerCount,expected:lab.board().expected};
  },[i,opt]);
  assert.equal(r.normal,i!==2);assert.equal(r.expected,[1,2,2,3][i]);assert.equal(r.people,[1,2,3,4][i]);
  await p.close();
 }
 }finally{await c.close();}
});
test('UI Chromium: creazione, download telefono riservato, chiusura scheda vera e ripresa',async()=>{
 const c=await browser.newContext({viewport:{width:360,height:800}});try{
 const requests=[],errors=[];c.on('request',r=>requests.push(new URL(r.url()).origin));
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.name));await p.goto(origin);
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('pronto'));await p.click('#create');
 await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('iniziale'));
 const download=p.waitForEvent('download');await p.click('#phones');const src=await (await download).path();
 const {readFile}=await import('node:fs/promises');const file=await readFile(src);
 await p.click('#all');await p.waitForFunction(()=>document.querySelector('#status').textContent.includes('3 terminali'));
 await p.click('#ackall');await p.click('#resume');await p.click('#action');await p.click('#save');
 await p.waitForFunction(()=>document.querySelector('#board').textContent.includes('Turno 2'));
 await p.click('#action');await p.close();
 const q=await c.newPage();q.on('pageerror',e=>errors.push(e.name));await q.goto(origin);
 await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('pronto'));await q.click('#restore');
 await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('nuova epoca'));
 await q.locator('#phonefile').setInputFiles({name:'demo.json',mimeType:'application/json',buffer:file});
 await q.click('#all');await q.waitForFunction(()=>document.querySelector('#status').textContent.includes('3 terminali'));
 await q.click('#ackall');await q.click('#resume');
 const view=await q.locator('#board').textContent();assert.match(view,/Turno 2 · active · azioni 1/);
 const body=await q.locator('body').innerText();assert.doesNotMatch(body,/[0-9a-f]{32}|obiettivo-demo/i);
 assert.ok(requests.every(o=>o===origin));assert.deepEqual(errors,[]);
 assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 if(path){await mkdir(path,{recursive:true});await q.screenshot({path:path+'/resume-mobile.png',fullPage:true});}
 }finally{await c.close();}
});
test('Due telefoni in parallelo su posti distinti: rivalidazione; interruzione della verifica',async()=>{
 const c=await browser.newContext();try{
  const p=await c.newPage();await lab(p,'parallel');
  const r=await p.evaluate(async()=>{
    await lab.create(3,(id,code)=>codes[id]=code);
    const [one,two]=await Promise.all([lab.permit('a','p1',codes.p1),lab.permit('b','p2',codes.p2)]);
    const x=lab.recover(one).status,y=lab.recover(two).status;
    const valid=lab.recover(await lab.permit('b','p2',codes.p2)).status;
    const pending=lab.permit('c','p3',codes.p3);
    lab.close();const interrupted=await pending;
    const now=await ResumeLab.connect('parallel');const fresh=await now.restore();
    return {x,y,valid,interrupted,paused:fresh.phase==='paused',count:fresh.playerCount,old:now.scope('a')};
  });
  assert.deepEqual(r,{x:'committed',y:'stale',valid:'committed',interrupted:null,paused:true,count:3,old:null});
 }finally{await c.close();}
});

test('Due schede sequenziate: inizializzazione concorrente e consegna dei codici solo al vincitore',async()=>{
 const c=await browser.newContext();
 try {
  const [a,b]=await Promise.all([c.newPage(),c.newPage()]);
  await Promise.all([lab(a,'init-race'),lab(b,'init-race')]);
  await a.evaluate(async()=>{
   lab.close();
   lab=await ResumeLab.connect('init-race',{testOnly:true,hook:stage=>stage==='after-create-base'
      ?new Promise(resolve=>window.release=resolve):undefined});
   window.outcome=lab.create(3,(id,code)=>codes[id]=code).then(()=>null,e=>e.code??e.message);
  });
  await a.waitForFunction(()=>!!window.release);
  await b.evaluate(()=>lab.create(3,(id,code)=>codes[id]=code));
  const verdict=await a.evaluate(async()=>{release();return [await outcome,Object.keys(codes).length,lab.board()];});
  assert.deepEqual(verdict,['stale',0,null]);
  assert.deepEqual(await b.evaluate(()=>[lab.board().generation,Object.keys(codes).length]),[1,3]);
 } finally {await c.close();}
});

test('Import concorrente: rifiuta l’intento costruito sul vecchio archivio',async()=>{
 const c=await browser.newContext();
 try {
  const [a,b,s]=await Promise.all([c.newPage(),c.newPage(),c.newPage()]);
  await Promise.all([lab(a,'import-race'),lab(b,'import-race'),lab(s,'import-source')]);
  const [old,next]=await s.evaluate(async()=>{
   await lab.create(3,(id,code)=>codes[id]=code);await all(['p1','p2','p3']);
   const old=await lab.exportBackup();await lab.consolidate();
   return [old,await lab.exportBackup()];
  });
  await a.evaluate(async old=>{
   lab.close();lab=await ResumeLab.connect('import-race',{testOnly:true,hook:stage=>stage==='after-import-base'
      ?new Promise(resolve=>window.release=resolve):undefined});
   window.outcome=lab.importBackup(old,true).then(()=>null,e=>e.code??e.message);
  },old);
  await a.waitForFunction(()=>!!window.release);
  await b.evaluate(raw=>lab.importBackup(raw,true),next);
  assert.equal(await a.evaluate(async()=>{release();return outcome;}),'stale');
  assert.deepEqual(await b.evaluate(async()=>{const x=await lab.restore();return [x.generation,x.turn];}),[1,2]);
 } finally {await c.close();}
});

test('Restore: digest valido non autorizza ad adottare una base già sostituita',async()=>{
 const c=await browser.newContext();
 try {
  const [a,b]=await Promise.all([c.newPage(),c.newPage()]);
  await Promise.all([lab(a,'restore-race'),lab(b,'restore-race')]);
  await b.evaluate(()=>lab.create(3,(id,code)=>codes[id]=code));
  await a.evaluate(async()=>{
   lab.close();lab=await ResumeLab.connect('restore-race',{testOnly:true,hook:stage=>stage==='after-restore-digest'
      ?new Promise(resolve=>window.release=resolve):undefined});
   window.outcome=lab.restore().then(()=>null,e=>e.code??e.message);
  });
  await a.waitForFunction(()=>!!window.release);
  await b.evaluate(async()=>{await all(['p1','p2','p3']);await lab.consolidate();});
  assert.deepEqual(await a.evaluate(async()=>{release();return [await outcome,lab.board()];}),['stale',null]);
 } finally {await c.close();}
});

test('IDB blocked reale: l’apertura tardiva viene chiusa e non blocca il successivo upgrade',async()=>{
 const c=await browser.newContext();
 try {
  const [a,b]=await Promise.all([c.newPage(),c.newPage()]);
  await Promise.all([lab(a,'blocked-race'),lab(b,'blocked-race')]);
  await a.evaluate(async()=>{
   lab.close();
   window.holder=await new Promise((ok,no)=>{const r=indexedDB.open('blocked-race',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
  });
  const blocked=await b.evaluate(async()=>{
   lab.close();
   const native=indexedDB.open.bind(indexedDB);
   // Esercita la richiesta nativa open/upgrade del futuro: la versione di
   // archiviazione distribuita dal laboratorio continua a essere 1.
   indexedDB.open=(name,v)=>native(name,v===1?2:v);
   try {await ResumeLab.connect('blocked-race');return null;}
   catch(e){return e.code;}
   finally{delete indexedDB.open;}
  });
  assert.equal(blocked,'storage-blocked');
  await a.evaluate(()=>holder.close());
  assert.equal(await b.evaluate(()=>new Promise((ok,no)=>{
   const r=indexedDB.open('blocked-race',3);
   r.onblocked=()=>no(Error('handle tardivo non chiuso'));
   r.onerror=()=>no(r.error);
   r.onsuccess=()=>{const v=r.result.version;r.result.close();ok(v);};
  })),3);
 } finally {await c.close();}
});

test('Versionchange durante restore: chiusura e nessuna adozione tardiva',async()=>{
 const c=await browser.newContext();
 try {
  const [a,b]=await Promise.all([c.newPage(),c.newPage()]);
  await Promise.all([lab(a,'restore-version'),lab(b,'restore-version')]);
  await b.evaluate(async()=>{await lab.create(3,(id,code)=>codes[id]=code);lab.close();});
  await a.evaluate(async()=>{
   lab.close();window.invalidations=[];
   lab=await ResumeLab.connect('restore-version',{testOnly:true,onInvalidated:x=>invalidations.push(x),hook:stage=>stage==='after-restore-digest'
      ?new Promise(resolve=>window.release=resolve):undefined});
   window.outcome=lab.restore().then(()=>null,e=>e.code??e.message);
  });
  await a.waitForFunction(()=>!!window.release);
  await b.evaluate(()=>new Promise((ok,no)=>{
   const r=indexedDB.open('restore-version',2);
   r.onerror=()=>no(r.error);r.onblocked=()=>no(Error('upgrade bloccato'));
   r.onsuccess=()=>{r.result.close();ok();};
  }));
  assert.deepEqual(await a.evaluate(async()=>{release();return [await outcome,lab.board(),invalidations];}),
    ['closed',null,['storage-versionchange']]);
 } finally {await c.close();}
});

test('Quota iniettata e abort dopo il cursore: copia precedente e retry intatto',async()=>{
 const c=await browser.newContext();
 try {
  const p=await c.newPage();await lab(p,'save-fault');
  const r=await p.evaluate(async()=>{
   await lab.create(3,(id,code)=>codes[id]=code);
   await all(['p1','p2','p3']);
   lab.command(lab.scope('u-p1'),'unique');
   const before=await lab.exportBackup();
   const results=[];
   for(const fault of ['quota','abort-after-head']){
    try{await lab.consolidate(fault);results.push(null);}catch(e){results.push(e.code);}
    results.push(await lab.exportBackup()===before,lab.resume());
   }
   const final=await lab.consolidate();
   return {results,turn:final.turn,effects:final.effects,answer:final.answer,generation:final.generation};
  });
  assert.deepEqual(r,{results:['quota',true,false,'storage-abort',true,false],turn:2,effects:1,answer:'committed',generation:2});
 } finally {await c.close();}
});

test('Chiusura reale scheda durante la scrittura IDB: precedente consolidato preservato',async()=>{
 const c=await browser.newContext();
 try {
  const p=await c.newPage();await lab(p,'held-save');
  await p.evaluate(async()=>{
   lab.close();window.held=false;
   lab=await ResumeLab.connect('held-save',{testOnly:true,onHeld:()=>{window.held=true;}});
   await lab.create(3,(id,code)=>codes[id]=code);
   await all(['p1','p2','p3']);lab.command(lab.scope('u-p1'),'not-persisted');
   lab.consolidate('hold-after-put').catch(()=>{});
  });
  await p.waitForFunction(()=>window.held);
  await p.close();
  const q=await c.newPage();await lab(q,'held-save');
  assert.deepEqual(await q.evaluate(async()=>{const x=await lab.restore();return [x.turn,x.effects,x.generation];}),[1,0,1]);
 } finally {await c.close();}
});

test('Adozione post-commit: sostituzione dopo rilettura e prima di pubblicare in RAM',async()=>{
 const c=await browser.newContext();
 try {
  const [a,b]=await Promise.all([c.newPage(),c.newPage()]);
  await Promise.all([lab(a,'write-adopt'),lab(b,'write-adopt')]);
  await a.evaluate(async()=>{
   lab.close();let hits=0;
   lab=await ResumeLab.connect('write-adopt',{testOnly:true,hook:stage=>stage==='after-readback'&&++hits===2
      ?new Promise(resolve=>window.release=resolve):undefined});
   await lab.create(3,(id,code)=>codes[id]=code);await all(['p1','p2','p3']);
   window.outcome=lab.consolidate().then(()=>null,e=>e.code??e.message);
  });
  await a.waitForFunction(()=>!!window.release);
  assert.equal(await b.evaluate(async()=>{
   const raw=await lab.exportBackup();await lab.importBackup(raw,true);
   return (await lab.restore()).generation;
  }),3);
  assert.deepEqual(await a.evaluate(async()=>{release();return [await outcome,lab.board()];}),['stale',null]);
 } finally {await c.close();}
});
