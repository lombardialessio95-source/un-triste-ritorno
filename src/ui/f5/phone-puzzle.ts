/** Only the server-confirmed private prompt is rendered, never a stored solution. */
export type PhoneChallenge=Readonly<{
 clue:string;stage:'reveal'|'answer';remainingMs?:number;
 puzzle:Readonly<{kind:string;length?:number;sequence?:readonly string[];prefix?:readonly number[];
   tokens?:readonly string[];before?:readonly (readonly string[])[]}>;
}>;
type Draft=Map<string,string|boolean>;
type PuzzleIntents=Readonly<{canSend:()=>boolean;hide:(clue:string)=>void;answer:(clue:string,value:number|string[])=>void}>;
const symbols={'◇':'diamante','○':'cerchio','△':'triangolo','□':'quadrato','✦':'stella','✚':'croce','♧':'trifoglio','♢':'rombo','♤':'picca'};
const digits=Array.from('123456789');
const names={memory:'Memorizza la sequenza',symbols:'Riproduci i simboli',number:'Completa la sequenza numerica',logic:'Metti in ordine le lettere'} as const;
const isSymbol=(x:string):x is keyof typeof symbols=>Object.hasOwn(symbols,x);
const word=(x:string)=>isSymbol(x)?symbols[x]:x;
export function phonePuzzle(challenge:PhoneChallenge,draft:Draft,intents:PuzzleIntents,doc=document){
 const {clue,stage,puzzle,remainingMs}=challenge, section=doc.createElement('section');section.className='phone-puzzle';
 const text=<K extends keyof HTMLElementTagNameMap>(tag:K,value:string)=>{
  const e=doc.createElement(tag);e.textContent=value;return e;
 };
 const add=(...nodes:Node[])=>section.append(...nodes);
 const group=(className:string)=>{const a=doc.createElement('div');a.className=className;return a;};
 const action=(label:string,callback:()=>void,command=false)=>{
  const b=text('button',label);b.type='button';
  if(command)b.dataset.puzzleCommand='true';
  b.onclick=()=>{if(!command||intents.canSend())callback();};return b;
 };
 const tiles=(items:readonly string[])=>{
  const list=doc.createElement('ol');list.className='phone-puzzle-tiles';
  for(const item of items){const tile=text('li',item);tile.setAttribute('aria-label',word(item));list.append(tile);}
  return list;
 };
 const values=Object.hasOwn(names,puzzle.kind)?names[puzzle.kind as keyof typeof names]:'Decifrazione';
 add(text('h2',values));
 if(typeof remainingMs==='number'&&Number.isFinite(remainingMs)){
  const remaining=Math.max(0,Math.ceil(remainingMs/1000)), timer=text('p','Tempo residuo: '+remaining+' s');
  timer.setAttribute('role','timer');add(timer);
 }else add(text('p','Nessun conto alla rovescia per questa fase.'));
 const key='puzzle:'+clue+':'+stage;
 if((puzzle.kind==='memory'||puzzle.kind==='symbols')&&stage==='reveal'&&Array.isArray(puzzle.sequence)){
  add(text('p','Osserva questi '+puzzle.sequence.length+(puzzle.kind==='memory'?' numeri':' simboli')+
    ' nell’ordine da sinistra a destra. Quando sei pronto, nascondi la sequenza.'),
    tiles(puzzle.sequence),action('Nascondi la sequenza',()=>intents.hide(clue),true));
  return section;
 }
 if(stage==='answer'&&puzzle.kind==='number'&&Array.isArray(puzzle.prefix)){
  add(text('p','Trova il numero successivo. La differenza fra due numeri consecutivi è sempre la stessa.'),
    tiles(puzzle.prefix.map(String)));
  const label=text('label','Numero successivo'),input=doc.createElement('input');input.type='text';input.inputMode='numeric';
  input.autocomplete='off';input.maxLength=18;input.dataset.puzzleText=key;input.setAttribute('pattern','[0-9]+');
  const stored=draft.get(key);input.value=typeof stored==='string'?stored:'';
  label.append(input);
  const number=()=>{
   const value=input.value.trim(), parsed=Number(value);
   return /^\d+$/.test(value)&&Number.isSafeInteger(parsed)?parsed:null;
  };
  const submit=action('Conferma risposta',()=>{const v=number();if(v!==null)intents.answer(clue,v);},true);
  const validate=()=>{submit.dataset.puzzleEligible=String(number()!==null);submit.disabled=number()===null||!intents.canSend();};
  validate();input.oninput=()=>{draft.set(key,input.value);validate();};
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click();}};
  add(label,submit);
  return section;
 }
 const chain=puzzle.kind==='logic'&&stage==='answer'&&Array.isArray(puzzle.tokens)&&Array.isArray(puzzle.before);
 const sequence=(puzzle.kind==='memory'||puzzle.kind==='symbols')&&stage==='answer';
 const target=chain?puzzle.tokens!.length:puzzle.length;
 if((chain||sequence)&&typeof target==='number'&&Number.isSafeInteger(target)&&target>=2&&target<=9){
  const limit=target;
  const pool=chain?puzzle.tokens!:puzzle.kind==='symbols'?Object.keys(symbols):digits;
  if(chain){
   const rules=doc.createElement('ul');
   for(const pair of puzzle.before!)if(pair.length===2)rules.append(text('li',pair[0]+' viene prima di '+pair[1]));
   add(text('p','Tocca le lettere nell’ordine corretto, dalla prima all’ultima. Rispetta tutti gli indizi:'),rules);
  }else add(text('p','Tocca '+target+(puzzle.kind==='memory'?' numeri':' simboli')+' nello stesso ordine della sequenza che hai visto.'));
  const stored=draft.get(key);let selected=typeof stored==='string'?stored.split(' ').filter(x=>pool.includes(x)).slice(0,target):[];
  if(chain)selected=[...new Set(selected)];
  const answer=group('phone-puzzle-answer');
  const progress=text('p','');progress.setAttribute('aria-live','polite');
  const buttons=group('phone-puzzle-picker');
  const undo=action('Annulla ultimo',()=>{selected.pop();draw();});
  const reset=action('Cancella risposta',()=>{selected=[];draw();});
  const submit=action('Conferma risposta',()=>{if(selected.length===target)intents.answer(clue,[...selected]);},true);
  const pick=pool.map(value=>{
   const b=action(value,()=>{if(selected.length<target&&(!chain||!selected.includes(value))){selected.push(value);draw();}});
   b.setAttribute('aria-label','Aggiungi '+word(value));buttons.append(b);return {value,b};
  });
  const commands=group('phone-puzzle-commands');commands.append(undo,reset,submit);
  function draw(){
   draft.set(key,selected.join(' '));
   answer.replaceChildren(tiles(selected.map(String)));
   progress.textContent='Risposta: '+selected.length+' di '+target;
   for(const {value,b} of pick)b.disabled=selected.length>=limit||chain&&selected.includes(value);
   undo.disabled=reset.disabled=selected.length===0;
   submit.dataset.puzzleEligible=String(selected.length===limit);submit.disabled=selected.length!==limit||!intents.canSend();
  }
  draw();add(progress,answer,buttons,commands);
  return section;
 }
 add(text('p','Questo indizio non si può aprire adesso. Attendi l’aggiornamento della partita.'));
 return section;
}
