/** Rule 12: only campaign genesis is constrained by these limits. */
export type InitialResources=Readonly<{fuel:number;materials:number;medical:number}>;
export const INITIAL_RESOURCE_LIMITS=Object.freeze({fuel:Object.freeze([1,100] as const),materials:Object.freeze([0,100] as const),medical:Object.freeze([0,100] as const)});
export const INITIAL_RESOURCE_PRESETS=Object.freeze({
 standard:Object.freeze({fuel:10,materials:10,medical:10}),
 assisted:Object.freeze({fuel:15,materials:15,medical:15}),
 abundant:Object.freeze({fuel:20,materials:20,medical:20})
});
export function requireInitialResources(raw:unknown=INITIAL_RESOURCE_PRESETS.standard):InitialResources {
 if(!raw||typeof raw!=='object')throw new Error('initial-resources');
 const data=raw as Record<string,unknown>;
 const check=(key:keyof InitialResources)=>{
  const n=data[key], [min,max]=INITIAL_RESOURCE_LIMITS[key];
  if(typeof n!=='number'||!Number.isInteger(n)||n<min||n>max)throw new Error('initial-resources-'+key);
  return n;
 };
 return Object.freeze({fuel:check('fuel'),materials:check('materials'),medical:check('medical')});
}
