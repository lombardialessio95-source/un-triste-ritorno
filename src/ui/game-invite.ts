import {isInvite} from '../network/campaign-invite.js';
import {isRoomCode} from '../network/rooms.js';

// A room code identifies where to ask to join. It never identifies a player
// or proves that the phone may use their place.
export function gameInviteUrl(code:string,pageHref:string):URL {
 if(!isRoomCode(code)&&!isInvite(code))throw new Error('Codice stanza non valido');
 const url=new URL('./game-phone.html',pageHref);
 if(new URL(pageHref).searchParams.get('demo')==='1')url.searchParams.set('demo','1');
 url.username='';
 url.password='';
 url.hash=(isInvite(code)?'invito=':'stanza=')+code;
 return url;
}

export function gameInviteCode(hash:string):string|null {
 const code=/^#stanza=([0-9A-F]{16})$/.exec(hash)?.[1];
 return code&&isRoomCode(code)?code:null;
}

export function campaignInviteKey(hash:string):string|null{
 const key=/^#invito=([a-f0-9]{32})$/.exec(hash)?.[1];return isInvite(key)?key:null;
}

export function inviteQr(key:string,host:HTMLElement):void{
 const fn=(globalThis as unknown as {qrcode?:(version:number,level:string)=>{addData(s:string):void;make():void;getModuleCount():number;isDark(r:number,c:number):boolean}}).qrcode;
 host.replaceChildren();if(!fn)return;
 const q=fn(0,'M');q.addData(gameInviteUrl(key,location.href).href);q.make();
 const n=q.getModuleCount(),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 '+(n+8)+' '+(n+8));svg.setAttribute('width','208');svg.setAttribute('height','208');
 svg.setAttribute('role','img');svg.setAttribute('aria-label','Codice QR dell’invito');
 const bg=document.createElementNS(svg.namespaceURI,'rect');bg.setAttribute('width','100%');bg.setAttribute('height','100%');bg.setAttribute('fill','white');svg.append(bg);
 const path=document.createElementNS(svg.namespaceURI,'path');let d='';
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))d+='M'+(c+4)+' '+(r+4)+'h1v1h-1z';
 path.setAttribute('d',d);path.setAttribute('fill','black');svg.append(path);host.append(svg);
}
function cancelled(error:unknown):boolean {
 return error instanceof Error&&error.name==='AbortError';
}

export async function showGameInvite(
 code:string, field:HTMLInputElement, status:HTMLElement
):Promise<void> {
 if(!isRoomCode(code)&&!isInvite(code))return;
 const href=gameInviteUrl(code,window.location.href).href;
 field.value=href;
 field.hidden=true;
 status.textContent='';
 // The lobby clears the field if it moves to a different room or closes.
 // A late response from a share sheet then has no UI to update.
 const current=()=>field.value===href;
 const shareData={title:'Un triste ritorno',text:'Entra nella nostra partita',url:href};
 if(typeof navigator.share==='function'){
  try{
   if(typeof navigator.canShare!=='function'||navigator.canShare(shareData)){
    await navigator.share(shareData);
    return;
   }
  }catch(error){if(cancelled(error)||!current())return;}
 }
 if(!current())return;
 if(typeof navigator.clipboard?.writeText==='function'){
  try{
   await navigator.clipboard.writeText(href);
   if(current())status.textContent='Link copiato. Incollalo in un messaggio per invitare i giocatori.';
   return;
  }catch{/* No clipboard access: offer manual selection. */}
 }
 if(!current())return;
 field.hidden=false;
 field.focus();
 field.select();
 status.textContent='Tieni premuto sul link per copiarlo e inviarlo.';
}
