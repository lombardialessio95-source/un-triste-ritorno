import { test,before,after } from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {serve} from './server.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.DEMO_EVIDENCE??'/tmp/utr-f0-save-evidence';
let browser,server,origin;
before(async()=>{
  const served=await serve(); server=served.server; origin=served.origin;
  const executablePath=process.env.CHROMIUM_EXECUTABLE;
  browser=await chromium.launch({executablePath,headless:true,args:['--disable-dev-shm-usage','--no-sandbox']});
  await mkdir(out,{recursive:true});
  console.log('Browser:',browser.version());
});
after(async()=>{ await browser?.close(); server?.close(); });
const fresh=async()=>browser.newContext({acceptDownloads:true});
async function pageAt(c){const p=await c.newPage();await p.goto(origin);await p.locator('#import').isEnabled();return p;}
async function lab(c, name, existing=null) {
  const p=existing??await pageAt(c);
  await p.evaluate(async(name)=>{
    const {openSaves,localSaves,startSession}=await import('/store.mjs');
    const {synthetic}=await import('/fixture.mjs');
    const {seal,examine,sha,publicSummary,bytes,LIMIT}=await import('/schema.mjs');
    const db=await openSaves(name);
    Object.assign(window,{db,s:localSaves(db,{enabled:true,onHeld:()=>{window.held=true;}}),startSession,synthetic,seal,examine,sha,publicSummary,bytes,LIMIT});
    window.mutate=async obj=>new Promise((resolve,reject)=>{
      const tx=db.transaction('checkpoint','readwrite');const store=tx.objectStore('checkpoint');
      for(const [k,v] of Object.entries(obj)) {if(v===null)store.delete(k);else store.put(v,k);}
      tx.oncomplete=resolve;tx.onabort=reject;
    });
    window.rows=async()=>new Promise(resolve=>{
      const tx=db.transaction('checkpoint','readonly');const store=tx.objectStore('checkpoint');
      const r=store.getAll();tx.oncomplete=()=>resolve(r.result.map(v=>v instanceof Uint8Array?new TextDecoder().decode(v):v));
    });
    window.op=async(turn,options={})=>s.prepare(synthetic(turn),{kind:turn===1?'initial':'end-turn', expected:await s.read(),...options});
    window.save=async(turn,options)=>s.commit(await op(turn), options);
    window.code=async thunk=>{try{return await thunk();}catch(e){return e.code||e.name;}};
  },name);
  return p;
}
test('S01/S02/S07/S09: UI from first commit to offline pause, export, end-turn and cold reopen',async()=>{
  const c=await fresh();
  try{
    const p=await pageAt(c);
    const errors=[];const externals=[];
    p.on('pageerror',e=>errors.push(e.name));
    p.on('request',r=>{if(!r.url().startsWith(origin))externals.push(r.resourceType());});
    await p.locator('#new').click();
    await p.waitForFunction(()=>document.querySelector('#view').textContent.includes('Turno in RAM 1'));
    await c.setOffline(true);
    await p.locator('#action').click();
    await p.waitForFunction(()=>document.querySelector('#view').textContent.includes('carburante dimostrativo 9'));
    await p.locator('#pause').click();
    assert.equal(await p.locator('#action').isDisabled(),true);
    await p.locator('#resume').click();
    assert.match(await p.locator('#view').textContent(),/dimostrativo 9/);
    const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#export').click()]);
    const checkpoint=JSON.parse(JSON.parse(await readFile(await download.path(),'utf8')).body);
    assert.equal(checkpoint.state.resources.fuel,10);
    await p.locator('#close').click();
    await p.waitForFunction(()=>document.querySelector('#view').textContent.includes('consolidato 2'));
    await p.locator('#action').click();
    await p.waitForFunction(()=>document.querySelector('#view').textContent.includes('dimostrativo 8'));
    await p.close();await c.setOffline(false);
    const reopened=await pageAt(c);
    await reopened.locator('#load').click();
    await reopened.waitForFunction(()=>document.querySelector('#view').textContent.includes('dimostrativo 9'));
    assert.doesNotMatch(await reopened.locator('body').textContent(),/SENTINELLA_PRIVATA_DIMOSTRATIVA|847|esempio privato/);
    await reopened.screenshot({path:out+'/01-desktop-recupero.png',fullPage:true});
    assert.deepEqual(errors,[]); assert.deepEqual(externals,[]);
  }finally{await c.close();}
});
test('S01/S03: controlled abort before and after slot/head puts, loss of confirmation and repeat',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-abort');
    const result=await p.evaluate(async()=>{
      const initial=await op(1);
      const before=await code(()=>s.commit(initial,{inject:'abort-before'}));
      const empty=(await s.read()).status;
      const initialLost=await code(()=>s.commit(initial,{inject:'lost-ack'}));
      const completed=await s.commit(initial);
      const proof=(await s.read()).value.state.randomness.words.join(',');
      const next=await op(2);
      const afterSlot=await code(()=>s.commit(next,{inject:'abort-after-put'}));
      const turns=[(await s.read()).value.state.turn];
      const afterHead=await code(()=>s.commit(next,{inject:'abort-after-head'}));
      turns.push((await s.read()).value.state.turn);
      const lost=await code(()=>s.commit(next,{inject:'lost-ack'}));
      const ack=await s.commit(next);
      turns.push((await s.read()).value.state.turn);
      return {before,empty,initialLost,completed,proof,afterSlot,afterHead,lost,ack,turns,rows:(await rows()).length};
    });
    assert.deepEqual(result,{before:'storage-abort',empty:'empty',initialLost:'outcome-unknown',completed:'already-committed',proof:'17,4851,32682,74221',afterSlot:'storage-abort',afterHead:'storage-abort',lost:'outcome-unknown',ack:'already-committed',turns:[1,1,2],rows:3});
  }finally{await c.close();}
});
test('S03: close Chromium page abruptly with actual IDB write in flight',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-close');
    await p.evaluate(async()=>save(1));
    await p.evaluate(async()=>{const next=await op(2);void s.commit(next,{inject:'hold-after-put'});});
    await p.waitForFunction(()=>window.held===true);
    await p.close({runBeforeUnload:false});
    const p2=await lab(c,'t-close');
    const result=await p2.evaluate(async()=>({turn:(await s.read()).value.state.turn,rows:(await rows()).length}));
    assert.deepEqual(result,{turn:1,rows:2}); // cursor and initial slot, not the aborted slot
  }finally{await c.close();}
});
test('S04: Chromium quota override causes a real IDB failure; controlled denial; identical retry after quota raised',async()=>{
  const c=await fresh();
  try{
    const p=await c.newPage(); await p.goto(origin+'/fixture.mjs');
    const cdp=await c.newCDPSession(p);
    await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:256*1024});
    await lab(c,'t-quota',p);
    await p.evaluate(async()=>{await save(1);});
    await p.evaluate(async()=>{
      const state=synthetic(2,50000);
      for(const row of state.journal) row.id=crypto.randomUUID();
      window.next=await s.prepare(state,{kind:'end-turn',expected:await s.read()});
    });
    const rejected=await p.evaluate(async()=>{
      const failure=await code(()=>s.commit(next));
      const prior=(await s.read()).value.state.turn;
      return {failure,prior};
    });
    assert.deepEqual(rejected,{failure:'quota',prior:1});
    await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:32*1024*1024});
    assert.deepEqual(await p.evaluate(async()=>{
      const denied=await code(()=>s.commit(next,{inject:'denied'}));
      return [denied,(await s.read()).value.state.turn,await s.commit(next),(await s.read()).value.state.turn];
    }),['storage-denied',1,'committed',2]);
  }finally{await c.close();}
});
test('S05: broken cursor, current copy and both copies; fallback rotation retains healthy generation',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-fallback');
    const result=await p.evaluate(async()=>{
      await save(1);await save(2);
      const raws=await rows();
      await mutate({head:'bad pointer'});
      const cursor=await s.read();
      await mutate({'slot-1':'bad data'});
      const prior=await s.read();
      const checkpoint=await op(2);
      await s.commit(checkpoint);
      const kept=(await rows()).includes(raws[1]);
      await mutate({'slot-0':'bad data','slot-1':'bad data'});
      const none=await code(()=>s.read());
      const forbidden=await code(async()=>s.prepare(synthetic(),{kind:'initial',expected:await s.read({forImport:true})}));
      const backup=await s.prepareImport(raws[1],{expected:await s.read({forImport:true}),confirmed:true});
      await s.commit(backup);
      return [cursor.status,cursor.value.state.turn,prior.status,prior.value.state.turn,kept,none,forbidden,(await s.read()).value.state.turn];
    });
    assert.deepEqual(result,['fallback',2,'fallback',1,true,'no-valid-copy','boundary',1]);
  }finally{await c.close();}
});
test('S06/S10: tampered bytes, bad JSON, invalid references, duplicate objects, future schema and size',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-input');
    const result=await p.evaluate(async()=>{
      await save(1);
      const raw=await s.exportLatest(), wrapper=JSON.parse(raw);
      const make=async edit=>{const b=JSON.parse(wrapper.body);edit(b);const body=JSON.stringify(b);return JSON.stringify({body,sha256:await sha(body)});};
      const broken=await make(b=>{b.state.crew[0].owner='absent-id';});
      const double=await make(b=>b.state.equipment.push(b.state.equipment[0]));
      const badHP=await make(b=>{b.state.crew[0].hp=9999;});
      const unexpected=await make(b=>{b.state.authToken='sentinel';});
      const future=await make(b=>{b.version=400;});
      const codes=[];
      for(const rawInput of [raw.replace('Ada','Ado'),'{',broken,double,badHP,unexpected,future,'X'.repeat(LIMIT+1)])
        codes.push(await code(()=>examine(rawInput,{allowLegacy:true})));
      const oversized=synthetic(2);
      oversized.players=Array.from({length:8},(_,i)=>({id:'p'+(i+1),name:'Giocatore demo',absent:false}));
      oversized.privateState.personal=oversized.players.map(p=>({id:p.id,objective:'demo',
        clues:Array(650).fill('"'.repeat(300)),cards:Array(650).fill('"'.repeat(300))}));
      const oversizedCandidate=await code(()=>seal(oversized,{generation:2,checkpointId:'oversized-demo',kind:'end-turn'}));
      const sameNameDeny=await code(async()=>s.prepareImport(raw,{expected:await s.read(),confirmed:false}));
      await mutate({'slot-1':future});
      const localFuture=await code(()=>s.read({forImport:true}));
      return {codes,oversizedCandidate,sameNameDeny,localFuture};
    });
    assert.deepEqual(result,{codes:['digest','json','schema','schema','schema','schema','future-schema','too-large'],oversizedCandidate:'too-large',sameNameDeny:'confirmation',localFuture:'version-on-device'});
  }finally{await c.close();}
});
test('S07: same epoch while tablet RAM lives, new epoch and old-replay protection after loss',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-session');
    assert.deepEqual(await p.evaluate(async()=>{
      await save(1);const live=startSession(await s.read());const cmd={epoch:live.epoch,turn:1,id:'old',kind:'demo-consume'};
      const first=live.apply(cmd),dup=live.apply(cmd);
      live.pause();const blocked=live.apply({...cmd,id:'new'});
      live.resumeAfterAlignment(true);const liveFuel=live.status().fuel;
      const state=live.checkpointState();state.turn++;
      await s.commit(await s.prepare(state,{kind:'end-turn',expected:await s.read()}));
      live.advance(await s.read());const responseOldTurn=live.apply(cmd),oldEpoch=live.epoch;
      live.close();const cold=startSession(await s.read());
      return [first,dup,blocked,liveFuel,responseOldTurn,cold.epoch!==oldEpoch,cold.apply(cmd),cold.status().fuel];
    }),['applied','duplicate','blocked',9,'old-turn',true,'old-epoch',9]);
  }finally{await c.close();}
});
test('S08/S09/S10/S11: isolated profile import, confirmation and privacy, then explicit v1 copy migration',async()=>{
  const c=await fresh(), other=await fresh();
  try{
    const source=await lab(c,'utr-f0-save-demo');
    const fixture=await source.evaluate(async()=>{
      await save(1);
      const raw=await s.exportLatest();
      const legacy=await seal(synthetic(4),{generation:1,checkpointId:'legacy-fixture',kind:'import'},{legacy:true});
      return {raw,legacy};
    });
    const target=await pageAt(other);
    await target.locator('#status').getByText(/Nessuna campagna locale/).waitFor();
    await target.setViewportSize({width:360,height:800});
    async function select(raw){
      await target.locator('#import').setInputFiles({name:'demo.json',mimeType:'application/json',buffer:Buffer.from(raw)});
      await target.locator('#status').getByText(/File verificato/).waitFor();
    }
    await select(fixture.raw);
    assert.match(await target.locator('#view').textContent(),/Nessun checkpoint/);
    assert.doesNotMatch(await target.locator('#preview').textContent(),/Ada|847|SENTINELLA/);
    await target.screenshot({path:out+'/02-mobile-anteprima.png',fullPage:true});
    await target.locator('#confirm').click();
    await target.waitForFunction(()=>document.querySelector('#view').textContent.includes('generazione 1'));
    await select(fixture.legacy);
    assert.match(await target.locator('#preview').textContent(),/migrata una copia/);
    await target.locator('#confirm').click();
    await target.waitForFunction(()=>document.querySelector('#view').textContent.includes('generazione 2'));
    assert.equal(await target.evaluate(async()=>{
      const {openSaves,localSaves}=await import('/store.mjs');
      const d=await openSaves();try{return (await localSaves(d).read()).value.version;}finally{d.close();}
    }),2);
    // Browser deletion of this origin's real indexeddb. Other profile keeps its checkpoint.
    const d=await other.newCDPSession(target);
    await d.send('Storage.clearDataForOrigin',{origin,storageTypes:'indexeddb'});
    await target.reload();
    await target.locator('#status').getByText(/Nessuna campagna locale/).waitFor();
    assert.equal(await source.evaluate(async()=>(await s.read()).value.generation),1);
  }finally{await c.close();await other.close();}
});
test('S11/S14: actual concurrent Chromium tabs, CAS, no midturn checkpoint',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-concurrent'),q=await lab(c,'t-concurrent');
    await p.evaluate(async()=>save(1));
    await Promise.all([p,q].map(t=>t.evaluate(async()=>{window.next=await op(2,{checkpointId:crypto.randomUUID()});})));
    const actual=(await Promise.all([p,q].map(t=>t.evaluate(async()=>code(()=>s.commit(next)))))).sort();
    assert.deepEqual(actual,['committed','stale']);
    assert.deepEqual(await q.evaluate(async()=>{
      const snap=await s.read(),candidate=await code(()=>s.prepare(synthetic(2),{expected:snap,kind:'end-turn'}));
      const arbitrary=await code(()=>s.prepare(synthetic(2),{expected:snap,kind:'manual'}));
      return [snap.value.generation,snap.value.state.turn,candidate,arbitrary,(await rows()).length];
    }),[2,2,'boundary','boundary',3]);
  }finally{await c.close();}
});
test('S13: actual IndexedDB writes/restores and SHA verification on progressively larger synthetic saves',async()=>{
  const c=await fresh();
  try{
    const p=await lab(c,'t-performance');
    const result=await p.evaluate(async()=>{
      const n=[10,1000,12000,50000], med=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
      let turn=1;const output=[];
      for(const entries of n){
        const rawData=[];
        for(let i=0;i<7;i++){
          const snapshot=await s.read();
          const seed=synthetic(turn,entries);
          const prepareStart=performance.now();
          const handle=await s.prepare(seed,{kind:turn===1?'initial':'end-turn',expected:snapshot});
          const writeStart=performance.now();
          await s.commit(handle);
          const readStart=performance.now();
          const restored=await s.read();
          const readEnd=performance.now();
          const raw=await s.exportLatest();
          const verifyStart=performance.now();await examine(raw);const verifyEnd=performance.now();
          if(restored.value.state.turn!==turn||restored.value.state.journal.length!==entries)throw Error('wrong fixture');
          rawData.push({writeMs:readStart-writeStart,readMs:readEnd-readStart,verifyMs:verifyEnd-verifyStart,prepareMs:writeStart-prepareStart,bytes:handle.byteLength});
          turn++;
        }
        const sample=Object.fromEntries(Object.keys(rawData[0]).map(k=>[k,med(rawData.map(x=>x[k]))]));
        output.push({entries,sample,rawData});
      }
      return {output,rows:(await rows()).length};
    });
    assert.equal(result.rows,3);
    assert.ok(result.output.every((x,i)=>i===0||x.sample.bytes>result.output[i-1].sample.bytes));
    await writeFile(out+'/bench.json',JSON.stringify(result,null,2)+'\n');
    console.log(JSON.stringify(result.output.map(({entries,sample})=>({entries,...sample}))));
  }finally{await c.close();}
});

