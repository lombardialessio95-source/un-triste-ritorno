/** Follows already-public gameplay. Never inspect a personal projection here. */
export type Scene='navigation'|'arrival'|'launch'|'exploration'|'combat'|'event'|'vote'|'trade'|'puzzle'|'summary'|'end'|'ship';
export function sceneFor(phase:string,destination:string|null|undefined,landed:boolean,fighting:boolean,preparing:boolean,privatePuzzle=false):Scene{
 if(phase==='terminal')return 'end';
 if(privatePuzzle)return 'puzzle';
 if(phase==='mutiny')return 'vote';
 if(phase==='navigation')return 'navigation';
 if(phase==='encounter'){
  if(landed)return fighting?'combat':'exploration';
  if(destination==='planet')return preparing?'launch':'arrival';
  if(destination==='merchant')return 'trade';
  if(destination==='event')return 'event';
  return 'arrival';
 }
 if(phase==='operations'&&destination==='merchant')return 'trade';
 if(['boundary','return','commanderConfirm','mirrorPenalty','alienDebt','hiddenFuel','survival','expiry','journal'].includes(phase))return 'summary';
 return 'ship';
}
export const sceneTitle:Record<Scene,string>={navigation:'Rotta galattica',arrival:'Arrivo',launch:'Preparazione dello sbarco',exploration:'Esplorazione',combat:'Combattimento',event:'Evento',vote:'Consultazione',trade:'Commercio',puzzle:'Decifrazione',summary:'Riepilogo del turno',end:'Partita conclusa',ship:'Operazioni di bordo'};
