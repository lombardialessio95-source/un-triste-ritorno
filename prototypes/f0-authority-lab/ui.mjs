import {openLab} from './authority.mjs';
const status=document.querySelector('#status');
try {
 const campaign=new URLSearchParams(location.search).get('campaign')||'demo';
 const lab=await openLab({campaign});let ticket,key;
 const actions={
  acquire:async()=>{ticket=await lab.acquire();key=(await lab.inspect()).pending;return 'Autorità acquisita';},
  commit:async()=>{const r=await lab.commit(ticket,crypto.randomUUID());key=r.key;return 'Effetto applicato';},
  publish:async()=>{await lab.publish(ticket,key);return 'Pubblicato nel simulatore';},
  reconcile:async()=>{await lab.reconcile(ticket,key);return 'Esito confermato';},
  checkpoint:async()=>{await lab.checkpoint(ticket);return 'Checkpoint salvato';},
  restore:async()=>{ticket=await lab.replace(ticket);key=null;return 'Checkpoint ripristinato';},
  release:()=>{lab.release();ticket=null;return 'Autorità rilasciata';}
 };
 async function show(message){
  const {epoch,total,fence,pending}=await lab.inspect();
  status.textContent=message+'\n'+JSON.stringify({epoch,total,fence,inAttesa:pending!==null},null,2);
 }
 for(const [id,action] of Object.entries(actions))document.querySelector('#'+id).onclick=async()=>{
  try{await show(await action());}catch(e){await show(e.code||e.message);}
 };
 await show('Pronto');
}catch(e){status.textContent=e.code||e.message;}
