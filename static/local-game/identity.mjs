import {setupFullscreen} from '../ui/game-tablet-device.js';

const control=document.querySelector('[data-utr-fullscreen]');
const hint=document.getElementById('utr-fullscreen-status');
if(control&&hint)setupFullscreen({fullscreenButton:control,fullscreenMessage:hint});

for(const link of document.querySelectorAll('a[data-utr-link]')){const glyph=document.createElement('span');glyph.setAttribute('aria-hidden','true');glyph.textContent=link.target==='_blank'?'↗':'↶';link.prepend(glyph);}
const pending=/^(Sto aprendo la partita|Sto collegando i telefoni|Cerco la partita|Invio la richiesta al tablet|Sto aggiornando la partita sul telefono|Cerco le campagne|Avvio della campagna|Caricamento della campagna|Ripristino della partita|Sto verificando l’ultima scelta)/i;
for(const id of ['status','catalog-status','campaign-status','managed-phase','game-sync-alert']){
 const status=document.getElementById(id);
 if(!status)continue;
 status.classList.add('utr-feedback');
 const update=()=>status.classList.toggle('utr-loading',pending.test(status.textContent.trim()));
 new MutationObserver(update).observe(status,{characterData:true,childList:true,subtree:true});
 update();
}
