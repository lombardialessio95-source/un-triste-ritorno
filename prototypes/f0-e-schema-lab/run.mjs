import {writeFileSync} from 'node:fs';
import {cases} from './cases.mjs';
const arg=process.argv.slice(2);
let json,only;
for(let i=0;i<arg.length;i+=2){
  if(!arg[i+1]) throw Error('Opzione senza valore');
  if(arg[i]==='--json') json=arg[i+1];
  else if(arg[i]==='--only') only=arg[i+1];
  else throw Error('Opzione non valida');
}
const rows=[];
for(const {name,run} of cases) {
  if(only && !name.startsWith(only)){rows.push({name,status:'SKIP'});continue;}
  try {await run();rows.push({name,status:'PASS'});}
  catch(e){rows.push({name,status:'FAIL',message:e.message});console.error(e.stack);}
}
const summary=Object.fromEntries(['PASS','FAIL','SKIP'].map(k=>[k,rows.filter(r=>r.status===k).length]));
for(const r of rows) console.log(r.status,r.name);
console.log(summary);
if(json) writeFileSync(json,JSON.stringify({runtime:process.version,platform:process.platform,summary,rows},null,2)+'\n');
if(summary.FAIL || !summary.PASS) process.exitCode=1;
