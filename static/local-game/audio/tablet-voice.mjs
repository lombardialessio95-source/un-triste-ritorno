import {Narrator,browserAdapter,italianVoices} from './narrator.mjs';

// Routine accounting still appears on the plancia, but is no longer read out.
const storyGuides=new Set(['boundary','mutiny','emergency','navigation','encounter','expedition','combat','signalReceived']);
const endings=new Set(['WIN','LOSS_FUEL','LOSS_HULL','LOSS_CREW','LOSS_DEBT']);

// Only the confirmed, public projection may be passed here; never a player
// projection, host administration payload, or a not-yet-published game state.
export function setupTabletVoice({test,toggle,repeat,online,text,status},win=window){
  const adapter=browserAdapter(win);
  const inform=value=>{status.textContent=value;};
  let epoch,closed=false,sessionPaused=false;
  const narrator=new Narrator({
    device:'tablet',epoch:'voice-test',port:adapter,setTimer:(f,ms)=>win.setTimeout(f,ms),clearTimer:t=>win.clearTimeout(t),
    selectVoices:voices=>italianVoices(voices,online.checked),
    render:value=>{text.textContent=value;},
    status:value=>{
      toggle.setAttribute('aria-pressed',String(narrator.enabled));
      toggle.textContent=narrator.enabled?'Disattiva narrazione':'Attiva narrazione';
      inform(value);
    },
  });
  const requestVoice=(action)=>{
    if(closed)return;
    if(sessionPaused){inform('La partita è in pausa. La narrazione resta disponibile come testo.');return;}
    narrator.requestVoiceFromGesture(action,{unavailable:online.checked?
      'Nessuna voce italiana disponibile. Resta il testo.':
      'Nessuna voce italiana locale. Controlla l’italiano nelle impostazioni di sintesi vocale del dispositivo, oppure consenti le voci online del browser. Il testo resta disponibile.'});
  };
  test.onclick=()=>requestVoice('test');
  if(repeat){repeat.onclick=()=>requestVoice('repeat');repeat.disabled=false;}
  toggle.onclick=()=>{
    if(narrator.enabled||narrator.voiceDiscovery){narrator.disable();}
    else requestVoice('activate');
  };
  online.onchange=()=>{
    narrator.disable();
    inform(online.checked?'Voci italiane online consentite. Premi Prova voce.':'Solo voci locali. Premi Prova voce.');
  };
  test.disabled=false;toggle.disabled=false;online.disabled=false;
  inform('Premi Prova voce per ascoltare una frase. La narrazione è disattivata.');
  return {
    update(confirmed,paused){
      if(closed)return;
      const nextPaused=!!paused;
      if(nextPaused!==sessionPaused){
        sessionPaused=nextPaused;
        if(nextPaused)narrator.suspend();
        else narrator.release();
      }
      if(!confirmed)return;
      if(epoch!==confirmed.epoch){
        // Keep voluntary consent when moving from a visible lobby into play,
        // but never carry queued lines or the previous campaign's text over.
        const wasEnabled=narrator.enabled;
        const next=confirmed.epoch;
        if(typeof next!=='string'||!narrator.changeEpoch(next))return;
        epoch=next;text.textContent='';
        if(wasEnabled&&!sessionPaused)narrator.enableFromGesture();
      }
      if(sessionPaused)return;
      const {view}=confirmed;
      if(!view||typeof view!=='object')return;
      const line=(key,occurrence)=>({scope:'public',confirmed:true,epoch,occurrence,key,line:0,phase:'public',args:{}});
      if(view.turn===1&&view.phase==='boundary'&&!view.outcome)narrator.ingest(line('OPEN','opening'));
      if(view.narration?.epoch===epoch)narrator.ingest(view.narration);
      if(view.narrationSummary?.epoch===epoch)narrator.ingestSummary(view.narrationSummary);
      if(!view.narration&&!view.narrationSummary&&!(view.turn===1&&view.phase==='boundary')){
        const rooms=Array.isArray(view.dungeon)?view.dungeon:[];
        const landed=rooms.some(r=>r?.visibility==='known'&&Array.isArray(r.occupants)&&r.occupants.length);
        const fight=rooms.some(r=>r?.visibility==='known'&&r.occupants?.length&&r.enemies?.length);
        const cue=view.phase==='encounter'&&landed?(fight?'combat':'expedition'):view.phase;
        if(storyGuides.has(cue))narrator.ingestGuide(view.turn,cue);
      }
      if(view.publicSignals?.status==='received'&&Number.isSafeInteger(view.publicSignals.pending)&&view.publicSignals.pending>0)
        narrator.ingestGuide(view.turn,'signalReceived');
      if(view.phase==='terminal'&&endings.has(view.terminal?.ending))narrator.ingest(line(view.terminal.ending,'final'));
    },
    reset(){
      if(closed)return;
      epoch=undefined;text.textContent='';
      if(sessionPaused){sessionPaused=false;narrator.release();}
      if(!narrator.changeEpoch('voice-test'))narrator.disable();
    },
    close(){
      if(closed)return;
      closed=true;narrator.dispose();
      text.textContent='';test.onclick=toggle.onclick=online.onchange=null;
      if(repeat){repeat.onclick=null;repeat.disabled=true;}
      test.disabled=true;toggle.disabled=true;online.disabled=true;
    },
  };
}
