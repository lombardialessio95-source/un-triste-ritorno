import { mountPhone, mountTablet } from '../../ui/f5/index.js';
import type { Choice, PhoneCharacter, Resource, Session, SectorId } from '../../ui/f5/index.js';
import type { Coordinate, Digit, PuzzleKind } from '../f2/index.js';
import type { ID, Specialty } from '../f1/index.js';
import { roles } from '../f1/index.js';
import { setup, specialties, suggest, names, localSettings } from './local-config.js';
import { startLocal, restoreSolo, restoreLocal } from './local-session.js';
import { readSoloSave, writeSoloSave } from './solo-save.js';
import type { SoloSave } from './solo-save.js';

import * as demoSave from './demo-save.js';
import {mountDemoLink} from './demo-host.js';

const isDemo=document.body.dataset.mode==='demo';
const app=document.querySelector<HTMLElement>('#app')!;
const isSingle=document.body.dataset.mode==='single';
const soloId='p0';
let soloSlot:SoloSave|null=null,soloBusy=false,soloBlocked=false;
let demoPlayer='p0';
const demoLink=isDemo?mountDemoLink(document.querySelector<HTMLElement>('#demo-link')!,()=>{if(local)render();},demoCommand):null;
let lastSavedRevision:number|null=null;
const status=document.querySelector<HTMLElement>('#status')!;
type Local=ReturnType<typeof startLocal>;
const portrait={commander:1,firstOfficer:2,engineer:3,communications:4,security:5,medic:6,ensign:7} as const;
const themeAsset={base:1,caves:2,ruins:3,lab:4,wreck:5} as const;
const endings={WIN:1,LOSS_FUEL:2,LOSS_HULL:3,LOSS_CREW:4,LOSS_DEBT:5} as const;
let voiceURI='',volume=1,rate=1,sessionIndex=0;
let soloPuzzle:PuzzleKind='memory';
type Audio= {ingest(value:unknown):boolean;ingestSummary(value:unknown):boolean;enableFromGesture():boolean;
 repeatFromGesture():boolean;requestVoiceFromGesture(action:'activate'|'repeat'|'test'):void;suspend():void;release():void;disable():void;skip():boolean;cancel():void;
 changeEpoch(epoch:string):boolean;voices():readonly SpeechSynthesisVoice[];
 settings(opts:{voiceURI:string;volume:number;rate:number}):void;};
