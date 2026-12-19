import test from 'node:test';
import assert from 'node:assert/strict';
import {STRATEGIES,createStrategy} from '../scripts/post23/strategies.mjs';
import {runCampaign} from '../scripts/post23/driver.mjs';

const ship={fuel:8,materials:10,medical:8,hull:100};
const health=(value,medical)=>({tag:'launch',action:'dispatch',roles:['Ingegnere','Sicurezza'],teamHealth:[value,.75],medical});
const choose=(kind,options,history={})=>createStrategy('expert',{seed:1}).choose({kind,options,history,publicView:{ship}});

test('expert selects healthy personnel and equipment appropriate to injury risk',()=>{
 const injured=health(.24,4), ready=health(.75,2);
 assert.equal(choose('launch',[injured,ready]),ready);
 const empty=health(.40,0), equipped=health(.40,4);
 assert.equal(choose('launch',[empty,equipped]),equipped);
});
test('expert exits sooner with a voluntarily reported injury and prioritizes legitimate clues',()=>{
 const gather={tag:'table',action:'gather-public',label:'Raccogli risorsa'}, leave={tag:'table',action:'return',label:'Rientra sulla nave'};
 assert.equal(choose('table',[gather,leave],{sharedTeamHealth:[.24],expeditionMoves:1}),leave);
 assert.equal(choose('table',[gather,leave],{sharedTeamHealth:[.75],expeditionMoves:1}),gather);
 const keep={tag:'phone',label:"Conserva l’indizio"}, share={tag:'phone',label:"Condividi l’indizio"};
 assert.equal(choose('phone',[keep,share]),share);
});
test('expert is deterministic through the real engine runner and all old policies remain registered',async()=>{
 assert.deepEqual(STRATEGIES,['casuale','prudente','esplorativa','investigativa','adattiva','esperta']);
 const settings={seed:20003,policySeed:3051,crew:4,strategy:'expert',resources:{fuel:15,materials:15,medical:15},maxTurns:70,maxActions:3500};
 const {elapsedMs:a,...one}=await runCampaign(settings);
 const {elapsedMs:b,...two}=await runCampaign(settings);
 assert.deepEqual(one,two);
 assert.ok(one.turns>1);
 assert.notEqual(one.outcome,'error',one.cause);
});
