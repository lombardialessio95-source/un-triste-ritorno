// Accept only the shared-board projection. Never pass a participant's phone view.
const rules=Object.freeze({
 boundary:['Avvia il turno e risolvi prima le eventuali procedure obbligatorie. Il salvataggio non avanza quando la partita è in pausa.','turno'],
 opening:['Verifica i rientri e le sostituzioni richieste prima di procedere.','comando'],
 mutiny:['Chi può votare trova il voto sul proprio telefono. Il voto è per persona, non per personaggio; la plancia non mostra le scelte segrete.','politica'],
 emergency:['Completa la procedura richiesta prima del salto. Solo chi è autorizzato può confermare una scelta.','turno'],
 navigation:['Scegli una meta sulla plancia. Un salto costa un carburante; eventuali effetti in corso possono richiedere una seconda autorizzazione o cambiare l’arrivo.','navigazione'],
 encounter:['La destinazione determina il prossimo passo: evento, commercio o spedizione. Segui i comandi che compaiono sulla plancia.','eventi'],
 expedition:['Muovi soltanto lungo collegamenti disponibili. Puoi controllare i tuoi personaggi dal telefono; fate rientrare tutti i superstiti prima di chiudere.','esplorazione'],
 combat:['Ogni combattente sceglie un’azione per round. Si risolvono difese e supporto, cure, attacchi, quindi la fuga dei superstiti.','combattimento'],
 operations:['A bordo cura, riparazione e decifrazione sono alternative: ogni personaggio può usarne una per turno.','risorse'],
 passiveIntercept:['La plancia gestisce il tentativo d’intercettazione. Se arriva un indizio, chi lo riceve può decifrarlo sul proprio terminale.','indizi'],
 return:['Prima di chiudere controlla i rientri, i combattimenti e le procedure ancora aperte.','turno'],
 commanderConfirm:['Il comandante effettivo conferma la chiusura quando non ci sono decisioni obbligatorie in sospeso.','turno'],
 mirrorPenalty:['La plancia verifica le conseguenze del viaggio prima di consolidare il turno.','turno'],
 alienDebt:['I debiti in scadenza si risolvono prima del controllo finale del carburante.','turno'],
 hiddenFuel:['La plancia applica eventuali eccezioni ammesse prima del controllo di esaurimento.','turno'],
 survival:['La partita verifica la sopravvivenza di nave ed equipaggio dopo le procedure della destinazione.','fine'],
 expiry:['Gli effetti a durata limitata scadono secondo il turno indicato.','turno'],
 journal:['La plancia registra gli esiti pubblici e consolida il turno.','salvataggi'],
 terminal:['La plancia riepiloga l’esito e le informazioni autorizzate alla conclusione.','fine'],
 communicationsLost:['Senza comunicazioni non si può richiamare la squadra a distanza o ordinare il rientro generale. Ciascuno rientra dalle proprie azioni; la nave aspetta tutti i superstiti.','esplorazione'],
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
 host.append(actions,details);
 let last=null;
 return (next,muted=false,skipped=false)=>{
  host.hidden=!next;if(!next){last=null;details.open=false;return;}
  if(last!==next.id){last=next.id;details.open=false;}rule.setAttribute('aria-expanded',String(details.open));
  summary.textContent=next.heading;description.textContent=next.text;link.href=guideUrl+'#'+next.section;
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
