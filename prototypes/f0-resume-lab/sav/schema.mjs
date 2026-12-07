export class SaveFault extends Error {
  constructor(code) { super(code); this.code = code; }
}
export const fail = code => { throw new SaveFault(code); };
export const LIMIT = 8 * 1024 * 1024; // limite tecnico del banco, non capacità definitiva
const enc = new TextEncoder();
export const bytes = text => enc.encode(text).byteLength;
export async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(b), v => v.toString(16).padStart(2, '0')).join('');
}
const keys = (v, list) => {
  const allowed=list.split(' ');
  if (!v || typeof v !== 'object' || Array.isArray(v)
      || Object.keys(v).length!==allowed.length || !allowed.every(k=>Object.hasOwn(v,k))) fail('schema');
};
const string = (s,max=128) => {
  if (typeof s !== 'string' || !s.length || s.length > max) fail('schema');
};
const id = s => {
  if (typeof s !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/i.test(s)) fail('schema');
};
const int = (x, min=0, max=Number.MAX_SAFE_INTEGER) => {
  if (!Number.isSafeInteger(x) || x < min || x > max) fail('schema');
};
const list = (v, max=500000) => {
  if (!Array.isArray(v) || v.length > max) fail('schema');
};
function unique(rows, validate, max) {
  list(rows,max);
  const seen = new Set();
  for (const row of rows) {
    validate(row); id(row.id);
    if (seen.has(row.id)) fail('schema');
    seen.add(row.id);
  }
  return seen;
}
export function validate(state) {
  keys(state,'campaignId turn crew players resources equipment events privateState randomness journal galaxy');
  id(state.campaignId); int(state.turn,1);
  const players = unique(state.players, p => {
    keys(p,'id name absent'); string(p.name,80);
    if (typeof p.absent !== 'boolean') fail('schema');
  }, 12);
  if (!players.size || !state.players.some(p=>!p.absent)) fail('schema');
  let commanders=0;
  const crew = unique(state.crew,c=>{
    keys(c,'id owner controller role hp maxHp');
    if (!players.has(c.owner) || !players.has(c.controller)) fail('schema');
    id(c.role);
    if (c.role==='comandante') commanders++;
    int(c.maxHp,1); int(c.hp,0,c.maxHp);
  },48);
  if (commanders!==1) fail('schema');
  keys(state.resources,'hull fuel repairs medicine');
  int(state.resources.hull,0,100);
  for (const k of ['fuel','repairs','medicine']) int(state.resources[k]);
  unique(state.equipment,e=>{
    keys(e,'id type location'); id(e.type);
    if (e.location!=='armeria' && !crew.has(e.location)) fail('schema');
  });
  unique(state.events,e=>{
    keys(e,'id activation expires'); int(e.activation,1,state.turn); int(e.expires,state.turn);
  });
  keys(state.galaxy,'current visited');
  const coord = c => typeof c==='string' && /^[1-9]{3}$/.test(c);
  if (!coord(state.galaxy.current)) fail('schema');
  list(state.galaxy.visited,729);
  if (new Set(state.galaxy.visited).size !== state.galaxy.visited.length
      || !state.galaxy.visited.every(coord) || !state.galaxy.visited.includes(state.galaxy.current)) fail('schema');
  keys(state.privateState,'destination personal recovery');
  keys(state.privateState.recovery,'shape sha256');
  string(state.privateState.recovery.shape,200000);
  if(!/^[a-f0-9]{64}$/.test(state.privateState.recovery.sha256)) fail('schema');
  if (!coord(state.privateState.destination)) fail('schema');
  unique(state.privateState.personal,p=>{
    keys(p,'id objective clues cards');
    if (!players.has(p.id)) fail('schema');
    string(p.objective);
    for(const k of ['clues','cards']) { list(p[k],729); p[k].forEach(v=>string(v,300)); }
  },12);
  keys(state.randomness,'algorithm words cursor');
  if(state.randomness.algorithm!=='demo-v1') fail('schema');
  list(state.randomness.words,4);
  if(state.randomness.words.length!==4 || !state.randomness.words.some(Boolean)) fail('schema');
  state.randomness.words.forEach(w=>int(w,0,0xffffffff));
  int(state.randomness.cursor);
  unique(state.journal,j=>{
    keys(j,'id turn event'); int(j.turn,1,state.turn);
    if(!['inizio','fine-turno','esplorazione'].includes(j.event)) fail('schema');
  });
  return state;
}
export function canonical(v) {
  if (v===null || typeof v !== 'object') return JSON.stringify(v);
  if(Array.isArray(v)) return '['+v.map(canonical).join(',')+']';
  return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
const boundaryKinds = ['initial','end-turn','import'];
export async function seal(state, {generation, checkpointId, kind}, {legacy=false}={}) {
  validate(state); id(checkpointId); int(generation,1);
  if(!boundaryKinds.includes(kind)) fail('boundary');
  const copy = JSON.parse(canonical(state));
  if (legacy) { copy.idCampagna=copy.campaignId; delete copy.campaignId; }
  const body = canonical({schema:'utr-resume-lab',version:legacy?1:2,synthetic:true,checkpointId,generation,kind,state:copy});
  if (bytes(body)>LIMIT-256) fail('too-large');
  const wrapper=canonical({body,sha256:await sha(body)});
  if(bytes(wrapper)>LIMIT) fail('too-large');
  return wrapper;
}
// Controllare integrità prima di classificare una versione futura: un falso numero
// di versione con digest rotto è corruzione, non un motivo per scartare il fallback.
export async function examine(raw,{allowLegacy=false}={}) {
  if(typeof raw!=='string' || raw.length>LIMIT || bytes(raw)>LIMIT) fail('too-large');
  let wrapper;
  try { wrapper=JSON.parse(raw); } catch { fail('json'); }
  keys(wrapper,'body sha256');
  if(typeof wrapper.body!=='string'||typeof wrapper.sha256!=='string'
      ||!/^[a-f0-9]{64}$/.test(wrapper.sha256)||await sha(wrapper.body)!==wrapper.sha256) fail('digest');
  let body;
  try { body=JSON.parse(wrapper.body); } catch { fail('json'); }
  if(body?.schema!=='utr-resume-lab' || body?.synthetic!==true) fail('schema');
  int(body.version,1);
  if(body.version>2) fail('future-schema');
  if(body.version!==2 && !allowLegacy) fail('legacy-schema');
  keys(body,'schema version synthetic checkpointId generation kind state');
  id(body.checkpointId); int(body.generation,1);
  if(!boundaryKinds.includes(body.kind)) fail('boundary');
  const old=body.version===1;
  if(old) {
    if(Object.hasOwn(body.state??{},'campaignId') || !Object.hasOwn(body.state??{},'idCampagna')) fail('schema');
    body.state={...body.state,campaignId:body.state.idCampagna}; delete body.state.idCampagna;
  }
  validate(body.state);
  return {...body, migrated:old};
}
export function publicSummary(v) {
  return v ? {turn:v.state.turn,generation:v.generation,crew:v.state.crew.length,
    people:v.state.players.length,schema:v.version,migrationRequired:v.migrated??false}:null;
}
