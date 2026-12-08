import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign, roles } from '../dist/game/f1/index.js';
import { newPeople, observePeople, peoplePublic, peoplePersonal, reducePeople } from '../dist/game/f4/people-state.js';
import { auditInvestigation, investigationEligibility } from '../dist/game/f4/people-investigation.js';

const baseHp={commander:100,firstOfficer:110,security:120,engineer:90,communications:80,medic:90,ensign:80};
const campaign=createCampaign({id:'campaign',baseHp,
  players:Array.from({length:3},(_,i)=>({id:'p'+i,name:'User '+i})),
  assignments:roles.map((r,i)=>({id:'s'+i,label:r,role:r,holder:i===0?'p0':i<3?'p1':'p2'}))});
const makeDraw=(n,min,max)=>({state:n+1,value:min+n%(max-min+1)});
const host={...campaign,phase:'mutiny'};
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
  assert.equal(observePeople(absent,{...after,players:absent.players},forced).permanent.status,'pending');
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
