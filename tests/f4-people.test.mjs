import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign, roles } from '../dist/game/f1/index.js';
import { enforcePeopleCustody, newPeople, observePeople, peoplePublic, peoplePersonal, reducePeople } from '../dist/game/f4/people-state.js';
import { auditInvestigation, investigationEligibility } from '../dist/game/f4/people-investigation.js';

const baseHp={commander:100,firstOfficer:110,security:120,engineer:90,communications:80,medic:90,ensign:80};
const campaign=createCampaign({id:'campaign',baseHp,
  players:Array.from({length:3},(_,i)=>({id:'p'+i,name:'User '+i})),
  assignments:roles.map((r,i)=>({id:'s'+i,label:r,role:r,holder:i===0?'p0':i<3?'p1':'p2'}))});
const makeDraw=(n,min,max)=>({state:n+1,value:min+n%(max-min+1)});
const host={...campaign,phase:'mutiny',turn:2};
const empty=newPeople(campaign,{between:()=>({state:1,value:2})},0).people;
test('votes by human, secret electoral ballots, actual definitive swap',()=>{
  const opened=reducePeople(host,empty,null,{kind:'mutiny-open',martial:false});
  assert.equal(reducePeople(host,opened.people,'p0',{kind:'mutiny-request',yes:true}),'mutiny-request');
  let r=reducePeople(host,opened.people,'p1',{kind:'mutiny-request',yes:true});
  assert.equal(r.people.mutiny.stage,'request');
  assert.equal(reducePeople(host,r.people,'p1',{kind:'mutiny-request',yes:true}),'mutiny-request');
  r=reducePeople(host,r.people,'p2',{kind:'mutiny-request',yes:true});
  assert.equal(r.people.mutiny.stage,'nominations');
  r=reducePeople(host,r.people,'p2',{kind:'mutiny-nominate',slot:'s3'});
  r=reducePeople(host,r.people,null,{kind:'mutiny-election'});
  r=reducePeople(host,r.people,'p0',{kind:'mutiny-vote',candidate:'s0'});
  assert.equal('ballots' in peoplePublic(host,r.people).mutiny,false);
  assert.equal(peoplePersonal(host,r.people,'p1').ballots.vote,null);
  r=reducePeople(host,r.people,'p1',{kind:'mutiny-vote',candidate:'s3'});
  assert.equal(r.people.mutiny.stage,'election');
  r=reducePeople(host,r.people,'p2',{kind:'mutiny-vote',candidate:'s3'});
  assert.equal(r.people.mutiny.stage,'elected');
  r=reducePeople(host,r.people,null,{kind:'mutiny-apply'});
  assert.equal(r.campaign.phase,'emergency');
  assert.equal(r.campaign.slots.find(s=>s.role==='commander').controller,'p2');
});
test('permanent traitor has no leak, human owns objective, success precedes simultaneous death',()=>{
  const p=newPeople(campaign,{between:makeDraw},0).people;
  assert.ok(p.permanent);
  assert.equal('permanent' in peoplePublic(campaign,p),false);
  assert.ok(peoplePersonal(campaign,p,p.permanent.player).objective);
  assert.equal(peoplePersonal(campaign,p,campaign.players.find(x=>x.id!==p.permanent.player).id).objective,null);
  const forced={...p,permanent:{player:'p1',objective:'assassin',target:'s3',progress:0,status:'pending'}};
  const after={...campaign,slots:campaign.slots.map(s=>['s1','s2','s3'].includes(s.id)?{...s,life:'eliminated',deaths:2,hp:0}:s)};
  assert.equal(observePeople(campaign,after,forced).permanent.status,'achieved');
  const absent={...campaign,players:campaign.players.map(x=>x.id==='p1'?{...x,absent:true}:x)};
  const onlyTarget={...absent,slots:absent.slots.map(s=>s.id==='s3'?{...s,life:'eliminated',deaths:2,hp:0}:s)};
  assert.equal(observePeople(absent,onlyTarget,forced).permanent.status,'pending');
  assert.equal(observePeople(absent,{...after,players:absent.players},forced).permanent.status,'failed');
});
test('S03 remains unavailable when optional confessions are the only discriminant',()=>{
  const roster={commander:'c',witnesses:['a','b'],suspects:['a','b']};
  const worlds=['a','b'].map(culprit=>({culprit,cards:['a','b'].map(speaker=>({speaker,initial:'bridge',
    real:speaker===culprit?'theft':'mess',mustLie:true,canConfess:true}))}));
  assert.deepEqual(auditInvestigation(roster,worlds),{resolution:'ambiguous',deployable:false});
  assert.equal(investigationEligibility(campaign).reason,'no-verified-testimony-model');
});
test('single accusation, reserve restored atomically, existing unavailability not silently erased',()=>{
  const c={...campaign,phase:'encounter',ship:{...campaign.ship,fuel:4}};
  const p={...empty,investigation:{turn:1,culprit:'s3',participants:[{player:'p1',slot:'s1'},{player:'p2',slot:'s3'}],
    cards:[],stolen:4,accused:null,correct:null}};
  assert.equal(reducePeople(c,p,'p1',{kind:'accuse',slot:'s3'}),'accusation');
  const r=reducePeople(c,p,'p0',{kind:'accuse',slot:'s3'});
  assert.equal(r.campaign.ship.fuel,8);
  assert.equal(reducePeople(r.campaign,r.people,'p0',{kind:'accuse',slot:'s1'}),'accusation');
  const wrong=reducePeople(c,p,'p0',{kind:'accuse',slot:'s1'});
  assert.equal(wrong.people.hidden.fuel,4);
  const recovered=reducePeople({...wrong.campaign,phase:'hiddenFuel',turn:2,ship:{...c.ship,fuel:0}},
    wrong.people,null,{kind:'hidden-fuel'});
  assert.equal(recovered.campaign.ship.fuel,4);
  assert.equal(recovered.campaign.slots.find(x=>x.role==='commander').id,'s3');
  assert.equal(recovered.people.hidden,null);
});
test('electorate changes never count a stale vote or elect a stale slot',()=>{
  const opened=reducePeople(host,empty,null,{kind:'mutiny-open',martial:false});
  const changed={...host,slots:host.slots.map(s=>s.controller==='p1'?{...s,unavailable:true}:s)};
  assert.equal(reducePeople(changed,opened.people,'p1',{kind:'mutiny-request',yes:true}),'mutiny-roster-changed');
  assert.deepEqual(opened.people.mutiny.requests,[]);
  const pending=reducePeople(host,opened.people,'p1',{kind:'mutiny-request',yes:true});
  assert.equal(reducePeople(changed,pending.people,'p2',{kind:'mutiny-request',yes:true}),'mutiny-roster-changed');
});
test('Usurper wins only as definitive commander at the victorious arrival',()=>{
  const base={...empty,permanent:{player:'p0',objective:'usurper',target:null,progress:0,status:'pending'}};
  const final={...campaign,phase:'terminal',outcome:'victory',
    slots:campaign.slots.map(s=>s.id==='s0'?{...s,unavailable:true}:s)};
  const p=observePeople(campaign,final,base,'winning-arrival');
  assert.equal(p.permanent.status,'achieved');
  assert.equal(peoplePublic(final,p).permanent.achieved,true);
  const temporary={...base,permanent:{...base.permanent,player:'p1'}};
  assert.equal(observePeople(campaign,final,temporary,'winning-arrival').permanent.status,'failed');
  const delegated={...final,slots:final.slots.map(s=>s.id==='s0'?{...s,controller:'p1',unavailable:false}:s)};
  assert.equal(observePeople(campaign,delegated,temporary,'winning-arrival').permanent.status,'failed');
  assert.equal(observePeople(campaign,{...final,outcome:'defeat'},base,'hull').permanent.status,'failed');
  assert.equal(observePeople(campaign,{...final,slots:campaign.slots},base,'winning-arrival').permanent.status,'achieved');
});
test('hidden reserve cannot use debt flag outside shortage, and independent prison holds survive release',()=>{
  const p={...empty,hidden:{slot:'s3',fuel:4,from:1,until:11},custody:[{slot:'s1',expires:3,exclusive:true}]};
  const early={...campaign,turn:2,phase:'hiddenFuel'};
  assert.equal(reducePeople(early,p,null,{kind:'hidden-fuel',debtNeedsFuel:true}),'phase');
  assert.equal(reducePeople({...early,phase:'alienDebt'},p,null,{kind:'hidden-fuel',debtNeedsFuel:true}),'hidden-not-needed');
  assert.equal(enforcePeopleCustody(campaign,p).slots.find(x=>x.id==='s1').unavailable,true);
  const opening={...enforcePeopleCustody(campaign,p),turn:4,phase:'opening'};
  assert.equal(reducePeople(opening,p,null,{kind:'people-expiry',otherHolds:['s1']}).campaign.slots.find(x=>x.id==='s1').unavailable,true);
  const release=reducePeople(opening,p,null,{kind:'people-expiry',otherHolds:[]});
  assert.equal(release.campaign.slots.find(x=>x.id==='s1').unavailable,false);
  assert.deepEqual(release.people.custody,[]);
});
