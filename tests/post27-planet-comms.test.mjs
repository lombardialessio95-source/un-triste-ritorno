import test from 'node:test';
import assert from 'node:assert/strict';
import {createDungeon} from '../dist/game/f3/expedition-dungeon.js';
import {expeditionAction,expeditionPublic,prepareExpedition} from '../dist/game/f3/expedition.js';
import {createCampaign} from '../dist/game/f1/campaign.js';
import {roles} from '../dist/game/f1/model.js';
import {SessionMotor} from '../dist/game/f5/session-port.js';
import {startLocal} from '../dist/game/f5/local-session.js';
import {reducedSetup} from '../dist/game/f5/local-config.js';

const make=(special,radio,turn=1)=>createDungeon('d'+turn,turn,{between:({n,state},min,max)=>{
 const next=(Math.imul(state,1664525)+1013904223)>>>0;
 return {state:{n:n+1,state:next},value:n===0?(special?81:80):n===2?radio:min+next%(max-min+1)};
}},{n:0,state:123}).dungeon;

test('POST-27: soglie originali delle radio per ordinari e speciali',()=>{
 for(const special of [false,true]){
  let broken=0;for(let roll=1;roll<=100;roll++){
   const d=make(special,roll);assert.equal(d.special,special);if(!d.connected)broken++;
  }
  assert.equal(broken,special?25:10);
 }
});
test('POST-27: interruzione per una visita, richiami vietati, rientro individuale e nuova visita',()=>{
 const campaign=createCampaign({id:'c',baseHp:Object.fromEntries(roles.map(r=>[r,100])),
  players:roles.map((_,i)=>({id:'p'+i,name:'N'+i})),
  assignments:roles.map((role,i)=>({id:'s'+i,holder:'p'+i,role,label:'N'+i}))});
 const c={...campaign,phase:'encounter'},ctx={catalog:[]};
 const visit=prepareExpedition(make(false,10));
 assert.equal(expeditionPublic(c,visit).connected,null);
 const landed=expeditionAction(c,visit,'p0',{kind:'dispatch',slots:['s1','s2'],medical:0},ctx);
 assert.equal(expeditionPublic(landed.campaign,landed.expedition).connected,false);
 for(const [command,error] of [[{kind:'recall',slot:'s1'},'command'],[{kind:'retreat'},'command'],[{kind:'dispatch',slots:['s3'],medical:0},'dispatch']])
  assert.equal(expeditionAction(landed.campaign,landed.expedition,'p0',command,ctx),error);
 const first=expeditionAction(landed.campaign,landed.expedition,'p1',{kind:'return',actor:'s1'},ctx);
 assert.equal(expeditionPublic(first.campaign,first.expedition).connected,false);
 const last=expeditionAction(first.campaign,first.expedition,'p2',{kind:'return',actor:'s2'},ctx);
 assert.equal(expeditionPublic(last.campaign,last.expedition).connected,null);
 const second=expeditionAction({...last.campaign,turn:2},prepareExpedition(make(false,11,2)),'p0',{kind:'dispatch',slots:['s1'],medical:0},ctx);
 assert.equal(expeditionPublic(second.campaign,second.expedition).connected,true);
});
test('POST-27: la radio non rivela il tipo di pianeta dal salvataggio prima dello sbarco',()=>{
 const cp=startLocal(reducedSetup(['Ada','Bruno','Carla']),'memory',{seed:32,epoch:'test'}).checkpoint();
 const motor=new SessionMotor(cp.snapshot,'test');
 assert.equal(motor.publicView().planetCommunications,null);
 assert.deepEqual(motor.phoneSharedView(),{phase:'boundary',turn:1,planetCommunications:null});
 assert.equal(Object.hasOwn(motor.personalView('p0'),'planetCommunications'),false);
});
