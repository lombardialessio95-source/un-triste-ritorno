import type { InitialResources } from './initial-resources.js';
export const roles = ['commander','firstOfficer','security','engineer','communications','medic'] as const;
export type Principal = typeof roles[number];
export type Specialty = Exclude<Principal,'commander'>;
export type Role = Principal | 'ensign';
export type ID = string;
export type Slot = Readonly<{
  id: ID; incarnation: 1|2; holder: ID; assigned: ID; controller: ID; label: string;
  role: Role; specialty: Specialty | null; originalSpecialty: Specialty | null;
  /** A second full profession on the same body, only for the explicit reduced format. */
  extraProfession?: Specialty;
  /** Permanent command appointment, independent of the body and its professions. */
  commandRank?: boolean;
  deaths: 0|1|2; diedTurn: number|null; life: 'active'|'awaitingReplacement'|'eliminated';
  location: 'ship' | Readonly<{ room: ID }>;
  hp: number; maxHp: number; equipment: readonly ID[]; usedTurn: number;
  unavailable: boolean;
  /** Historical commander slot, excluded from future military succession. */
  formerCommander?: boolean;
}>;
export type Player = Readonly<{ id: ID; name: string; absent: boolean }>;
export type Ship = Readonly<{ hull:number; fuel:number; materials:number; medical:number }>;
export const procedures = ['opening','mutiny','emergency','navigation','encounter','operations','passiveIntercept',
  'return','commanderConfirm','mirrorPenalty','alienDebt','hiddenFuel','survival','expiry','journal','boundary'] as const;
export type Phase = typeof procedures[number] | 'terminal';
export type Entry = Readonly<{ turn:number; kind:'death'|'commandChanged'|'turnClosed'|'victory'|'defeat'; slot?:ID }>;
export type ControlTransfer = Readonly<{slot:ID; holder:ID}>;
export type TemporaryTransfer = Readonly<{slot:ID; controller:ID}>;
export type AdministrativeChange =
  | Readonly<{kind:'definitiveControl'; transfers:readonly ControlTransfer[]}>
  | Readonly<{kind:'temporaryControl'; absent:readonly ID[]; transfers:readonly TemporaryTransfer[]}>;
export type CrewDecisions = Readonly<{
  votes:readonly Readonly<{ballot:string; player:ID; choice:ID}>[];
  replacements:readonly Readonly<{slot:ID; player:ID; role:Specialty}>[];
  administration?:Readonly<{id:ID; change:AdministrativeChange}>;
  closedAdministration?: readonly ID[];
}>;
export type Campaign = Readonly<{
  schema:'utr-f1/1'; id:ID; players:readonly Player[]; slots:readonly Slot[];
  turn:number; phase:Phase; ship:Ship; journal:readonly Entry[];
  armory:readonly ID[]; drops:readonly Readonly<{ room:ID; item:ID }>[];
  personal:readonly Readonly<{ recipient: ID; text:string }>[]; outcome:'victory'|'defeat'|null;
  /** Explicit experimental device-local campaign, never accepted by the phone session. */
  localSolo?: true;
  crewFormat?: 'reduced-v1';
  /** Distinguishes initial boundary from ordinary turn closure. */
  initialBoundary:boolean;
  crewDecisions?: CrewDecisions;
}>;
export type Setup = Readonly<{
  initialResources?: InitialResources;
  id:ID; players:readonly Readonly<{id:ID;name:string}>[];
  assignments:readonly Readonly<{id:ID;holder:ID;label:string;role:Role;specialty?:Specialty;extraProfession?:Specialty}>[];
  /** Explicit catalog, no default for the indicative values in rule 31. */
  baseHp: Readonly<Record<Role,number>>;
  crewFormat?: 'reduced-v1';
}>;
export type Decision = Readonly<{ state:Campaign; reason?:string }>;
export const validId = (v:unknown):v is ID => typeof v==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(v);
export const natural = (v:unknown):v is number => typeof v==='number' && Number.isSafeInteger(v) && v>=0;
export const positive = (v:unknown):v is number => natural(v) && v>0;
export const reject = (state:Campaign,reason:string):Decision => ({state,reason});
export const getSlot = (state:Campaign,id:ID) => state.slots.find(s=>s.id===id);
export const getPlayer = (state:Campaign,id:ID) => state.players.find(p=>p.id===id);
export const alive = (s:Slot) => s.life==='active';
export const operational = (state:Campaign,s:Slot) => alive(s) && !s.unavailable && getPlayer(state,s.controller)?.absent===false;
export const fullProfession=(s:Pick<Slot,'role'|'extraProfession'>,role:Principal)=>s.role===role||s.extraProfession===role;
export const supports=(s:Pick<Slot,'role'|'extraProfession'|'specialty'>,role:Principal)=>
  fullProfession(s,role)||s.role==='ensign'&&s.specialty===role;
export const commandingSheet=(s:Pick<Slot,'role'|'commandRank'>)=>s.commandRank??s.role==='commander';
export const militaryGrade=(s:Pick<Slot,'role'|'commandRank'|'extraProfession'>):Role=>
  commandingSheet(s)?'commander':s.role==='commander'?(s.extraProfession??'ensign'):s.role;
export const stable = (a:Slot,b:Slot) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
export function frozen<T>(value:T):T {
  if(value && typeof value==='object' && !Object.isFrozen(value)) {
    for(const item of Object.values(value)) frozen(item);
    Object.freeze(value);
  }
  return value;
}
export function append(state:Campaign,kind:Entry['kind'],slot?:ID):Campaign {
  return {...state,journal:[...state.journal,slot===undefined ? {turn:state.turn,kind} : {turn:state.turn,kind,slot}]};
}

/** F2–F4 supply a pure serializable RNG and keep the resulting state with their effects.
 * No algorithm or random gameplay rule is selected by F1. */
export interface RandomPort<S> {
  between(state:S,minInclusive:number,maxInclusive:number):Readonly<{state:S; value:number}>;
}
export function sample<S>(port:RandomPort<S>,state:S,min:number,max:number) {
  if(!natural(min)||!natural(max)||min>max)throw Error('rng-range');
  const next=port.between(state,min,max);
  if(!natural(next.value)||next.value<min||next.value>max)throw Error('rng-result');
  return next;
}
