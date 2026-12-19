import assert from 'node:assert/strict';
import test from 'node:test';
import { createCampaign, createRun, newRun, checkpointBoundary, commandAuthority, participantStatus,
  publicProjection, personalProjection, roles, sample, crewBallots, replacementOptions } from '../dist/game/f1/index.js';

const hp={commander:100,firstOfficer:110,security:120,engineer:90,communications:80,medic:90,ensign:80};
const counts={3:[2,3],4:[2,2,1],5:[2,1,1,1],6:[1,1,1,1,1]};
function setup(n=6) {
  const players=Array.from({length:n},(_,i)=>({id:'p'+i,name:'Persona '+i}));
  const owners=['p0',...(counts[n]??Array(n-1).fill(1)).flatMap((c,i)=>Array(c).fill('p'+(i+1)))];
  const assignments=owners.map((holder,i)=>({id:'s'+i,holder,label:'Personaggio '+i,
    ...(roles[i]?{role:roles[i]}:{role:'ensign',specialty:'medic'})}));
  return {id:'campaign-a',players,assignments,baseHp:hp};
}
let serial=0;
const pkg=(run,action,more={})=>({epoch:'epoch-a',id:'op'+(++serial),revision:run.revision(),action,...more});
const host=(run,action)=>run.apply(pkg(run,action));
const op=(run,p,action)=>run.submit(p,pkg(run,action));
const yes=(r)=>assert.equal(r.status,'accepted',JSON.stringify(r));
const complete=(run,step)=>yes(host(run,{kind:'complete',step}));
const find=(run,id)=>run.snapshot().slots.find(s=>s.id===id);
function open(run,replace=false) {
  yes(host(run,{kind:'begin'}));
  if(replace)yes(host(run,{kind:'replaceOpening',choices:[]}));
  complete(run,'opening');
}
function arrive(run,{hull=80,fuel=9}={}) {
  if(run.snapshot().phase==='mutiny')complete(run,'mutiny');
  complete(run,'emergency');
  yes(host(run,{kind:'arrival',hull,fuel,result:'continuing'}));
  complete(run,'encounter');
}
function close(run,commander='p0') {
  yes(host(run,{kind:'finishOperations'}));
  complete(run,'passiveIntercept');complete(run,'return');
  yes(op(run,commander,{kind:'confirmEnd'}));
  complete(run,'mirrorPenalty');complete(run,'alienDebt');complete(run,'hiddenFuel');
  yes(host(run,{kind:'closeSurvival'}));complete(run,'expiry');
  yes(host(run,{kind:'sealJournal'}));
}

test('rules 117,119,123: all initial crew sizes and invalid assignments',()=>{
  for(let n=3;n<=12;n++) {
    const conf=setup(n), s=createCampaign(conf);
    assert.equal(s.slots.length,Math.max(6,n));
    assert.equal(s.slots.filter(x=>x.role==='ensign').length,Math.max(0,n-6));
    assert.deepEqual(s.slots.filter(x=>x.controller==='p0').map(x=>x.role),['commander']);
    assert.equal(checkpointBoundary(s).kind,'initial');
    assert.deepEqual(s.ship,{hull:100,fuel:10,materials:10,medical:10});
    conf.assignments[0].label='Not retained'; assert.notEqual(s.slots[0].label,'Not retained');
    assert.ok(Object.isFrozen(s.slots[0]));
  }
  const malformed=setup(6);
  malformed.assignments[1].holder='p0';
  assert.throws(()=>createCampaign(malformed),/commander-exclusive/);
  const dupe=setup(7);dupe.assignments[6].id='s4';
  assert.throws(()=>createCampaign(dupe),/assignment/);
  const invalid=setup(7);delete invalid.assignments[6].specialty;
  assert.throws(()=>createCampaign(invalid),/specialty/);
  assert.throws(()=>createCampaign({...setup(),players:setup().players.slice(0,2)}),/campaign-size/);
});

