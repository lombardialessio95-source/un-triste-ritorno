import { catalog } from './catalog.mjs';

const own = (o,k) => Object.hasOwn(o,k);
const plain = o => !!o && Object.getPrototypeOf(o) === Object.prototype;
const exact = (o, keys) => plain(o) && Object.keys(o).length === keys.length && keys.every(k=>own(o,k));
const labels = Object.freeze({coordinata:/^[1-9]{3}$/});
const numberFields = new Set(['quantità','punti','durata base','turno']);
const phrases = Object.freeze({A:{crew1:'Iria',crew2:'Lio'},B:{crew1:'Iria',crew2:'Lio'},personaggio:{crew1:'Iria',crew2:'Lio'},
  'personaggio danneggiato':{crew1:'Iria',crew2:'Lio'},oggetto:{item1:'analizzatore',item2:'scudo portatile'},
  scelta:{materials:'i materiali di riparazione',equipment:'l’equipaggiamento'},
  'indizio comune':{sample:'La seconda cifra non è il sette'},
  'opzione A':{help:'intervenire',pursue:'inseguire'},'opzione B':{ignore:'ignorare',retreat:'arrendersi'},
  'autorità prevista':{commander:'il comandante',officer:'il primo ufficiale'},
  autorità:{commander:'Il comandante',officer:'Il primo ufficiale'},
  'riepilogo pubblico delle variazioni effettive':{sample:'Recuperate quattro unità di carburante'},
  'motivo pubblico':{fuel:'carburante insufficiente',stock:'scorte insufficienti'},
  'bottino pubblico effettivamente consegnato':{sample:'Due scorte mediche consegnate'},
  risorsa:{fuel:'carburante',medical:'scorte mediche',repair:'materiali di riparazione'},
  risorse:{sample:'quattro unità di carburante e due scorte mediche'},
  'risorse effettive':{sample:'quattro unità di carburante e due scorte mediche'}});
const id = s => typeof s === 'string' && /^[a-zA-Z0-9._-]{1,48}$/.test(s);
export const fields = text => [...new Set([...text.matchAll(/\[([^\]]+)\]/g)].map(m=>m[1]))];
export function publicMessage(o) {
  if(!exact(o,['scope','confirmed','epoch','occurrence','key','line','phase','args']) ||
     o.scope!=='public' || o.confirmed!==true || !id(o.epoch) || !id(o.occurrence) ||
     !own(catalog,o.key) || !Number.isInteger(o.line)) return null;
  const entry=catalog[o.key].texts[o.line];
  if(!entry || entry.phase!==o.phase) return null;
  const keys=fields(entry.text);
  if(!exact(o.args,keys)) return null;
  const vals={};
  for(const k of keys) {
    const v=o.args[k];
    if(numberFields.has(k) && Number.isSafeInteger(v) && 0<=v && v<=99999) vals[k]=String(v);
    else if(own(labels,k) && typeof v==='string' && labels[k].test(v)) vals[k]=v;
    else if(own(phrases,k) && typeof v==='string' && own(phrases[k],v)) vals[k]=phrases[k][v];
    else return null;
  }
  return {id: JSON.stringify([o.epoch,o.occurrence,o.key,o.phase,o.line]), epoch:o.epoch, text:entry.text.replace(/\[([^\]]+)\]/g,(_,k)=>vals[k])};
}
export function italianVoices(voices=[],allowBrowserOnline=false) {
  return [...voices].filter(v=>(v.localService===true || allowBrowserOnline) && /^it(?:[-_]|$)/i.test(v.lang))
    .sort((a,b)=>Number(b.localService===true)-Number(a.localService===true) ||
      Number(/Google/i.test(b.name))-Number(/Google/i.test(a.name)) || a.name.localeCompare(b.name) || a.voiceURI.localeCompare(b.voiceURI));
}
export function localItalian(voices=[]) { return italianVoices(voices); }
export function browserAdapter(win=window) {
  const syn=win.speechSynthesis;
  if(!syn || typeof win.SpeechSynthesisUtterance!=='function' || typeof syn.speak!=='function') return null;
  const boundary={
    voices:()=>syn.getVoices(),
    watch:fn=>{
      try { syn.addEventListener?.('voiceschanged',fn); }
      catch { return ()=>{}; }
      return ()=>{try { syn.removeEventListener?.('voiceschanged',fn); } catch { /* optional platform listener */ }};
    },
    say({text,voice,volume,rate,pitch=1,start,end,error}) {
      const u=new win.SpeechSynthesisUtterance(text);
      u.lang=voice.lang;u.voice=voice;u.volume=volume;u.rate=rate;u.pitch=pitch;
      u.onstart=start;u.onend=end;u.onerror=error;
      syn.speak(u);
      return ()=>{u.onstart=null;u.onend=null;u.onerror=null};
    },
    pause:()=>syn.pause(), resume:()=>syn.resume(), cancel:()=>syn.cancel(),
  };
  return boundary;
}
// The browser still chooses the timbre. Keep changes in a narrow, natural range.
const delivery=Object.freeze({
  intro:[.92,.94], guide:[1.07,1.02], alert:[.96,1.08],
  event:[.97,1], relief:[1.02,1.06], danger:[.94,.97],
  victory:[.95,1.07], loss:[.88,.92], test:[.99,1.02],
});
const cueFor=key=>key==='OPEN'?'intro':key==='WIN'?'victory':
  key.startsWith('LOSS_')?'loss':key.startsWith('N')?'danger':key.startsWith('P')?'relief':'event';
