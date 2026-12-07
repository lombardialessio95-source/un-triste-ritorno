// F4-I-PROT: finite synthetic worlds, no game integration or dependencies.
const lim={worlds:4096,observations:200000,confessions:12};
const uniq=x=>[...new Set(x)].sort();
const key=x=>JSON.stringify(uniq(x));
const okay=(p,audience)=>{
  if(p?.audience!==audience||typeof p.id!=='string'||p.id.length===0||p.id.length>4096)return false;
  try{
    const body=JSON.parse(p.id);
    return Array.isArray(body)&&body.length===3&&id(body[0])&&body[1]===p.kind&&id(body[2])&&
      JSON.stringify(body)===p.id;
  }catch{return false;}
};
const id=x=>typeof x==='string'&&x.length>0;
export function roster(people){
  if(!Array.isArray(people)||people.length>12||new Set(people.map(p=>p.id)).size!==people.length||
    people.some(p=>!id(p.id)||!Array.isArray(p.posts)||p.posts.some(s=>!id(s.id)))||
    new Set(people.flatMap(p=>p.posts.map(s=>s.id))).size!==people.flatMap(p=>p.posts).length) throw Error('roster invalid');
  const present=people.filter(p=>p.present===true&&p.posts.some(s=>s.available===true));
  const command=present.flatMap(p=>p.posts.filter(s=>s.available===true&&s.command===true).map(()=>p.id));
  if(command.length!==1) return {commander:null,eligible:[]};
  const commander=command[0];
  return {commander,eligible:uniq(present.filter(p=>p.id!==commander).map(p=>p.id))};
}
export function project(obtained,commander){
  // Fresh allowlist projection. Ignore private, engine-only and unseen evidence.
  return uniq(obtained.filter(p=>okay(p,'commander')&&p.recipient===commander&&
    p.received===true && ['statement','confession'].includes(p.kind)).map(p=>p.id));
}
function classify(ids){
  const candidates=uniq(ids);
  return {classification:['incoerente','univoca','ambigua'][Math.min(2,candidates.length)],candidates};
}
const fact=(speaker,kind,value)=>JSON.stringify([speaker,kind,value]);
function compile(model,conditional){
  const {commander,eligible}=roster(model.people);
  if(!commander||eligible.length<2) return {commander,eligible,reason:'sospettati-insufficienti'};
  const suspects=uniq(model.suspects);
  if(suspects.length<2||suspects.some(x=>!eligible.includes(x))) return {commander,eligible,reason:'sospettati-insufficienti'};
  if(!Array.isArray(model.worlds)||model.worlds.length>lim.worlds) return {commander,eligible,reason:'dominio-non-esaminabile'};
  const premise=model.experimentalPremise;
  const hasPremise=conditional===true && premise?.type==='at-least-one-true' &&
    Array.isArray(premise.attestations) && premise.attestations.length===2 &&
    premise.attestations.every(a=>eligible.includes(a.speaker)&&id(a.statement)) &&
    premise.attestations[0].speaker!==premise.attestations[1].speaker;
  const worlds=model.worlds.filter(w=>suspects.includes(w.culprit)).map(w=>{
    if(!Array.isArray(w.cards)||w.cards.length>eligible.length||new Set(w.cards.map(c=>c.speaker)).size!==w.cards.length||
      w.cards.some(c=>!eligible.includes(c.speaker)||!id(c.initial)||!id(c.actual)||
        !(c.mustLie===true?c.initial!==c.actual:c.initial===c.actual))) throw Error('invalid world/card constraints');
    return {culprit:w.culprit,initial:uniq(w.cards.map(c=>fact(c.speaker,'statement',c.initial))),
      optional:uniq(w.cards.filter(c=>c.initial!==c.actual&&c.canConfess===true).map(c=>fact(c.speaker,'confession',c.actual))),
      // Explicit unapproved *public premise* constrains hypothetical worlds;
      // never use a private culprit label/engine flag to remove a world.
      forbidden:hasPremise && premise.attestations.every(a=>w.cards.some(c=>
        c.speaker===a.speaker&&c.initial===a.statement&&c.actual!==a.statement))};
  });
  return {commander,eligible,worlds};
}
export function observe(model,received,options={}){
  const {commander,eligible,reason,worlds}=compile(model,options.experimental);
  if(reason)return {reason,eligible,candidates:[],classification:'non-ammissibile'};
  const atoms=project(received,commander);
  const fitting=worlds.filter(w=>!w.forbidden&&atoms.every(a=>w.initial.includes(a)||w.optional.includes(a)));
  return {...classify(fitting.map(w=>w.culprit)),observations:atoms.length};
}
// Gate for complete interviews under an explicit finite grammar. Enumerates every
// combination of voluntary confessions, including none; groups identical transcripts.
export function audit(model,options={}){
  const {commander,eligible,reason,worlds}=compile(model,options.experimental);
  const stop=(r)=>({reason:r,eligible,classification:'non-ammissibile',deployable:false});
  if(reason)return stop(reason);
  const transcripts=new Map();
  let expansions=0;
  for(const w of worlds){
    if(w.forbidden)continue;
    if(w.optional.length>lim.confessions)return stop('dominio-non-esaminabile');
    for(let i=0;i<2**w.optional.length;i++){
      if(++expansions>lim.observations)return stop('dominio-non-esaminabile');
      const k=key([...w.initial,...w.optional.filter((_,b)=>(i&(1<<b))!==0)]);
      const s=transcripts.get(k)??new Set();
      s.add(w.culprit); transcripts.set(k,s);
    }
  }
  const tally={univoca:0,ambigua:0};
  for(const s of transcripts.values()) tally[s.size>1?'ambigua':'univoca']++;
  const classification=tally.ambigua?'ambigua':tally.univoca?'univoca':'incoerente';
  return {commander,eligible,classification,tally,transcripts:transcripts.size,expansions,
    experimental:options.experimental===true,deployable:false};
}
export function synthetic(n,{conditional=false}={}){
  if(!Number.isInteger(n)||n<3||n>12||conditional&&n<5)throw RangeError('fixture size');
  const people=Array.from({length:n},(_,i)=>({id:i===0?'C':i===1?'A':i===2?'B':'W'+(i-2),present:true,
    posts:[{id:'P'+i,available:true,command:i===0}]}));
  const suspects=['A','B'];
  const worlds=suspects.map(culprit=>({culprit,cards:people.slice(1).map((p,i)=>{
    const initial=p.id==='A'?'con B in laboratorio':p.id==='B'?'con A sul ponte':
      conditional&&i<4?'B lontano dal furto':'lavoro non pertinente '+p.id;
    const mustLie=conditional?(p.id==='A'||p.id==='B'||culprit==='B'&&i<4):p.id==='A'||p.id==='B';
    const actual=mustLie?(p.id===culprit?'collocazione furto':'altrove '+p.id):initial;
    return {speaker:p.id,initial,actual,mustLie,canConfess:mustLie};
  })}));
  const experimentalPremise=conditional?{type:'at-least-one-true',attestations:
    ['W1','W2'].map(speaker=>({speaker,statement:'B lontano dal furto'}))}:undefined;
  return {people,suspects,worlds,experimentalPremise};
}
export function delivered(card,commander,kind='statement'){
  return {id:fact(card.speaker,kind,kind==='statement'?card.initial:card.actual),recipient:commander,audience:'commander',received:true,kind};
}
