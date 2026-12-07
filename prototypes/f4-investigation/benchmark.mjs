import {performance} from 'node:perf_hooks';
import {audit,synthetic} from './validator.mjs';
import {example,reconstruct} from './alibis.mjs';
const m=synthetic(12);
function measure(call,runsPerBatch){
  for(let i=0;i<Math.min(200,runsPerBatch*2);i++)call();
  const ms=[];
  const samples=15;
  for(let i=0;i<samples;i++){
    const t=performance.now();
    for(let j=0;j<runsPerBatch;j++)call();
    ms.push((performance.now()-t)/runsPerBatch);
  }
  ms.sort((a,b)=>a-b);
  return {runs:samples*runsPerBatch,warmup:Math.min(200,runsPerBatch*2),medianMsPerAudit:ms[7],
    minMsPerAudit:ms[0],maxMsPerAudit:ms[14],processRssBytes:process.memoryUsage().rss};
}
const reopen=[];
for(const [n,b] of [[3,1000],[6,500],[9,60],[12,5]]){
  const {input,evidence}=example(n);
  const options={requireInnocentLie:true};
  const sample=reconstruct(input,evidence,options);
  reopen.push({n,enumerated:sample.enumerated,compatible:sample.compatibleWorlds,
    ...measure(()=>reconstruct(input,evidence,options),b)});
}
console.log(JSON.stringify({version:process.version,platform:process.platform,
  legacy:{enumerated:8,...measure(()=>audit(m),1000)},reconstruction:reopen,
  memoryMethod:'RSS di processo dopo ogni serie; non picco, non incremento attribuibile al modello'},null,2));
