import {mountPhone,type Choice,type PhoneCharacter} from './f5/index.js';
import {PageLifetime} from './lifecycle.js';
import {PhoneReadiness} from '../network/readiness.js';
import {normalizeCode,requestJoin,roomRoot,type Transport,type Admission} from '../network/rooms.js';
import {photo,unpack,type Photo} from '../network/gameplay-wire.js';
import {canonical,type Json} from '../network/gameplay-port.js';
import {readAuthoritative,bounded} from '../network/receipts.js';
const scope=new PageLifetime(), el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const status=el('status'),surface=el('surface'),extra=el('extra'),mounted=mountPhone(surface);
const say=(s:string)=>{status.textContent=s;};
let t:Transport|undefined,root='',admission:Admission|null=null,member=false,readiness:PhoneReadiness|undefined;
let pub:Photo|null=null,priv:Photo|null=null,acked='',active=false,selected:string|undefined,working=false,closed=false;
let pending:{id:string;photo:Photo}|undefined,offs:(()=>void)[]=[];
type Personal={name:string;characters:PhoneCharacter[];choices:{slot:string;actions:Choice[]}[];general:Choice[];messages:{title:string;text:string}[];challenges:{clue:string;stage:string;remainingMs?:number;puzzle:{kind:string;sequence?:string[];prefix?:number[];before?:string[][]}}[];dispatch:{medical:number;slots:{id:string;label:string}[]}|null};
const enabled=()=>active&&member&&!closed&&!!pub&&!!priv&&pub.stamp===priv.stamp&&acked===pub.stamp&&pub.generation===readiness?.generation&&!working&&!pending;
const draft=new Map<string,string|boolean>();let draftScope='';
function draw(){
 surface.dataset.stamp=pub?.stamp??'';surface.dataset.ready=enabled()?'true':'false';
 extra.replaceChildren();
 if(!member||!active||!pub||!priv||pub.stamp!==priv.stamp||pub.generation!==readiness?.generation){mounted.update({view:'pause',session:{state:'aligning',detail:'Attesa sessione e viste autorizzate'}},{});return;}
 let data:{public:{phase:string};personal:Personal|null};
 try{data=unpack(priv) as unknown as typeof data;}catch{say('Proiezione non valida');return;}
 const p=data.personal;
 const nextScope=pub.epoch+':'+data.public.phase;
 if(draftScope!==nextScope){draft.clear();draftScope=nextScope;}
 if(!p){mounted.update({view:'pause',session:{state:'paused',detail:'Nessun personaggio disponibile'}},{});return;}
 const slot=p.characters.find(c=>c.id===selected)??p.characters[0];
 selected=slot?.id;
 const choices=p.choices.find(c=>c.slot===selected)?.actions??p.general;
 mounted.update({view:'terminal',session:{state:enabled()?'active':'aligning'},title:p.name,characters:p.characters,...(slot?{selected:slot}:{}),actions:choices,messages:p.messages},{onCharacter:id=>{selected=id;draw();},onAction:id=>void send({kind:'choice',id,...(selected?{slot:selected}:{})})});
 const field=(label:string,type='text',key=label)=>{const l=document.createElement('label');l.textContent=label;const x=document.createElement('input');x.type=type;const saved=draft.get(key);if(type==='checkbox')x.checked=saved===true;else if(typeof saved==='string')x.value=saved;x.addEventListener('input',()=>draft.set(key,type==='checkbox'?x.checked:x.value));l.append(x);extra.append(l);return x;};
 const button=(label:string,fn:()=>void)=>{const b=document.createElement('button');b.textContent=label;b.disabled=!enabled();b.onclick=fn;extra.append(b);};
 if(data.public.phase==='navigation'){const x=field('Coordinata');x.maxLength=3;button('Proponi rotta',()=>void send({kind:'propose',coordinate:x.value}));}
 if(p.dispatch){const inputs=p.dispatch.slots.map(s=>{const x=field(s.label,'checkbox');x.value=s.id;return x;});const med=field('Scorte mediche','number');if(med.value==='')med.value='0';button('Invia squadra',()=>void send({kind:'dispatch',slots:inputs.filter(x=>x.checked).map(x=>x.value),medical:med.valueAsNumber}));}
 for(const ch of p.challenges){const prompt=document.createElement('p');prompt.textContent=JSON.stringify(ch.puzzle)+(ch.remainingMs===undefined?'':' · Tempo utile residuo: '+Math.ceil(ch.remainingMs/1000)+' s');extra.append(prompt);if(ch.stage==='reveal')button('Pronto a rispondere',()=>void send({kind:'hide',clue:ch.clue}));else{const x=field('Risposta','text','answer:'+ch.clue);button('Conferma',()=>void send({kind:'answer',clue:ch.clue,answer:ch.puzzle.kind==='number'?Number(x.value):x.value.trim().split(/\s+/)}));}}
 if(pending){const b=document.createElement('button');b.textContent='Verifica esito precedente';b.onclick=()=>void reconcile();extra.append(b);}
}
let ackWriting='';
async function acknowledge(){
 const p=pub,v=priv,transport=t;
 if(!transport||!active||!member||!p||!v||p.stamp!==v.stamp||p.generation!==readiness?.generation||v.generation!==p.generation||v.epoch!==p.epoch||v.revision!==p.revision||acked===p.stamp||ackWriting===p.stamp)return;
 ackWriting=p.stamp;
 try{await bounded(transport.write(root+'/gameAcks/'+transport.uid,p.stamp),5000);if(pub===p&&priv===v&&active&&member){acked=p.stamp;draw();}}catch{if(pub===p)say('Vista non ancora confermata');}finally{if(ackWriting===p.stamp)ackWriting='';}
}
async function reconcile(){
 if(!t||!pending||!member||closed)return;const q=pending;
 try{const r=await readAuthoritative(t,root+'/gameReceipts/'+t.uid+'/'+q.id,5000);
 if(pending!==q||!member)return;
 if(typeof r==='string'){const result=JSON.parse(r) as {status:string};pending=undefined;say('Esito: '+result.status);}
 else if(active&&pub&&(q.photo.generation!==pub.generation||q.photo.stamp!==pub.stamp)){
  const queued=await readAuthoritative(t,root+'/gameInbox/'+t.uid+'/'+q.id,5000);
  if(pending===q&&queued===null){pending=undefined;say('Comando non accodato: vista superata. Ripetere la scelta');}
 }
 }catch{say('Esito incerto: nessuna nuova azione');}draw();
}
async function send(action:Json){
 if(!enabled()||!t||!pub)return;
 const {epoch,generation,stamp,revision}=pub;
 const q={id:crypto.randomUUID(),photo:{epoch,generation,stamp,revision,payload:canonical(action)}};
 pending=q;working=true;draw();
 try{await bounded(t.write(root+'/gameInbox/'+t.uid+'/'+q.id,q.photo),5000);if(pending===q)say('Comando inviato');}
 catch(e){if(pending===q&&/permission.denied|permission_denied/i.test(String(e))){pending=undefined;say('Invio rifiutato: aggiornare la vista e ripetere la scelta');}else say('Esito incerto: verificare ricevuta');}
 finally{working=false;await reconcile();await refresh();draw();}
}
function clear(){draft.clear();draftScope='';active=false;pub=null;priv=null;acked='';selected=undefined;readiness?.close();readiness=undefined;offs.splice(0).forEach(f=>f());draw();}
function start(){
 if(!t||!member||admission?.status!=='accepted'||readiness)return;
 const tr=t;
 readiness=new PhoneReadiness(tr,root.split('/')[1]!,admission.playerId,async()=>true,()=>{},(_s,can,detail)=>{active=can;if(!can){acked='';pub=null;priv=null;}else if(!pub||!priv||pub.generation!==readiness?.generation){void refresh();}if(detail)say(detail);draw();},5000,true);
 const error=()=>{clear();say('Accesso non disponibile');};
 for(const [path,update] of [['gamePublic',(v:unknown)=>{pub=photo(v);}],['gamePrivate/'+tr.uid,(v:unknown)=>{priv=photo(v);}]] as const){
  offs.push(tr.subscribe(root+'/'+path,v=>{if(!member)return;update(v);void acknowledge();draw();void reconcile();},error));
 }
 offs.push(tr.subscribe(root+'/gameReceipts/'+tr.uid,()=>void reconcile(),error));
 readiness.start();
}
async function refresh(){
 const generation=readiness?.generation,priorPub=pub,priorPriv=priv;
 if(!t||!active||!member||!generation)return;try{
 const [p,v]=await Promise.all([readAuthoritative(t,root+'/gamePublic',5000),readAuthoritative(t,root+'/gamePrivate/'+t.uid,5000)]);
 if(!active||!member||readiness?.generation!==generation||priorPub!==pub||priorPriv!==priv)return;
 const nextPub=photo(p),nextPriv=photo(v);
 if(!nextPub||!nextPriv||nextPub.generation!==generation||nextPriv.generation!==generation||nextPub.stamp!==nextPriv.stamp||
    nextPub.epoch!==nextPriv.epoch||nextPub.revision!==nextPriv.revision||(priorPub?.generation===generation&&nextPub.revision<priorPub.revision))return;
 pub=nextPub;priv=nextPriv;await acknowledge();await reconcile();draw();
 }catch{if(readiness?.generation===generation)say('Viste in riallineamento');}
}
el<HTMLButtonElement>('join').onclick=async()=>{
 if(t||closed)return;try{const code=normalizeCode(el<HTMLInputElement>('room').value);t=await scope.open(async()=>({openEmulator:(await import('../network/firebase-sdk.mjs')).openGame}),'phone');root=roomRoot(code);
 await requestJoin(t,code,el<HTMLInputElement>('name').value);const tr=t;
 tr.subscribe(root+'/admissions/'+tr.uid,v=>{admission=v as Admission|null;start();},()=>clear());
 tr.subscribe(root+'/members/'+tr.uid,v=>{member=v===true;if(member){say('Posto associato');start();}else{clear();say('In attesa di associazione o accesso revocato');}},()=>clear());
 }catch{say('Ingresso non riuscito');}
};
el<HTMLButtonElement>('retry').onclick=()=>{readiness?.availability(true);void refresh();};
document.addEventListener('visibilitychange',()=>readiness?.availability(document.visibilityState==='visible'));
document.addEventListener('freeze',()=>readiness?.availability(false));
window.addEventListener('pagehide',()=>{closed=true;clear();void scope.close();});
draw();
