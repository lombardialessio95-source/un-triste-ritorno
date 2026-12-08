import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {serve} from '../server.mjs';
import {planRecovery} from "./wire.mjs";
if(process.env.UTR_RESUME_DEMO!=='1')throw Error('Richiesto avvio isolato Auth/RTDB demo su loopback');
const require=createRequire(import.meta.url);
const {initializeApp,deleteApp}=require('firebase/app');
const {getAuth,connectAuthEmulator,signInAnonymously,getIdToken,signOut}=require('firebase/auth');
const {getDatabase,connectDatabaseEmulator,ref,get,set,runTransaction,goOffline,onValue}=require('firebase/database');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const host='127.0.0.1',ports={auth:19259,db:19260},projectId='demo-utr-resume',ns=projectId+'-default-rtdb';
async function client(){
  const app=initializeApp({projectId,apiKey:'fixture-only',databaseURL:'http://'+host+':'+ports.db+'?ns='+ns},randomUUID());
  try{
    const auth=getAuth(app);connectAuthEmulator(auth,'http://'+host+':'+ports.auth,{disableWarnings:true});
    const user=(await signInAnonymously(auth)).user;
    const db=getDatabase(app);connectDatabaseEmulator(db,host,ports.db);
    return {user,uid:user.uid,db,stop:async()=>{goOffline(db);try{await signOut(auth);}finally{await deleteApp(app);}}};
  }catch(e){await deleteApp(app);throw e;}
}
const scoped=(c,room,trail='')=>ref(c.db,'sessions/'+room+trail);
const read=(c,room,trail='')=>get(scoped(c,room,trail)).then(s=>s.val());
const write=(c,room,trail,data)=>set(scoped(c,room,trail),data);
async function authorizedRead(c,room,uid){
  const u=new URL('http://'+host+':'+ports.db+'/sessions/'+room+'/views/'+uid+'.json');
  u.searchParams.set('ns',ns);u.searchParams.set('auth',await getIdToken(c.user));
  const r=await fetch(u,{redirect:'error'});await r.body?.cancel();return r.status;
}
async function browserSeat(page,origin,name) {
  await page.goto(origin+'/lab.mjs');await page.evaluate(async name=>{
    const {ResumeLab}=await import('/lab.mjs');
    window.lab=await ResumeLab.connect(name);window.codes={};
  },name);
}
for(const n of [3,12])test(n+' posti: IDB reale, Auth/RTDB reali, riallineamento dalla conferma osservata', {timeout:30000},async t=>{
  const clients=[];let browser,server,listenMade=0,listenStopped=0,ops=0;
  try {
    const served=await serve();server=served.server;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
    const context=await browser.newContext();
    const [tablet,old,...phones]=await Promise.all(Array.from({length:n+2},async()=>{const c=await client();clients.push(c);return c;}));
    const uids=phones.map(x=>x.uid),name='sdk'+n;
    const a=await context.newPage();await browserSeat(a,served.origin,name);
    const archived=await a.evaluate(async n=>{
      const time=performance.now();await lab.create(n,(id,code)=>codes[id]=code);
      return {codes,board:lab.board(),initialWriteMs:performance.now()-time};
    },n);
    await write(tablet,archived.board.room,'',{owner:tablet.uid,summary:{phase:'test-prima',effects:99},views:{[old.uid]:{participant:'p1',revision:1}}});ops++;
    assert.equal((await read(old,archived.board.room,'/views/'+old.uid)).revision,1);ops++;
    await a.close();
    const b=await context.newPage();await browserSeat(b,served.origin,name);
    const start=performance.now();
    const prepared=await b.evaluate(async ({codes,uids})=>{
      const t=performance.now();const initial=await lab.restore();const idbRestoreMs=performance.now()-t;
      const t0=performance.now();
      for(let i=0;i<uids.length;i++){
        const player='p'+(i+1),permit=await lab.permit(uids[i],player,codes[player]);
        if(lab.recover(permit).status!=='committed')throw Error('binding');
      }
      const views=Object.fromEntries(uids.map(uid=>{
        const s=lab.scope(uid);return [uid,{participant:s.playerId,revision:s.revision,objective:s.personal.objective}];
      }));
      return {initial,views,before:lab.resume(),room:lab.board().room,idbRestoreMs,localRecoveryMs:performance.now()-t0};
    },{codes:archived.codes,uids});
    assert.notEqual(prepared.room,archived.board.room);
    assert.equal(prepared.initial.effects,0);assert.equal(prepared.before,false);
    // Browser gives only explicitly mapped projections, not the backing checkpoint or contacts.
    const wire={owner:tablet.uid,summary:{phase:'aligning',effects:prepared.initial.effects},views:prepared.views};
    await write(tablet,prepared.room,'',wire);ops++;
    assert.equal(await authorizedRead(old,prepared.room,phones[0].uid),401);ops++;
    assert.equal(await authorizedRead(phones[1],prepared.room,phones[0].uid),401);ops++;
    const barrierStart=performance.now();
    for(let i=0;i<phones.length;i++){
      const c=phones[i];
      const projection=await read(c,prepared.room,'/views/'+c.uid);ops++;
      assert.equal(projection.participant,'p'+(i+1));assert.equal(projection.objective,'obiettivo-demo-'+(i+1));
      await write(c,prepared.room,'/acks/'+c.uid,projection.revision);ops++;
    }
    const acks=await read(tablet,prepared.room,'/acks');ops++;
    const resumed=await b.evaluate(acks=>{
      for(const [uid,rev] of Object.entries(acks)){
        const current=lab.scope(uid);
        if(!current||current.revision!==rev||!lab.ack(uid,current))return false;
      }
      return lab.resume();
    },acks);
    assert.equal(resumed,true);
    const guard=phones[0];let ready;
    const event=new Promise(resolve=>{ready=resolve});
    const off=onValue(scoped(guard,prepared.room,'/views/'+guard.uid),snap=>ready(!!snap.val()),()=>ready(false));listenMade++;
    try{assert.equal(await event,true);}finally{off();listenStopped++;}
    t.diagnostic(JSON.stringify({n,authAccounts:clients.length,initialWriteMs:archived.initialWriteMs,
      restoreMs:prepared.idbRestoreMs,localRecoveryMs:prepared.localRecoveryMs,barrierSdkMs:performance.now()-barrierStart,
      endToEndMs:performance.now()-start,projectionBytes:Buffer.byteLength(JSON.stringify(wire)),
      logicalOps:ops,explicitListenersCreated:listenMade,explicitListenersStopped:listenStopped}));
    assert.equal(listenMade,listenStopped);
  }finally{
    const settled=await Promise.allSettled(clients.map(c=>c.stop()));
    try{await browser?.close();}finally{if(server)await new Promise(resolve=>server.close(resolve));}
    assert.ok(settled.every(x=>x.status==='fulfilled'),'cleanup SDK incompleto');
  }
});

