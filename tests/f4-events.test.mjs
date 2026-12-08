import assert from 'node:assert/strict';
import test from 'node:test';
import {createCampaign,roles} from '../dist/game/f1/index.js';
import {EVENTS,drawSpaceEvent,emptySpaceEvents,isSpaceEventAdmissible,
  openSpaceEvent,resolveSpaceEvent,privateSpaceEvent,publicSpaceEvent,advanceSpaceEvents,
  chooseBoardService,decideCurseRepair,permitsBoardService,suppressesMutiny} from '../dist/game/f4/events.js';

const rewardPool=[{slot:'weapon',rarity:'common'}];
const options={rewardPool,canGrantHint:true,random:{between:(state,min,max)=>{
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

test('F4 catalog preserves 45 approved names and weights; unresolved investigation never selected',()=>{
  const w=fixture();
  assert.deepEqual(['P','N','D','S'].map(k=>EVENTS.filter(e=>e.category===k).length),[10,10,15,10]);
  assert.equal(new Set(EVENTS.map(e=>e.id)).size,45);
  assert.equal(isSpaceEventAdmissible(w,'S03',options),false);
  assert.equal(isSpaceEventAdmissible({...w,campaign:{...w.campaign,ship:{...w.campaign.ship,fuel:1}}},'N02',options),false);
  assert.equal(drawSpaceEvent({...w,random:{index:0,rolls:[1,0]}},options).id,'P01');
});
test('automatic events run once and apply capped losses, damage, recovery and equipment identity',()=>{
  let w=fixture(),gain=checked(start(w,'P01',[100,2,2,3]));
  assert.deepEqual(gain.campaign.ship,{hull:80,fuel:12,materials:12,medical:13});
  assert.equal(openSpaceEvent(gain,options).ok,false);
  const limited={...w,campaign:{...w.campaign,ship:{...w.campaign.ship,fuel:2}}};
  assert.equal(checked(start(limited,'N02',[2])).campaign.ship.fuel,1);
  const empty={...w,campaign:{...w.campaign,ship:{...w.campaign.ship,materials:0}}};
  assert.equal(checked(start(empty,'N01',[51,15])).campaign.ship.hull,68);
  assert.deepEqual(checked(start(w,'N08',[0])).campaign.slots.find(s=>s.id==='s1').equipment,[]);
  assert.deepEqual(checked(start(w,'P06',[0])).campaign.armory,['ev_1_P06']);
});
test('commander cannot bypass physical consultation; extraordinary loan due at proper boundary',()=>{
  let w=checked(start(fixture(),'S05'));
  assert.equal(choose(w,'p0','accept').ok,false);
  w=checked(consult(w,'decline'));
  assert.equal(choose(w,'p2','accept').ok,false);
  w=checked(choose(w,'p0','accept'));
  assert.equal(w.campaign.ship.fuel,16);
  assert.equal(checked(advanceSpaceEvents(step(w,'alienDebt',5),'alienDebt',options)).campaign.ship.fuel,16);
  const paid=checked(advanceSpaceEvents(step(w,'alienDebt',6),'alienDebt',options));
  assert.equal(paid.campaign.ship.fuel,7);
  assert.equal(checked(advanceSpaceEvents(paid,'alienDebt',options)).campaign.ship.fuel,7);
  const dry={...w,campaign:{...w.campaign,ship:{...w.campaign.ship,fuel:8}}};
  assert.equal(checked(advanceSpaceEvents(step(dry,'alienDebt',6),'alienDebt',options)).campaign.outcome,'defeat');
  assert.equal(advanceSpaceEvents(step(dry,'alienDebt',6),'alienDebt',{...options,canSettleHiddenFuel:true}).reason,'hidden-fuel-required');
});
test('individual and secret responses are projected only to recipients; repeated votes do not alter result',()=>{
  let w=checked(start(fixture(),'D07',[0,0,0]));
  const [a,b]=w.events.pending.candidates.map(id=>w.campaign.slots.find(s=>s.id===id).controller);
  assert.ok(privateSpaceEvent(w,a));
  assert.equal(privateSpaceEvent(w,'p0'),null);
  const before=publicSpaceEvent(w);
  w=checked(vote(w,a,'cooperate'));
  assert.deepEqual(publicSpaceEvent(w),before);
  assert.equal(vote(w,a,'betray').ok,false);
  w=checked(vote(w,b,'cooperate'));
  assert.equal(w.campaign.ship.materials,13);
  assert.equal(w.campaign.ship.medical,13);
  assert.match(publicSpaceEvent(w).result.summary,/coopera/);
  assert.equal(vote(w,b,'cooperate').ok,false);
});
test('martial law lasts three subsequent turns and emergency only permits selected operation',()=>{
  let war=checked(start(fixture(),'S09'));
  assert.equal(publicSpaceEvent(war).pending,null);assert.equal(privateSpaceEvent(war,'p2'),null);
  war=checked(choose(war,'p0','accept'));
  assert.equal(war.campaign.ship.fuel,7);
  assert.deepEqual([1,2,4,5].map(t=>suppressesMutiny(war.events,t)),[false,true,true,false]);
  let protocol=checked(start(fixture(),'S10'));
  assert.equal(advanceSpaceEvents(step(protocol,'emergency',2),'emergency',options).reason,'service-required');
  protocol=checked(chooseBoardService(step(protocol,'emergency',2),'p0','heal','p1','repair',options));
  assert.equal(permitsBoardService(protocol.events,2,'heal'),true);
  assert.equal(permitsBoardService(protocol.events,2,'repair'),false);
});

test('pirate abduction of the regular officer requires a commander-appointed substitute',()=>{
  let w=checked(start(fixture(),'S04',[100,0]));
  assert.equal(w.events.pending.prisoner,'s1');
  assert.equal(privateSpaceEvent(w,'p1'),null);
  assert.ok(privateSpaceEvent(w,'p0').substitutes.includes('s2'));
  const appoint=(actor,slot)=>resolveSpaceEvent(w,actor,{kind:'appoint',option:slot},options);
  assert.equal(appoint('p2','s3').ok,false);
  assert.equal(appoint('p0','s1').ok,false);
  assert.equal(choose(w,'p0','retreat').ok,false);
  w=checked(appoint('p0','s2'));
  assert.equal(appoint('p0','s3').ok,false);
  const advise=(w,actor)=>resolveSpaceEvent(w,actor,{kind:'consult',option:'chase'},options);
  assert.equal(advise(w,'p3').ok,false);
  w=checked(advise(w,'p2'));
  w=checked(choose(w,'p0','retreat'));
  assert.match(publicSpaceEvent(w).result.summary,/contraddice/);
  assert.equal(checked(advanceSpaceEvents(step(w,'expiry',5),'expiry',options)).campaign.slots[1].unavailable,true);
  w=checked(advanceSpaceEvents(step(w,'expiry',6),'expiry',options));
  assert.equal(w.campaign.slots[1].unavailable,false);
  assert.equal(w.campaign.slots[1].hp,50);
  assert.deepEqual(w.campaign.slots[1].equipment,[]);
  assert.deepEqual(w.campaign.armory,[]);
});
test('private merchant offer and declined martial-law proposal are not disclosed early',()=>{
  const deal=checked(start(fixture(),'D04',[0]));
  const before=publicSpaceEvent(deal);
  assert.equal(before.pending,null);
  assert.equal(privateSpaceEvent(deal,'p1'),null);
  assert.deepEqual(privateSpaceEvent(deal,'p0').choice,['item','materials']);
  const selected=checked(choose(deal,'p0','materials'));
  assert.match(publicSpaceEvent(selected).result.summary,/Offerta/);
  const war=checked(start(fixture(),'S09'));
  const decline=checked(choose(war,'p0','decline'));
  assert.deepEqual(publicSpaceEvent(decline),publicSpaceEvent(war));
  assert.equal(decline.campaign.ship.fuel,10);
});
test('last-fuel distress signal remains informative; private compliance is not a board action',()=>{
  const base=fixture();
  let distress=checked(start({...base,campaign:{...base.campaign,ship:{...base.campaign.ship,fuel:1}}},'D01'));
  assert.match(publicSpaceEvent(distress).pending.unavailable,/Carburante insufficiente/);
  distress=checked(consult(distress,'decline'));
  assert.deepEqual(privateSpaceEvent(distress,'p0').choice,['decline']);
  assert.equal(checked(choose(distress,'p0','decline')).campaign.ship.fuel,1);
  let order=checked(start(base,'D15',[0]));
  order=checked(choose(order,'p0','order'));
  assert.equal(publicSpaceEvent(order).pending.ordered,true);
  assert.deepEqual(publicSpaceEvent(order).pending.options,[]);
  assert.equal(privateSpaceEvent(order,'p0'),null);
  assert.deepEqual(privateSpaceEvent(order,'p1').choice,['obey','disobey']);
});

test('one operative human decides eligible consultations directly without creating a vote',()=>{
  const raw=fixture();
  const sole={...raw,campaign:{...raw.campaign,slots:raw.campaign.slots.map((s,i)=>
    i<3?{...s,controller:'p0'}:{...s,unavailable:true})}};
  let debt=checked(start(sole,'S05'));
  const projection=privateSpaceEvent(debt,'p0');
  assert.deepEqual(projection.consult,[]);
  assert.deepEqual(projection.choice,['accept','decline']);
  assert.equal(consult(debt,'decline').ok,false);
  assert.equal(resolveSpaceEvent(debt,'p0',{kind:'consult',option:'accept'},options).ok,false);
  assert.equal(choose(step(debt,'emergency'),'p0','accept').ok,false);
  debt=checked(choose(debt,'p0','accept'));
  assert.equal(debt.campaign.ship.fuel,16);
  assert.doesNotMatch(debt.events.log.at(-1).summary,/suggerimento/i);
  for(const id of ['D05','D07','D08','D10','D12','D14','D15','S03']) {
    assert.equal(isSpaceEventAdmissible(sole,id,options),false,id);
  }
  const protocol=step(checked(start(sole,'S10')),'emergency',2);
  assert.equal(chooseBoardService(protocol,'p0','heal','p0','heal',options).ok,false);
  assert.equal(chooseBoardService(step(protocol,'board'),'p0','heal',null,null,options).ok,false);
  assert.equal(chooseBoardService(step(checked(start(raw,'S10')),'emergency',2),'p0','heal',null,null,options).ok,false);
  assert.equal(checked(chooseBoardService(protocol,'p0','heal',null,null,options)).events.service,'heal');
  const curse=decideCurseRepair(step(sole,'emergency',2),'p0','repair',null,null,{...options,activeNavigation:['curse']});
  assert.equal(curse.ok&&curse.clear,true);
  assert.equal(curse.world.campaign.ship.materials,5);
});
test('physical thresholds count characters; social thresholds and private ballots count humans',()=>{
  const raw=fixture();
  const two={...raw,campaign:{...raw.campaign,slots:raw.campaign.slots.map((s,i)=>
    i===0?s:i<3?{...s,controller:'p1'}:{...s,unavailable:true})}};
  assert.equal(isSpaceEventAdmissible(two,'D12',options),false);
  assert.equal(isSpaceEventAdmissible(two,'D13',options),true);
  let veto=checked(start(two,'D13'));
  veto=checked(vote(veto,'p1','accept'));
  assert.equal(vote(veto,'p1','accept').ok,false);
  veto=checked(vote(veto,'p0','accept'));
  assert.equal(veto.campaign.ship.fuel,16);
  assert.deepEqual(veto.campaign.slots.slice(0,3).map(x=>x.hp),[90,60,90]);
  const one={...two,campaign:{...two.campaign,slots:two.campaign.slots.map(s=>({...s,controller:'p0'}))}};
  let contamination=checked(start(one,'D03',[0,0]));
  assert.deepEqual(privateSpaceEvent(contamination,'p0').choice,['s0','s1']);
  contamination=checked(choose(contamination,'p0','s0'));
  assert.equal(contamination.campaign.slots[1].unavailable,true);
  assert.equal(isSpaceEventAdmissible({...one,campaign:{...one.campaign,
    slots:one.campaign.slots.map((s,i)=>i<2?s:{...s,unavailable:true})}},'D13',options),false);
});
