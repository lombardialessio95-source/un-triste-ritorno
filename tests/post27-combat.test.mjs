import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal,restoreLocal} from '../dist/game/f5/local-session.js';
import {reducedSetup} from '../dist/game/f5/local-config.js';
import {createBattle,chooseBattle,resolveBattles} from '../dist/game/f3/combat.js';

function captainInCombat({hp,medical}){
 const initial=structuredClone(startLocal(reducedSetup(['Ada','Bruno','Carla']),'memory',{seed:9}).checkpoint().snapshot);
 initial.campaign.slots.find(s=>s.id==='s0').hp=hp;
 const game=restoreLocal(initial,'post27');
 assert.equal(game.boardAction('begin'),undefined);
 assert.equal(game.continueAutomatic(),undefined);
 assert.equal(game.propose('p0','111'),undefined);
 assert.equal(game.boardAction('planet'),undefined);
 assert.equal(game.dispatch('p0',['s0'],medical),undefined);
 for(let i=1;i<=3;i++){
  const move=game.phoneChoices('p0','s0').find(a=>a.id.startsWith('move:')&&a.id.endsWith('_r'+i));
  assert.ok(move);
  assert.equal(game.phoneAction('p0','s0',move.id),undefined);
 }
 return game;
}
test('POST-27: actual combat choices do not offer a futile medical action',()=>{
 for(const data of [{hp:100,medical:1},{hp:55,medical:0},{hp:55,medical:1}]){
  const game=captainInCombat(data);
  const known=game.phoneChoices('p0','s0');
  assert.ok(known.some(a=>a.id.startsWith('attack:')));
  const heal=known.find(a=>a.id==='ability:s0:medic');
  assert.equal(!!heal,data.hp===55&&data.medical===1);
  if(heal){
   assert.equal(game.phoneAction('p0','s0',heal.id),undefined);
   assert.equal(game.boardAction('round'),undefined);
   assert.ok(!game.phoneChoices('p0','s0').some(a=>a.id===heal.id));
  }
 }
});
const port={between:(state,lo)=>({value:lo,state:state+1})};
const fighter=(id,role,specialty=null)=>({id,role,specialty,hp:100,maxHp:100,baseAttack:20,attack:20,defense:10,exits:['entry']});
const enemy=(behavior='aggressive',props={})=>({id:'target',tier:'normal',behavior,hp:60,maxHp:60,attack:25,defense:11,...props});
function run(p,e,acts){
 let b=createBattle('fight','room',e,p.map(f=>f.id));
 for(const [slot,action] of acts){
  const result=chooseBattle(b,b.round,slot,action,p);
  assert.equal(result.outcome,'accepted');
  b=result.battle;
 }
 const result=resolveBattles([{battle:b,round:b.round,fighters:p}],0,port,1);
 assert.equal(result.outcome,'resolved');
 return result;
}
test('POST-27: reduced/full skill strengths and exact effects before rounding',()=>{
 for(const [role,specialty,expected] of [
  ['communications',null,46],['ensign','communications',49],
  ['security',null,42],['ensign','security',47],
 ]){
  const signal=specialty==='communications'||role==='communications';
  const p=[fighter('a',role,specialty),fighter('b','commander')];
  const r=run(p,[enemy()],[['a',{kind:'ability',target:'target'}],['b',signal?{kind:'attack',target:'target'}:{kind:'defend'}]]);
  assert.equal(r.rounds[0].battle.enemies[0].hp,expected);
  assert.deepEqual(r.rounds[0].battle.used,['a']);
 }
});
test('POST-27: vindictive, opportunist and instinctive targets are never redrawn after damage',()=>{
 const p=[fighter('a','security'),{...fighter('b','security'),hp:15}];
 for(const behavior of ['vindictive','opportunist','instinctive']){
  const foes=[enemy(behavior,{id:'x',attack:40,lastAttacker:'b'}),enemy(behavior,{id:'y',attack:40,lastAttacker:'b'})];
  const result=run(p,foes,[['a',{kind:'defend'}],['b',{kind:'defend'}]]);
  assert.deepEqual(result.rounds[0].dead,behavior==='instinctive'?[]:['b']);
  assert.equal(result.rounds[0].hp[0].hp,behavior==='instinctive'?60:100);
  assert.equal(result.rng,behavior==='instinctive'?3:1);
 }
});
