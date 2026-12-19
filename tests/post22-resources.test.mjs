import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL_RESOURCE_PRESETS,requireInitialResources} from '../dist/game/f1/initial-resources.js';
import {prepareGame,SessionMotor} from '../dist/game/f5/session-port.js';
import {parseDurable,successor} from '../dist/saves/persistent.js';
test('POST-22: starting stock presets, all endpoints, no invalid initial quantities',async()=>{
 const expected=[{fuel:10,materials:10,medical:10},{fuel:15,materials:15,medical:15},{fuel:20,materials:20,medical:20}];
 assert.deepEqual(Object.values(INITIAL_RESOURCE_PRESETS),expected);
 const roster=['Alfa','Beta','Gamma'];
 for(const resources of [undefined,...expected,{fuel:1,materials:0,medical:0},{fuel:100,materials:100,medical:100},{fuel:1,materials:100,medical:44}]){
  const prepared=await prepareGame(roster,undefined,undefined,undefined,undefined,undefined,undefined,resources);
  const loaded=await parseDurable(JSON.stringify(prepared.checkpoint));
  const result={hull:100,...(resources??expected[0])};
  assert.deepEqual(new SessionMotor(loaded.domain.snapshot,'post22-cold').publicView().ship,result);
  assert.deepEqual(loaded.domain.snapshot.campaign.ship,result);
 }
 for(const values of [null,{}, {fuel:0}, {fuel:101}, {fuel:1.5}, {fuel:'15'}, {materials:-1}, {medical:101},{medical:NaN}]){
  const candidate=values===null?null:{...expected[0],...values};
  if(values!==null&&Object.keys(values).length===0){assert.throws(()=>requireInitialResources(values));continue;}
  assert.throws(()=>requireInitialResources(candidate),/initial-resources/);
 }
 const p=await prepareGame(roster);
 const snapshot=structuredClone(p.checkpoint.domain.snapshot);
 snapshot.campaign.ship.fuel=134;
 const cp=await successor(p.checkpoint,0,undefined,{...p.checkpoint.domain,snapshot});
 const imported=await parseDurable(JSON.stringify(cp));
 assert.equal(new SessionMotor(imported.domain.snapshot,'post22-legacy-runtime').publicView().ship.fuel,134);
});
