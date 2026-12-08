(() => {
 'use strict';
 const search=document.querySelector('.search');
 const print=document.querySelector('.print');
 const input=document.querySelector('#cerca'), reset=document.querySelector('#azzera');
 const rows=[...document.querySelectorAll('tbody tr[data-search]')];
 const isMatrix=rows.length>0;
 const docs=isMatrix?rows:[...document.querySelectorAll('section[data-search]')];
 const index=new Map([...document.querySelectorAll('nav li[data-target]')].map(li=>[li.dataset.target,li]));
 const normalize=s=>s.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('it-IT').replace(/[^\p{Letter}\p{Number}]+/gu,' ').trim();
 const content=docs.map(d=>normalize(d.dataset.search+' '+d.textContent));
 function run() {
  const tokens=normalize(input.value).split(/\s+/).filter(Boolean);
  let count=0;
  docs.forEach((node,i)=>{
   const relevant=tokens.every(x=>content[i].includes(x));
   node.hidden=!relevant;
   const nav=index.get(node.id);if(nav)nav.hidden=!relevant;
   count+=Number(relevant);
  });
  document.getElementById('risultati').textContent = count===0 ? 'Nessun risultato. Prova un termine più breve o azzera.' : count+(isMatrix?' regole':' sezioni')+(tokens.length?' trovate':' consultabili')+'.';
 }
 function clear() { input.value=''; run(); }
 function moveToHash() {
  const target=document.getElementById(location.hash.slice(1));
  if(!target) return;
  if(target.closest('[hidden]')) {clear();target.scrollIntoView();}
  const head=target.querySelector('h2'); if(head)head.focus({preventScroll:true});
 }
 search.hidden=false;print.hidden=false;
 print.addEventListener('click',()=>window.print());
 input.addEventListener('input',run);
 input.addEventListener('keydown',e=>{if(e.key==='Escape'&&input.value){clear();e.preventDefault();}});
 reset.addEventListener('click',()=>{clear();input.focus();});
 window.addEventListener('hashchange',moveToHash);
 run();
})();
