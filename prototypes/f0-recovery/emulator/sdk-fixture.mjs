import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {planRecovery} from './wire.mjs';
const lib=createRequire(import.meta.url);
const {initializeApp,deleteApp}=lib('firebase/app');
const {getAuth,connectAuthEmulator,signInAnonymously,getIdToken,updateCurrentUser}=lib('firebase/auth');
const {getDatabase,connectDatabaseEmulator,ref,get,set,runTransaction,onValue,goOffline}=lib('firebase/database');
const host='127.0.0.1', port=19160, authPort=19159, ns='demo-utr-recovery-default-rtdb';
if(process.env.UTR_REC_DEMO!=='1') throw Error('Avviare esclusivamente emulatore locale demo come da README');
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
async function transfer(owner,room,p,counters=null) {
  if(counters)counters.transactions++;
  const location=ref(owner.db,route(room));
  // Keep data subscribed until completion: get() alone did not prime the callback view.
  let stop=()=>{};
  try {
    await new Promise((resolve,reject)=>{stop=onValue(location,s=>s.exists()?resolve():reject(new Error('Fixture assente')),reject); if(counters)counters.listenerStarts++;});
    let result='unknown';
    const commit=await runTransaction(location,current=>{
      if(counters)counters.transactionCallbacks++;
      const verdict=planRecovery(current,p);result=verdict.status;
      return verdict.next;
    },{applyLocally:false});
    return commit.committed?'committed':result;
  } finally {stop();if(counters)counters.listenerStops++;}
}
function observe(client,room,tail) {
  let stop=()=>{},count=0, fatal=false;
  const first=new Promise((resolve,reject)=>{
    stop=onValue(ref(client.db,route(room,tail)), snap=>{count++;resolve(snap.val());}, error=>{fatal=true;reject(error);});
  });
  return {first,count:()=>count,error:()=>fatal,stop:()=>stop()};
}

export {initializeApp,deleteApp,getAuth,connectAuthEmulator,updateCurrentUser,getDatabase,connectDatabaseEmulator,ref,set,onValue,goOffline,host,port,authPort,ns,phone,route,rest,read,content,seed,transfer,observe};
