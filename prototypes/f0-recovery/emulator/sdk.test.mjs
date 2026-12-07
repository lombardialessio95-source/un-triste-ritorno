import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {planRecovery} from './wire.mjs';
const lib=createRequire(import.meta.url);
const {initializeApp,deleteApp}=lib('firebase/app');
const {getAuth,connectAuthEmulator,signInAnonymously,getIdToken,updateCurrentUser}=lib('firebase/auth');
const {getDatabase,connectDatabaseEmulator,ref,get,set,runTransaction,onValue,goOffline}=lib('firebase/database');
const host='127.0.0.1', port=19160, authPort=19159, ns='demo-utr-recovery-default-rtdb';
if(!process.env.UTR_REC_DEMO) throw Error('Avviare esclusivamente emulatore locale demo come da README');
async function phone() {
  const app=initializeApp({projectId:'demo-utr-recovery',apiKey:'synthetic-demo',databaseURL:'http://127.0.0.1:19160?ns='+ns},randomUUID());
  try {
    const auth=getAuth(app);connectAuthEmulator(auth,`http://${host}:${authPort}`, {disableWarnings:true});
    const user=(await signInAnonymously(auth)).user;
    const db=getDatabase(app);connectDatabaseEmulator(db,host,port);
    return {db,user,stop:async()=>{goOffline(db);await deleteApp(app);}};
  } catch(e) {await deleteApp(app);throw e;}
}
function route(room,tail='') {return 'rooms/'+room+tail;}
function restPath(room,tail='') {return 'http://'+host+':'+port+'/'+route(room,tail)+'.json?ns='+ns;}
const read=(app,room,tail)=>get(ref(app.db,route(room,tail))).then(x=>x.val());
async function rest(app,room,tail) {
  // Token sent only to loopback emulator and never printed.
  const path=restPath(room,tail)+'&auth='+encodeURIComponent(await getIdToken(app.user));
  const result=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(5000)});
  return {status:result.status,data:result.ok?await result.json():null};
}
function content(owner,players) {
  const state={owner,epoch:'fixture',revision:0,public:{effects:1,revision:0},bindings:{},members:{},private:{},receipts:{}};
  for(let i=0;i<players.length;i++){
    const u=players[i].user.uid,p='p'+(i+1);
    state.bindings[p]={uid:u,generation:1};state.members[u]={playerId:p,generation:1};
    state.private[u]={objective:'synthetic-'+(i+1),clue:'clue-'+(i+1),card:'card-'+(i+1),generation:1};
    state.receipts[u]={generation:1,last:{commandId:'old-'+(i+1),status:'committed'}};
  }
  return state;
}
async function seed(owner,room,state) {
  // Bootstrap exception: privileged test runner seeds the demo fixture, never a deployed backend.
  const r=await fetch(restPath(room),{method:'PUT',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(state)});
  assert.equal(r.status,200);
  assert.deepEqual(await read(owner,room,''),state);
}
async function transfer(owner,room,p) {
  const location=ref(owner.db,route(room));
  // Keep data subscribed until completion: get() alone did not prime the callback view.
  let stop=()=>{};
  try {
    await new Promise((resolve,reject)=>{stop=onValue(location,s=>s.exists()?resolve():reject(new Error('Fixture assente')),reject);});
    let result='unknown';
    const commit=await runTransaction(location,current=>{
      const verdict=planRecovery(current,p);result=verdict.status;
      return verdict.next;
    },{applyLocally:false});
    return commit.committed?'committed':result;
  } finally {stop();}
}
function observe(client,room,tail) {
  let stop=()=>{},count=0, fatal=false;
  const first=new Promise((resolve,reject)=>{
    stop=onValue(ref(client.db,route(room,tail)), snap=>{count++;resolve(snap.val());}, error=>{fatal=true;reject(error);});
  });
  return {first,count:()=>count,error:()=>fatal,stop:()=>stop()};
}
function proposal(players,newUid,seat=0,index=0) {
  return {epoch:'fixture',playerId:'p'+(seat+1),oldUid:players[seat].user.uid,newUid,
    generation:1,requestId:'q'+index,key:'fixture:'+(seat+1)+':'+index+':'+newUid,
    authorizedView:{objective:'synthetic-'+(seat+1),clue:'clue-'+(seat+1),card:'card-'+(seat+1)}};
}
for(const n of [3,12]) test(`SDK + Auth / RTDB reali: ${n} posti, 2 candidati, due schede tablet, Rules e listener`,{timeout:30_000},async(t)=>{
  const apps=await Promise.all(Array.from({length:n+3},phone));
  const [owner,x,y,...players]=apps, room='r'+randomUUID(), clean=[], secondApp=await phone();
  let extraDb, extra;
  try {
    const base=content(owner.user.uid,players);await seed(owner,room,base);
    const old=players[0], other=players[1], a=proposal(players,x.user.uid,0,1),b=proposal(players,y.user.uid,0,2);
    const privateTail=uid=>'/private/'+uid, receiptTail=uid=>'/receipts/'+uid;
        const listeners=players.map((client,i)=>{
      const listener=observe(client,room,privateTail(client.user.uid));clean.push(listener.stop);
      return listener;
    });
    const oldListener=listeners[0];
    const initial=await Promise.all(listeners.map(listener=>listener.first));
    assert.deepEqual(initial.map(v=>v.objective),players.map((_,i)=>'synthetic-'+(i+1)));
    assert.equal((await rest(old,room,receiptTail(old.user.uid))).data.last.status,'committed');
    assert.equal((await rest(x,room,privateTail(x.user.uid))).status,401);
    assert.equal((await rest(other,room,privateTail(old.user.uid))).status,401);
    assert.equal((await rest(other,room,'/private')).status,401);
    assert.equal((await rest(other,room,'')).status,401);

    const blocked=planRecovery(base,a).next;
    await assert.rejects(set(ref(secondApp.db,route(room)),blocked),/permission_denied/i);
    assert.deepEqual(await read(owner,room,''),base);
    // Denial via invalid revision must not atomically revoke access or publish new projection.
    blocked.revision=base.revision;
    await assert.rejects(set(ref(owner.db,route(room)),blocked),/permission_denied/i);
    assert.deepEqual(await read(owner,room,''),base);

    // Independent RTDB SDK app/socket but the same real anonymous Auth UID, for tablet contention.
    extra=initializeApp({projectId:'demo-utr-recovery',apiKey:'synthetic-demo',
      databaseURL:'http://127.0.0.1:19160?ns='+ns},randomUUID());
    const sameAuth=getAuth(extra);connectAuthEmulator(sameAuth,`http://${host}:${authPort}`,{disableWarnings:true});
    await updateCurrentUser(sameAuth,owner.user);
    assert.equal(sameAuth.currentUser.uid,owner.user.uid);
    extraDb=getDatabase(extra);connectDatabaseEmulator(extraDb,host,port);
    const start=performance.now(), results=await Promise.all([transfer(owner,room,a),transfer({db:extraDb},room,b)]),
      elapsed=performance.now()-start;
    assert.equal(results.filter(r=>r==='committed').length,1);
    assert.equal(results.filter(r=>r==='stale').length,1);
    const [win,lose,winner]=results[0]==='committed'?[x,y,a]:[y,x,b];
    const current=await read(owner,room,'');
    assert.equal(current.revision,1);assert.equal(current.public.effects,1);
    assert.equal(current.bindings.p1.uid,win.user.uid);
    assert.equal(current.receipts[old.user.uid].last.status,'committed');
    assert.equal(current.receipts[win.user.uid],undefined);
    assert.equal(await transfer(owner,room,winner),'already-committed');
    assert.equal(await transfer(owner,room,proposal(players,win.user.uid,1,3)),'stale');
    assert.equal((await rest(old,room,privateTail(old.user.uid))).status,401);
    assert.equal((await rest(old,room,receiptTail(old.user.uid))).status,401);
    assert.equal((await rest(lose,room,privateTail(lose.user.uid))).status,401);
    assert.equal((await rest(other,room,privateTail(win.user.uid))).status,401);

    const newListener=observe(win,room,privateTail(win.user.uid));clean.push(newListener.stop);
    assert.equal((await newListener.first).objective,'synthetic-1');
    assert.equal((await rest(win,room,privateTail(win.user.uid))).data.card,'card-1');
    const before=oldListener.count();
    // Update the currently authorized projection via tablet, and use that receipt to verify an actual subsequent event.
    current.revision=2;current.private[win.user.uid].card='card-1-b';
    const confirmed=new Promise((resolve,reject)=>{
      clean.push(onValue(ref(win.db,route(room,privateTail(win.user.uid))), snap=>{if(snap.val()?.card==='card-1-b')resolve();},reject));
    });
    await set(ref(owner.db,route(room)),current);await confirmed;
    assert.equal(oldListener.error(),true);
    assert.equal(oldListener.count(),before);
    assert.equal((await rest(old,room,privateTail(old.user.uid))).status,401);
    t.diagnostic(JSON.stringify({n,activeInitialPhoneListeners:listeners.length,authAccounts:apps.length+1,tabletSockets:2,pairedCandidates:2,parallelRoundTripMs:+elapsed.toFixed(2),
      oldListenerCancelled:oldListener.error(),oldPostRevocationCallbacks:oldListener.count()-before,
      newCallbacks:newListener.count()}));
  } finally {clean.forEach(f=>f()); if(extraDb)goOffline(extraDb); if(extra)await deleteApp(extra); await Promise.all([...apps,secondApp].map(a=>a.stop()));}
});
