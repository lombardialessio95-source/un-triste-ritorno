import {examine, seal, fail, SaveFault} from './schema.mjs';
const storeName='checkpoint';
const slotKeys=['slot-0','slot-1','head'];
const valueEqual=(a,b)=>a===b || (a instanceof Uint8Array && b instanceof Uint8Array
  && a.byteLength===b.byteLength && a.every((v,i)=>v===b[i]));
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{fatal:true});
function storedText(value) {
  if(value===undefined||typeof value==='string')return value;
  if(value instanceof Uint8Array) {
    try{return decoder.decode(value);}catch{return value;}
  }
  return value;
}
const idbFault = e => {
  if(e?.name==='QuotaExceededError') return new SaveFault('quota');
  if(['SecurityError','NotAllowedError','InvalidStateError'].includes(e?.name)) return new SaveFault('storage-denied');
  return new SaveFault('storage-abort');
};
export function openSaves(name='utr-f0-save-demo',{signal,onInvalidated}={}) {
  return new Promise((resolve,reject)=>{
    let request, retired=false;
    const failure=code=>reject(new SaveFault(code));
    const aborted=()=>{retired=true;failure('storage-invalidated');};
    if(signal?.aborted){aborted();return;}
    try { request=indexedDB.open(name,1); } catch(e) { reject(idbFault(e)); return; }
    signal?.addEventListener('abort',aborted,{once:true});
    const cleanup=()=>signal?.removeEventListener('abort',aborted);
    request.onupgradeneeded=()=>{
      if(signal?.aborted){request.transaction.abort();return;}
      if(!request.result.objectStoreNames.contains(storeName))request.result.createObjectStore(storeName);
    };
    request.onerror=()=>{cleanup();reject(idbFault(request.error));};
    request.onblocked=()=>{retired=true;cleanup();failure('storage-blocked');};
    request.onsuccess=()=>{
      cleanup();
      const db=request.result;
      if(retired||signal?.aborted){db.close();return;}
      const invalidate=reason=>{
        signal?.removeEventListener('abort',close);
        db.removeEventListener('versionchange',versionchange);
        db.removeEventListener('close',unexpectedClose);
        db.close();
        onInvalidated?.(reason);
      };
      const close=()=>invalidate('storage-invalidated');
      const versionchange=()=>invalidate('storage-versionchange');
      const unexpectedClose=()=>invalidate('storage-invalidated');
      db.addEventListener('versionchange',versionchange);
      db.addEventListener('close',unexpectedClose);
      signal?.addEventListener('abort',close,{once:true});
      resolve(db);
    };
  });
}
function transaction(db, mode, action, {durability='strict'}={}) {
  return new Promise((resolve,reject)=>{
    let tx;
    try {
      if(mode==='readwrite') {
        try { tx=db.transaction(storeName,mode,{durability}); }
        catch(e) { if(e.name!=='TypeError') throw e; tx=db.transaction(storeName,mode); }
      } else tx=db.transaction(storeName,mode);
    } catch(e) { reject(idbFault(e)); return; }
    let result, failure, firstError;
    tx.onerror=e=>{firstError??=e.target.error;};
    tx.onabort=()=>reject(failure??idbFault(firstError??tx.error));
    tx.oncomplete=()=>resolve(result);
    const object=tx.objectStore(storeName);
    const reads=slotKeys.map(k=>object.get(k));
    reads[2].onsuccess=()=>{
      try { result=action(reads.map(r=>storedText(r.result)),object,tx); }
      catch(e) { failure=e instanceof SaveFault?e:idbFault(e); tx.abort(); }
    };
  });
}
function cursor(head) {
  if(typeof head!=='string') return null;
  try {
    const v=JSON.parse(head);
    if((v.slot===0||v.slot===1)&&Number.isSafeInteger(v.generation)&&typeof v.checkpointId==='string') return v;
  } catch { /* Corruption is handled via the two validated slots. */ }
  return null;
}
async function inspect(raw, allowDamaged=false) {
  const values=await Promise.all(raw.slice(0,2).map(async v=>{
    if(v===undefined) return {status:'missing'};
    try {return {status:'valid',value:await examine(v)};}
    catch(e){if(!(e instanceof SaveFault)) throw e; return {status:e.code};}
  }));
  // Neither import nor write may silently replace a valid incompatible version.
  if(values.some(v=>['future-schema','legacy-schema'].includes(v.status))) fail('version-on-device');
  const valid=values.map((entry,slot)=>({...entry,slot})).filter(v=>v.status==='valid')
    .sort((a,b)=>b.value.generation-a.value.generation);
  if(!valid.length) {
    if(raw.every(v=>v===undefined)) return {raw,status:'empty',value:null,slot:null};
    if(allowDamaged) return {raw,status:'damaged',value:null,slot:null};
    fail('no-valid-copy');
  }
  if(valid.length===2 && valid[0].value.generation===valid[1].value.generation) fail('ambiguous');
  const {slot,value}=valid[0];
  const head=cursor(raw[2]);
  const status=head?.slot===slot&&head.generation===value.generation&&head.checkpointId===value.checkpointId
    ? 'ready':'fallback';
  return {raw,status,value,slot};
}
export function localSaves(db, testOnly={}) {
  const snapshots=new WeakMap();
  const read=async({forImport=false}={})=>{
    const result=await inspect(await transaction(db,'readonly',raw=>raw),forImport);
    const opaque={status:result.status,value:result.value ? structuredClone(result.value):null};
    snapshots.set(opaque,result);
    return opaque;
  };
  async function assertCurrent(snapshot) {
    const expected=snapshots.get(snapshot);
    if(!expected)fail('expected-head');
    // Digest validation awaits Web Crypto outside the IDB transaction; compare
    // the exact image again, not just its generation, before publishing it.
    return transaction(db,'readonly',raw=>{
      if(!raw.every((v,i)=>valueEqual(v,expected.raw[i])))fail('stale');
      return true;
    });
  }
  const prepared=new WeakMap();
  async function prepareInternal(state,{expected,kind,checkpointId=crypto.randomUUID()},source) {
    if(!['initial','end-turn','import'].includes(kind))fail('boundary');
    expected=snapshots.get(expected);
    if(!expected) fail('expected-head');
    const before=expected.value;
    if(kind==='initial' && (expected.status!=='empty'||state.turn!==1)) fail('boundary');
    if(kind==='end-turn' && (!before||state.campaignId!==before.state.campaignId||state.turn!==before.state.turn+1)) fail('boundary');
    if(kind==='import'&&!source) fail('confirmation');
    if(before?.checkpointId===checkpointId) fail('checkpoint-reused');
    const generation=(before?.generation??0)+1;
    const candidate=await seal(state,{generation,checkpointId,kind});

    const slot=expected.slot===0?1:0;
    const head=JSON.stringify({slot,generation,checkpointId});
    const handle=Object.freeze({generation,checkpointId,byteLength:new TextEncoder().encode(candidate).length});
    prepared.set(handle,{raw:expected.raw.slice(),candidate,slot,head});
    return handle;
  }
  const prepare=(state,options)=>prepareInternal(state,options,false);
  const prepareImport=async(raw,{expected,confirmed})=>{
    if(confirmed!==true) fail('confirmation');
    const copied=await examine(raw,{allowLegacy:true});
    return prepareInternal(copied.state,{expected,kind:'import'},true);
  };
  async function commit(handle,{inject}={}) {
    const op=prepared.get(handle);
    if(!op) fail('unknown-candidate');
    const result=await transaction(db,'readwrite',(raw,object,tx)=>{
      if(raw[2]===op.head && raw[op.slot]===op.candidate) return 'already-committed';
      if(!raw.every((v,i)=>valueEqual(v,op.raw[i]))) fail('stale');
      if(inject && testOnly.enabled!==true) fail('diagnostics-disabled');
      if(inject==='abort-before') {tx.abort();return;}
      if(inject==='quota') throw new DOMException('Synthetic quota fault','QuotaExceededError');
      if(inject==='denied') throw new DOMException('Synthetic access denial','SecurityError');
      const put=object.put(encoder.encode(op.candidate),slotKeys[op.slot]);
      if(inject==='abort-after-put') put.onsuccess=()=>tx.abort();
      else if(inject==='hold-after-put') {
        put.onsuccess=()=>{
          // Keeps a real IDB write transaction open while the test closes the tab.
          testOnly.onHeld?.();
          const hold=()=>{ object.get(slotKeys[op.slot]).onsuccess=hold; };
          hold();
        };
      } else {
        const pointer=object.put(op.head,'head');
        if(inject==='abort-after-head') pointer.onsuccess=()=>tx.abort();
      }
      return 'committed';
    });
    if(inject==='lost-ack') fail('outcome-unknown'); // injection exclusively after complete
    return result;
  }
  const exportLatest=async()=>{
    const active=await read();
    if(!active.value) fail('empty');
    const saved=snapshots.get(active);
    return saved.raw[saved.slot];
  };
  return {read,assertCurrent,prepare,prepareImport,commit,exportLatest};
}

export function startSession(snapshot) {
  if(!snapshot?.value) fail('empty');
  let working=structuredClone(snapshot.value.state);
  const seen=new Set();
  const epoch=crypto.randomUUID();
  let paused=false, closed=false;
  return {
    epoch,
    get paused(){return paused;},
    status:()=>({turn:working.turn,fuel:working.resources.fuel}),
    checkpointState:()=>structuredClone(working),
    advance(next){
      if(closed||paused||!next?.value||next.value.state.turn!==working.turn+1
        ||next.value.state.campaignId!==working.campaignId) fail('boundary');
      working=structuredClone(next.value.state); seen.clear();
    },
    pause(){paused=true;},
    resumeAfterAlignment(aligned){if(aligned===true)paused=false;},
    close(){closed=true;seen.clear();},
    apply(command) {
      if(closed||paused) return 'blocked';
      if(command?.epoch!==epoch) return 'old-epoch';
      if(command.turn!==working.turn)return 'old-turn';
      if(typeof command.id!=='string'||command.kind!=='demo-consume')return 'invalid';
      if(seen.has(command.id)) return 'duplicate';
      if(!working.resources.fuel) return 'unavailable';
      working.resources.fuel--; seen.add(command.id);
      return 'applied';
    }
  };
}