test('rules 10,11,148: controller, costs, one action per slot, and idempotent receipts',()=>{
  const r=newRun(setup(7),'epoch-a');
  open(r);arrive(r,{hull:65});
  const heal={kind:'heal',actor:'s5',target:'s2'};
  yes(host(r,{kind:'harm',targets:[{slot:'s2',damage:45,public:false}]}));
  assert.equal(op(r,'p4',heal).reason,'actor');
  const req=pkg(r,heal);
  assert.equal(r.submit(null,req).status,'invalid');
  yes(r.submit('p5',req));
  const revision=r.revision();
  assert.equal(find(r,'s2').hp,95);
  assert.equal(r.snapshot().ship.medical,9);
  assert.equal(r.submit('p5',{...req,action:{target:'s2',actor:'s5',kind:'heal'}}).status,'replay');
  assert.equal(r.revision(),revision);
  assert.equal(r.submit('p5',{...req,action:{...heal,target:'s3'}}).status,'collision');
  assert.equal(op(r,'p5',heal).reason,'already-used');
  assert.equal(r.submit('p3',pkg(r,{kind:'repair',actor:'s3'},{revision:0})).status,'stale');
  yes(op(r,'p3',{kind:'repair',actor:'s3'}));
  assert.equal(r.snapshot().ship.hull,85);
  assert.equal(r.snapshot().ship.materials,9);
  yes(op(r,'p6',{kind:'heal',actor:'s6',target:'s2'}));
  assert.equal(r.snapshot().ship.medical,7);
  assert.equal(find(r,'s2').hp,115);
  const fresh=pkg(r,{kind:'heal',actor:'s4',target:'s2'});
  r.setPaused(true);
  assert.equal(r.submit('p4',fresh).status,'paused');
  assert.equal(r.submit('p5',req).status,'replay');
  r.setPaused(false);
  yes(r.submit('p4',fresh));
  assert.equal(find(r,'s2').hp,120);
  assert.equal(r.snapshot().ship.medical,4);
  assert.equal(r.submit('p4',pkg(r,heal,{epoch:'old-epoch'})).status,'invalid');
  assert.equal(checkpointBoundary(r.snapshot()),null);
  assert.throws(()=>createRun(r.snapshot(),'new-epoch',hp),/not-a-checkpoint/);
});

test('rules 122,127,170,175: simultaneous deaths, same stable slots, ordinary and provisional command',()=>{
  const r=newRun(setup(),'epoch-a');
  open(r);arrive(r);
  const deaths=[{slot:'s4',public:false},{slot:'s0',public:true}];
  yes(host(r,{kind:'death',deaths}));
  assert.deepEqual(commandAuthority(r.snapshot()),{kind:'temporary',slot:'s1',player:'p1'});
  assert.equal(find(r,'s0').life,'awaitingReplacement');
  assert.equal(find(r,'s4').deaths,1);
  assert.deepEqual(publicProjection(r.snapshot()).journal.map(x=>x.slot),['s0']);
  close(r,'p1');
  assert.equal(checkpointBoundary(r.snapshot()).kind,'turn-end');
  const restored=createRun(checkpointBoundary(r.snapshot()).snapshot,'epoch-b',hp);
  assert.equal(restored.snapshot(),r.snapshot());
  assert.equal(restored.apply(pkg(r,{kind:'begin'})).status,'invalid');
  yes(restored.apply(pkg(restored,{kind:'begin'},{epoch:'epoch-b'})));
  assert.equal(restored.snapshot().turn,2);
  yes(host(r,{kind:'begin'}));
  assert.equal(host(r,{kind:'complete',step:'opening'}).reason,'replacement-pending');
  yes(host(r,{kind:'replaceOpening',choices:[]}));
  for(const id of ['s0','s4']) {
    const p=find(r,id);assert.equal(p.id,id);assert.equal(p.incarnation,2);assert.equal(p.deaths,1);assert.equal(p.life,'active');
    assert.deepEqual(p.equipment,[]);
  }
  assert.equal(commandAuthority(r.snapshot()).kind,'ordinary');
  complete(r,'opening');arrive(r);
  yes(host(r,{kind:'death',deaths:[{slot:'s0',public:true},{slot:'s4',public:true}]}));
  assert.deepEqual(commandAuthority(r.snapshot()),{kind:'ordinary',slot:'s1',player:'p1'});
  assert.equal(participantStatus(r.snapshot(),'p0'),'eliminated');
  assert.equal(participantStatus(r.snapshot(),'p4'),'eliminated');
  assert.equal(find(r,'s4').deaths,2);
});

