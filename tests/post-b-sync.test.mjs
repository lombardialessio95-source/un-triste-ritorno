import test from 'node:test';
import assert from 'node:assert/strict';
import {GameplayWire} from '../dist/network/gameplay-wire.js';
import {canonical} from '../dist/network/gameplay-port.js';

const room='0011223344556677', root='rooms/'+room;
const source=(u,stamp='current',epoch='current_epoch')=>({
  epoch,generation:'gen',stamp,revision:7,payload:canonical({kind:'choice',id:'vote', slot:u})
});
function fixture({lostConfirmation=false,oldEpoch=false}={}){
 const b=['a','b','c'].map(p=>({epoch:'current_epoch',generation:'gen',uid:p,playerId:p}));
 const p={epoch:'current_epoch',generation:'gen',stamp:'current',revision:7,payload:'{}',previous:'none'};
 const inbox={a:{a1:source('a','old',oldEpoch?'past_epoch':'current_epoch')},b:{b1:source('b')}};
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
 const m={code:room,session:state,verifiedGameplayBindings:async()=>b,confirmGameplayAuthority:async()=>{},realignGameplayRoster:async()=>{}};
 const bridge={revision:7,align(){},suspend(){},tabletView:()=>({phase:'vote'}),phoneView:()=>({}),submit(binding,request){
   effects.push([binding.uid,request.id]);return {status:'accepted',revision:++this.revision};
 }};
 const w=new GameplayWire(t,m,bridge);
 w.current=p;
 return {w,p,writes,effects,rootData};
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