const guides=Object.freeze({
  boundary:'Inizio turno. Apri il turno dalla plancia.',
  communicationsLost:'Comunicazioni planetarie interrotte. Nessun richiamo o rientro generale a distanza. Fate rientrare i vostri personaggi dal telefono.',
  communicationsRestored:'Comunicazioni planetarie di nuovo operative.',
  opening:'Apertura. Segui i passaggi indicati sulla plancia.',
  mutiny:'È il momento di votare. Controllate il telefono. Ogni giocatore ha un solo voto.',
  emergency:'Procedure di bordo. Controlla sulla plancia se l’equipaggio deve intervenire.',
  navigation:'Ponte di comando, rotta da definire. Confermate il salto dalla mappa.',
  encounter:'Salto concluso. Controllate cosa c’è ad aspettarci.',
  expedition:'Squadra a terra. Seguite la spedizione sulla mappa.',
  combat:'Contatto ostile. Equipaggio, ai posti.',
  operations:'Attività di bordo. Sul telefono potete curare, riparare la nave o decifrare un indizio. Ogni personaggio ha una sola azione.',
  passiveIntercept:'Premete Intercetta trasmissione sulla plancia per cercare un indizio.',
  signalReceived:'Ricevuta una trasmissione cifrata. Sul telefono scegliete un personaggio libero a bordo e toccate Decifra.',
  return:'Rientro. Controlla sulla plancia le operazioni ancora da completare.',
  commanderConfirm:'Comandante, conferma la fine del turno sulla plancia.',
  mirrorPenalty:'Verifica delle conseguenze del viaggio. Controlla la plancia.',
  alienDebt:'Verifica delle scadenze. Controlla la plancia.',
  hiddenFuel:'Verifica del carburante. Controlla la plancia.',
  survival:'Controllo della sopravvivenza. Attendi la verifica della plancia.',
  expiry:'Controllo dei tempi e delle scadenze. Attendi la plancia.',
  journal:'Diario di bordo. Salvataggio del turno in corso.',
  terminal:'Partita conclusa. L’esito è visibile sulla plancia.',
});
export class Narrator {
  constructor({device,epoch,port=null,selectVoices=localItalian,render=()=>{},status=()=>{},setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=t=>clearTimeout(t),timeout=5000,limit=4096}) {
    this.device=device;this.port=port;this.selectVoices=selectVoices;this.render=render;this.status=status;this.epoch=id(epoch)?epoch:null;
    this.setTimer=setTimer;this.clearTimer=clearTimer;this.timeout=timeout;this.limit=limit;
    this.seen=new Set;this.queue=[];this.active=null;this.last=null;this.serial=0;this.enabled=false;this.paused=false;
    this.suspended=false;this.volume=1;this.rate=1;this.voiceURI='';this.closed=false;
  }
  voices(){
    if(this.device!=='tablet' || this.closed) return [];
    try { return this.selectVoices(this.port?.voices()??[]); }
    catch { return []; } // failed enumeration must not disable the text interface
  }
  settings({voiceURI=this.voiceURI,volume=this.volume,rate=this.rate}={}) {
    this.voiceURI=String(voiceURI);
    this.volume=Number.isFinite(volume)?Math.max(0,Math.min(1,volume)):1;
    this.rate=Number.isFinite(rate)?Math.max(.5,Math.min(2,rate)):1;
  }
  enableFromGesture() {
    if(this.closed || this.suspended || this.device!=='tablet' || !this.port || !this.voices().length) {
      this.status('Solo testo: voce italiana locale non disponibile.'); return false;
    }
    this.enabled=true;this.status('Voce pronta.');this.pump();return true;
  }
  cancelVoiceDiscovery(){
    const wait=this.voiceDiscovery;
    this.voiceDiscovery=undefined;
    if(wait?.timer!==undefined)this.clearTimer(wait.timer);
    if(wait?.retry!==undefined)this.clearTimer(wait.retry);
    wait?.stop?.();
  }
  requestVoiceFromGesture(action, {unavailable='Nessuna voce italiana locale. Resta il testo.',explanation}={}) {
    this.cancelVoiceDiscovery();
    if(this.closed || this.suspended || this.device!=='tablet'){
      this.status('Narrazione sospesa. Resta il testo.');return;
    }
    if(!this.port){this.status('Questo browser non offre la sintesi vocale. Resta il testo.');return;}
    if(action==='repeat'&&!this.last){this.status('Non c’è ancora una frase da riascoltare.');return;}
    const run=()=>action==='explanation'?this.queueExplanation(explanation,true):action==='test'?this.testFromGesture():action==='repeat'?this.repeatFromGesture():this.activateGuideFromGesture();
    if(this.voices().length){run();return;}
    this.status('Sto cercando una voce italiana…');
    const wait={action};
    this.voiceDiscovery=wait;
    const ready=()=>{
      if(this.voiceDiscovery!==wait||!this.voices().length)return false;
      this.cancelVoiceDiscovery();run();return true;
    };
    wait.stop=this.port.watch?.(ready);
    wait.timer=this.setTimer(()=>{
      if(ready()||this.voiceDiscovery!==wait)return;
      this.cancelVoiceDiscovery();this.status(unavailable);
    },7000);
    // Android may populate the list after the tap and browsers need not
    // deliver a usable voiceschanged notification. Probe only while the
    // user's request is pending, with a single bounded timer.
    const recheck=()=>{
      if(this.voiceDiscovery!==wait||ready())return;
      wait.retry=this.setTimer(recheck,500);
    };
    recheck(); // close the getVoices / registration race
  }
  disable(){this.cancelVoiceDiscovery();this.enabled=false;this.drop();this.status('Solo testo.');}
  activateGuideFromGesture(){
    return this.last ? this.repeatFromGesture() : this.enableFromGesture();
  }
  ingestGuide(turn,phase,audible=true){
    if(this.device!=='tablet'||!this.epoch||!Number.isSafeInteger(turn)||turn<1||turn>99999||typeof phase!=='string'||!own(guides,phase))return false;
    return this.acceptPublic({id:JSON.stringify([this.epoch,turn,'guide',phase]),epoch:this.epoch,text:phase==='boundary'?'Turno '+turn+'. '+guides[phase]:guides[phase],cue:['combat','signalReceived','communicationsLost','communicationsRestored'].includes(phase)?'alert':'guide'},audible);
  }
  ingest(event) { const msg=publicMessage(event);return this.acceptPublic(msg&&{...msg,cue:cueFor(event.key)}); }
  // This narrow entry takes the actual, already-public event summary from the
  // authoritative UI adapter, never arbitrary transcript fields or private cards.
  ingestSummary(event) {
    if(!exact(event,['scope','confirmed','epoch','occurrence','key','text'])||
       event.scope!=='public'||event.confirmed!==true||!id(event.epoch)||!id(event.occurrence)||
       !/^[PDNS][0-9]{2}$/.test(event.key)||!own(catalog,event.key)||
       typeof event.text!=='string'||!event.text.trim()||event.text.length>1200)return false;
    return this.acceptPublic({id:JSON.stringify([event.epoch,event.occurrence,event.key,'summary']),
      epoch:event.epoch,text:event.text,cue:cueFor(event.key)});
  }
  acceptPublic(msg,audible=true) {
    if(this.closed || this.suspended || !msg || this.epoch!==msg.epoch || this.seen.has(msg.id) || this.seen.size>=this.limit) return false;
    this.seen.add(msg.id);this.last=msg;
    this.render(msg.text); // always available, never waits for a browser callback
    if(this.enabled && this.device==='tablet' && this.port) {
      // Keep the newest pending guidance, never bury an event under obsolete instructions.
      this.queue=this.queue.filter(line=>line.cue!=='guide');
      if(!audible)return true;
      if(this.queue.length<32){this.queue.push(msg);this.pump();}
      else this.status('Coda piena: l’ultimo messaggio è disponibile come testo.');
    }
    return true;
  }
  setCuePlaying(active){this.cuePlaying=!!active;if(!this.cuePlaying)this.pump();}
  skipExplanation(){
    if(this.voiceDiscovery?.action==='explanation')this.cancelVoiceDiscovery();
    this.queue=this.queue.filter(it=>it.cue!=='explanation');
    if(this.active?.it.cue==='explanation'){this.cancelActive();this.paused=false;}
    this.pump();
  }
  queueExplanation(text,explicit=false){
    if(this.closed||this.suspended||typeof text!=='string'||!text.trim()||text.length>1400)return false;
    if(!this.enabled&&(!explicit||!this.enableFromGesture()))return false;
    if(this.queue.length>=32)return false;
    this.queue.push({text,cue:'explanation'});this.pump();return true;
  }
  pump() {
    if(this.closed || this.suspended || this.paused || this.cuePlaying || !this.enabled || this.active || !this.queue.length) return;
    const voices=this.voices();
    const voice=voices.find(v=>v.voiceURI===this.voiceURI) ?? voices[0];
    if(!voice){this.disable();this.status('Voce italiana locale non disponibile: resta il testo.');return;}
    this.speak(this.queue.shift(),voice);
  }
  testFromGesture() {
    if(this.closed || this.suspended || this.device!=='tablet')return false;
    const voices=this.voices(),voice=voices.find(v=>v.voiceURI===this.voiceURI) ?? voices[0];
    if(!voice)return false;
    // The test is a static line, not a narrated event; it never enables the
    // automatic queue or replaces the most recent public narration.
    this.cancelActive();this.paused=false;
    this.speak({text:'Prova voce. Ponte di comando, mi ricevete? Bene. Speriamo che valga anche per il motore.',cue:'test'},voice);
    return true;
  }
  speak(it,voice) {
    const token=++this.serial;
    this.active={it,token,timer:null,watch:null,started:false,unbind:null};
    const safe=fn=>()=>{if(this.active?.token===token) fn();};
    const done=safe(()=>{this.finish();this.status('Voce pronta.');this.pump();});
    const fail=event=>{if(this.active?.token===token)this.audioError(event?.error);};
    this.status('Lettura in corso…');
    this.armTimer();
    try {
      const [pace,pitch]=delivery[it.cue]??delivery.event;
      const unbind=this.port.say({text:it.text,voice,volume:this.volume,rate:Math.min(2,Math.max(.5,this.rate*pace)),pitch,
        start:safe(()=>{this.active.started=true;this.stopTimer();}),end:done,error:fail});
      if(this.active?.token===token) this.active.unbind=unbind;
      else unbind?.();
    } catch {fail();}
  }
  audioError(code){
    this.disable();
    const hints={
      'not-allowed':'Il browser ha bloccato l’audio. Tocca di nuovo il pulsante della voce. Il testo resta disponibile.',
      'language-unavailable':'La lingua italiana non è pronta. Controlla la sintesi vocale nelle impostazioni del dispositivo e riprova.',
      'voice-unavailable':'La voce selezionata non è pronta. Controlla la sintesi vocale nelle impostazioni del dispositivo e riprova.',
      'network':'La voce non ha risposto. Controlla la connessione oppure usa una voce locale. Il testo resta disponibile.',
    };
    this.status(Object.hasOwn(hints,code)?hints[code]:'Voce non avviata o interrotta: resta il testo. Riattivala con un gesto.');
  }
  armTimer(){
    const a=this.active;
    if(!a || a.started || this.paused || a.watch) return;
    const watch=Symbol();
    a.watch=watch;
    a.timer=this.setTimer(()=>{if(this.active===a && a.watch===watch && !this.paused && !a.started)this.audioError();},this.timeout);
  }
  stopTimer(){
    const a=this.active;
    if(!a)return;
    a.watch=null; // invalidate even a callback already queued by the browser
    if(a.timer!=null){this.clearTimer(a.timer);a.timer=null;}
  }
  finish(){
    const a=this.active;
    this.stopTimer();this.active=null;++this.serial;
    try{a?.unbind?.();}catch{ /* callbacks are already invalidated */ }
  }
  cancelActive(){
    const hasActive=!!this.active;
    this.finish();
    if(hasActive){
      try{this.port.cancel();}catch{ /* already detached; keep text usable */ }
      if(this.paused){try{this.port.resume();}catch{ /* optional recovery */ }}
    }
  }
  skip(){if(this.closed || !this.active)return false;this.cancelActive();this.paused=false;this.pump();return true;}
  pause(){
    if(this.closed || this.paused || !this.enabled || !this.active)return false;
    this.paused=true;this.stopTimer();
    try{this.port.pause();}catch{this.audioError();return false;}
    return true;
  }
  resume(){
    if(this.closed || this.suspended || !this.paused)return false;
    this.paused=false;
    try{this.port.resume();}catch{this.audioError();return false;}
    this.armTimer();this.pump();return true;
  }
  drop(){this.queue.length=0;this.cancelActive();this.paused=false;}
  cancel(){this.cancelVoiceDiscovery();this.drop();this.status('Lettura annullata; testo disponibile.');}
  repeatFromGesture(){
    if(!this.last || this.suspended || !this.enableFromGesture()) return false;
    if(this.queue.length>=32)return false;
    this.queue.push(this.last);this.pump();return true;
  }
  suspend(){this.suspended=true;this.disable();this.status('Narrazione sospesa; nessuna ripresa automatica.');}
  release(){if(!this.closed&&this.suspended){this.suspended=false;this.status('Collegamento ristabilito. Per l’audio serve un gesto.');}}
  changeEpoch(epoch){if(this.closed||!id(epoch)||epoch===this.epoch)return false;this.disable();this.epoch=epoch;this.seen.clear();this.last=null;return true;}
  dispose(){this.disable();this.closed=true;}
}
