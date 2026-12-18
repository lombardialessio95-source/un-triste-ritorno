import {mountPhone} from '../../ui/f5/index.js';
import type {Choice,PhoneCharacter} from '../../ui/f5/index.js';
import {connection,decode,makeCode,received,transmit} from './demo-link.js';
type View={revision:number;player:string;name:string;phase:string;paused:boolean;units:PhoneCharacter[];
 choices:Record<string,Choice[]>;messages:{title:string;text:string}[];coordinate?:string;dispatch:{medical:number;slots:{id:string;label:string}[]}|null;
 challenges:{clue:string;stage:string;remainingMs?:number;puzzle:{kind:string;sequence?:string[];prefix?:number[];before?:string[][]}}[]};
const sel=<T extends HTMLElement>(id:string)=>document.querySelector<T>('#'+id)!;
const status=sel('status'),pair=sel('pair'),offer=sel<HTMLTextAreaElement>('offer'),answer=sel<HTMLTextAreaElement>('answer'),actions=sel('actions'),surface=sel('surface');
let peer:RTCPeerConnection|null=null,channel:RTCDataChannel|null=null,view:View|null=null,slot:string|undefined,draft='';
let mounted=mountPhone(surface);
function takeInvite(){
 const hash=location.hash.slice(1);if(!hash)return;
 const old=peer;peer=null;channel=null;old?.close();
 view=null;slot=undefined;draft='';answer.value='';pair.hidden=false;offer.value=hash;
 history.replaceState(null,'',location.pathname+location.search);draw();
}
addEventListener('hashchange',takeInvite);
const say=(t:string)=>{status.textContent=t;};
function action(x:object){
 if(!view||view.paused)return;
 transmit(channel,{...x,revision:view.revision,player:view.player,slot});
}
function draw(){
 const data=view;actions.replaceChildren();surface.hidden=!data;if(!data)return;
 const unit=data.units.find(x=>x.id===slot)??data.units[0];slot=unit?.id;
 mounted.update({view:'terminal',title:'Demo · '+data.name,session:{state:data.paused?'paused':'active'},characters:data.units,
  ...(unit?{selected:unit}:{}),actions:data.choices[slot??'']??[],messages:data.messages},{onCharacter:id=>{slot=id;draw();},onAction:id=>action({kind:'choice',id})});
 const input=(label:string,type='text')=>{const el=document.createElement('label'),x=document.createElement('input');el.textContent=label;x.type=type;el.append(x);actions.append(el);return x;};
 const btn=(label:string,run:()=>void)=>{const b=document.createElement('button');b.textContent=label;b.disabled=data.paused;b.onclick=run;actions.append(b);};
 if(data.phase==='navigation'){
  const x=input('Coordinata');x.maxLength=3;x.inputMode='numeric';x.value=draft||data.coordinate||'';x.oninput=()=>{draft=x.value;};
  btn('Proponi rotta',()=>action({kind:'route',id:x.value}));
 }
 const d=data.dispatch;
 if(d?.slots.length){
  const check=d.slots.map(s=>{const x=input(s.label,'checkbox');x.value=s.id;return x;});
  const med=input('Scorte mediche','number');med.min='0';med.max=String(d.medical);med.value='0';
  btn('Invia squadra scelta',()=>action({kind:'dispatch',slots:check.filter(x=>x.checked).map(x=>x.value),medical:med.valueAsNumber}));
 }
 for(const ch of data.challenges){
  const p=document.createElement('p'),v=ch.puzzle;
  p.textContent='Decifrazione · '+(v.sequence?.join(' ')??v.prefix?.join(', ')??v.before?.map(x=>x.join(' precede ')).join('; ')??'Risposta');
  actions.append(p);
  if(ch.stage==='reveal')btn('Pronto a rispondere',()=>action({kind:'hide',id:ch.clue}));
  else{const x=input('Risposta');btn('Conferma risposta',()=>action({kind:'answer',id:ch.clue,value:v.kind==='number'?Number(x.value):x.value.trim().split(/\s+/)}));}
 }
}
sel('prepare').onclick=async()=>{
 peer?.close();channel=null;view=null;draw();answer.value='';
 try{
  const raw=offer.value.trim(),p=connection();peer=p;
  p.ondatachannel=event=>{
   if(peer!==p||event.channel.label!=='utr-demo')return;
   const dc=event.channel;channel=dc;
   dc.onopen=()=>{if(dc===channel){pair.hidden=true;say('Telefono collegato alla Demo.');}};
   dc.onclose=()=>{if(dc===channel){view=null;pair.hidden=false;draw();say('Collegamento chiuso. Apri un nuovo invito del tablet.');}};
   dc.onmessage=e=>{
    if(dc!==channel)return;
    const m=received(e) as {view?:View;info?:string;closed?:boolean}|null;
    if(m?.view){if(view?.player!==m.view.player||view?.phase!==m.view.phase)draft='';view=m.view;draw();}
    else if(m?.closed){view=null;draw();say('La Demo è tornata al menu.');}else if(m?.info)say(m.info);
   };
  };
  await p.setRemoteDescription(decode(raw.includes('#')?raw.slice(raw.indexOf('#')+1):raw,'offer'));
  const code=await makeCode(p,'answer');
  if(p===peer){answer.value=code;say('Risposta pronta. Riportala al tablet.');}
 }catch{say('Invito non valido o scaduto. Generane uno nuovo sul tablet.');}
};
sel('copy').onclick=()=>void navigator.clipboard.writeText(answer.value).catch(()=>answer.select());
sel('share').onclick=()=>{if(navigator.share&&answer.value)void navigator.share({text:answer.value}).catch(()=>{});else sel('copy').click();};
addEventListener('pagehide',()=>{peer?.close();mounted.dispose();});takeInvite();draw();
