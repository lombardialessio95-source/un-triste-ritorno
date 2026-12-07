import {XORSHIFT,WEYL,seeded,next} from './random.mjs';
import {createFixture,prepare,commit,serialize,restore} from './core.mjs';
import {runBank} from './bank.mjs';

const p=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*q)-1];
const bench=(name, size, samples, fn)=>{
  fn(); // warmup
  const ms=[];
  let evidence;
  for(let n=0;n<samples;n++){
    const t=performance.now();evidence=fn();ms.push(performance.now()-t);
  }
  return {name,size,samples,p50Ms:p(ms,.5),p95Ms:p(ms,.95),rawMs:ms,evidence};
};
export function measure(seed) {
  const tests=[];
  for(const alg of [XORSHIFT,WEYL]) for(const size of [10000,50000]){
    tests.push(bench(alg,size,9,()=>{
      let rng=seeded(seed,alg), signature=0;
      for(let i=0;i<size;i++){const a=next(rng);signature=(signature^a.number)>>>0;rng=a.state;}
      return {signature,cursor:rng.cursor};
    }));
  }
  const scope={epoch:'lab-epoch',actor:'red'};
  const fill=(size)=>{
    let s=createFixture(seed);
    for(let i=0;i<size;i++){
      const a=prepare(s,scope,{id:'m'+i,action:{kind:'sampleOnce',slot:'slot'+i}});
      const c=commit(s,a.handle);
      if(c.status!=='committed')throw Error('benchmark-state');
      s=c.state;
    }
    return s;
  };
  for (const size of [100,300]) {
    const saved=serialize(fill(size));
    const rec=()=>new TextEncoder().encode(saved).byteLength;
    tests.push(bench('prepare+commit',size,7,()=>{
      const s=fill(size);return {rngCursor:s.rng.cursor,retainedReceipts:Object.keys(s.receipts).length};
    }));
    tests.push(bench('private-json-restore',size,9,()=>{
      const s=restore(saved);return {bytes:rec(),rngCursor:s.rng.cursor};
    }));
  }
  return tests;
}
export {runBank};
