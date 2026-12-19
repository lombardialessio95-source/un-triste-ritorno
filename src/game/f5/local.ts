import {mountPlanetCommunications} from '../../ui/f5/planet-communications.js';
import {createEventAlert} from '../../ui/f5/event-alert.js';
import type {DungeonCamera} from '../../ui/f5/dungeon-iso.js';
import {sceneFor,sceneTitle} from '../../ui/f5/scenes.js';
import {expeditionForm} from '../../ui/f5/expedition-form.js';
import { mountPhone, mountTablet } from '../../ui/f5/index.js';
import type { Choice, PhoneCharacter, Resource, Session, SectorId } from '../../ui/f5/index.js';
import type { Coordinate, Digit, PuzzleKind } from '../f2/index.js';
import type { ID, Specialty } from '../f1/index.js';
import { roles } from '../f1/index.js';
import { setup, specialties, suggest, names, localSettings } from './local-config.js';
import { startLocal, restoreSolo } from './local-session.js';
import { readSoloSave, writeSoloSave } from './solo-save.js';
import type { SoloSave } from './solo-save.js';

const app=document.querySelector<HTMLElement>('#app')!;
const drawEventAlert=createEventAlert();
const isSingle=document.body.dataset.mode==='single';
const soloId='p0';
let soloSlot:SoloSave|null=null,soloBusy=false,soloBlocked=false;
let lastSavedRevision:number|null=null;
const status=document.querySelector<HTMLElement>('#status')!;
type Local=ReturnType<typeof startLocal>;
const portrait={commander:1,firstOfficer:2,engineer:3,communications:4,security:5,medic:6,ensign:7} as const;
const endings={WIN:1,LOSS_FUEL:2,LOSS_HULL:3,LOSS_CREW:4,LOSS_DEBT:5} as const;
let voiceURI='',volume=1,rate=1,sessionIndex=0;
let soloPuzzle:PuzzleKind='memory';
type Audio= {setCuePlaying(value:boolean):void;ingestGuide(turn:number,phase:string):boolean;ingest(value:unknown):boolean;ingestSummary(value:unknown):boolean;enableFromGesture():boolean;
 repeatFromGesture():boolean;requestVoiceFromGesture(action:'activate'|'repeat'|'test'):void;suspend():void;release():void;disable():void;skip():boolean;cancel():void;
 changeEpoch(epoch:string):boolean;voices():readonly SpeechSynthesisVoice[];
 settings(opts:{voiceURI:string;volume:number;rate:number}):void;};
let local:Local|undefined;
let disposeSurface:(()=>void)|undefined, screen:'tablet'|ID='tablet', sector:Digit='1';
let selected:ID|undefined, selection:Coordinate|undefined;
let narrator:Audio|null=null;
document.addEventListener('post27-event-cue-start',()=>narrator?.setCuePlaying(true));
document.addEventListener('post27-event-cue-end',()=>narrator?.setCuePlaying(false));
let publicText='',localCampaignId:string|undefined;
type ContextDraw=(value:unknown,muted?:boolean,skipped?:boolean)=>void;
type ContextController={update(view:unknown,phase:string,id?:string):void;render(draw:ContextDraw):void;skip():void;repeat():void;toggle():void;reset():void};
type ContextModule={createContextController(n:Audio):ContextController;mountContextGuide(host:HTMLElement,opts:{guideUrl:string;onSkip():void;onRepeat():void;onToggle():void}):ContextDraw};
let contextual:ContextModule|undefined,contextController:ContextController|undefined;
const say=(s:string)=>{status.textContent=s;};
const txt=(tag:'p'|'h1'|'h2'|'span'|'strong'|'summary',text:string)=>{
  const x=document.createElement(tag);x.textContent=text;return x;
};
const box=(className:string,...children:Node[])=>{const x=document.createElement('div');x.className=className;x.append(...children);return x;};
const button=(label:string,run:()=>void,disabled=false)=>{
  const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;b.addEventListener('click',run);return b;
};
const field=(label:string,input:HTMLElement)=>{
  const l=document.createElement('label');l.textContent=label;l.append(input);return l;
};
const options=(pairs:readonly (readonly [string,string])[])=>{
  const s=document.createElement('select');
  for(const [id,label] of pairs){const item=document.createElement('option');item.value=id;item.textContent=label;s.append(item);}
  return s;
};
const clear=()=>{disposeSurface?.();disposeSurface=undefined;app.replaceChildren();};
const notice=(label:string)=>{const x=txt('p',label);x.className='local-small';return x;};

