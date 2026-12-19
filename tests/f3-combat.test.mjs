import assert from 'node:assert/strict';
import test from 'node:test';
import { createBattle, chooseBattle, forceBattleFlee, queueBattleEntry, resumeBattle,
  resolveBattles, publicBattle, combatRoundSealed, stageCombatRetreat } from '../dist/game/f3/combat.js';

const port={between:(state,lo,hi)=>({state:state+1,value:lo+state%(hi-lo+1)})};
const fighter=(id,role='security',props={})=>({id,role,specialty:null,hp:100,maxHp:100,
  baseAttack:20,attack:20,defense:10,exits:['entry'],...props});
const foe=(id,props={})=>({id,tier:'normal',behavior:'aggressive',hp:60,maxHp:60,attack:25,defense:10,...props});
const request=(battle,fighters)=>({battle,round:battle.round,fighters});
function seal(b,p,choices) {
  for(const [slot,action] of choices) {
    const accepted=chooseBattle(b,b.round,slot,action,p);
    assert.equal(accepted.outcome,'accepted',JSON.stringify(accepted));
    b=accepted.battle;
  }
  return b;
}

test('tactical order: simultaneous attacks, no extra damage transfer or repeat choices',()=>{
  const p=[fighter('a','security',{attack:30,baseAttack:30}),fighter('b','engineer',{attack:25,baseAttack:25})];
  const initial=createBattle('skirmish','hall',[foe('weak-late',{hp:33}),foe('other')],['a','b']);
  const cmds=[['a',{kind:'attack',target:'weak-late'}],['b',{kind:'attack',target:'weak-late'}]];
  const b=seal(initial,p,cmds), same=seal(initial,p,[...cmds].reverse());
  assert.deepEqual(b,same);
  assert.equal(chooseBattle(b,b.round,'a',cmds[0][1],p).outcome,'replay');
  assert.equal(chooseBattle(b,b.round,'a',{kind:'defend'},p).reason,'already-chosen');
  const out=resolveBattles([request(b,p)],0,port,3);
  assert.equal(out.outcome,'resolved',JSON.stringify(out));
  const effect=out.rounds[0];
  assert.deepEqual(effect.battle.enemies.map(x=>[x.id,x.hp]),[['other',60],['weak-late',0]]);
  assert.deepEqual(effect.hp,[{id:'a',hp:85},{id:'b',hp:100}]);
  assert.equal(effect.battle.enemies.find(e=>e.id==='weak-late').lastAttacker,'b');
  assert.equal(chooseBattle(effect.battle,1,'a',cmds[0][1],p).reason,'round');
  assert.equal(out.rng,3);
});

test('support, healing, limit to one per encounter, and retreat after immobilization',()=>{
  const p=[fighter('eng','engineer'),fighter('med','medic',{hp:40}),
    fighter('sec','security',{attack:30,baseAttack:30,hp:20}),fighter('com','commander')];
  const b=seal(createBattle('skirmish','hall',[foe('n')],p.map(f=>f.id)),p,[
    ['eng',{kind:'ability',target:'n'}],['sec',{kind:'flee',room:'entry'}],
    ['med',{kind:'ability',target:'sec'}],['com',{kind:'defend'}],
  ]);
  const out=resolveBattles([request(b,p)],1,port,9);
  assert.equal(out.outcome,'resolved',JSON.stringify(out));
  assert.equal(out.medical,0);
  const effect=out.rounds[0];
  assert.equal(effect.hp.find(x=>x.id==='sec').hp,40);
  assert.deepEqual(effect.escaped,[{id:'sec',room:'entry'}]);
  assert.deepEqual(effect.battle.used,['eng','med']);
  const next=p.filter(f=>f.id!=='sec');
  assert.equal(chooseBattle(effect.battle,2,'eng',{kind:'ability',target:'n'},next).reason,'choice');
});

