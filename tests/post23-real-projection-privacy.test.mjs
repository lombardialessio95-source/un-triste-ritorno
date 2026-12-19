import test from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../dist/game/f5/local-session.js';
import {reducedSetup} from '../dist/game/f5/local-config.js';
import {SessionMotor} from '../dist/game/f5/session-port.js';
import {createStrategy,STRATEGIES} from '../scripts/post23/strategies.mjs';

test('POST-23: real public/phone projections hide target, world RNG and another player’s objective',()=>{
 const original=startLocal(reducedSetup(['Ada','Bruno','Carla','Dario']),'memory',{seed:92,epoch:'privacy-test'}).checkpoint().snapshot;
 const counterfactual=structuredClone(original);
 const alternative=Object.keys(counterfactual.galaxy.locations)[5];
 // Controlled counterfactual, never used as a campaign in the study.
 counterfactual.galaxy.locations[counterfactual.galaxy.target]=counterfactual.galaxy.locations[alternative];
 delete counterfactual.galaxy.locations[alternative];
 counterfactual.galaxy.target=alternative;
 counterfactual.random^=2026;
 counterfactual.modules.local.people.permanent={player:'p1',objective:'saboteur',target:null,progress:0,status:'pending'};
 const a=new SessionMotor(original,'privacy-test'),b=new SessionMotor(counterfactual,'privacy-test');
 const av={publicView:a.publicView(),actorView:a.personalView('p0')};
 const bv={publicView:b.publicView(),actorView:b.personalView('p0')};
 assert.deepEqual(av,bv);
 assert.notDeepEqual(a.personalView('p1'),b.personalView('p1'),'positive control: authorized viewer can see its own objective');
 const context={kind:'route',options:[{label:'111',coordinate:'111',tag:'route'},{label:'221',coordinate:'221',tag:'route'}],history:{}};
 for(const name of STRATEGIES)assert.equal(createStrategy(name,{seed:64}).choose({...context,...av}),createStrategy(name,{seed:64}).choose({...context,...bv}),name);
});
