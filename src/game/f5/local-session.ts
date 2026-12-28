import {objectiveInstructions} from './ending-copy.js';
import { validReducedState } from '../f1/reduced-crew.js';
import { newVoyage, newSoloVoyage, resumeVoyage } from '../f2/voyage.js';
import type { Coordinate, Digit, PuzzleKind, PuzzleTiming, Voyage } from '../f2/index.js';
import { ballot, navigator } from '../f2/route.js';
import type { TableAction, TableControls, TableUnit } from './table-controls.js';
import { createDungeon } from '../f3/expedition-dungeon.js';
import { expeditionAction, expeditionPersonal, expeditionPublic, prepareExpedition, reconcileExpedition } from '../f3/expedition.js';
import type { Expedition, ExpeditionCommand } from '../f3/expedition.js';
import { combatRoundSealed } from '../f3/combat.js';
import type { Battle, BattleAction } from '../f3/combat.js';
import type { CombatCatalog } from '../f3/combat-expedition.js';
import { admitBattles, chooseExpeditionBattle, resolveExpeditionBattles } from '../f3/combat-expedition.js';
import { newPeople, observePeople, peoplePersonal, peoplePublic, reducePeople, enforcePeopleCustody } from '../f4/people-state.js';
import type { People, PeopleAction, ResolutionCause } from '../f4/people-state.js';
import { EVENTS, emptySpaceEvents, openSpaceEvent, publicSpaceEvent, privateSpaceEvent, resolveSpaceEvent, advanceSpaceEvents, suppressesMutiny, permitsBoardService, chooseBoardService, decideCurseRepair } from '../f4/events.js';
import { markAct, ordinarySignal, publicSignals } from './local-signals.js';
import { commandAuthority, crewBallots, participantStatus, replacementOptions, replaceCrew, resolveSuccession } from '../f1/crew.js';
import { fullProfession, operational, positive, roles } from '../f1/model.js';
import type { AdministrativeChange, Campaign, ID, Principal, Setup, Specialty } from '../f1/index.js';
import type { Choice, PublicRoom } from '../../ui/f5/index.js';
import {names, localLayout, localSettings, random } from './local-config.js';

type W=Voyage<number>;
type Events=ReturnType<typeof emptySpaceEvents>;
type Module=Readonly<{config?:Readonly<{puzzle:PuzzleKind;baseHp:Setup['baseHp'];puzzleTiming?:PuzzleTiming}>;exp:Expedition|null;battles:readonly Battle[];people:People;events:Events;marks:readonly string[];emergencyDeputy?:ID;curseAdvice?:Readonly<{option:'repair'|'decline';official:ID}>;advice?:Readonly<{service:'repair'|'heal';official:ID}>}>;
const read=(w:W)=>w.modules?.local as Module|undefined;
const pack=(w:W,m:Module):W=>({...w,modules:{...w.modules,local:m}});
const ctx=(w:W,m:Module)=>({catalog:w.catalog,enemies:Object.fromEntries(m.battles.map(b=>[b.room,b.enemies.filter(e=>e.hp>0).length])),
  blockedRooms:m.battles.filter(b=>b.active.length>0).map(b=>b.room)});
const attributes={commander:[25,10],firstOfficer:[20,15],engineer:[15,10],communications:[15,5],security:[30,15],medic:[10,10],ensign:[15,10]} as const;
const stats:CombatCatalog={
  crew:Object.fromEntries(Object.entries(attributes).map(([k,[attack,defense]])=>[k,{attack,defense}])) as CombatCatalog['crew'],
  enemies:{weak:{hp:30,attack:15,defense:5},normal:{hp:60,attack:25,defense:10}},
  behavior:(f)=>{const kinds=['aggressive','opportunist','instinctive','vindictive'] as const;
    return kinds[[...f.id].reduce((n,ch)=>n+ch.charCodeAt(0),0)%4]!;}
};
const curseDue=(w:W,m:Module)=>w.campaign.phase==='emergency'&&w.effects.curseFrom!==null&&
 w.campaign.turn>w.effects.curseFrom&&w.campaign.turn-w.effects.curseFrom<=5&&w.campaign.ship.materials>=5&&
 !m.events.log.some(x=>x.id==='S07'&&x.turn===w.campaign.turn);
const eligibleDeputies=(w:W)=>w.campaign.slots.filter(s=>operational(w.campaign,s)&&s.controller!==commander(w.campaign));
const primaryDeputy=(w:W)=>eligibleDeputies(w).find(s=>fullProfession(s,'firstOfficer'));
const deputy=(w:W,m:Module)=>primaryDeputy(w)??eligibleDeputies(w).find(s=>s.id===m.emergencyDeputy);
const emergencyContext=(w:W,m:Module)=>({...markAct(w),deputy:deputy(w,m)?.id});
const c=(id:string,label:string):Choice=>({id,label});
const reason=(r:string)=>'Azione non eseguita: '+r;
const receipt=(r:{status:string;reason?:string})=>r.status==='accepted'||r.status==='replay'?undefined:reason(r.reason??r.status);
const commander=(s:Campaign)=>{
 const a=commandAuthority(s);return a.kind==='ordinary'||a.kind==='temporary'?a.player:null;
};
function observe(before:W,after:W,baseHp:Setup['baseHp']):W {
 if(before.campaign!==after.campaign&&after.campaign.phase!=='terminal'){
   const authority=commandAuthority(after.campaign);
   if(authority.kind==='pending'&&authority.question==='Q06'){
     const promoted=resolveSuccession(after.campaign,baseHp);
     if(!promoted.reason)after={...after,campaign:promoted.state};
   }
 }
 let m=read(after);if(!m)return after;
 const previous=read(before);
 if(after.campaign.turn!==before.campaign.turn)m={...m,exp:null,battles:[],marks:[],advice:undefined,curseAdvice:undefined,emergencyDeputy:undefined};
 const b=before.campaign,a=after.campaign;
 const cause:ResolutionCause|undefined=!b.outcome&&a.outcome?(a.outcome==='victory'?'winning-arrival':
    a.ship.hull===0?'hull':a.slots.every(s=>s.life==='eliminated')?'crew':a.ship.fuel===0?'fuel':undefined):undefined;
 // A puzzle belonging to an expired incarnation is not a mandatory procedure
 // after that character's death. No reply or extra attempt is synthesized.
 if(after.challenges.length&&b!==a){
   after={...after,challenges:after.challenges.filter(ch=>{
     const actor=a.slots.find(s=>s.id===ch.slot);
     return actor?.life==='active'&&actor.controller===ch.player;
   })};
 }
 if(a.phase==='terminal'&&b.phase!=='terminal')m={...m,events:{...m.events,timed:[],pending:null,service:null}};
 if(previous?.people===m.people&&b!==a)m={...m,people:observePeople(b,a,m.people,cause)};
 if(b!==a)after={...after,campaign:enforcePeopleCustody(after.campaign,m.people)};
 if(m.exp&&b!==a){
   const fixed=reconcileExpedition(after.campaign,m.exp,ctx(after,m));m={...m,exp:fixed.expedition};after={...after,campaign:fixed.campaign};
 }
 return pack(after,m);
}
const phaseName:Record<Campaign['phase'],string>={boundary:'Inizio del turno',opening:'Apertura',mutiny:'Ammutinamento',
 emergency:'Procedure di bordo',navigation:'Navigazione',encounter:'Incontro',operations:'Attività di bordo',passiveIntercept:'Intercettazione',
 return:'Rientro',commanderConfirm:'Conferma del comandante',mirrorPenalty:'Penalità dello specchio',alienDebt:'Debito alieno',
 hiddenFuel:'Recupero del carburante',survival:'Verifica di sopravvivenza',expiry:'Scadenze',journal:'Diario',terminal:'Partita conclusa'};