test('simultaneous fleeing uses strongest exactly once per fleeing character, then retains enemy HP on resume',()=>{
  const p=[fighter('a','security',{hp:12}),fighter('b','security',{hp:20,defense:15}),fighter('c')];
  const b=seal(createBattle('s','hall',[foe('hi',{hp:49}),foe('lo',{attack:15})],p.map(f=>f.id)),p,[
    ['a',{kind:'flee',room:'entry'}],['b',{kind:'flee',room:'entry'}],['c',{kind:'defend'}]
  ]);
  assert.equal(forceBattleFlee(b,p).outcome,'replay');
  assert.deepEqual(forceBattleFlee(b,p).battle,b);
  const out=resolveBattles([request(b,p)],0,port,4);
  assert.equal(out.outcome,'resolved',JSON.stringify(out));
  assert.deepEqual(out.rounds[0].dead,['a']);assert.deepEqual(out.rounds[0].escaped,[{id:'b',room:'entry'}]);
  assert.deepEqual(out.rounds[0].hp.map(x=>x.hp),[0,10,99]);
  const solo=[{...p[2],hp:99}];
  const forced=forceBattleFlee(out.rounds[0].battle,solo);
  const withdrawn=resolveBattles([request(forced.battle,solo)],0,port,4).rounds[0].battle;
  assert.deepEqual(withdrawn.active,[]);
  const resumed=resumeBattle(withdrawn,['b']);
  assert.equal(resumed.battle.enemies.find(x=>x.id==='hi').hp,49);
  assert.equal(publicBattle(resumed.battle,false),null);
  assert.deepEqual(publicBattle(resumed.battle,true),{room:'hall',active:true,living:2});
});

test('reinforcement waits, independent battles contend for one shared medical reserve and unresolved cases fail closed',()=>{
  const p=[fighter('a','medic',{hp:52})], q=[fighter('b','ensign',{specialty:'medic',hp:51})];
  const a=seal(createBattle('a','left',[foe('a')],['a']),p,[['a',{kind:'ability',target:'a'}]]);
  const bb=seal(createBattle('b','right',[foe('b')],['b']),q,[['b',{kind:'ability',target:'b'}]]);
  const queued=queueBattleEntry(a,['newcomer']).battle;
  assert.equal(chooseBattle(queued,1,'newcomer',{kind:'defend'},p).reason,'round');
  const batch=[request(queued,p),request(bb,q)];
  const limited=resolveBattles(batch,2,port,0);
  assert.equal(limited.outcome,'resolved');
  assert.equal(limited.medical,0);
  assert.deepEqual(limited.rounds.map(x=>x.battle.used),[[],['b']]);
  assert.deepEqual(resolveBattles(batch,3,port,0,true),{outcome:'blocked',reason:'paused'});
  const out=resolveBattles(batch,3,port,0);
  assert.equal(out.outcome,'resolved',JSON.stringify(out));
  assert.deepEqual(out.rounds.map(x=>x.battle.round),[2,2]);
  assert.deepEqual(out.rounds[0].battle.active,['a','newcomer']);assert.equal(out.medical,0);
  assert.deepEqual(resolveBattles([...batch].reverse(),3,port,0),out);
  const r=[fighter('a','security',{hp:10,attack:35,baseAttack:35}),fighter('b','security')];
  const lethal=seal(createBattle('lethal','left',[foe('n1'),foe('n2')],['a','b']),r,[
    ['a',{kind:'defend'}],['b',{kind:'defend'}]
  ]);
  // POST-24: both enemies target the same defender before damage is applied.
  const stronger={...lethal,enemies:lethal.enemies.map(e=>({...e,attack:50}))};
  const simultaneous=resolveBattles([request(stronger,r)],0,port,0);
  assert.equal(simultaneous.outcome,'resolved');
  assert.deepEqual(simultaneous.rounds[0].dead,['a']);
  assert.equal(simultaneous.rounds[0].hp.find(x=>x.id==='b').hp,100);
});

import { createCampaign } from '../dist/game/f1/campaign.js';
import { prepareExpedition, expeditionAction } from '../dist/game/f3/expedition.js';
import { admitBattles, chooseExpeditionBattle, resolveExpeditionBattles, combatContext } from '../dist/game/f3/combat-expedition.js';

