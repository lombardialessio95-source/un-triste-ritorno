const room='0000000000000000';
const root='rooms/'+room;
const epoch='e1';
const stamp=(i)=>String(i).padStart(6,'0');
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:undefined;
const map=()=>Object.create(null);
const playerId=(i)=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0');

export class Store {
  state={members:map(),admissions:map(),players:map(), receipts:map(), private:map(),commands:map(),public:{epoch,counter:0}};
  ops={readServer:0,updates:0,attempted:0,leafWrites:0,conflicts:0};
  lose;
  constructor(n) {
    for(let i=0;i<n;i++){
      const uid='u'+stamp(i);
      this.state.members[uid]=i!==n-1;
      this.state.admissions[uid]={status:'accepted',playerId:playerId(i)};
      this.state.players[playerId(i)]=uid;
      this.state.commands[uid]=map();
    }
  }
  get(path){return path.slice(root.length+1).split('/').reduce((o,k)=>o&&own(o,k),this.state)??null;}
  set(path,value){const keys=path.split('/'), ends=keys.pop();let pointer=this.state;
    for(const k of keys) pointer=(pointer[k]??=map());
    pointer[ends]=value;
  }
  transport(uid='tablet'){
    const s=this;
    return {uid,read:async p=>s.get(p),readServer:async p=>{s.ops.readServer++;return s.get(p);},
      update:async (base,patch)=>{
        if(base!==root)throw Error('stanza inattesa');
        s.ops.attempted++;
        const key=Object.keys(patch).find(k=>k.startsWith('receipts/'));
        if(!key||s.get(root+'/'+key)!==null){s.ops.conflicts++;throw Error('permission_denied');}
        if(s.lose==='before'){s.lose=undefined;throw Error('guasto controllato prima del commit');}
        for(const [k,v] of Object.entries(patch)){s.set(k,v);s.ops.leafWrites++;}
        s.ops.updates++;
        if(s.lose==='after'){s.lose=undefined;throw Error('risposta controllata persa dopo commit');}
      },
      write:async (path,value)=>{
        if(s.get(path)!==null)throw Error('permission_denied');
        s.set(path.slice(root.length+1),value);
        if(s.lose==='after'){s.lose=undefined;throw Error('risposta controllata persa dopo commit');}
      },
      subscribe(){return ()=>{};},close:async()=>{}};
  }
}
export function batch(plan,store,start,end){
  const events=map(), c=store.state.commands;
  for(let i=start;i<end;i++){
    const uid='u'+stamp(i%plan.n);
    const id='id'+stamp(Math.floor(i/plan.n)); // stesso ID, UID diversi
    const input={id,epoch:i%13===1?'e0':epoch,kind:i%17===2?'OTHER':'PING'};
    c[uid][id]=input;
    (events[uid]??=map())[id]=input;
  }
  if(start>=plan.n) {
    const uid='u'+stamp(0), id='id'+stamp(0);
    (events[uid]??=map())[id]=c[uid][id]; // redelivery, non sovrascrittura
  }
  return events;
}
// Faster intake is limited to complete, immutable, ordered observation batches.
export async function scenario(build,{n,count,batchSize=250,variant='full',failures=true}={}){
  const s=new Store(n), seq=new build.RoomSequencer(s.transport(),room,epoch);
  const plan={n};
  const scan=[], drains=[], serial=[];
  let seenInputs=0, queuePeak=0, uncertain=0;
  try {
    for(let start=0;start<count;start+=batchSize){
      const size=Math.min(count-start,batchSize), events=batch(plan,s,start,start+size);
      const value=variant==='full'?s.state.commands:events;
      seenInputs+=variant==='full'?start+size:size+(start>=n?1:0);
      if(failures && start===0)s.lose='after';
      if(failures && start===batchSize)s.lose='before';
      const begin=performance.now();
      seq.ingest(value);
      scan.push(performance.now()-begin);
      queuePeak=Math.max(queuePeak,seq.stats.queued);
      await seq.idle();
      if(seq.phase==='uncertain'){uncertain++;await seq.retry();await seq.idle();}
      if(seq.phase!=='ready'||seq.stats.queued||seq.inFlight)throw Error('incerto non riconciliato');
      drains.push(performance.now()-begin);
    }
    const state=seq.snapshot;
    const counters=Object.values(s.state.receipts).flatMap(Object.values).reduce((a,r)=>(a[r.reason]++,a),{ok:0,invalid:0,stale:0,revoked:0});
    const bytes=Object.fromEntries(['commands','receipts','public','private'].map(k=>[k,Buffer.byteLength(JSON.stringify(s.state[k]))]));
    bytes.accepted=Buffer.byteLength(JSON.stringify(state.accepted));
    for(let i=0;i<5;i++){const t=performance.now();JSON.stringify([s.state.commands,s.state.receipts,state.accepted]);serial.push(performance.now()-t);}
    return {metrics:{n,count,variant,counters,scan,drains,serial,bytes,seenInputs,queuedMax:queuePeak,uncertain,ops:s.ops,stats:seq.stats},
      result:{state,public:s.state.public,private:s.state.private,receipts:s.state.receipts}};
  } finally {seq.close();}
}
export function core(build,variant,seq) {
  let state=build.engine.initial(epoch);
  const index=new Set(), statuses=[];
  for(const [sender,input] of seq){
    if(variant==='array'){
      const x=build.engine.apply(state,sender,input);state=x.state;statuses.push(x.result);
    }else{
      // This comparison deliberately assumes inputs have already been validated.
      const key=sender+':'+input.id;
      if(index.has(key)){statuses.push('duplicate');continue;}
      index.add(key);statuses.push('accepted');
      state.accepted.push(key);state.counter++;
    }
  }
  return {state,statuses};
}
export function validatedFixture(count,n){
  return Array.from({length:count},(_,i)=>['u'+(i%n),{id:'p'+Math.floor(i/Math.max(1,n)),epoch,kind:'PING'}]);
}
