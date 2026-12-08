import { commandAuthority } from '../f1/crew.js';
import { operational } from '../f1/model.js';
import type { Campaign, ID } from '../f1/model.js';

/** The F4-I-PROT-C grammar after db6196e: an initial statement is mandatory,
 * while every confession is voluntary. Never include hidden truth as evidence. */
export type Card=Readonly<{ speaker:ID; initial:string; real:string; mustLie:boolean; canConfess:boolean }>;
export type World=Readonly<{culprit:ID; cards:readonly Card[]}>;
type Roster=Readonly<{commander:ID; witnesses:readonly ID[]; suspects:readonly ID[]}>;
const validText=(s:string)=>typeof s==='string'&&s.trim().length>0&&s.length<=4096;
const packet=(facts:readonly unknown[])=>JSON.stringify(facts);
function sift(roster:Roster,worlds:readonly World[]) {
  const witnesses=new Set(roster.witnesses), suspects=new Set(roster.suspects);
  if(suspects.size<2||witnesses.size!==roster.witnesses.length||suspects.size!==roster.suspects.length||
    witnesses.has(roster.commander)||[...suspects].some(s=>!witnesses.has(s))||!worlds.length||worlds.length>4096)
    return null;
  if(worlds.some(w=>!suspects.has(w.culprit)||w.cards.length!==witnesses.size||
    new Set(w.cards.map(x=>x.speaker)).size!==witnesses.size||w.cards.some(
      x=>!witnesses.has(x.speaker)||!validText(x.real)||!validText(x.initial)||typeof x.mustLie!=='boolean'||
      typeof x.canConfess!=='boolean'||(x.real!==x.initial)!==x.mustLie||!x.mustLie&&x.canConfess)))return null;
  return worlds;
}
export function auditInvestigation(roster:Roster,worlds:readonly World[]) {
  const admissible=sift(roster,worlds);
  if(!admissible)return {resolution:'invalid' as const,deployable:false as const};
  const groups=new Map<string,Set<ID>>();
  for(const w of admissible) {
    const atoms=w.cards.map(x=>packet([x.speaker,'statement',x.initial])).sort();
    const key=packet(atoms), ids=groups.get(key)??new Set<ID>();
    ids.add(w.culprit);groups.set(key,ids);
  }
  // The no-confession case must already be unique. Voluntary confessions
  // cannot erase the full initial transcript; adding them cannot merge groups.
  const resolution=[...groups.values()].some(ids=>ids.size!==1)?'ambiguous' as const:'unique-in-supplied-domain' as const;
  // No approved complete testimony model or discriminating premise is known.
  // A unique synthetic input alone does not certify an extractable event.
  return {resolution,deployable:false as const};
}
export function investigationEligibility(c:Campaign) {
  const auth=commandAuthority(c);
  if(auth.kind!=='ordinary'&&auth.kind!=='temporary')return {allowed:false as const,reason:'command'};
  const eligible=new Set(c.slots.filter(x=>operational(c,x)&&x.controller!==auth.player).map(x=>x.controller));
  if(eligible.size<2)return {allowed:false as const,reason:'suspects-insufficient'};
  if(Math.floor(c.ship.fuel/2)<1)return {allowed:false as const,reason:'nothing-to-steal'};
  return {allowed:false as const,reason:'no-verified-testimony-model'};
}
