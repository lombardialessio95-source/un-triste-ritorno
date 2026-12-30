// The installed host owns the room. Open its HTTP page at top level so
// the code and all game traffic stay on the hotspot, including on iOS.
const panel=document.getElementById('hotspot-entry');
if(panel && !(location.port==='8080' && location.protocol==='http:' && /^\d+\.\d+\.\d+\.\d+$/.test(location.hostname)) && !location.hash){
 panel.hidden=false;
 panel.innerHTML=`<form style="text-align:left;border:1px solid #47716d;border-radius:12px;padding:1rem;margin:1rem 0;background:#10191d;color:#eef6f5">
 <strong>Hotspot · Inquadra il QR sulla plancia</strong>
 <p>Collegati all’hotspot e usa la fotocamera del telefono. Se non puoi leggere il QR, inserisci qui l’indirizzo del tablet.</p>
 <label for="tablet-ip">Indirizzo del tablet</label>
 <input id="tablet-ip" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Es. 192.168.43.1" style="box-sizing:border-box;width:100%;font-size:16px;min-height:46px;margin:.4rem 0">
 <button style="width:100%;min-height:48px;color:#052222;background:#a5ecdb;font-weight:bold">Vai al codice stanza</button>
 <p role="status">Nella pagina che si apre, scrivi il codice e scegli il tuo nome.</p></form>`;
 const field=panel.querySelector('input'),status=panel.querySelector('[role=status]');
 try{field.value=localStorage.getItem('utr-last-tablet')||''}catch{}
 panel.querySelector('form').onsubmit=e=>{
  e.preventDefault();
  const match=field.value.trim().match(/^(?:http:\/\/)?((?:\d{1,3}\.){3}\d{1,3})(?::8080)?(?:\/(?:lan\/game-phone\.html)?)?$/i);
  const parts=match?.[1].split('.').map(Number);
  if(!parts||parts.some(n=>n>255)||!(parts[0]===10||parts[0]===192&&parts[1]===168||parts[0]===172&&parts[1]>=16&&parts[1]<=31)){
   status.textContent='Qui serve l’indirizzo numerico del tablet. Inserirai il codice stanza nella pagina successiva.';
   field.focus();return;
  }
  const ip=parts.join('.');
  try{localStorage.setItem('utr-last-tablet',ip)}catch{}
  location.assign('http://'+ip+':8080/lan/game-phone.html');
 };
}
