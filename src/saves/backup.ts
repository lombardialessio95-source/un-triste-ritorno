import {parseDurable,type Durable} from './persistent.js';
import {LocalAuthority} from './local-authority.js';

export type BackupPreview=Readonly<{campaignId:string;checkpointId:string;generation:number;pingTotal:number;players:number;digest:string}>;
export async function previewBackup(json:string):Promise<BackupPreview>{
  const c=await parseDurable(json);
  return Object.freeze({campaignId:c.campaignId,checkpointId:c.checkpointId,generation:c.generation,pingTotal:c.pingTotal,players:c.players?.length??0,digest:c.digest});
}
export async function importBackup(json:string,confirmation:BackupPreview,replaceExisting=false):Promise<LocalAuthority>{
  const c=await parseDurable(json),p=await previewBackup(json);
  if(!confirmation||Object.keys(p).some(k=>p[k as keyof BackupPreview]!==confirmation[k as keyof BackupPreview]))throw Error('Backup preview changed');
  return LocalAuthority.open(c.campaignId,c,undefined,{digest:c.digest,replace:replaceExisting});
}
export async function exportBackup(a:LocalAuthority):Promise<{filename:string;json:string}>{
  const json=await a.exportConsolidated(),c=await parseDurable(json);
  return {filename:'utr-backup-'+c.generation+'.json',json};
}
export async function requestPersistentStorage():Promise<boolean>{
  try{return !!navigator.storage&&(await navigator.storage.persisted()||!!navigator.storage.persist&&await navigator.storage.persist());}catch{return false;}
}
export async function downloadBackup(a:LocalAuthority):Promise<void>{
  const {filename,json}=await exportBackup(a),url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=filename;link.click();
  // Release after the browser processes the download, not a save/commit.
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
