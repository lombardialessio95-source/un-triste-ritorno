import {flightPath} from './f5/flight.js';
import {mountPlanetCommunications,type PlanetCommunications} from './f5/planet-communications.js';
import {createEventAlert,type EventAlertData} from './f5/event-alert.js';
import {initialResourcesForm} from './f5/initial-resources-form.js';
import {endingNames,objectiveName} from '../game/f5/ending-copy.js';
import type {Objective} from '../game/f4/people-state.js';
import {expeditionForm,type ExpeditionSheet} from './f5/expedition-form.js';
import type {DungeonAction,DungeonUnit} from './f5/models.js';
import type {DungeonCamera} from './f5/dungeon-iso.js';
import {sceneFor,sceneTitle} from './f5/scenes.js';
import {LocalAuthority,FallbackRequired,RetrySave,savedCampaigns,hasSavedCampaign,deleteSavedCampaign,downloadCatalogBackup,type SavedCampaign} from '../saves/local-authority.js';
import {pairs,pairOptions,reducedProfessions,type Pair} from '../game/f1/reduced-crew.js';
import {names as professionNames,professionLabel} from '../game/f5/local-config.js';
import type {PuzzleKind} from '../game/f2/index.js';
import {prepareGame,SessionMotor,DOMAIN_VERSION} from '../game/f5/session-port.js';
import {GameplayWire} from '../network/gameplay-wire.js';
import {mountTablet,type TabletScreen,type SectorId,type PublicRoom} from './f5/index.js';
import {previewBackup,importBackup,downloadBackup,requestPersistentStorage} from '../saves/backup.js';
import {ManagedSession} from '../network/managed-session.js';
import {PageLifetime} from './lifecycle.js';
import type {AdministrativeChange} from '../game/f1/index.js';
import {canonical,type Json} from '../network/gameplay-port.js';
import {campaignLabel,genesisDomain,parseDurable} from '../saves/persistent.js';
import type {GameplayBridge} from '../network/gameplay-port.js';
import {playerName} from '../network/rooms.js';
import {setupTabletDevice} from './game-tablet-device.js';
import {showGameInvite,inviteQr,gameInviteUrl} from './game-invite.js';
import {newInvite,publishInvite,readInviteState,saveInviteState,type InviteState,type InviteEntry} from '../network/campaign-invite.js';
import {openingMessage,RoomOpeningError} from '../network/room-opening.js';
import type {Transport,JoinRequest} from '../network/rooms.js';
const wifi=location.pathname.endsWith('/lan/game-tablet.html');
const wifiModule=()=>import(new URL('../connect.js',import.meta.url).href);
const scope=new PageLifetime();
const demo=new URLSearchParams(location.search).get('demo')==='1'&&window===window.top;
const saveSpace=demo?'demo':'ordinary';
const companionNames=['Compagno 1','Compagno 2'] as const;
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const status=el<HTMLElement>('campaign-status');
function demoPeers(){return Array.from(el('demo-frames').querySelectorAll('iframe'));}
const virtualIds=new Map<string,string>();
function clearDemoPeers(){
 if(!demo)return;
 for(const f of demoPeers()){
  try{const child=f.contentDocument;if(child)child.dispatchEvent(new Event('demo-close'));}catch{/* child already gone */}
 }
 el('demo-frames').replaceChildren();el('demo-companions').hidden=true;virtualIds.clear();
}
function launchDemoPeers(){
 if(!demo||!a||!inviteReady||!inviteState)return;
 clearDemoPeers();
 el('demo-companions').hidden=false;
 for(const [i,p] of (a.consolidated.players??[]).slice(1).entries()){
  const group=document.createElement('details'),summary=document.createElement('summary'),frame=document.createElement('iframe');
  summary.textContent='Comanda '+p.name;frame.title=p.name;frame.dataset.seat=p.playerId;
  frame.style.cssText='width:100%;height:34rem;border:1px solid #7a8991';
  const url=gameInviteUrl(inviteState.key,location.href);
  url.searchParams.set('virtual',String(i+1));url.searchParams.set('seat',p.playerId);
  group.append(summary,frame);
  frame.src=url.href;el('demo-frames').append(group);
 }
 draw();
}
if(demo){
 const mark=document.querySelector<HTMLImageElement>('h1 .utr-wordmark');if(mark)mark.alt='Un triste ritorno · Demo';
 button('choose-import').hidden=true;
 el('room-invite').querySelector('p')!.textContent='Scansiona il QR con il tuo telefono e conferma l’ingresso qui. I due compagni si collegano da soli.';
 button('export-backup').hidden=true;
 window.addEventListener('message',e=>{
  if(e.origin!==location.origin||!e.data||e.data.type!=='utr-demo-identity'||e.data.key!==inviteState?.key)return;
  const frame=demoPeers().find(f=>f.contentWindow===e.source);
  const seat=frame?.dataset.seat,uid=e.data.uid;
  if(!seat||typeof uid!=='string'||!uid||uid===t?.uid||[...virtualIds].some(([s,u])=>s!==seat&&u===uid))return;
  virtualIds.set(seat,uid);rejectedAuto.delete(uid);draw();
 });
 button('demo-reconnect').onclick=launchDemoPeers;
 button('demo-help').onclick=()=>{
  const ready=demoPeers().filter(f=>f.contentDocument?.querySelector('#surface[data-ready="true"]'));
  if(!ready.length)return;
  // A single, finite batch. Each phone picks one current action and awaits its normal receipt.
  for(const f of ready)f.contentDocument?.dispatchEvent(new Event('demo-help'));
 };
}
let a:LocalAuthority|undefined,m:ManagedSession|undefined,t:Transport|undefined,busy=false,checkpointId:string|undefined;
let off:()=>void=()=>{};
let wire:GameplayWire|undefined,bridge:GameplayBridge|undefined,sector:SectorId=1;
const device=setupTabletDevice({fullscreenButton:button('tablet-fullscreen'),fullscreenMessage:el('tablet-fullscreen-message'),wakeMessage:el('tablet-wake-message')});
const planetRadio=mountPlanetCommunications();el('post17-scene-header').after(planetRadio.element);
const dungeonCamera:DungeonCamera={zoom:1};
let dungeonTurn=-1;
const board=mountTablet(el('game-board')),dungeon=mountTablet(el('game-dungeon'),dungeonCamera);
type TabletVoice={update(view:GameplayWire['confirmedVoice'],paused:boolean,campaign?:string):void;reset():void;close():void};
type TabletVoiceModule={setupTabletVoice(elements:{test:HTMLButtonElement;toggle:HTMLButtonElement;repeat:HTMLButtonElement;online:HTMLInputElement;text:HTMLElement;status:HTMLElement;context:HTMLElement}):TabletVoice};
let tabletVoice:TabletVoice|undefined,voiceSession:GameplayWire|undefined,voiceHadGameplay=false;
void import(new URL('../local-game/audio/tablet-voice.mjs',import.meta.url).href).then((mod:TabletVoiceModule)=>{
 if(!scope.active)return;
 tabletVoice=mod.setupTabletVoice({test:button('voice-test'),toggle:button('voice-toggle'),repeat:button('voice-repeat'),online:input('voice-online'),text:el('voice-text'),status:el('voice-status'),context:el('voice-context')});
 drawVoice();
}).catch(()=>{el('voice-status').textContent='Voce non disponibile. Resta il testo della plancia.';});
function drawVoice(){
 if(!tabletVoice||!scope.active)return;
 const active=m?.active?wire:undefined;
 if(active!==voiceSession){
  if(voiceSession)tabletVoice.reset();
  voiceSession=active;voiceHadGameplay=false;
 }
 const confirmed=active?.confirmedVoice,phase=m?.session.phase;
 if(confirmed||phase==='active')voiceHadGameplay=!!active;
 tabletVoice.update(confirmed,document.visibilityState==='hidden'||!!active&&voiceHadGameplay&&
  (phase!=='active'||active.failed),a?.active?a.ticket.campaignId:undefined);
}
document.addEventListener('visibilitychange',drawVoice);
document.addEventListener('freeze',()=>tabletVoice?.update(undefined,true));
document.addEventListener('resume',drawVoice);
type Controller={player:string;name:string};
type PublicControls={
 commander?:Controller;route?:Controller;
 launch?:{player:string;slots:ExpeditionSheet['slots'];capacity:number;medical:number;canDecline:boolean};
 groups:readonly {player:string;name?:string;actions:readonly DungeonAction[]}[];
 units:readonly DungeonUnit[];
};
type PublicSignals={pending:number;available?:boolean;busy?:boolean;status?:'none'|'received'|'decoded'|'failed';operator?:string;
 journal:readonly string[];interception?:'received'|'none'};
