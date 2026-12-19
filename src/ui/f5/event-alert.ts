type Supply='fuel'|'materials'|'medical'|'hull';
export type EventAlertData=Readonly<{changes:readonly {key:Supply;before:number;after:number}[];affected:number;duration:number|null}>;
const labels:Record<Supply,string>={fuel:'Carburante',materials:'Materiali',medical:'Scorte mediche',hull:'Scafo'};
export function automaticEventKind(id:string|null|undefined){
 return /^P\d{2}$/.test(id??'')?'positive':/^N\d{2}$/.test(id??'')?'negative':['S02','S06','S07','S10'].includes(id??'')?'special':null;
}
export function eventAlertLines(data:EventAlertData|null|undefined):string[]{
 if(!data)return [];
 return [
  ...data.changes.map(x=>labels[x.key]+': '+x.before+' → '+x.after),
  ...(data.affected?['Personaggi coinvolti: '+data.affected+' (dettagli sui terminali interessati)']:[]),
  data.duration===null?'Effetto immediato.':'Durata massima: '+data.duration+' turni.',
 ];
}

export function createEventAlert(){
 let current:string|null=null, context:AudioContext|undefined, armed=false;
 const key='utr:suoni-eventi';
 let enabled=true;
 try{enabled=localStorage.getItem(key)!=='0';}catch{}
 const style=document.createElement('style');style.textContent=`
 [data-event-alert]{border:2px solid var(--event-accent);background:#10141d;border-radius:.9rem;box-shadow:0 0 1.4rem color-mix(in srgb,var(--event-accent) 32%,transparent);padding:clamp(.65rem,2vw,1.3rem)}
 [data-event-alert=negative]{--event-accent:#ff6975}
 [data-event-alert=positive]{--event-accent:#65edab}
 [data-event-alert=special]{--event-accent:#d1a1ff}
 [data-event-alert] [data-event-kind]{color:var(--event-accent);font-weight:750;letter-spacing:.08em;text-transform:uppercase}
 [data-event-alert] button{min-height:44px}
 [data-event-alert] .event-alert-ok{background:var(--event-accent);color:#10121b;font-size:1.15rem;font-weight:800;min-width:5rem}
 [data-event-alert][data-event-new]{animation:event-arrive .46s ease-out}
 @keyframes event-arrive{from{transform:translateY(.45rem);opacity:.65}to{transform:none;opacity:1}}
 @media(prefers-reduced-motion:reduce){[data-event-alert][data-event-new]{animation:none}}
 `;document.head.append(style);
 function unlock(){
  if(!enabled)return;
  try{if(typeof AudioContext!=='function')return;context??=new AudioContext();void context.resume().then(()=>{armed=context?.state==='running';},()=>{});}catch{}
 }
 document.addEventListener('click',unlock,{once:true,capture:true});
 function sound(kind:NonNullable<ReturnType<typeof automaticEventKind>>){
  if(!enabled||!armed||!context||window.speechSynthesis?.speaking||window.speechSynthesis?.pending)return;
  const t=context.currentTime,g=context.createGain();g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.09,t+.04);
  g.gain.exponentialRampToValueAtTime(.001,t+.31);g.connect(context.destination);
  const o=context.createOscillator(),pair=kind==='negative'?[554,415]:kind==='positive'?[494,740]:[294,439];
  o.type=kind==='negative'?'triangle':'sine';o.frequency.setValueAtTime(pair[0]!,t);o.frequency.setValueAtTime(pair[1]!,t+.13);
  o.connect(g);o.onended=()=>{o.disconnect();g.disconnect();document.dispatchEvent(new Event('post27-event-cue-end'));};document.dispatchEvent(new Event('post27-event-cue-start'));o.start(t);o.stop(t+.32);
 }
 return (panel:HTMLElement,id:string|null|undefined,occurrence:string,data:EventAlertData|null|undefined)=>{
  const kind=automaticEventKind(id);
  const old=panel.querySelector<HTMLElement>('[data-event-extra]');
  if(!kind){delete panel.dataset.eventAlert;delete panel.dataset.eventNew;old?.remove();current=null;return false;}
  const stamp=occurrence+':'+id,newAlert=current!==stamp;
  panel.dataset.eventAlert=kind;
  if(newAlert){current=stamp;panel.dataset.eventNew='1';sound(kind);}
  else delete panel.dataset.eventNew;
  const hash=JSON.stringify(data??null);
  if(!old||old.dataset.eventExtra!==hash){
   old?.remove();
   const extra=document.createElement('div');extra.dataset.eventExtra=hash;
   const tag=document.createElement('p');tag.dataset.eventKind='';tag.textContent=kind==='positive'?'Evento favorevole':kind==='negative'?'Allerta · Evento negativo':'Evento speciale';
   extra.append(tag);
   const lines=eventAlertLines(data);
   if(lines.length){const list=document.createElement('ul');for(const line of lines){const li=document.createElement('li');li.textContent=line;list.append(li);}extra.append(list);}
   const toggle=document.createElement('button');toggle.type='button';
   const refresh=()=>{toggle.textContent=enabled?'Disattiva suoni evento':'Attiva suoni evento';toggle.setAttribute('aria-pressed',String(enabled));};
   toggle.onclick=()=>{enabled=!enabled;try{localStorage.setItem(key,enabled?'1':'0');}catch{}if(enabled)unlock();refresh();};
   refresh();extra.append(toggle);
   const ok=panel.querySelector('#post20-event-continue');
   if(ok)ok.before(extra);else panel.append(extra);
  }
  return true;
 };
}