test('rules 120,128–129: mutiny dispatch atomically swaps roles and other controls, not personal data',()=>{
  const r=newRun(setup(3),'epoch-a');open(r);arrive(r);close(r);open(r);
  yes(host(r,{kind:'privateMessage',recipient:'p2',text:'SEGRETO B'}));
  yes(host(r,{kind:'harm',targets:[{slot:'s3',damage:45,public:false}]}));
  yes(host(r,{kind:'mutinyResolved',candidate:'s3'}));
  assert.equal(r.snapshot().phase,'emergency');
  assert.equal(find(r,'s3').hp,50);
  assert.equal(find(r,'s3').role,'commander');
  assert.equal(find(r,'s0').role,'engineer');
  assert.deepEqual(r.snapshot().slots.filter(x=>x.controller==='p2').map(x=>x.id),['s3']);
  assert.equal(find(r,'s4').controller,'p0');assert.equal(find(r,'s4').holder,'p0');
  assert.deepEqual(personalProjection(r.snapshot(),'p0').messages,[]);
  assert.deepEqual(personalProjection(r.snapshot(),'p2').messages,['SEGRETO B']);
  assert.doesNotMatch(JSON.stringify(publicProjection(r.snapshot())),/SEGRETO|controller|holder|equipment/);
  assert.equal(host(r,{kind:'mutinyResolved',candidate:'s1'}).reason,'phase');
});

test('rules 154,156,164,167: explicit temporary transfer, return and private data isolation',()=>{
  const r=newRun(setup(4),'epoch-a');open(r);arrive(r);close(r);
  yes(host(r,{kind:'privateMessage',recipient:'p2',text:'Privato P2'}));
  const own=r.snapshot().slots.find(x=>x.holder==='p2');
  assert.equal(host(r,{kind:'temporaryControl',absent:['p2'],transfers:[{slot:own.id,controller:'p0'}]}).reason,'transfer');
  yes(host(r,{kind:'temporaryControl',absent:['p2'],transfers:[{slot:own.id,controller:'p1'}]}));
  assert.equal(find(r,own.id).assigned,'p2');
  assert.equal(personalProjection(r.snapshot(),'p2'),null);
  assert.ok(personalProjection(r.snapshot(),'p1').slots.some(x=>x.id===own.id));
  assert.deepEqual(personalProjection(r.snapshot(),'p1').messages,[]);
  assert.equal(host(r,{kind:'temporaryControl',absent:['p2','p3'],transfers:[]}).reason,'minimum-present');
  yes(host(r,{kind:'temporaryControl',absent:[],transfers:[]}));
  assert.equal(find(r,own.id).controller,'p2');
  assert.deepEqual(personalProjection(r.snapshot(),'p2').messages,['Privato P2']);
});

test('rules 163,172,174: turn order, victory before debt, all lost only on second death',()=>{
  const won=newRun(setup(),'epoch-a');
  assert.equal(host(won,{kind:'complete',step:'expiry'}).reason,'phase');
  open(won);assert.equal(won.snapshot().phase,'emergency');complete(won,'emergency');
  yes(host(won,{kind:'arrival',hull:1,fuel:0,result:'winning'}));
  assert.equal(won.snapshot().outcome,'victory');
  assert.equal(checkpointBoundary(won.snapshot()).kind,'terminal');
  assert.equal(host(won,{kind:'complete',step:'alienDebt'}).reason,'terminal');
  const r=newRun(setup(),'epoch-a');open(r);arrive(r);
  const officers=r.snapshot().slots.filter(x=>x.id!=='s0').map(x=>({slot:x.id,public:true}));
  yes(host(r,{kind:'death',deaths:officers}));
  close(r);open(r,true);arrive(r);
  yes(host(r,{kind:'death',deaths:officers}));
  assert.equal(r.snapshot().outcome,null);
  assert.equal(r.snapshot().players.filter(p=>participantStatus(r.snapshot(),p.id)==='survivor').length,1);
  close(r);
  yes(host(r,{kind:'temporaryControl',absent:[],transfers:[]}));
  open(r);arrive(r);
  yes(host(r,{kind:'death',deaths:[{slot:'s0',public:true}]}));
  assert.equal(r.snapshot().outcome,null);
  assert.equal(commandAuthority(r.snapshot()).kind,'unavailable');
  yes(host(r,{kind:'finishOperations'}));complete(r,'passiveIntercept');complete(r,'return');
  assert.equal(op(r,'p0',{kind:'confirmEnd'}).reason,'command');
  const lost=newRun(setup(),'epoch-a');open(lost);arrive(lost);
  yes(host(lost,{kind:'death',deaths:officers}));
  close(lost);open(lost,true);arrive(lost);
  yes(host(lost,{kind:'death',deaths:[{slot:'s0',public:true}]}));
  close(lost,'p1');open(lost,true);arrive(lost);
  yes(host(lost,{kind:'death',deaths:[...officers,{slot:'s0',public:true}]}));
  assert.equal(lost.snapshot().outcome,'defeat');
});

