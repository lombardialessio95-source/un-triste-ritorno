import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {serve} from '../server.mjs';
if(process.env.UTR_RESUME_DEMO!=='1')throw Error('Richiesto avvio isolato Auth/RTDB demo su loopback');
const require=createRequire(import.meta.url);
const {initializeApp,deleteApp}=require('firebase/app');
const {getAuth,connectAuthEmulator,signInAnonymously,getIdToken}=require('firebase/auth');
const {getDatabase,connectDatabaseEmulator,ref,get,set,goOffline,onValue}=require('firebase/database');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const host='127.0.0.1',ports={auth:19259,db:19260},projectId='demo-utr-resume',ns=projectId+'-default-rtdb';
async function client(){
  const app=initializeApp({projectId,apiKey:'fixture-only',databaseURL:'http://'+host+':'+ports.db+'?ns='+ns},randomUUID());
  try{
    const auth=getAuth(app);connectAuthEmulator(auth,'http://'+host+':'+ports.auth,{disableWarnings:true});
    const user=(await signInAnonymously(auth)).user;
    const db=getDatabase(app);connectDatabaseEmulator(db,host,ports.db);
    return {user,uid:user.uid,db,stop:async()=>{goOffline(db);await deleteApp(app);}};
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
  }finally{await Promise.all(clients.map(c=>c.stop()));await browser?.close();server?.close();}
});