const drawEventAlert=createEventAlert();
let eventAlertOwner:unknown,eventAlertEpoch=0;
type BoardData={terminal?:{ending:keyof typeof endingNames;traitor?:{player:string;objective:Objective;achieved:boolean|null}|null}|null;encounter?:{key:string|null;title:string;intro:string|null;options?:readonly string[];consequence:string|null;instruction:string|null;automaticEvent?:string|null;automaticReport?:EventAlertData|null}|null;publicSignals?:PublicSignals;planetCommunications?:PlanetCommunications;narration?:{key?:unknown}|null;destination?:string|null;dungeonTheme?:string|null;turn:number;phase:string;phaseLabel:string;outcome:string|null;ship:{hull:number;fuel:number;materials:number;medical:number};sectors:{sector:string;cells:Extract<TabletScreen,{view:'board'}>['galaxy']['cells']}[];messages:{title:string;text:string}[];choices:{id:string;label:string;disabled?:boolean}[];dungeon:PublicRoom[];dungeonPaths?:readonly {a:string;b:string}[]};
type Admin={players:{id:string;name:string;absent:boolean}[];slots:{id:string;label:string;role:string;holder:string;controller:string}[];pending:{change:AdministrativeChange}|null};
let adminKey='';
function drawAdmin(){
 const panel=el('game-admin'),data=wire?.hostView as unknown as {administration:Admin|null;autoAvailable:boolean}|undefined;
 const admin=data?.administration,preparing=!!wire?.canPrepareRestoredAbsences,ready=(!!wire?.ready||preparing)&&!busy;
 const key=canonical({admin:admin??null,preparing,waiting:m?.session.phase==='waiting',auto:data?.autoAvailable??false});
 if(key===adminKey){panel.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('button,input,select').forEach(x=>x.disabled=!ready);return;}adminKey=key;panel.replaceChildren();
 const addButton=(label:string,fn:()=>void)=>{const b=document.createElement('button');b.textContent=label;b.disabled=!ready;b.onclick=fn;panel.append(b);};
 const action=(a:Json)=>run(async()=>{const r=await wire!.hostAction(a);message(playResult(r.status));});

 if(!admin||(m?.session.phase==='waiting'&&!preparing))return;
 const heading=document.createElement('h2');heading.textContent=preparing?'Chi non gioca oggi?':'Gestisci equipaggio';panel.append(heading);
 if(admin.pending){const p=document.createElement('p'),c=admin.pending.change;
 const name=(id:string)=>admin.players.find(x=>x.id===id)?.name??id;
 const slotName=(id:string)=>admin.slots.find(x=>x.id===id)?.label??id;
 p.textContent='Proposta in votazione: '+(c.kind==='definitiveControl'?c.transfers.map(x=>slotName(x.slot)+' → '+name(x.holder)).join('; '):'Assenze: '+(c.absent.map(name).join(', ')||'nessuna')+'; deleghe: '+c.transfers.map(x=>slotName(x.slot)+' → '+name(x.controller)).join('; '));panel.append(p);return;}
 const field=(label:string,x:HTMLElement)=>{const l=document.createElement('label');l.textContent=label;x.id='admin-field-'+panel.querySelectorAll('label').length;l.htmlFor=x.id;x.setAttribute('aria-label',label);panel.append(l,x);};
 const select=(label:string,items:readonly (readonly [string,string])[])=>{const x=document.createElement('select');for(const [id,name] of items){const o=document.createElement('option');o.value=id;o.textContent=name;x.append(o);}x.disabled=!ready;field(label,x);return x;};
 const presence=admin.players.map(p=>{const x=document.createElement('input');x.type='checkbox';x.value=p.id;x.checked=p.absent;x.disabled=!ready;field('Oggi non gioca: '+p.name,x);return x;});
 const slot=select('Personaggio da affidare',[['','Nessun trasferimento'],...admin.slots.filter(x=>x.role!=='commander').map(x=>[x.id,x.label] as const)]);
 const person=select('A chi?',admin.players.map(p=>[p.id,p.name] as const));
 const contested=document.createElement('input');contested.type='checkbox';contested.disabled=!ready;if(!preparing)field('Qualcuno non è d’accordo: metti ai voti',contested);
 const submit=(change:AdministrativeChange)=>{
  const q={kind:'administration',change:JSON.parse(canonical(change)) as Json,contested:!preparing&&contested.checked} as const;
  if(preparing)run(async()=>{const r=await wire!.prepareRestoredAbsences(q);message(r.status==='accepted'?'Assenze registrate per la ripresa. Verranno confermate all’avvio.':'Assenze o deleghe non consentite.');});
  else action(q);
 };
 addButton('Conferma assenze e incarichi per oggi',()=>{const absent=presence.filter(x=>x.checked).map(x=>x.value);
  const transfers=admin.slots.filter(x=>x.controller!==x.holder&&x.id!==slot.value&&absent.includes(x.holder)&&!absent.includes(x.controller)).map(x=>({slot:x.id,controller:x.controller}));
  if(slot.value)transfers.push({slot:slot.value,controller:person.value});
  submit({kind:'temporaryControl',absent,transfers});});
 if(!preparing)addButton('Assegna il personaggio in modo definitivo',()=>{if(slot.value)submit({kind:'definitiveControl',transfers:[{slot:slot.value,holder:person.value}]});else message('Selezionare il posto da trasferire');});
}
let queuedStep=false;
let lastStep:{wire:GameplayWire;revision:number;id:string}|undefined;
function scheduleTableStep(){
 const current=wire,revision=current?.revision,id=(current?.hostView as {autoStep?:string}|undefined)?.autoStep;
 if(!scope.active||document.visibilityState==='hidden'||queuedStep||busy||!current?.ready||revision===undefined||!id||
    lastStep?.wire===current&&lastStep.revision===revision&&lastStep.id===id)return;
 queuedStep=true;
 queueMicrotask(()=>{
   queuedStep=false;
   if(!scope.active||document.visibilityState==='hidden'||wire!==current||!current.ready||busy||revision!==current.revision)return;
   lastStep={wire:current,revision,id};
   run(async()=>{const r=await current.host(id);if(r.status!=='accepted')message(playResult(r.status));},
     'Passaggio non confermato. Puoi riprovare dalla plancia.');
 });
}
let toolsShown=false,previousScene='';
function syncTools(playing:boolean){
 el('post16-roles').hidden=playing&&!toolsShown;
 button('post17-tools-close').hidden=!playing;
 button('post17-tools-open').setAttribute('aria-expanded',String(toolsShown));
}
button('post17-tools-open').onclick=()=>{toolsShown=!toolsShown;syncTools(true);};
button('post17-tools-close').onclick=()=>{toolsShown=false;syncTools(true);button('post17-tools-open').focus();};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&toolsShown){toolsShown=false;syncTools(!!m?.active&&m.session.phase!=='waiting');}});
 const controlsFor=(owner:GameplayWire)=> (owner.hostView as {publicControls?:PublicControls}).publicControls;
 const canAct=(owner:GameplayWire|undefined)=> !!owner?.canPressPublicControl&&wire===owner&&!busy&&scope.active;
 const command=(owner:GameplayWire,action:Json)=> {
  if(!canAct(owner))return;
  run(async()=>message(playResult((await owner.hostAction(action)).status)),
   'La scelta non è stata eseguita. Controlla la plancia e riprova.');
 };
 function publicAction(owner:GameplayWire,actor:string,choice:DungeonAction,slot?:string){
  if(!canAct(owner))return;
  const options=controlsFor(owner);
  const available=slot?options?.units.find(u=>u.slot===slot&&u.player===actor)?.actions:
   options?.groups.find(g=>g.player===actor)?.actions;
  const current=available?.find(x=>x.id===choice.id);
  if(!current)return;
  if(current.confirm&&!window.confirm('Confermi? '+current.label))return;
  command(owner,{kind:'public-action',actor,id:current.id,...(slot?{slot}:{})});
 }
 let currentExpeditionActions='',currentLaunch='',launchContext='';
 const launchDraft=new Map<string,string|boolean>();
 function drawPublicActions(owner:GameplayWire,c:PublicControls|undefined,p:BoardData,landed:boolean){
  const canPlay=canAct(owner),launch=c?.launch,launchBox=el('post19-launch');
  const context=launch?canonical([p.turn,launch.player,landed]):'';
  if(context!==launchContext){launchContext=context;launchDraft.clear();}
  const launchKey=canonical([launch??null,landed]);
  if(launchKey!==currentLaunch){
   currentLaunch=launchKey;const previouslyOpen=launchBox.querySelector('details')?.open??false;launchBox.replaceChildren();
   if(launch){
    const sheet:ExpeditionSheet={slots:launch.slots,capacity:launch.capacity,medical:launch.medical};
    const form=expeditionForm(sheet,true,launchDraft,(slots,medical)=>{
     const now=controlsFor(owner)?.launch;
     if(!canAct(owner)||!now||now.player!==launch.player||!window.confirm('Inviare la squadra selezionata sul pianeta?'))return;
     command(owner,{kind:'public-launch',player:now.player,slots,medical});
    },false,landed?'Conferma rinforzi':'Invia e sbarca');
    if(landed){
     const details=document.createElement('details'),summary=document.createElement('summary');
     summary.textContent='Invia rinforzi';details.open=previouslyOpen;details.append(summary,form);launchBox.append(details);
    }else launchBox.append(form);
   }
  }
  launchBox.hidden=!launch;
  const fieldset=launchBox.querySelector('fieldset');if(fieldset)fieldset.disabled=!canPlay;
  const act=el('post17-expedition-actions');
  const groups=c?.groups??[];
  const boardChoices=landed?p.choices??[]:[];
  act.hidden=!groups.some(g=>g.actions.length)&&!boardChoices.length;
  const key=canonical([groups,boardChoices]);
  if(key!==currentExpeditionActions){
   currentExpeditionActions=key;act.replaceChildren();
   const add=(label:string,invoke:()=>void,hint?:string,disabled=false)=>{
    const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=invoke;
    if(hint)b.setAttribute('aria-description',hint);
    if(disabled)b.dataset.fixedDisabled='true';
    act.append(b);
   };
   for(const g of groups)for(const choice of g.actions)
    add(choice.label,()=>publicAction(owner,g.player,choice),g.name);
   for(const choice of boardChoices)
    add(choice.label,()=>{if(canAct(owner))run(async()=>message(playResult((await owner.host(choice.id)).status)));},undefined,choice.disabled);
  }
  act.querySelectorAll('button').forEach(b=>b.disabled=!canPlay||b.dataset.fixedDisabled==='true');
 }
 let tabletTarget:string|undefined,routeTurn=-1,routeOwner:GameplayWire|undefined,routeCommander='';
 button('post17-route-confirm').onclick=()=>{
  const owner=wire,coordinate=tabletTarget,route=owner&&controlsFor(owner)?.route;
  if(!owner||!canAct(owner)||!coordinate||!route||route.player!==routeCommander)return;
  const view=owner.view as unknown as BoardData;
  if(view.phase!=='navigation'||!view.sectors.some(s=>s.cells.some(c=>c.id===coordinate&&c.selectable)))return;
  command(owner,{kind:'public-route',player:route.player,coordinate});
 };
 let signalKey='';
 function drawSignals(signal:PublicSignals|undefined,playing:boolean){
  const panel=el('post19-signals');
  panel.hidden=!playing||!signal||!(signal.pending||signal.status||signal.journal.length||signal.interception);
  if(panel.hidden)return;
  const key=canonical(signal);if(key===signalKey||!signal)return;signalKey=key;
  const msg=el('post19-signals-status');
  const notes:string[]=[];
  if(signal.pending)notes.push(signal.pending===1?'1 trasmissione in attesa di decifrazione':signal.pending+' trasmissioni in attesa di decifrazione');
  if(signal.available&&signal.operator&&!demo)notes.push('Consigliato: '+signal.operator+' (prova più facile)');
  const latest={none:'Nessun segnale intercettato',received:'Trasmissione ricevuta',decoded:'Indizio decifrato',failed:'Decifrazione non riuscita'} as const;
  if(signal.status){if(signal.status!=='received'||!signal.pending)notes.push(latest[signal.status]);}
  else if(signal.interception)notes.push(signal.interception==='received'?'Trasmissione intercettata':'Nessun segnale intercettato');
  msg.textContent=notes.join(' · ');
  msg.hidden=!notes.length;
  const history=el('post19-signals-history'),list=el('post19-signals-log');history.hidden=!signal.journal.length;
  list.replaceChildren(...signal.journal.map(note=>{const li=document.createElement('li');li.textContent=note;return li;}));
 }
 const procedureStatus=document.createElement('section');
 procedureStatus.hidden=true;
 procedureStatus.setAttribute('role','status');
 procedureStatus.setAttribute('aria-label','Scelte e procedure in attesa');
 el('post16-next').after(procedureStatus);
 let currentProcedureStatus='';
 let currentDungeonProjection='',currentBoardProjection='',gameOwner:GameplayWire|undefined;
 let lastControls:PublicControls|undefined,lastControlTurn=-1,lastControlPhase='';
 function drawGame(){
  drawVoice();
  const playing=!!m?.active&&m.session.phase!=='waiting';
  document.body.classList.toggle('post16-playing',playing);
  if(playing)scheduleTableStep();
  if(!playing){toolsShown=false;previousScene='';dungeonTurn=-1;}
  syncTools(playing);
  el('post17-scene-header').hidden=!playing;
  el('game-dungeon').hidden=el('game-board').hidden=!playing;
  el('game-admin').hidden=!playing&&!wire?.canPrepareRestoredAbsences;
  if(!el('game-admin').hidden)drawAdmin();
  const next=el('post16-next');next.hidden=!playing;
  document.getElementById('flight-path')?.remove();
  if(!playing)procedureStatus.hidden=true;
  const owner=wire;
  if(!owner||!playing){
   el('post20-event').hidden=true;el('post17-event-art').hidden=true;el('post17-route').hidden=true;tabletTarget=undefined;routeOwner=undefined;
   el('post17-expedition-info').hidden=true;el('post17-expedition-actions').hidden=true;
   el('post19-launch').hidden=true;drawSignals(undefined,false);el('post17-recovery').hidden=true;
   planetRadio.update(undefined);gameOwner=undefined;delete document.body.dataset.scene;return;
  }
  if(gameOwner!==owner){
   gameOwner=owner;currentDungeonProjection=currentBoardProjection=currentExpeditionActions=currentLaunch=launchContext=signalKey='';
   dungeonTurn=-1;lastControls=undefined;
  }
  const p=owner.view as unknown as BoardData;
  planetRadio.update(p.planetCommunications??null);
  const canPlay=canAct(owner);
  const synchronization=(owner as GameplayWire&{synchronization?:'ready'|'updating'|'paused'}).synchronization??
   (owner.failed||m?.session.phase!=='active'?'paused':owner.ready?'ready':'updating');
  if(owner.ready&&!busy||!lastControls||p.turn!==lastControlTurn||p.phase!==lastControlPhase){
   lastControls=controlsFor(owner);lastControlTurn=p.turn;lastControlPhase=p.phase;
  }
  const controls=lastControls;
  const commander=controls?.commander??controls?.route;
  if(p.phase!=='navigation'||owner!==routeOwner||p.turn!==routeTurn||commander?.player!==routeCommander){
   tabletTarget=undefined;routeOwner=owner;routeTurn=p.turn;routeCommander=commander?.player??'';
  }
  const route=controls?.route;
  const routeReady=p.phase==='navigation'&&p.sectors.some(s=>s.cells.some(c=>c.id===tabletTarget&&c.selectable));
  el('post17-route').hidden=p.phase!=='navigation';
  el('post17-route-target').textContent=(commander?'Comando: '+commander.name+' · ':'')+
   (route?(routeReady?'Destinazione '+tabletTarget+' · Costo: 1 carburante':'Tocca una coordinata sulla mappa.'):
    (routeReady?'Destinazione '+tabletTarget+' · Costo: 1 carburante · In attesa delle conferme previste.':'La rotta attende le decisioni previste.'));
  button('post17-route-confirm').hidden=!route;
  button('post17-route-confirm').disabled=!routeReady||!canPlay||!route;
  const landed=['encounter','operations','passiveIntercept','return'].includes(p.phase)&&p.dungeon.some(r=>r.visibility==='known'&&r.occupants?.length);
  el('game-dungeon').hidden=!landed;
  el('game-board').hidden=landed;
  const fight=landed&&p.dungeon.some(r=>r.visibility==='known'&&!!r.occupants?.length&&!!r.enemies?.length);
  const scene=landed?(fight?'combat':'exploration'):sceneFor(p.phase,p.destination,false,false,!!controls?.launch||p.dungeon.length>0);
  const hub=el('post16-main-area');
  if(previousScene!==scene){hub.scrollTop=0;previousScene=scene;}
  document.body.dataset.scene=scene;
  const encounter=scene==='event'||scene==='end'?p.encounter:null;
  el('post20-event').hidden=!encounter;
  if(eventAlertOwner!==owner){eventAlertOwner=owner;eventAlertEpoch++;}
  const alerts=el('post20-event').querySelector<HTMLElement>('.post20-event-copy')!;
  const automatic=drawEventAlert(alerts,encounter?.automaticEvent,eventAlertEpoch+':'+p.turn,encounter?.automaticReport);
  const proceed=button('post20-event-continue');
  const label=automatic?'OK':'Prosegui';
  if(proceed.textContent!==label)proceed.textContent=label;
  proceed.classList.toggle('event-alert-ok',automatic);
  const proceedChoice=encounter&&p.choices.find(x=>x.id==='step');
  proceed.hidden=!proceedChoice;
  proceed.disabled=!canPlay||!proceedChoice||!!proceedChoice.disabled;
  proceed.onclick=()=>{if(proceedChoice&&canAct(owner))run(async()=>message(playResult((await owner.host(proceedChoice.id)).status)));};
  const illustration=el<HTMLImageElement>('post17-event-art');
  const eventKey=encounter?.key;
  illustration.hidden=!eventKey||!(/^[PNDS][0-9]{2}$/.test(eventKey));
  if(!illustration.hidden&&eventKey){
   const art='./local-game/assets/event-'+eventKey.toLowerCase()+'.svg';
   if(illustration.getAttribute('src')!==art)illustration.src=art;
  }
  for(const [suffix,content] of [['title',encounter?.title],['intro',encounter?.intro],['options',encounter?.options?.length?'Scelte: '+encounter.options.join(' · '):null],['instruction',encounter?.instruction],['result',encounter?.consequence]]){
   const part=el('post20-event-'+suffix);
   part.hidden=!content;
   const value=content??'';
   if(part.textContent!==value)part.textContent=value;
  }
  el('post17-scene-title').textContent=scene==='summary'||scene==='ship'?p.phaseLabel:sceneTitle[scene];
  el('post17-turn').textContent='Turno '+p.turn;
  el('post17-expedition-info').hidden=!landed;
  const brief=el('post17-expedition-brief');
  if(landed){
   const summary='Scafo '+p.ship.hull+' · Carburante '+p.ship.fuel+' · Materiali '+p.ship.materials+' · Scorte mediche '+p.ship.medical;
   const lines=[summary,...p.messages.filter(message=>message.title!=='Attesa plancia').slice(-12).map(x=>x.title+': '+x.text)].join('\n');
   if(brief.textContent!==lines)brief.textContent=lines;
  }
  drawSignals(p.publicSignals,true);
  drawPublicActions(owner,controls,p,landed);
  const action=p.choices?.[0]?.id;
  const who=synchronization==='paused'?'Partita in pausa. Attendi che il collegamento sia ripristinato.':
   !canPlay?'Sto aggiornando la plancia…':
   (owner.hostView as {autoStep?:string}|undefined)?.autoStep?'Fase automatica. La partita prosegue da sola.':
   p.publicSignals?.busy?'Decifrazione in corso. Chi ha iniziato deve completare la prova sul telefono.':
   p.phase==='passiveIntercept'?(action==='passive'?'Premi «Intercetta trasmissione» per cercare un indizio.':
     p.publicSignals?.available?'Sul telefono scegli un personaggio a bordo e tocca «Decifra». Per rimandare la prova, premi «Vai al rientro».':
     p.publicSignals?.pending?'Nessun tentativo disponibile ora. Vai al rientro e riprova al prossimo turno.':'Premi «Vai al rientro» per proseguire.'):
   landed?(fight?'Attacca o difenditi dal telefono oppure seleziona la tua pedina sulla plancia.':'Per muoverti, raccogliere risorse o interagire, scegli il personaggio sul telefono o tocca la pedina sulla plancia.'):
   p.phase==='navigation'?(route?'Scegli un settore, poi tocca una casella con ◇ e conferma il salto.':'Controllate i telefoni per confermare la rotta proposta.'):
   controls?.launch?'Tocca i ritratti della squadra sulla plancia, poi conferma lo sbarco.':
   scene==='event'&&encounter?.instruction?'Leggete la proposta. Chi deve scegliere vedrà i pulsanti sul proprio telefono.':
   p.phase==='encounter'&&!action?'Controllate i telefoni per le decisioni personali.':
   p.phase==='commanderConfirm'?'Comandante, premi «Conferma fine turno» sulla plancia.':
   p.phase==='mutiny'?'Chi deve votare trova la scelta sul proprio telefono.':
   p.phase==='operations'?'Usate i telefoni per le cure, le riparazioni e le trasmissioni. Per decifrare serve un’azione. Quando tutti hanno finito, sulla plancia premete «Termina attività di bordo».':
   p.phase==='terminal'?'Leggete l’esito della missione.':p.choices?.length===1?'Sulla plancia premi «'+p.choices[0]!.label+'».':p.choices?.length?'Scegli una delle azioni sulla plancia.':'Attendi la fine di questa fase.';
  const procedureMessages=p.messages.filter(message=>message.title==='Attesa plancia');
  const procedureKey=JSON.stringify(procedureMessages);
  procedureStatus.hidden=synchronization==='paused'||!procedureMessages.length;
  if(procedureKey!==currentProcedureStatus){
   currentProcedureStatus=procedureKey;
   const list=document.createElement('ul');
   for(const message of procedureMessages){const line=document.createElement('li');line.textContent=message.text;list.append(line);}
   procedureStatus.replaceChildren(list);
  }
  if(!landed){
   const rail=flightPath(p.phase);rail.id='flight-path';next.before(rail);
  }
  if(next.textContent!==who)next.textContent=who;
  if(!landed){
   const ending=p.phase==='terminal'?p.terminal:null;
   const secret=ending?.traitor;
   const endingMessages=ending?[{title:'Conclusione',text:endingNames[ending.ending]},
    {title:'Esito personale',text:secret?
      (a?.consolidated.players?.find(player=>player.playerId===secret.player)?.name??'Un giocatore')+' · '+objectiveName(secret.objective)+
      (secret.achieved===true?' · Obiettivo raggiunto':secret.achieved===false?' · Obiettivo non raggiunto':' · Obiettivo non determinato'):
      'Non c’era un traditore permanente.'}]:[];
   const boardModel={
    view:'board',title:p.outcome==='victory'?'Esito: Vittoria':p.outcome==='defeat'?'Esito: Sconfitta':'Turno '+p.turn,phase:p.phaseLabel,
    session:{state:synchronization==='paused'?'paused':'active'},
    showGalaxy:p.phase==='navigation',
    resources:[{label:'Scafo',value:String(p.ship.hull),icon:'hull'},{label:'Carburante',value:String(p.ship.fuel),icon:'fuel'},{label:'Materiali',value:String(p.ship.materials),icon:'materials'},{label:'Scorte mediche',value:String(p.ship.medical),icon:'medical'}],
    galaxy:{sector,cells:p.sectors.find(x=>Number(x.sector)===sector)?.cells??[],selected:tabletTarget??''},
    messages:['event','summary','end','trade'].includes(scene)?[...endingMessages,...p.messages.filter(message=>message.title!=='Attesa plancia').slice(-12)]:[],choices:proceedChoice?p.choices.filter(x=>x!==proceedChoice):p.choices,
   } as const satisfies TabletScreen;
   const key=canonical([boardModel,!!route]);
   const host=el('game-board');
   if(key!==currentBoardProjection){
    if(previousScene===scene){const viewport=host.querySelector('.f5-scroll');if(viewport)galaxyScroll=viewport.scrollLeft;}
    board.update(boardModel,{onSector:n=>{sector=n;galaxyScroll=0;host.querySelector('.f5-scroll')?.scrollTo(0,0);drawGame();},
     onCoordinate:p.phase==='navigation'&&route?id=>{if(canAct(owner)){tabletTarget=id;drawGame();}}:undefined,
     onChoice:id=>{if(canAct(owner))run(async()=>message(playResult((await owner.host(id)).status)));}});
    host.querySelector('.f5-scroll')?.scrollTo(galaxyScroll,0);
    host.querySelectorAll<HTMLButtonElement>('.f5-sector button:not(:disabled), .f5-decision button:not(:disabled)').forEach(b=>b.dataset.wireCommand='true');
    currentBoardProjection=key;
   }
   host.querySelectorAll<HTMLButtonElement>('button[data-wire-command]').forEach(b=>b.disabled=!canPlay);
  }else{
   if(dungeonTurn!==p.turn){dungeonTurn=p.turn;currentDungeonProjection='';Object.assign(dungeonCamera,{x:undefined,y:undefined,zoom:1,selectedSlot:undefined});}
   const mapKey=canonical([p.dungeon,p.dungeonPaths??[],p.dungeonTheme??null,controls?.units??[]]);
   if(mapKey!==currentDungeonProjection){
    dungeon.update({view:'dungeon',title:'Mappa esplorata',rooms:p.dungeon,paths:p.dungeonPaths,theme:p.dungeonTheme??undefined,units:controls?.units??[]},
     {onDungeonAction:(u,choice)=>publicAction(owner,u.player,choice,u.slot)});
    currentDungeonProjection=mapKey;
   }
   const dungeonArea=el('game-dungeon');
   dungeonArea.dataset.actionsReady=String(canPlay);
   dungeonArea.querySelectorAll<HTMLButtonElement>('button[data-dungeon-command]').forEach(b=>b.disabled=!canPlay);
   dungeonArea.querySelectorAll('[data-post19-room][role=button]').forEach(b=>b.setAttribute('aria-disabled',String(!canPlay)));
  }
  if(!landed){currentDungeonProjection='';dungeonCamera.selectedSlot=undefined;}
 }
 let galaxyScroll=0;
