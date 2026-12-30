(()=>{
 const button=document.createElement('button');
 button.type='button';button.id='map-view';button.hidden=true;
 document.body.append(button);
 let active=false,expanded=false;
 function paint(){
  document.body.classList.toggle('map-expanded',active&&expanded);
  button.hidden=!active;
  const label=expanded?'Plancia':'Espandi mappa';
  if(button.textContent!==label)button.textContent=label;
  button.setAttribute('aria-pressed',String(expanded));
 }
 let dock;
 const observerHeight=new ResizeObserver(()=>{
  if(dock && expanded)document.body.style.setProperty('--action-height',dock.offsetHeight+'px');
 });
 function refresh(){
  const show=!!document.querySelector('#game-dungeon:not([hidden]) .f5-iso-scene, .local-map .f5-iso-scene');
  if(show!==active){active=expanded=show;paint()}
  const next=show&&document.body.dataset.mode==='single'?document.querySelector('.f5-phone-actions'):null;
  if(next!==dock){
   observerHeight.disconnect();dock=next;
   if(dock)observerHeight.observe(dock);
  }
 }
 button.onclick=()=>{expanded=!expanded;paint()};
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){expanded=false;paint()}});
 const observer=new MutationObserver(refresh);
 observer.observe(document.querySelector('#game-dungeon')||document.getElementById('app'),{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
 refresh();
})();