let local:Local|undefined;
let disposeSurface:(()=>void)|undefined, screen:'tablet'|ID='tablet', sector:Digit='1';
let selected:ID|undefined, selection:Coordinate|undefined;
let narrator:Audio|null=null;
let publicText='';
const say=(s:string)=>{status.textContent=s;};
const txt=(tag:'p'|'h1'|'h2'|'span'|'strong',text:string)=>{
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
 publicText='';screen='tablet';sector='1';selection=undefined;selected=undefined;
}
async function demoMenu(){
 clear();
 try{soloSlot=await demoSave.readSoloSave();}catch{say('Impossibile leggere il salvataggio Demo. Non verrà sovrascritto.');return;}
 const panel=box('local-card',txt('h1','Demo completa'),txt('p','Un solo giocatore reale. I compagni sono simulati: puoi fare le loro scelte sul tablet. Il telefono controlla il posto assegnato.'));
 if(soloSlot)panel.append(txt('p','Demo salvata · turno '+soloSlot.snapshot.campaign.turn),button('Riprendi la Demo',()=>{
   try{adopt(restoreLocal(soloSlot!.snapshot,'demo-'+crypto.randomUUID()));lastSavedRevision=local!.revision();soloBlocked=false;render();}
   catch{say('Impossibile riprendere la Demo. Il salvataggio non è stato modificato.');}
 }));
 panel.append(button('Inizia una nuova Demo',()=>{
  if(soloSlot&&!window.confirm('Sostituire soltanto il salvataggio Demo?'))return;
  try{
   const cfg=setup(3,['Tu','Compagno A','Compagno B'],suggest(3),[]);
   adopt(startLocal({...cfg,id:'demo-'+crypto.randomUUID()},'memory',{epoch:'demo-'+crypto.randomUUID(),
    seed:crypto.getRandomValues(new Uint32Array(1))[0]||1}));
   lastSavedRevision=null;soloBlocked=false;demoPlayer='p0';void saveSoloBoundary();
  }catch{say('Impossibile avviare la Demo.');}
 }));
 app.append(panel);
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
   soloSlot=await (isDemo?demoSave.writeSoloSave:writeSoloSave)(cp.snapshot,soloSlot?.revision??null);
   lastSavedRevision=game.revision();soloBlocked=false;say(cp.kind==='turn-end'?'Turno salvato.':'Partita salvata.');
 }catch(e){soloBlocked=true;say('Salvataggio non riuscito. '+(e instanceof Error?e.message:''));}
 finally{soloBusy=false;app.inert=false;render();}
}
function menu(n=3) {
  if(isDemo){void demoMenu();return;}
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
  if((isSingle||isDemo)&&(soloBusy||soloBlocked))return;
  try { const result=work();say(result??''); }
  catch(e){say('Operazione non eseguita: '+(e instanceof Error?e.message:'dato non valido'));}
  if((isSingle||isDemo)&&local?.checkpoint()&&lastSavedRevision!==local.revision()){void saveSoloBoundary();return;}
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
function render() {
  if(!local)return menu();
  const game=local;
  clear();
  if((isSingle||isDemo)&&soloBlocked){
    app.append(box('local-card',txt('h2','Partita non salvata'),
      txt('p','Puoi riprovare senza perdere questo turno, oppure tornare all’ultimo salvataggio.'),
      button('Riprova il salvataggio',()=>void saveSoloBoundary()),button('Torna al salvataggio precedente',()=>{
        if(window.confirm('Scartare i progressi che non sono stati salvati?')){local=undefined;soloBlocked=false;menu();}
      })));
    return;
  }
  const pub=game.publicView(sector), isTablet=screen==='tablet'||isSingle;
  const picker=options([['tablet','Plancia comune'],...game.roster().map(p=>[p.id,p.name] as const)]);
  picker.id='trial-view';
  picker.value=screen;
  picker.addEventListener('change',()=>{screen=picker.value;selected=undefined;publicText='';if(screen!=='tablet')narrator?.disable();say('');render();document.getElementById('trial-view')?.focus();});
  const toolbar=box('local-row',...(isSingle?[]:[field('Gioca come',picker)]),
    button(game.isPaused()?'Riprendi':'Pausa',()=>run(()=>{
      if(game.isPaused()){game.setPaused(false);narrator?.release();}
      else {game.setPaused(true);narrator?.suspend();}
    })),button(isDemo?'Torna al menu Demo':isSingle?'Torna al menu della partita singola':'Ricomincia la prova',()=>{
      if((isSingle||isDemo)?!game.checkpoint()&&!window.confirm('Tornare al menu? Ripartirai dall’ultimo turno salvato.'):
        !window.confirm('Chiudere questa prova e ricominciare? I progressi della prova andranno persi.'))return;
      narrator?.cancel();local=undefined;demoLink?.send({closed:true});publicText='';say('');menu();
    }));
  if(isTablet)toolbar.append(button('Prova voce',()=>narrator?.requestVoiceFromGesture('test'),!narrator),
    button('Attiva voce italiana locale',()=>narrator?.requestVoiceFromGesture('activate'),!narrator),
    button('Riascolta',()=>narrator?.requestVoiceFromGesture('repeat'),!narrator));
  const surface=box('local-panes');
  const controls=box('local-panes');
  app.append(toolbar,surface,controls);
  if(isDemo){
    const player=options(game.roster().map(x=>[x.id,x.name] as const));player.value=demoPlayer;
    player.onchange=()=>{demoPlayer=player.value;render();};
    toolbar.append(field('Giocatore sul telefono',player));
    const moves=game.roster().filter(x=>x.id!==demoPlayer).flatMap(x=>{
     const slots=game.personalView(x.id)?.slots??[];
     const contexts=[undefined,...slots.map(y=>y.id)];
     return contexts.flatMap(slot=>game.phoneChoices(x.id,slot).filter(c=>!c.disabled&&
       (c.id==='request:no'||c.id==='defend'||c.id.startsWith('crewVote:')&&c.id.endsWith(':approve')))
       .map(c=>({player:x.id,slot,id:c.id})));
    });
    if(moves.length&&!game.isPaused())toolbar.append(button('Simula scelte mancanti',()=>run(()=>{
      for(const m of moves){
       if(game.phoneChoices(m.player,m.slot).some(x=>x.id===m.id&&!x.disabled))game.phoneAction(m.player,m.slot,m.id);
      }
    })));
    if(game.puzzleClockActive()&&!game.isPaused())
      toolbar.append(button('Fai avanzare il timer di 1 secondo',()=>run(()=>game.advancePuzzleClock(1000))));
    projectDemo(game,pub.phase);
  }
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
    if(game.autoAvailable()&&!game.isPaused())toolbar.append(button('Avanza passaggi automatici',()=>run(()=>game.continueAutomatic())));
    const mounted=mountTablet(surface);disposeSurface=mounted.dispose;
    const ships:readonly Resource[]=[{label:'Scafo',value:pub.ship.hull+' / 100',icon:'hull'},{label:'Carburante',value:String(pub.ship.fuel),icon:'fuel'},
      {label:'Materiali',value:String(pub.ship.materials),icon:'materials'},{label:'Scorte mediche',value:String(pub.ship.medical),icon:'medical'}];
    mounted.update({view:'board',title:pub.outcome?'Esito: '+(pub.outcome==='victory'?'vittoria':'sconfitta'):'Turno '+pub.turn,
      phase:game.phaseLabel(),session:session(),resources:ships,showGalaxy:['boundary','navigation'].includes(pub.phase),galaxy:{sector:Number(sector) as SectorId,cells:pub.map,...(selection?{selected:selection}:{})},
      messages:game.publicMessages(),choices:game.boardChoices()},{
      onSector:s=>{sector=String(s) as Digit;render();},
      onCoordinate:id=>run(()=>{selection=id as Coordinate;return 'Destinazione selezionata: '+id+'. '+(isSingle?'Confermala nelle azioni del personaggio.':'Confermala dal terminale autorizzato.');}),
      onChoice:id=>run(()=>game.boardAction(id))});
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
    const extra=game.publicDungeon();
    if(extra.length){
      const dungeon=mountTablet(controls);const old=disposeSurface;disposeSurface=()=>{old?.();dungeon.dispose();};
      dungeon.update({view:'dungeon',title:'Mappa esplorata',rooms:extra},{});
      const theme=game.dungeonTheme();if(theme)controls.append(artwork('dungeon-'+themeAsset[theme],'Ambiente della spedizione'));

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
  }
  if(!isTablet||isSingle){
    const player=isSingle?soloId:screen;
    const data=game.personalView(player);
    const units=data?.slots??[];
    const slot=units.find(s=>s.id===selected)??units[0];
    const person:PhoneCharacter|undefined=slot?{id:slot.id,name:slot.label,role:names[slot.role],portrait:portrait[slot.role],
      stats:[{label:'PV',value:slot.hp+' / '+slot.maxHp},{label:'Stato',value:slot.life==='active'?'Operativo':'Inattivo'}],
      equipment:[...slot.equipment]}:undefined;
    const actionList:readonly Choice[]=game.phoneChoices(player,slot?.id,selection);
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
    if(pub.phase==='navigation'&&!game.isPaused()){
      const route=document.createElement('input');route.value=selection??'';route.inputMode='numeric';route.maxLength=3;
      controls.append(box('local-row',field('Coordinata proposta',route),button('Proponi rotta',()=>run(()=>game.propose(player,route.value)))));
    }
    const dispatch=game.dispatchOptions(player);
    if(dispatch&&dispatch.slots.length&&!game.isPaused()){
      const panel=box('local-card',txt('h2','Componi la spedizione'));
      const roster=dispatch.slots.map(s=>{const input=document.createElement('input');input.type='checkbox';input.value=s.id;input.checked=isSingle;
        panel.append(field(s.label,input));return input;});
      const medical=document.createElement('input');medical.type='number';medical.min='0';medical.max=String(dispatch.medical);medical.value='0';
      panel.append(field('Scorte mediche',medical),button('Invia squadra scelta',()=>run(()=>game.dispatch(player,
        roster.filter(x=>x.checked).map(x=>x.value),medical.valueAsNumber))));
      controls.append(panel);
    }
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
function projectDemo(game:Local,phase:string){
 if(!demoLink?.connected)return;
 const data=game.personalView(demoPlayer),slots=data?.slots??[];
 const units=slots.map(x=>({id:x.id,name:x.label,role:names[x.role],portrait:portrait[x.role],
  stats:[{label:'PV',value:x.hp+' / '+x.maxHp},{label:'Stato',value:x.life}],equipment:x.equipment}));
 demoLink.send({view:{revision:game.revision(),phase,paused:game.isPaused(),player:demoPlayer,name:game.playerName(demoPlayer),
  coordinate:selection,units,choices:Object.fromEntries([undefined,...slots.map(x=>x.id)].map(x=>[x??'',game.phoneChoices(demoPlayer,x,selection)])),
  messages:game.personalMessages(demoPlayer),dispatch:game.dispatchOptions(demoPlayer),challenges:data?.challenges??[]}});
}
function demoCommand(value:unknown){
 const game=local;
 if(!game||!value||typeof value!=='object'||soloBusy||soloBlocked)return;
 const x=value as {kind?:string;player?:string;id?:string;slot?:string;revision?:number;slots?:string[];medical?:number;value?:unknown};
 const player=demoPlayer, personal=game.personalView(player);
 if(x.player!==player||x.revision!==game.revision()||game.isPaused()||
    x.slot!==undefined&&!personal?.slots.some(s=>s.id===x.slot)){
   demoLink?.send({info:'La scelta è cambiata. Controlla il telefono e riprova.'});render();return;
 }
 switch(x.kind){
  case 'choice':if(typeof x.id==='string'&&game.phoneChoices(player,x.slot,selection).some(c=>c.id===x.id&&!c.disabled))
    run(()=>game.phoneAction(player,x.slot,x.id!,selection));break;
  case 'route':if(typeof x.id==='string'&&/^[1-9]{3}$/.test(x.id))run(()=>game.propose(player,x.id!));break;
  case 'dispatch':{
   const d=game.dispatchOptions(player),slots=x.slots,m=x.medical;
   if(d&&Array.isArray(slots)&&slots.length>0&&slots.length<=4&&new Set(slots).size===slots.length&&
      slots.every(s=>d.slots.some(y=>y.id===s))&&typeof m==='number'&&Number.isSafeInteger(m)&&m>=0&&m<=d.medical)
      run(()=>game.dispatch(player,slots,m));break;
  }
  case 'hide':if(personal?.challenges.some(c=>c.clue===x.id&&c.stage==='reveal'))run(()=>game.hide(x.id!));break;
  case 'answer':if(personal?.challenges.some(c=>c.clue===x.id&&c.stage==='answer'))run(()=>game.answer(player,x.id!,x.value));break;
 }
 demoLink?.send({info:status.textContent||'Scelta ricevuta.'});
}
interface AudioModule {
  Narrator:new(o:{device:'tablet';epoch:string;port:unknown;render:(s:string)=>void;status:(s:string)=>void})=>NonNullable<typeof narrator>;
  browserAdapter():unknown;
}
void import(new URL('../../local-game/audio/narrator.mjs',import.meta.url).href).then((m:AudioModule)=>{
  narrator=new m.Narrator({device:'tablet',epoch:'local-'+sessionIndex,port:m.browserAdapter(),render:s=>{publicText=s;},status:say});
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