export function startLocal(setup:Setup,puzzle:PuzzleKind='memory',options:Readonly<{epoch?:string;seed?:number;snapshot?:W;puzzleTiming?:PuzzleTiming;solo?:true}>={}) {
 const epoch=options.epoch??'locale';
 const settings={...localSettings,baseHp:setup.baseHp,puzzleTiming:options.snapshot?read(options.snapshot)?.config?.puzzleTiming:options.puzzleTiming,afterEffect:observe};
 const game=options.snapshot?resumeVoyage(options.snapshot,epoch,settings):
   (options.solo?newSoloVoyage:newVoyage)(setup,epoch,settings,options.seed??1234567,localLayout);
 if(options.snapshot&&!read(options.snapshot))throw Error('Missing cumulative domain');
 let seq=0;
 const req=<T>(action:T)=>({epoch,id:'local_'+(++seq),revision:game.revision(),action});
 const now=game.inspectModule, mod=()=>read(now())!;
 const work=<T>(actor:ID|null,action:T,reduce:(w:W,a:T)=>W|string)=>
   receipt(game.applyModule(req(action),actor,reduce));
 const f1=(a:Parameters<typeof game.applyF1>[0]['action'])=>receipt(game.applyF1(req(a)));
 const f2=(a:Parameters<typeof game.apply>[0]['action'])=>receipt(game.apply(req(a)));
 const submit=(p:ID,a:Parameters<typeof game.submit>[1]['action'])=>receipt(game.submit(p,req(a)));
 if(!options.snapshot)work(null,{kind:'initialise'},w=>{
   const p=w.campaign.localSolo?{state:w.random,people:{permanent:null,mutiny:null,investigation:null,hidden:null,custody:[]}}:newPeople(w.campaign,random,w.random);
   return pack({...w,random:p.state},{config:{puzzle,baseHp:setup.baseHp,...(options.puzzleTiming?{puzzleTiming:options.puzzleTiming}:{})},people:p.people,events:emptySpaceEvents(),exp:null,battles:[],marks:[]});
 });
 const people=(actor:ID|null,a:PeopleAction)=>work(actor,a,(w,input)=>{
   const m=read(w)!;const n=reducePeople(w.campaign,m.people,actor,input);
   return typeof n==='string'?n:pack({...w,campaign:n.campaign},{...m,people:n.people});
 });
 const planet=()=>work(null,{kind:'prepareDungeon'},w=>{
   const m=read(w)!;
   if(w.destination!=='planet'||w.campaign.phase!=='encounter'||m.exp)return 'pianeta';
   const d=createDungeon('d'+w.campaign.turn,w.campaign.turn,random,w.random);
   return pack({...w,random:d.state},{...m,exp:prepareExpedition(d.dungeon),battles:[]});
 });
 const expedition=(actor:ID,a:ExpeditionCommand)=>work(actor,a,(w,input)=>{
   const m=read(w)!;if(!m.exp)return 'spedizione';
   const r=expeditionAction(w.campaign,m.exp,actor,input,ctx(w,m));
   if(typeof r==='string')return r;
   let updated:W={...w,campaign:r.campaign,catalog:r.catalog};
   if(r.clue){
     const hint=ordinarySignal(updated,{kind:'hint',decoded:false});if(typeof hint==='string')return hint;updated=hint;
   }
   const next=admitBattles(updated.campaign,w.campaign,r.expedition,m.battles,r.catalog,random,updated.random,stats);
   return typeof next==='string'?next:pack({...updated,random:next.rng},{...m,exp:r.expedition,battles:next.battles});
 });
 const fight=(actor:ID,slot:ID,a:BattleAction)=>work(actor,{slot,a},w=>{
   const m=read(w)!;if(!m.exp)return 'spedizione';
   const r=chooseExpeditionBattle(w.campaign,m.exp,m.battles,w.catalog,actor,slot,a,stats);
   return typeof r==='string'?r:pack(w,{...m,battles:r});
 });
 const rounds=()=>work(null,{kind:'rounds'},w=>{
   const m=read(w)!;if(!m.exp)return 'spedizione';
   const r=resolveExpeditionBattles(w.campaign,m.exp,m.battles,w.catalog,random,w.random,stats,setup.baseHp);
   return typeof r==='string'?r:pack({...w,campaign:r.campaign,random:r.rng},{...m,exp:r.exp,battles:r.battles});
 });
 function events(which:'open'|'choice'|'advance',actor:ID|null,input:unknown=null){
   return work(actor,{kind:which,input},w=>{
     const m=read(w)!;
     const state={campaign:w.campaign,random:w.random,catalog:w.catalog,events:m.events};
     const options=markAct(w);
     const r=which==='open'?openSpaceEvent(state,options):which==='advance'?
       advanceSpaceEvents(state,input as Parameters<typeof advanceSpaceEvents>[1],options):
       resolveSpaceEvent(state,actor!,input as Parameters<typeof resolveSpaceEvent>[2],options);
     if(!r.ok)return r.reason;
     let full:W={...w,campaign:r.world.campaign,random:r.world.random,catalog:r.world.catalog};
     let effects=w.effects;
     for(const signal of r.signals) {
       if(signal.kind!=='activate'){const processed=ordinarySignal(full,signal);if(typeof processed==='string')return processed;full=processed;continue;}
       const from=w.campaign.turn;
       if(signal.effect==='mirror')effects={...effects,mirror:{from,left:5}};
       if(signal.effect==='dual')effects={...effects,dualFrom:from};
       if(signal.effect==='curse')effects={...effects,curseFrom:from};
     }
     let eventState=r.world.events;
     const last=eventState.log.at(-1);
     if(which==='open'&&last&&last.turn===w.campaign.turn&&eventState.log.length>m.events.log.length&&
        (/^[PN]/.test(last.id)||['S02','S06','S07','S10'].includes(last.id))){
       const changes=(['fuel','materials','medical','hull'] as const).flatMap(key=>{
         const before=w.campaign.ship[key],after=full.campaign.ship[key];return before===after?[]:[{key,before,after}];
       });
       const affected=full.campaign.slots.filter(slot=>{
         const old=w.campaign.slots.find(x=>x.id===slot.id);
         return old&&(old.hp!==slot.hp||old.equipment.join()!==slot.equipment.join());
       }).length;
       const duration=last.id==='S02'||last.id==='S07'?5:last.id==='S06'||last.id==='S10'?3:null;
       eventState={...eventState,log:[...eventState.log.slice(0,-1),{...last,automaticReport:{changes,affected,duration}}]};
     }
     return pack({...full,effects},
       {...m,events:eventState,marks:which==='advance'?[...m.marks,String(input)]:m.marks});
   });
 }
 const eventWorld=()=>{const w=now();return {campaign:w.campaign,random:w.random,catalog:w.catalog,events:mod().events};};
 const publicEvent=()=>publicSpaceEvent(eventWorld());
 const privateEvent=(player:ID)=>privateSpaceEvent(eventWorld(),player);
 function isEventDone() {const w=now(),m=mod();return !m.events.pending&&m.events.encounterTurn===w.campaign.turn;}
 const eventDescriptions:Readonly<Record<string,string>>={
   D02:'Il mercante offre 6 unità di carburante. Se accettate, perderete per sempre l’oggetto richiesto.',
   D03:'Due persone sono contaminate. Scegliete chi riceverà l’unica dose di antidoto. L’altra persona resterà in isolamento per 2 turni.',
   D05:'Scegliete a chi assegnare il nuovo equipaggiamento. Se rinunciate, nessuno lo riceverà.',
   D10:'Fate un’offerta segreta per l’equipaggiamento. Il carburante per pagare verrà dalle riserve della nave.',
   D15:'Il comandante può ordinare di cedere un oggetto in cambio di 3 materiali e 3 scorte mediche. Chi lo possiede può disobbedire.',
   S01:'Scegli chi resterà fuori gioco per un periodo da 3 a 10 turni. Per il comandante la durata raddoppia.',
 };
 const publicEventOptions:Readonly<Record<string,string>>={
   accept:'Accettare',decline:'Rinunciare',item:'Scegliere l’equipaggiamento',materials:'Prendere i materiali',medical:'Ricevere scorte mediche',
   pay:'Pagare 4 scorte mediche',detain:'Disporre la detenzione',fuel:'Prendere il carburante',supplies:'Prendere le scorte',
   order:'Dare l’ordine',chase:'Inseguire i pirati',retreat:'Interrompere l’inseguimento',
 };
 function publicEncounter(){
   const w=now(),m=mod();
   if(w.destination!=='event'||!['encounter','terminal'].includes(w.campaign.phase)||m.events.encounterTurn!==w.campaign.turn)return null;
   const e=publicEvent(),result=!m.events.pending&&e.result?.turn===w.campaign.turn?e.result:null;
   const entry=e.pending??(result?EVENTS.find(row=>row.id===result.id):null);
   return {
     key:entry?.id??null,
     title:entry?.title??(m.events.pending?'Una decisione è in corso':'Nessun evento da risolvere'),
     intro:entry?.intro??(entry?eventDescriptions[entry.id]??null:null),
     options:e.pending?.options.flatMap(option=>{
       const label=publicEventOptions[option]??w.campaign.slots.find(s=>s.id===option)?.label;
       return label?[label]:[];
     })??[],
     consequence:result?.summary??null,
     automaticEvent:result&&(/^[PN]/.test(result.id)||['S02','S06','S07','S10'].includes(result.id))?result.id:null,
     automaticReport:result?.automaticReport??null,
     instruction:m.events.pending?'Controllate i telefoni. Quando tutti i giocatori coinvolti avranno risposto, vedrete qui il risultato.':null,
   };
 }
 function replacementsDue(s:Campaign){
   return s.phase==='opening'&&s.slots.some(x=>x.life==='awaitingReplacement'&&x.diedTurn!==null&&x.diedTurn<s.turn);
 }
 function boardChoices():Choice[] {
   const w=now(), m=mod(), p=w.campaign.phase, vote=peoplePublic(w.campaign,m.people).mutiny;
   const pending=commandAuthority(w.campaign);
   if(pending.kind==='pending'&&pending.question==='Q06')return [c('succession','Consolida la successione militare')];
   switch(p) {
     case 'boundary':return w.campaign.crewDecisions?.administration?[c('resolveAdmin','Verifica la maggioranza amministrativa')]:
       [c('begin',w.campaign.initialBoundary?'Inizia il primo turno':'Apri il turno seguente')];
     case 'opening':return replacementsDue(w.campaign)?
       (replaceCrew(w.campaign,[],setup.baseHp).state===w.campaign?[]:[c('replacement','Applica le sostituzioni dovute')]):
       [c('step',(w.campaign.localSolo||w.campaign.turn===1)?'Prosegui dopo l’apertura':'Vai all’ammutinamento')];
     case 'mutiny':return (w.campaign.localSolo||w.campaign.turn===1)?[c('step','Prosegui senza votazione')]:!vote?[c('mutiny-open','Apri la consultazione')]:vote.stage==='nominations'?
       [c('mutiny-election','Chiudi le candidature dopo il confronto')]:['passed','retained','elected'].includes(vote.stage)?[c('mutiny-apply','Consolida esito')]:[];
     case 'navigation':case 'terminal':return [];
     case 'encounter':
       if(w.destination==='planet')return !m.exp?[c('planet','Prepara spedizione')]:
         ['closed','declined'].includes(m.exp.status)?[c('step','Concludi incontro')]:
         m.battles.some(b=>b.active.length&&b.active.length===b.choices.length)?[c('round','Risolvi i round pronti')]:[];
       if(w.destination==='event')return m.events.encounterTurn!==w.campaign.turn?[c('event','Estrai evento')]:isEventDone()?[c('step','Prosegui')]:[];
       return [c('step','Vai alle attività di bordo')];
     case 'operations':return w.challenges.length?[]:[c('finish','Termina attività di bordo')];
     case 'passiveIntercept':return w.passive.turn!==w.campaign.turn?[c('passive','Intercetta trasmissione')]:w.passive.waiting||w.challenges.length?[]:[c('step','Vai al rientro')];
     case 'commanderConfirm':return commander(w.campaign)?[]:[c('unstaffed','Verifica assenza di conferme')];
     case 'survival':return [c('survival','Verifica condizioni finali')];
     case 'journal':return [c('journal','Consolida il turno')];
     default:return [c('step','Prosegui: '+phaseName[p])];
   }
 }
 function boardAction(id:string):string|undefined {
   const w=now(),m=mod(),p=w.campaign.phase;
   switch(id) {
     case 'begin':return f1({kind:'begin'});
     case 'succession':return f1({kind:'resolveSuccession'});
     case 'resolveAdmin':{const id=w.campaign.crewDecisions?.administration?.id;
       return id?f1({kind:'resolveAdministrationVote',id}):reason('votazione');}
     case 'replacement':return f1({kind:'replaceOpening',choices:[]});
     case 'mutiny-open':return w.campaign.localSolo?reason('nessuna votazione in singola'):people(null,{kind:'mutiny-open',martial:suppressesMutiny(m.events,w.campaign.turn)});
     case 'mutiny-election':return people(null,{kind:'mutiny-election'});
     case 'mutiny-apply':return people(null,{kind:'mutiny-apply'});
     case 'planet':return planet();
     case 'event':return events('open',null);
     case 'round':return rounds();
     case 'finish':return f1({kind:'finishOperations'});
     case 'passive':return f2({kind:'passiveIntercept',clue:'passive_'+w.campaign.turn});
     case 'unstaffed':return f1({kind:'continueUnstaffed'});
     case 'survival':return f1({kind:'closeSurvival'});
     case 'journal':return f1({kind:'sealJournal'});
     case 'step':{
       if(p==='encounter'&&w.destination==='planet'&&(!m.exp||!['closed','declined'].includes(m.exp.status)))
         return reason('spedizione non conclusa');
       if(p==='encounter'&&w.destination==='event') {
         if(!isEventDone())return reason('procedura evento non conclusa');
       }
       if(curseDue(w,m))return reason('serve la decisione sulla riparazione straordinaria');
       if(p==='hiddenFuel'&&m.people.hidden&&w.campaign.ship.fuel===0) {
         const h=people(null,{kind:'hidden-fuel'});if(h&&!h.endsWith('hidden-unavailable'))return h;
       }
       if((p==='opening'||p==='expiry')&&m.people.custody.length){
         const h=people(null,{kind:'people-expiry',otherHolds:m.events.timed.flatMap(t=>t.slot&&t.until>=w.campaign.turn?[t.slot]:[])});if(h)return h;
       }
       if(['opening','emergency','alienDebt','expiry'].includes(p)&&!m.marks.includes(p)){
         if(p==='alienDebt'&&w.campaign.ship.fuel<9&&m.people.hidden&&m.events.timed.some(t=>t.id==='S05'&&t.until<=w.campaign.turn)){
           const h=people(null,{kind:'hidden-fuel',debtNeedsFuel:true});if(h&&!h.endsWith('hidden-unavailable'))return h;
         }
         const advanced=events('advance',null,p);if(advanced)return advanced;
         if(now().campaign.phase==='terminal')return;
       }
       // An entirely incapacitated crew can wait only for documented, finite holds.
       // Advance one turn through penalties, debt, survival, expiry and journal.
       if(p==='opening'&&commandAuthority(now().campaign).kind==='unavailable'){
         return work(null,{kind:'waitForCrew'},current=>{
           const state=current.campaign, data=read(current);
           const living=state.slots.filter(s=>s.life!=='eliminated');
           if(!data||state.phase!=='opening'||!living.length||!living.every(s=>
             s.life==='active'&&s.unavailable&&s.location==='ship'&&
             state.players.some(person=>person.id===s.controller&&!person.absent)&&
             (data.events.timed.some(t=>t.slot===s.id&&t.until>=state.turn&&Number.isSafeInteger(t.until))||
              data.people.custody.some(t=>t.slot===s.id&&t.expires>=state.turn&&Number.isSafeInteger(t.expires)))))
             return 'command';
           return {...current,campaign:{...state,phase:'mirrorPenalty'}};
         });
       }
       if(p==='opening'||p==='mutiny'&&(w.campaign.localSolo||w.campaign.turn===1)||p==='emergency'||p==='encounter'||p==='passiveIntercept'||p==='return'||
         p==='mirrorPenalty'||p==='alienDebt'||p==='hiddenFuel'||p==='expiry')return f1({kind:'complete',step:p});
       return reason('fase');
     }
     default:return reason('controllo');
   }
 }
 const personal=(actor:ID)=>{const w=now(),m=mod();return m.exp?expeditionPersonal(w.campaign,m.exp,actor,ctx(w,m)):null;};
 function phoneChoices(player:ID,slot:ID|undefined,selected?:Coordinate):Choice[] {
   const w=now(), m=mod(), a=commander(w.campaign), p=w.campaign.phase, all:Choice[]=[];
   const name=(id:ID)=>w.campaign.slots.find(x=>x.id===id)?.label??w.campaign.players.find(x=>x.id===id)?.name??'Compagno';
   const roomName=(id:ID)=>{const room=m.exp?.dungeon.rooms.find(x=>x.id===id);return room?'stanza '+(room.row*6+room.column+1):'stanza vicina';};
   const destination=(id:ID)=>m.exp?.dungeon.rooms[0]?.id===id?'l’ingresso':'la '+roomName(id);
   const itemLabel=(id:ID)=>{const item=w.catalog.find(x=>x.id===id);return item?({weapon:'Arma',armor:'Armatura',accessory:'Accessorio'}[item.slot]+' ('+({common:'comune',rare:'raro',veryRare:'molto raro'}[item.rarity])+')'):'Equipaggiamento';};
   const resources={fuel:'carburante',medical:'scorte mediche',materials:'materiali'};
   const interactions={door:'Apri la porta',machine:'Esamina il macchinario',teleport:'Esamina il teletrasporto',terminal:'Esamina il terminale',signal:'Segui il segnale',contaminated:'Esamina la zona contaminata',trap:'Disinnesca la trappola',prisoner:'Libera il prigioniero',locker:'Apri l’armadietto',merchant:'Parla con il mercante'};
   const options:Record<string,string>={share:'Condividi l’indizio',keep:'Conserva l’indizio in segreto',decline:'Rinuncia',accept:'Accetta',cooperate:'Collabora',betray:'Tradisci',item:'Scegli l’equipaggiamento',materials:'Prendi i materiali',medical:'Usa le scorte mediche',pay:'Paga',detain:'Trattieni',fuel:'Prendi il carburante',supplies:'Prendi le scorte',order:'Dai l’ordine',obey:'Esegui l’ordine',disobey:'Disobbedisci',chase:'Insegui',retreat:'Ritirati',withdraw:'Ritira l’offerta',raise:'Alza l’offerta',repair:'Ripara lo scafo',heal:'Cura l’equipaggio'};
   const optionLabel=(value:string)=>ev?.id==='D03'?'Dai l’antidoto a '+name(value):
     ev?.id==='D05'&&value!=='decline'?'Premia '+name(value):
     ev?.id==='S01'?'Ferma '+name(value):
     ev?.id==='D15'&&value==='obey'?'Obbedisci e cedi l’oggetto':
     ev?.id==='D15'&&value==='disobey'?'Disobbedisci e tieni l’oggetto':
     options[value]??(/^[0-3]$/.test(value)?'Offri '+value+' unità di carburante':name(value));
   const live=w.campaign.slots.find(x=>x.id===slot&&x.controller===player&&x.life==='active'&&!x.unavailable);
   const q=(id:string,label:string)=>all.push(c(id,label));
   const lots={materials:'materiali',medical:'scorte mediche'} as const;
   const itemName={weapon:'arma',armor:'armatura',accessory:'accessorio'} as const;
   const tradeOptions=(room:ID)=>{
     const stock=m.exp?.markets[room]?.stock;if(!stock||!m.exp)return;
     for(const item of stock.items)q('planetBuy:'+room+':'+item.id,'Compra '+itemName[item.slot]+' per il bottino');
     for(const lot of ['materials','medical'] as const)if(stock[lot])q('planetLot:'+room+':'+lot,'Compra '+lots[lot]);
     for(const id of m.exp.loot.items)q('planetSell:'+room+':'+id,'Vendi dal bottino: '+itemLabel(id));
     for(const member of w.campaign.slots.filter(s=>s.life==='active'&&s.location!=='ship'&&s.location.room===room)){
       for(const id of member.equipment)q('planetSell:'+room+':'+id+':'+member.id,'Vendi '+itemLabel(id)+' di '+member.label);
       for(const item of stock.items)q('planetBuy:'+room+':'+item.id+':'+member.id,'Compra '+itemName[item.slot]+' per '+member.label);
     }
   };
   const present=participantStatus(w.campaign,player)==='survivor';
   if(present){
     const ballotLabel=(id:string)=>id.startsWith('administration:')?'Amministrazione':
       id.startsWith('replacement:')?'Sostituzione':'Successione militare';
     for(const [i,b] of crewBallots(w.campaign).entries())
       if(!w.campaign.crewDecisions?.votes.some(x=>x.player===player&&x.ballot===b.id))
         for(const pick of b.choices)q('crewVote:'+i+':'+pick,ballotLabel(b.id)+': '+(pick==='approve'?'Approva':pick==='reject'?'Respingi':name(pick)));
     for(const option of replacementOptions(w.campaign,player))for(const role of option.roles)
       q('replacement:'+option.slot+':'+role,'Sostituzione '+name(option.slot)+': '+names[role]);
   }
   const solitary=new Set(w.campaign.slots.filter(s=>operational(w.campaign,s)).map(s=>s.controller)).size===1;
   const ev=privateEvent(player);
   if(p==='encounter'&&ev) {
     for(const id of ev.substitutes)q('eventAppoint:'+id,'Nomina come sostituto: '+name(id));
     for(const option of ev.consult)q('eventConsult:'+option,'Suggerisci: '+optionLabel(option));
     // An initial bid and a nomination can bind to a specific active personaggio.
     // Do not show a general choice the engine would reject as character-required.
     const needsCharacter=ev.ownSlots.length>1&&(ev.id==='D12'||ev.id==='D10'&&m.events.pending?.round===0);
     for(const option of needsCharacter&&!ev.ownSlots.includes(slot??'')?[]:ev.choice) {
       if(ev.id==='D09'&&option==='detain') {
         for(const id of m.events.pending?.candidates??[])q('eventDetain:'+id,'Detieni '+name(id));
       } else if(ev.id!=='D08'||option!=='item')q('eventChoose:'+option,ev.id==='D08'&&option==='medical'?'Ricevi le scorte mediche':ev.id==='D09'&&option==='pay'?'Paga 4 scorte mediche':optionLabel(option));
     }
     for(const target of ev.targets)q('eventTarget:'+target.slot+':'+target.item.id,'Distruggi '+itemLabel(target.item.id)+' di '+name(target.slot));
   }
   const curse=curseDue(w,m);
   const service=p==='emergency'&&!curse&&!permitsBoardService(m.events,w.campaign.turn,'repair')&&!permitsBoardService(m.events,w.campaign.turn,'heal');
   if(curse||service){
     const adviser=deputy(w,m)?.controller;
     const advice=curse?m.curseAdvice:m.advice;
     const advised=!!adviser&&advice?.official===adviser;
     if(player===a&&!adviser&&!solitary){
       const people=new Set<ID>();
       for(const s of eligibleDeputies(w))if(!people.has(s.controller)){
         people.add(s.controller);q('emergencyDeputy:'+s.id,'Nomina come sostituto: '+name(s.id));
       }
     }
     if(player===adviser&&!advised)for(const opt of curse?['repair','decline']:['repair','heal'])
       q((curse?'curseAdvice:':'serviceAdvice:')+opt,'Suggerisci: '+optionLabel(opt));
     if(player===a&&(advised||solitary))for(const opt of curse?['repair','decline']:['repair','heal'])
       q((curse?'curse:':'service:')+opt,(curse?'Riparazione straordinaria: ':'')+optionLabel(opt));
   }
   if(p==='mutiny'&&w.campaign.turn>1){
     const b=peoplePersonal(w.campaign,m.people,player)?.ballots;
     if(b?.stage==='request'&&b.eligible&&b.request===null&&a!==player){q('request:yes','Chiedi ammutinamento');q('request:no','Non chiedere ammutinamento');}
     if(b?.stage==='nominations'&&b.eligible&&live&&!b.nomination)q('nominate','Candida '+live.label);
     if(b?.stage==='election'&&b.eligible&&!b.vote)
       for(const id of peoplePublic(w.campaign,m.people).mutiny?.candidates??[])q('vote:'+id,'Vota '+name(id));
   }
   if(p==='navigation'){
     if(a===player&&selected)q('propose','Proponi '+selected);
     const current=w.ballot.turn===w.campaign.turn?w.ballot:ballot(w.campaign.turn);
     const authority=navigator(w.campaign,current,w.effects);
     if(a===player&&authority?.needsSecond&&!authority.second)
       for(const op of w.campaign.slots.filter(x=>operational(w.campaign,x)&&x.controller!==player&&x.location==='ship'))
        q('deputy:'+op.id,'Indica come sostituto: '+op.label);
     const route=current.proposal;
     if(route&&current.proposer===authority?.commander&&authority?.needsSecond&&authority.second===player){
       q('approve:'+route,'Approva '+route);q('reject:'+route,'Respingi '+route);
     }
   }
   if(p==='encounter'&&m.exp&&a===player&&['prepared','active'].includes(m.exp.status)){
     if(m.exp.status==='prepared')q('decline','Non scendere sul pianeta');
     else if(m.exp.dungeon.connected&&!m.exp.retreat)q('retreat','Ordina ritirata generale');
   }
   const r=personal(player)?.rooms.find(x=>x.slot===slot);
   if(r&&live) {
     const b=m.battles.find(x=>x.active.includes(live.id));
     if(b){
       const chosen=b.choices.some(x=>x.slot===live.id);
       if(!chosen&&!m.exp?.retreat){
       q('defend','Difenditi');
       const primary=live.specialty??live.role;
       const skills=[primary,...(live.extraProfession?[live.extraProfession]:[])];
       const abilityLabel={commander:'Incoraggia',firstOfficer:'Proteggi',medic:'Cura',engineer:'Immobilizza',communications:'Indebolisci',security:'Attacco potenziato contro'} as const;
       const ability=(skill:Principal,id:string,label:string)=>q('ability:'+id+(live.extraProfession?':'+skill:''),abilityLabel[skill]+' '+label);
       for(const [i,enemy] of b.enemies.entries()){
         if(enemy.hp<=0)continue;
         const foe='nemico '+(i+1);
         q('attack:'+enemy.id,'Attacca il '+foe+' · '+enemy.hp+' PV');
         if(!b.used.includes(live.id))for(const skill of skills)
           if(skill==='engineer'||skill==='communications'||skill==='security')ability(skill,enemy.id,'il '+foe);
       }
       if(!b.used.includes(live.id))for(const ally of b.active)for(const skill of skills){
         if(skill==='medic'){
           const target=w.campaign.slots.find(s=>s.id===ally);
           const cost=live.role==='ensign'?2:1;
           // Before choices seal, do not offer a cure that cannot help even
           // in isolation. Simultaneous competition still uses the shared ledger.
           if(target&&target.hp<target.maxHp&&(m.exp?.medical??0)>=cost)ability(skill,ally,name(ally));
         }else if((skill==='commander'||skill==='firstOfficer')&&ally!==live.id)ability(skill,ally,name(ally));
       }
       }
       if(!chosen&&(!m.exp?.retreat||!combatRoundSealed(b)))for(const path of m.exp?.dungeon.paths.filter(x=>(!x.hidden||m.exp?.revealed.includes(x.id))&&
           (!x.gate||m.exp?.resolved.includes(x.gate)))??[]){
         const to=path.a===r.room?path.b:path.b===r.room?path.a:null;if(to&&(!m.exp?.retreat||m.exp.visited.includes(to)))q('flee:'+to,(destination(to)==='l’ingresso'?'Fuggi verso l’ingresso':'Fuggi verso '+destination(to)));
       }
     }else if(m.exp?.retreat){
       for(const dest of r.destinations)q('move:'+dest,'Ritirati verso '+destination(dest));
       if(r.canReturn)q('return','Rientra sulla nave');
     }else{
       for(const dest of r.destinations)q('move:'+dest,(destination(dest)==='l’ingresso'?'Torna all’ingresso':'Entra nella '+roomName(dest)));
       for(const deposit of r.deposits)q('gather:'+deposit.id,'Raccogli '+resources[deposit.resource]);
       for(const item of r.drops){q('recover:'+item,'Recupera '+itemLabel(item)+' nel bottino');q('recoverEquip:'+item,'Recupera ed equipaggia: '+itemLabel(item));}
       if(r.event&&r.interactionAllowed){q('interact',interactions[r.event]);if(r.event==='locker')q('interactEquip','Equipaggia ciò che trovi');}
       if((personal(player)?.medical??0)>0)
         for(const x of w.campaign.slots.filter(s=>s.life==='active'&&s.location!=='ship'&&s.location.room===r.room&&s.hp<s.maxHp))
           q('planetHeal:'+x.id,'Cura '+x.label+' nella stanza');
       if(r.canReturn)q('return','Rientra sulla nave');
       if(r.shop&&!m.exp?.dungeon.connected)tradeOptions(r.room);
     }
   }
   if((p==='encounter'||p==='operations')&&a===player&&m.exp?.status==='active'&&m.exp.dungeon.connected)
     for(const room of Object.keys(m.exp.markets))if(w.campaign.slots.some(s=>s.life==='active'&&s.location!=='ship'&&s.location.room===room))
       tradeOptions(room);
   if((p==='encounter'||p==='operations')&&a===player&&w.market){
     for(const item of w.market.stock.items)q('buy:'+item.id,'Compra '+itemName[item.slot]);
     for(const lot of ['materials','medical'] as const)if(w.market.stock[lot])q('lot:'+lot,'Compra '+lots[lot]);
     for(const id of w.campaign.armory)q('sell:'+id,'Vendi '+itemLabel(id));
   }
   if(p==='operations'&&live&&live.location==='ship'&&!w.challenges.some(ch=>ch.slot===live.id)){
     if(permitsBoardService(m.events,w.campaign.turn,'repair')&&live.usedTurn!==w.campaign.turn&&w.campaign.ship.hull<100)q('repair','Ripara lo scafo');
     if(permitsBoardService(m.events,w.campaign.turn,'heal')&&live.usedTurn!==w.campaign.turn)
       for(const target of w.campaign.slots.filter(x=>x.life==='active'&&x.location==='ship'&&x.hp<x.maxHp))
         q('heal:'+target.id,'Cura '+target.label);
     for(const x of w.catalog.filter(x=>live.equipment.includes(x.id)))q('unequip:'+x.slot,'Deposita '+itemName[x.slot]+' in armeria');
     for(const x of w.catalog.filter(x=>w.campaign.armory.includes(x.id)))q('equip:'+x.slot+':'+x.id,'Equipaggia '+itemLabel(x.id));
   }
   if((p==='operations'||p==='passiveIntercept')&&live?.location==='ship'&&operational(w.campaign,live)&&live.usedTurn!==w.campaign.turn&&!w.challenges.some(ch=>ch.slot===live.id))
     for(const x of w.clues.filter(x=>!x.decoded&&x.attemptedTurn!==w.campaign.turn&&!w.challenges.some(k=>k.clue===x.id)))q('decrypt:'+x.id,'Decifra l’indizio '+(w.clues.indexOf(x)+1));
   if(p==='operations'){
     for(const dispute of w.armoryCases??[])if(dispute.turn===w.campaign.turn){
       const owner=w.campaign.slots.find(s=>s.id===dispute.slot&&operational(w.campaign,s)&&s.equipment.includes(dispute.item));
       if(!owner)continue;
       if(live&&live.location==='ship'&&live.controller!==owner.controller&&!dispute.claimants.includes(live.id))
         q('contestEquip:'+dispute.item,'Contesta l’assegnazione: '+itemLabel(dispute.item));
       if(a===player&&dispute.claimants.length){
         q('resolveEquip:'+dispute.item+':'+owner.id,'Conferma assegnazione a '+owner.label);
         for(const candidate of dispute.claimants)q('resolveEquip:'+dispute.item+':'+candidate,'Assegna '+itemLabel(dispute.item)+' a '+name(candidate));
       }
     }
   }
   for(const ch of game.personalView(player)?.challenges??[])q('abandonPuzzle:'+ch.clue,'Abbandona decifrazione · consuma il tentativo');
   if(p==='commanderConfirm'&&a===player)q('confirm','Conferma fine turno');
   return all;
 }
 function phoneAction(player:ID,slot:ID|undefined,id:string,selected?:Coordinate) {
   const [name,key,detail,member]=id.split(':');const withSlot=(f:(s:ID)=>string|undefined)=>slot?f(slot):reason('personaggio');
   if((name==='repair'||name==='heal')&&now().challenges.some(ch=>ch.slot===slot))return reason('Completa prima la decifrazione.');
   switch(name){
     case 'eventAppoint':case 'eventConsult':case 'eventChoose':case 'eventTarget':case 'eventDetain':{
       const e=privateEvent(player);if(!e||!key)return reason('evento');
       return events('choice',player,name==='eventAppoint'?{kind:'appoint',option:key}:name==='eventConsult'?{kind:'consult',option:key}:
          name==='eventTarget'?{kind:'choose',option:'item',slot:key,item:detail}:name==='eventDetain'?{kind:'choose',option:'detain',slot:key}:{kind:e.kind,option:key,...(slot?{slot}:{})});
     }
     case 'emergencyDeputy':return key?work(player,{kind:name,slot:key},w=>{
       const m=read(w)!;
       const required=curseDue(w,m)||!permitsBoardService(m.events,w.campaign.turn,'repair')&&!permitsBoardService(m.events,w.campaign.turn,'heal');
       if(w.campaign.phase!=='emergency'||commander(w.campaign)!==player||
         !required||deputy(w,m)||!eligibleDeputies(w).some(s=>s.id===key))return 'autorità';
       return pack(w,{...m,emergencyDeputy:key});
     }):reason('sostituto');
     case 'curseAdvice':case 'curse':{
       if(key!=='repair'&&key!=='decline')return reason('riparazione');
       return work(player,{kind:name,option:key},w=>{
         const m=read(w)!;
         if(!curseDue(w,m))return 'fase';
         const adviser=deputy(w,m)?.controller;
         const advice=m.curseAdvice?.official===adviser?m.curseAdvice:undefined;
         if(name==='curseAdvice')return adviser===player&&!advice?
           pack(w,{...m,curseAdvice:{official:player,option:key}}):'autorità';

         const r=decideCurseRepair({campaign:w.campaign,random:w.random,catalog:w.catalog,events:m.events},
           player,key,advice?.official??null,advice?.option??null,emergencyContext(w,m));
         return r.ok?pack({...w,campaign:r.world.campaign,effects:r.clear?{...w.effects,curseFrom:null}:w.effects},
           {...m,events:r.world.events}):r.reason;
       });
     }
     case 'serviceAdvice':case 'service':{
       if(key!=='heal'&&key!=='repair')return reason('servizio');
       return work(player,{kind:name,service:key},w=>{
         const m=read(w)!;
         if(w.campaign.phase!=='emergency'||curseDue(w,m))return 'fase';
         const adviser=deputy(w,m)?.controller;
         const advice=m.advice?.official===adviser?m.advice:undefined;
         if(name==='serviceAdvice'){
           return player!==adviser||advice?'autorità':pack(w,{...m,advice:{official:player,service:key}});
         }

         const r=chooseBoardService({campaign:w.campaign,random:w.random,catalog:w.catalog,events:m.events},player,key,advice?.official??null,advice?.service??null,emergencyContext(w,m));
         return r.ok?pack(w,{...m,events:r.world.events}):r.reason;
       });
     }
     case 'crewVote':{
       const ballot=key!==undefined&&/^\d+$/.test(key)?crewBallots(now().campaign)[Number(key)]:undefined;
       return ballot&&detail&&ballot.choices.includes(detail)?
         receipt(game.submitF1(player,req({kind:'crewVote',ballot:ballot.id,choice:detail}))):reason('voto');
     }
     case 'replacement':return key&&detail?receipt(game.submitF1(player,req({kind:'replacementChoice',slot:key,role:detail as Specialty}))):reason('sostituzione');
     case 'contestEquip':return key?withSlot(actor=>submit(player,{kind:'contestEquip',item:key,actor})):reason('armeria');
     case 'resolveEquip':return key&&detail?submit(player,{kind:'resolveEquip',item:key,winner:detail}):reason('armeria');
     case 'abandonPuzzle':return key?submit(player,{kind:'abandonPuzzle',clue:key}):reason('decifrazione');
     case 'request':return people(player,{kind:'mutiny-request',yes:key==='yes'});
     case 'nominate':return withSlot(slot=>people(player,{kind:'mutiny-nominate',slot}));
     case 'vote':return key?people(player,{kind:'mutiny-vote',candidate:key}):reason('candidato');
     case 'propose':return selected?submit(player,{kind:'propose',destination:selected}):reason('coordinata');
     case 'deputy':return key?submit(player,{kind:'appointDeputy',slot:key}):reason('sostituto');
     case 'approve':case 'reject':return key?submit(player,{kind:'routeVote',destination:key as Coordinate,approve:name==='approve'}):reason('rotta');
     case 'dispatch':return key?expedition(player,{kind:'dispatch',slots:[key],medical:0}):reason('spedizione');
     case 'decline':case 'retreat':return expedition(player,{kind:name});
     case 'move':return key?withSlot(actor=>expedition(player,{kind:'move',actor,room:key})):reason('stanza');
     case 'gather':return key?withSlot(actor=>expedition(player,{kind:'gather',actor,deposit:key})):reason('deposito');
     case 'recover':case 'recoverEquip':return key?withSlot(actor=>expedition(player,{kind:'recover',actor,item:key,equip:name==='recoverEquip'})):reason('oggetto');
     case 'planetHeal':return key?withSlot(actor=>expedition(player,{kind:'care',actor,target:key})):reason('personaggio');
     case 'interactEquip':return withSlot(actor=>expedition(player,{kind:'interact',actor,equip:true}));
     case 'return':case 'interact':return withSlot(actor=>expedition(player,{kind:name,actor}));
     case 'attack':return key?withSlot(actor=>fight(player,actor,{kind:name,target:key})):reason('bersaglio');
     case 'ability':return key&&(!detail||roles.some(role=>role===detail))?withSlot(actor=>fight(player,actor,{kind:name,target:key,...(detail?{profession:detail as Principal}:{})})):reason('bersaglio');
     case 'flee':return key?withSlot(actor=>fight(player,actor,{kind:name,room:key})):reason('stanza');
     case 'defend':return withSlot(actor=>fight(player,actor,{kind:name}));
     case 'planetBuy':case 'planetSell':return key&&detail?expedition(player,{kind:'trade',room:key,
       action:{kind:name==='planetBuy'?'buyItem':'sellItem',item:detail},...(member?{member}:{})}):reason('commercio');
     case 'planetLot':return key&&(detail==='materials'||detail==='medical')?expedition(player,{kind:'trade',room:key,action:{kind:'buyLot',item:detail}}):reason('commercio');
     case 'buy':case 'sell':return key?submit(player,{kind:name==='buy'?'buyItem':'sellItem',item:key}):reason('commercio');
     case 'lot':return key==='materials'||key==='medical'?submit(player,{kind:'buyLot',item:key}):reason('scorte');
     case 'unequip':return key?withSlot(actor=>submit(player,{kind:'equip',actor,slot:key as 'weapon'|'armor'|'accessory',item:null})):reason('equipaggiamento');
     case 'equip':return key&&detail?withSlot(actor=>submit(player,{kind:'equip',actor,slot:key as 'weapon'|'armor'|'accessory',item:detail})):reason('equipaggiamento');
     case 'decrypt':return key?withSlot(slot=>f2({kind:'openPuzzle',slot,clue:key,puzzle})):reason('indizio');
     case 'repair':if(!permitsBoardService(mod().events,now().campaign.turn,'repair'))return reason('protocollo di emergenza');return withSlot(actor=>receipt(game.submitF1(player,req({kind:'repair' as const,actor}))));
     case 'heal':if(!permitsBoardService(mod().events,now().campaign.turn,'heal'))return reason('protocollo di emergenza');return withSlot(actor=>receipt(game.submitF1(player,req({kind:'heal' as const,actor,target:key??actor}))));
     case 'confirm':return receipt(game.submitF1(player,req({kind:'confirmEnd' as const})));
     default:return reason('azione');
   }
 }
 const automatic=new Set<Campaign['phase']>(['opening',...(now().campaign.localSolo?['mutiny' as const]:[]),'emergency','mirrorPenalty','alienDebt','hiddenFuel','survival','expiry','journal']);
 function continueAutomatic() {
   if(game.isPaused())return reason('partita sospesa');
   for(let jumps=0;jumps<12;jumps++) {
     const w=now(),p=w.campaign.phase;
     if(!automatic.has(p)||p==='opening'&&w.campaign.slots.some(s=>s.life==='awaitingReplacement'))return;
     const before=game.revision();
     const out=boardAction(p==='survival'?'survival':p==='journal'?'journal':'step');
     if(out||before===game.revision())return out??reason('procedura in attesa');
   }
   return reason('riprendere dal passaggio mostrato');
 }
 // The UI can request one ordinary action at a time; it must never choose
 // among alternatives or bypass the authoritative command/receipt pipeline.
 function automaticStep():string|undefined {
   const w=now(),m=mod(),p=w.campaign.phase;
   const options=boardChoices().filter(x=>!x.disabled);
   if(options.length!==1)return;
   const id=options[0]!.id;
   if(p==='mutiny'){
     if((w.campaign.localSolo||w.campaign.turn===1)&&id==='step'||id==='mutiny-open'||id==='mutiny-apply')return id;
     return;
   }
   if(p==='encounter'&&w.destination==='event'&&(id==='step'||m.events.pending))return;
   if(p==='encounter'&&['planet','event','round','step'].includes(id))return id;
   if(p==='commanderConfirm'&&id==='unstaffed')return id;
   if(p==='return'&&id==='step')return id;
   if(!automatic.has(p)||!['step','survival','journal'].includes(id))return;
   if(p==='emergency'&&(curseDue(w,m)||w.campaign.players.some(player=>
     phoneChoices(player.id,undefined).some(x=>/^(service|serviceAdvice|curse|curseAdvice|emergencyDeputy):/.test(x.id)))))return;
   return id;
 }
 // Only explicitly stable simultaneous decisions can survive a new
 // projection. These fingerprints stay in the tablet's RAM.
 function parallelChoices(player:ID):ReadonlyMap<string,string>{
   const w=now(),m=mod(),current=w.campaign;
   const result=new Map<string,string>();
   const voting=m.people.mutiny;
   if(current.phase==='mutiny'&&voting?.turn===current.turn&&['request','election'].includes(voting.stage)){
     const context=JSON.stringify(['mutiny',current.turn,voting.stage,voting.commander,voting.electorate,voting.candidates]);
     for(const slot of [undefined,...current.slots.filter(x=>x.controller===player).map(x=>x.id)])
       for(const option of phoneChoices(player,slot)){
         if(!option.disabled && (voting.stage==='request' ? option.id.startsWith('request:') : option.id.startsWith('vote:')))
           result.set(JSON.stringify([slot??null,option.id]),context);
       }
   }
   if((current.phase==='encounter'||current.phase==='return')&&m.exp?.status==='active'&&!m.exp.retreat){
     for(const battle of m.battles){
       if(battle.forcedRetreat||combatRoundSealed(battle))continue;
       for(const slot of current.slots){
         if(slot.controller!==player||slot.life!=='active'||slot.unavailable||!battle.active.includes(slot.id)||
             battle.choices.some(c=>c.slot===slot.id))continue;
         const context=JSON.stringify(['combat',current.turn,current.phase,m.exp.dungeon.id,battle.id,battle.round,battle.active,battle.enemies]);
         for(const option of phoneChoices(player,slot.id))
           if(!option.disabled&&(option.id==='defend'||/^(attack|ability|flee):/.test(option.id)))
             result.set(JSON.stringify([slot.id,option.id]),context);
       }
     }
   }
   return result;
 }
 /** Return only a single legal bot choice, never expose the human's sealed choice. */
 function demoExpeditionPlan(player:ID,human:ID){
   const w=now(),m=mod(),e=m.exp;
   if(player===human||!e||e.status!=='active'||!['encounter','return'].includes(w.campaign.phase))return undefined;
   const leader=w.campaign.slots.find(s=>s.controller===human&&operational(w.campaign,s)&&s.location!=='ship'&&e.visited.includes(s.location.room));
   const leaderRoom=leader?.location==='ship'?undefined:leader?.location.room;
   const humanWasHere=w.campaign.slots.some(s=>s.controller===human&&Object.values(e.entries).some(ids=>ids.includes(s.id)));
   const home=e.dungeon.rooms[0]?.id;
   const returning=e.retreat||(!leaderRoom&&humanWasHere);
   const target=returning?home:leaderRoom;
   const distance=new Map<ID,number>();
   function route(to:ID|undefined){
     distance.clear();
     if(!to)return;
     distance.set(to,0);
     const queue=[to];
     for(let i=0;i<queue.length;i++){
       const room=queue[i]!,depth=distance.get(room)!+1;
       for(const path of e!.dungeon.paths){
         if((path.hidden&&!e!.revealed.includes(path.id))||(path.gate&&!e!.resolved.includes(path.gate)))continue;
         const next=path.a===room?path.b:path.b===room?path.a:undefined;
         if(next&&e!.visited.includes(next)&&!distance.has(next)){distance.set(next,depth);queue.push(next);}
       }
     }
   }
   for(const bot of w.campaign.slots){
     if(bot.controller!==player||!operational(w.campaign,bot)||bot.location==='ship')continue;
     const here=bot.location.room;
     const legal=phoneChoices(player,bot.id).filter(c=>!c.disabled).map(c=>c.id);
     const choose=(id:string)=>legal.includes(id)?{id,slot:bot.id}:undefined;
     const toward=(kind:string,to:ID|undefined)=>{
       route(to);
       const limit=distance.get(here)??Infinity;
       const next=legal.filter(id=>id.startsWith(kind+':')&&(distance.get(id.slice(kind.length+1))??Infinity)<limit)
         .sort((a,b)=>distance.get(a.slice(kind.length+1))!-distance.get(b.slice(kind.length+1))!)[0];
       return next?choose(next):undefined;
     };
     const battle=m.battles.find(x=>x.active.includes(bot.id));
     if(battle){
       if(combatRoundSealed(battle)||battle.choices.some(c=>c.slot===bot.id))continue;
       const together=leader&&battle.active.includes(leader.id);
       const tact=together?battle.choices.find(c=>c.slot===leader!.id)?.action:undefined;
       if(together&&!tact&&!returning&&!battle.forcedRetreat)continue;
       const flee=returning||battle.forcedRetreat||tact?.kind==='flee';
       const attack=legal.find(id=>id.startsWith('attack:'));
       const plan=flee?((tact?.kind==='flee'?choose('flee:'+tact.room):undefined)??toward('flee',home)??(battle.forcedRetreat?undefined:choose('defend'))):
         tact?.kind==='defend'?choose('defend'):
         (tact?.kind==='attack'?choose('attack:'+tact.target):undefined)??(attack?choose(attack):choose('defend'));
       if(plan)return plan;
       continue;
     }
     if(returning&&here===home){const plan=choose('return');if(plan)return plan;}
     if(here!==target){const plan=toward('move',target);if(plan)return plan;}
   }
   return undefined;
 }
 /** Work from the public map and a closed list of commands, never render a phone sheet on the table. */
 const sharedEvents=new Set(['door','machine','teleport','trap','contaminated']);
 let tableRevision=-1,tableCache:TableControls;
 function tableControls():TableControls {
   if(tableRevision===game.revision())return tableCache;
   const w=now(),m=mod(),actor=commander(w.campaign);
   const name=(p:ID)=>w.campaign.players.find(x=>x.id===p)?.name??'Giocatore';
   const cap=actor?{player:actor,name:name(actor)}:undefined;
   const launch=actor?dispatchOptions(actor):null;
   const groupActions=actor?phoneChoices(actor,undefined).filter(c=>!c.disabled&&
     (['decline','retreat','confirm'].includes(c.id)||c.id.startsWith('deputy:'))).map(({id,label})=>
     ({id,label,confirm:id==='decline'||id==='retreat'||id==='confirm'})):[];
   const map=publicDungeon();
   const unit:TableUnit[]=w.campaign.slots.flatMap(s=>{
     if(!operational(w.campaign,s)||s.location==='ship')return [];
     const here=s.location.room, room=map.rooms.find(r=>r.id===here&&r.visibility==='known');
     if(room?.visibility!=='known')return [];
     const linked=(to:ID)=>map.paths.some(e=>e.a===here&&e.b===to||e.b===here&&e.a===to);
     const options=phoneChoices(s.controller,s.id).filter(c=>!c.disabled);
     const battle=m.battles.find(x=>x.active.includes(s.id));
     const canChoose=!!battle&&!battle.choices.some(c=>c.slot===s.id)&&!combatRoundSealed(battle);
     const actions:TableAction[]=options.flatMap(({id,label})=>{
       const [kind,target]=id.split(':');
       if((kind==='move'||kind==='flee'&&canChoose)&&target&&linked(target))
         return [{id,label,room:target,confirm:kind==='flee'}];
       if(id==='return')return [{id,label}];
       if(id==='defend'&&canChoose)return [{id,label}];
       if(kind==='attack'&&canChoose&&room.enemies?.length)return [{id,label:label.split(' · ')[0]!}];
       return [];
     });
     // The shared map already advertises a resource here without its type or amount.
     // The tablet names neither the deposit nor its conditions; the motor picks an eligible one.
     if(!battle&&room.hint&&options.some(c=>c.id.startsWith('gather:')))
       actions.push({id:'gather-public',label:'Raccogli risorsa'});
     // Environmental mechanisms without private loot or clues. Use a generic
     // control so its availability neither enumerates nor names hidden objects.
     if(!battle&&m.exp?.dungeon.connected&&w.campaign.phase==='encounter'&&!m.exp.retreat){
       const interaction=options.find(c=>c.id==='interact');
       const event=personal(s.controller)?.rooms.find(r=>r.slot===s.id)?.event;
       if(!room.mechanism||interaction&&event&&sharedEvents.has(event))actions.push({id:'environment-public',label:room.mechanism&&interaction?interaction.label:'Interagisci con l’ambiente',confirm:true});
     }
     return [{slot:s.id,player:s.controller,name:s.label,room:here,actions}];
   });
   const canDecline=groupActions.some(c=>c.id==='decline');
   tableRevision=game.revision();
   return tableCache={...(cap?{commander:cap}:{}),...(cap&&canPropose(cap.player)?{route:cap}:{}),
     ...(launch&&actor?{launch:{player:actor,...launch,canDecline}}:{}),
     groups:groupActions.length&&actor?[{player:actor,name:name(actor),actions:groupActions}]:[],units:unit};
 }
 function isTableChoice(player:ID,slot:ID|undefined,id:string):boolean{
   const controls=tableControls();
   if(controls.groups.some(g=>g.player===player&&g.actions.some(x=>x.id===id)))return true;
   if(!slot)return false;
   const u=controls.units.find(u=>u.slot===slot&&u.player===player);
   if(!u)return false;
   if(id==='defend'||id.startsWith('attack:'))return true;
   if(id.startsWith('flee:')){const to=id.slice(5);return publicDungeon().paths.some(e=>e.a===u.room&&e.b===to||e.b===u.room&&e.a===to);}
   if(u.actions.some(a=>a.id===id))return true;
   if(id.startsWith('gather:')&&u.actions.some(a=>a.id==='gather-public'))return true;
   if(id==='interact'&&u.actions.some(a=>a.id==='environment-public')){
     const event=personal(player)?.rooms.find(r=>r.slot===slot)?.event;
     return !!event&&sharedEvents.has(event);
   }
   return false;
 }
 function tableAction(player:ID,slot:ID|undefined,id:string){
   const controls=tableControls();
   const actions=slot?controls.units.find(x=>x.player===player&&x.slot===slot)?.actions:
     controls.groups.find(x=>x.player===player)?.actions;
   if(!actions?.some(x=>x.id===id))return reason('azione pubblica non disponibile');
   if(id==='gather-public'){
     const choice=phoneChoices(player,slot).find(c=>!c.disabled&&c.id.startsWith('gather:'));
     return choice?phoneAction(player,slot,choice.id):reason('raccolta non disponibile');
   }
   if(id==='environment-public')return isTableChoice(player,slot,'interact')?phoneAction(player,slot,'interact'):reason('interazione pubblica non disponibile');
   return phoneAction(player,slot,id);
 }
 function canPropose(p:ID){
   const w=now(),b=w.ballot.turn===w.campaign.turn?w.ballot:null;
   if(w.campaign.phase!=='navigation'||w.campaign.ship.fuel<1)return false;
   const a=navigator(w.campaign,b??ballot(w.campaign.turn),w.effects);
   return !!a&&a.commander===p&&!(b?.proposal&&b.proposer===p&&a.needsSecond);
 }
 function dispatchOptions(p:ID){
   const w=now(),m=mod(),exp=m.exp;
   if(w.campaign.phase!=='encounter'||commander(w.campaign)!==p||!exp||exp.retreat||
     (exp.status!=='prepared'&&(exp.status!=='active'||!exp.dungeon.connected)))return null;
   const capacity=4-w.campaign.slots.filter(s=>s.life==='active'&&s.location!=='ship').length;
   const portraits={commander:1,firstOfficer:2,engineer:3,communications:4,security:5,medic:6,ensign:7};
   const slots=w.campaign.slots.filter(s=>s.location==='ship'&&operational(w.campaign,s)).map(({id,label,role})=>({id,label,portrait:portraits[role]}));
   return capacity>0&&slots.length?{medical:w.campaign.ship.medical,slots,capacity}:null;
 }
 function privateExpeditionBrief(player:ID) {
   const m=mod(),authorized=personal(player);
   if(!authorized)return [];
   const resourceLabel={fuel:'Carburante',medical:'Scorte mediche',materials:'Materiali'};
   return authorized.rooms.map(room=>{
    const combat=m.battles.find(x=>x.room===room.room&&x.active.includes(room.slot));
    const resources=[...new Set(room.deposits.map(d=>resourceLabel[d.resource]))];
    return {slot:room.slot,resources,...(combat?{combat:{round:combat.round,chosen:combat.choices.some(c=>c.slot===room.slot),
      enemies:combat.enemies.flatMap((e,i)=>e.hp>0?[{name:'Nemico '+(i+1),hp:e.hp}]:[])}}:{})};
   });
 }
 function publicMessages() {
   const w=now(),m=mod(), lines:{title:string;text:string}[]=[];
   const e=publicEvent();
   const campaign=w.campaign, decisions=campaign.crewDecisions;
   const roster=(ids:readonly ID[],done:ReadonlySet<ID>)=>{
     const entries=campaign.players.filter(player=>ids.includes(player.id));
     lines.push({title:'Attesa plancia',text:'Risposte ricevute: '+entries.filter(player=>done.has(player.id)).length+'/'+entries.length});
     for(const player of entries)lines.push({title:'Attesa plancia',text:(done.has(player.id)?'✓ ': '⌛ ')+player.name});
   };
   if(replacementsDue(campaign)){
     const eligible=campaign.players.filter(player=>replacementOptions(campaign,player.id).length>0);
     const done=new Set(eligible.filter(player=>replacementOptions(campaign,player.id).every(option=>
       decisions?.replacements.some(entry=>entry.slot===option.slot&&entry.player===player.id))).map(player=>player.id));
     lines.push({title:'Attesa plancia',text:boardChoices().some(choice=>choice.id==='replacement')?
       'Sostituzioni obbligatorie: applicale dalla plancia.':'Sostituzioni obbligatorie: completa le scelte sul telefono.'});
     if(eligible.some(player=>!done.has(player.id)))roster(eligible.map(player=>player.id),done);
     else if(crewBallots(campaign).some(ballot=>ballot.id.startsWith('replacement:')))
       lines.push({title:'Attesa plancia',text:'La votazione è in corso sui telefoni.'});
   }
   const mutiny=m.people.mutiny;
   if(campaign.phase==='mutiny'&&mutiny?.turn===campaign.turn){
     // No participant-level metadata for the secret election or preliminary
     // request: a tally alone is sufficient and contains no vote values.
     if(mutiny.stage==='request')lines.push({title:'Attesa plancia',text:'Consultazione: '+mutiny.requests.length+'/'+Math.max(0,mutiny.electorate.length-1)+' risposte.'});
     if(mutiny.stage==='election')lines.push({title:'Attesa plancia',text:'Votazione: '+mutiny.ballots.length+'/'+mutiny.electorate.length+' risposte.'});
     if(mutiny.stage==='nominations')lines.push({title:'Attesa plancia',text:'Candidature aperte sui telefoni.'});
   }
   if(e.pending){
     const offer=m.events.pending;
     // D12/D13 disclosure is deliberately aggregate. Other events may reveal
     // a private role or decision via the identity or number of participants.
     if(offer&&(offer.id==='D12'||offer.id==='D13')&&offer.candidates.length>=3)
       lines.push({title:'Attesa plancia',text:'Risposte ricevute: '+Object.keys(offer.votes).length+'/'+offer.candidates.length});
     else lines.push({title:'Attesa plancia',text:campaign.localSolo?'Scegli una risposta nella sezione Azioni.':'Chi deve rispondere trova le opzioni sul proprio telefono.'});
   }
   if(campaign.phase==='commanderConfirm'){
     const captain=commander(campaign);
     if(captain)lines.push({title:'Attesa plancia',text:(campaign.players.find(player=>player.id===captain)?.name??'Comandante')+' · Conferma la fine del turno sulla plancia.'});
   }
   if(e.pending)lines.push({title:e.pending.title,text:campaign.localSolo?'Scegli come proseguire.':'In attesa della decisione dell’equipaggio.'});
   if(e.result?.turn===w.campaign.turn)lines.push({title:e.result.title,text:e.result.summary});
   const vote=peoplePublic(w.campaign,m.people).mutiny;
   if(vote)lines.push({title:'Ammutinamento',text:({request:'Chi può votare trova la scelta sul telefono.',nominations:'Candidature aperte.',
     election:'Voto individuale in corso.',passed:'Nessuna richiesta approvata.',retained:'Comando confermato.',elected:'Nuovo comandante eletto.'})[vote.stage]});
   return [...lines,...w.campaign.journal.slice(-12).map(j=>({title:'Turno '+j.turn,text:
     ({death:'Perdita registrata',commandChanged:'Cambio di comando',turnClosed:'Turno concluso',victory:'Destinazione raggiunta',defeat:'Campagna perduta'})[j.kind]}))];
 }
 function personalMessages(player:ID) {
   const w=now(),m=mod(),out=(game.personalView(player)?.messages??[]).map((text,index)=>({id:'journal:'+index,title:'Messaggio personale',text}));
   const p=peoplePersonal(w.campaign,m.people,player),e=privateEvent(player);
   if(e){
     const instructions:Record<string,string>={
       D04:'Puoi tenere il nuovo equipaggiamento oppure ottenere 5 materiali per la nave.',
       D08:'Puoi ottenere 4 scorte mediche per la nave. Se invece vuoi il nuovo equipaggiamento, scegli quale oggetto di un compagno distruggere.',
       D09:'Paga 4 scorte mediche oppure scegli chi resterà in detenzione per 3 turni.',
       D11:'La manutenzione costa 4 materiali. Se rinunci e il guasto è reale, perderete il 20% dello scafo rimasto.',
       D14:'Scegli tra 3 unità di carburante e un carico di 4 materiali e 4 scorte mediche.',
       S04:'Ogni inseguimento costa un’unità di carburante. Puoi interromperlo scegliendo di ritirarti.',
       S08:'Condividi l’indizio con l’equipaggio oppure tienilo segreto per ricevere un equipaggiamento.',
       S09:'Se accetti, la nave consuma 3 unità di carburante e per 3 turni nessuno potrà ammutinarsi.'
     };
     const intro=instructions[e.id]??eventDescriptions[e.id]??EVENTS.find(row=>row.id===e.id)?.intro;
     const prompt=e.substitutes.length?'Nomina un sostituto per continuare. ':
       e.consult.length?(e.id==='D14'?'Prima esprimi la tua preferenza, poi conferma la scelta. ':'Stai dando un consiglio. Il comandante deciderà dopo. '):'';
     const target=e.target&&['D02','D15'].includes(e.id)?w.campaign.slots.find(s=>s.id===e.target)?.label:null;
     out.push({id:'event:'+w.campaign.turn+':'+e.id,title:e.title,text:prompt+(intro??'Scegli come rispondere.')+(target?' L’oggetto appartiene a '+target+'.':'')});
   }
   if(p?.objective)out.push({id:'objective',title:'Obiettivo riservato',text:objectiveInstructions(p.objective.objective,w.campaign.slots.find(slot=>slot.id===p.objective?.target)?.label)});
   if(p?.card)out.push({id:'card:'+w.campaign.turn,title:'Carta riservata',text:p.card.statement});
   if(personal(player)?.specialWarning)out.push({id:'dungeon:'+w.campaign.turn,title:'Avviso riservato al comandante',text:'Dungeon speciale.'});
   return out;
 }
 function publicDungeon() {
   const m=mod(),w=now();if(!m.exp)return {rooms:[],paths:[]};
   const map=expeditionPublic(w.campaign,m.exp,ctx(w,m));
   const rooms:PublicRoom[]=map.rooms.map(r=>r.known?
     {visibility:'known',id:r.id,title:'Stanza '+((r.row-1)*6+r.column),occupants:r.occupants.map(id=>w.campaign.slots.find(s=>s.id===id)?.label??'Membro equipaggio'),occupantRoles:r.occupants.map(id=>w.campaign.slots.find(s=>s.id===id)?.role??'ensign'),column:r.column,row:r.row,mechanism:r.mechanism,hint:r.hasResources?'Risorse rilevate':undefined,
       enemies:Array.from({length:r.enemies},(_,i)=>'Nemico '+(i+1))} as PublicRoom:
     {visibility:'unexplored',id:r.id,column:r.column,row:r.row});
   return {rooms,paths:map.paths};
 }
 return {livePlayerCount:()=>{const s=now().campaign;return s.players.filter(p=>['survivor','pending','absent'].includes(participantStatus(s,p.id))).length;},
   expectedPlayers:()=>{const s=now().campaign;return s.players
   .filter(p=>!p.absent&&['survivor','pending'].includes(participantStatus(s,p.id))).map(p=>p.id);},
   revision:game.revision,publicView:game.publicView,personalView:game.personalView,isPaused:game.isPaused,setPaused:game.setPaused,
   roster:()=>now().campaign.players.map(({id,name})=>({id,name})),
   equipmentLabel:(id:ID)=>{const item=now().catalog.find(x=>x.id===id);return item?({weapon:'Arma',armor:'Armatura',accessory:'Accessorio'}[item.slot]+' · '+({common:'comune',rare:'raro',veryRare:'molto raro'}[item.rarity])):'Equipaggiamento';},
   playerName:(id:ID)=>now().campaign.players.find(p=>p.id===id)?.name??'Giocatore',
   phaseLabel:()=>now().campaign.localSolo&&now().campaign.phase==='mutiny'?'Procedura individuale':phaseName[now().campaign.phase],boardChoices,boardAction,phoneChoices,phoneAction,parallelChoices,demoExpeditionPlan,publicMessages,publicEncounter,personalMessages,publicDungeon,privateExpeditionBrief,
   canPropose,tableControls,tableAction,isTableChoice,publicSignals:()=>publicSignals(now()),
   propose:(p:ID,d:string)=>submit(p,{kind:'propose',destination:d as Coordinate}),
   hide:(clue:ID)=>f2({kind:'hidePuzzle',clue}),
   answer:(p:ID,clue:ID,answer:unknown)=>submit(p,{kind:'answer',clue,answer}),
   setSoloPuzzle:(kind:PuzzleKind)=>{if(now().campaign.localSolo&&['memory','number','symbols','logic'].includes(kind))puzzle=kind;},
   narration:()=>{
     const card=publicEncounter();
     // A private decision has no public introduction. Once resolved, only read its public outcome.
     if(!card?.key||['D04','D08','S08','S09'].includes(card.key))return null;
     return {scope:'public',confirmed:true,epoch,occurrence:'turn-'+now().campaign.turn,
       key:card.key,line:0,phase:'intro',args:{}};
   },
   dispatchOptions,
   dispatch:(p:ID,slots:readonly ID[],medical:number)=>expedition(p,{kind:'dispatch',slots,medical}),
   continueAutomatic,
   automaticStep,autoAvailable:()=>automatic.has(now().campaign.phase),
   planetCommunications:(): 'active'|'interrupted'|null=>{
     const exp=mod().exp;
     return exp?.status==='active'?(exp.dungeon.connected?'active':'interrupted'):null;
   },
   dungeonTheme:()=>{const m=mod(),w=now();return m.exp?expeditionPublic(w.campaign,m.exp,ctx(w,m)).theme:null;},
   terminalView:()=>{
     const w=now(), m=mod();if(!w.campaign.outcome)return null;
     const debt=m.events.log.some(x=>x.id==='S05'&&x.turn===w.campaign.turn&&x.summary.includes('insoluto'));
     const ending:'WIN'|'LOSS_FUEL'|'LOSS_HULL'|'LOSS_CREW'|'LOSS_DEBT'=w.campaign.outcome==='victory'?'WIN':debt?'LOSS_DEBT':w.campaign.ship.hull===0?'LOSS_HULL':
       w.campaign.slots.every(s=>s.life==='eliminated')?'LOSS_CREW':'LOSS_FUEL';
     return {turn:w.campaign.turn,outcome:w.campaign.outcome,ending,traitor:peoplePublic(w.campaign,m.people).permanent};
   },
   narrationSummary:()=>{const ev=publicEvent().result;return ev&&publicEncounter()?.consequence&&ev.turn===now().campaign.turn?
     {scope:'public',confirmed:true,epoch,occurrence:'turn-'+ev.turn,key:ev.id,text:ev.summary}:null;},
   administration:()=>{
     const state=now().campaign;
     if(state.phase!=='boundary'||state.initialBoundary||state.outcome)return null;
     return {players:state.players.filter(p=>['survivor','absent'].includes(participantStatus(state,p.id))),
       slots:state.slots.filter(s=>s.life!=='eliminated').map(({id,label,role,holder,controller})=>({id,label,role,holder,controller})),
       pending:state.crewDecisions?.administration??null};
   },
   administer:(change:AdministrativeChange,contested:boolean)=>contested?f1({kind:'openAdministrationVote',id:'table_'+epoch+'_'+(seq+1),change}):f1(change),
   advancePuzzleClock:(elapsedMs:number)=>positive(elapsedMs)?f2({kind:'tickPuzzles',elapsedMs}):undefined,
   puzzleClockActive:()=>now().challenges.some(ch=>ch.remainingMs!==undefined),
   checkpoint:()=>now().campaign.crewDecisions?.administration?null:game.checkpoint(),
 };
}