function adopt(next:Local){
 local=next;sessionIndex++;narrator?.changeEpoch('local-'+sessionIndex);
 localCampaignId=next.checkpoint()?.snapshot.campaign.id;contextController?.reset();
 publicText='';screen='tablet';sector='1';selection=undefined;selected=undefined;
}
async function soloMenu(){
  clear();
  const panel=box('local-card',txt('h1','Partita singola'),txt('p','Carico il salvataggio su questo dispositivo…'));
  app.append(panel);
  try{soloSlot=await readSoloSave();}
  catch(e){say('Salvataggio non disponibile: '+(e instanceof Error?e.message:'riprova più tardi'));return;}
  panel.replaceChildren(txt('h1','Partita singola'),txt('p','Scegli un personaggio. Se chiudi a metà turno, riparti dall’ultimo turno salvato.'));
  if(soloSlot){
    const snapshot=soloSlot.snapshot;
    panel.append(txt('p','Salvataggio: '+snapshot.campaign.slots[0]?.label+' · turno '+snapshot.campaign.turn+
      (snapshot.campaign.outcome?' · conclusa':'')),button('Riprendi partita singola',()=>{
        try{adopt(restoreSolo(snapshot,'solo-'+crypto.randomUUID()));local!.setSoloPuzzle(soloPuzzle);lastSavedRevision=local!.revision();soloBlocked=false;say('Partita ripresa.');render();}
        catch(e){say('Non posso riprendere il salvataggio. La copia precedente non è stata modificata.');}
    }));
  }
  const role=options(roles.map(k=>[k,names[k]] as const));
  panel.append(field('Personaggio',role),button('Crea partita singola',()=>{
    if(soloSlot&&!window.confirm('Sostituire il salvataggio di Partita singola? La campagna precedente verrà sostituita.'))return;
    const chosen=roles.find(r=>r===role.value);
    if(!chosen)return;
    try{
      const snapshot=startLocal({id:'solo-'+crypto.randomUUID(),baseHp:localSettings.baseHp,
        players:[{id:soloId,name:'Tu'}],assignments:[{id:'s0',holder:soloId,label:names[chosen],role:chosen}]},'memory',
        {solo:true,epoch:'solo-'+crypto.randomUUID(),seed:crypto.getRandomValues(new Uint32Array(1))[0]||1});
      soloPuzzle='memory';adopt(snapshot);lastSavedRevision=null;soloBlocked=false;say('Avvio della campagna…');void saveSoloBoundary();
    }catch{say('Impossibile creare la partita. Il salvataggio precedente non è stato modificato.');}
  }));
}
async function saveSoloBoundary(){
 const game=local,cp=game?.checkpoint();
 if(!game||!cp||lastSavedRevision===game.revision()||soloBusy)return;
 soloBusy=true;app.inert=true;say('Salvataggio in corso…');
 try{
   soloSlot=await writeSoloSave(cp.snapshot,soloSlot?.revision??null);
   lastSavedRevision=game.revision();soloBlocked=false;say(cp.kind==='turn-end'?'Turno salvato.':'Partita salvata.');
 }catch(e){soloBlocked=true;say('Salvataggio non riuscito. '+(e instanceof Error?e.message:''));}
 finally{soloBusy=false;app.inert=false;render();}
}
function menu(n=3) {
  document.body.classList.remove('post16-local-playing');
  if(isSingle){void soloMenu();return;}
  clear();
  const people=options(Array.from({length:10},(_,i)=>[String(i+3),String(i+3)] as const));
  people.value=String(n);people.addEventListener('change',()=>menu(Number(people.value)));
  const roster=Array.from({length:n},(_,i)=>{const element=document.createElement('input');element.value='Giocatore '+(i+1);
    return element;});
  const labels=roster.map((_,i)=>['p'+i,'Giocatore '+(i+1)] as const);
  const held=suggest(n).map((id,i)=>{const input=options(labels);input.value=id;return field(names[roles[i]??'ensign']+(i>=6?' '+(i+1):''),input);});
  const focus=Array.from({length:Math.max(0,n-6)},(_,i)=>{
    const input=options(specialties.map(k=>[k,names[k]] as const));
    return field('Specialità guardiamarina '+(i+1),input);
  });
  const art=document.createElement('img');art.className='local-art';art.src='./assets/cover.svg';art.alt='Copertina di Un triste ritorno';
  const puzzle=options([['memory','Memoria'],['number','Numeri'],['symbols','Simboli'],['logic','Logica']]);
  const go=button('Avvia partita locale',()=>{
    try {
      const sc=setup(n,roster.map(r=>r.value),held.map(x=>x.querySelector('select')!.value),focus.map(x=>x.querySelector('select')!.value as Specialty));
      local=startLocal(sc,puzzle.value as PuzzleKind);sessionIndex++;narrator?.changeEpoch('local-'+sessionIndex);publicText='';screen='tablet';sector='1';selection=undefined;selected=undefined;say('Prova avviata.');render();
    }catch(e){say('Controlla le assegnazioni: '+(e instanceof Error?e.message:'dati non validi'));}
  });
  const config=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Personalizza la prova';
  config.append(summary,field('Numero di giocatori da controllare',people),
    box('local-fields',...roster.map((input,i)=>field('Nome giocatore '+(i+1),input))),
    txt('h2','Assegna i ruoli'),box('local-fields',...held,...focus,field('Tipo di minigioco',puzzle)));
  if(n!==3)config.open=true;
  app.append(box('local-card',txt('h1','Modalità prova'),
    txt('p','Inizia con tre giocatori che controlli tu. Per votare, scegliere una rotta o muovere un personaggio, passa al giocatore interessato.'),go,config,art));
}

