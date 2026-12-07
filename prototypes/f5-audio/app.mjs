import { catalog } from './catalog.mjs';
import { Narrator, browserAdapter, fields } from './narrator.mjs';
const $=id=>document.getElementById(id);
const tablet=new URLSearchParams(location.search).get('device')==='tablet';
const port=tablet?browserAdapter():null;
const option=(text,value)=>new Option(text,value);
const announce=s=>$('status').textContent=s;
let seq=0,previous=null;
$('device').textContent=tablet?'Schermo tablet: sintesi locale se disponibile.':'Terminale telefono: solo testo. Nessuna chiamata alla sintesi.';
$('audio').disabled=!tablet;
const controller=new Narrator({device:tablet?'tablet':'phone',epoch:'f5-demo',port,status:announce,
  render:text=>{
    const item=document.createElement('li');item.textContent=text;
    $('transcript').prepend(item);
    if($('transcript').children.length>24)$('transcript').lastElementChild.remove();
  }
});
function voices(){
  const v=controller.voices(), prior=$('voice').value;
  $('voice').replaceChildren(...(v.length?v.map(x=>option(x.name+' · '+x.lang,x.voiceURI)):[option('Nessuna voce italiana locale','')]));
  if(v.some(x=>x.voiceURI===prior))$('voice').value=prior;
  settings();
}
function settings(){controller.settings({volume:Number($('volume').value), rate:Number($('rate').value),voiceURI:$('voice').value});}
const unwatch=port?.watch(voices); voices();
const demo=Object.freeze({A:'crew1',B:'crew2',personaggio:'crew1','personaggio danneggiato':'crew2',
  oggetto:'item1',scelta:'materials',risorse:'sample','risorse effettive':'sample',quantità:4,punti:5,'durata base':4});
$('event').replaceChildren(...Object.entries(catalog).map(([id,e])=>option(id+' · '+e.name,id)));
function lines(){const e=catalog[$('event').value];$('line').replaceChildren(...e.texts.map((t,i)=>option((i+1)+' · '+({intro:'Apertura pubblica',outcome:'Esito già pubblico',public:'Messaggio pubblico'}[t.phase]),String(i))));}
lines();
function ingest(key,line) {
  const e=catalog[key].texts[line];
  previous={scope:'public',confirmed:true,epoch:'f5-demo',occurrence:'demo-'+(++seq),key,line,phase:e.phase,args:Object.fromEntries(fields(e.text).map(k=>[k,demo[k]]))};
  $('notice').textContent=controller.ingest(previous)?'Nuova occorrenza acquisita.':'Occorrenza non acquisita.';
}
const handler={
  activate:()=>controller.enableFromGesture(),disable:()=>controller.disable(),pause:()=>controller.pause(),resume:()=>controller.resume(),
  skip:()=>controller.skip(),cancel:()=>controller.cancel(),repeat:()=>controller.repeatFromGesture(),
  enqueue:()=>ingest($('event').value,Number($('line').value)),
  sample:()=>{ingest('P01',0);ingest('S02',0);ingest('S09',0);},
  retry:()=>{$('notice').textContent=previous&&!controller.ingest(previous)?'Nessuna duplicazione.':'Nessuna occorrenza precedente.';},
  disconnect:()=>controller.suspend(),reconnect:()=>controller.release(),
};
document.addEventListener('click',e=>{if(e.target instanceof HTMLButtonElement && Object.hasOwn(handler,e.target.id))handler[e.target.id]();});
document.addEventListener('change',e=>{if(e.target.id==='event')lines();else if(['volume','rate','voice'].includes(e.target.id))settings();});
addEventListener('pagehide',e=>{if(e.persisted)controller.suspend();else {controller.dispose();unwatch?.();}});
addEventListener('pageshow',e=>{if(e.persisted)controller.release();});
