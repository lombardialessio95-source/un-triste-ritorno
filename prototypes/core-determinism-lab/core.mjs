import {next, readRandom, seeded} from './random.mjs';
export const SCHEMA = 'core-determinism-lab/1';
const plans = new WeakMap();
const genuine = new WeakSet();
const own = (o,k) => Object.hasOwn(o,k) ? o[k] : undefined;
const id = x => typeof x === 'string' && /^[a-z][a-z0-9_-]{0,47}$/.test(x) &&
  !['constructor','prototype'].includes(x);
const number = x => Number.isSafeInteger(x) && x >= 0 && !Object.is(x,-0);
const plain = o => !!o && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null);
const keys = (o,names) => plain(o) && JSON.stringify(Object.keys(o).sort()) === JSON.stringify([...names].sort());
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) {
  Object.values(o).forEach(freeze); Object.freeze(o);
} return o; };
const map = (o, fn) => plain(o) && Object.keys(o).every(k => id(k) && fn(o[k],k));
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const kindKeys = {
  moveUnits: ['from','to','quantity'], moveItem: ['from','to','item'], sampleOnce: ['slot']
};
function intent(action) {
  const kind = action?.kind;
  const fields = own(kindKeys,kind);
  if (!fields || !keys(action,['kind',...fields])) return null;
  const result = {kind};
  for (const k of fields) {
    const x = action[k];
    if (k === 'quantity' ? !number(x) || !x : !id(x)) return null;
    result[k] = x;
  }
  return result;
}
const transport = (scope, transportId) => JSON.stringify([scope.epoch,scope.actor,transportId]);
const subject = (actor,action) => JSON.stringify([actor,action.slot]);
const tuple = (s,n) => {
  try {
    const xs=JSON.parse(s);
    return Array.isArray(xs) && xs.length === n && xs.every(id) && JSON.stringify(xs) === s ? xs : null;
  } catch { return null; }
};
function lookupObject(o,k) {return plain(o) ? own(o,k) : undefined;}
// Only terminal outcomes emitted by check()/prepare() are valid in the ledger.
const rejectionReasons = {
  moveUnits:['owner','same-bin','funds','overflow'],
  moveItem:['owner','same-bin','item'],
  sampleOnce:[]
};
function validReceipt(kind,r) {
  if(!keys(r,['status','reason','sample'])) return false;
  if(r.status==='accepted') return r.reason===null &&
    (kind==='sampleOnce' ? number(r.sample) && r.sample<=0xffffffff : r.sample===null);
  return r.status==='rejected' && r.sample===null && rejectionReasons[kind].includes(r.reason);
}
function invariant(s) {
  if (!keys(s,['schema','epoch','paused','revision','rng','actors','balances','items','inventory','exclusive','receipts','private']) ||
      s.schema !== SCHEMA || !id(s.epoch) || typeof s.paused !== 'boolean' || !number(s.revision)) throw Error('schema-incompatible');
  readRandom(s.rng);
  if (!map(s.actors, x => x === true) ||
      !map(s.balances,x=>keys(x,['owner','units']) && own(s.actors,x.owner) === true && number(x.units)) ||
      !map(s.items,x=>x===true) ||
      !map(s.inventory,x=>Array.isArray(x)) ||
      !map(s.private,(x,k)=>typeof x==='string' && own(s.actors,k) === true) ||
      !plain(s.exclusive) || !plain(s.receipts)) throw Error('references');
  const seen = new Set();
  for (const [bin, items] of Object.entries(s.inventory)) {
    if (!own(s.balances,bin)) throw Error('references');
    for (const item of items) {
      if (!id(item) || !own(s.items,item) || seen.has(item)) throw Error('item-duplicate-or-missing');
      seen.add(item);
    }
  }
  if (seen.size !== Object.keys(s.items).length || Object.keys(s.inventory).length !== Object.keys(s.balances).length) throw Error('transfer-incomplete');
  for (const [k,v] of Object.entries(s.exclusive)) {
    const a=tuple(k,2);
    if (!a || own(s.actors,a[0]) !== true || !number(v) || v > 0xffffffff) throw Error('exclusivity');
  }
  const resolved = new Set();
  for (const [k,row] of Object.entries(s.receipts)) {
    const a=tuple(k,3);
    if (!a || a[0] !== s.epoch || own(s.actors,a[1]) !== true || !keys(row,['intent','receipt']) ||
        !intent(row.intent) || !validReceipt(row.intent.kind,row.receipt)) throw Error('receipt');
    if (row.receipt.status === 'accepted' && row.intent.kind === 'sampleOnce') {
      const skey=subject(a[1],row.intent);
      if (own(s.exclusive,skey) !== row.receipt.sample) throw Error('receipt');
      resolved.add(skey);
    }
  }
  if (resolved.size !== Object.keys(s.exclusive).length || resolved.size !== s.rng.cursor ||
      Object.keys(s.receipts).length !== s.revision) throw Error('ledger');
  return s;
}
function state(s) {
  invariant(s); freeze(s); genuine.add(s); return s;
}
const need = s => {if (!genuine.has(s)) throw Error('restore-required');};
export function createFixture(seed=1, algorithm) {
  return state({
    schema:SCHEMA,epoch:'lab-epoch',paused:false,revision:0,rng:seeded(seed,algorithm),
    actors:{red:true,blue:true},
    balances:{red_a:{owner:'red',units:300},red_b:{owner:'red',units:0},blue_a:{owner:'blue',units:300},blue_b:{owner:'blue',units:0}},
    items:{amber:true,azure:true},inventory:{red_a:['amber'],red_b:[],blue_a:['azure'],blue_b:[]},
    exclusive:{},receipts:{},private:{red:'SEGRETO-ROSSO-SINTETICO',blue:'SEGRETO-BLU-SINTETICO'}
  });
}
export function serialize(s) {need(s); return JSON.stringify(s);}
export function restore(json) {if (typeof json !== 'string') throw Error('schema-incompatible'); return state(JSON.parse(json));}
export function paused(s, on) {need(s); if(typeof on!=='boolean') throw Error('pause-type'); return s.paused===on ? s : state({...s,paused:on});}

