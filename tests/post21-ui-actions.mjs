/** Browser playtest policy: each participant reads only their own visible controls.
 * Never reads game objects, identity, transport, storage, hidden DOM, or seed. */
const sessions=new WeakMap();
const action=(locator,category,detail)=>({locator,category,...(detail??{})});
async function find(surface,pattern){
 for(const el of await surface.getByRole('button',{name:pattern,exact:typeof pattern==='string'}).all()){
  if(await el.isVisible().catch(()=>false)&&await el.isEnabled().catch(()=>false))return el;
 }
 return null;
}
async function priorities(surface,patterns,category){
 for(const pattern of patterns){const el=await find(surface,pattern);if(el)return action(el,category);}
 return null;
}
async function visibleText(el){return await el.isVisible().catch(()=>false)?(await el.innerText()).trim():'';}
const symbols={'◇':'diamante','○':'cerchio','△':'triangolo','□':'quadrato','✦':'stella','✚':'croce','♧':'trifoglio','♢':'rombo','♤':'picca'};
const memories=memory=>memory.puzzles??=new WeakMap();
async function puzzleAction(phone,memory){
 const puzzle=phone.locator('.phone-puzzle').first();
 if(!await puzzle.isVisible().catch(()=>false)){memories(memory).delete(phone);return null;}
 const tiles=puzzle.locator('.phone-puzzle-tiles li');
 const reveal=await find(puzzle,'Nascondi la sequenza');
 if(reveal){
  const shown=await tiles.allInnerTexts();
  if(shown.length)memories(memory).set(phone,shown);
  return action(reveal,'memorizzazione');
 }
 const ready=await find(puzzle,'Conferma risposta');
 if(ready)return action(ready,'decifrazione');
 const number=puzzle.getByLabel('Numero successivo',{exact:true});
 if(await number.isVisible().catch(()=>false)){
  const [a,b,...rest]=(await tiles.allInnerTexts()).map(Number);
  const next=(rest.at(-1)??b)+b-a;
  if(Number.isSafeInteger(next)&&next>=0&&await number.inputValue()!==String(next))return action(number,'risposta numerica',{value:String(next)});
  return null;
 }
 const clues=await puzzle.getByRole('listitem').allInnerTexts();
 const edges=clues.map(text=>text.match(/^(.+) viene prima di (.+)$/)).filter(Boolean);
 let plan=memories(memory).get(phone);
 if(edges.length){
  const tokens=new Set(edges.flatMap(m=>[m[1],m[2]])), order=[];
  while(tokens.size){
   const next=[...tokens].find(item=>!edges.some(m=>m[2]===item&&tokens.has(m[1])));
   if(!next)return null;
   order.push(next);tokens.delete(next);
  }
  plan=order;
 }
 const have=await puzzle.locator('.phone-puzzle-answer li').allInnerTexts();
 if(plan&&have.length<plan.length){
  const x=plan[have.length],pick=await find(puzzle,'Aggiungi '+(symbols[x]??x));
  if(pick)return action(pick,'scelta nella decifrazione');
 }
 return null;
}
async function dungeonAction(tablet,phones,memory){
 const map=tablet.locator('#game-dungeon');
 if(!await map.isVisible().catch(()=>false))return null;
 const picked=map.locator('.f5-dungeon-members button[aria-pressed=true]').first();
 if(!await picked.isVisible().catch(()=>false)){
  return priorities(map,[/^Scegli .*Sicurezza.* dall’equipaggio$/, /^Scegli .+ dall’equipaggio$/],'selezione pedina');
 }
 const unit=(await picked.innerText()).trim(), book=(memory.expedition??=new Map());
 const chart=book.get(unit)??{links:new Map(),visits:new Map(),steps:0};
 book.set(unit,chart);
 const actions=map.getByRole('group',{name:'Azioni disponibili del personaggio'});
 for(const phone of phones){
  const power=await priorities(phone,[/^Attacco potenziato contro il nemico \d+$/,/^Immobilizza il nemico \d+$/,/^Indebolisci il nemico \d+$/],'abilità professionale');
  if(power)return power;
 }
 const gather=await priorities(actions,[/^Raccogli risorsa/,/^Recupera .+ nel bottino$/],'raccolta della spedizione');
 if(gather)return gather;
 const attack=await priorities(actions,[/^Attacca il nemico \d+$/],'combattimento');
 if(attack)return attack;
 // Only player-visible room titles and movement buttons. Infer paths from
 // actually visited rooms, never extrapolate from backdrop or unrevealed rooms.
 const titles=await map.locator('svg title').allTextContents();
 const here=titles.find(t=>t.includes('Equipaggio:')&&t.includes(unit))?.match(/^Stanza (\d+)/)?.[1];
 if(!here)return null;
 const movements=new Map();
 for(const button of await actions.getByRole('button',{name:/^(Entra nella stanza \d+|Torna all’ingresso)$/}).all()){
  if(!await button.isVisible()||!await button.isEnabled())continue;
  const text=(await button.innerText()).trim(),dest=text.match(/\d+/)?.[0]??'1';
  movements.set(dest,button);
 }
 chart.links.set(here,[...movements.keys()]);
 if(chart.last!==here){
  chart.last=here;chart.steps++;chart.visits.set(here,(chart.visits.get(here)??0)+1);
 }
 // Short sorties for a fragile crew. Favor unseen rooms, then use a known
 // route back. Courage is not mandatory; an unreachable return is a blocker.
 const unseen=[...movements].find(([dest])=>!chart.visits.has(dest));
 if(chart.steps<(memory.risky?7:5)&&unseen)return action(unseen[1],'esplorazione');
 const home=await find(actions,'Rientra sulla nave');
 if(home)return action(home,'rientro');
 const queue=[...movements.keys()].map(dest=>[dest,dest]),seen=new Set([here]);
 while(queue.length){
  const [room,first]=queue.shift();if(seen.has(room))continue;seen.add(room);
  if(room==='1')return action(movements.get(first),'ritorno all’ingresso');
  for(const next of chart.links.get(room)??[])queue.push([next,first]);
 }
 return unseen?action(unseen[1],'esplorazione di un percorso di uscita'):null;
}
async function publicFuel(tablet){
 const tile=tablet.locator('.f5-resources .f5-panel').filter({has:tablet.locator('dt').getByText('Carburante',{exact:true})}).first();
 const n=await visibleText(tile.locator('dd'));
 return /^\d+$/.test(n)?Number(n):null;
}
const agendas=memory=>memory.actorAgendas??=new WeakMap();
async function ownDossier(phone,memory){
 if(!memory.risky||agendas(memory).has(phone))return null;
 const diary=phone.locator('.f5-phone-diary').first();
 if(!await diary.isVisible().catch(()=>false))return null;
 const summary=diary.locator('summary').first();
 if(await diary.getAttribute('open')===null)return action(summary,'apertura diario personale');
 const privateCard=diary.locator('.f5-message').filter({has:phone.getByRole('heading',{name:'Obiettivo riservato',exact:true})}).first();
 const line=await visibleText(privateCard.locator('p'));
 // This stays exclusively in that actor's WeakMap entry. Nothing from the
 // card is returned, printed, serialized, or consulted by another phone.
 const titles={sabotatore:'saboteur',disertore:'deserter',usurpatore:'usurper',assassino:'assassin',cospiratore:'conspirator'};
 const label=line.match(/^[A-Za-z]+/)?.[0]?.toLowerCase()??'';
 const own=titles[label]??(['saboteur','deserter','usurper','assassin','conspirator'].includes(label)?label:null);
 agendas(memory).set(phone,own);
 return line?{evidence:true}:null;
}
export async function consultationChoice(phone,memory={}){
 const own=agendas(memory).get(phone);
 return find(phone,memory.risky&&['usurper','conspirator'].includes(own)?'Chiedi ammutinamento':'Non chiedere ammutinamento');
}
async function nextAction(tablet,phones,memory){
 const turn=await visibleText(tablet.locator('#post17-turn'));
 if(turn&&turn!==memory.turn){memory.turn=turn;memory.expedition=new Map();}
 for(const phone of phones){const result=await puzzleAction(phone,memory);if(result)return result;}
 for(const phone of phones){
  const decipher=await priorities(phone,[/^Decifra l’indizio \d+$/],'apertura indizio');
  if(decipher)return decipher;
 }
 for(const phone of phones){
  const dossier=await ownDossier(phone,memory);if(dossier)return dossier;
  const ballots=await priorities(phone,[/^Candida /,/^Vota /], 'candidatura o voto personale');
  if(ballots)return ballots;
 }
 const fuel=await publicFuel(tablet);
 const launch=tablet.locator('#post19-launch');
 const launchNow=await find(launch,'Invia e sbarca');
 if(launchNow)return action(launchNow,'invio spedizione');
 if(await launch.isVisible().catch(()=>false)&&await launch.getByRole('button',{name:'Invia e sbarca',exact:true}).isVisible().catch(()=>false)){
  const who=await priorities(launch,fuel!==null&&fuel<=6?
    [/Ingegnere/,/Sicurezza/,/Comandante/,/Medico/] :
    [/Sicurezza/,/Ingegnere/,/Comandante/,/Medico/], 'equipaggio della spedizione');
  if(who)return who;
  const portrait=launch.locator('button[aria-pressed="false"]:visible:enabled').first();
  if(await portrait.isVisible().catch(()=>false))return action(portrait,'equipaggio disponibile anche senza specialista');
  const decline=await find(tablet,'Non scendere sul pianeta');
  if(decline)return action(decline,'rinuncia allo sbarco senza equipaggio disponibile');
 }
 const expedition=await dungeonAction(tablet,phones,memory);if(expedition)return expedition;
 const publicTitle=await visibleText(tablet.locator('#post20-event-title'));
 if(publicTitle){
  for(const phone of phones){
   const motive=agendas(memory).get(phone), hostile=['saboteur','deserter'].includes(motive);
   const mayRisk=memory.risky&&fuel!==null&&fuel>=4&&/segnale disperato|debito alieno|attacco pirata/i.test(publicTitle);
   const panel=phone.locator('#surface[data-ready="true"] .f5-phone-actions');
   const visibleChoices=await panel.locator('button:visible:enabled').allTextContents();
   if(!visibleChoices.length)continue;
   const decisionScope=JSON.stringify([turn,publicTitle,visibleChoices]);
   const attempt=memory.eventAttempts?.get(phone);
   const count=attempt?.scope===decisionScope?attempt.count:0;
   if(count>=2||count===1&&Date.now()-attempt.at<1800)continue;
   const decision=await priorities(panel,[
    ...(mayRisk?['Suggerisci: Accetta','Suggerisci: Insegui','Accetta','Insegui']:[]),
    ...(hostile&&/patto segreto/i.test(publicTitle)?['Tradisci']:[]),
    ...(hostile?['Conserva l’indizio in segreto']:[]),
    /^Nomina come sostituto: /,/^Suggerisci: Rinuncia$/,/^Suggerisci: Ritirati$/,/^Suggerisci: /,
    'Condividi l’indizio','Conserva l’indizio in segreto','Rinuncia','Ritirati','Prendi i materiali','Prendi il carburante',
    'Prendi le scorte','Ricevi le scorte mediche','Paga 4 scorte mediche','Collabora','Tradisci','Ritira l’offerta',
    'Offri 0 unità di carburante','Disobbedisci','Accetta','Insegui',/^Detieni /,/^Scegli .* di /,
    /^(Comandante|Primo ufficiale|Ingegnere|Comunicazioni|Medico|Sicurezza)(?: \/ .+)?$/i,
    ...(/verdetto/i.test(publicTitle)?[/^(Ada|Bruno|Carla|Dario|Elena|Fabio)$/]:[])
   ], 'risposta personale all’evento');
   if(decision)return {...decision,publicTitle,eventPhone:phone,decisionScope,count};
  }
 }
 for(const phone of phones){
  const attempts=(memory.optionalAttempts??=new WeakMap());
  if(attempts.get(phone)===turn)continue;
  const urgent=await priorities(phone,[/^Approva [1-9]{3}$/,/^Sostituzione /,/^Successione militare: /,/^Nomina come sostituto: /,
   /^Suggerisci: Ripara lo scafo$/,/^Suggerisci: Cura l’equipaggio$/,/^Riparazione straordinaria: Ripara lo scafo$/,
   /^Ripara lo scafo$/,/^Cura (?!il nemico).+$/,/^Equipaggia (?:Arma|Armatura|Accessorio) \(/], 'azione utile sul terminale');
  if(urgent)return {...urgent,optionalPhone:phone,optionalTurn:turn};
 }
 if(fuel!==null&&fuel>=8&&!memory.marketDone){
  for(const phone of phones){
   const buy=await priorities(phone,[/^Compra (?:arma|armatura|accessorio)$/i], 'acquisto di equipaggiamento');
   if(buy)return {...buy,markMarket:true};
  }
 }
 return null;
}
export async function chooseEncounterAction(tablet,phones,memory={}){
 const chosen=await nextAction(tablet,phones,memory);
 return chosen?.value===undefined?(chosen?.locator??null):null;
}
export async function playAvailable({tablet,phones,click,trace,memory}){
 if(!memory){memory=sessions.get(tablet)??{};sessions.set(tablet,memory);}
 const pick=await nextAction(tablet,phones,memory);if(!pick)return false;
 if(pick.evidence){trace?.({type:'private-objective-rendered',category:'dossier personale visibile'});return false;}
 const done=pick.value===undefined?await click(pick.locator):await pick.locator.fill(pick.value).then(()=>true);
 if(done!==false){if(pick.optionalPhone)memory.optionalAttempts.set(pick.optionalPhone,pick.optionalTurn);if(pick.eventPhone)(memory.eventAttempts??=new WeakMap()).set(pick.eventPhone,{scope:pick.decisionScope,count:pick.count+1,at:Date.now()});if(pick.markMarket)memory.marketDone=true;trace?.({type:'action',category:pick.category,...(pick.publicTitle?{event:pick.publicTitle,retry:pick.count>0}:{})});return true;}
 return false;
}
