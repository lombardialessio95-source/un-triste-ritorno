const stages = [
  ['Inizio', 'boundary', 'opening', 'mutiny', 'emergency'],
  ['Rotta', 'navigation'],
  ['Arrivo', 'encounter'],
  ['A bordo', 'operations', 'passiveIntercept'],
  ['Rientro', 'return', 'commanderConfirm', 'mirrorPenalty', 'alienDebt', 'hiddenFuel', 'survival', 'expiry', 'journal']
] as const;

export function phaseHeading(phase:string) {
  return stages.find(([, ...keys])=>keys.some(key=>key===phase))?.[0]??(phase==='terminal'?'Fine partita':'');
}

export function flightPath(phase:string) {
  const rail=document.createElement('ol');
  rail.className='flight-path';
  rail.setAttribute('aria-label','Fasi del turno');
  const current=stages.findIndex(([, ...keys])=>keys.some(key=>key===phase));
  rail.hidden=current<0;
  stages.forEach(([label],index)=>{
    const step=document.createElement('li');
    step.textContent=label;
    if(index===current)step.setAttribute('aria-current','step');
    rail.append(step);
  });
  return rail;
}
