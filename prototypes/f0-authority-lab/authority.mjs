// Isolated synthetic checkpoint and publication model. No remote access.
const STORE='campaigns';
const initial=()=>({fence:0,owner:null,epoch:1,total:0,seed:1234,checkpoint:{total:0,seed:1234},journal:{},pending:null,publication:{}});
const fail=code=>Object.assign(new Error(code),{code});
const safeIncrement=n=>{
 if(!Number.isSafeInteger(n)||n<0||n===Number.MAX_SAFE_INTEGER)throw fail('OVERFLOW');
 return n+1;
};
export async function openLab({campaign='demo',locks=globalThis.navigator?.locks}={}){
 if(!/^[\w-]{1,80}$/.test(campaign))throw fail('CAMPAIGN');
 const db=await new Promise((resolve,reject)=>{
  const r=indexedDB.open('utr-f0-authority-lab',1);
  let cancelled=false;
  r.onupgradeneeded=()=>r.result.createObjectStore(STORE);
  r.onerror=()=>reject(r.error);
  r.onblocked=()=>{cancelled=true;reject(fail('DB_BLOCKED'));};
  r.onsuccess=()=>cancelled?r.result.close():resolve(r.result);
 });
 let closed=false, held=null;
 db.onversionchange=()=>{closed=true;release();db.close();};
 function transact(fn,write=true){
  return new Promise((resolve,reject)=>{
   if(closed){reject(fail('CLOSED'));return;}
   const t=db.transaction(STORE,write?'readwrite':'readonly',write?{durability:'strict'}:undefined);
   const store=t.objectStore(STORE);let value,error;
   t.oncomplete=()=>resolve(value);
   t.onabort=()=>reject(error||t.error||fail('ABORTED'));
   const get=store.get(campaign);
   get.onsuccess=()=>{
    try{
     const state=get.result??initial();
     value=fn(state);
     if(write)store.put(state,campaign);
    }catch(e){error=e;t.abort();}
   };
  });
 }
 async function acquire(){
  if(closed)throw fail('CLOSED');
  if(!locks?.request)throw fail('LOCK_UNAVAILABLE');
  if(held)throw fail('ALREADY_HELD');
  return new Promise((resolve,reject)=>{
   locks.request('utr-f0-authority:'+campaign,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(!lock)throw fail('CONTENDED');
    if(closed)throw fail('CLOSED');
    const owner=crypto.randomUUID();
    const unlock=new Promise(r=>{held={release:r,token:null};});
    const current=held;
    try{
     const ticket=await transact(s=>{s.fence=safeIncrement(s.fence);s.owner=owner;return {owner,fence:s.fence,epoch:s.epoch};});
     if(held!==current)throw fail('REVOKED');
     current.token=ticket;
     resolve(Object.freeze(ticket));
     await unlock;
    }finally{if(held===current)held=null;}
   }).catch(reject);
  });
 }
 function release(){const current=held;held=null;current?.release();}
 function guarded(ticket,fn){
  if(!ticket||held?.token!==ticket)return Promise.reject(fail('NO_LOCAL_LOCK'));
  return transact(s=>{
   if(held?.token!==ticket)throw fail('REVOKED');
   if(ticket.owner!==s.owner||ticket.fence!==s.fence||ticket.epoch!==s.epoch)throw fail('STALE_FENCE_OR_EPOCH');
   return fn(s);
  });
 }
 // The fixture uses a retry-stable operation ID and serializes one outstanding effect.
 function commit(ticket,id){
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id))return Promise.reject(fail('OP_ID'));
  return guarded(ticket,s=>{
   const key=s.epoch+':'+id;
   if(Object.hasOwn(s.journal,key))return s.journal[key];
   if(s.pending!==null)throw fail('UNRESOLVED');
   s.total=safeIncrement(s.total);
   s.seed=(Math.imul(s.seed,1664525)+1013904223)>>>0;
   const effect={key,total:s.total,seed:s.seed};
   s.journal[key]=effect;s.pending=key;
   return effect;
  });
 }
 function publish(ticket,key){
  return guarded(ticket,s=>{
   if(Object.hasOwn(s.publication,key))return s.publication[key];
   if(s.pending!==key||!Object.hasOwn(s.journal,key))throw fail('NOT_PENDING');
   s.publication[key]=s.journal[key];
   return s.publication[key];
  });
 }
 function reconcile(ticket,key){
  return guarded(ticket,s=>{
   if(!Object.hasOwn(s.publication,key))throw fail('OUTCOME_UNKNOWN');
   if(s.pending===key)s.pending=null;
   else if(s.pending!==null)throw fail('STALE_CALLBACK');
   return s.publication[key];
  });
 }
 function checkpoint(ticket){
  return guarded(ticket,s=>{
   if(s.pending!==null)throw fail('UNRESOLVED');
   s.checkpoint={total:s.total,seed:s.seed};
   return {...s.checkpoint};
  });
 }
 async function replace(ticket,snapshot){
  const c=snapshot&&{total:snapshot.total,seed:snapshot.seed};
  const values=await guarded(ticket,s=>{
   if(s.pending!==null)throw fail('UNRESOLVED');
   const next=c||s.checkpoint;
   if(!Number.isSafeInteger(next.total)||next.total<0||!Number.isInteger(next.seed)||next.seed<0||next.seed>0xffffffff)throw fail('INVALID_SNAPSHOT');
   s.epoch=safeIncrement(s.epoch);
   s.fence=safeIncrement(s.fence);
   s.total=next.total;s.seed=next.seed;s.checkpoint={...next};s.journal={};
   s.publication={};
   return {owner:s.owner,fence:s.fence,epoch:s.epoch};
  });
  if(held?.token!==ticket)throw fail('REVOKED');
  return held.token=Object.freeze(values);
 }
 return {acquire,release,commit,publish,reconcile,checkpoint,replace,inspect:()=>transact(s=>s,false),close(){closed=true;release();db.close();}};
}
