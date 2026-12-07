import {performance} from 'node:perf_hooks';
import {audit,synthetic} from './validator.mjs';
const m=synthetic(12);
const ms=[];
for(let i=0;i<200;i++)audit(m);
for(let i=0;i<15;i++){
  const t=performance.now();
  for(let j=0;j<1000;j++)audit(m);
  ms.push((performance.now()-t)/1000);
}
ms.sort((a,b)=>a-b);
console.log(JSON.stringify({version:process.version,platform:process.platform,
  test:'12 umani, due mondi sintetici, otto trascrizioni espanse per audit',runs:15000,
  warmup:200,medianMsPerAudit:ms[7],minMsPerAudit:ms[0],maxMsPerAudit:ms[14],
  processRssBytes:process.memoryUsage().rss},null,2));
