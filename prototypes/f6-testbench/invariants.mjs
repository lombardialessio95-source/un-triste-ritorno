import {RESOURCE_KEYS} from './contracts.mjs';
const safeInt = n=>Number.isSafeInteger(n)&&n>=0;
const identity = x=>typeof x==='string'&&x.length>0&&x.length<=100;
export function checkTrace(trace) {
  const problems=new Set(), covered=[];
  if (!trace || typeof trace!=='object' || Array.isArray(trace)) return {covered,problems:['invalid-trace']};
  if (Object.hasOwn(trace,'resources')) {
    covered.push('resources');
    const arr=trace.resources;
    if (!Array.isArray(arr)||arr.length!==RESOURCE_KEYS.length) problems.add('resource-schema');
    else {
      const known=new Set();
      for (const x of arr) {
        if (!x || !RESOURCE_KEYS.includes(x.key)||known.has(x.key)||![x.before,x.after,x.gained,x.spent].every(safeInt)) {
          problems.add('resource-schema'); continue;
        }
        known.add(x.key);
        if (BigInt(x.before)+BigInt(x.gained)-BigInt(x.spent)!==BigInt(x.after)) problems.add('resource-conservation');
        if (x.key==='hull'&&(x.before>100||x.after>100)) problems.add('hull-cap');
      }
    }
  }
  if (Object.hasOwn(trace,'gear')) {
    covered.push('gear');
    const g=trace.gear;
    const ids=(list, locations=false)=>{
      if (!Array.isArray(list)) {problems.add('gear-schema');return new Set();}
      const keys=list.map(x=>locations?x?.id:x);
      if (keys.some(k=>!identity(k)) || (locations && list.some(x=>!identity(x?.location)))) problems.add('gear-schema');
      if(new Set(keys).size!==keys.length) problems.add('gear-duplicate');
      return new Set(keys);
    };
    if (!g || typeof g!=='object') problems.add('gear-schema');
    else {
      const before=ids(g.before,true),a=ids(g.acquired),l=ids(g.lost),after=ids(g.after,true);
      if ([...a].some(id=>before.has(id))||[...l].some(id=>!before.has(id)&&!a.has(id))) problems.add('gear-conservation');
      const final=new Set([...before,...a].filter(id=>!l.has(id)));
      if(final.size!==after.size||[...final].some(id=>!after.has(id))) problems.add('gear-conservation');
    }
  }
  if (Object.hasOwn(trace,'effects')) {
    covered.push('effects');
    const known=new Set();
    if(!Array.isArray(trace.effects)) problems.add('effect-schema');
    else for(const x of trace.effects){
      if(!x||!identity(x.epoch)||!identity(x.key)||typeof x.applied!=='boolean') {problems.add('effect-schema');continue;}
      if(!x.applied) continue;
      const k=JSON.stringify([x.epoch,x.key]);
      if(known.has(k)) problems.add('effect-duplicate');
      known.add(k);
    }
  }
  if (Object.hasOwn(trace,'projections')) {
    covered.push('projections');
    const g=trace.projections;
    if(!g||!Array.isArray(g.sent)||!Array.isArray(g.grants)) problems.add('projection-schema');
    else {
      const grant=new Set();
      for(const x of g.grants) if(!x||!identity(x.recipient)||!identity(x.field)) problems.add('projection-schema');
      else grant.add(JSON.stringify([x.recipient,x.field]));
      for(const x of g.sent) {
        if(!x||!identity(x.recipient)||!identity(x.field)) {problems.add('projection-schema');continue;}
        if(!grant.has(JSON.stringify([x.recipient,x.field]))) problems.add('privacy-leak');
      }
    }
  }
  return {covered,problems:[...problems]};
}
