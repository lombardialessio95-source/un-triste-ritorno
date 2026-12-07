import {writeFileSync} from 'node:fs';
import {runBank,measure} from './benchmark.mjs';
const a=process.argv.slice(2);
const seeds=[];
let negative=true, benchmark=false, json, csv;
for(let i=0;i<a.length;i++){
  const arg=a[i];
  if(arg==='--seed')seeds.push(Number(a[++i]));
  else if(arg==='--no-negative')negative=false;
  else if(arg==='--benchmark')benchmark=true;
  else if(arg==='--json' || arg==='--csv'){
    const path=a[++i];
    if(!path || path.startsWith('--')) throw new Error('Percorso mancante');
    if(arg==='--json')json=path;else csv=path;
  } else throw new Error('Opzione non riconosciuta');
}
if(!seeds.length)seeds.push(1,17,0xffffffff);
const runs=seeds.map(seed=>runBank({seed,includeIntentionalNegatives:negative}));
const out={runtime:'Node '+process.versions.node,runs,benchmarks:benchmark?measure(seeds[0]):[]};
function save(path,data){
  if(path)writeFileSync(path,data,{flag:'wx'});
}
save(json,JSON.stringify(out,null,2)+'\n');
save(csv,['type,seed,id,outcome,units,samples,p50_ms,p95_ms',
  ...runs.flatMap(run=>run.results.map(x=>['scenario',run.seed,x.id,x.status,'','','',''].join(','))),
  ...out.benchmarks.map(x=>['benchmark',seeds[0],x.name,'',x.size,x.samples,x.p50Ms,x.p95Ms].join(','))
].join('\n')+'\n');
for(const run of runs) console.log('seed=%d PASS=%d FAIL=%d SKIP=%d',run.seed,run.counts.PASS,run.counts.FAIL,run.counts.SKIP);
for(const b of out.benchmarks) console.log(b.name,b.size,'p50',b.p50Ms.toFixed(3),'ms; p95',b.p95Ms.toFixed(3),'ms');
if(runs.some(r=>r.counts.FAIL))process.exitCode=1;