function check(s,scope,request) {
  need(s);
  if (!keys(scope,['epoch','actor']) || !id(scope.actor) || !id(scope.epoch) || own(s.actors,scope.actor)!==true) return {status:'scope'};
  if (scope.epoch!==s.epoch) return {status:'epoch'};
  if (!keys(request,['id','action']) || !id(request.id)) return {status:'malformed'};
  const action=intent(request.action);
  if(!action) return {status:'malformed'};
  const key=transport(scope,request.id);
  const old=lookupObject(s.receipts,key);
  if(old) return same(intent(old.intent),action) ? {status:'replay',receipt:old.receipt} : {status:'collision'};
  if(s.paused) return {status:'paused'};
  const base={key,action,actor:scope.actor};
  if(action.kind==='sampleOnce') {
    const skey=subject(scope.actor,action);
    const previous=own(s.exclusive,skey);
    return {...base,status:'valid',skey,previous};
  }
  if(action.from===action.to) return {...base,status:'reject',reason:'same-bin'};
  const from=own(s.balances,action.from), to=own(s.balances,action.to);
  if (!from || !to || from.owner!==scope.actor || to.owner!==scope.actor) return {...base,status:'reject',reason:'owner'};
  if (action.kind==='moveUnits') {
    if(from.units<action.quantity) return {...base,status:'reject',reason:'funds'};
    if(!number(to.units+action.quantity)) return {...base,status:'reject',reason:'overflow'};
  } else if (!s.inventory[action.from].includes(action.item)) return {...base,status:'reject',reason:'item'};
  return {...base,status:'valid'};
}
const outcome=(status,reason=null,sample=null)=>Object.freeze({status,reason,sample});
export function preview(s,scope,req) {
  const verdict=check(s,scope,req);
  // A whitelist; no prior sample, private fields, or raw plan is exposed.
  return Object.freeze({status:verdict.status});
}
export function publicView(s) {
  need(s);
  return freeze({paused:s.paused,balances:Object.fromEntries(Object.entries(s.balances).map(([k,v])=>[k,v.units]))});
}
export function receiptFor(s,scope,transportId) {
  need(s);
  if (!keys(scope,['epoch','actor']) || scope.epoch!==s.epoch || !id(scope.actor) || own(s.actors,scope.actor)!==true || !id(transportId)) return null;
  return own(s.receipts,transport(scope,transportId))?.receipt ?? null;
}
export function prepare(s,scope,req) {
  const v=check(s,scope,req);
  if(!['valid','reject'].includes(v.status)) return Object.freeze({status:v.status});
  const handle=Object.freeze({});
  let candidate={...s}, receipt;
  if (!number(s.revision+1)) throw Error('revision-overflow');
  if(v.status==='reject') receipt=outcome('rejected',v.reason);
  else {
    const a=v.action;
    if(a.kind==='moveUnits') {
      const effective=s.balances;
      candidate.balances={...effective,[a.from]:{...effective[a.from],units:effective[a.from].units-a.quantity},
        [a.to]:{...effective[a.to],units:effective[a.to].units+a.quantity}};
    } else if(a.kind==='moveItem') {
      candidate.inventory={...s.inventory,[a.from]:s.inventory[a.from].filter(x=>x!==a.item),
        [a.to]:[...s.inventory[a.to],a.item]};
    } else if(v.previous===undefined) {
      const random=next(s.rng);
      candidate.rng=random.state;
      candidate.exclusive={...s.exclusive,[v.skey]:random.number};
    }
    receipt=outcome('accepted',null,a.kind==='sampleOnce' ? candidate.exclusive[v.skey] : null);
  }
  candidate.revision=s.revision+1;
  candidate.receipts={...s.receipts,[v.key]:{intent:v.action,receipt}};
  candidate=state(candidate);
  plans.set(handle,{base:s,candidate});
  return Object.freeze({status:'prepared',handle});
}
export function commit(s,handle) {
  need(s);
  const p=plans.get(handle);
  if(!p) return {status:'unknown',state:s};
  if(p.candidate===s) return {status:'already-committed',state:s};
  if(p.base!==s || s.paused) return {status:'stale',state:s};
  return {status:'committed',state:p.candidate};
}
