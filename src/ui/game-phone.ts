import {phaseHeading} from './f5/flight.js';
import {mountPlanetCommunications,type PlanetCommunications} from './f5/planet-communications.js';
import {confirmGameAck} from '../network/phone-game-ack.js';
import {mountPhone,type Choice,type PhoneCharacter} from './f5/index.js';
import {phonePuzzle,type PhoneChallenge} from './f5/phone-puzzle.js';
import type {PersonalMessage} from './f5/phone-diary.js';
import {campaignInviteKey} from './game-invite.js';
import {resolveInvite,type InviteEntry} from '../network/campaign-invite.js';
import {isStandaloneDisplay,setupFullscreen} from './game-tablet-device.js';
import {PageLifetime} from './lifecycle.js';
import {PhoneReadiness} from '../network/readiness.js';
import {requestJoin,roomRoot,type Transport,type Admission} from '../network/rooms.js';
import {photo,type Photo} from '../network/gameplay-wire.js';
import {ConfirmedPhoneProjection,samePhonePhoto} from '../network/phone-projection.js';
import {canonical,type Json} from '../network/gameplay-port.js';
import {readAuthoritative,bounded} from '../network/receipts.js';
const scope=new PageLifetime(), el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
setupFullscreen({fullscreenButton:el<HTMLButtonElement>('phone-fullscreen'),fullscreenMessage:el('phone-fullscreen-message')});
const status=el('status'),surface=el('surface'),extra=el('extra'),mounted=mountPhone(surface);
const planetRadio=mountPlanetCommunications();surface.before(planetRadio.element);
const say=(s:string)=>{status.textContent=s;};
const seat=el<HTMLSelectElement>('phone-seat'),seatBox=el('phone-seats');
const form=el<HTMLFormElement>('join-form'),join=el<HTMLButtonElement>('join'),retry=el<HTMLButtonElement>('retry'),lookup=el<HTMLButtonElement>('lookup-invite');
const wifi=location.pathname.endsWith('/lan/game-phone.html');
const wifiModule=()=>import(new URL('../connect.js',import.meta.url).href);
let invited=wifi?null:campaignInviteKey(location.hash);
const openInvite=el<HTMLFormElement>('phone-standalone-invite');
if(!wifi&&!invited&&isStandaloneDisplay()){
 openInvite.hidden=false;
 const field=el<HTMLInputElement>('phone-standalone-link');
 openInvite.onsubmit=event=>{
  event.preventDefault();
  try{
   const url=new URL(field.value.trim());
   if(url.origin!==location.origin||url.pathname!==location.pathname||url.username||url.password||!campaignInviteKey(url.hash))throw Error('invite');
   const target=new URL(location.href);
   target.search=url.searchParams.get('demo')==='1'?'?demo=1':'';
   target.hash=url.hash;
   // A fragment-only navigation would not restart initial invitation loading.
   history.replaceState(null,'',target.href);
   location.reload();
  }catch{say('Incolla il link completo che ti ha inviato chi usa il tablet.');field.focus();}
 };
}
const demoParams=new URLSearchParams(location.search),demo=demoParams.get('demo')==='1';
let virtual:1|2|undefined;
try{
 if(demo&&window!==parent&&parent.location.origin===location.origin&&
   new URL(parent.location.href).searchParams.get('demo')==='1'){
  const n=demoParams.get('virtual');
  if(n==='1'||n==='2')virtual=Number(n) as 1|2;
 }
}catch{/* This is not a trusted same-origin tablet frame. */}
const virtualSeat=virtual?demoParams.get('seat'):null;
const wingNames=new Set(['Compagno 1','Compagno 2']);
let companionAction:Json|undefined;
let companionManual=false,companionQueued=false,companionStamp='',companionKey='';
function scheduleCompanion(){
 if(!virtual||companionManual||companionQueued||!companionAction||!enabled()||!pub)return;
 companionQueued=true;
 queueMicrotask(()=>{
  companionQueued=false;
  if(companionManual||!companionAction||!enabled()||!pub)return;
  const {stamp}=pub,key=canonical(companionAction);
  if(stamp===companionStamp&&key===companionKey)return;
  companionStamp=stamp;companionKey=key;void send(companionAction);
 });
}
let entry:InviteEntry|undefined;
let joining=false,joined=false,memberKnown=false;
let t:Transport|undefined,root='',admission:Admission|null=null,member=false,readiness:PhoneReadiness|undefined;
let pub:Photo|null=null,priv:Photo|null=null,acked='',active=false,selected:string|undefined,working=false,closed=false;
let pending:{id:string;photo:Photo}|undefined,offs:(()=>void)[]=[];
type Personal={demoMove?:{id:string;slot:string};demoAssists?:{id:string;slot:string}[];name:string;characters:PhoneCharacter[];choices:{slot:string;actions:Choice[]}[];general:Choice[];messages:PersonalMessage[];expeditionBrief?:{slot:string;resources:string[];combat?:{round:number;chosen:boolean;enemies:{name:string;hp:number}[]}}[];challenges:PhoneChallenge[]};
type Delivery={public:{phase:string;turn?:number;planetCommunications?:PlanetCommunications};personal:Personal|null};
const projection=new ConfirmedPhoneProjection<Delivery>();
const enabled=()=>active&&member&&!closed&&!!pub&&samePhonePhoto(pub,priv,readiness?.generation)&&acked===pub.stamp&&!working&&!pending;
const draft=new Map<string,string|boolean>();let draftScope='';
const updateHint=document.createElement('p');updateHint.className='f5-muted';updateHint.setAttribute('role','status');updateHint.hidden=true;surface.before(updateHint);
const receiptButton=document.createElement('button');receiptButton.type='button';receiptButton.textContent='Controlla se la scelta è arrivata';receiptButton.hidden=true;
receiptButton.onclick=()=>void reconcile();extra.after(receiptButton);
let rendered='';
const extraButtonStates=new WeakMap<Element,string|null>();
function interceptExtraCommand(event:Event){
 if(enabled())return;
 if(event.type==='submit'||event.target instanceof Element&&event.target.closest('button,input[type=submit]')){
  event.preventDefault();event.stopImmediatePropagation();
 }
}
extra.addEventListener('click',interceptExtraCommand,true);
extra.addEventListener('submit',interceptExtraCommand,true);
function updateControls(can:boolean,hasView:boolean){
 surface.dataset.ready=can?'true':'false';
 surface.dataset.sync=can?'ready':hasView?'updating':'paused';
 const actionPanel=surface.querySelector<HTMLElement>('.f5-phone-actions');
 if(actionPanel){actionPanel.inert=!can;if(!can)actionPanel.setAttribute('aria-busy','true');else actionPanel.removeAttribute('aria-busy');}
 extra.dataset.syncLock=String(!can);
 for(const command of Array.from(extra.querySelectorAll<HTMLButtonElement>('[data-puzzle-command]')))
  command.disabled=!can||command.dataset.puzzleEligible==='false';
 for(const button of Array.from(extra.querySelectorAll('button,input[type=submit]'))){
  if(!can){
   if(!extraButtonStates.has(button))extraButtonStates.set(button,button.getAttribute('aria-disabled'));
   button.setAttribute('aria-disabled','true');
  }else if(extraButtonStates.has(button)){
   const prior=extraButtonStates.get(button);
   if(prior==null)button.removeAttribute('aria-disabled');else button.setAttribute('aria-disabled',prior);
   extraButtonStates.delete(button);
  }
 }
 const label=hasView&&!can?(working?'Sto inviando la scelta…':pending?'Attendo la conferma della scelta…':'Sto aggiornando la scheda…'):'';
 if(updateHint.textContent!==label)updateHint.textContent=label;
 updateHint.hidden=!label;
 receiptButton.hidden=!member||closed||!pending||working;
}
function draw(){
 surface.dataset.stamp=pub?.stamp??'';
 const visible=member&&!closed,can=enabled();
 surface.hidden=!visible;
 retry.hidden=!visible||can;
 const frame=projection.display(pub,priv,readiness?.generation,active&&visible);
 const p=frame?.data.personal;
 if(!frame||!p){
  planetRadio.update(undefined);
  companionAction=undefined;
  const state=visible?(active?'waiting-picture':'waiting-session'):'unavailable';
  if(rendered!==state){
   rendered=state;extra.replaceChildren();
   mounted.update({view:'pause',session:{state:active?'aligning':'paused',detail:active?'Attendi la scheda aggiornata.':'Attendi che la partita sia pronta sul tablet.'}}, {});
  }
  updateControls(false,false);return;
 }
 const data=frame.data;
 planetRadio.update(data.public.planetCommunications??null);
 const nextScope=frame.photo.epoch+':'+data.public.phase+':'+data.public.turn;
 if(draftScope!==nextScope){draft.clear();draftScope=nextScope;}
 const slot=p.characters.find(c=>c.id===selected)??p.characters[0];
 selected=slot?.id;
 const key=canonical([nextScope,selected??null,p,companionManual]);
 if(rendered===key){updateControls(can,true);scheduleCompanion();return;}
 rendered=key;
 const focus=document.activeElement instanceof HTMLInputElement&&extra.contains(document.activeElement)&&document.activeElement.dataset.puzzleText?
  {key:document.activeElement.dataset.puzzleText,start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd}:null;
 extra.replaceChildren();companionAction=undefined;
 if(virtual){
  const contextActions=p.demoAssists??[];
  const rank=[/^request:no$/,/^approve:/,/^crewVote:[0-9]+:approve$/,/^curseAdvice:repair$/,/^serviceAdvice:repair$/];
  if(p.demoMove)companionAction={kind:'choice',id:p.demoMove.id,slot:p.demoMove.slot};
  for(const pattern of rank){
   if(companionAction)break;
   const option=contextActions.find(x=>pattern.test(x.id));
   if(option){companionAction={kind:'choice',id:option.id,...(option.slot?{slot:option.slot}:{})};break;}
  }
 }
 if(virtual){
  const auto=document.createElement('button');auto.type='button';
  auto.textContent=companionManual?'Attiva pilota automatico':'Prendi controllo manuale';
  auto.onclick=()=>{companionManual=!companionManual;draw();};extra.append(auto);
 }
 const choices=[...(p.choices.find(c=>c.slot===selected)?.actions??p.general)].sort((a,b)=>Number(b.id.startsWith('decrypt:'))-Number(a.id.startsWith('decrypt:')));
 const decoder=p.choices.find(c=>c.actions.some(x=>x.id.startsWith('decrypt:')));
 if(decoder&&!choices.some(x=>x.id.startsWith('decrypt:'))&&!p.challenges.length){
  const hint=document.createElement('button');hint.textContent='Decifra con '+p.characters.find(c=>c.id===decoder.slot)?.name;
  hint.onclick=()=>{selected=decoder.slot;draw()};extra.append(hint);
 }
 const heading=document.querySelector('.game-phone-heading .utr-heading-companion');
 if(heading&&data.public.turn)heading.textContent='Turno '+data.public.turn+' · '+phaseHeading(data.public.phase);
 mounted.setDiaryScope(admission?.status==='accepted'?admission.playerId:null);
 mounted.update({view:'terminal',session:{state:'active'},title:p.name,characters:p.characters,...(slot?{selected:slot}:{}),actions:choices,messages:p.messages},{onCharacter:id=>{selected=id;draw();},onAction:id=>{if(id.startsWith('abandonPuzzle:')&&!confirm('Se abbandoni, perderai il tentativo di questo turno. Vuoi continuare?'))return;void send({kind:'choice',id,...(selected?{slot:selected}:{})})}});
 if(!choices.length&&(data.public.phase==='navigation'||data.public.phase==='commanderConfirm')){
  const note=document.createElement('p');note.className='terminal-shared-hint';
  note.textContent=data.public.phase==='navigation'?'Scegliete la rotta sul tablet. Se serve la tua conferma, vedrai qui il pulsante.':'Continua le azioni comuni sulla plancia.';
  extra.prepend(note);
 }
 const briefing=p.expeditionBrief?.find(x=>x.slot===selected);
 if(briefing&&(briefing.combat||briefing.resources.length)){
  const panel=document.createElement('section');panel.className='terminal-private-brief';
  const heading=document.createElement('h2');heading.textContent=briefing.combat?'Combattimento · Round '+briefing.combat.round:'Risorse nella tua stanza';
  panel.append(heading);
  const items=document.createElement('ul');
  for(const label of briefing.combat?.enemies.map(e=>e.name+' · '+e.hp+' PV')??briefing.resources){
   const li=document.createElement('li');li.textContent=label;items.append(li);
  }
  panel.append(items);
  if(briefing.combat?.chosen){const note=document.createElement('p');note.textContent='Scelta registrata. Attendi il prossimo round.';panel.append(note);}
  extra.append(panel);
 }
 for(const clue of p.challenges)extra.append(phonePuzzle(clue,draft,{canSend:enabled,
   hide:clue=>void send({kind:'hide',clue}),answer:(clue,answer)=>void send({kind:'answer',clue,answer})}));
 if(p.challenges.length){draft.set('decoding',true);if(!focus)extra.scrollIntoView({block:'start'});}
 const result=[...p.messages].reverse().find(x=>/^(Decifrazione riuscita\.|Tentativo di decifrazione non riuscito\.)/.test(x.text));
 if(result&&!p.challenges.length&&draft.has('decoding')){
  const report=document.createElement('p');report.className='phone-puzzle-result';report.setAttribute('role','status');
  report.textContent=result.text;extra.append(report);
 }
 if(focus)for(const input of Array.from(extra.querySelectorAll<HTMLInputElement>('[data-puzzle-text]'))){
  if(input.dataset.puzzleText!==focus.key)continue;
  input.focus({preventScroll:true});
  if(focus.start!==null&&focus.end!==null)input.setSelectionRange(focus.start,focus.end);
  break;
 }
 updateControls(can,true);
 scheduleCompanion();
}
let ackWriting='';
async function acknowledge(){
 const p=pub,v=priv,transport=t;
 if(!transport||!active||!member||!p||!v||!samePhonePhoto(p,v,readiness?.generation)||acked===p.stamp||ackWriting===p.stamp)return;
 ackWriting=p.stamp;
 const current=()=>active&&member&&!closed&&t===transport&&samePhonePhoto(pub,p,readiness?.generation)&&samePhonePhoto(priv,v,readiness?.generation);
 try{
  const path=root+'/gameAcks/'+transport.uid;
  // The write and its retry only represent the same still-current stamp.
  if(await confirmGameAck(p.stamp,current,()=>bounded(transport.write(path,p.stamp),5000),
   ()=>readAuthoritative(transport,path,5000))&&current()){acked=p.stamp;draw();}
 }catch{if(current())say('La partita non è ancora pronta sul telefono. Attendi o riprova a collegarti.');}
 finally{if(ackWriting===p.stamp)ackWriting='';}
}
let receiptFlight:Promise<void>|undefined,receiptAgain=false;
function reconcile(){
 if(!pending)return;
 if(receiptFlight){receiptAgain=true;return receiptFlight;}
 receiptFlight=(async()=>{do{receiptAgain=false;await reconcilePending();}while(receiptAgain&&member&&pending&&!closed);})()
  .finally(()=>{receiptFlight=undefined;});
 return receiptFlight;
}
async function reconcilePending(){
 if(!t||!pending||!member||closed)return;const q=pending;
 try{const r=await readAuthoritative(t,root+'/gameReceipts/'+t.uid+'/'+q.id,5000);
 if(pending!==q||!member)return;
 if(typeof r==='string'){const result=JSON.parse(r) as {status:string;original?:string};pending=undefined;say((result.status==='accepted'||(result.status==='replay'&&result.original==='accepted'))?'Scelta confermata.':'Scelta non accettata. Controlla le opzioni e riprova.');}
 else if(active&&pub&&(q.photo.generation!==pub.generation||q.photo.stamp!==pub.stamp)){
  const queued=await readAuthoritative(t,root+'/gameInbox/'+t.uid+'/'+q.id,5000);
  if(pending===q&&queued===null){pending=undefined;say('La scelta non è partita. Controlla le opzioni aggiornate e riprova.');}
 }
 }catch{say('Non so ancora se la scelta è arrivata. Aspetta prima di inviarne un’altra.');}draw();
}
async function send(action:Json){
 if(!enabled()||!t||!pub)return;
 const {epoch,generation,stamp,revision}=pub;
 const q={id:crypto.randomUUID(),photo:{epoch,generation,stamp,revision,payload:canonical(action)}};
 pending=q;working=true;draw();
 try{await bounded(t.write(root+'/gameInbox/'+t.uid+'/'+q.id,q.photo),5000);if(pending===q)say('Scelta inviata.');}
 catch(e){if(pending===q&&/permission.denied|permission_denied/i.test(String(e))){pending=undefined;say('Scelta non inviata. Controlla le opzioni aggiornate e riprova.');}else say('Non so ancora se la scelta è arrivata. Controlla prima di riprovare.');}
 finally{
  working=false;await reconcile();
  if(!pub||pub.stamp===q.photo.stamp||!samePhonePhoto(pub,priv,readiness?.generation))await refresh();
  draw();
 }
}
function clear(){draft.clear();draftScope='';active=false;pub=null;priv=null;acked='';pending=undefined;projection.erase();selected=undefined;readiness?.close();readiness=undefined;offs.splice(0).forEach(f=>f());draw();}
function start(){
 if(!t||!member||admission?.status!=='accepted'||readiness)return;
 const tr=t;
 readiness=new PhoneReadiness(tr,root.split('/')[1]!,admission.playerId,async()=>true,()=>{},(_s,can,detail)=>{const wasActive=active;active=can;if(!can){acked='';pub=null;priv=null;projection.erase();}else if(!wasActive||!pub||!priv||pub.generation!==readiness?.generation){void refresh();}if(detail)say('Il collegamento non è pronto. Attendi il tablet o riprova a collegarti.');else if(can&&!wasActive)say('Sei collegato.');draw();},5000,true);
 const error=()=>{member=false;clear();say('Accesso non disponibile. Riapri l’invito.');retry.hidden=false;};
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
 }catch{if(readiness?.generation===generation)say('Sto aggiornando la partita sul telefono.');}
}
function showEntry(){
 if(member&&admission?.status==='accepted'){say('Sei entrato. Attendi che la partita inizi sul tablet.');start();return;}
 if(admission?.status==='rejected'){say('La richiesta non è stata accettata sul tablet.');return;}
 if(admission?.status==='accepted'&&memberKnown&&!member){say(demo?'La demo è stata chiusa o riaperta. Quando è pronta sul tablet, riapri l’invito.':'Questo telefono non è più collegato alla partita.');if(demo){retry.hidden=false;retry.textContent='Riapri l’invito';}return;}
 say('Richiesta inviata. Attendi la conferma sul tablet.');
}
function rememberSeat(id:string){try{localStorage.setItem('utr-seat:'+invited,id);}catch{/* selection still works */}}
function savedSeat(){try{return localStorage.getItem('utr-seat:'+invited)??'';}catch{return '';}}
function renderEntry(e:InviteEntry){
 entry=e;
 const prev=seat.value||savedSeat();
 seat.replaceChildren(new Option('Scegli il tuo nome',''));
 const entries=Object.entries(e.seats).filter(([id,name])=>!demo||
  (virtual?id===virtualSeat&&name==='Compagno '+virtual:!wingNames.has(name))).sort(([a],[b])=>a.localeCompare(b));
 for(const [i,[id,name]] of entries.entries())seat.add(new Option(name+(entries.filter(([,v])=>v===name).length>1?' · giocatore '+(i+1):''),id));
 seat.value=entries.length===1&&demo?entries[0]![0]:entries.some(([id])=>id===prev)?prev:'';
 seatBox.hidden=false;join.hidden=false;lookup.hidden=true;
 el('invite-hint').textContent='Scegli il tuo nome e premi Entra.';say('');
}
async function loadEntry(){
 if(!invited||joining||joined||closed)return;
 joining=true;lookup.hidden=true;say('Cerco la partita…');
 try{
  t??=await scope.open(async()=>({openEmulator:async (role,active)=>(await import('../network/firebase-sdk.mjs')).openGame(role,active,demo?(virtual?'wing-'+virtual:'player'):undefined)}),'phone');
  renderEntry(await resolveInvite(t,invited));
  if(virtual&&seat.value)parent.postMessage({type:'utr-demo-identity',uid:t.uid,key:invited},location.origin);
 }catch{if(!closed){seatBox.hidden=true;join.hidden=true;lookup.hidden=false;say('La partita non è disponibile. Chiedi a chi usa il tablet di aprirla e riprova.');}}
 finally{joining=false;if(virtual&&seat.value&&!joined&&!seatBox.hidden&&!closed)form.requestSubmit();}
}
lookup.onclick=()=>void loadEntry();
form.onsubmit=event=>{
 event.preventDefault();
 if(joining||joined||closed||!invited||!t||!entry)return;
 const id=seat.value;if(!entry.seats[id]){say('Scegli il tuo nome prima di entrare.');seat.focus();return;}
 joining=true;join.disabled=true;say('Invio la richiesta al tablet…');
 const tr=t;
 void (async()=>{
  try{
   const fresh=await resolveInvite(tr,invited);
   if(!fresh.seats[id]||(demo&&(virtual?(id!==virtualSeat||fresh.seats[id]!=='Compagno '+virtual):wingNames.has(fresh.seats[id]!)))){renderEntry(fresh);say('Scegli il tuo nome dall’elenco aggiornato.');return;}
   root=roomRoot(fresh.room);
   await requestJoin(tr,fresh.room,fresh.seats[id]!,id,invited);
   rememberSeat(id);joined=true;form.hidden=true;showEntry();
   const unavailable=()=>{member=false;clear();say('Il tablet ha riaperto la partita oppure il collegamento si è interrotto.');retry.hidden=false;};
   tr.subscribe(root+'/admissions/'+tr.uid,v=>{admission=v as Admission|null;showEntry();},unavailable);
   tr.subscribe(root+'/members/'+tr.uid,v=>{memberKnown=true;member=v===true;if(!member)clear();showEntry();},unavailable);
  }catch{if(!closed)say('Non riesco a inviare la richiesta. Controlla che la partita sia aperta e riprova.');}
  finally{joining=false;join.disabled=joined||closed;}
 })();
};
if(wifi)void wifiModule().then(mod=>mod.join(async (transport:Transport,key:string)=>{
 invited=key;t=await scope.open(async()=>({openEmulator:async()=>transport}),'phone');void loadEntry();
})).catch(()=>say('Riapri Partita locale con Internet per preparare il telefono.'));
else if(invited)void loadEntry();
retry.onclick=()=>{if(!member||!readiness){location.reload();return;}readiness.availability(true);void refresh();};
document.addEventListener('visibilitychange',()=>readiness?.availability(document.visibilityState==='visible'));
document.addEventListener('freeze',()=>readiness?.availability(false));
function closePhone(){if(closed)return;closed=true;clear();void scope.close();}
window.addEventListener('pagehide',closePhone);
if(virtual){
 document.addEventListener('demo-close',closePhone);
 document.addEventListener('demo-help',()=>{if(companionAction)void send(companionAction);});
}
draw();
