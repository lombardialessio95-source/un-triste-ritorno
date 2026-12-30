import {store,serve,remote} from './lan-store.js';
const client=store(),tablet=client(),socket=()=>new WebSocket('ws://'+location.host+'/room');
export async function openGame(){return tablet}
let owner;
function reset(){owner?.close();owner=null}
document.addEventListener('wifi-reset',reset);
window.addEventListener('pagehide',reset);
export function host(key,el){
 reset();
 const params=new URLSearchParams(location.hash.slice(1));
 const address=params.get('address');
 const note=el.parentElement.querySelector('p');
 note.textContent='Collegate i telefoni all’hotspot del tablet. Aprite Safari o Chrome e digitate nella barra degli indirizzi '+(address||'l’indirizzo del tablet')+'.';
 el.classList.add('pair');
 const field=document.createElement('input'),status=document.createElement('p'),start=document.createElement('button');
 field.placeholder='Codice stanza';field.maxLength=12;
 field.value=document.querySelector('#room-code').value;
 start.textContent='Apri stanza';start.type='button';
 el.replaceChildren(status,field,start);
 start.onclick=()=>{
  const code=field.value.trim().toUpperCase();
  if(!/^[A-Z0-9]{3,12}$/.test(code)){status.textContent='Scegli da 3 a 12 lettere o numeri, senza spazi.';return}
  start.disabled=true;field.disabled=true;
  const ws=owner=socket(),peers=new Map();
  ws.onopen=()=>ws.send('H'+params.get('token')+code);
  ws.onmessage=({data})=>{
   if(ws!==owner)return;
   if(data==='OK'){
    field.hidden=start.hidden=true;
    status.textContent='Codice stanza · '+code+' — Ogni giocatore sceglie il proprio nome. Conferma qui le richieste.';return;
   }
   const id=data.slice(1,37),peer=peers.get(id);
   if(data[0]==='+'){
    const dc={readyState:'open',send:s=>{if(ws.readyState===1)ws.send('='+id+s)},close:()=>{if(ws.readyState===1)ws.send('-'+id)}};
    peers.set(id,dc);serve(dc,client(key),key);dc.onopen();
   }else if(data[0]==='=')peer?.onmessage({data:data.slice(37)});
   else if(data[0]==='-'&&peer){peers.delete(id);peer.readyState='closed';peer.onclose()}
  };
  ws.onclose=()=>{
   for(const p of peers.values()){p.readyState='closed';p.onclose()}
   if(owner===ws){
    status.textContent='Stanza chiusa. Riaprila per collegare i telefoni.';
    start.disabled=field.disabled=start.hidden=field.hidden=false;
   }
  };
 };
 if(field.value)start.click();
}
export function join(ready){
 const el=document.querySelector('#join-form'),box=document.createElement('form');
 box.className='phone-lobby';
 box.innerHTML='<label>Codice stanza <input maxlength="12" autocomplete="off" required placeholder="Es. LUNA"></label><button>Cerca stanza</button><p role="status"></p>';
 el.before(box);el.hidden=true;
 const status=box.querySelector('p'),button=box.querySelector('button');
 box.onsubmit=e=>{
  e.preventDefault();if(button.disabled)return;
  const code=box.querySelector('input').value.trim().toUpperCase();
  if(!/^[A-Z0-9]{3,12}$/.test(code)){status.textContent='Inserisci da 3 a 12 lettere o numeri.';return}
  button.disabled=true;status.textContent='Cerco la stanza…';
  let active=false,reason='';
  const ws=socket();
  const dc={get readyState(){return ws.readyState===1?'open':'closed'},send:s=>ws.send(s),close:()=>ws.close()};
  remote(dc,(t,key)=>{active=true;box.remove();el.hidden=false;ready(t,key)},()=>{
   if(active){location.reload();return}
   button.disabled=false;status.textContent=reason||'Collegamento interrotto. Verifica l’hotspot e riprova.';
  });
  ws.onopen=()=>ws.send('P'+code);
  ws.onmessage=e=>{
   reason=({wrong:'Codice errato. Controlla il codice sul tablet.',closed:'La stanza non è ancora aperta.',wait:'Attendi un secondo e riprova.',full:'Stanza piena.'})[e.data];
   if(!reason)dc.onmessage(e);
  };
  ws.onclose=()=>dc.onclose();
 };
}
