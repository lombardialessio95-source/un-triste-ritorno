import assert from "node:assert/strict";
import {runCampaign} from '../scripts/post23/driver.mjs';
for(const [seed,policySeed,crew,strategy,fuel=15,materials=15,medical=15] of [[1999410858,2399498000,4,'exploratory'],[55061610,2104034358,3,'random'],[582153611,3538664690,4,'random',30],[1673470521,4099014000,4,'exploratory',20,10,20],[985423212,3669552479,6,'random'],[1854299146,108492881,4,'random',20,10,0],[108492881,3260803564,6,'investigative']]){
const r=await runCampaign({seed,policySeed,crew,strategy,resources:{fuel,materials,medical},skill:'medium',maxTurns:500,maxActions:18000});assert.ok(["win","loss"].includes(r.outcome),seed+" "+r.turns+" "+r.cause); console.log(seed,r.turns,r.outcome,r.cause)}
