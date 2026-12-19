import type {Objective} from '../f4/people-state.js';

const objectiveNames:Record<Objective,string>={
 saboteur:'Sabotatore',deserter:'Disertore',usurper:'Usurpatore',assassin:'Assassino',conspirator:'Cospiratore',
};
export function objectiveName(objective:Objective):string{return objectiveNames[objective]??'Obiettivo personale';}
export function objectiveInstructions(objective:Objective,target?:string):string {
 const instructions:Record<Objective,string>={
  saboteur:'Il tuo obiettivo è la distruzione della nave.',
  deserter:'Il tuo obiettivo è causare l’esaurimento definitivo del carburante.',
  usurper:'Raggiungi la destinazione finale come comandante definitivo.',
  assassin:target?'Il tuo bersaglio è '+target+'. Conta solo la sua eliminazione definitiva; una sostituzione non cambia il bersaglio.':'Il tuo obiettivo è l’eliminazione definitiva del bersaglio assegnato.',
  conspirator:'Devono avvenire almeno tre cambi di comando definitivi per ammutinamento. Le successioni militari non contano.',
 };
 return objectiveName(objective)+' · '+instructions[objective];
}
export const endingNames={
 WIN:'La nave ha raggiunto la destinazione finale.',
 LOSS_FUEL:'Carburante esaurito senza possibilità di recupero.',
 LOSS_HULL:'Lo scafo è stato distrutto.',
 LOSS_CREW:'L’intero equipaggio è stato eliminato.',
 LOSS_DEBT:'Il debito alieno non è stato saldato.',
} as const;
