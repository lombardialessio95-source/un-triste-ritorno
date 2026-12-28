// Fixed seeds for coverage of crew sizes, starting stock and puzzle types.
import {runCampaign} from './post23/driver.mjs';
import {STRATEGIES} from './post23/strategies.mjs';
const types=['memory','number','symbols','logic'];
let total=0,turns=0,actions=0,failures=0;
for(const amount of [10,15,20])for(const puzzle of types)for(let crew=3;crew<=6;crew++){
 const index=total++;
 const seed=20261228+index*7919;
 const config={seed,policySeed:seed+241,crew,puzzle,strategy:STRATEGIES[index%STRATEGIES.length],
  resources:{fuel:amount,materials:amount,medical:amount},skill:'medium',maxTurns:500,maxActions:18000};
 const r=await runCampaign(config);
 turns+=r.turns;actions+=r.actions;
 console.log(seed,crew,puzzle,r.turns,r.actions,r.outcome,r.cause);
 if(!['win','loss'].includes(r.outcome))failures++;
}
console.log({total,turns,actions,failures});
if(failures)process.exitCode=1;
