import { mountPhone, mountTablet } from '../../ui/f5/index.js';
import type { Choice, PhoneCharacter, Session, SectorId } from '../../ui/f5/index.js';
import type { Coordinate, Digit, PuzzleKind } from '../f2/index.js';
import type { ID, Specialty } from '../f1/index.js';
import { roles } from '../f1/index.js';
import { setup, specialties, suggest, names } from './local-config.js';
import { startLocal } from './local-session.js';

const app=document.querySelector<HTMLElement>('#app')!;
const status=document.querySelector<HTMLElement>('#status')!;
type Local=ReturnType<typeof startLocal>;
let local:Local|undefined;
let disposeSurface:(()=>void)|undefined, screen:'tablet'|ID='tablet', sector:Digit='1';
let selected:ID|undefined, selection:Coordinate|undefined;
let narrator:{ingest(value:unknown):boolean;enableFromGesture():boolean;repeatFromGesture():boolean;suspend():void;release():void;disable():void}|null=null;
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

function menu(n=3) {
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
      local=startLocal(sc,puzzle.value as PuzzleKind);screen='tablet';selection=undefined;selected=undefined;say('Campagna creata.');render();
    }catch(e){say('Controlla le assegnazioni: '+(e instanceof Error?e.message:'dati non validi'));}
  });
  app.append(box('local-card',txt('h1','Prepara la campagna'),art,field('Numero di giocatori',people),
    box('local-fields',...roster.map((input,i)=>field('Nome giocatore '+(i+1),input))),
    txt('h2','Assegna i posti'),box('local-fields',...held,...focus,field('Tipo minigioco per la prova',puzzle)),go));
}

function run(work:()=>string|void) {
  try { const result=work();say(result??''); }
  catch(e){say('Operazione non eseguita: '+(e instanceof Error?e.message:'dato non valido'));}
  render();
}
const session=():Session=>({state:local?.isPaused()?'paused':'active'});
function render() {
  if(!local)return menu();
  const game=local;
  clear();
  const pub=game.publicView(sector), isTablet=screen==='tablet';
  const picker=options([['tablet','Plancia tablet'],...game.roster().map(p=>[p.id,'Telefono · '+p.name] as const)]);
  picker.value=screen;
  picker.addEventListener('change',()=>{screen=picker.value;selected=undefined;publicText='';if(screen!=='tablet')narrator?.disable();say('');render();});
  const toolbar=box('local-row',field('Superficie locale',picker),
    button(game.isPaused()?'Riprendi':'Pausa',()=>run(()=>{
      if(game.isPaused()){game.setPaused(false);narrator?.release();}
      else {game.setPaused(true);narrator?.suspend();}
    })));
  if(isTablet)toolbar.append(button('Attiva voce italiana locale',()=>{if(!narrator?.enableFromGesture())say('Voce italiana locale non disponibile. Resta il testo.');}),
    button('Riascolta',()=>{narrator?.repeatFromGesture();}));
  const surface=box('local-panes');
  const controls=box('local-panes');
  app.append(toolbar,surface,controls);
  if(isTablet) {
    const mounted=mountTablet(surface);disposeSurface=mounted.dispose;
    const ships=[{label:'Scafo',value:pub.ship.hull+' / 100'},{label:'Carburante',value:String(pub.ship.fuel)},
      {label:'Materiali',value:String(pub.ship.materials)},{label:'Scorte mediche',value:String(pub.ship.medical)}];
    mounted.update({view:'board',title:pub.outcome?'Esito: '+(pub.outcome==='victory'?'vittoria':'sconfitta'):'Turno '+pub.turn,
      phase:game.phaseLabel(),session:session(),resources:ships,galaxy:{sector:Number(sector) as SectorId,cells:pub.map,...(selection?{selected:selection}:{})},
      messages:game.publicMessages(),choices:game.boardChoices()},{
      onSector:s=>{sector=String(s) as Digit;render();},
      onCoordinate:id=>run(()=>{selection=id as Coordinate;return 'Destinazione selezionata: '+id+'. Confermala dal terminale autorizzato.';}),
      onChoice:id=>run(()=>game.boardAction(id))});
    const extra=game.publicDungeon();
    if(extra.length){
      const dungeon=mountTablet(controls);const old=disposeSurface;disposeSurface=()=>{old?.();dungeon.dispose();};
      dungeon.update({view:'dungeon',title:'Mappa esplorata',rooms:extra},{});
    }
    const sound=game.narration();
    if(sound){
      const img=document.createElement('img');img.className='local-art';img.alt='Illustrazione pubblica dell’evento';
      img.src='./assets/event-'+sound.key.toLowerCase()+'.svg';
      controls.append(img);if(!game.isPaused())narrator?.ingest(sound);
      if(publicText)controls.append(txt('p',publicText));
    }
  } else {
    const player=screen;
    const data=game.personalView(player);
    const units=data?.slots??[];
    const slot=units.find(s=>s.id===selected)??units[0];
    const person:PhoneCharacter|undefined=slot?{id:slot.id,name:slot.label,role:names[slot.role],
      stats:[{label:'PV',value:slot.hp+' / '+slot.maxHp},{label:'Stato',value:slot.life==='active'?'Operativo':'Inattivo'}],
      equipment:[...slot.equipment]}:undefined;
    const actionList:readonly Choice[]=game.phoneChoices(player,slot?.id,selection);
    const mounted=mountPhone(surface);disposeSurface=mounted.dispose;
    mounted.update({view:'terminal',title:'Terminale di '+game.playerName(player),session:session(),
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
      const roster=dispatch.slots.map(s=>{const input=document.createElement('input');input.type='checkbox';input.value=s.id;
        panel.append(field(s.label,input));return input;});
      const medical=document.createElement('input');medical.type='number';medical.min='0';medical.max=String(dispatch.medical);medical.value='0';
      panel.append(field('Scorte mediche',medical),button('Invia squadra scelta',()=>run(()=>game.dispatch(player,
        roster.filter(x=>x.checked).map(x=>x.value),medical.valueAsNumber))));
      controls.append(panel);
    }
    for(const challenge of data?.challenges??[]){
      const panel=box('local-card',txt('h2','Decifrazione'));
      const value=challenge.puzzle;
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
  narrator=new m.Narrator({device:'tablet',epoch:'locale',port:m.browserAdapter(),render:s=>{publicText=s;},status:say});
}).catch(()=>{ /* Text projection remains available if speech module fails. */ });
menu();
