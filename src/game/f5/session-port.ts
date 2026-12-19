import type { InitialResources } from '../f1/initial-resources.js';
import {startLocal,restoreLocal} from './local-session.js';
import {setup,suggest,specialties,professionLabel,reducedSetup} from './local-config.js';
import type {Digit,Coordinate,PuzzleKind,PuzzleTiming} from '../f2/index.js';
import type { Pair } from '../f1/reduced-crew.js';
import type {Specialty,AdministrativeChange} from '../f1/index.js';
import {prepareRoster} from '../../saves/recovery.js';
import {genesisDomain} from '../../saves/persistent.js';
import {canonical,type GameRequest,type GameReceipt,type GameplayPort} from '../../network/gameplay-port.js';

export const DOMAIN_VERSION='utr-f5-1';
type Motor=ReturnType<typeof startLocal>;
const digits=['1','2','3','4','5','6','7','8','9'] as const;
const isCoordinate=(v:unknown):v is Coordinate=>typeof v==='string'&&/^[1-9]{3}$/.test(v);
const string=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=160;
export async function prepareGame(names:readonly string[],holders:readonly string[]|undefined=undefined,focus:readonly Specialty[]=Array.from({length:Math.max(0,names.length-6)},(_,i)=>specialties[i%specialties.length]!),puzzle:PuzzleKind='memory',puzzleTiming?:PuzzleTiming,chosenCodes?:readonly string[],crew?:Readonly<{pairs:readonly Pair[];holders?:readonly string[]}>,initialResources?:InitialResources){
 const campaignId=crypto.randomUUID(),prepared=await prepareRoster(campaignId,names,chosenCodes);
 const roster=prepared.checkpoint.players!;
 const base=(!holders||crew)&&names.length<=5?reducedSetup(names,crew?.pairs,crew?.holders):setup(names.length,names,holders??suggest(names.length),focus);
 const mapped={...base,...(initialResources===undefined?{}:{initialResources}),id:campaignId,players:roster.map(p=>({id:p.playerId,name:p.name})),
  assignments:base.assignments.map(a=>({...a,holder:roster[Number(a.holder.slice(1))]?.playerId??''}))};
 const motor=startLocal(mapped,puzzle,{epoch:crypto.randomUUID(),seed:crypto.getRandomValues(new Uint32Array(1))[0]||1,...(puzzleTiming?{puzzleTiming}:{})});
 const initial=motor.checkpoint();if(!initial||initial.kind!=='initial')throw Error('Missing initial boundary');
 return {...prepared,checkpoint:await genesisDomain(campaignId,roster,DOMAIN_VERSION,initial.snapshot)};
}
export function prepareGameWithCodes(names:readonly string[],codes:readonly string[]){
 return prepareGame(names,undefined,undefined,undefined,undefined,codes);
}
export class SessionMotor implements GameplayPort{
 private readonly motor:Motor;
 private readonly seen=new Map<string,{intent:string;receipt:GameReceipt}>();
 private paused=true;
 constructor(snapshot:unknown,private readonly epoch:string,private readonly demoCaptain?:string){this.motor=restoreLocal(snapshot,epoch);this.motor.setPaused(true);}
 revision(){return this.motor.revision();}
 livePlayerCount(){return this.motor.livePlayerCount();}
 expectedPlayers(){return this.motor.expectedPlayers();}
 setPaused(value:boolean){this.paused=value;this.motor.setPaused(value);}
 parallelChoices(player:string){return this.motor.parallelChoices(player);}
 checkpoint(){return this.motor.checkpoint();}
 hostView(){return {administration:this.motor.administration(),clockActive:this.motor.puzzleClockActive(),autoAvailable:this.motor.autoAvailable(),autoStep:this.motor.automaticStep(),publicControls:this.motor.tableControls()};}
 phoneSharedView(){const {phase,turn}=this.motor.publicView('1');return {phase,turn,planetCommunications:this.motor.planetCommunications()};}
 publicView(){
  const m=this.motor,p=m.publicView('1'),d=m.publicDungeon();
  return {turn:p.turn,phase:p.phase,destination:p.destination,outcome:p.outcome,ship:p.ship,phaseLabel:m.phaseLabel(),
   sectors:digits.map(sector=>({sector,cells:m.publicView(sector).map})),messages:m.publicMessages(),encounter:m.publicEncounter(),publicSignals:m.publicSignals(),choices:m.boardChoices(),dungeon:d.rooms,dungeonPaths:d.paths,narration:m.narration(),narrationSummary:m.narrationSummary(),dungeonTheme:m.dungeonTheme(),planetCommunications:m.planetCommunications(),terminal:m.terminalView()};
 }
 private isPersonalMovement(slot:string|undefined,id:string){return !!slot&&(/^(?:move|flee):/.test(id)||id==='return');}
 private loyal(player:string,id:string){
  if(!this.demoCaptain||player===this.demoCaptain)return true;
  return !/^(?:request:yes$|nominate$|vote:|reject:|crewVote:[0-9]+:reject$)/.test(id);
 }
 personalView(player:string){
  const m=this.motor,p=m.personalView(player);if(!p)return null;
  const all=(slot:string|undefined)=>m.phoneChoices(player,slot).filter(c=>this.loyal(player,c.id));
  const personal=(slot:string|undefined)=>all(slot).filter(c=>this.isPersonalMovement(slot,c.id)||!m.isTableChoice(player,slot,c.id));
  const parallel=this.demoCaptain&&player!==this.demoCaptain?m.parallelChoices(player):null;
  const demoMove=this.demoCaptain&&player!==this.demoCaptain?m.demoExpeditionPlan(player,this.demoCaptain):undefined;
  const assists=parallel?[...p.slots.map(s=>s.id),undefined].flatMap(slot=>all(slot).filter(c=>!c.disabled&&
    (!/^(?:attack:|defend$)/.test(c.id)||parallel.has(JSON.stringify([slot??null,c.id]))))
    .map(c=>({id:c.id,slot:slot??''}))):null;
  return {name:m.playerName(player),...(assists?{demoAssists:assists,...(demoMove?{demoMove}:{})}:{}),characters:p.slots.map(s=>({id:s.id,name:s.label,role:professionLabel(s),portrait:({commander:1,firstOfficer:2,engineer:3,communications:4,security:5,medic:6,ensign:7} as const)[s.role],stats:[{label:'PV',value:s.hp+' / '+s.maxHp},{label:'Stato',value:s.life==='active'?(s.unavailable?'Non disponibile':'Operativo'):s.life==='awaitingReplacement'?'In attesa di sostituzione':'Fuori gioco'}],equipment:s.equipment.map(m.equipmentLabel)})),
   choices:p.slots.map(s=>({slot:s.id,actions:personal(s.id)})),general:personal(undefined),
   messages:m.personalMessages(player),expeditionBrief:m.privateExpeditionBrief(player),challenges:p.challenges};
 }
 private run(actor:string|null,q:GameRequest,apply:()=>string|undefined):GameReceipt{
  const reply=(status:string):GameReceipt=>({status,revision:this.revision()});
  if(q.epoch!==this.epoch)return reply('invalid');
  const key=JSON.stringify([actor,q.id]),intent=canonical(q.action),old=this.seen.get(key);
  if(old)return old.intent===intent?{...old.receipt,status:'replay',original:old.receipt.status}:reply('collision');
  if(this.paused)return reply('paused');
  if(q.revision!==this.revision())return reply('stale');
  const result=apply(),r=reply(result?'rejected':'accepted');this.seen.set(key,{intent,receipt:r});return r;
 }
 submit(player:string,q:GameRequest):GameReceipt{
  return this.run(player,q,()=>{
   const a=q.action as {kind?:unknown;id?:unknown;slot?:unknown;coordinate?:unknown;slots?:unknown;medical?:unknown;clue?:unknown;answer?:unknown};
   const m=this.motor,p=m.personalView(player);
   if(!a||!p)return 'invalid';
   const slot=string(a.slot)&&p.slots.some(s=>s.id===a.slot)?a.slot:undefined;
   if(a.slot!==undefined&&!slot)return 'slot';
   switch(a.kind){
    case 'choice':{
     if(!string(a.id)||!this.loyal(player,a.id)||!m.phoneChoices(player,slot).some(c=>c.id===a.id&&!c.disabled))return 'choice';
     if(!this.isPersonalMovement(slot,a.id)&&m.isTableChoice(player,slot,a.id)){
       const demoMayAssist=!!this.demoCaptain&&player!==this.demoCaptain&&/^(?:attack:|defend$)/.test(a.id)&&
          m.parallelChoices(player).has(JSON.stringify([slot??null,a.id]));
       if(!demoMayAssist)return 'table-only';
     }
     return m.phoneAction(player,slot,a.id);
    }
    case 'propose':case 'dispatch':return 'table-only';
    case 'hide':return string(a.clue)&&p.challenges.some(c=>c.clue===a.clue&&c.stage==='reveal')?m.hide(a.clue):'challenge';
    case 'answer':return string(a.clue)&&p.challenges.some(c=>c.clue===a.clue&&c.stage==='answer')?m.answer(player,a.clue,a.answer):'challenge';
    default:return 'invalid';
   }
  });
 }
 // Tablet-only trusted procedure; never reachable from phone inbox.
 host(q:GameRequest):GameReceipt{
  return this.run(null,q,()=>{
   const a=q.action as {id?:unknown;kind?:unknown;change?:unknown;contested?:unknown;elapsedMs?:unknown;coordinate?:unknown;actor?:unknown;player?:unknown;slot?:unknown;slots?:unknown;medical?:unknown}|null;
   if(!a)return 'invalid';
   const m=this.motor;
   if(a.kind==='public-route')
    return string(a.player)&&m.canPropose(a.player)&&isCoordinate(a.coordinate)?m.propose(a.player,a.coordinate):'command';
   if(a.kind==='public-launch'){
    const d=string(a.player)?m.dispatchOptions(a.player):null;
    if(!d||!string(a.player)||!Array.isArray(a.slots)||a.slots.length<1||a.slots.length>d.capacity||
       new Set(a.slots).size!==a.slots.length||!a.slots.every(id=>d.slots.some(s=>s.id===id))||
       typeof a.medical!=='number'||!Number.isSafeInteger(a.medical)||a.medical<0||a.medical>d.medical)return 'dispatch';
    return m.dispatch(a.player,a.slots as string[],a.medical);
   }
   if(a.kind==='public-action')
    return string(a.actor)&&string(a.id)&&(a.slot===undefined||string(a.slot))?m.tableAction(a.actor,a.slot,a.id):'invalid';
   if(a.kind==='tick')return this.motor.puzzleClockActive()&&typeof a.elapsedMs==='number'&&Number.isSafeInteger(a.elapsedMs)&&a.elapsedMs>0?this.motor.advancePuzzleClock(a.elapsedMs):'timer';
   if(a.kind==='automatic')return this.motor.autoAvailable()?this.motor.continueAutomatic():'phase';
   if(a.kind==='administration'){
    if(!this.motor.administration()||typeof a.contested!=='boolean'||!a.change||typeof a.change!=='object')return 'administration';
    const c=a.change as AdministrativeChange;
    if(!['temporaryControl','definitiveControl'].includes(c.kind)||!Array.isArray(c.transfers)||c.kind==='temporaryControl'&&!Array.isArray(c.absent))return 'administration';
    return this.motor.administer(c,a.contested);
   }
   return string(a.id)&&this.motor.boardChoices().some(c=>c.id===a.id&&!c.disabled)?this.motor.boardAction(a.id):'choice';
  });
 }
}
