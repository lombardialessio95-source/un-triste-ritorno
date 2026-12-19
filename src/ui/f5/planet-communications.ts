/** Public, in-game radio state, deliberately independent of Firebase readiness. */
export type PlanetCommunications='active'|'interrupted'|null;
type DisplayState=PlanetCommunications|undefined;
export function mountPlanetCommunications(){
 const element=document.createElement('section'), label=document.createElement('p'), warning=document.createElement('p');
 element.setAttribute('aria-label','Comunicazioni planetarie');element.hidden=true;
 element.style.cssText='padding:.35rem .65rem;margin:.35rem 0;border:1px solid currentColor;border-radius:.65rem;background:#0d171c';
 label.style.cssText='margin:0;font-weight:700;font-size:1rem';label.setAttribute('role','status');
 warning.style.cssText='margin:.3rem 0 0;font-size:.95rem;color:#ffe0e4';warning.setAttribute('role','alert');warning.hidden=true;
 const help='Nessun richiamo o rientro generale a distanza. Ogni personaggio deve rientrare dal proprio terminale. La nave aspetta tutti i superstiti.';
 element.append(label,warning);
 let previous:DisplayState;
 return {element,update(state:DisplayState){
  const next=state==='active'||state==='interrupted'||state===null?state:undefined;
  if(next===previous&&element.hidden===(next===undefined))return;
  previous=next;element.hidden=next===undefined;element.dataset.planetCommunications=next??'none';
  const unavailable=next==='interrupted';
  label.textContent=unavailable?'Comunicazioni planetarie interrotte':next==='active'?'Comunicazioni planetarie attive':'Comunicazioni planetarie · Nessuna spedizione';
  element.style.color=unavailable?'#ff9ea9':next==='active'?'#a3f6b7':'#cedbe2';
  warning.hidden=!unavailable;warning.textContent=unavailable?help:'';
 }};
}