test('expedition combat commits a first death, preserves equipment custody and can reopen the resolved room',()=>{
  const roles=['commander','firstOfficer','security','engineer','communications','medic'];
  const baseHp=Object.fromEntries([...roles,'ensign'].map(role=>[role,100]));
  const c=createCampaign({id:'c',players:roles.map((x,i)=>({id:'p'+i,name:x})),
    assignments:roles.map((role,i)=>({id:'s'+i,label:role,holder:'p'+i,role})),baseHp});
  const campaign={...c,phase:'operations',slots:c.slots.map(s=>s.id==='s2'
    ?{...s,location:{room:'battle'},hp:12,equipment:['gear']}:s.id==='s3'?{...s,location:{room:'battle'}}:s)};
  const exp={...prepareExpedition({id:'d',turn:1,special:false,favorable:false,connected:true,
    theme:'wreck',entry:'entry',rooms:[
      {id:'entry',column:0,row:0,kind:'entry',foes:[],deposits:[]},
      {id:'battle',column:1,row:0,kind:'hostile',foes:[{id:'hostile',strength:'normal'}],deposits:[]}
    ],paths:[{id:'p',a:'entry',b:'battle'}]}),status:'active',visited:['entry','battle'],medical:2};
  const stats={crew:Object.fromEntries([...roles,'ensign'].map(role=>[role,{attack:40,defense:10}])),
    enemies:{weak:{hp:18,attack:30,defense:0},normal:{hp:30,attack:30,defense:0}},behavior:()=> 'aggressive'};
  const catalog=[{id:'gear',slot:'weapon',rarity:'common'}];
  const port={between:(state,lo)=>({state:state+1,value:lo})};
  let battles=admitBattles(campaign,c,exp,[],catalog,port,0,stats).battles;
  battles=chooseExpeditionBattle(campaign,exp,battles,catalog,'p2','s2',{kind:'flee',room:'entry'},stats,1);
  battles=chooseExpeditionBattle(campaign,exp,battles,catalog,'p3','s3',{kind:'defend'},stats,1);
  assert.equal(typeof battles,'object');
  let ended=resolveExpeditionBattles(campaign,exp,battles,catalog,port,0,stats);
  assert.equal(typeof ended,'object');
  assert.equal(ended.campaign.slots.find(s=>s.id==='s2').deaths,1);
  assert.deepEqual(ended.campaign.drops,[{room:'battle',item:'gear'}]);
  assert.equal(ended.exp.medical,2);
  battles=chooseExpeditionBattle(ended.campaign,ended.exp,ended.battles,catalog,'p3','s3',{kind:'attack',target:'hostile'},stats,2);
  ended=resolveExpeditionBattles(ended.campaign,ended.exp,battles,catalog,port,ended.rng,stats);
  assert.equal(typeof ended,'object');
  const ctx=combatContext(catalog,ended.battles);
  assert.equal(ctx.enemies.battle,0);
  let moved=expeditionAction(ended.campaign,ended.exp,'p3',{kind:'recover',actor:'s3',item:'gear'},ctx);
  assert.equal(typeof moved,'object');
  moved=expeditionAction(moved.campaign,moved.expedition,'p3',{kind:'move',actor:'s3',room:'entry'},ctx);
  moved=expeditionAction(moved.campaign,moved.expedition,'p3',{kind:'return',actor:'s3'},ctx);
  assert.equal(typeof moved,'object');
  assert.deepEqual(moved.campaign.armory,['gear']);
  assert.deepEqual(moved.campaign.drops,[]);
  assert.equal(moved.campaign.ship.medical,12);
  assert.equal(moved.expedition.medical,0);
});


test('general retreat discards open choices, requires a known route, and lets sealed actions resolve once',()=>{
  const p=[fighter('a','security',{attack:20}),fighter('b','engineer',{exits:['entry','other']})];
  const first=createBattle('fight','hall',[foe('foe')],['a','b']);
  const opened=seal(first,p,[['a',{kind:'attack',target:'foe'}]]);
  const staged=stageCombatRetreat(opened);
  assert.deepEqual(staged.choices,[]);
  assert.equal(combatRoundSealed(staged),false);
  assert.equal(forceBattleFlee(staged,p).reason,'CB-B01');
  assert.equal(chooseBattle(staged,1,'b',{kind:'flee',room:'unknown'},p).reason,'choice');
  const fleeing=seal(staged,p,[['b',{kind:'flee',room:'other'}]]);
  const forced=forceBattleFlee(fleeing,p).battle;
  const out=resolveBattles([request(forced,p)],0,port,0).rounds[0];
  assert.equal(out.battle.enemies[0].hp,60);
  assert.deepEqual(out.hp.map(x=>x.hp),[85,85]);
  assert.deepEqual(out.escaped.map(x=>x.room),['entry','other']);
  const sealed=seal(opened,p,[['b',{kind:'defend'}]]);
  assert.equal(combatRoundSealed(sealed),true);
  assert.equal(stageCombatRetreat(sealed),sealed);
  const next=resolveBattles([request(sealed,p)],0,port,0).rounds[0].battle;
  assert.equal(next.enemies[0].hp,50);
  assert.equal(next.round,2);
  assert.equal(stageCombatRetreat(next).forcedRetreat,true);
});

test('scarce healing uses PV fraction, never full PV, does not break unresolved exact ties',()=>{
  const p=[fighter('a','medic',{hp:55,maxHp:200}),fighter('b','ensign',{specialty:'medic',hp:28,maxHp:100})];
  const choices=[['a',{kind:'ability',target:'a'}],['b',{kind:'ability',target:'b'}]];
  function round(p) {return seal(createBattle('fight','hall',[foe('disabled',{attack:0})],['a','b']),p,choices);}
  const low=resolveBattles([request(round(p),p)],2,port,0);
  assert.equal(low.medical,1);
  assert.deepEqual(low.rounds[0].battle.used,['a']);
  const tie=[p[0],{...p[1],hp:55,maxHp:200}];
  assert.deepEqual(resolveBattles([request(round(tie),tie)],2,port,0),{outcome:'blocked',reason:'CB-B02'});
  const healthy=[{...p[0],hp:200},p[1]];
  const out=resolveBattles([request(round(healthy),healthy)],2,port,0);
  assert.equal(out.medical,0);
  assert.deepEqual(out.rounds[0].battle.used,['b']);
});