let timer:ReturnType<typeof setTimeout>|undefined;
const phaseLabels:Record<string,string>={waiting:'In attesa dei giocatori',aligning:'Sto collegando i telefoni…',active:'Partita in corso',suspended:'Partita in pausa. Aspetta che tornino i giocatori.',terminated:'Partita chiusa'};
const pages=['home','wizard','resume','import','session-panel'] as const;
let view:(typeof pages)[number]='home',step=0,selected='',campaignTitle='',resuming=false,catalogRun=0;
let bindings:Record<string,string>|undefined,requests:Record<string,JoinRequest>={},lastLobby='',lastRequests='';
const count=el<HTMLSelectElement>('player-count');
for(let n=3;n<=12;n++)count.add(new Option(String(n),String(n)));
const playerFields=el('player-fields');
const filledNames:string[]=Array(12).fill('');
let crewSelection:Readonly<{pairs:readonly Pair[];holders:readonly string[]}>|undefined;
function drawCrew(){
 const n=Number(count.value),options=pairOptions(n),area=el('review-crew');
 area.replaceChildren();if(!options.length){crewSelection=undefined;return;}
 const same=options.find(entry=>entry.join()===crewSelection?.pairs.join());
 const initial=same&&crewSelection?{...crewSelection,pairs:same}:undefined;
 crewSelection=initial??{pairs:options[0]!,holders:Array.from({length:n},(_,i)=>'p'+i)};
 const summary=document.createElement('ul'),custom=document.createElement('details'),headline=document.createElement('summary');
 headline.textContent='Personalizza equipaggio';custom.append(headline);
 const combinations=document.createElement('select'),label=document.createElement('label');
 label.textContent='Professioni da unire';label.append(combinations);custom.append(label);
 for(const [i,entry] of options.entries())combinations.add(new Option(entry.map(k=>pairs[k].map(p=>professionNames[p]).join(' e ')).join(' · '),String(i)));
 combinations.value=String(options.indexOf(crewSelection.pairs));
 const assignments=document.createElement('fieldset');
 const legend=document.createElement('legend');legend.textContent='Un personaggio per giocatore';assignments.append(legend);
 function render(){
  const cfg=crewSelection!;summary.replaceChildren();assignments.replaceChildren(legend);
  reducedProfessions(n,cfg.pairs).forEach((set,i)=>{
   const people=filledNames.slice(0,n),title=professionLabel(set);
   const item=document.createElement('li');item.textContent=people[Number(cfg.holders[i]!.slice(1))]+' · '+title;summary.append(item);
   if(demo)return;
   const field=document.createElement('label'),select=document.createElement('select');
   field.textContent=title+' ';field.append(select);assignments.append(field);
   for(const [idx,name] of people.entries())select.add(new Option(name,'p'+idx));
   select.value=cfg.holders[i]!;
   select.onchange=()=>{
    const holders=[...cfg.holders],swap=holders.indexOf(select.value);
    if(swap<0)return;
    [holders[i],holders[swap]]=[holders[swap]!,holders[i]!];
    crewSelection={pairs:cfg.pairs,holders};render();assignments.querySelectorAll('select')[i]?.focus();
   };
  });
 }
 combinations.onchange=()=>{crewSelection={pairs:options[Number(combinations.value)]!,holders:crewSelection!.holders};render();};
 render();area.append(summary);
 if(!demo){
  label.hidden=options.length<2;custom.append(assignments);area.append(custom);
 }
}
let inviteState:InviteState|undefined,inviteReady=false,activationQueued=false;
const rejectedAuto=new Set<string>();
function message(s:string){if(scope.active){status.textContent=s;el('room-diagnostic').hidden=true;}}
function playResult(s:string){return s==='accepted'||s==='replay'?'Scelta registrata.':'Scelta non disponibile adesso.';}
function screen(next:typeof view,focus?:string){
 view=next;for(const id of pages)el(id).hidden=id!==next;
 if(focus)el(focus).focus();
}
function namesFields(){
 playerFields.replaceChildren();
 for(let i=0;i<Number(count.value);i++){
  const label=document.createElement('label');label.htmlFor='player-name-'+(i+1);label.textContent='Giocatore '+(i+1);
  const field=document.createElement('input');field.id=label.htmlFor;field.maxLength=60;field.value=filledNames[i]!;field.autocomplete='off';if(demo&&i>0)field.readOnly=true;
  field.oninput=()=>{filledNames[i]=field.value;};
  const player=document.createElement('div');player.className='player-entry';player.append(label,field);playerFields.append(player);
 }
}
const startingResources=initialResourcesForm(el('initial-resources'));
function showStep(next:number){
 startingResources.active(next===3);
 step=next;
 for(const [i,id] of ['step-name','step-count','step-players','step-review'].entries())el(id).hidden=next!==i;
 el('wizard-step').textContent=demo?'Passo '+(step===0?1:step)+' di 3':'Passo '+(step+1)+' di 4';
 button('new-campaign').textContent=step===3?'Crea campagna':'Continua';
 if(step===2)namesFields();
 if(step===3){
  el('review-title').textContent=input('campaign-name').value.trim()+(demo?' · 1 telefono e 2 compagni virtuali':' · '+count.value+' giocatori');
  const list=el('review-list');list.replaceChildren();
  if(Number(count.value)>=6)for(const name of filledNames.slice(0,Number(count.value))){const li=document.createElement('li');li.textContent=name;list.append(li);}
  drawCrew();
 }
 el(step===0?'campaign-name':step===1?'player-count':step===2?'player-name-1':'wizard-title').focus();
}
function expected(){
 try{return bridge?.expectedPlayers()??[];}catch{return [];}
}
function drawLobby(){
 const roster=a?.consolidated.players??[],wanted=new Set(expected());
 const data=roster.map(p=>[p.name,wanted.has(p.playerId),!!bindings?.[p.playerId]&&!!m?.session.phoneConnected(bindings[p.playerId]!)] as const);
 const key=JSON.stringify(data);
 if(key!==lastLobby){
  lastLobby=key;const list=el('lobby-names');list.replaceChildren();
  for(const [name,needed,present] of data){
   const li=document.createElement('li'),who=document.createElement('span'),state=document.createElement('strong');
   who.textContent=name;state.textContent=!needed?'Non gioca adesso':present?'Collegato':'Manca';
   li.append(who,state);list.append(li);
  }
 }
 return data.some(x=>x[1])&&data.every(x=>!x[1]||x[2]);
}
function pendingPhones(){
 const taken=new Set(Object.values(bindings??{}));
 return Object.entries(requests).filter(([uid,r])=>!taken.has(uid)&&r.invite===inviteState?.key&&a?.consolidated.players?.some((p,i)=>p.playerId===r.seat&&p.name===r.name&&(!demo||i===0||virtualIds.get(p.playerId)===uid)));
}
async function confirmPhone(uid:string,id:string){
 const state=inviteState,session=m,authority=a,tr=t;
 if(!state||!session?.active||!authority||!tr||wire?.unresolved||requests[uid]?.seat!==id||requests[uid]?.invite!==state.key)throw Error('Room unavailable');
 const approved=Object.fromEntries(Object.entries(state.approved).filter(([seat,prev])=>seat!==id&&prev!==uid));
 // Revoke recognition first. An uncertain transfer does not let either phone re-enter automatically.
 saveInviteState(authority.ticket.campaignId,tr.uid,{key:state.key,approved});inviteState={key:state.key,approved};
 await session.confirmPhone(uid,id);
 const next={key:state.key,approved:{...approved,[id]:uid}};
 saveInviteState(authority.ticket.campaignId,tr.uid,next);inviteState=next;
 message('Telefono confermato.');
}
function drawRequests(){
 const pending=pendingPhones(),panel=el('phone-requests');
 const visible=!!m?.active&&inviteReady&&!!bindings&&pending.length>0;
 el('confirm-phone').hidden=!visible;
 const key=JSON.stringify([pending,bindings,inviteState?.approved,visible]);
 if(key!==lastRequests){
  lastRequests=key;panel.replaceChildren();
  for(const [uid,r] of pending){
   const b=document.createElement('button');b.type='button';b.className='primary';
   const replacement=!!bindings?.[r.seat!]||!!inviteState?.approved[r.seat!];
   b.textContent=(replacement?'Sostituisci telefono di ':'Conferma ')+r.name;
   b.onclick=()=>run(()=>confirmPhone(uid,r.seat!), 'Non riesco a confermare il telefono. Riprova.');
   panel.append(b);
  }
 }
 panel.querySelectorAll('button').forEach(b=>b.disabled=busy||!!checkpointId||!!wire?.unresolved);
 if(visible&&!busy&&!activationQueued&&m?.session.phase==='waiting'){
  const returning=pending.find(([uid,r])=>(inviteState?.approved[r.seat!]===uid||virtualIds.get(r.seat!)===uid)&&!bindings?.[r.seat!]&&!rejectedAuto.has(uid));
  if(returning){
   activationQueued=true;
   queueMicrotask(()=>{activationQueued=false;if(!busy&&scope.active&&m?.session.phase==='waiting'&&(inviteState?.approved[returning[1].seat!]===returning[0]||virtualIds.get(returning[1].seat!)===returning[0])){
    const [uid,r]=returning;
    run(async()=>{try{await confirmPhone(uid,r.seat!);}catch(e){rejectedAuto.add(uid);throw e;}},'Conferma il telefono sul tablet.');
   }});
  }
 }
}
function draw(){
 if(!scope.active)return;
 const active=!!a?.active,remote=!!m?.active,phase=m?.session.phase;
 el('session-title').textContent=remote&&phase==='waiting'?(demo?'Collega il tuo telefono':'Invita i giocatori'):remote?'La partita':resuming?'Riprendi la partita':'La campagna è pronta';
 el('session-name').textContent=campaignTitle;
 el('managed-phase').textContent=remote?(phaseLabels[phase??'']??'Sto collegando i telefoni…'):busy?'Sto aprendo la partita…':'Apri la partita per collegare i telefoni.';
 document.querySelectorAll<HTMLButtonElement>('#home button,[data-home]').forEach(b=>b.disabled=busy);
 for(const id of ['new-campaign','wizard-back','import-backup'])button(id).disabled=busy||active;
 button('open-campaign').disabled=busy||active||!selected;
 button('start-room').hidden=!active||(remote&&inviteReady)||busy;
 button('start-room').textContent=remote?'Riprova a preparare l’invito':'Riprova ad aprire la partita';
 button('start-room').disabled=busy||!active||(remote&&inviteReady);
 button('back-campaigns').hidden=!active||(remote&&phase!=='waiting');
 button('back-campaigns').disabled=busy;
 button('export-backup').disabled=busy||!active;
 el('room-invite').hidden=!remote||!inviteReady;
 button('rotate-invite').hidden=demo||!remote||!inviteReady;
 button('rotate-invite').disabled=busy;
 el('lobby-roster').hidden=!remote||phase!=='waiting';
 button('share-invite').disabled=!remote||!inviteReady||busy;
 const canBegin=remote&&phase==='waiting'&&drawLobby();
 drawRequests();
 if(demo){
  const n=demoPeers().filter(f=>{const seat=f.dataset.seat;return seat&&bindings?.[seat]===virtualIds.get(seat)&&!!bindings?.[seat];}).length;
  el('demo-connection').textContent=n===2?'Due compagni collegati.':'Compagni abbinati: '+n+' / 2. Se non arrivano, riprova.';
  button('demo-help').disabled=phase!=='active'||!wire?.ready;
  button('demo-reconnect').disabled=busy||!inviteReady||phase==='active';
 }
 button('begin-managed').hidden=!remote||phase!=='waiting';
 button('begin-managed').textContent=resuming?'Riprendi partita':'Inizia partita';
 button('begin-managed').disabled=busy||!canBegin||!m?.presence.current;
 button('retry-managed').hidden=!remote||!!wire?.restoreRequired||(!wire?.failed&&phase!=='suspended'&&phase!=='aligning');
 button('retry-managed').disabled=busy||!remote||!!checkpointId;
 button('restore-managed').hidden=!wire?.unresolved;
 button('restore-managed').disabled=busy||!wire?.unresolved;
 el('game-sync-alert').textContent=wire?.unresolved&&!wire.ready?(wire.restoreRequired
  ?'Non riesco a ricollegare la partita. Puoi tornare all’ultimo salvataggio.'
  :wire.failed?'La partita è ferma. Riprova il collegamento prima di continuare.':'Sto verificando l’ultima scelta…'):'';
 drawGame();
 const fix=el('post17-recovery');
 const activeRecovery=remote&&phase!=='waiting'&&(!button('retry-managed').hidden||!button('restore-managed').hidden);
 fix.hidden=!activeRecovery;
 if(activeRecovery){
  if(!fix.firstChild){const b=document.createElement('button');b.type='button';b.onclick=()=>{toolsShown=true;syncTools(true);};fix.append(b);}
  fix.firstChild!.textContent=wire?.restoreRequired?'Apri il ripristino della partita':'Collegamento sospeso · apri gli strumenti';
 }
 button('terminate-managed').hidden=!remote||phase==='waiting';
 button('terminate-managed').disabled=busy||!remote||phase==='waiting'||!!checkpointId||!!wire?.unresolved;
 device.setKeepAwake(remote&&phase!=='terminated'&&!!wire&&!(wire.view as unknown as BoardData).outcome);
 if(phase==='active'&&remote&&m!.session.timer.remaining>0&&timer===undefined){
  const gen=m!.session.timer.generation;
  timer=setTimeout(()=>{timer=undefined;if(scope.active&&m?.active)m.session.tick(gen);draw();},1000);
 }else if(phase!=='active'&&timer!==undefined){clearTimeout(timer);timer=undefined;}
}
function run(fn:()=>Promise<void>,failure='Non è stato possibile completare il passaggio. Riprova.'){
 if(busy||!scope.active)return;
 busy=true;draw();void fn().catch(e=>{
  if(scope.active)message(e instanceof RetrySave?'Non sono riuscito a salvare. Riprova il collegamento.':failure);
 }).finally(()=>{busy=false;draw();});
}
function adopt(next:LocalAuthority,fallbackTitle='Campagna senza nome'){
 if(!scope.active){void next.close();return;}
 a=next;campaignTitle=campaignLabel(a.consolidated)?.name??fallbackTitle;
 void requestPersistentStorage();
}
function campaignDeletion(row:SavedCampaign,title:string){
 const info=document.createElement('details'),menu=document.createElement('summary');menu.textContent='Opzioni per '+title;info.append(menu);
 const trigger=document.createElement('button');trigger.type='button';trigger.textContent='Elimina da questo tablet';info.append(trigger);
 trigger.onclick=()=>{
  if(busy||a?.active||view!=='resume')return;
  const dlg=document.createElement('dialog'),heading=document.createElement('h2'),note=document.createElement('p');
  heading.textContent='Eliminare “'+title+'”'+(row.turn?' (turno '+row.turn+')':'')+' da questo tablet?';
  heading.id='delete-campaign-heading';dlg.setAttribute('aria-labelledby',heading.id);
  note.textContent='Il salvataggio locale e la sua eventuale copia precedente saranno eliminati. Le altre partite e i dati online non cambieranno.';
  const cancel=document.createElement('button'),remove=document.createElement('button');
  cancel.type=remove.type='button';cancel.textContent='Annulla';remove.textContent='Elimina salvataggio locale';
  dlg.append(heading,note,cancel);
  if(!demo){
   const backup=document.createElement('button');backup.type='button';backup.textContent='Scarica una copia prima';
   backup.onclick=()=>downloadCatalogBackup(row,saveSpace);dlg.append(backup);
  }
  dlg.append(remove);el('resume').append(dlg);
  dlg.addEventListener('close',()=>{dlg.remove();if(trigger.isConnected)trigger.focus();},{once:true});
  cancel.onclick=()=>dlg.close();
  remove.onclick=()=>{
   dlg.close();if(busy||a?.active||view!=='resume'||!trigger.isConnected)return;
   run(async()=>{
    let removed=false;
    try{await deleteSavedCampaign(row,saveSpace);removed=true;}catch{/* Active or changed: refresh before another attempt. */}
    await catalog(removed?undefined:row.id);
    message(removed?'Salvataggio eliminato da questo tablet.':'Non ho eliminato il salvataggio: è in uso o è cambiato. Controlla l’elenco e riprova.');
   });
  };
  dlg.showModal();cancel.focus();
 };
 return info;
}
async function catalog(preselect?:string){
 const serial=++catalogRun;
 selected='';el('campaign-list').replaceChildren();el('catalog-status').textContent='Cerco le campagne salvate…';
 screen('resume','resume-title');draw();
 try{
  const list=await savedCampaigns(DOMAIN_VERSION,saveSpace);if(!scope.active||serial!==catalogRun||view!=='resume')return;
  el('catalog-status').textContent=list.length?'Scegli una campagna salvata su questo tablet.':demo?'Non ci sono ancora demo salvate su questo tablet.':'Non ho trovato campagne su questo tablet. Se hai salvato un file, usa “Carica una copia”.';
  for(const [i,row] of list.entries()){
   const label=document.createElement('label'),radio=document.createElement('input'),li=document.createElement('li');
   const title=row.name??'Campagna senza nome';
   const date=row.createdAt?new Date(row.createdAt).toLocaleString('it-IT',{dateStyle:'short',timeStyle:'short'}):null;
   const duplicate=list.some((other,j)=>j!==i&&other.name===row.name&&other.createdAt===row.createdAt);
   const desc=[title,date,row.turn?'Turno '+row.turn:null,duplicate||!row.name?'N. '+(i+1):null,row.older?'Copia precedente disponibile':null].filter(Boolean).join(' · ');
   radio.type='radio';radio.name='saved-campaign';radio.dataset.label=title;
   if(row.id===preselect){radio.checked=true;selected=row.id;}
   radio.onchange=()=>{selected=row.id;draw();};label.append(radio,document.createTextNode(desc));li.append(label,campaignDeletion(row,title));el('campaign-list').append(li);
  }
  draw();
 }catch{if(scope.active&&view==='resume'&&serial===catalogRun)el('catalog-status').textContent=demo?'Non riesco a leggere le demo. Riprova.':'Non riesco a leggere le campagne. Riprova o carica una copia.';}
}
button('choose-new').onclick=()=>{message('');input('campaign-name').value='';count.value='3';crewSelection=undefined;startingResources.reset();el<HTMLSelectElement>('post19-puzzle').value='memory';filledNames.fill('');if(demo){filledNames[1]=companionNames[0];filledNames[2]=companionNames[1];}screen('wizard');showStep(0);};
button('choose-resume').onclick=()=>{message('');void catalog();};
button('choose-import').onclick=()=>{message('');screen('import','import-title');};
document.querySelectorAll<HTMLButtonElement>('[data-home]').forEach(b=>b.onclick=()=>{message('');screen('home','choose-new');});
button('wizard-back').onclick=()=>{message('');if(step>0)showStep(demo&&step===2?0:step-1);else screen('home','choose-new');};
el<HTMLFormElement>('wizard-form').onsubmit=e=>{
 e.preventDefault();if(busy)return;
 message('');
 if(step===0&&!input('campaign-name').value.trim()){message('Scrivi il nome della campagna.');input('campaign-name').focus();return;}
 if(step===2){
  const names=filledNames.slice(0,Number(count.value));
  try{names.forEach((name,i)=>{filledNames[i]=playerName(name);});}
  catch{message('Scrivi un nome valido per ogni giocatore.');return;}

 }
 if(demo&&step===0){showStep(2);return;}
 if(demo&&step===2&&companionNames.some(n=>n.toLowerCase()===filledNames[0]?.toLowerCase())){message('Scegli un nome diverso da quello dei compagni.');return;}
 if(step<3){showStep(step+1);return;}
 let resources:ReturnType<typeof startingResources.read>;
 try{resources=startingResources.read();}catch{message('Controlla i valori delle risorse iniziali.');return;}
 run(async()=>{
  const n=Number(count.value),selectedPuzzle=el<HTMLSelectElement>('post19-puzzle').value;
  const puzzle:PuzzleKind=selectedPuzzle==='number'||selectedPuzzle==='symbols'||selectedPuzzle==='logic'?selectedPuzzle:'memory';
  const p=await prepareGame(filledNames.slice(0,n),undefined,undefined,puzzle,undefined,undefined,crewSelection,resources);
  const domain=p.checkpoint.domain!;
  const checkpoint=await genesisDomain(p.checkpoint.campaignId,p.checkpoint.players!,domain.version,
   {...domain.snapshot as Record<string,Json>,campaignLabel:{name:input('campaign-name').value.trim(),createdAt:Date.now()}},p.checkpoint.checkpointId);
  scope.ensure();adopt(await LocalAuthority.open(checkpoint.campaignId,checkpoint,undefined,undefined,saveSpace));
  playerFields.replaceChildren();el('review-list').replaceChildren();
  resuming=false;await invitePlayers();
 },'Non riesco a salvare la nuova campagna. Riprova da questo tablet.');
};
async function loadCampaign(id:string){
 try{return await LocalAuthority.open(id,undefined,undefined,undefined,saveSpace);}
 catch(e){
  if(e instanceof FallbackRequired){
   if(!confirm('L’ultimo salvataggio è danneggiato. Vuoi usare la copia precedente?'))return;
   return LocalAuthority.open(id,undefined,e.choice,undefined,saveSpace);
  }
  throw e;
 }
}
button('open-campaign').onclick=()=>run(async()=>{
 if(!selected)return;
 const next=await loadCampaign(selected);if(!next)return;
 adopt(next);resuming=true;await invitePlayers();
},'Non riesco ad aprire questa campagna. Chiudi eventuali altre schede del gioco oppure carica una copia.');
button('import-backup').onclick=()=>run(async()=>{
 if(demo)return;
 const file=input('backup-file').files?.[0];if(!file){message('Scegli il file della campagna.');return;}
 const json=await file.text();scope.ensure();const preview=await previewBackup(json);const verified=await parseDurable(json);scope.ensure();
 if(verified.schema!==4||verified.domain?.version!==DOMAIN_VERSION)throw Error('Backup non compatibile');
 new SessionMotor(verified.domain.snapshot,crypto.randomUUID());
 const title=campaignLabel(verified)?.name??'Campagna senza nome';
 const replace=await hasSavedCampaign(verified.campaignId);scope.ensure();
 if(!confirm(replace?'Una copia di “'+title+'” è già su questo tablet. Vuoi usare il file scelto? Conserverò il salvataggio precedente se è valido.':'Vuoi caricare “'+title+'” su questo tablet?'))return;
 adopt(await importBackup(json,preview,replace));input('backup-file').value='';resuming=true;await invitePlayers();
},'Non riesco a caricare il file. Controlla che sia una copia valida di questo gioco. La copia che avevi non è stata cancellata.');
button('export-backup').onclick=()=>run(async()=>{
 if(demo||!a?.active)return;await downloadBackup(a);message('Controlla i file scaricati. Conserva la copia in privato.');
},'Non riesco a scaricare la copia della campagna.');
function resetRoom(){
 if(wifi)document.dispatchEvent(new Event('wifi-reset'));
 clearDemoPeers();
 off();off=()=>{};bindings=undefined;requests={};lastRequests='';lastLobby='';
 input('invite-link').hidden=true;input('invite-link').value='';el('invite-status').textContent='';
 inviteState=undefined;inviteReady=false;rejectedAuto.clear();el('invite-qr').replaceChildren();el('phone-requests').replaceChildren();
}
async function openRoom(){
 if(!a?.active)return;
 if(!t)try{t=await scope.open(async()=>({openEmulator:async (role,active)=>(wifi?await wifiModule():await import('../network/firebase-sdk.mjs')).openGame(role,active,demo?'host':undefined)}),'tablet');}catch(e){throw new RoomOpeningError(isSecureContext?'auth':'browser',e);}
 scope.ensure();if(a.consolidated.schema!==4)throw Error('Not a campaign');
 const next=await ManagedSession.open(t,a,()=>{wire?.kick();draw();});
 if(!scope.active){await next.close();return;}
 m=next;const demoCaptain=demo?a.consolidated.players?.[0]?.playerId:undefined;
 bridge=m.attachGameplay((snapshot,epoch)=>new SessionMotor(snapshot,epoch,demoCaptain),DOMAIN_VERSION);
 wire=new GameplayWire(t,m,bridge,()=>draw());wire.start();
 resetRoom();
 const root='rooms/'+next.code;
 const stops=[
  t.subscribe(root+'/requests',v=>{if(m===next){requests=(v??{}) as Record<string,JoinRequest>;draw();}},()=>{if(m===next){requests={};draw();}}),
  t.subscribe(root+'/players',v=>{if(m===next){bindings=(v??{}) as Record<string,string>;draw();}},()=>{if(m===next){bindings=undefined;draw();}}),
 ];
 off=()=>stops.forEach(f=>f());
 message('');draw();
}
async function invitePlayers(){
 if(!scope.active||!a?.active)return;
 screen('session-panel','session-title');
 const campaignId=a.ticket.campaignId;
 const diag=el('room-diagnostic');diag.hidden=true;
 try{
  if(!m?.active)await openRoom();
  try{await prepareInvite();}catch(e){throw new RoomOpeningError('invite',e);}
  message('');
 }catch(e){
  message(openingMessage(e));
  if(e instanceof RoomOpeningError){diag.textContent='Dettaglio: '+e.stage+'/'+e.reason;diag.hidden=false;}
  if(!a?.active){a=undefined;void catalog(campaignId);}
 }
}
async function prepareInvite(rotation=false){
 if(!a?.active||!m?.active||!t)return;
 const id=a.ticket.campaignId, owner=t.uid;
 const current=inviteState??readInviteState(id,owner);
 const pendingKey=current.pendingKey??(rotation?newInvite():undefined);
 if(pendingKey){saveInviteState(id,owner,{...current,pendingKey});inviteState={...current,pendingKey};}
 const next:InviteState={key:pendingKey??current.key,approved:current.approved};
 const entry:InviteEntry={room:m.code,epoch:a.ticket.epoch,seats:Object.fromEntries((a.consolidated.players??[]).map(p=>[p.playerId,p.name]))};
 await m.confirmGameplayAuthority();
 await publishInvite(t,next.key,id,entry,pendingKey?current.key:undefined);
 await m.confirmGameplayAuthority();
 saveInviteState(id,owner,next);
 inviteState=next;inviteReady=true;if(wifi){
   el('room-invite').querySelector('p')!.textContent='Partita locale · Usate la stessa rete Wi-Fi.';
   button('share-invite').hidden=true;
   (await wifiModule()).host(next.key,el('invite-qr'));
 }else inviteQr(next.key,el('invite-qr'));if(demo)launchDemoPeers();draw();
}
button('start-room').onclick=()=>run(invitePlayers);
button('share-invite').onclick=()=>{if(m?.active&&inviteReady&&inviteState)void showGameInvite(inviteState.key,input('invite-link'),el('invite-status'));};
button('rotate-invite').onclick=()=>run(async()=>{
 if(demo||!confirm('Rigenerare l’invito? Il vecchio link smetterà di funzionare.'))return;
 inviteReady=false;draw();
 try{await prepareInvite(true);}catch(e){message(openingMessage(new RoomOpeningError('invite',e)));}
});
button('begin-managed').onclick=()=>run(async()=>{await m?.begin();message('');},'Non posso ancora iniziare. Controlla che tutti i giocatori attesi siano collegati.');
button('retry-managed').onclick=()=>{m?.availability(document.visibilityState==='visible');if(wire)wire.retry();else m?.session.retry();};
button('restore-managed').onclick=()=>run(async()=>{
 if(!wire||!a||!confirm('Vuoi tornare all’ultimo salvataggio? Le mosse non ancora salvate potrebbero andare perse. I telefoni potranno riaprire lo stesso invito.'))return;
 const id=a.ticket.campaignId;
 await wire.restore();wire=undefined;bridge=undefined;m=undefined;a=undefined;resetRoom();checkpointId=undefined;adminKey='';el('game-admin').replaceChildren();
 const next=await loadCampaign(id);
 if(next){adopt(next);resuming=true;await invitePlayers();}else await catalog();
},'Non riesco a riaprire l’ultimo salvataggio. Riprova dalle campagne salvate.');
button('back-campaigns').onclick=()=>run(async()=>{
 if(m?.active&&(m.session.phase!=='waiting'||!confirm('Tornare alle campagne? Potrai riutilizzare lo stesso invito.')))return;
 wire?.close();wire=undefined;bridge=undefined;await m?.close();m=undefined;await a?.close();a=undefined;
 resetRoom();message('');await catalog();
});
button('terminate-managed').onclick=()=>run(async()=>{
 if(!confirm('Chiudere la partita su tutti i telefoni? Quando tornerai ripartirai dall’ultimo salvataggio.'))return;
 await m?.terminate();wire?.close();wire=undefined;bridge=undefined;m=undefined;a=undefined;checkpointId=undefined;
 device.setKeepAwake(false);resetRoom();await catalog();message('Partita chiusa.');
},'Non riesco a chiudere la partita. Controlla la connessione e riprova.');
document.addEventListener('visibilitychange',()=>{m?.availability(document.visibilityState==='visible');scheduleTableStep();});
document.addEventListener('freeze',()=>m?.availability(false));
document.addEventListener('resume',()=>m?.availability(document.visibilityState==='visible'));
function close(){const voice=tabletVoice;tabletVoice=undefined;voice?.close();clearDemoPeers();device.setKeepAwake(false);wire?.close();playerFields.replaceChildren();el('review-list').replaceChildren();off();if(timer!==undefined)clearTimeout(timer);void m?.close();void a?.close();void scope.close();document.querySelectorAll('button').forEach(b=>b.disabled=true);}
window.addEventListener('pagehide',close);window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
draw();