async function waitText(page, selector, text) {
  await page.waitForFunction(([selector,text])=>document.querySelector(selector)?.textContent.includes(text),[selector,text],{timeout:5000});
}
async function holdDigest(page,generation,pass) {
  await page.evaluate(({generation,pass})=>{
    const subtle=crypto.subtle, native=subtle.digest.bind(subtle);
    let matches=0;
    subtle.digest=async (algorithm,input)=>{
      const body=JSON.parse(new TextDecoder().decode(input));
      if(body.generation===generation && ++matches===pass) {
        window.digestHeld=true;
        await new Promise(resolve=>{window.releaseDigest=resolve;});
      }
      return native(algorithm,input);
    };
  },{generation,pass});
}
async function initUi(page) {
  await page.locator('#new').click();
  await waitText(page,'#view','Turno in RAM 1');
}
async function assertUiAt(page,turn) {
  await waitText(page,'#view','Turno in RAM '+turn);
  assert.equal(await page.locator('#action').isEnabled(),true);
}
test('C01/S11: external commit during post-commit hash validation invalidates stale UI',async()=>{
  const c=await fresh();
  try{
    const a=await pageAt(c);
    await initUi(a);
    await a.locator('#action').click();
    await holdDigest(a,2,2); // first digest seals gen2; second verifies gen2 after native commit/read
    await a.locator('#close').click();
    await a.waitForFunction(()=>window.digestHeld===true,null,{timeout:5000});
    const b=await pageAt(c);
    await waitText(b,'#view','generazione 2');
    await b.locator('#load').click();
    await assertUiAt(b,2);
    await b.locator('#action').click();
    await b.locator('#close').click();
    await assertUiAt(b,3);
    await a.evaluate(()=>window.releaseDigest());
    await waitText(a,'#view','generazione 3');
    assert.equal(await a.locator('#action').isDisabled(),true);
    await a.screenshot({path:out+'/03-contesa-consolidato.png',fullPage:true});
    await a.locator('#load').click();
    await assertUiAt(a,3);
    assert.match(await a.locator('#view').textContent(),/dimostrativo 8/);
    const p=await lab(c,'utr-f0-save-demo');
    const fact=await p.evaluate(async()=>{
      const rows=await window.rows();
      return (await Promise.all(rows.filter(v=>v.includes('"body"')).map(v=>window.examine(v)))).map(v=>[v.generation,v.state.randomness.cursor,v.state.resources.fuel]).sort((a,b)=>a[0]-b[0]);
    });
    assert.deepEqual(fact,[[2,1,9],[3,2,8]]);
  }finally{await c.close();}
});
test('C02/S08: genuine versionchange closes obsolete connection and disables UI',async()=>{
  const c=await fresh();
  try{
    const a=await pageAt(c);await initUi(a);
    const b=await c.newPage();await b.goto(origin+'/fixture.mjs');
    const result=await b.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('utr-f0-save-demo',2);
      req.onsuccess=()=>{req.result.close();resolve('upgraded');};req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error('Upgrade left blocked'));
    }));
    assert.equal(result,'upgraded');
    await waitText(a,'#status','Versione dell’archivio cambiata');
    assert.equal(await a.locator('#action').isDisabled(),true);
    assert.equal(await a.locator('#close').isDisabled(),true);
  }finally{await c.close();}
});
test('C03/S08: genuine blocked open, late success closes, no revived UI or connection',async()=>{
  const c=await fresh();
  try{
    const holder=await c.newPage(); await holder.goto(origin+'/fixture.mjs');
    await holder.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('utr-f0-save-demo',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('checkpoint');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{window.holder=req.result;resolve();};
    }));
    const late=await c.newPage();
    await late.addInitScript(()=>{
      const native=IDBFactory.prototype.open;
      IDBFactory.prototype.open=function(name,version){
        const req=native.call(this,name,name==='utr-f0-save-demo'&&version===1?2:version);
        req.addEventListener('success',()=>{window.lateSucceeded=req.result.version===2;});return req;
      };
    });
    await late.goto(origin);
    await waitText(late,'#status','Archivio bloccato');
    assert.equal(await late.locator('#import').isDisabled(),true);
    await holder.evaluate(()=>window.holder.close());
    await late.waitForFunction(()=>window.lateSucceeded===true,null,{timeout:5000});
    await waitText(late,'#status','Archivio bloccato');
    assert.equal(await late.locator('#new').isDisabled(),true);
    const v3=await holder.evaluate(()=>new Promise((resolve,reject)=>{
      const r=indexedDB.open('utr-f0-save-demo',3);
      r.onblocked=()=>reject(new Error('Late connection not closed'));
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>{const v=r.result.version;r.result.close();resolve(v);};
    }));
    assert.equal(v3,3);
  }finally{await c.close();}
});
test('C04/S07-S08: real upgrade interrupts restore SHA, late completion cannot activate RAM',async()=>{
  const c=await fresh();
  try{
    const a=await pageAt(c);await initUi(a);await a.locator('#drop').click();
    await waitText(a,'#view','generazione 1');
    await holdDigest(a,1,1);
    await a.locator('#load').click();
    await a.waitForFunction(()=>window.digestHeld===true,null,{timeout:5000});
    const b=await c.newPage();await b.goto(origin+'/fixture.mjs');
    await b.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('utr-f0-save-demo',2);
      req.onsuccess=()=>{req.result.close();resolve();};
      req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Paused restore leaked connection'));
    }));
    await a.evaluate(()=>window.releaseDigest());
    await waitText(a,'#status','Versione dell’archivio cambiata');
    await waitText(a,'#view','Nessun checkpoint disponibile');
    assert.equal(await a.locator('#action').isDisabled(),true);
    assert.equal(await a.locator('#close').isDisabled(),true);
    const fact=await b.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('utr-f0-save-demo',2);req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result;const tx=db.transaction('checkpoint');const r=tx.objectStore('checkpoint').getAll();
        tx.oncomplete=()=>{db.close();resolve(r.result.length);};};
    }));
    assert.equal(fact,2); // initial generation + pointer, no mid-turn writes
  }finally{await c.close();}
});
test('C05/S09-S11: two pages confirm the same import from the same head only once',async()=>{
  const c=await fresh();
  try{
    const a=await pageAt(c);await initUi(a);await a.locator('#action').click();await a.locator('#close').click();
    await assertUiAt(a,2);
    const [download]=await Promise.all([a.waitForEvent('download'),a.locator('#export').click()]);
    const buffer=await readFile(await download.path());
    await a.locator('#drop').click();await waitText(a,'#view','generazione 2');
    const b=await pageAt(c);await waitText(b,'#view','generazione 2');
    for(const page of [a,b]){
      await page.locator('#import').setInputFiles({name:'demo.json',mimeType:'application/json',buffer});
      await waitText(page,'#preview','Turno 2');
    }
    await Promise.all([a.locator('#confirm').click(),b.locator('#confirm').click()]);
    await Promise.all([a,b].map(page=>waitText(page,'#view','generazione 3')));
    const statuses=await Promise.all([a,b].map(page=>page.locator('#status').textContent()));
    assert.equal(statuses.filter(s=>s.includes('Checkpoint confermato')).length,1);
    assert.equal(statuses.filter(s=>s.includes('Un’altra scheda')).length,1);
    const p=await lab(c,'utr-f0-save-demo');
    const generations=await p.evaluate(async()=>{
      const rows=await window.rows();
      return (await Promise.all(rows.filter(v=>v.includes('"body"')).map(v=>window.examine(v)))).map(v=>[v.generation,v.state.turn,v.state.randomness.cursor]).sort((a,b)=>a[0]-b[0]);
    });
    assert.deepEqual(generations,[[2,2,1],[3,2,1]]);
  }finally{await c.close();}
});
test('C06/S11: external commit between native confirmation and first app reread',async()=>{
  const c=await fresh();
  try{
    const a=await pageAt(c);await initUi(a);await a.locator('#action').click();
    await a.evaluate(()=>{
      const descriptor=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete');
      let hold=true;
      Object.defineProperty(IDBTransaction.prototype,'oncomplete',{...descriptor,set(callback){
        if(!hold||this.mode!=='readwrite')return descriptor.set.call(this,callback);
        hold=false;
        descriptor.set.call(this,function(e){
          window.commitPhysicallyComplete=true;
          window.releaseCommitAck=()=>callback.call(this,e);
        });
      }});
    });
    await a.locator('#close').click();
    await a.waitForFunction(()=>window.commitPhysicallyComplete===true,null,{timeout:5000});
    const b=await pageAt(c);await waitText(b,'#view','generazione 2');
    await b.locator('#load').click();await assertUiAt(b,2);
    await b.locator('#close').click();await assertUiAt(b,3);
    await a.evaluate(()=>window.releaseCommitAck());
    await waitText(a,'#view','generazione 3');
    assert.equal(await a.locator('#action').isDisabled(),true);
    assert.match(await a.locator('#status').textContent(),/Un’altra scheda/);
  }finally{await c.close();}
});
test('C07/S07-S08: real page closure during restore retains committed state for a new page',async()=>{
  const c=await fresh();
  try{
    const first=await pageAt(c);await initUi(first);
    await first.locator('#action').click();await first.locator('#close').click();await assertUiAt(first,2);
    await first.close();
    const interrupted=await pageAt(c);await waitText(interrupted,'#view','generazione 2');
    await holdDigest(interrupted,2,1);
    await interrupted.locator('#load').click();
    await interrupted.waitForFunction(()=>window.digestHeld===true,null,{timeout:5000});
    await interrupted.close({runBeforeUnload:false});
    const recovered=await pageAt(c);await waitText(recovered,'#view','generazione 2');
    await recovered.locator('#load').click();await assertUiAt(recovered,2);
    assert.match(await recovered.locator('#view').textContent(),/dimostrativo 9/);
  }finally{await c.close();}
});
