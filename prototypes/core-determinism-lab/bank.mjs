import {XORSHIFT,WEYL,seeded,next,readRandom} from './random.mjs';
import {createFixture, serialize,restore,paused,preview,prepare,commit,publicView,receiptFor} from './core.mjs';

import {singleWriter} from './pending.mjs';

const red=Object.freeze({epoch:'lab-epoch',actor:'red'});
const blue=Object.freeze({epoch:'lab-epoch',actor:'blue'});
const req=(id,action)=>({id,action});
const sample=(id,slot='scope-a')=>req(id,{kind:'sampleOnce',slot});
const units=(id,quantity,who='red')=>req(id,{kind:'moveUnits',from:who+'_a',to:who+'_b',quantity});
const item=(id,thing='amber',who='red')=>req(id,{kind:'moveItem',item:thing,from:who+'_a',to:who+'_b'});
const ensure=(x,msg='assertion')=>{if(!x)throw Error(msg);};
const equal=(a,b)=>ensure(JSON.stringify(a)===JSON.stringify(b),'different-result');
const invalid=(fn,why)=>{
  try {fn();} catch(e) {ensure(e.message===why,'wrong-rejection');return;}
  throw Error('expected-rejection');
};
const plan=(s,w,c)=>{const r=prepare(s,w,c);equal(r.status,'prepared');return r.handle;};
const apply=(s,w,c)=>{const r=commit(s,plan(s,w,c));equal(r.status,'committed');return r.state;};
const vector=(seed,alg,n)=>{let r=seeded(seed,alg);const out=[];for(let i=0;i<n;i++){const a=next(r);out.push(a.number);r=a.state;}return out;};
const checkRestore=(s,edit,why)=>{const bad=JSON.parse(serialize(s));edit(bad);invalid(()=>restore(JSON.stringify(bad)),why);};
const cases=[
  ['rng-xorshift-known',false,()=>equal(vector(1,XORSHIFT,5),[270369,67634689,2647435461,307599695,2398689233])],
  ['rng-weyl-known',false,()=>equal(vector(1,WEYL,5),[2693262067,11749833,2265367787,4213581821,4159151403])],
  ['rng-invalid',true,()=>{
    invalid(()=>seeded(0),'rng-incompatible');invalid(()=>seeded(-1,WEYL),'rng-incompatible');
    invalid(()=>readRandom({algorithm:'future/2',cursor:0,word:1}),'rng-incompatible');
    invalid(()=>readRandom({algorithm:XORSHIFT,cursor:0,word:-0}),'rng-incompatible');
    invalid(()=>next({algorithm:XORSHIFT,cursor:Number.MAX_SAFE_INTEGER,word:1}),'rng-counter');
  }],
  ['rng-restore',false, seed=>{
    for(const alg of [XORSHIFT,WEYL]) {
      let r=seeded(seed,alg);
      for(let j=0;j<7;j++)r=next(r).state;
      const before=JSON.stringify(r), copied=readRandom(JSON.parse(before));
      equal(next(r),next(copied)); equal(JSON.stringify(r),before);
    }
  }],
  ['same-seed-same-state-input',false,seed=>{
    const f=s=>apply(apply(apply(s,red,sample('a')),blue,units('a',90,'blue')),red,item('b'));
    equal(serialize(f(createFixture(seed))),serialize(f(createFixture(seed))));
  }],
  ['checkpoint-preserves-next-sample',false,seed=>{
    for (const alg of [XORSHIFT,WEYL]) {
      const first=apply(createFixture(seed,alg),red,sample('a'));
      const restored=restore(serialize(first));
      equal(serialize(apply(first,red,sample('b','scope-b'))),serialize(apply(restored,red,sample('b','scope-b'))));
      equal(receiptFor(restored,red,'a'),receiptFor(first,red,'a'));
    }
  }],
  ['prepare-confirm',false,seed=>{
    const s=createFixture(seed), saved=serialize(s), h=plan(s,red,sample('a'));
    equal(serialize(s),saved);equal(s.rng.cursor,0);equal(Object.keys(h),[]);
    const first=commit(s,h);equal(first.state.rng.cursor,1);equal(first.state.revision,1);
    equal(receiptFor(first.state,red,'a').sample,next(s.rng).number);
    equal(commit(first.state,h).status,'already-committed');
  }],
  ['concurrent-stale-plan',true,seed=>{
    const s=createFixture(seed), a=plan(s,red,units('a',1)), b=plan(s,red,item('b'));
    const first=commit(s,b).state;
    equal(commit(first,a).status,'stale');ensure(commit(first,a).state===first);
    equal(first.inventory.red_b,['amber']);equal(first.balances.red_a.units,300);
    equal(commit(createFixture(seed),a).status,'stale');
    equal(commit(restore(serialize(s)),a).status,'stale');
    equal(commit(s,{}).status,'unknown');
  }],
  ['retry-lost-ack',false,seed=>{
    const s=createFixture(seed), a=sample('a'), h=plan(s,red,a);
    const authority=commit(s,h).state; // il risultato non è consegnato al chiamante
    const saved=serialize(authority), restored=restore(saved);
    const before=receiptFor(restored,red,a.id);
    equal(prepare(restored,red,a).status,'replay');
    equal(receiptFor(restored,red,a.id),before);
    equal(before.sample,next(s.rng).number);
    equal(restored.rng.cursor,1);equal(serialize(restored),saved);
  }],
  ['pending-blocks-without-evidence',true,seed=>{
    const s=createFixture(seed), session=singleWriter(s);
    equal(session.begin(red,sample('a')),'prepared');
    const first=session.dispatch({dropConfirmation:true});
    equal(first.status,'uncertain');ensure(session.current()===s);
    equal(session.reconcile(null),'uncertain');equal(session.reconcile(s),'uncertain');
    equal(session.reconcile(restore(serialize(first.authority))),'uncertain');
    equal(session.begin(red,sample('b','scope-b')),'uncertain');
    const retry=session.dispatch({dropConfirmation:true});
    ensure(retry.authority===first.authority);
    const confirmed=session.reconcile(retry.authority);
    equal(confirmed.status,'committed');equal(confirmed.receipt.sample,next(s.rng).number);
    equal(session.current().rng.cursor,1);equal(session.current().revision,1);
    equal(session.begin(red,sample('a')),'replay');
  }],
  ['exclusive-different-transport',false,seed=>{
    const s=apply(createFixture(seed),red,sample('a'));
    const replay=apply(s,red,sample('b'));
    equal(s.rng,replay.rng);equal(Object.keys(replay.exclusive).length,1);
    equal(receiptFor(s,red,'a'),receiptFor(replay,red,'b'));
    const independent=apply(replay,blue,sample('a'));
    equal(independent.rng.cursor,2);
    equal(Object.keys(independent.exclusive).length,2);
  }],
  ['transport-collision',true,seed=>{
    const s=apply(createFixture(seed),red,units('same',2));
    equal(prepare(s,red,units('same',4)).status,'collision');
    equal(receiptFor(s,red,'same').status,'accepted');
    equal(s.balances.red_a.units,298);equal(s.balances.red_b.units,2);
    const other=apply(s,blue,units('same',3,'blue'));
    equal(other.balances.blue_b.units,3);
  }],
  ['commutative-independent',false,seed=>{
    const s=createFixture(seed);
    const x=apply(apply(apply(s,blue,item('a','azure','blue')),red,units('a',3)),red,item('b'));
    const y=apply(apply(apply(s,red,item('b')),red,units('a',3)),blue,item('a','azure','blue'));
    const relevant=v=>[v.revision,v.balances,v.inventory,v.rng,receiptFor(v,blue,'a'),receiptFor(v,red,'a'),receiptFor(v,red,'b')];
    equal(relevant(x),relevant(y)); // ordine inserimento chiavi del registro escluso
  }],
  ['noncommutative-rng-not-normalized',false,seed=>{
    const s=createFixture(seed);
    const x=apply(apply(s,red,sample('a')),blue,sample('b'));
    const y=apply(apply(s,blue,sample('b')),red,sample('a'));
    equal(x.rng,y.rng);ensure(receiptFor(x,red,'a').sample!==receiptFor(y,red,'a').sample);
  }],
  ['reject-without-effect',true,seed=>{
    const s=createFixture(seed), a=units('bad',301), x=apply(s,red,a);
    equal(receiptFor(x,red,'bad'),{status:'rejected',reason:'funds',sample:null});
    equal(x.balances,s.balances);equal(x.inventory,s.inventory);
    equal(x.rng,s.rng);equal(x.exclusive,s.exclusive);
    equal(next(x.rng),next(s.rng));equal(prepare(x,red,a).status,'replay');
  }],
  ['address-epoch-and-quantity',true,seed=>{
    const s=createFixture(seed), frozen=serialize(s);
    equal(prepare(s,{...red,epoch:'old'},sample('a')).status,'epoch');
    equal(prepare(s,{...red,actor:'missing'},sample('a')).status,'scope');
    for(const qty of [-1,-0,0,1.3,Infinity,Number.MAX_SAFE_INTEGER+1]){
      equal(prepare(s,red,units('bad',qty)).status,'malformed');
    }
    const a=apply(s,blue,units('foreign',4));
    equal(receiptFor(a,blue,'foreign').reason,'owner');equal(a.balances,s.balances);
    equal(serialize(s),frozen);
  }],
  ['resource-overflow',true,seed=>{
    const data=JSON.parse(serialize(createFixture(seed)));data.balances.red_b.units=Number.MAX_SAFE_INTEGER;
    const s=restore(JSON.stringify(data)), a=apply(s,red,units('overflow',1));
    equal(receiptFor(a,red,'overflow').reason,'overflow');equal(a.balances,s.balances);
  }],
  ['atomic-transfer-and-duplicate',false,seed=>{
    const s=createFixture(seed), x=apply(s,red,item('a'));
    equal(x.inventory.red_a,[]);equal(x.inventory.red_b,['amber']);equal(x.items,s.items);
    const repeat=apply(x,red,item('b'));equal(receiptFor(repeat,red,'b').reason,'item');
    equal(repeat.inventory,x.inventory);equal(repeat.rng,s.rng);equal(s.inventory.red_a,['amber']);
  }],
  ['restore-duplicate-and-orphan',true,seed=>{
    const s=createFixture(seed);
    checkRestore(s,d=>d.inventory.red_a.push('amber'),'item-duplicate-or-missing');
    checkRestore(s,d=>d.inventory.blue_b.push('amber'),'item-duplicate-or-missing');
    checkRestore(s,d=>d.inventory.red_a=[],'transfer-incomplete');
    checkRestore(s,d=>d.inventory.gone=[],'references');
    checkRestore(s,d=>d.balances.red_a.units=-1,'references');
  }],
  ['restore-invalid-versions-ledger',true,seed=>{
    const s=apply(createFixture(seed),red,sample('a'));
    checkRestore(s,d=>d.schema='future/2','schema-incompatible');
    checkRestore(s,d=>d.rng.algorithm='future/2','rng-incompatible');
    checkRestore(s,d=>d.exclusive={},'receipt');
    checkRestore(s,d=>d.receipts={},'ledger');
    checkRestore(s,d=>d.rng.cursor=0,'ledger');
  }],
  ['preview-and-public-whitelist',false,seed=>{
    const s=apply(createFixture(seed),red,sample('a')), snapshot=serialize(s);
    equal(preview(s,red,sample('b')),{status:'valid'});
    equal(preview(s,red,sample('a')),{status:'replay'});
    equal(preview(s,red,units('bad',1000)),{status:'reject'});
    const pub=publicView(s);equal(Object.keys(pub),['paused','balances']);
    ensure(!/SEGRETO|"rng"|"receipt"|"exclusive"|"sample"/i.test(JSON.stringify(pub)));
    equal(receiptFor(s,blue,'a'),null);
    equal(receiptFor(s,{...red,epoch:'old'},'a'),null);
    equal(serialize(s),snapshot);
  }],
  ['pause-no-progress',true,seed=>{
    const s=createFixture(seed), action=sample('a'), h=plan(s,red,action), pause=paused(s,true);
    equal(prepare(pause,red,action).status,'paused');equal(commit(pause,h).status,'stale');
    equal(pause.revision,0);equal(pause.rng,s.rng);
    equal(commit(paused(pause,false),h).status,'stale'); // nessuna vecchia conferma
    equal(apply(paused(pause,false),red,action).rng.cursor,1);
  }]
];

export function runBank({seed=1,includeIntentionalNegatives=true}={}) {
  seeded(seed);
  if(typeof includeIntentionalNegatives!=='boolean') throw Error('bank-config');
  const results=cases.map(([id,isNegative,fn])=>{
    if(isNegative&&!includeIntentionalNegatives) return {id,status:'SKIP',reason:'intentional-negatives-disabled'};
    try {fn(seed);return {id,status:'PASS',negative:isNegative};}
    catch {return {id,status:'FAIL',negative:isNegative,reason:'assertion-or-unexpected-error'};}
  });
  const a=apply(apply(createFixture(seed),red,sample('a')),blue,units('b',3,'blue'));
  return {seed,counts:Object.fromEntries(['PASS','FAIL','SKIP'].map(k=>[k,results.filter(x=>x.status===k).length])),
    results,witness:{xorshift:vector(seed,XORSHIFT,5),weyl:vector(seed,WEYL,5),snapshotBytes:new TextEncoder().encode(serialize(a)).byteLength}};
}
