import {createHash} from 'node:crypto';
import {codec, schema} from './original.mjs';
export const fail = code => { throw Object.assign(Error(code), {code}); };
export const nat = x => Number.isSafeInteger(x) && x >= 0 && !Object.is(x, -0);
export const add = (a,b) => nat(a) && nat(b) && nat(a+b) ? a+b : fail('OVERFLOW');
export const digest = s => createHash('sha256').update(s).digest('hex');
const keys = (value, wanted) => value && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).length === wanted.length && wanted.every(k=>Object.hasOwn(value,k));
const assert = (ok, code) => {if (!ok) fail(code);};
const id = schema.token;
const boundaries = ['initial','turn-end','legacy-import'];

// JSON.parse validates syntax. This pass rejects duplicate members (including escaped aliases).
// Depth/bytes are prototype input guards, not gameplay or retention limits.
function strictJSON(text) {
  assert(typeof text === 'string' && Buffer.byteLength(text) <= 8*1024*1024, 'INPUT');
  let value;
  try { value = JSON.parse(text); } catch { fail('JSON'); }
  const toks=/"(?:[^"\\]|\\[\s\S])*"|[{}\[\]:,]|[^\s{}\[\]:,"]+/gy;
  let i=0;
  function token() {
    while (i<text.length && /[ \r\n\t]/.test(text[i])) i++;
    toks.lastIndex=i;
    const t=toks.exec(text)?.[0];
    i=toks.lastIndex;
    return t;
  }
  function visit(t, d) {
    assert(d<=32, 'DEPTH');
    if(t==='{') {
      const seen=new Set();
      let k=token();
      if(k==='}') return;
      do {
        const name=JSON.parse(k);
        assert(!seen.has(name), 'DUPLICATE_FIELD');
        seen.add(name);
        token();
        visit(token(),d+1);
        k=token();
        if(k===',') k=token(); else break;
      } while(true);
    } else if(t==='[') {
      let x=token();
      if(x===']') return;
      do {
        visit(x,d+1);
        x=token();
        if(x===',') x=token(); else break;
      } while(true);
    }
  }
  visit(token(),0);
  return value;
}
function canonical(body) {
  assert(keys(body,['campaignId','checkpointId','previousId','generation','boundary','state']),'SHAPE');
  const {campaignId,checkpointId,previousId,generation,boundary,state}=body;
  assert(id(campaignId)&&id(checkpointId)&&nat(generation)&&boundaries.includes(boundary),'HEADER');
  assert(generation===0
    ? previousId===null && boundary!=='turn-end'
    : id(previousId) && previousId!==checkpointId && boundary==='turn-end','LINEAGE');
  assert(keys(state,['pingTotal','players']) && nat(state.pingTotal) && Array.isArray(state.players),'STATE');
  if(boundary==='initial') assert(state.pingTotal===0,'INITIAL');
  const ids=new Set();
  const players=state.players.map(p=>{
    assert(keys(p,['playerId','note']) && id(p.playerId) && typeof p.note==='string' && p.note.length<=256 && !ids.has(p.playerId),'PLAYER');
    ids.add(p.playerId);
    return {playerId:p.playerId,note:p.note};
  });
  return {campaignId,checkpointId,previousId,generation,boundary,state:{pingTotal:state.pingTotal,players}};
}
export function encode(body) {
  const data=canonical(body);
  const schemaVersion=2;
  return JSON.stringify({schemaVersion,data,sha256:digest(JSON.stringify({schemaVersion,data}))});
}
export function decode(text) {
  const x=strictJSON(text);
  if(nat(x?.schemaVersion) && x.schemaVersion>2) fail('FUTURE');
  assert(x?.schemaVersion===2,'VERSION');
  assert(keys(x,['schemaVersion','data','sha256']),'SHAPE');
  const normalized=encode(x.data);
  const {sha256,data}=JSON.parse(normalized);
  assert(x.sha256===sha256,'INTEGRITY');
  for(const p of data.state.players) Object.freeze(p);
  Object.freeze(data.state.players); Object.freeze(data.state);
  return Object.freeze({data:Object.freeze(data),sha256,bytes:normalized});
}
export function initial(campaignId,checkpointId,players=[]) {
  return encode({campaignId,checkpointId,previousId:null,generation:0,boundary:'initial',state:{pingTotal:0,players}});
}
export function migrate(bytes,{campaignId,checkpointId,players}) {
  const raw=strictJSON(bytes);
  if(raw?.schemaVersion===2) {
    const v=decode(bytes);
    assert(v.data.campaignId===campaignId && v.data.checkpointId===checkpointId,'IMPORT_ID');
    if(players!==undefined) {
      const checked=canonical({...v.data,state:{...v.data.state,players}});
      assert(JSON.stringify(checked.state.players)===JSON.stringify(v.data.state.players),'IMPORT_ID');
    }
    return v.bytes;
  }
  assert(raw?.schema===1,'VERSION');
  assert(nat(raw.counter),'STATE');
  const legacy=codec.decode(bytes);
  return encode({campaignId,checkpointId,previousId:null,generation:0,boundary:'legacy-import',
    state:{pingTotal:legacy.counter,players:players??[]}});
}
export function isSuccessor(previous,next) {
  const a=previous.data,b=next.data;
  return a.campaignId===b.campaignId && b.generation===a.generation+1 &&
    b.previousId===a.checkpointId && b.checkpointId!==a.checkpointId &&
    b.state.pingTotal>=a.state.pingTotal &&
    JSON.stringify(a.state.players)===JSON.stringify(b.state.players);
}
