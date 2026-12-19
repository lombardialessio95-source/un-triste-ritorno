import {createHash} from 'node:crypto';
import {appendFileSync, fsyncSync, closeSync, existsSync, openSync, mkdirSync, readFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {parseArgs} from 'node:util';
import {performance} from 'node:perf_hooks';
const resourceRows=[
 [5,5,5],[10,10,10],[15,10,10],[15,15,15],[20,10,10],[20,15,15],[20,20,20],
 [25,15,15],[30,15,15],[30,20,20],[40,20,20],[50,25,25],[75,30,30],[100,50,50],[100,100,100],
 [20,0,10],[20,20,10],[20,10,0],[20,10,20],[30,10,10],
];
const strategies=['random','prudent','exploratory','investigative','adaptive','esperta'];
const stock=([fuel,materials,medical])=>({fuel,materials,medical});
const hash=(...fields)=>createHash('sha256').update(JSON.stringify(['UTR:POST25:v1',...fields])).digest().readUInt32BE();
const {values:arg}=parseArgs({options:{
 phase:{type:'string',default:'pilot'}, out:{type:'string'}, repeats:{type:'string'},
 shard:{type:'string',default:'0'}, shards:{type:'string',default:'1'}, cells:{type:'string'},
 'max-turns':{type:'string',default:'500'}, 'max-actions':{type:'string',default:'18000'},
 'driver-stamp':{type:'string',default:'worktree'}, 'plan-only':{type:'boolean'}, 'max-rows':{type:'string'},
}});
const phase=arg.phase;
if(!['pilot','explore','refine','confirm'].includes(phase))throw Error('fase sconosciuta');
const repeats=Number(arg.repeats??(phase==='pilot'?2:phase==='confirm'?385:20));
const shard=Number(arg.shard),shards=Number(arg.shards),maxTurns=Number(arg['max-turns']),maxActions=Number(arg['max-actions']);
if(![repeats,shard,shards,maxTurns,maxActions].every(Number.isSafeInteger)||repeats<1||shards<1||shard<0||shard>=shards||maxTurns<1||maxActions<1)throw Error('parametri non validi');
if(['refine','confirm'].includes(phase)&&!arg.cells)throw Error('per affinamento e conferma congelare prima un file delle celle');
const cell=(crew,strategy,resources,skill='medium',condition='ordinary')=>({crew,strategy,resources,skill,condition});
const population=arg.cells?JSON.parse(readFileSync(arg.cells,'utf8')):
 [3,4,5,6].flatMap(crew=>strategies.flatMap((strategy,i)=>
 (phase==='pilot'?[resourceRows[[1,3,6,9,13][(i+crew)%5]]]:resourceRows).map(row=>cell(crew,strategy,stock(row)))));
if(!Array.isArray(population)||!population.length)throw Error('nessuna cella');
const jobs=new Map();
for(const c of population){
 const {crew,strategy,resources,skill='medium',condition='ordinary'}=c;
 if(![3,4,5,6].includes(crew)||!strategies.includes(strategy)||!resources||
 ![resources.fuel,resources.materials,resources.medical].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=100)||resources.fuel<1)throw Error('cella non valida');
 for(let replicate=0;replicate<repeats;replicate++){
  // The shared engine seed does not depend on resources/policy: paired comparisons.
  // Validation, exploration, refinement and confirmation have disjoint namespaces.
  const seed=hash('engine',phase,crew,replicate);
  const policySeed=hash('policy',phase,crew,replicate);
  const id=[phase,crew,strategy,resources.fuel,resources.materials,resources.medical,skill,condition,replicate].join(':');
  if(jobs.has(id))throw Error('cella duplicata: '+id);
  jobs.set(id,{id,phase,seed,policySeed,replicate,crew,resources,strategy,skill,condition});
 }
}
const assigned=[...jobs.values()].filter(x=>hash('shard',x.id)%shards===shard);
const plan={phase,total:jobs.size,assigned:assigned.length,shard,shards,repeats,maxTurns,maxActions,driverStamp:arg['driver-stamp']};
console.log(JSON.stringify({type:'plan',...plan}));
if(!arg['plan-only']){
 if(!arg.out)throw Error('specificare --out');
 const maxRows=arg['max-rows']===undefined?Infinity:Number(arg['max-rows']);
 if(maxRows!==Infinity&&(!Number.isSafeInteger(maxRows)||maxRows<1))throw Error('max-rows non valido');
 const {runCampaign}=await import('../post23/driver.mjs');
 mkdirSync(dirname(arg.out),{recursive:true});
 const previous=existsSync(arg.out)?readFileSync(arg.out,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse):[];
 const done=new Set();
 for(const row of previous){
  if(done.has(row.id)||!jobs.has(row.id)||hash('shard',row.id)%shards!==shard||row.driverStamp!==plan.driverStamp||row.maxTurns!==maxTurns||row.maxActions!==maxActions)
    throw Error('checkpoint duplicato o di altro protocollo/codice: '+row.id);
  done.add(row.id);
 }
 const fd=openSync(arg.out,'a');
 const counts={win:0,loss:0,incomplete:0,error:0};
 for(const row of previous){if(!Object.hasOwn(counts,row.outcome))throw Error('esito non valido');counts[row.outcome]++;}
 const started=performance.now();
 let added=0,peakRss=process.memoryUsage().rss;
 try{
  for(const params of assigned){
   if(done.has(params.id))continue;
   if(added>=maxRows)break;
   const start=performance.now();
   let data;
   try{
    data=await runCampaign({...params,maxTurns,maxActions});
    if(!data||!Object.hasOwn(counts,data.outcome))throw Error('esito driver non valido');
   }catch(error){data={outcome:'error',cause:'driver_exception',detail:String(error?.message??error).slice(0,320),turns:null};}
   peakRss=Math.max(peakRss,process.memoryUsage().rss);
   const elapsedMs=performance.now()-start;
   const {id,seed,policySeed,replicate,phase,crew,resources,strategy,skill,condition}=params;
   appendFileSync(fd,JSON.stringify({...data,id,seed,policySeed,replicate,phase,crew,resources,strategy,skill,condition,
    elapsedMs,driverStamp:plan.driverStamp,maxTurns,maxActions,rssBytes:process.memoryUsage().rss})+'\n');
   counts[data.outcome]++;added++;
   if(added%10===0||phase==='pilot'){fsyncSync(fd);console.log(JSON.stringify({type:'progress',done:previous.length+added,assigned:assigned.length,...counts}));}
  }
 }finally{fsyncSync(fd);closeSync(fd);}
 console.log(JSON.stringify({type:'checkpoint',file:arg.out,done:previous.length+added,assigned:assigned.length,...counts,peakRss,workerElapsedMs:performance.now()-started}));
}