test('RNG port validates trusted bounds without committing an algorithm',()=>{
  const port={between:(n,min,max)=>({state:n+1,value:min+n%(max-min+1)})};
  assert.deepEqual(sample(port,5,2,4),{state:6,value:4});
  assert.throws(()=>sample(port,0,4,2),/rng-range/);
  assert.throws(()=>sample({between:()=>({state:0,value:99})},0,1,6),/rng-result/);
});

test('Q01/Q06: equal military rank needs authenticated human votes; legitimate promotion preserves items/PV/deaths and transfers other holdings',()=>{
  const s=createCampaign(setup(8));
  const fixture={...s,slots:s.slots.map(p=>{
    if(p.id==='s0')return {...p,hp:0,deaths:2,life:'eliminated',diedTurn:1};
    if(p.role!=='ensign')return {...p,unavailable:true};
    if(p.id==='s6')return {...p,deaths:1,incarnation:2,hp:45,maxHp:90,equipment:['accessory']};
    return {...p};
  }).map(p=>p.id==='s3'?{...p,holder:'p6',assigned:'p6',controller:'p6'}:
    p.id==='s4'?{...p,controller:'p6'}:p)};
  const r=createRun(fixture,'epoch-a',hp);
  const [ballot]=crewBallots(r.snapshot());
  assert.deepEqual(ballot.choices,['s6','s7']);
  assert.equal(host(r,{kind:'resolveSuccession'}).reason,'Q01');
  assert.equal(op(r,'bogus',{kind:'crewVote',ballot:ballot.id,choice:'s6'}).reason,'player');
  for(const player of ['p1','p2','p4','p6'])yes(op(r,player,{kind:'crewVote',ballot:ballot.id,choice:'s6'}));
  assert.equal(op(r,'p6',{kind:'crewVote',ballot:ballot.id,choice:'s7'}).reason,'crew-already-voted');
  yes(host(r,{kind:'resolveSuccession'}));
  assert.equal(find(r,'s6').role,'commander');
  assert.equal(find(r,'s6').hp,55);assert.equal(find(r,'s6').deaths,1);
  assert.deepEqual(find(r,'s6').equipment,['accessory']);
  assert.equal(find(r,'s3').holder,'p0');assert.equal(find(r,'s4').controller,'p4');
  assert.equal(participantStatus(r.snapshot(),'p0'),'survivor');
});

