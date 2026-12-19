import type { Elements } from './elements.js';
import type { Message } from './models.js';

export type PersonalMessage=Message&Readonly<{id?:string}>;
const isOpaque=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9_:.\-]{1,160}$/.test(x);
const storagePrefix='utr.phone-diary.read.v1:';
export function personalDiary(storage:()=>Storage=()=>localStorage) {
 let scope:string|null=null,open=false,persistent=new Set<string>(),transient=new Set<string>();
 const select=(who:string|null)=>{
  if(scope===who)return;
  scope=who;
  open=false;transient=new Set();persistent=new Set();
  if(!scope||!isOpaque(scope))return;
  try {
   const ids:unknown=JSON.parse(storage().getItem(storagePrefix+scope)??'[]');
   if(Array.isArray(ids))persistent=new Set(ids.filter(isOpaque));
  }catch{/* Private browsing: retain read state only in this page. */}
 };
 function render(ui:Elements,messages:readonly PersonalMessage[],signal:AbortSignal){
  const {node,wrap,button}=ui;
  const details=node('details','f5-panel f5-secondary f5-phone-diary'),summary=node('summary');
  const alert=node('p','f5-badge f5-phone-unread');alert.setAttribute('role','status');
  const jump=button('Leggi i messaggi',()=>{details.open=true;summary.focus();});
  const notice=wrap('div','f5-row f5-phone-notice',alert,jump);
  const stack=wrap('div','f5-stack');
  const repeats=new Map<string,number>();
  const entries=messages.map(message=>{
   const fallback=JSON.stringify([message.title,message.text]);
   const occurrence=(repeats.get(fallback)??0)+1;repeats.set(fallback,occurrence);
   const id=isOpaque(message.id)?message.id:null;
   return {message,id,key:id??JSON.stringify([fallback,occurrence])};
  });
  const marked=(e:(typeof entries)[number])=>e.id?persistent.has(e.key):transient.has(e.key);
  const rows:HTMLElement[]=[];
  for(const entry of [...entries].reverse()){
   const badge=node('span','f5-badge','Nuovo');
   badge.hidden=marked(entry);
   if(badge.hidden)badge.style.display='none';
   rows.push(badge);
   stack.append(wrap('div','f5-message',wrap('div','f5-row',node('h3',undefined,entry.message.title),badge),node('p',undefined,entry.message.text)));
  }
  if(!entries.length)stack.append(node('p','f5-muted','Nessun messaggio personale.'));
  const hidden=(e:HTMLElement,value:boolean)=>{e.hidden=value;e.style.display=value?'none':'';};
  const change=()=>{
   const unread=entries.filter(e=>!marked(e)).length;
   summary.textContent='Diario personale'+(unread?' · '+unread+(unread===1?' non letto':' non letti'):'');
   alert.textContent=unread===1?'1 nuovo messaggio personale':unread+' nuovi messaggi personali';
   hidden(notice,unread===0);
  };
  const read=()=>{
   const targeted=entries.filter(e=>!marked(e));
   if(!targeted.length)return;
   for(const e of targeted)(e.id?persistent:transient).add(e.key);
   for(const row of rows)hidden(row,true);
   // Only stable opaque IDs are written. Never save secret text in this cache.
   if(scope&&isOpaque(scope)&&targeted.some(e=>e.id)){
    try {storage().setItem(storagePrefix+scope,JSON.stringify([...persistent]));}
    catch{/* Reading stays in memory if persistence is unavailable. */}
   }
  };
  details.append(summary,stack);details.open=open;
  if(open)read();change();
  details.addEventListener('toggle',()=>{if(!details.isConnected)return;open=details.open;if(open)read();change();},{signal});
  return {notice,details};
 }
 return {select,render};
}
