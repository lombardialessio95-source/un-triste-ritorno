// Runner esplicito, non usa emulators:exec e non modella come successi gli errori del wrapper.
import {spawn} from 'node:child_process';
import './loopback-only.cjs';
import {once} from 'node:events';
import {readFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline';
import {setTimeout as delay} from 'node:timers/promises';

const file=name=>fileURLToPath(new URL(name,import.meta.url));
const jar=process.env.UTR_REC_DB_JAR;
if(!jar||basename(jar)!=='firebase-database-emulator-v4.11.2.jar'||!(await stat(jar)).isFile())
  throw Error('Impostare UTR_REC_DB_JAR al file emulator 4.11.2 locale già disponibile');
if(!process.env.NODE_PATH) throw Error('Impostare NODE_PATH alle dipendenze demo esterne');
const host='127.0.0.1', ports=[19159,19160,19161,19162], procs=[];
const forceNodeExit=process.env.UTR_REC_FORCE_NODE_EXIT==='1';
const env={...process.env,UTR_REC_DEMO:'1',NODE_OPTIONS:''};
for(const name of Object.keys(env)) if(/proxy|firebase_token|google_application_credentials/i.test(name)) delete env[name];
const temp=await mkdtemp(join(tmpdir(),'utr-rec-run-'));
const checkPort=(port)=>new Promise(resolve=>{
  const s=createServer();
  s.once('error',()=>resolve(false));
  s.listen(port,host,()=>s.close(e=>resolve(!e)));
});
const alive=({child})=>{
  try{process.kill(-child.pid,0);return true;}
  catch(e){if(e.code==='ESRCH') return false;throw e;}
};
const start=(name,bin,args)=>{
  const child=spawn(bin,args,{cwd:temp,env,stdio:['ignore','pipe','pipe'],detached:true});
  for(const [stream,out] of [[child.stdout,process.stdout],[child.stderr,process.stderr]]){
    const lines=createInterface({input:stream});
    lines.on('line',line=>out.write(line.replace(/Received service account token \S+/g,'Received service account token [redacted]').replace(/([?&]auth=)[^ &"']+/g,'$1[redacted]')+'\n'));
  }
  const result=once(child,'close').then(([code,signal])=>({code,signal}),()=>({code:null,signal:'spawn-error'}));
  const service={name,child,result};procs.push(service);return service;
};
const signal=(s,v)=>{try {process.kill(-s.child.pid,v);}catch(e){if(e.code!=='ESRCH')throw e;}};
async function ready(service,url) {
  for(let i=0;i<100;i++){
    if(service.child.exitCode!==null||service.child.signalCode!==null) break;
    try {
      const r=await fetch(url,{signal:AbortSignal.timeout(300),redirect:'error'});
      await r.body?.cancel();
      if(r.status<500) return;
    } catch { /* Wait for the loopback service. */ }
    await delay(120);
  }
  throw Error(service.name+' non pronto');
}
let failed=false;
try{
  if(!(await Promise.all(ports.map(checkPort))).every(Boolean)) throw Error('Porte demo già occupate; nessun processo preesistente viene terminato');
  const db=start('RTDB','java',['-Duser.language=en','-jar',jar,'--host',host,'--port','19160','--single_project_mode','Warning']);
  const auth=start('Auth',process.execPath,['--require',file('loopback-only.cjs'),file('local-auth.mjs')]);
  const endpoint='http://127.0.0.1:19160/.settings/rules.json?ns=demo-utr-recovery-default-rtdb';
  await Promise.all([ready(db,endpoint),ready(auth,'http://127.0.0.1:19159/')]);
  const r=await fetch(endpoint,{method:'PUT',redirect:'error',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:await readFile(file('database.rules.json'))});
  await r.body?.cancel();
  if(!r.ok) throw Error('Installazione delle sole Rules demo fallita: '+r.status);
  console.log('FASE avvio: Auth/RTDB loopback pronti, Rules sperimentali installate');
  const tests=start('Test',process.execPath,['--require',file('loopback-only.cjs'),'--test',...(forceNodeExit?['--test-force-exit']:[]),file('sdk.test.mjs'),file('connected.test.mjs')]);
  const result=await Promise.race([tests.result,delay(40000,undefined,{ref:false})]);
  if(!result){signal(tests,'SIGTERM');throw Error('Timeout banco locale');}
  console.log('FASE test:',JSON.stringify({...result,forceNodeExit}));
  if(result.code!==0||result.signal) failed=true;
} catch(e){failed=true;console.error(e.message);}
finally {
  for(const s of procs.reverse()){
    let sent=false, forced=false;
    if(alive(s)){signal(s,'SIGTERM');sent=true;}
    let r=await Promise.race([s.result,delay(4500,undefined,{ref:false})]);
    if(!r||alive(s)){forced=true;signal(s,'SIGKILL');r=await s.result;}
    for(let i=0;i<10&&alive(s);i++)await delay(100);
    const residual=alive(s);
    console.log('FASE chiusura:',JSON.stringify({name:s.name,...r,sent,forced,residual}));
    const expected=s.name==='RTDB'&&sent&&r.code===143&&!r.signal;
    if(residual||forced||(!expected&&(r.code!==0||r.signal)))failed=true;
  }
  const free=await Promise.all(ports.map(checkPort));
  console.log('FASE porte:',JSON.stringify(Object.fromEntries(ports.map((p,i)=>[p,free[i]]))));
  if(!free.every(Boolean))failed=true;
  await rm(temp,{recursive:true,force:true});
}
if(failed)process.exitCode=1;
