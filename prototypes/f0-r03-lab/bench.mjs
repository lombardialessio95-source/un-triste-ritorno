import {writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {build} from './load.mjs';
import {scenario,core,validatedFixture} from './lab.mjs';
import {isDeepStrictEqual} from 'node:util';
const base=dirname(fileURLToPath(import.meta.url));
const out=resolve(process.argv[2]??'r03-output');
if(out===base||out.startsWith(base+'/'))throw Error('Indicare una directory output fuori dal prototipo');
const built=await build();
const samples=Number(process.env.SAMPLES??3), stress=process.env.FAST!=='1';
if(!Number.isInteger(samples)||samples<1||samples>10)throw Error('SAMPLES: da 1 a 10');
const percentile=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.ceil(v.length*p)-1)];
const stats=v=>({p50:percentile(v,.5),p95:percentile(v,.95),samples:v});
function differential(a,b){
  if(!isDeepStrictEqual(a.result,b.result))throw Error('Risultati non equivalenti');
  for(const k of ['ops','counters','bytes','stats'])if(!isDeepStrictEqual(a.metrics[k],b.metrics[k]))throw Error('Misura non equivalente: '+k);
}
async function timed(fn){
  if(global.gc)global.gc();
  const ram=process.memoryUsage(), cpu=process.cpuUsage(), t=performance.now();
  const data=await fn();const ms=performance.now()-t, used=process.cpuUsage(cpu);
  const end=process.memoryUsage();
  return {data,ms,cpuMs:(used.user+used.system)/1000,rssDelta:end.rss-ram.rss,heapDelta:end.heapUsed-ram.heapUsed,rssEnd:end.rss,heapEnd:end.heapUsed};
}
const rows=[];
for(const n of [3,12]){
  // Same implementation warm-up after fixed copy verification, excluded from measured samples.
  for(const variant of ['full','delta'])await scenario(built,{n,count:250,variant});
  for(const count of stress?[100,1000,10000,50000]:[100,1000]){
    const record={n,count,batchSize:250,samples,variants:{},core:{}};
    const by={full:[],delta:[]};
    for(let i=0;i<samples;i++){
      const order=i%2?['delta','full']:['full','delta'];
      const got={};
      for(const variant of order)got[variant]=await timed(()=>scenario(built,{n,count,variant}));
      differential(got.full.data,got.delta.data);
      for(const variant of order){
        const {data,...metric}=got[variant];
        const hash=createHash('sha256').update(JSON.stringify(data.result)).digest('hex');
        by[variant].push({...metric,...data.metrics,digest:hash});
      }
    }
    for(const [variant,v] of Object.entries(by)){
      record.variants[variant]={elapsedMs:stats(v.map(x=>x.ms)),cpuMs:stats(v.map(x=>x.cpuMs)),
        scanTotalMs:stats(v.map(x=>x.scan.reduce((a,b)=>a+b,0))),scanBatchMs:stats(v.flatMap(x=>x.scan)),serialMs:stats(v.flatMap(x=>x.serial)),
        drainBatchMs:stats(v.flatMap(x=>x.drains)),rssDelta:stats(v.map(x=>x.rssDelta)),heapDelta:stats(v.map(x=>x.heapDelta)),
        seenInputs:v[0].seenInputs,counters:v[0].counters,bytes:v[0].bytes,ops:v[0].ops,queuedMax:v[0].queuedMax,
        uncertain:v[0].uncertain,digest:v[0].digest,rssEnd:v.map(x=>x.rssEnd),heapEnd:v.map(x=>x.heapEnd)};
    }
    const clean=validatedFixture(count,n);
    for(const variant of ['array','index'])core(built,variant,clean.slice(0,250));
    const cs={array:[],index:[]};
    for(let i=0;i<samples;i++){
      const got={};
      for(const variant of i%2?['index','array']:['array','index'])got[variant]=await timed(()=>core(built,variant,clean));
      if(!isDeepStrictEqual(got.array.data,got.index.data))throw Error('Microbenchmark non equivalente');
      for(const variant of Object.keys(got))cs[variant].push(got[variant].ms);
    }
    for(const [k,v] of Object.entries(cs))record.core[k]={elapsedMs:stats(v)};
    rows.push(record);
    console.log(JSON.stringify({n,count,full:record.variants.full.elapsedMs.p50,delta:record.variants.delta.elapsedMs.p50,coreArray:record.core.array.elapsedMs.p50,coreIndexed:record.core.index.elapsedMs.p50}));
  }
}
const data={runtime:process.version,v8:process.versions.v8,os:process.platform,arch:process.arch,processors:cpus().length,cpuModel:cpus()[0]?.model,
 forcedGc:typeof global.gc==='function',method:'Modulo PING e sequencer originali, trasporto locale simulato; benchmark core isolato su input prevalidati',rows};
await mkdir(out,{recursive:true});
await writeFile(join(out,'risultati.json'),JSON.stringify(data,null,2)+'\n');
const csv=['Client,Comandi,Variante,Wall_p50_ms,Wall_p95_ms,Scan_tot_p50_ms,Scan_batch_p95_ms,CPU_p50_ms,Heap_delta_p50_B,RSS_delta_p50_B,Serial_p50_ms,Command_B,Receipt_B,Accepted_B,Osservazioni,Read_sim,Update_sim,Queue_max,Accepted,Rejected,Incerti'];
for(const {n,count,variants} of rows)for(const [k,v] of Object.entries(variants)){
  csv.push([n,count,k,v.elapsedMs.p50,v.elapsedMs.p95,v.scanTotalMs.p50,v.scanBatchMs.p95,v.cpuMs.p50,v.heapDelta.p50,v.rssDelta.p50,
    v.serialMs.p50,v.bytes.commands,v.bytes.receipts,v.bytes.accepted,v.seenInputs,v.ops.readServer,v.ops.updates,v.queuedMax,v.counters.ok,count-v.counters.ok,v.uncertain].join(','));
}
await writeFile(join(out,'risultati.csv'),csv.join('\n')+'\n');
