import test from 'node:test';
import assert from 'node:assert/strict';
import {SessionMotor} from '../dist/game/f5/session-port.js';
import {startLocal} from '../dist/game/f5/local-session.js';
import {reducedSetup} from '../dist/game/f5/local-config.js';
const epoch='post19';
function bench(dual=false,demo=false){
 const initial=structuredClone(startLocal(reducedSetup(['Ada','Bruno','Carla']),'memory',{seed:9}).checkpoint().snapshot);
 if(dual)initial.effects.dualFrom=0;
 const motor=new SessionMotor(initial,epoch,demo?'p0':undefined);
 motor.setPaused(false);
 let n=0;
 const request=(action,revision=motor.revision())=>({id:'c'+ ++n,epoch,revision,action});
 const choose=(player,id,slot)=>motor.submit(player,request({kind:'choice',id,...(slot?{slot}:{})}));
 const host=(action)=>motor.host(request(typeof action==='string'?{id:action}:action));
 const step=id=>assert.equal(host(id).status,'accepted',id);
 const advance=()=>{step('begin');step('step');step('step');};
 const table=()=>motor.hostView().publicControls;
 const actions=p=>motor.personalView(p)?.choices.flatMap(s=>s.actions)??[];
 return {motor,request,host,choose,step,advance,table,actions};
}
test('POST-27: only demo companions follow the human along legal known moves and board after them',()=>{
 for(const demo of [true,false]){
  const h=bench(false,demo);h.advance();
  assert.equal(h.host({kind:'public-route',player:'p0',coordinate:'111'}).status,'accepted');
  h.step('planet');
  assert.equal(h.host({kind:'public-launch',player:'p0',slots:['s0','s1','s2'],medical:0}).status,'accepted');
  const bot=()=>h.motor.personalView('p1').demoMove;
  const lead=()=>h.table().units.find(x=>x.slot==='s0');
  assert.equal(bot(),undefined);
  const move=lead().actions.find(x=>x.id.startsWith('move:'));
  assert.ok(move?.room);
  assert.equal(h.choose('p0',move.id,'s0').status,'accepted');
  if(!demo){assert.equal(bot(),undefined);continue;}
  assert.deepEqual(bot(),{slot:'s1',id:move.id});
  assert.equal(h.motor.personalView('p0').demoMove,undefined);
  assert.equal(h.choose('p2',bot().id,bot().slot).status,'rejected');
  assert.equal(h.choose('p1',bot().id,bot().slot).status,'accepted');
  const back=lead().actions.find(x=>x.id.startsWith('move:')&&x.room.endsWith('_r0'));
  assert.ok(back);
  assert.equal(h.choose('p0',back.id,'s0').status,'accepted');
  assert.equal(h.choose('p0','return','s0').status,'accepted');
  assert.deepEqual(bot(),{slot:'s1',id:back.id});
  assert.equal(h.choose('p1',bot().id,bot().slot).status,'accepted');
  assert.deepEqual(bot(),{slot:'s1',id:'return'});
  assert.equal(h.choose('p1',bot().id,bot().slot).status,'accepted');
  assert.equal(bot(),undefined);
 }
});
