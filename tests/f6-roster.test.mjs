import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {chromium} from 'playwright';

test('F6-E01: authenticated roster transitions, voluntary absence, returning phone and survivor restore',{timeout:180000},async()=>{
 const root=resolve('dist');
 const server=createServer(async(req,res)=>{
  try{
   if(req.url==='/')return res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Verifica roster F6</title>');
   const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
   if(!path.startsWith(root+sep))return res.writeHead(404).end();
   const body=await readFile(path);
   res.writeHead(200,{'Content-Type':'text/javascript'}).end(body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{});
  const localURL=url=>{const u=new URL(url);return u.hostname==='127.0.0.1'&&[String(server.address().port),'9000','9099'].includes(u.port);};
  const page=async()=>{
   const c=await browser.newContext({serviceWorkers:'block'});
   await c.route('**/*',r=>localURL(r.request().url())?r.continue():r.abort());
   await c.routeWebSocket(/.*/,w=>{if(localURL(w.url()))w.connectToServer();else w.close();});
   const p=await c.newPage();await p.goto(origin);return p;
  };
  const tablet=await page();
  const evaluate=(fn,args)=>tablet.evaluate(fn,args);
  const setup=async(survivors,initial=false)=>evaluate(async({survivors,initial})=>{
   const [{openGame},{ManagedSession},{LocalAuthority},{prepareGame,SessionMotor,DOMAIN_VERSION},{GameplayWire},{successor},{recordDeaths}]=await Promise.all([
    import('/network/firebase-sdk.mjs'),import('/network/managed-session.js'),import('/saves/local-authority.js'),
    import('/game/f5/session-port.js'),import('/network/gameplay-wire.js'),import('/saves/persistent.js'),import('/game/f1/crew.js')
   ]);
   const prepared=await prepareGame(['Alfa','Beta','Gamma','Delta']);
   const initialCP=prepared.checkpoint;
   const ids=initialCP.players.map(p=>p.playerId),snapshot=structuredClone(initialCP.domain.snapshot);
   if(!initial){
    let c={...snapshot.campaign,initialBoundary:false,turn:2,phase:'opening'};
    if(survivors<4){
     const gone=c.slots.filter(s=>!ids.slice(0,survivors).includes(s.holder));
     c={...c,slots:c.slots.map(s=>gone.includes(s)?{...s,deaths:1,incarnation:2}:s)};
     const deaths=recordDeaths(c,gone.map(s=>({slot:s.id,public:true})));
     if(deaths.reason||deaths.state.slots.filter(s=>s.life==='eliminated').length!==gone.length)throw Error('Invalid death fixture');
     c=deaths.state;
    }
    snapshot.campaign={...c,phase:'boundary'};
   }
   const cp=initial?initialCP:await successor(initialCP,0,crypto.randomUUID(),{version:DOMAIN_VERSION,snapshot});
   const authority=await LocalAuthority.open(cp.campaignId,cp,undefined,initial?undefined:{digest:cp.digest,replace:false});
   const t=await openGame();
   let wire;
   const m=await ManagedSession.open(t,authority,()=>wire?.kick());
   const bridge=m.attachGameplay((s,e)=>{
    let motor=new SessionMotor(s,e);
    if(survivors!==4||initial)return motor;
    let applied=0,paused=true;
    // Defined only in the test entry point: run real F1 second-death logic
    // against a deterministic ongoing round, then advance to its boundary.
    // This deliberately does not simulate an entire dungeon encounter.
    return {
     revision:()=>applied+motor.revision(),
     expectedPlayers:()=>motor.expectedPlayers(),
     publicView:()=>motor.publicView(),personalView:id=>motor.personalView(id),hostView:()=>motor.hostView(),
     checkpoint:()=>motor.checkpoint(),
     setPaused:value=>{paused=value;motor.setPaused(value);},
     submit:(id,q)=>{const r=motor.submit(id,{...q,revision:q.revision-applied});return {...r,revision:r.revision+applied};},
     host(q){
      if(q.action.kind!=='test-death'){
       const r=motor.host({...q,revision:q.revision-applied});return {...r,revision:r.revision+applied};
      }
      if(paused||q.epoch!==e||q.revision!==motor.revision()+applied)throw Error('Fixture action not valid');
      const current=structuredClone(motor.checkpoint().snapshot);
      const gone=current.campaign.slots.filter(x=>x.holder===q.action.player&&x.life==='active');
      const c={...current.campaign,phase:'opening',slots:current.campaign.slots.map(x=>gone.includes(x)?{...x,deaths:1,incarnation:2}:x)};
      const d=recordDeaths(c,gone.map(x=>({slot:x.id,public:true})));
      if(d.reason||d.state.slots.some(x=>x.holder===q.action.player&&x.life!=='eliminated'))throw Error('Fixture did not eliminate player');
      current.campaign={...d.state,phase:'boundary'};
      applied+=motor.revision()+1;
      motor=new SessionMotor(current,e);motor.setPaused(paused);
      return {status:'accepted',revision:applied};
     }
    };
   },DOMAIN_VERSION);
   wire=new GameplayWire(t,m,bridge);
   globalThis.f6={m,wire,t,root:'rooms/'+m.code};
   wire.start();
   return {room:m.code,ids,codes:prepared.codes.map(x=>x.code),checkpoint:cp.checkpointId};
  },{survivors,initial});
  const phones=[];
  const wait=async(fn,label)=>{const deadline=Date.now()+20000;while(!await fn()){
   if(Date.now()>deadline){
    const tabletState=await evaluate(async()=>{
     const stamp=(await f6.t.readServer(f6.root+'/gamePublic'))?.stamp;
     const acks=await f6.t.readServer(f6.root+'/gameAcks');
     return {phase:f6.m.session.phase,roster:f6.m.session.roster.length,ready:f6.wire.ready,failed:f6.wire.failed,photoPublished:!!stamp,matchingAcks:Object.values(acks??{}).filter(ack=>stamp===ack).length};
    }).catch(()=>null);
    const phoneState=await Promise.all(phones.map(p=>p.evaluate(()=>({canSend:!!f6.r?.canSend,gotProjection:!!f6.personal,acks:f6.acks})).catch(()=>null)));
    throw Error('Timeout '+label+'; '+JSON.stringify({tabletState,phoneState}));
   }
   await new Promise(ok=>setTimeout(ok,80));
  }};
  async function join(f,i){
   const p=await page();phones.push(p);
   const uid=await p.evaluate(async({room,playerId,i})=>{
    const [{openGame},{requestJoin},{PhoneReadiness},{photo}]=await Promise.all([
     import('/network/firebase-sdk.mjs'),import('/network/rooms.js'),import('/network/readiness.js'),import('/network/gameplay-wire.js')
    ]);
    const t=await openGame(),root='rooms/'+room;
    await requestJoin(t,room,'Terminale '+i);
    globalThis.f6={t,root,view:null,acks:0};
    globalThis.attach=()=>{
     const r=new PhoneReadiness(t,room,playerId,async()=>true,()=>{},()=>void ack(),5000,true);
     f6.r=r;
     let v;
     async function ack(){
      if(!r.canSend||!v||r.generation!==v.generation||f6.view===v.stamp)return;
      try{await t.write(root+'/gameAcks/'+t.uid,v.stamp);f6.view=v.stamp;f6.acks++;}catch{/* Wait for next authoritative snapshot */}
     }
     f6.off=t.subscribe(root+'/gamePrivate/'+t.uid,x=>{v=photo(x);f6.personal=v?JSON.parse(v.payload).personal:null;if(!v)f6.view=null;void ack();},()=>{f6.personal=null;f6.view=null;});
     r.start();
    };
    return t.uid;
   },{room:f.room,playerId:f.ids[i],i});
   const admitted=await evaluate(({uid,id,code})=>f6.m.recover(uid,id,code),{uid,id:f.ids[i],code:f.codes[i]});
   assert.equal(admitted.playerId,f.ids[i]);
   await p.evaluate(()=>attach());
   return {p,uid};
  }
  const begin=async()=>{await wait(()=>evaluate(()=>!!f6.m.presence.current),'tablet presence');await evaluate(()=>f6.m.begin());};
  const ready=label=>wait(()=>evaluate(()=>f6.wire.ready),label);
  const session=()=>evaluate(()=>f6.t.readServer(f6.root+'/session'));
  const close=async()=>{
   await Promise.all(phones.splice(0).map(async p=>{await p.evaluate(async()=>{f6.r?.close();f6.off?.();await f6.t.close();}).catch(()=>{});await p.context().close();}));
   await evaluate(async()=>{f6.wire.close();await f6.m.close();await f6.t.close();});
  };
  // The minimum applies to genesis, never to mere connectedness.
  const fresh=await setup(4,true);
  await join(fresh,0);await join(fresh,1);
  await wait(()=>evaluate(()=>!!f6.m.presence.current),'fresh tablet presence');
  await assert.rejects(evaluate(()=>f6.m.begin()),/giocatore atteso/);
  await close();

  const f=await setup(4),devices=[];
  for(let i=0;i<4;i++)devices.push(await join(f,i));
  await begin();await ready('4 active');
  assert.equal((await session()).count,4);
  const before=(await session()).generation;
  const absence=absent=>evaluate(async absent=>f6.wire.hostAction({kind:'administration',contested:false,change:{kind:'temporaryControl',absent,transfers:[]}}),absent);
  assert.equal((await absence([f.ids[3]])).status,'accepted');
  await wait(async()=>{const s=await session();return s.phase==='active'&&s.generation!==before&&s.count===3&&await evaluate(()=>f6.wire.ready);},'voluntary absence realigned');
  await wait(()=>devices[3].p.evaluate(()=>f6.personal===null&&f6.view===null&&!f6.r.canSend),'removed private view');
  assert.equal((await absence([])).status,'accepted');
  await wait(async()=>{const s=await session();return s.phase==='active'&&s.count===4&&await evaluate(()=>f6.wire.ready);},'same terminal returns after refusal to acknowledge absent roster');
  await wait(()=>devices[3].p.evaluate(()=>f6.personal?.name==='Delta'&&f6.r.canSend),'same terminal restored');
  assert.equal((await absence([f.ids[3]])).status,'accepted');
  await wait(async()=>{const s=await session();return s.phase==='active'&&s.count===3&&await evaluate(()=>f6.wire.ready);},'second voluntary absence');
  await devices[3].p.evaluate(()=>f6.r.availability(false));
  await wait(async()=>{const p=await evaluate(uid=>f6.t.readServer(f6.root+'/presence/'+uid),devices[3].uid);return p?.links[p.current]==='gone';},'absent terminal offline');
  assert.equal((await session()).phase,'active');
  assert.equal(await evaluate(()=>f6.m.authority.consolidated.players.length),4);
  const replacement=await join(f,3);
  await ready('replacement bound but absent');
  assert.equal((await session()).count,3);
  await assert.rejects(devices[3].p.evaluate(()=>f6.t.readServer(f6.root+'/gamePrivate/'+f6.t.uid)),/permission_denied/);
  assert.equal((await absence([])).status,'accepted');
  await wait(async()=>{const s=await session();return s.phase==='active'&&s.count===4&&await evaluate(()=>f6.wire.ready);},'voluntary return realigned');
  await wait(()=>replacement.p.evaluate(()=>f6.personal?.name==='Delta'),'replacement own private projection');
  await devices[1].p.evaluate(()=>f6.r.availability(false));
  await wait(()=>evaluate(()=>f6.m.session.phase==='suspended'&&!f6.wire.ready),'unexpected loss pauses');
  await devices[1].p.evaluate(()=>f6.r.availability(true));
  await ready('unexpected loss recovered with same roster');
  assert.equal((await session()).count,4);
  for(let n=3;n>=1;n--){
   const gen=(await session()).generation;
   const receipt=await evaluate(player=>f6.wire.hostAction({kind:'test-death',player}),f.ids[n]);
   assert.equal(receipt.status,'accepted');
   await wait(async()=>{const s=await session();return s.phase==='active'&&s.generation!==gen&&s.count===n&&await evaluate(()=>f6.wire.ready);},'live death to '+n+' survivor(s)');
   assert.equal(await evaluate(()=>f6.m.authority.consolidated.players.length),4);
  }
  assert.equal((await evaluate(()=>f6.wire.hostAction({id:'begin'}))).status,'accepted');
  await ready('continued live with one survivor');
  await close();

  // Cold resume: report absence at the restored boundary, not after forcing
  // every historical terminal to join. The minimum of three applies here.
  const cold=await setup(4);
  for(let i=0;i<3;i++)await join(cold,i);
  const prepare=absent=>evaluate(absent=>f6.wire.prepareRestoredAbsences({kind:'administration',contested:false,change:{kind:'temporaryControl',absent,transfers:[]}}),absent);
  assert.equal((await prepare([cold.ids[2],cold.ids[3]])).status,'rejected');
  assert.equal((await prepare([cold.ids[3]])).status,'accepted');
  assert.equal(await evaluate(()=>f6.m.session.phase),'waiting');
  assert.equal(await evaluate(()=>f6.m.authority.consolidated.checkpointId),cold.checkpoint);
  await begin();await ready('cold absence with three actual phones');
  assert.equal((await session()).count,3);
  const saved=await evaluate(id=>{
   const cp=f6.m.authority.consolidated;
   return [cp.players.length,cp.generation,cp.domain.snapshot.campaign.players.find(p=>p.id===id)?.absent];
  },cold.ids[3]);
  assert.deepEqual(saved,[4,2,true]);
  await close();

  // Genuine domain recording of second deaths; historical campaign membership
  // is retained; the synthetic saves exercise new rooms with real Auth/RTDB.
  for(const n of [2,1]){
   const restored=await setup(n);
   for(let i=0;i<n;i++)await join(restored,i);
   await begin();await ready('restored '+n+' survivors');
   assert.equal((await session()).count,n);
   assert.deepEqual(await evaluate(()=>[f6.m.authority.consolidated.players.length,f6.m.authority.consolidated.checkpointId]),[4,restored.checkpoint]);
   assert.equal((await evaluate(()=>f6.wire.hostAction({id:'begin'}))).status,'accepted');
   await ready('continued turn '+n);
   assert.equal((await session()).count,n);
   await close();
  }
 }finally{
  await browser?.close();await new Promise(ok=>server.close(ok));
 }
});