test('Q02: holder-only replacement choice, disputed vacancy crew ballot and no unauthorized tie-break',()=>{
  const s=createCampaign(setup(8));
  const fixture={...s,initialBoundary:false,slots:s.slots.map(p=>['s5','s6','s7'].includes(p.id)?
    {...p,hp:0,diedTurn:1,deaths:p.id==='s5'?2:1,life:p.id==='s5'?'eliminated':'awaitingReplacement'}:p)};
  const r=createRun(fixture,'epoch-a',hp);yes(host(r,{kind:'begin'}));
  assert.deepEqual(replacementOptions(r.snapshot(),'p6'),[{slot:'s6',roles:['medic']}]);
  assert.equal(op(r,'p1',{kind:'replacementChoice',slot:'s6',role:'medic'}).reason,'replacement-choice');
  for(const id of ['6','7'])yes(op(r,'p'+id,{kind:'replacementChoice',slot:'s'+id,role:'medic'}));
  const [ballot]=crewBallots(r.snapshot());
  yes(op(r,'p0',{kind:'crewVote',ballot:ballot.id,choice:'s7'}));
  assert.equal(host(r,{kind:'replaceOpening',choices:[]}).reason,'Q02');
  for(const p of ['p1','p2','p3','p6'])yes(op(r,p,{kind:'crewVote',ballot:ballot.id,choice:'s6'}));
  yes(host(r,{kind:'replaceOpening',choices:[]}));
  assert.equal(find(r,'s6').role,'medic');
  assert.equal(find(r,'s7').role,'ensign');
});

test('Q03–Q05: disputed administration is separate from command, preserves legitimate holdings and never transfers personal secrets',()=>{
  const r=newRun(setup(6),'epoch-a');open(r);arrive(r);close(r);
  yes(host(r,{kind:'privateMessage',recipient:'p2',text:'Player secret'}));
  const transfers=[{slot:'s2',holder:'p1'}];
  yes(host(r,{kind:'openAdministrationVote',id:'transfer2',change:{kind:'definitiveControl',transfers}}));
  const [ballot]=crewBallots(r.snapshot());
  assert.equal(host(r,{kind:'definitiveControl',transfers}).reason,'administration-pending');
  assert.equal(host(r,{kind:'begin'}).reason,'administration-pending');
  for(const p of ['p0','p1','p2'])yes(op(r,p,{kind:'crewVote',ballot:ballot.id,choice:'approve'}));
  assert.equal(host(r,{kind:'resolveAdministrationVote',id:'transfer2'}).reason,'administration-majority');
  yes(op(r,'p3',{kind:'crewVote',ballot:ballot.id,choice:'approve'}));
  yes(host(r,{kind:'resolveAdministrationVote',id:'transfer2'}));
  assert.equal(find(r,'s2').holder,'p1');assert.equal(find(r,'s2').controller,'p1');
  assert.equal(participantStatus(r.snapshot(),'p2'),'eliminated');
  assert.equal(personalProjection(r.snapshot(),'p2'),null);
  assert.deepEqual(personalProjection(r.snapshot(),'p1').messages,[]);
  yes(host(r,{kind:'temporaryControl',absent:['p1'],transfers:[{slot:'s2',controller:'p3'}]}));
  assert.equal(find(r,'s2').holder,'p1');assert.equal(find(r,'s2').controller,'p3');
  yes(host(r,{kind:'temporaryControl',absent:[],transfers:[]}));
  assert.equal(find(r,'s2').controller,'p1');
});

test('a blocked promotion does not roll back a legitimate definitive death',()=>{
  const s=createCampaign(setup());
  const fixture={...s,slots:s.slots.map(p=>p.id==='s0'?{...p,deaths:1,incarnation:2}:
    p.id==='s1'?{...p,hp:1,maxHp:1}:p)};
  const r=createRun(fixture,'epoch-a',hp);open(r);arrive(r);
  yes(host(r,{kind:'death',deaths:[{slot:'s0',public:true}]}));
  assert.equal(find(r,'s0').life,'eliminated');
  assert.equal(commandAuthority(r.snapshot()).question,'Q06');
  assert.equal(host(r,{kind:'resolveSuccession'}).reason,'command-stats');
});

test('F01: first campaign turn bypasses the consultation; second turn after restore does not',()=>{
  const first=newRun(setup(),'epoch-a');
  open(first);
  assert.equal(first.snapshot().turn,1);
  assert.equal(first.snapshot().phase,'emergency');
  assert.equal(host(first,{kind:'complete',step:'mutiny'}).reason,'phase');
  arrive(first);close(first);
  const resumed=createRun(first.snapshot(),'epoch-a',hp);
  open(resumed);
  assert.equal(resumed.snapshot().turn,2);
  assert.equal(resumed.snapshot().phase,'mutiny');
});
