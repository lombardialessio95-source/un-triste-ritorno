import {LocalAuthority,FallbackRequired,RetrySave,savedCampaigns,hasSavedCampaign} from '../saves/local-authority.js';
import {prepareGame,SessionMotor,DOMAIN_VERSION} from '../game/f5/session-port.js';
import {GameplayWire} from '../network/gameplay-wire.js';
import {mountTablet,type TabletScreen,type SectorId,type PublicRoom} from './f5/index.js';
import {previewBackup,importBackup,downloadBackup,requestPersistentStorage} from '../saves/backup.js';
import {ManagedSession} from '../network/managed-session.js';
import {PageLifetime} from './lifecycle.js';
import type {AdministrativeChange} from '../game/f1/index.js';
import {canonical,type Json} from '../network/gameplay-port.js';
import {campaignLabel,genesisDomain,parseDurable,type Durable} from '../saves/persistent.js';
import type {GameplayBridge} from '../network/gameplay-port.js';
import {playerName} from '../network/rooms.js';
import {setupTabletDevice} from './game-tablet-device.js';
import {showGameInvite} from './game-invite.js';
import type {Transport,JoinRequest} from '../network/rooms.js';
const scope=new PageLifetime();
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const status=el<HTMLElement>('campaign-status');
let a:LocalAuthority|undefined,m:ManagedSession|undefined,t:Transport|undefined,busy=false,checkpointId:string|undefined;
let prepared:Awaited<ReturnType<typeof prepareGame>>|undefined,delivery=0,off:()=>void=()=>{};
let wire:GameplayWire|undefined,bridge:GameplayBridge|undefined,sector:SectorId=1;
const device=setupTabletDevice({fullscreenButton:button('tablet-fullscreen'),fullscreenMessage:el('tablet-fullscreen-message'),wakeMessage:el('tablet-wake-message')});
const board=mountTablet(el('game-board')),dungeon=mountTablet(el('game-dungeon'));
type BoardData={turn:number;phase:string;phaseLabel:string;outcome:string|null;ship:{hull:number;fuel:number;materials:number;medical:number};sectors:{sector:string;cells:Extract<TabletScreen,{view:'board'}>['galaxy']['cells']}[];messages:{title:string;text:string}[];choices:{id:string;label:string}[];dungeon:PublicRoom[]};
type Admin={players:{id:string;name:string;absent:boolean}[];slots:{id:string;label:string;role:string;holder:string;controller:string}[];pending:{change:AdministrativeChange}|null};
let adminKey='';
function drawAdmin(){
 const panel=el('game-admin'),data=wire?.hostView as unknown as {administration:Admin|null;autoAvailable:boolean}|undefined;
 const admin=data?.administration,preparing=!!wire?.canPrepareRestoredAbsences,ready=(!!wire?.ready||preparing)&&!busy;
 const key=canonical({admin:admin??null,preparing,waiting:m?.session.phase==='waiting',auto:data?.autoAvailable??false});
 if(key===adminKey){panel.querySelectorAll<HTMLButtonElement|HTMLInputElement|HTMLSelectElement>('button,input,select').forEach(x=>x.disabled=!ready);return;}adminKey=key;panel.replaceChildren();
 const addButton=(label:string,fn:()=>void)=>{const b=document.createElement('button');b.textContent=label;b.disabled=!ready;b.onclick=fn;panel.append(b);};
 const action=(a:Json)=>run(async()=>{const r=await wire!.hostAction(a);message(playResult(r.status));});
 if(data?.autoAvailable&&!preparing)addButton('Avanza passaggi automatici',()=>action({kind:'automatic'}));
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
function drawGame(){
 const playing=!!m?.active&&m.session.phase!=='waiting';
 el('game-dungeon').hidden=el('game-board').hidden=!playing;
 el('game-admin').hidden=!playing&&!wire?.canPrepareRestoredAbsences;
 if(!el('game-admin').hidden)drawAdmin();
 if(!wire||!playing)return;
 const p=wire.view as unknown as BoardData;
 board.update({view:'board',title:p.outcome?'Esito: '+p.outcome:'Turno '+p.turn,phase:p.phaseLabel,session:{state:wire.ready&&!busy?'active':'paused'},showGalaxy:['boundary','navigation'].includes(p.phase),resources:[{label:'Scafo',value:String(p.ship.hull)},{label:'Carburante',value:String(p.ship.fuel)},{label:'Materiali',value:String(p.ship.materials)},{label:'Scorte mediche',value:String(p.ship.medical)}],galaxy:{sector,cells:p.sectors.find(x=>Number(x.sector)===sector)?.cells??[]},messages:p.messages,choices:p.choices},{onSector:n=>{sector=n;drawGame();},onChoice:id=>run(async()=>{const r=await wire!.host(id);message(playResult(r.status));})});
 dungeon.update({view:'dungeon',title:'Mappa esplorata',rooms:p.dungeon},{});
}
let timer:ReturnType<typeof setTimeout>|undefined;
const dialog=el<HTMLDialogElement>('code-dialog');
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden'&&dialog.open&&prepared){
  clearSecret();button('code-reveal').hidden=false;button('code-delivered').hidden=el('code-help').hidden=true;
 }
});
const phaseLabels:Record<string,string>={waiting:'In attesa dei giocatori',aligning:'Sto collegando i telefoni…',active:'Partita in corso',suspended:'Partita in pausa. Aspetta che tornino i giocatori.',terminated:'Partita chiusa'};
const pages=['home','wizard','resume','import','session-panel'] as const;
let view:(typeof pages)[number]='home',step=0,selected='',campaignTitle='',resuming=false,catalogRun=0;
let bindings:Record<string,string>|undefined,requests:Record<string,JoinRequest>={},lastLobby='',lastRequests='';
const count=el<HTMLSelectElement>('player-count');
for(let n=3;n<=12;n++)count.add(new Option(String(n),String(n)));
const playerFields=el('player-fields');
const filledNames:string[]=Array(12).fill('');
function message(s:string){if(scope.active)status.textContent=s;}
function playResult(s:string){return s==='accepted'||s==='replay'?'Scelta registrata.':'Scelta non disponibile adesso.';}
function clearSecret(){el('personal-code').textContent='';el('personal-code').hidden=true;input('recovery-code').value='';}
function screen(next:typeof view,focus?:string){
 view=next;for(const id of pages)el(id).hidden=id!==next;
 if(focus)el(focus).focus();
}
function namesFields(){
 playerFields.replaceChildren();
 for(let i=0;i<Number(count.value);i++){
  const label=document.createElement('label');label.htmlFor='player-name-'+(i+1);label.textContent='Giocatore '+(i+1);
  const field=document.createElement('input');field.id=label.htmlFor;field.maxLength=60;field.value=filledNames[i]!;field.autocomplete='off';
  field.oninput=()=>{filledNames[i]=field.value;};
  playerFields.append(label,field);
 }
}
function showStep(next:number){
 step=next;
 for(const [i,id] of ['step-name','step-count','step-players','step-review'].entries())el(id).hidden=next!==i;
 el('wizard-step').textContent='Passo '+(step+1)+' di 4';
 button('new-campaign').textContent=step===3?'Crea campagna':'Continua';
 if(step===2)namesFields();
 if(step===3){
  el('review-title').textContent=input('campaign-name').value.trim()+' · '+count.value+' giocatori';
  const list=el('review-list');list.replaceChildren();
  for(const name of filledNames.slice(0,Number(count.value))){const li=document.createElement('li');li.textContent=name;list.append(li);}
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
function drawRequests(){
 const taken=new Set(Object.values(bindings??{}));
 const pending=Object.entries(requests).filter(([uid])=>!taken.has(uid));
 const key=JSON.stringify(pending);
 const menu=el<HTMLSelectElement>('pending-player');
 if(key!==lastRequests){
  lastRequests=key;const old=menu.value;
  menu.replaceChildren();
  for(const [i,[uid,r]] of pending.entries()){
   const same=pending.filter(([,value])=>value.name===r.name).length>1;
   menu.add(new Option(r.name+(same?' · telefono '+(i+1):''),uid));
  }
  if(pending.some(([uid])=>uid===old))menu.value=old;
  pickSeat();
 }
 el('confirm-phone').hidden=!m?.active||!bindings||!pending.length;
 if(el('confirm-phone').hidden)el<HTMLDetailsElement>('confirm-phone').open=false;
 return pending.length;
}
function pickSeat(){
 const req=requests[el<HTMLSelectElement>('pending-player').value];
 const menu=el<HTMLSelectElement>('stable-player');
 const matches=(a?.consolidated.players??[]).filter(p=>p.name===req?.name);
 menu.value=matches.length===1?matches[0]!.playerId:'';
}
function draw(){
 if(!scope.active)return;
 const active=!!a?.active,remote=!!m?.active,phase=m?.session.phase;
 el('session-title').textContent=remote&&phase==='waiting'?'Invita i giocatori':remote?'La partita':resuming?'Riprendi la partita':'La campagna è pronta';
 el('session-name').textContent=campaignTitle;
 el('managed-phase').textContent=remote?(phaseLabels[phase??'']??'Sto collegando i telefoni…'):busy?'Sto aprendo la partita…':'La stanza non è aperta.';
 document.querySelectorAll<HTMLButtonElement>('#home button,[data-home]').forEach(b=>b.disabled=busy);
 for(const id of ['new-campaign','wizard-back','import-backup'])button(id).disabled=busy||active||!!prepared;
 button('open-campaign').disabled=busy||active||!selected;
 button('start-room').hidden=!active||remote||busy;
 button('start-room').disabled=busy||!active||remote;
 button('back-campaigns').hidden=!active||(remote&&phase!=='waiting');
 button('back-campaigns').disabled=busy;
 button('export-backup').disabled=busy||!active;
 el('room-invite').hidden=!remote;
 el('lobby-roster').hidden=!remote||phase!=='waiting';
 el('managed-room').textContent=remote?m!.code:'';
 button('share-invite').disabled=!remote;
 const canBegin=remote&&phase==='waiting'&&drawLobby();
 const pending=drawRequests();
 button('recover-seat').disabled=busy||!remote||!pending||!!checkpointId||!!wire?.unresolved;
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
 button('terminate-managed').hidden=!remote||phase==='waiting';
 button('terminate-managed').disabled=busy||!remote||phase==='waiting'||!!checkpointId||!!wire?.unresolved;
 device.setKeepAwake(remote&&phase!=='waiting'&&phase!=='terminated'&&!!wire&&!(wire.view as unknown as BoardData).outcome);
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
 const select=el<HTMLSelectElement>('stable-player');select.replaceChildren(new Option('Scegli un giocatore',''));
 const roster=a.consolidated.players??[];
 for(const [i,p] of roster.entries())select.add(new Option(p.name+(roster.some(other=>other!==p&&other.name===p.name)?' · giocatore '+(i+1):''),p.playerId));
 void requestPersistentStorage();
}
async function catalog(){
 const serial=++catalogRun;
 selected='';el('campaign-list').replaceChildren();el('catalog-status').textContent='Cerco le campagne salvate…';
 screen('resume','resume-title');draw();
 try{
  const list=await savedCampaigns(DOMAIN_VERSION);if(!scope.active||serial!==catalogRun||view!=='resume')return;
  el('catalog-status').textContent=list.length?'Scegli una campagna salvata su questo tablet.':'Non ho trovato campagne su questo tablet. Se hai salvato un file, usa “Carica una copia”.';
  for(const [i,row] of list.entries()){
   const label=document.createElement('label'),radio=document.createElement('input'),li=document.createElement('li');
   const title=row.name??'Campagna senza nome';
   const date=row.createdAt?new Date(row.createdAt).toLocaleString('it-IT',{dateStyle:'short',timeStyle:'short'}):null;
   const duplicate=list.some((other,j)=>j!==i&&other.name===row.name&&other.createdAt===row.createdAt);
   const desc=[title,date,row.turn?'Turno '+row.turn:null,duplicate||!row.name?'N. '+(i+1):null,row.older?'Copia precedente disponibile':null].filter(Boolean).join(' · ');
   radio.type='radio';radio.name='saved-campaign';radio.dataset.label=title;
   radio.onchange=()=>{selected=row.id;draw();};label.append(radio,document.createTextNode(desc));li.append(label);el('campaign-list').append(li);
  }
 }catch{if(scope.active&&view==='resume'&&serial===catalogRun)el('catalog-status').textContent='Non riesco a leggere le campagne. Riprova o carica una copia.';}
}
button('choose-new').onclick=()=>{message('');screen('wizard');showStep(0);};
button('choose-resume').onclick=()=>{message('');void catalog();};
button('choose-import').onclick=()=>{message('');screen('import','import-title');};
document.querySelectorAll<HTMLButtonElement>('[data-home]').forEach(b=>b.onclick=()=>{message('');screen('home','choose-new');});
button('wizard-back').onclick=()=>{message('');if(step>0)showStep(step-1);else screen('home','choose-new');};
el<HTMLFormElement>('wizard-form').onsubmit=e=>{
 e.preventDefault();if(busy||prepared)return;
 message('');
 if(step===0&&!input('campaign-name').value.trim()){message('Scrivi il nome della campagna.');input('campaign-name').focus();return;}
 if(step===2){
  const names=filledNames.slice(0,Number(count.value));
  try{names.forEach((name,i)=>{filledNames[i]=playerName(name);});}
  catch{message('Scrivi un nome valido per ogni giocatore.');return;}
 }
 if(step<3){showStep(step+1);return;}
 run(async()=>{
  const p=await prepareGame(filledNames.slice(0,Number(count.value)));
  const domain=p.checkpoint.domain!;
  const checkpoint=await genesisDomain(p.checkpoint.campaignId,p.checkpoint.players!,domain.version,
   {...domain.snapshot as Record<string,Json>,campaignLabel:{name:input('campaign-name').value.trim(),createdAt:Date.now()}},p.checkpoint.checkpointId);
  scope.ensure();prepared={...p,checkpoint};delivery=0;prepareCode();
 },'Non riesco a preparare la campagna. Riprova.');
};
function prepareCode(){
 const p=prepared?.checkpoint.players?.[delivery];if(!p)return;
 clearSecret();el('code-name').textContent='Codice personale: '+p.name;
 button('code-reveal').hidden=false;button('code-delivered').hidden=el('code-help').hidden=true;
 if(!dialog.open)dialog.showModal();
 button('code-reveal').focus();
}
button('code-reveal').onclick=()=>{
 const code=prepared?.codes[delivery];if(!code)return;
 el('personal-code').textContent=code.code;el('personal-code').hidden=false;
 button('code-reveal').hidden=true;button('code-delivered').hidden=el('code-help').hidden=false;
 button('code-delivered').focus();
};
function cancelCodes(){prepared=undefined;delivery=0;clearSecret();dialog.close();draw();button('new-campaign').focus();}
button('code-cancel').onclick=cancelCodes;dialog.addEventListener('cancel',e=>{e.preventDefault();cancelCodes();});
button('code-delivered').onclick=()=>{
 if(!prepared||!scope.active||el('personal-code').hidden)return;
 clearSecret();delivery++;
 if(delivery<prepared.codes.length){prepareCode();return;}
 const seed:Durable=prepared.checkpoint;prepared=undefined;dialog.close();
 run(async()=>{
  adopt(await LocalAuthority.open(seed.campaignId,seed));
  resuming=false;await invitePlayers();
 },'Non riesco a salvare la nuova campagna. Riprova da questo tablet.');
};
async function loadCampaign(id:string){
 try{return await LocalAuthority.open(id);}
 catch(e){
  if(e instanceof FallbackRequired){
   if(!confirm('L’ultimo salvataggio è danneggiato. Vuoi usare la copia precedente?'))return;
   return LocalAuthority.open(id,undefined,e.choice);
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
 if(!a?.active)return;await downloadBackup(a);message('Controlla i file scaricati. Conserva la copia in privato.');
},'Non riesco a scaricare la copia della campagna.');
function resetRoom(){
 off();off=()=>{};bindings=undefined;requests={};lastRequests='';lastLobby='';
 input('invite-link').hidden=true;input('invite-link').value='';el('invite-status').textContent='';
 el<HTMLDetailsElement>('confirm-phone').open=false;el<HTMLSelectElement>('pending-player').replaceChildren();
}
async function openRoom(){
 if(!a?.active)return;
 if(!t)t=await scope.open(async()=>({openEmulator:(await import('../network/firebase-sdk.mjs')).openGame}),'tablet');
 scope.ensure();if(a.consolidated.schema!==4)throw Error('Not a campaign');
 const next=await ManagedSession.open(t,a,()=>{wire?.kick();draw();});
 if(!scope.active){await next.close();return;}
 m=next;bridge=m.attachGameplay((snapshot,epoch)=>new SessionMotor(snapshot,epoch),DOMAIN_VERSION);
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
 try{await openRoom();}
 catch{
  message('La campagna è salvata. Controlla la connessione e riprova ad aprire la partita.');
  if(!a?.active){a=undefined;void catalog();}
 }
}
button('start-room').onclick=()=>run(invitePlayers);
button('share-invite').onclick=()=>{if(m?.active)void showGameInvite(m.code,input('invite-link'),el('invite-status'));};
el<HTMLSelectElement>('pending-player').onchange=()=>{pickSeat();clearSecret();};
button('recover-seat').onclick=()=>run(async()=>{
 const code=input('recovery-code').value.trim(),uid=el<HTMLSelectElement>('pending-player').value,id=el<HTMLSelectElement>('stable-player').value;
 clearSecret();
 if(!id||!uid||!code){message('Scegli il nome del giocatore e scrivi il suo codice personale.');return;}
 if(!m?.active||wire?.unresolved)throw Error('Room unavailable');
 await m.recover(uid,id,code);message('Telefono confermato.');
 if(!Object.keys(requests).some(uid=>!Object.values(bindings??{}).includes(uid)))el<HTMLDetailsElement>('confirm-phone').open=false;
},'Non riesco a confermare il telefono. Controlla che il nome e il codice personale siano quelli della stessa persona.');
button('begin-managed').onclick=()=>run(async()=>{await m?.begin();message('');},'Non posso ancora iniziare. Controlla che tutti i giocatori attesi siano collegati.');
button('retry-managed').onclick=()=>{m?.availability(document.visibilityState==='visible');if(wire)wire.retry();else m?.session.retry();};
button('restore-managed').onclick=()=>run(async()=>{
 if(!wire||!a||!confirm('Vuoi tornare all’ultimo salvataggio? Le mosse non ancora salvate potrebbero andare perse. I telefoni dovranno usare un nuovo invito.'))return;
 const id=a.ticket.campaignId;
 await wire.restore();wire=undefined;bridge=undefined;m=undefined;a=undefined;resetRoom();checkpointId=undefined;adminKey='';el('game-admin').replaceChildren();
 const next=await loadCampaign(id);
 if(next){adopt(next);resuming=true;await invitePlayers();}else await catalog();
},'Non riesco a riaprire l’ultimo salvataggio. Riprova dalle campagne salvate.');
button('back-campaigns').onclick=()=>run(async()=>{
 if(m?.active&&(m.session.phase!=='waiting'||!confirm('Tornare alle campagne? Per giocare dovrai mandare un nuovo invito.')))return;
 wire?.close();wire=undefined;bridge=undefined;await m?.close();m=undefined;await a?.close();a=undefined;
 resetRoom();message('');await catalog();
});
button('terminate-managed').onclick=()=>run(async()=>{
 if(!confirm('Chiudere la partita su tutti i telefoni? Quando tornerai ripartirai dall’ultimo salvataggio.'))return;
 await m?.terminate();wire?.close();wire=undefined;bridge=undefined;m=undefined;a=undefined;checkpointId=undefined;
 device.setKeepAwake(false);resetRoom();await catalog();message('Partita chiusa.');
},'Non riesco a chiudere la partita. Controlla la connessione e riprova.');
document.addEventListener('visibilitychange',()=>m?.availability(document.visibilityState==='visible'));
document.addEventListener('freeze',()=>m?.availability(false));
document.addEventListener('resume',()=>m?.availability(document.visibilityState==='visible'));
function close(){device.setKeepAwake(false);wire?.close();clearSecret();prepared=undefined;off();if(timer!==undefined)clearTimeout(timer);void m?.close();void a?.close();void scope.close();document.querySelectorAll('button').forEach(b=>b.disabled=true);}
window.addEventListener('pagehide',close);window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
draw();