function run(work:()=>string|void) {
  if(isSingle&&(soloBusy||soloBlocked))return;
  try { const result=work();say(result??''); }
  catch(e){say('Operazione non eseguita: '+(e instanceof Error?e.message:'dato non valido'));}
  if(isSingle&&local?.checkpoint()&&lastSavedRevision!==local.revision()){void saveSoloBoundary();return;}
  render();
}
const session=():Session=>({state:local?.isPaused()?'paused':'active'});
const artwork=(name:string,alt:string)=>{
  const img=document.createElement('img');img.className='local-art';img.loading='lazy';
  img.src='./assets/'+name+'.svg';img.alt=alt;return img;
};
const audioConfig=()=> {
  const boxEl=document.createElement('details');
  const summary=document.createElement('summary');summary.textContent='Voce e lettura';
  const voices=narrator?.voices()??[];
  const voice=options([['','Voce italiana locale automatica'],...voices.map(v=>[v.voiceURI,v.name] as const)]);
  voice.value=voiceURI;
  const slider=(min:number,max:number,value:number)=>{
    const range=document.createElement('input');range.type='range';range.min=String(min);range.max=String(max);
    range.step='0.1';range.value=String(value);return range;
  };
  const vol=slider(0,1,volume), speed=slider(.5,2,rate);
  const changed=()=>{voiceURI=voice.value;volume=vol.valueAsNumber;rate=speed.valueAsNumber;narrator?.settings({voiceURI,volume,rate});};
  voice.addEventListener('change',changed);vol.addEventListener('input',changed);speed.addEventListener('input',changed);
  boxEl.append(summary,box('local-row',field('Voce',voice),field('Volume',vol),field('Velocità',speed),
    button('Salta frase',()=>narrator?.skip()),button('Ferma la voce',()=>narrator?.cancel())));
  return boxEl;
};
let pendingAutomatic=false;
let lastAutomatic:{game:NonNullable<typeof local>;revision:number;choice:string}|undefined;
function scheduleLocalStep(game:NonNullable<typeof local>){
 const choice=game.automaticStep(),revision=game.revision();
 if(screen!=='tablet'&&!isSingle||document.visibilityState==='hidden'||pendingAutomatic||soloBlocked||game.isPaused()||!choice||
    lastAutomatic?.game===game&&lastAutomatic.revision===revision&&lastAutomatic.choice===choice)return;
 pendingAutomatic=true;
 queueMicrotask(()=>{
  pendingAutomatic=false;
  if(local!==game||screen!=='tablet'&&!isSingle||document.visibilityState==='hidden'||soloBlocked||game.isPaused()||game.revision()!==revision)return;
  lastAutomatic={game,revision,choice};
  run(()=>game.boardAction(choice));
 });
}
const localPlanetRadio=mountPlanetCommunications();
const localCamera:DungeonCamera={zoom:1};
let cameraToken='';
function render() {
  if(!local)return menu();
  const game=local;
  document.body.classList.add('post16-local-playing');
  clear();
  if(isSingle&&soloBlocked){
    app.append(box('local-card',txt('h2','Partita non salvata'),
      txt('p','Puoi riprovare senza perdere questo turno, oppure tornare all’ultimo salvataggio.'),
      button('Riprova il salvataggio',()=>void saveSoloBoundary()),button('Torna al salvataggio precedente',()=>{
        if(window.confirm('Scartare i progressi che non sono stati salvati?')){local=undefined;soloBlocked=false;menu();}
      })));
    return;
  }
  const pub=game.publicView(sector), isTablet=screen==='tablet'||isSingle;
  const localDungeon=game.publicDungeon();
  const aboard=pub.phase==='encounter'&&localDungeon.rooms.some(r=>r.visibility==='known'&&r.occupants?.length);
  const danger=aboard&&localDungeon.rooms.some(r=>r.visibility==='known'&&r.occupants?.length&&r.enemies?.length);
  const scene=sceneFor(pub.phase,pub.destination,aboard,danger,localDungeon.rooms.length>0,!!(isSingle&&game.personalView(soloId)?.challenges.length));
  app.dataset.scene=scene;
  const comm=game.planetCommunications();
  localPlanetRadio.update(comm);app.append(localPlanetRadio.element);
  if(pub.phase!=='navigation')selection=undefined;
  scheduleLocalStep(game);
  const picker=options([['tablet','Plancia comune'],...game.roster().map(p=>[p.id,p.name] as const)]);
  picker.id='trial-view';
  picker.value=screen;
  picker.addEventListener('change',()=>{screen=picker.value;selected=undefined;publicText='';if(screen!=='tablet')narrator?.disable();say('');render();document.getElementById('trial-view')?.focus();});
  const toolbar=box('local-row local-toolbar',...(isSingle?[]:[field('Gioca come',picker)]),
    button(game.isPaused()?'Riprendi':'Pausa',()=>run(()=>{
      if(game.isPaused()){game.setPaused(false);narrator?.release();}
      else {game.setPaused(true);narrator?.suspend();}
    })),button(isSingle?'Torna al menu della partita singola':'Ricomincia la prova',()=>{
      if(isSingle?!game.checkpoint()&&!window.confirm('Tornare al menu? Ripartirai dall’ultimo turno salvato.'):
        !window.confirm('Chiudere questa prova e ricominciare? I progressi della prova andranno persi.'))return;
      narrator?.cancel();local=undefined;publicText='';say('');menu();
    }));
  if(isTablet)toolbar.append(button('Prova voce',()=>narrator?.requestVoiceFromGesture('test'),!narrator),
    button('Attiva voce italiana locale',()=>narrator?.requestVoiceFromGesture('activate'),!narrator),
    button('Riascolta',()=>narrator?.requestVoiceFromGesture('repeat'),!narrator));
  const surface=box('local-panes local-surface');
  const controls=box('local-panes local-controls');
  app.append(toolbar,surface,controls);
  if(isTablet)surface.append(txt('h2',sceneTitle[scene]));
  if(isTablet) {
    toolbar.after(audioConfig());
    const final=game.terminalView();
    if(final){
      const result=final.outcome==='victory'?'Vittoria · Ritorno alla Terra':'Sconfitta · Il viaggio finisce qui';
      const panel=box('local-card',txt('h1',result),artwork('outro-'+endings[final.ending],'Conclusione della campagna'),
        txt('p','Turni raggiunti: '+final.turn));
      if(final.traitor){
        const p=final.traitor;
        panel.append(txt('p','Obiettivo riservato ora rivelato: '+game.playerName(p.player)+' · '+p.objective+
          ' · '+(p.achieved===null?'da decidere':p.achieved?'conseguito':'non conseguito')));
      }
      controls.append(panel,button('Nuova partita',()=>{
        if(window.confirm('Chiudere questa partita locale e tornare alla preparazione?')){narrator?.cancel();local=undefined;menu();}
      }));
      narrator?.ingest({scope:'public',confirmed:true,epoch:'local-'+sessionIndex,occurrence:'final',key:final.ending,line:0,phase:'public',args:{}});
      if(publicText)controls.append(txt('p',publicText));
      return;
    }
    if(pub.phase==='boundary'&&pub.turn===1&&!pub.journal.length&&!game.isPaused()){
      controls.append(artwork('intro-1','Introduzione della campagna'));
      narrator?.ingest({scope:'public',confirmed:true,epoch:'local-'+sessionIndex,occurrence:'opening',key:'OPEN',line:0,phase:'public',args:{}});
      if(publicText)controls.append(txt('p',publicText));
    }

    if(!game.isPaused()&&!(pub.phase==='boundary'&&pub.turn===1&&!pub.journal.length)){
      const rooms=game.publicDungeon().rooms;
      const landed=rooms.some(r=>r.visibility==='known'&&r.occupants?.length);
      const fight=rooms.some(r=>r.visibility==='known'&&r.occupants?.length&&r.enemies?.length);
      if(!game.narration()&&!game.narrationSummary())narrator?.ingestGuide(pub.turn,pub.phase==='encounter'&&landed?(fight?'combat':'expedition'):pub.phase);
      if(comm==='interrupted')narrator?.ingestGuide(pub.turn,'communicationsLost');
      if(publicText)controls.append(txt('p',publicText));
    }
    const card=game.publicEncounter();
    const boardArea=box('local-board');boardArea.hidden=aboard;surface.append(boardArea);
    const mounted=mountTablet(boardArea);disposeSurface=mounted.dispose;
    const ships:readonly Resource[]=[{label:'Scafo',value:pub.ship.hull+' / 100',icon:'hull'},{label:'Carburante',value:String(pub.ship.fuel),icon:'fuel'},
      {label:'Materiali',value:String(pub.ship.materials),icon:'materials'},{label:'Scorte mediche',value:String(pub.ship.medical),icon:'medical'}];
    mounted.update({view:'board',title:pub.outcome?'Esito: '+(pub.outcome==='victory'?'vittoria':'sconfitta'):'Turno '+pub.turn,
      phase:game.phaseLabel(),session:session(),resources:ships,showGalaxy:['boundary','navigation'].includes(pub.phase),galaxy:{sector:Number(sector) as SectorId,cells:pub.map,...(selection?{selected:selection}:{})},
      messages:game.publicMessages(),choices:card?.automaticEvent?game.boardChoices().filter(c=>c.id!=='step'):game.boardChoices()},{
      onSector:s=>{sector=String(s) as Digit;render();},
      onCoordinate:pub.phase!=='navigation'?undefined:id=>run(()=>{selection=id as Coordinate;return 'Destinazione selezionata: '+id+'. '+(isSingle?'Confermala dalla plancia.':'Confermala dal terminale autorizzato.');}),
      onChoice:id=>run(()=>game.boardAction(id))});
    if(isSingle&&pub.phase==='navigation'&&game.canPropose(soloId)){
      const target=selection;
      if(target&&pub.map.some(c=>c.id===target&&c.selectable))surface.append(button('Conferma salto',()=>run(()=>game.propose(soloId,target)),game.isPaused()));
    }
    const admin=game.administration();
    if(!isSingle&&admin&&!game.isPaused()){
      const panel=box('local-card',txt('h2','Amministrazione equipaggio'));
      if(admin.pending){
        const change=admin.pending.change;
        const text=change.kind==='definitiveControl'?change.transfers.map(x=>
          (admin.slots.find(y=>y.id===x.slot)?.label??x.slot)+' → '+game.playerName(x.holder)).join('; '):
          'Assenze: '+(change.absent.map(game.playerName).join(', ')||'nessuna')+
          (change.transfers.length?'; deleghe: '+change.transfers.map(x=>(admin.slots.find(y=>y.id===x.slot)?.label??x.slot)+' → '+game.playerName(x.controller)).join('; '):'');
        panel.append(txt('p','Proposta in votazione: '+text));
      } else {
        const slot=options([['','Nessun trasferimento'],...admin.slots.filter(x=>x.role!=='commander').map(x=>[x.id,x.label] as const)]);
        const person=options(admin.players.map(x=>[x.id,x.name] as const));
        const contested=document.createElement('input');contested.type='checkbox';
        const presence=admin.players.map(p=>{const x=document.createElement('input');x.type='checkbox';x.value=p.id;x.checked=p.absent;
          panel.append(field('Assenza volontaria · '+p.name,x));return x;});
        panel.append(box('local-fields',field('Posto da trasferire',slot),field('Nuovo controllante',person),field('Proposta contestata',contested)),
          box('local-row',button('Conferma assenze e deleghe temporanee',()=>run(()=>{
            const slots=admin.slots.filter(x=>x.controller!==x.holder&&x.id!==slot.value&&presence.some(p=>p.value===x.holder&&p.checked)&&
              !presence.some(p=>p.value===x.controller&&p.checked));
            return game.administer({kind:'temporaryControl',absent:presence.filter(x=>x.checked).map(x=>x.value),transfers:[
              ...slots.map(x=>({slot:x.id,controller:x.controller})),...(slot.value?[{slot:slot.value,controller:person.value}]:[])]},contested.checked);
          })),button('Trasferisci definitivamente il posto',()=>run(()=>slot.value?
            game.administer({kind:'definitiveControl',transfers:[{slot:slot.value,holder:person.value}]},contested.checked):'Seleziona il posto da trasferire.'))));
      }
      controls.append(panel);
    }
    const extra=localDungeon;
    if(aboard){
      const map=box('local-map');surface.append(map);
      const token=sessionIndex+':'+pub.turn;if(cameraToken!==token){cameraToken=token;Object.assign(localCamera,{x:undefined,y:undefined,zoom:1});}
      const dungeon=mountTablet(map,localCamera);const old=disposeSurface;disposeSurface=()=>{old?.();dungeon.dispose();};
      dungeon.update({view:'dungeon',title:'Mappa esplorata',rooms:extra.rooms,paths:extra.paths,theme:game.dungeonTheme()??undefined},{});
      const info=document.createElement('details');
      info.append(txt('summary','Risorse e registro'),txt('p',ships.map(r=>r.label+' '+r.value).join(' · ')));
      for(const entry of game.publicMessages().slice(-10))info.append(txt('p',entry.title+': '+entry.text));
      surface.append(info);
      for(const decision of game.boardChoices())surface.append(button(decision.label,()=>run(()=>game.boardAction(decision.id)),game.isPaused()));

    }
    if(card){
      const eventPanel=document.createElement('section');
      eventPanel.setAttribute('aria-label',card.title);
      eventPanel.append(txt('h2',card.title));
      if(card.intro)eventPanel.append(txt('p',card.intro));
      if(card.instruction&&!isSingle)eventPanel.append(txt('p',card.instruction));
      if(card.consequence)eventPanel.append(txt('p',card.consequence));
      if(drawEventAlert(eventPanel,card.automaticEvent,sessionIndex+':'+pub.turn,card.automaticReport)){
        const proceed=game.boardChoices().find(c=>c.id==='step');
        if(proceed){const ok=button('OK',()=>run(()=>game.boardAction(proceed.id)),game.isPaused()||!!proceed.disabled);ok.classList.add('event-alert-ok');eventPanel.append(ok);}
      }
      controls.append(eventPanel);
    }
    const sound=game.narration();
    if(sound){
      const img=document.createElement('img');img.className='local-art';img.alt='Illustrazione pubblica dell’evento';
      img.src='./assets/event-'+sound.key.toLowerCase()+'.svg';
      controls.append(img);
      if(!game.isPaused()){
        narrator?.ingest({...sound,epoch:'local-'+sessionIndex});
        const summary=game.narrationSummary();
        if(summary)narrator?.ingestSummary({...summary,epoch:'local-'+sessionIndex});
      }
      if(publicText)controls.append(txt('p',publicText));
    }
    if(contextual&&contextController&&!game.isPaused()){
      const guide=contextController, host=box('local-card');
      host.setAttribute('aria-label','Spiegazione del narratore');
      const cue=aboard?(danger?'combat':comm==='interrupted'?'communicationsLost':'expedition'):pub.phase;
      guide.update({turn:pub.turn,encounter:isSingle&&card?{...card,instruction:card.instruction?'Le scelte disponibili sono nei comandi di questa schermata.':null}:card},cue,localCampaignId??('trial-'+sessionIndex));
      const draw=contextual.mountContextGuide(host,{guideUrl:'./guida/index.html',
        onSkip:()=>{guide.skip();guide.render(draw);},onRepeat:()=>{guide.repeat();guide.render(draw);},onToggle:()=>{guide.toggle();guide.render(draw);}});
      guide.render(draw); controls.append(host);
    }
  }
  if(!isTablet||isSingle){
    const player=isSingle?soloId:screen;
    const data=game.personalView(player);
    const units=data?.slots??[];
    const slot=units.find(s=>s.id===selected)??units[0];
    const person:PhoneCharacter|undefined=slot?{id:slot.id,name:slot.label,role:names[slot.role],portrait:portrait[slot.role],
      stats:[{label:'PV',value:slot.hp+' / '+slot.maxHp},{label:'Stato',value:slot.life==='active'?'Operativo':'Inattivo'}],
      equipment:slot.equipment.map(game.equipmentLabel)}:undefined;
    const actionList:readonly Choice[]=game.phoneChoices(player,slot?.id,selection).filter(x=>!isSingle||x.id!=='propose');
    if(isSingle&&actionList.some(c=>c.id.startsWith('decrypt:'))){
      const puzzle=options([['memory','Memoria'],['number','Numeri'],['symbols','Simboli'],['logic','Logica']]);
      puzzle.value=soloPuzzle;puzzle.addEventListener('change',()=>{soloPuzzle=puzzle.value as PuzzleKind;game.setSoloPuzzle(soloPuzzle);});
      controls.append(field('Tipo di minigioco',puzzle));
    }
    const privateSurface=isSingle?box('local-card'):surface;
    if(isSingle)surface.append(privateSurface);
    const mounted=mountPhone(privateSurface);const previous=disposeSurface;disposeSurface=()=>{previous?.();mounted.dispose();};
    mounted.update({view:'terminal',title:isSingle?'Il tuo personaggio':'Terminale di '+game.playerName(player),session:session(),
      characters:units.map(x=>({id:x.id,name:x.label,role:names[x.role]})),
      ...(person?{selected:person}:{}),actions:actionList,messages:game.personalMessages(player)}, {
      onCharacter:id=>{selected=id;render();},
      onAction:id=>run(()=>game.phoneAction(player,slot?.id,id,selection)),
    });
    const dispatch=game.dispatchOptions(player);
    if(dispatch)surface.prepend(expeditionForm(dispatch,!game.isPaused(),new Map(),(slots,medical)=>run(()=>game.dispatch(player,slots,medical)),isSingle,'Invia e sbarca'));
    for(const challenge of data?.challenges??[]){
      const panel=box('local-card',txt('h2','Decifrazione'));
      const value=challenge.puzzle;
      if(challenge.remainingMs!==undefined)panel.append(txt('p','Tempo utile residuo: '+Math.ceil(challenge.remainingMs/1000)+' s'));
      if('sequence' in value)panel.append(txt('p',value.sequence?.join(' ')??''));
      if(value.prefix)panel.append(txt('p','Differenza costante: '+value.prefix.join(', ')+', …'));
      if(value.before)panel.append(txt('p',value.before.map(x=>x.join(' precede ')).join('; ')));
      if(challenge.stage==='reveal')panel.append(button('Pronto a rispondere',()=>run(()=>game.hide(challenge.clue)),game.isPaused()));
      else {
        const answer=document.createElement('input');
        panel.append(field('Risposta (simboli o lettere separati da spazi)',answer),
          button('Conferma risposta',()=>run(()=>game.answer(player,challenge.clue,value.kind==='number'
            ?Number(answer.value):answer.value.trim().split(/\s+/))),game.isPaused()));
      }
      controls.append(panel);
    }
  }
  if(game.isPaused())controls.prepend(notice('In pausa: nessuna risoluzione avanza.'));
}
interface AudioModule {
  Narrator:new(o:{device:'tablet';epoch:string;port:unknown;render:(s:string)=>void;status:(s:string)=>void})=>NonNullable<typeof narrator>;
  browserAdapter():unknown;
}
void import(new URL('../../local-game/audio/narrator.mjs',import.meta.url).href).then((m:AudioModule)=>{
  narrator=new m.Narrator({device:'tablet',epoch:'local-'+sessionIndex,port:m.browserAdapter(),render:s=>{publicText=s;},status:say});
  void import(new URL('../../local-game/audio/contextual-guide.mjs',import.meta.url).href).then((guide:ContextModule)=>{if(!narrator)return;contextual=guide;contextController=guide.createContextController(narrator);if(local&&screen==='tablet')render();}).catch(()=>{});
  if(local&&screen==='tablet')render();
}).catch(()=>{ /* Text projection remains available if speech module fails. */ });
menu();

if(isSingle&&'serviceWorker' in navigator){
 const line=document.querySelector<HTMLElement>('#offline-state')!;
 line.textContent='Preparo il gioco per il prossimo avvio senza connessione…';
 void navigator.serviceWorker.register('./solo-sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{
   line.textContent='Disponibile senza connessione. Per riaprire offline, salva nei preferiti questo indirizzo.';
 }).catch(()=>{line.textContent='Preparazione offline non riuscita. Il salvataggio resta su questo dispositivo.';});
}
