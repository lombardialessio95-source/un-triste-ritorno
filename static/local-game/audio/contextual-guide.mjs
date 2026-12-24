// Accept only the shared-board projection. Never pass a participant's phone view.
const rules=Object.freeze({
 boundary:['Premi il pulsante di inizio turno sulla plancia. Se manca un giocatore, apri Strumenti per controllare i collegamenti.','turno'],
 opening:['Controlla se qualcuno deve rientrare o sostituire un personaggio. Completa le richieste prima di scegliere la rotta.','comando'],
 mutiny:['Vota sul telefono. Hai un solo voto anche se controlli più personaggi. Gli altri giocatori vedranno solo il risultato.','politica'],
 emergency:['Prima del salto, controlla se la plancia richiede un intervento. Se la scelta spetta a te, troverai le opzioni sul telefono.','turno'],
 navigation:['Scegli un settore, tocca una casella e conferma il salto. Di norma il viaggio costa un’unità di carburante. Alcuni eventi possono cambiare la destinazione o richiedere una seconda conferma.','navigazione'],
 encounter:['Guarda dove siete arrivati. A seconda della destinazione potete esplorare, commerciare o affrontare un evento.','eventi'],
 expedition:['Seleziona un personaggio e scegli una stanza collegata alla sua. Prima di partire, fate tornare sulla nave tutti i superstiti.','esplorazione'],
 combat:['Scegli un’azione per ogni combattente. Il gioco applica prima le difese e gli aiuti, poi le cure e gli attacchi. Chi sopravvive può eseguire la fuga già scelta.','combattimento'],
 operations:['Ogni personaggio a bordo può compiere una sola di queste azioni per turno. Può curare, riparare lo scafo oppure decifrare un indizio. Lascia libero un personaggio se vuoi tentare la decifrazione più tardi.','risorse'],
 passiveIntercept:['Premi «Intercetta trasmissione». Se arriva un segnale, scegli sul telefono un personaggio a bordo che abbia ancora un’azione e tocca «Decifra». Se sbagli, l’indizio resterà disponibile dal prossimo turno.','indizi'],
 return:['Controlla che tutti i superstiti siano tornati sulla nave e che non ci siano combattimenti in corso.','turno'],
 commanderConfirm:['Il comandante può chiudere il turno dalla plancia dopo aver completato le scelte obbligatorie.','turno'],
 mirrorPenalty:['Il gioco calcola gli effetti dello specchio sulla nave. Attendi il risultato.','turno'],
 alienDebt:['Il gioco riscuote i debiti in scadenza. Controlla quanto carburante rimane.','turno'],
 hiddenFuel:['Prima di verificare se la nave può ripartire, il gioco controlla se ci sono riserve di carburante da recuperare.','turno'],
 survival:['Il gioco controlla se la nave e l’equipaggio possono proseguire il viaggio.','fine'],
 expiry:['Il gioco rimuove gli effetti temporanei che terminano in questo turno.','turno'],
 journal:['Il gioco aggiorna il diario e salva il turno. Aspetta che compaia il pulsante per iniziare il prossimo.','salvataggi'],
 terminal:['La missione è finita. Leggete il risultato della partita e gli obiettivi rivelati.','fine'],
 communicationsLost:['La radio non funziona. La nave non può richiamare la squadra. Ogni giocatore deve far rientrare i propri personaggi dal telefono.','esplorazione'],
});
const eventId=v=>typeof v==='string'&&/^[PDNS][0-9]{2}$/.test(v);
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
export function contextRule(view,phase){
 if(!view||!Number.isSafeInteger(view.turn)||view.turn<1)return null;
 const card=view.encounter;
 const e=eventId(card?.key)&&phase==='encounter'?card:null;
 const found=rules[phase];
 if(!found)return null;
 if(!e)return {id:JSON.stringify([view.turn,phase]),heading:'Regole di questa fase',section:found[1],text:found[0],key:null};
 const options=Array.isArray(e.options)?e.options.slice(0,12).map(v=>clean(v,100)).filter(Boolean):[];
 const instruction=clean(e.instruction,370),result=clean(e.consequence,430),intro=clean(e.intro,350);
 // The option/instruction fields are already redacted by the public game projection.
 const text=[intro,options.length?'Scelte visibili: '+options.join('; ')+'.':'',instruction,result?'Conseguenza: '+result:'',!instruction&&!result?found[0]:''].filter(Boolean).join(' ');
 return {id:JSON.stringify([view.turn,phase,e.key,!!result,options]),heading:clean(e.title,100)||'Regole di questo evento',
  automatic:!!instruction&&!result,section:e.key.startsWith('D')?'decisionali':e.key.startsWith('S')?'speciali':'automatici',text,key:e.key};
}
export function eventPreferences(storage,campaign){
 const id=typeof campaign==='string'&&campaign.length>0&&campaign.length<=160?'utr-explanations:v1:'+campaign:null;
 let values=[];
 try{const x=id?JSON.parse(storage?.getItem(id)??'[]'):[];if(Array.isArray(x))values=x.filter(eventId).slice(0,45);}catch{/* usable without local storage */}
 const ignored=new Set(values);
 return {has:key=>eventId(key)&&ignored.has(key), toggle(key){if(!eventId(key))return false;
  const on=!ignored.delete(key);if(on)ignored.add(key);
  try{if(id)storage?.setItem(id,JSON.stringify([...ignored]));}catch{/* in-memory fallback */}
  return on;
 }};
}
export function storageOf(win){try{return win.localStorage;}catch{return undefined;}}
export function mountContextGuide(host,{guideUrl,onSkip,onRepeat,onToggle}){
 const doc=host.ownerDocument, element=(tag,text)=>{const x=doc.createElement(tag);if(text)x.textContent=text;return x;};
 const actions=element('div');actions.className='actions';
 const btn=(name,fn)=>{const b=element('button',name);b.type='button';b.addEventListener('click',fn);actions.append(b);return b;};
 const skip=btn('Salta spiegazione',onSkip),repeat=btn('Ripeti spiegazione',onRepeat),forget=btn('Non spiegare più questo evento',onToggle);
 const rule=btn('Mostra regole',()=>{details.open=!details.open;rule.setAttribute('aria-expanded',String(details.open));});
 const details=element('details'), summary=element('summary','Regole di questa fase'),description=element('p'),link=element('a','Apri il manuale di bordo');
 link.target='_blank';link.rel='noopener';details.append(summary,description,link);
 const compact=host.id==='voice-context';
 if(compact){
  rule.remove();details.append(actions);host.append(details);
 }else host.append(actions,details);
 let last=null;
 return (next,muted=false,skipped=false)=>{
  host.hidden=!next;if(!next){last=null;details.open=false;return;}
  if(last!==next.id){last=next.id;details.open=false;}rule.setAttribute('aria-expanded',String(details.open));
  summary.textContent=compact?'Regole e voce · '+next.heading:next.heading;description.textContent=next.text;link.href=guideUrl+'#'+next.section;
  skip.hidden=skipped;repeat.hidden=false;forget.hidden=!next.key;
  forget.textContent=muted?'Riattiva spiegazione evento':'Non spiegare più questo evento';
  forget.setAttribute('aria-pressed',String(muted));
 };
}

export function createContextController(narrator,win=window){
 let campaign, prefs=eventPreferences(undefined), active=null, skipped=false;
 return {
  update(view,phase,id){
   if(id!==campaign){campaign=id;prefs=eventPreferences(storageOf(win),id);this.reset();}
   const next=contextRule(view,phase);
   if(active?.id!==next?.id){
    narrator.skipExplanation();active=next;skipped=false;
    if(next?.automatic&&!prefs.has(next.key))narrator.queueExplanation(next.text);
   }
   return active;
  },
  render(draw){draw(active,prefs.has(active?.key),skipped);},
  skip(){skipped=true;narrator.skipExplanation();},
  repeat(){if(active){skipped=false;narrator.skipExplanation();narrator.requestVoiceFromGesture('explanation',{explanation:active.text});}},
  toggle(){if(active?.key&&prefs.toggle(active.key))this.skip();else skipped=false;},
  reset(){active=null;skipped=false;narrator.skipExplanation();},
 };
}
