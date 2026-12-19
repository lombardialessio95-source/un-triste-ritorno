import {INITIAL_RESOURCE_LIMITS,INITIAL_RESOURCE_PRESETS,requireInitialResources} from '../../game/f1/initial-resources.js';
import type {InitialResources} from '../../game/f1/initial-resources.js';

const labels={fuel:'Carburante',materials:'Materiali',medical:'Scorte mediche'} as const;
const keys=Object.keys(labels) as (keyof InitialResources)[];
export function initialResourcesForm(host:HTMLElement) {
 const field=document.createElement('fieldset');
 field.className='initial-resources';
 const legend=document.createElement('legend');legend.textContent='Risorse iniziali';
 const label=document.createElement('label'),mode=document.createElement('select');
 mode.id='initial-resources-mode';label.htmlFor=mode.id;label.textContent='Dotazione';
 for(const [key,name] of [['standard','Standard'],['assisted','Agevolata'],['abundant','Abbondante'],['custom','Personalizzata']]){
  const option=document.createElement('option');option.value=key!;option.textContent=name!;mode.append(option);
 }
 const custom=document.createElement('div'), summary=document.createElement('p');
 custom.className='initial-resources-custom';summary.id='initial-resources-summary';summary.setAttribute('role','status');
 const values={} as Record<keyof InitialResources,HTMLInputElement>;
 const button=(name:string,text:string)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',name);return b;};
 const read=()=>mode.value==='custom'?requireInitialResources(Object.fromEntries(keys.map(k=>[k,values[k].valueAsNumber]))):
  INITIAL_RESOURCE_PRESETS[mode.value as keyof typeof INITIAL_RESOURCE_PRESETS]??INITIAL_RESOURCE_PRESETS.standard;
 function paint(){
  custom.hidden=mode.value!=='custom';
  for(const key of keys)values[key].disabled=custom.hidden;
  try{const r=read();summary.textContent='Scafo 100 · Carburante '+r.fuel+' · Materiali '+r.materials+' · Scorte mediche '+r.medical;}
  catch{summary.textContent='Inserisci numeri interi: carburante da 1 a 100, materiali e scorte mediche da 0 a 100.';}
 }
 for(const key of keys){
  const row=document.createElement('div'), cap=document.createElement('label'),input=document.createElement('input');
  row.className='initial-resources-row';input.id='initial-'+key;cap.htmlFor=input.id;cap.textContent=labels[key];
  const [min,max]=INITIAL_RESOURCE_LIMITS[key];
  input.type='number';input.inputMode='numeric';input.min=String(min);input.max=String(max);input.step='1';input.required=true;
  const minus=button('Diminuisci '+labels[key],'−'),plus=button('Aumenta '+labels[key],'+');
  const amend=(n:number)=>{const current=input.valueAsNumber; input.value=String(Number.isFinite(current)?Math.max(min,Math.min(max,Math.trunc(current)+n)):INITIAL_RESOURCE_PRESETS.standard[key]);paint();};
  values[key]=input;input.oninput=paint;minus.onclick=()=>amend(-1);plus.onclick=()=>amend(1);
  row.append(cap,minus,input,plus);custom.append(row);
 }
 const defaults=()=>{for(const key of keys)values[key].value=String(INITIAL_RESOURCE_PRESETS.standard[key]);paint();};
 const restore=button('Ripristina i valori standard','Ripristina i valori standard');restore.onclick=defaults;
 custom.append(restore);mode.onchange=paint;field.append(legend,label,mode,custom,summary);host.append(field);
 const reset=()=>{mode.value='standard';defaults();};
 reset();return {reset,read,active:(show:boolean)=>{field.disabled=!show;}};
}
