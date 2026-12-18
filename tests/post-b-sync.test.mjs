import test from 'node:test';
import assert from 'node:assert/strict';
import {GameplayWire} from '../dist/network/gameplay-wire.js';
import {canonical} from '../dist/network/gameplay-port.js';

const room='0011223344556677', root='rooms/'+room;
const source=(u,stamp='current',epoch='current_epoch')=>({
  epoch,generation:'gen',stamp,revision:7,payload:canonical({kind:'choice',id:'vote', slot:u})
});
function fixture({lostConfirmation=false,oldEpoch=false,parallel=false}={}){
 const b=['a','b','c'].map(p=>({epoch:'current_epoch',generation:'gen',uid:p,playerId:p}));
 const p={epoch:'current_epoch',generation:'gen',stamp:'current',revision:7,payload:'{}',previous:'none'};
 const inbox={a:{a1:source('a',parallel?'current':'old',oldEpoch?'past_epoch':'current_epoch')},b:{b1:source('b')}};
 const receipt={};
 const rootData={gamePublic:p,gameInbox:inbox,gameReceipts:receipt,gameAcks:{a:'current',b:'current',c:'current'}};
 const writes=[],effects=[];
 const read=path=>path.split('/').slice(2).reduce((x,k)=>x?.[k],rootData)??null;
 const patch=async(path,values)=>{
  assert.equal(path,root);
  writes.push(Object.keys(values));
  for (const [k,v] of Object.entries(values)){
   let dst=rootData;const keys=k.split('/');
   for(const name of keys.slice(0,-1))dst=dst[name]??=(Object.create(null));
   dst[keys.at(-1)]=v;
  }
  if(lostConfirmation&&writes.length===1)throw Error('response lost after server commit');
 };
 const t={uid:'host',readServer:async path=>structuredClone(read(path)),write:(path,value)=>patch(root,{[path.slice(root.length+1)]:value}),update:patch,subscribe:()=>()=>{}};
 const state={phase:'active',retry(){},syncUncertain(){throw Error('Unexpected pause');}};
 const m={code:room,session:state,verifiedGameplayBindings:async()=>b,confirmGameplayAuthority:async()=>{},realignGameplayRoster:async()=>{},verifyGameplayReturnBindings:async()=>{}};
 const context={a:'same round',b:'same round',c:'same round'};
 const bridge={revision:7,hostView:()=>({}),align(){},suspend(){},tabletView:()=>({phase:'vote'}),phoneView:()=>({}),
  parallelChoices:binding=>parallel&&context[binding.uid]?new Map([[JSON.stringify([binding.uid,'vote']),context[binding.uid]]]):new Map(),
  host(){return {status:'accepted',revision:++this.revision};},
  submit(binding,request){
   effects.push([binding.uid,request.id]);return {status:'accepted',revision:++this.revision};
 }};
 const w=new GameplayWire(t,m,bridge);
 w.current=p;
 if(parallel)w.frames=[{photo:p,contexts:new Map(b.map(v=>[v.uid,{player:v.playerId,choices:bridge.parallelChoices(v)}]))}];
 return {w,p,writes,effects,rootData,context};
}
for(const [title, options] of [
 ['a queued command from a prior projection',{}],
 ['a queued command from a prior projection with lost confirmation',{lostConfirmation:true}],
 ['a simulated command from a prior epoch',{oldEpoch:true}],
])test('POST-10: '+title+' cannot invalidate a valid peer',async()=>{
 const {w,p,writes,effects,rootData}=fixture(options);
 try{
  await w.step();
  assert.deepEqual(writes,[['gameReceipts/a/a1']]);
  assert.deepEqual(rootData.gamePublic,p);
  assert.deepEqual(JSON.parse(rootData.gameReceipts.a.a1),{status:'stale',revision:7});
  assert.deepEqual(effects,[]);
  await w.step();
  await w.step();
  assert.deepEqual(effects,[['b','b1']]);
  assert.deepEqual(JSON.parse(rootData.gameReceipts.b.b1),{status:'accepted',revision:8});
  assert.equal(writes.length,2);
 }finally{w.close();}
});


for(const variant of ['same decision','changed decision','lost authorization','old generation','different choice']){
 test('POST-B-C: '+variant+' after a peer publication',async()=>{
  const {w,writes,effects,rootData,context}=fixture({parallel:true});
  // b already queued legitimately. Its latest ACK may remain old.
  rootData.gameAcks.c='prior';
  if(variant==='old generation')rootData.gameInbox.b.b1.generation='past';
  if(variant==='different choice')rootData.gameInbox.b.b1.payload=canonical({kind:'choice',id:'other',slot:'b'});
  try{
   if(variant==='changed decision')context.b='new round';
   if(variant==='lost authorization')delete context.b;
   await w.step();await w.step();await w.step();
   assert.deepEqual(effects,variant==='same decision'?[['a','a1'],['b','b1']]:[['a','a1']]);
   assert.equal(JSON.parse(rootData.gameReceipts.b.b1).status,variant==='same decision'?'accepted':'stale');
   assert.equal(writes.length,2);
  }finally{w.close();}
 });
}
test('POST-B-C: the host is not gated by missing per-view ACKs',async()=>{
 const {w,rootData}=fixture();
 rootData.gameInbox={};rootData.gameAcks={};
 try{assert.deepEqual(await w.hostAction({kind:'tick',elapsedMs:1000}),{status:'accepted',revision:8});}
 finally{w.close();}
});

test('POST-B-C: domain combat choices retain identity only within the same open round',async()=>{
 const {startLocal}=await import('../dist/game/f5/local-session.js');
 const {setup,suggest}=await import('../dist/game/f5/local-config.js');
 const g=startLocal(setup(3,['Uno','Due','Tre'],suggest(3),[]),'memory',{seed:9});
 const board=id=>assert.equal(g.boardAction(id),undefined,id);
 const action=(p,s,id)=>assert.equal(g.phoneAction(p,s,id),undefined,id);
 board('begin');board('step');board('mutiny-open');
 action('p1',undefined,'request:no');action('p2',undefined,'request:no');
 board('mutiny-apply');board('step');
 assert.equal(g.propose('p0','111'),undefined);
 board('planet');
 assert.equal(g.dispatch('p0',['s0','s2'],0),undefined);
 for(const room of ['d1_r1','d1_r2','d1_r3']){
  action('p0','s0','move:'+room);action('p1','s2','move:'+room);
 }
 assert.equal(g.parallelChoices('p1').size,0,'reinforcement waits its round');
 action('p0','s0','defend');board('round');
 const second=g.parallelChoices('p1').get('["s2","defend"]');
 assert.ok(second);
 action('p0','s0','defend');
 assert.equal(g.parallelChoices('p1').get('["s2","defend"]'),second);
 action('p1','s2','defend');
 assert.equal(g.parallelChoices('p1').size,0,'sealed round no longer accepts choices');
 board('round');
 const third=g.parallelChoices('p1').get('["s2","defend"]');
 assert.ok(third);
 assert.notEqual(third,second,'same button cannot target the next round');
});