/** Only a validated consolidated snapshot on the trusted tablet may be restored. */
export function restoreLocal(snapshot:unknown,epoch:string) {return restore(snapshot,epoch,false);}
export function restoreSolo(snapshot:unknown,epoch:string){return restore(snapshot,epoch,true);}
function restore(snapshot:unknown,epoch:string,solo:boolean) {
 const w=snapshot as W;
 if(!w||!w.campaign||!Number.isInteger(w.random)||w.random<=0||w.random>0xffffffff||
    !w.galaxy||!Array.isArray(w.catalog)||!Array.isArray(w.clues)||!Array.isArray(w.challenges)||
    !w.effects||!w.ballot||!w.passive)throw Error('Incomplete voyage');
 const m=read(w),cfg=m?.config;
 if(!m||!cfg||!['memory','number','symbols','logic'].includes(cfg.puzzle)||!m.people||!m.events||!Array.isArray(m.battles)||!Array.isArray(m.marks))throw Error('Incomplete modules');
 const campaign=w.campaign;
 if((campaign.localSolo===true)!==solo)throw Error('Different campaign mode');
 if(!Array.isArray(campaign.players)||!Array.isArray(campaign.slots)||!campaign.ship||!Array.isArray(campaign.journal)||
    !Array.isArray(campaign.armory)||!Array.isArray(campaign.drops)||!Array.isArray(campaign.personal))throw Error('Incomplete campaign');
 if(campaign.crewFormat!==undefined&&(solo||!validReducedState(campaign)))throw Error('Invalid crew format');
 if(solo&&(campaign.players.length!==1||campaign.slots.length!==1||campaign.players[0]?.absent||
     campaign.slots[0]?.holder!==campaign.players[0]?.id||campaign.slots[0]?.controller!==campaign.players[0]?.id||
     campaign.slots[0]?.assigned!==campaign.players[0]?.id||m.people.permanent||m.people.mutiny||m.people.investigation))throw Error('Invalid solo campaign');
 return startLocal({id:campaign.id,players:campaign.players,assignments:[],baseHp:cfg.baseHp},cfg.puzzle,{epoch,snapshot:w});
}
