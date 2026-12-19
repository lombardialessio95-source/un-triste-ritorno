import assert from 'node:assert/strict';
import test from 'node:test';
import {createCampaign,roles} from '../dist/game/f1/index.js';
import {EVENTS,drawSpaceEvent,emptySpaceEvents,isSpaceEventAdmissible,
  openSpaceEvent,resolveSpaceEvent,privateSpaceEvent,publicSpaceEvent,advanceSpaceEvents,
  chooseBoardService,decideCurseRepair,permitsBoardService,suppressesMutiny} from '../dist/game/f4/events.js';

const rewardPool=[{slot:'weapon',rarity:'common'}];
const options={rewardPool,canGrantHint:true,canGrantPrivateHint:true,random:{between:(state,min,max)=>{
  const value=state.rolls[state.index]??min;
  assert.ok(value>=min&&value<=max,'fixture RNG out of bounds: '+value+' in '+min+'–'+max);
  return {state:{...state,index:state.index+1},value};
}}};
function fixture(){
  const p=roles.map((role,i)=>({id:'p'+i,name:'P'+i}));
  const setup={id:'s',players:p,assignments:roles.map((role,i)=>({role,id:'s'+i,label:'Personaggio '+i,holder:p[i].id})),
    baseHp:Object.fromEntries([...roles,'ensign'].map(r=>[r,100]))};
  const base=createCampaign(setup);
  const owned={id:'gift',slot:'weapon',rarity:'common'};
  return {campaign:{...base,phase:'encounter',ship:{hull:80,fuel:10,materials:10,medical:10},
    slots:base.slots.map((s,i)=>i===1?{...s,hp:70,equipment:[owned.id]}:s)},
    catalog:[owned],events:emptySpaceEvents(),random:{index:0,rolls:[]}};
}
function checked(result){assert.equal(result.ok,true,JSON.stringify(result));return result.world;}
function start(w,id,rolls=[]){
  const pool=EVENTS.filter(x=>x.category===id[0]&&isSpaceEventAdmissible(w,x.id,options));
  const i=pool.findIndex(x=>x.id===id);
  assert.ok(i>=0,'ineligible '+id);
  return openSpaceEvent({...w,random:{index:0,rolls:[{P:1,N:11,D:26,S:66}[id[0]],i,...rolls]}},options);
}
const choose=(w,p,opt,extra={})=>resolveSpaceEvent(w,p,{kind:'choose',option:opt,...extra},options);
const consult=(w,opt)=>resolveSpaceEvent(w,'p1',{kind:'consult',option:opt},options);
const vote=(w,p,opt,extra={})=>resolveSpaceEvent(w,p,{kind:'secret',option:opt,...extra},options);
function step(w,phase,turn=w.campaign.turn){return {...w,campaign:{...w.campaign,phase,turn}};}


// One deterministic legal cycle per catalogue entry; rare starting state only.
// The existing F4 tests separately check exact effects and alternative branches.
for(const {id,title,intro} of EVENTS)test(id+' · '+title,()=>{
 const before=fixture();
 if(id==='S03'){
   assert.equal(isSpaceEventAdmissible(before,id,options),false);
   for(const roll of [66,100])assert.notEqual(drawSpaceEvent({...before,random:{index:0,rolls:[roll,0]}},options).id,id);
   return;
 }
 assert.equal(isSpaceEventAdmissible(before,id,options),true);
 let w=checked(start(before,id));
 assert.equal(w.events.encounterTurn,before.campaign.turn);
 assert.equal(openSpaceEvent(w,options).ok,false);
 const hidden=['D04','D08','S08','S09'].includes(id);
 if(w.events.pending){
   const pub=publicSpaceEvent(w);
   if(hidden){assert.equal(pub.pending,null);assert.equal(pub.result,null);}
   else{assert.equal(pub.pending.id,id);assert.equal(pub.pending.title,title);assert.equal(pub.pending.intro,intro);}
 }
 for(let step=0;w.events.pending&&step<24;step++){
   let applied=false;
   for(const {id:person} of w.campaign.players){
     const pv=privateSpaceEvent(w,person);if(!pv)continue;
     let action;
     if(pv.consult.length)action={kind:'consult',option:pv.consult[0]};
     else if(pv.choice.length){
       const preferred={D07:'cooperate',D08:'medical',D09:'pay',D10:'0',D13:'accept',D15:'decline',S04:'retreat',S05:'accept',S08:'share',S09:'accept'}[id];
       const pick=pv.choice.includes(preferred)?preferred:pv.choice[0];
       action={kind:pv.kind,option:pick,...(pv.ownSlots.length===1?{slot:pv.ownSlots[0]}:{})};
     }else if(pv.substitutes.length)action={kind:'appoint',option:pv.substitutes[0]};
     if(!action)continue;
     w=checked(resolveSpaceEvent(w,person,action,options));applied=true;break;
   }
   assert.equal(applied,true,'no authorized decision available for '+id);
 }
 assert.equal(w.events.pending,null);
 const result=publicSpaceEvent(w).result;
 assert.equal(result?.id,id);
 assert.equal(result?.turn,before.campaign.turn);
 assert.ok(result?.summary.trim());
 assert.equal(openSpaceEvent(w,options).ok,false);
 assert.equal(resolveSpaceEvent(w,'p0',{kind:'choose',option:'accept'},options).ok,false);
});
