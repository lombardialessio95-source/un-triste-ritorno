import {performance} from 'node:perf_hooks';
import {catalog, STATUS, METRIC_SCHEMA,RESOURCE_KEYS} from './contracts.mjs';
import {makeFixture} from './fixtures.mjs';
import {checkTrace} from './invariants.mjs';
const bounded = x=>typeof x==='string'&&/^[a-zA-Z0-9._-]{1,60}$/.test(x);
const cleanCodes=new Set(['fixture-no-network','missing-prerequisite','unsupported-environment']);
const reasons=new Set(['hull','fuel','crew','debt','other']);
export const inventory = ()=>[
  ...catalog.scenarios.scenarios.map(x=>[x.id,'scenario']),
  ...catalog.events.events.map(x=>['EVT-'+x.id,'event']),
  ...catalog.rules.rules.map(x=>['RULE-'+String(x.id).padStart(3,'0'),'rule'])
];
function telemetry(input) {
  const result={};
  if (!input||typeof input!=='object')return result;
  for(const key of Object.keys(METRIC_SCHEMA)){
    if(!Object.hasOwn(input,key)) continue;
    const v=input[key];
    if(key==='outcome'){if(['victory','defeat','unfinished'].includes(v))result[key]=v;continue;}
    if(key==='defeatCause'){if(reasons.has(v))result[key]=v;continue;}
    if(['events','clues','resourceGains','resourceSpent'].includes(key)){
      const permitted=key==='events'?catalog.events.events.map(e=>e.id):key==='clues'?['single','prefix','digit']:RESOURCE_KEYS;
      if(v&&typeof v==='object'&&!Array.isArray(v)) result[key]=Object.fromEntries(permitted
        .filter(k=>Object.hasOwn(v,k)&&Number.isSafeInteger(v[k])&&v[k]>=0).map(k=>[k,v[k]]));
      continue;
    }
    if(typeof v==='number'&&Number.isFinite(v)&&v>=0) result[key]=v;
  }
  return result;
}
const ruleNotRunnable = new Set(catalog.rules.rules.filter(x=>['rejected','missing-heading','consolidated'].includes(x.documentState)).map(x=>'RULE-'+String(x.id).padStart(3,'0')));
export async function runSuite({adapter,cases,fixture=makeFixture(),timeoutMs=5000,measure=true}){
  if(!Array.isArray(cases)||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>60_000) throw new TypeError('runner-config');
  const d=adapter.describe();
  if(!bounded(d.id)||!['illustrative','engine'].includes(d.source)||(d.source==='engine'&&!/^[0-9a-f]{40}$/.test(d.engineCommit)))throw new TypeError('adapter-config');
  const summary=Object.fromEntries(STATUS.map(s=>[s,0])), results=[];
  const memStart=measure?process.memoryUsage():null, cpuStart=measure?process.cpuUsage():null,t0=performance.now();
  for(const [id,kind] of cases){
    if(!bounded(id)||!['scenario','event','rule','diagnostic'].includes(kind))throw new TypeError('case-config');
    const start=performance.now();
    let status='fail',codes=[],covered=[],metrics={};
    const controller=new AbortController();
    let timer;
    try {
      if(kind==='rule'&&ruleNotRunnable.has(id)) {
        status='not-implemented';codes=['documentary-only'];
      } else if(d.source==='illustrative'&&kind!=='diagnostic'){
        status='not-implemented';
      } else {
        const response=await Promise.race([
          Promise.resolve().then(()=>adapter.run({caseId:id,caseKind:kind,seed:fixture.seed,fixture:structuredClone(fixture),signal:controller.signal})),
          new Promise(resolve=>{timer=setTimeout(()=>{resolve({status:'fail',timeout:true});controller.abort();},timeoutMs);})
        ]);
        if(!response||!STATUS.includes(response.status)){codes=['invalid-adapter-status'];}
        else {
          status=response.status;
          if(cleanCodes.has(response.code))codes.push(response.code);
          if(response.timeout===true)codes.push('adapter-timeout');
          if(Object.hasOwn(response,'trace')){
            const check=checkTrace(response.trace);covered=check.covered;
            codes.push(...check.problems);
            if(check.problems.length)status='fail';
          }
          if(status==='pass'&&kind==='diagnostic'&&!covered.length){status='fail';codes.push('missing-trace');}
          metrics=telemetry(response.telemetry);
        }
      }
    } catch { status='fail';codes=['adapter-exception']; }
    finally {clearTimeout(timer);}
    summary[status]++;
    results.push({id,kind,status,codes,covered,telemetry:metrics,elapsedMs:measure?performance.now()-start:null});
    if(codes.includes('adapter-timeout')) { // Non riusare un adattatore che potrebbe ignorare AbortSignal.
      for(const [restId,restKind] of cases.slice(results.length)){
        if(!bounded(restId)||!['scenario','event','rule','diagnostic'].includes(restKind))throw new TypeError('case-config');
        summary.skip++;results.push({id:restId,kind:restKind,status:'skip',codes:['after-timeout'],covered:[],telemetry:{},elapsedMs:null});
      }
      break;
    }
  }
  const elapsedMs=performance.now()-t0, cpu=cpuStart?process.cpuUsage(cpuStart):null,memEnd=memStart?process.memoryUsage():null;
  return {schemaVersion:1, source:d.source, adapter:d.id, engineCommit:d.engineCommit??null,
    seed:fixture.seed, rngVersion:fixture.rngVersion, profile:fixture.profile,
    people:fixture.players.length,survivors:fixture.players.filter(x=>x.status!=='eliminated').length,
    summary,results, runMeasurement:measure?{scope:'runner-node-process-not-game', elapsedMs,
      cpuUserMicros:cpu.user,cpuSystemMicros:cpu.system,rssBefore:memStart.rss,rssAfter:memEnd.rss,
      heapBefore:memStart.heapUsed,heapAfter:memEnd.heapUsed}:null};
}
export function summarizeRuns(runs){
  const valid=runs.filter(r=>r.source==='engine'&&/^[0-9a-f]{40}$/.test(r.engineCommit??''));
  // Una riga terminale per sessione sperimentale; un run con più righe terminali non è una partita.
  let completed=0,victories=0,defeats=0; const causes={};
  const revisions=new Set(valid.map(r=>r.engineCommit));
  if(revisions.size>1) return {eligibleRuns:valid.length,completed:0,victories:0,defeats:0,victoryRate:null,defeatRate:null,causes,limit:'mixed-engine-revisions'};
  for(const r of valid){
    const t=r.results.filter(x=>x.status==='pass'&&['victory','defeat'].includes(x.telemetry.outcome));
    if(t.length!==1)continue;
    completed++;
    if(t[0].telemetry.outcome==='victory')victories++;
    else {defeats++;const c=t[0].telemetry.defeatCause??'unreported';causes[c]=(causes[c]??0)+1;}
  }
  return {eligibleRuns:valid.length,completed,victories,defeats,victoryRate:completed?victories/completed:null,defeatRate:completed?defeats/completed:null,causes,limit:completed?'adapter-declared-observations-not-balance-certification':'no-engine-terminal-measurements'};
}
const csvCell = x=>'"'+String(x??'').replaceAll('"','""')+'"';
export function toCSV(run){
  const rows=[['id','kind','status','codes','coverage','seed','source','elapsedMs',...Object.keys(METRIC_SCHEMA)]];
  for(const r of run.results)rows.push([r.id,r.kind,r.status,r.codes.join(';'),r.covered.join(';'),run.seed,run.source,r.elapsedMs,...Object.keys(METRIC_SCHEMA).map(k=>typeof r.telemetry[k]==='object'?JSON.stringify(r.telemetry[k]):r.telemetry[k])]);
  return rows.map(row=>row.map(csvCell).join(',')).join('\n')+'\n';
}
