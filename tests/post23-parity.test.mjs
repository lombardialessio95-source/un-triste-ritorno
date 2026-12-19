import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGame,SessionMotor} from '../dist/game/f5/session-port.js';
import {seededMotor,runCampaign} from '../scripts/post23/driver.mjs';

test('POST-23: motore headless e avvio applicativo concordano a eventi e risorse iniziali uguali',async()=>{
 const seed=92,crew=6,resources={fuel:17,materials:9,medical:7};
 const names=Array.from({length:crew},(_,i)=>'Giocatore '+(i+1));
 const originals=crypto.getRandomValues;
 let setup;
 crypto.getRandomValues=function(typed){
  if(typed instanceof Uint32Array&&typed.length===1){typed[0]=seed;return typed;}
  return originals.call(this,typed);
 };
 try{setup=await prepareGame(names,undefined,undefined,undefined,undefined,undefined,undefined,resources);}
 finally{crypto.getRandomValues=originals;}
 const a=new SessionMotor(setup.checkpoint.domain.snapshot,'app-comparison'),b=seededMotor({seed,crew,resources}).motor;
 const projection=m=>{const p=m.publicView();return {turn:p.turn,phase:p.phase,ship:p.ship,sectors:p.sectors,choices:p.choices};};
 assert.deepEqual(projection(a),projection(b));
 assert.equal(a.expectedPlayers().length,crew);
 assert.equal(a.expectedPlayers().length,b.expectedPlayers().length);
 a.setPaused(false);
 const call=(m,epoch,id,action)=>m.host({epoch,id,revision:m.revision(),action});
 assert.equal(call(a,'app-comparison','begin',{id:'begin'}).status,'accepted');
 assert.equal(call(b,'post23-model','begin',{id:'begin'}).status,'accepted');
 assert.deepEqual(projection(a),projection(b));
});
test('POST-23: stessi semi e stessa strategia riproducono l’esito legittimo',async()=>{
 const opt={seed:92,crew:4,resources:{fuel:8,materials:5,medical:5},strategy:'prudent',policySeed:17,maxTurns:30,maxActions:1800};
 const clean=({elapsedMs,...r})=>r;
 assert.deepEqual(clean(await runCampaign(opt)),clean(await runCampaign(opt)));
});