for(const n of [3,12])test(n+' posti: ponte REC-C dal checkpoint IDB, SDK e conferme correnti', {timeout:30000},async t=>{
  const clients=[];let browser,server,started=0,removed=0,tx=0;
  try {
    const site=await serve();server=site.server;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
    const context=await browser.newContext();
    const [tablet,old,...phones]=await Promise.all(Array.from({length:n+2},async()=>{const c=await client();clients.push(c);return c;}));
    const name='rec-bridge'+n, source=await context.newPage();
    await browserSeat(source,site.origin,name);
    const initial=await source.evaluate(async n=>{
      await lab.create(n,(id,code)=>codes[id]=code);
      const view=lab.board();return {codes,epoch:view.epoch,room:view.room};
    },n);
    await source.close();
    const page=await context.newPage();await browserSeat(page,site.origin,name);
    const restored=await page.evaluate(()=>lab.restore());
    assert.notEqual(restored.epoch,initial.epoch);assert.notEqual(restored.room,initial.room);
    const room=restored.room, root='bridgeRooms/'+room;
    const db=(c,tail='')=>ref(c.db,root+tail);
    const state=Object.fromEntries(phones.map((_c,i)=>['p'+(i+1),{generation:0}]));
    const policy={owner:tablet.uid,epoch:restored.epoch,revision:0,public:{epoch:restored.epoch,revision:0,effects:restored.effects},bindings:state};
    const route=(tail='')=>'http://'+host+':'+ports.db+'/'+root+tail+'.json?ns='+ns;
    // Owner bootstrap for an isolated test namespace, not a production route.
    const seed=await fetch(route(),{method:'PUT',redirect:'error',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(policy)});
    assert.equal(seed.status,200);await seed.body?.cancel();
    const peek=async(c,tail)=>{
      const url=route(tail)+'&auth='+encodeURIComponent(await getIdToken(c.user));
      const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000)});
      if(r.ok)return {status:r.status,data:await r.json()};
      await r.body?.cancel();return {status:r.status,data:null};
    };
    const head=async()=> (await peek(tablet,'')).data;
    await page.exposeFunction('bridgeHead',async requested=>requested===room?head():null);
    await page.exposeFunction('bridgeConfirm',async({uid},requested)=>{
      const c=phones.find(p=>p.uid===uid);
      if(!c||requested!==room)return null;
      const priv=await peek(c,'/private/'+uid), pub=await peek(c,'/public');
      if(!priv.data||!pub.data)return null;
      return {generation:priv.data.generation,playerId:priv.data.playerId,epoch:pub.data.epoch,publicRevision:pub.data.revision};
    });
    await page.exposeFunction('bridgeDispatch',async plan=>{
      const serialized=JSON.stringify(plan);
      assert.doesNotMatch(serialized,/"(?:verifiers|ticket|salt|code)"/);
      assert.ok(Object.values(initial.codes).every(code=>!serialized.includes(code)));
      assert.equal(plan.room,room);
      const location=db(tablet);let stop=()=>{},result='unknown';
      tx++;
      try {
        await new Promise((resolve,reject)=>{stop=onValue(location,s=>s.exists()?resolve():reject(Error('fixture')),reject);started++;});
        const commit=await runTransaction(location,current=>{
          const decision=planRecovery(current,plan);result=decision.status;return decision.next;
        },{applyLocally:false});
        if(!commit.committed&&!['already-committed','committed'].includes(result))return result;
        const current=await head();
        if(current?.outcomes?.[plan.requestId]?.key!==plan.key||current?.bindings?.[plan.playerId]?.uid!==plan.newUid) return 'unknown';
        return commit.committed?'committed':result;
      } finally {stop();removed++;}
    });
    await page.evaluate(()=>{
      window.bridge=lab.connectRecoveryBridge({roomHead:bridgeHead,confirm:bridgeConfirm,dispatch:bridgeDispatch});
    });
    const t0=performance.now();
    const first=await page.evaluate(async({uid,code})=>{
      const denied=await bridge.authorize(uid,'p1','0'.repeat(32));
      window.firstHandle=await bridge.authorize(uid,'p1',code);
      return [denied,await bridge.recover(firstHandle,{simulateMissingReply:true}),await bridge.resume(),lab.resume(),lab.scope(uid)];
    },{uid:phones[0].uid,code:initial.codes.p1});
    assert.deepEqual(first,[null,'uncertain',false,false,null]);
    assert.equal(tx,1);
    assert.equal((await head()).revision,1);
    assert.equal((await peek(old,'/private/'+phones[0].uid)).status,401);
    assert.equal((await peek(phones[1],'/private/'+phones[0].uid)).status,401);
    assert.equal((await peek(phones[0],'/private/'+phones[0].uid)).data.objective,'obiettivo-demo-1');
    assert.deepEqual(await page.evaluate(async()=>[await bridge.recover(firstHandle),await bridge.recover(firstHandle)]),['committed','committed']);
    assert.equal(tx,2);
    const verdict=await page.evaluate(async({uids,codes})=>{
      const starts=[];
      for(let i=1;i<uids.length;i++) {const p='p'+(i+1);starts.push(await bridge.recover(await bridge.authorize(uids[i],p,codes[p])));}
      const noBarrier=await bridge.resume(),a0=await bridge.acknowledge({uid:uids[0]}),premature=await bridge.resume();
      const acks=[];
      for(const uid of uids.slice(1))acks.push(await bridge.acknowledge({uid}));
      return {starts,noBarrier,a0,premature,acks,resumed:await bridge.resume(),effects:lab.board().effects};
    },{uids:phones.map(c=>c.uid),codes:initial.codes});
    assert.ok(verdict.starts.every(x=>x==='committed')&&verdict.a0&&verdict.acks.every(x=>x)&&verdict.resumed);
    assert.equal(verdict.effects,0);assert.equal(verdict.noBarrier,false);assert.equal(verdict.premature,false);
    const final=await head();
    assert.equal(final.revision,n);assert.equal(Object.keys(final.members).length,n);
    assert.equal(tx,n+1);assert.equal(started,removed);
    t.diagnostic(JSON.stringify({n,transactions:tx,explicitListenersCreated:started,explicitListenersStopped:removed,elapsedMs:performance.now()-t0,bytes:Buffer.byteLength(JSON.stringify(final))}));
  }finally{
    const settled=await Promise.allSettled(clients.map(c=>c.stop()));
    try{await browser?.close();}finally{if(server)await new Promise(resolve=>server.close(resolve));}
    assert.ok(settled.every(x=>x.status==='fulfilled'),'cleanup SDK incompleto');
  }
});

import {after} from 'node:test';
after(()=>{
  const snapshot=stage=>process.stdout.write('RISORSE '+stage+': '+JSON.stringify(process.getActiveResourcesInfo().sort())+'\n');
  snapshot('dopo cleanup');
  if(process.env.UTR_RESUME_FORCE_NODE_EXIT==='0') {
    const delayed=setTimeout(()=>snapshot('dopo 2s'),2000);delayed.unref();
  }
});