test('equipment and temporary modifiers drive effective targets and the strongest escape attack',()=>{
  const p=[fighter('a','commander',{attack:30,baseAttack:30}),fighter('b','security',{attack:25,baseAttack:10})];
  const b=seal(createBattle('fight','hall',[foe('n')],['a','b']),p,[
    ['a',{kind:'ability',target:'b'}],['b',{kind:'defend'}],
  ]);
  const aimed=resolveBattles([request(b,p)],0,port,0);
  assert.deepEqual(aimed.rounds[0].hp.map(x=>x.hp),[100,95]);
  const q=[fighter('a','ensign',{specialty:'engineer'}),fighter('b')];
  const flee=seal(createBattle('fight','hall',[foe('n',{attack:40}),foe('m')],['a','b']),q,[
    ['a',{kind:'ability',target:'n'}],['b',{kind:'flee',room:'entry'}],
  ]);
  const escaped=resolveBattles([request(flee,q)],0,port,0);
  assert.deepEqual(escaped.rounds[0].hp.map(x=>x.hp),[90,85]);
});

test('general retreat is applied in the expedition adapter without bypassing the escape attack',()=>{
  const roles=['commander','firstOfficer','security','engineer','communications','medic'];
  const baseHp=Object.fromEntries([...roles,'ensign'].map(role=>[role,100]));
  const c=createCampaign({id:'c',players:roles.map((x,i)=>({id:'p'+i,name:x})),
    assignments:roles.map((role,i)=>({id:'s'+i,label:role,holder:'p'+i,role})),baseHp});
  const room='battle';
  const campaign={...c,phase:'encounter',slots:c.slots.map(s=>['s2','s3'].includes(s.id)?{...s,location:{room}}:s)};
  const exp={...prepareExpedition({id:'d',turn:1,special:false,favorable:false,connected:true,theme:'wreck',entry:'entry',
    rooms:[
      {id:'entry',column:0,row:0,kind:'entry',foes:[],deposits:[]},
      {id:room,column:1,row:0,kind:'hostile',foes:[{id:'hostile',strength:'normal'}],deposits:[]},
      {id:'unknown',column:2,row:0,kind:'empty',foes:[],deposits:[]},
    ],paths:[{id:'p',a:'entry',b:room},{id:'q',a:room,b:'unknown'}]}),
    status:'active',visited:['entry',room],medical:2};
  const stats={crew:Object.fromEntries([...roles,'ensign'].map(role=>[role,{attack:10,defense:10}])),
    enemies:{weak:{hp:30,attack:25,defense:5},normal:{hp:60,attack:25,defense:5}},behavior:()=> 'aggressive'};
  for(const sealed of [false,true]) {
    let battles=admitBattles(campaign,c,exp,[],[],port,0,stats).battles;
    battles=chooseExpeditionBattle(campaign,exp,battles,[],'p2','s2',{kind:'attack',target:'hostile'},stats);
    if(sealed)battles=chooseExpeditionBattle(campaign,exp,battles,[],'p3','s3',{kind:'defend'},stats);
    let r=expeditionAction(campaign,exp,'p0',{kind:'retreat'},combatContext([],battles));
    assert.equal(r.expedition.retreat,true);
    battles=admitBattles(r.campaign,campaign,r.expedition,battles,[],port,0,stats).battles;
    if(!sealed)assert.equal(chooseExpeditionBattle(r.campaign,r.expedition,battles,[],'p2','s2',
      {kind:'flee',room:'unknown'},stats),'choice');
    r=resolveExpeditionBattles(r.campaign,r.expedition,battles,[],port,0,stats);
    assert.equal(r.battles[0].enemies[0].hp,sealed?55:60);
    if(sealed){
      assert.equal(r.battles[0].active.length,2);
      r=resolveExpeditionBattles(r.campaign,r.exp,r.battles,[],port,r.rng,stats);
    }
    assert.equal(r.battles[0].active.length,0);
    assert(r.campaign.slots.filter(s=>['s2','s3'].includes(s.id)).every(s=>s.hp<=85));
    assert(!r.exp.visited.includes('unknown'));
  }
});
