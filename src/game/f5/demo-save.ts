import type { Voyage } from '../f2/index.js';

const DB='utr-post12-demo-completa';
const STORE='checkpoints';
const KEY='campaign';
export type SoloSave=Readonly<{version:1;revision:string;snapshot:Voyage<number>}>;
export function isSoloSave(value:unknown):value is SoloSave {
 if(typeof value!=='object'||value===null)return false;
 const s=value as Partial<SoloSave>,c=s.snapshot?.campaign;
 return s.version===1&&typeof s.revision==='string'&&s.revision.length>0&&c?.schema==='utr-f1/1'&&!c.localSolo&&c.id.startsWith('demo-')&&
   Number.isSafeInteger(c.turn)&&c.turn>0&&(c.phase==='boundary'&&c.outcome===null||c.phase==='terminal'&&(c.outcome==='victory'||c.outcome==='defeat'));
}
function open():Promise<IDBDatabase>{
 return new Promise((ok,fail)=>{
   const q=indexedDB.open(DB,1);let blocked=false;
   q.onupgradeneeded=()=>{q.result.createObjectStore(STORE);};
   q.onblocked=()=>{blocked=true;fail(Error('Salvataggio occupato da un’altra scheda'));};
   q.onerror=()=>fail(q.error??Error('Archivio non disponibile'));
   q.onsuccess=()=>{const db=q.result;if(blocked)db.close();else {db.onversionchange=()=>db.close();ok(db);}};
 });
}
export async function readSoloSave():Promise<SoloSave|null>{
 const db=await open();
 try{
   return await new Promise((ok,fail)=>{
     const q=db.transaction(STORE).objectStore(STORE).get(KEY);
     q.onerror=()=>fail(q.error??Error('Lettura non riuscita'));
     q.onsuccess=()=>q.result===undefined?ok(null):isSoloSave(q.result)?ok(q.result):fail(Error('Salvataggio non riconosciuto'));
   });
 }finally{db.close();}
}
/** CAS inside one read/write transaction; an older tab cannot overwrite a newer checkpoint.
 * A storage abort leaves the preceding checkpoint intact. */
export async function writeSoloSave(snapshot:Voyage<number>,previous:string|null):Promise<SoloSave>{
 const next:SoloSave={version:1,revision:crypto.randomUUID(),snapshot};
 if(!isSoloSave(next))throw Error('Si può salvare solo al confine del turno');
 const db=await open();
 try{
   await new Promise<void>((ok,fail)=>{
     const t=db.transaction(STORE,'readwrite',{durability:'strict'}),store=t.objectStore(STORE),q=store.get(KEY);
     let stopped:Error|undefined;
     t.onabort=()=>fail(stopped??t.error??Error('Scrittura non riuscita'));
     t.oncomplete=()=>ok();
     q.onsuccess=()=>{
       const current=q.result;
       if(current!==undefined&&!isSoloSave(current)){
         stopped=Error('Salvataggio non riconosciuto: nessuna sovrascrittura');t.abort();return;
       }
       if((current?.revision??null)!==previous){
         stopped=Error('Un’altra scheda ha aggiornato la partita. Riapri dall’ultimo salvataggio.');t.abort();return;
       }
       store.put(next,KEY);
     };
   });
   return next;
 }finally{db.close();}
}
