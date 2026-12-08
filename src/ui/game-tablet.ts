import {LocalAuthority,FallbackRequired,RetrySave} from '../saves/local-authority.js';
import {prepareGame,SessionMotor,DOMAIN_VERSION} from '../game/f5/session-port.js';
import {GameplayWire} from '../network/gameplay-wire.js';
import {mountTablet,type TabletScreen,type SectorId,type PublicRoom} from './f5/index.js';
import {previewBackup,importBackup,downloadBackup,requestPersistentStorage} from '../saves/backup.js';
import {ManagedSession} from '../network/managed-session.js';
import {PageLifetime} from './lifecycle.js';
import type {Durable} from '../saves/persistent.js';
import type {Transport,JoinRequest} from '../network/rooms.js';
const scope=new PageLifetime();
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const button=(id:string)=>el<HTMLButtonElement>(id);
const input=(id:string)=>el<HTMLInputElement>(id);
const status=el<HTMLElement>('campaign-status');
let a:LocalAuthority|undefined,m:ManagedSession|undefined,t:Transport|undefined,busy=false,checkpointId:string|undefined;
let prepared:Awaited<ReturnType<typeof prepareGame>>|undefined,delivery=0,off:()=>void=()=>{};
let wire:GameplayWire|undefined,sector:SectorId=1;
const board=mountTablet(el('game-board')),dungeon=mountTablet(el('game-dungeon'));
type BoardData={turn:number;phaseLabel:string;outcome:string|null;ship:{hull:number;fuel:number;materials:number;medical:number};sectors:{sector:string;cells:Extract<TabletScreen,{view:'board'}>['galaxy']['cells']}[];messages:{title:string;text:string}[];choices:{id:string;label:string}[];dungeon:PublicRoom[]};
function drawGame(){
 if(!wire)return;
 const p=wire.view as unknown as BoardData;
 board.update({view:'board',title:p.outcome?'Esito: '+p.outcome:'Turno '+p.turn,phase:p.phaseLabel,session:{state:wire.ready&&!busy?'active':'paused'},resources:[{label:'Scafo',value:String(p.ship.hull)},{label:'Carburante',value:String(p.ship.fuel)},{label:'Materiali',value:String(p.ship.materials)},{label:'Scorte mediche',value:String(p.ship.medical)}],galaxy:{sector,cells:p.sectors.find(x=>Number(x.sector)===sector)?.cells??[]},messages:p.messages,choices:p.choices},{onSector:n=>{sector=n;drawGame();},onChoice:id=>run(async()=>{const r=await wire!.host(id);message('Esito: '+r.status);})});
 dungeon.update({view:'dungeon',title:'Mappa esplorata',rooms:p.dungeon},{});
}
let timer:ReturnType<typeof setTimeout>|undefined;
const dialog=el<HTMLDialogElement>('code-dialog');
function message(s:string){if(scope.active)status.textContent=s;}
function clearSecret(){el('personal-code').textContent='';input('recovery-code').value='';}
function draw(){
 if(!scope.active)return;
 const active=!!a?.active,remote=!!m?.active,phase=m?.session.phase;
 for(const id of ['new-campaign','open-campaign','import-backup'])button(id).disabled=busy||active||!!prepared;
 button('start-room').disabled=busy||!active||remote||!a?.consolidated.players;
 button('export-backup').disabled=busy||!active;
 button('recover-seat').disabled=busy||!remote||!!checkpointId;
 button('begin-managed').disabled=busy||!remote||phase!=='waiting'||!m?.presence.current;
 button('retry-managed').disabled=busy||!remote||phase==='waiting'||phase==='active'||!!checkpointId;
 drawGame();
 button('terminate-managed').disabled=busy||!remote||phase==='waiting'||!!checkpointId;
 el('managed-room').textContent=remote?m!.code:'';
 el('managed-phase').textContent=remote?phase!:'—';
 el('cumulative').textContent=active?String((m?.active?m.cumulative:a!.snapshot.anchor+a!.snapshot.session.counter)):'—';
 el('technical').textContent=active?String(a!.snapshot.session.counter):'—';
 if(phase==='active'&&remote&&m!.session.timer.remaining>0&&timer===undefined){
  const gen=m!.session.timer.generation;
  timer=setTimeout(()=>{timer=undefined;if(scope.active&&m?.active)m.session.tick(gen);draw();},1000);
 }else if(phase!=='active'&&timer!==undefined){clearTimeout(timer);timer=undefined;}
}
function run(fn:()=>Promise<void>){if(busy||!scope.active)return;busy=true;draw();void fn().catch(e=>message(e instanceof RetrySave?'Salvataggio non avvenuto. Riprovare lo stesso confine.':String(e))).finally(()=>{busy=false;draw();});}
async function adopt(next:LocalAuthority){
 if(!scope.active){await next.close();return;}a=next;input('campaign-id').value=a.ticket.campaignId;
 const select=el<HTMLSelectElement>('stable-player');select.replaceChildren();
 for(const p of a.consolidated.players??[]){const option=document.createElement('option');option.value=p.playerId;option.textContent=p.name+' ('+p.playerId.slice(0,8)+')';select.append(option);}
 message('Consolidato '+a.consolidated.generation+' verificato. Storage persistente: '+(await requestPersistentStorage()?'sì':'non garantito'));
}
function reveal(){
 const p=prepared?.checkpoint.players?.[delivery],c=prepared?.codes[delivery];
 if(!p||!c)throw Error('Nessun codice');
 el('code-name').textContent=p.name;el('personal-code').textContent=c.code;dialog.showModal();
}
button('new-campaign').onclick=()=>run(async()=>{
 const names=el<HTMLTextAreaElement>('names').value.split('\n').map(x=>x.trim()).filter(Boolean);
 prepared=await prepareGame(names);scope.ensure();delivery=0;reveal();
});
function cancelCodes(){prepared=undefined;delivery=0;clearSecret();dialog.close();draw();}
button('code-cancel').onclick=cancelCodes;dialog.addEventListener('cancel',e=>{e.preventDefault();cancelCodes();});
button('code-delivered').onclick=()=>{if(!prepared||!scope.active)return;clearSecret();dialog.close();delivery++;
 if(delivery<prepared.codes.length){reveal();return;}
 const seed:Durable=prepared.checkpoint;prepared=undefined;run(async()=>adopt(await LocalAuthority.open(seed.campaignId,seed)));
};
button('open-campaign').onclick=()=>run(async()=>{
 const id=input('campaign-id').value.trim();
 try{await adopt(await LocalAuthority.open(id));}
 catch(e){if(e instanceof FallbackRequired&&confirm('Ultima copia non valida. Riprendere dal checkpoint precedente '+e.previous.generation+'?'))await adopt(await LocalAuthority.open(id,undefined,e.choice));else throw e;}
});
button('import-backup').onclick=()=>run(async()=>{
 const file=input('backup-file').files?.[0];if(!file)throw Error('Selezionare un backup');
 const json=await file.text();scope.ensure();const preview=await previewBackup(json);scope.ensure();const verified=await import('../saves/persistent.js').then(x=>x.parseDurable(json));if(verified.schema!==4||verified.domain?.version!==DOMAIN_VERSION)throw Error('Backup non compatibile');new SessionMotor(verified.domain.snapshot,crypto.randomUUID());
 if(!confirm('Importare campagna '+preview.campaignId+', generazione '+preview.generation+', '+preview.players+' posti?'))return;
 const replace=confirm('Se la campagna esiste già, autorizzare la sostituzione del consolidato locale? La copia sana verrà conservata.');
 await adopt(await importBackup(json,preview,replace));input('backup-file').value='';
});
button('export-backup').onclick=()=>run(async()=>{if(!a?.active)throw Error('Nessun consolidato');await downloadBackup(a);message('Backup del consolidato consegnato al browser');});
button('start-room').onclick=()=>run(async()=>{
 if(!a?.active)throw Error('Aprire una campagna');
 if(!t)t=await scope.open(async()=>({openEmulator:(await import('../network/firebase-sdk.mjs')).openGame}),'tablet');
 scope.ensure();if(a.consolidated.schema!==4)throw Error('Selezionare una campagna di gioco, non un salvataggio PING');const next=await ManagedSession.open(t,a,()=>{wire?.kick();draw();});if(!scope.active){await next.close();return;}m=next;
 const bridge=m.attachGameplay((snapshot,epoch)=>new SessionMotor(snapshot,epoch),DOMAIN_VERSION);
 wire=new GameplayWire(t,m,bridge,()=>draw());wire.start();
 off();off=t.subscribe('rooms/'+m.code+'/requests',v=>{
  const select=el<HTMLSelectElement>('pending-player'),previous=select.value;select.replaceChildren();
  for(const [uid,r] of Object.entries((v??{}) as Record<string,JoinRequest>)){const o=document.createElement('option');o.value=uid;o.textContent=r.name+' ('+uid.slice(0,8)+')';select.append(o);}select.value=previous;
 },()=>message('Richieste non disponibili'));
 message('Stanza aperta. I telefoni usano il Terminale di gioco e il codice stanza; associare i posti con il codice personale.');
});
button('recover-seat').onclick=()=>run(async()=>{
 const code=input('recovery-code').value.trim();clearSecret();
 if(!m?.active)throw Error('Stanza chiusa');
 await m.recover(el<HTMLSelectElement>('pending-player').value,el<HTMLSelectElement>('stable-player').value,code);message('Posto verificato e associato');
});
button('begin-managed').onclick=()=>run(async()=>{await m?.begin();message('Riallineamento iniziale');});
button('retry-managed').onclick=()=>{m?.availability(document.visibilityState==='visible');m?.session.retry();};

button('terminate-managed').onclick=()=>run(async()=>{await m?.terminate();wire?.close();wire=undefined;off();m=undefined;checkpointId=undefined;message('Sessione terminata. Riprendere dal consolidato.');});
document.addEventListener('visibilitychange',()=>m?.availability(document.visibilityState==='visible'));
document.addEventListener('freeze',()=>m?.availability(false));document.addEventListener('resume',()=>m?.availability(document.visibilityState==='visible'));
function close(){wire?.close();clearSecret();prepared=undefined;off();if(timer!==undefined)clearTimeout(timer);void m?.close();void a?.close();void scope.close();document.querySelectorAll('button').forEach(b=>b.disabled=true);}
window.addEventListener('pagehide',close);window.addEventListener('pageshow',e=>{if(e.persisted||!scope.active)close();});
draw();
