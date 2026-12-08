import {isRoomCode} from '../network/rooms.js';

// A room code identifies where to ask to join. It never identifies a player
// or proves that the phone may use their place.
export function gameInviteUrl(code:string,pageHref:string):URL {
 if(!isRoomCode(code))throw new Error('Codice stanza non valido');
 const url=new URL('./game-phone.html',pageHref);
 url.username='';
 url.password='';
 url.hash='stanza='+code;
 return url;
}

export function gameInviteCode(hash:string):string|null {
 const code=/^#stanza=([0-9A-F]{16})$/.exec(hash)?.[1];
 return code&&isRoomCode(code)?code:null;
}

function cancelled(error:unknown):boolean {
 return error instanceof Error&&error.name==='AbortError';
}

export async function showGameInvite(
 code:string, field:HTMLInputElement, status:HTMLElement
):Promise<void> {
 if(!isRoomCode(code))return;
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
