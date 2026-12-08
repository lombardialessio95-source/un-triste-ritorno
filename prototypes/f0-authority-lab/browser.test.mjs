import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {serve} from './server.mjs';
let browser,profile,server,origin,root,seq=0;
async function cdp(url){
 const socket=new WebSocket(url);await once(socket,'open');
 let count=0;const pending=new Map();const events=new Map();
 socket.addEventListener('message',({data})=>{
  const m=JSON.parse(data);
  if(m.method){events.get(m.method)?.(m.params);return;}
  const cb=pending.get(m.id);if(!cb)return;
  pending.delete(m.id);clearTimeout(cb.timeout);
  m.error?cb.reject(new Error(m.error.message)):cb.resolve(m.result);
 });
 socket.addEventListener('close',()=>{for(const cb of pending.values()){clearTimeout(cb.timeout);cb.reject(new Error('CDP closed'));}pending.clear();});
 return {send(method,params={}){
  return new Promise((resolve,reject)=>{
   const id=++count;const timeout=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout '+method));},5000);
   pending.set(id,{resolve,reject,timeout});socket.send(JSON.stringify({id,method,params}));
  });
 },event(method){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{events.delete(method);reject(new Error('CDP event timeout '+method));},5000);
   events.set(method,p=>{clearTimeout(timer);events.delete(method);resolve(p);});
  });
 },close:()=>socket.close()};
}
let base;
before(async()=>{
 ({server,origin}=await serve());
 profile=await mkdtemp(join(tmpdir(),'utr-authority-'));
 browser=spawn(process.env.CHROMIUM_EXECUTABLE||'chromium',['--headless','--no-sandbox','--disable-dev-shm-usage','--no-first-run','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let ready;
 for(let i=0;i<100&&!ready;i++){try{ready=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).trim().split('\n');}catch{await wait(50);}}
 assert.ok(ready,'Chromium CDP port');
 base='127.0.0.1:'+ready[0];root=await cdp('ws://'+base+ready[1]);
});
after(async()=>{
 root?.close();
 if(browser&&browser.exitCode===null&&browser.signalCode===null){const exit=once(browser,'exit');browser.kill();await exit;}
 if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
 if(profile)await rm(profile,{force:true,recursive:true});
});
async function tab(campaign,context){
 const {targetId}=await root.send('Target.createTarget',{url:origin+'/?campaign='+campaign,...context?{browserContextId:context}:{}});
 const p=await cdp('ws://'+base+'/devtools/page/'+targetId);
 async function run(expression){
  const {result,exceptionDetails}=await p.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(exceptionDetails)throw new Error(result.description||exceptionDetails.text);
  return result.value;
 }
 const ready=()=>run('document.querySelector("#status")?.textContent?.startsWith("Pronto")');
 let loaded=false;
 for(let i=0;i<100&&!loaded;i++){loaded=await ready();if(!loaded)await wait(25);}
 assert.ok(loaded);
 await run(`(async()=>{ globalThis.openLab=(await import('/authority.mjs')).openLab; globalThis.lab=await openLab({campaign:${JSON.stringify(campaign)}}); globalThis.result=async f=>{try{return await f()}catch(e){return e.code||e.message}};return true;})()`);
 return {p,run,close:async()=>{p.close();await root.send('Target.closeTarget',{targetId});}};
}
async function fixture(t){
 const c='fixture-'+(++seq);
 const a=await tab(c),b=await tab(c);
 t.after(async()=>{await a.close().catch(()=>{});await b.close().catch(()=>{});});
 return {a,b,c};
}
test('UI from two tabs: acquisition, contention, commit, simulated publication, acknowledgement, save and restore',async t=>{
 const {a,b}=await fixture(t);
 async function click(tab,id,want){
  await tab.run(`document.getElementById('${id}').click()`);
  let status;
  for(let i=0;i<80;i++){status=await tab.run('document.querySelector("#status").textContent');if(status.startsWith(want))return status;await wait(20);}
  assert.fail(status);
 }
 await click(a,'acquire','Autorità acquisita');await click(b,'acquire','CONTENDED');
 assert.match(await click(a,'commit','Effetto applicato'),/"total": 1/);
 await click(a,'publish','Pubblicato');await click(a,'reconcile','Esito confermato');
 await click(a,'checkpoint','Checkpoint salvato');await click(a,'restore','Checkpoint ripristinato');
 await click(a,'release','Autorità rilasciata');await click(b,'acquire','Autorità acquisita');
 if(process.env.AUTHORITY_SCREENSHOT){
  const {data}=await b.p.send('Page.captureScreenshot',{format:'png'});await writeFile(process.env.AUTHORITY_SCREENSHOT,Buffer.from(data,'base64'));
 }
});
test('loss of response and exact same operation do not duplicate the effect or RNG',async t=>{
 const {a,b}=await fixture(t);
 const first=await a.run("(async()=>{globalThis.ticket=await lab.acquire();return lab.commit(ticket,'op')})()");
 assert.equal(first.total,1);assert.equal(first.seed,(Math.imul(1234,1664525)+1013904223)>>>0);
 assert.deepEqual(await a.run("lab.commit(ticket,'op')"),first);
 assert.equal(await a.run("result(()=>lab.commit(ticket,'next'))"),'UNRESOLVED');
 assert.equal(await a.run("result(()=>lab.reconcile(ticket,'1:op'))"),'OUTCOME_UNKNOWN');
 await a.run("lab.publish(ticket,'1:op')");await a.run('lab.release()');
 await b.run('lab.acquire().then(t=>globalThis.ticket=t)');
 assert.deepEqual(await b.run("lab.reconcile(ticket,'1:op')"),first);
 assert.deepEqual(await b.run("lab.commit(ticket,'op')"),first);
 assert.equal((await b.run('lab.inspect()')).seed,first.seed);
});
test('closed document and crashed renderer hand off Web Lock; pending operation survives',async t=>{
 const {a,b}=await fixture(t);
 await a.run("(async()=>{globalThis.ticket=await lab.acquire();await lab.commit(ticket,'pending')})()");
 // Real browser renderer crash, not the full browser or a physical power failure.
 await a.p.send('Inspector.enable');
 const crashed=a.p.event('Inspector.targetCrashed');
 void a.p.send('Page.crash').catch(()=>{});
 await crashed;
 let lease;
 for(let i=0;i<25;i++){lease=await b.run('result(()=>lab.acquire().then(t=>globalThis.ticket=t))');if(typeof lease==='object')break;await wait(50);}
 assert.equal(lease.fence,2);
 assert.equal(await b.run("result(()=>lab.commit(ticket,'another'))"),'UNRESOLVED');
 assert.equal(await b.run("(async()=>{await lab.publish(ticket,'1:pending');return (await lab.reconcile(ticket,'1:pending')).total})()"),1);
 await b.close();
 const d=await tab('fixture-'+seq);
 t.after(()=>d.close());
 assert.equal((await d.run('lab.acquire()')).fence,3);
});
test('simulated suspension does not permit timeout takeover; stale callbacks reject after handoff',async t=>{
 const {a,b}=await fixture(t);
 await a.run("lab.acquire().then(t=>globalThis.ticket=t)");
 await a.run("globalThis.callbacks=[()=>lab.commit(ticket,'late'),()=>lab.publish(ticket,'1:late'),()=>lab.reconcile(ticket,'1:late')]; true");
 for(let i=0;i<4;i++){await wait(35);assert.equal(await b.run('result(()=>lab.acquire())'),'CONTENDED');}
 await a.run('lab.release()');await b.run('lab.acquire().then(t=>globalThis.ticket=t)');
 assert.deepEqual(await a.run('Promise.all(callbacks.map(result))'),Array(3).fill('NO_LOCAL_LOCK'));
 assert.equal((await b.run('lab.inspect()')).total,0);
});
test('persistent fencing independently rejects stale callbacks at commit and publication boundaries',async t=>{
 const {a,b,c}=await fixture(t);
 await a.run("lab.acquire().then(t=>globalThis.ticket=t)");
 await a.run("lab.commit(ticket,'inflight')");
 // Deliberate test double weakens the lock API only; transactions and fence are real IndexedDB.
 await b.run(`(async()=>{globalThis.split=await openLab({campaign:'${c}',locks:{request:(_n,_o,fn)=>fn({})}});globalThis.newTicket=await split.acquire();return newTicket;})()`);
 assert.equal(await a.run("result(()=>lab.commit(ticket,'late'))"),'STALE_FENCE_OR_EPOCH');
 assert.equal(await a.run("result(()=>lab.publish(ticket,'1:inflight'))"),'STALE_FENCE_OR_EPOCH');
 assert.equal(await a.run("result(()=>lab.reconcile(ticket,'1:inflight'))"),'STALE_FENCE_OR_EPOCH');
 assert.equal(await b.run("(async()=>{await split.publish(newTicket,'1:inflight');return (await split.reconcile(newTicket,'1:inflight')).total})()"),1);
});
test('real IDB restore/import rotates ticket and epoch, rejects invalid import and preserves prior state',async t=>{
 const {a}=await fixture(t);
 await a.run("lab.acquire().then(t=>globalThis.ticket=t)");
 assert.equal(await a.run("result(()=>lab.replace(ticket,{total:1,seed:-1}))"),'INVALID_SNAPSHOT');
 assert.equal((await a.run('lab.inspect()')).epoch,1);
 await a.run("(async()=>{await lab.commit(ticket,'first');await lab.publish(ticket,'1:first');await lab.reconcile(ticket,'1:first');await lab.checkpoint(ticket)})()");
 const prior=await a.run('lab.inspect()');
 await a.run("(async()=>{await lab.commit(ticket,'extra');await lab.publish(ticket,'1:extra');await lab.reconcile(ticket,'1:extra');globalThis.replacement=await lab.replace(ticket)})()");
 assert.equal(await a.run("result(()=>lab.commit(ticket,'first'))"),'NO_LOCAL_LOCK');
 assert.equal(await a.run("result(()=>lab.publish(replacement,'1:first'))"),'NOT_PENDING');
 const restored=await a.run('lab.inspect()');assert.equal(restored.total,1);assert.equal(restored.seed,prior.seed);assert.equal(restored.epoch,2);
 const reused=await a.run("lab.commit(replacement,'first')");assert.equal(reused.key,'2:first');assert.equal(reused.total,2);
 await a.run("(async()=>{await lab.publish(replacement,'2:first');await lab.reconcile(replacement,'2:first');globalThis.imported=await lab.replace(replacement,{total:7,seed:8})})()");
 const imported=await a.run('lab.inspect()');assert.equal(imported.total,7);assert.equal(imported.seed,8);assert.equal(imported.epoch,3);
});
test('missing Web Locks fails closed before acquiring any fence',async t=>{
 const {a,c}=await fixture(t);
 const unavailable=await a.run(`(async()=>{ const no=await openLab({campaign:'${c}',locks:{}});return result(()=>no.acquire());})()`);
 assert.equal(unavailable,'LOCK_UNAVAILABLE');assert.equal((await a.run('lab.inspect()')).fence,0);
});
test('isolated Chromium contexts both acquire authority: scope boundary',async t=>{
 const c='separate-'+(++seq),a=await tab(c);
 const {browserContextId}=await root.send('Target.createBrowserContext');const b=await tab(c,browserContextId);
 t.after(async()=>{await a.close();await b.close();await root.send('Target.disposeBrowserContext',{browserContextId});});
 assert.equal((await a.run('lab.acquire()')).fence,1);
 assert.equal((await b.run('lab.acquire()')).fence,1);
});
test('simultaneous acquisition across two documents elects exactly one writer',async t=>{
 const {a,b}=await fixture(t);
 const choice=await Promise.all([a,b].map(tab=>tab.run('result(()=>lab.acquire().then(t=>globalThis.ticket=t))')));
 assert.equal(choice.filter(v=>v==='CONTENDED').length,1);
 const winner=typeof choice[0]==='object'?a:b,loser=winner===a?b:a;
 assert.equal((await winner.run("lab.commit(ticket,'concurrent')")).total,1);
 assert.equal(await loser.run("result(()=>lab.commit(null,'concurrent'))"),'NO_LOCAL_LOCK');
 assert.equal((await winner.run('lab.inspect()')).total,1);
});
test('an ACK for an earlier published operation cannot clear a later pending effect',async t=>{
 const {a}=await fixture(t);
 await a.run("(async()=>{globalThis.ticket=await lab.acquire();await lab.commit(ticket,'one');await lab.publish(ticket,'1:one');await lab.reconcile(ticket,'1:one');await lab.commit(ticket,'two');})()");
 assert.equal(await a.run("result(()=>lab.reconcile(ticket,'1:one'))"),'STALE_CALLBACK');
 assert.equal(await a.run("result(()=>lab.checkpoint(ticket))"),'UNRESOLVED');
 assert.equal(await a.run("result(()=>lab.replace(ticket))"),'UNRESOLVED');
 const state=await a.run('lab.inspect()');assert.equal(state.pending,'1:two');assert.equal(state.total,2);
});
