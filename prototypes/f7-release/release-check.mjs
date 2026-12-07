import {realpathSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {resolve,dirname,relative,isAbsolute,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {staticAudit,CHECK,row} from './scan.mjs';
import {auditEvidence,deploymentDigest} from './evidence.mjs';
import {relPath} from './paths.mjs';
const within=(base,path)=>{const r=relative(base,path);return !r||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r));};
function loadLocal(path){return JSON.parse(readFileSync(path,'utf8'));}
function validConfig(config){
  if(!config||typeof config!=='object'||Array.isArray(config))return false;
  const paths=['requiredFiles','assetRoots','sourceRoots','dynamicAssets'];
  for(const field of paths)
    if(config[field]!==undefined&&(!Array.isArray(config[field])||config[field].some(v=>!relPath(v)&&!(field==='sourceRoots'&&v==='.'))))return false;
  for(const key of ['maxFileBytes','maxTextBytes'])
    if(config[key]!==undefined&&(!Number.isSafeInteger(config[key])||config[key]<1||config[key]>64*1024*1024))return false;
  const allowed=config.allowedExternalOrigins;
  if(allowed!==undefined&&(!Array.isArray(allowed)||allowed.some(s=>{try{const u=new URL(s);return u.protocol!=='https:'||u.origin!==s;}catch{return true;}})))return false;
  return (config.deploymentDir==='.'||relPath(config.deploymentDir))&&(config.manifestPath===undefined||relPath(config.manifestPath))&&
    (config.dynamicDependencies===undefined||Array.isArray(config.dynamicDependencies)&&config.dynamicDependencies.every(x=>typeof x==='string'));
}
export function evaluate({root,config,inventory=null,fileRoot=root,acceptanceCommit=null,mode='repository'}){
  if(!validConfig(config)||!['repository','synthetic'].includes(mode))throw new Error('invalid-config');
  let gateConfig=null;
  if(inventory&&inventory.deploymentDir!==config.deploymentDir)
    gateConfig=row('deployment-contract','Cartella di distribuzione coerente',CHECK.fail,'Config e inventario puntano ad alberi di distribuzione diversi.');
  const staticResult=staticAudit(root,config);
  const e=auditEvidence({root,fileRoot,inventory,acceptanceCommit,mode});
  const checks=staticResult.rows.concat(e.rows,gateConfig?[gateConfig]:[]);
  if(mode==='synthetic')checks.push(row('synthetic-mode','Verifica su candidata effettiva',CHECK.skip,'Dati sintetici: mai idonei al rilascio.'));
  const counts=Object.fromEntries(Object.values(CHECK).map(s=>[s,checks.filter(x=>x.status===s).length]));
  const ready=mode==='repository'&&e.trust!=='not-established'&&checks.length>0&&checks.every(x=>x.status===CHECK.pass&&x.executed===true);
  return {schemaVersion:1,mode,ready,result:ready?'PRONTO PER REVISIONE CONTROLLO':'NON PRONTO',
    publishAuthorized:false,identity:e.identity,acceptanceEvidence:e.trust,scannedFiles:staticResult.scannedFiles,counts,checks};
}
export function toMarkdown(result){
  let s='# UN TRISTE RITORNO · Diagnostica preventiva F7\n\n'+
    '**Esito: '+result.result+'** · '+(result.mode==='synthetic'?'Dati sintetici':'Snapshot locale')+' · Nessuna autorizzazione a pubblicare.\n\n';
  if(result.identity)s+='Checkpoint osservato: `'+result.identity.commit+'`; tree `'+result.identity.tree+'`.\n\n';
  s+='File inventariati: '+result.scannedFiles+'. '+Object.entries(result.counts).map(([k,v])=>k+': '+v).join(' · ')+'.\n\n';
  for(const c of result.checks){
    s+='### '+c.id+' · '+c.label+'\n\n**'+c.status+'** · '+c.reason+'\n\n';
    for(const f of c.findings)s+='- '+f.code+(f.file?' (`'+f.file+'`)':'')+(f.bytes?' · '+f.bytes+' B':'')+'\n';
    if(c.findings.length)s+='\n';
  }
  return s+'Un controllo non eseguito non è un controllo superato. Lo strumento non effettua pubblicazioni, backup, rollback o chiamate Firebase.\n';
}
function main(){
  try{
    const {values:v}=parseArgs({options:{
      target:{type:'string'},config:{type:'string'},inventory:{type:'string'},evidence:{type:'string'},
      'acceptance-commit':{type:'string'},json:{type:'string'},markdown:{type:'string'},
      synthetic:{type:'boolean'},'compute-digest':{type:'boolean'}
    }});
    if(!v.target||!v.config)throw new Error('missing-options');
    const root=realpathSync(v.target);
    if(!statSync(root).isDirectory())throw new Error('invalid-target');
    const config=loadLocal(v.config);
    const fileRoot=v.evidence?realpathSync(v.evidence):root;
    for(const outfile of [v.json,v.markdown].filter(Boolean)){
      const dest=resolve(realpathSync(dirname(outfile)),outfile.split(sep).at(-1));
      if(within(root,dest))throw new Error('readonly-target');
    }
    if(v['compute-digest']){
      if(!validConfig(config))throw new Error('invalid-config');
      const hash=deploymentDigest(root,config.deploymentDir);
      console.log(hash??'NON ANCORA VERIFICABILE');return hash?0:1;
    }
    const result=evaluate({root,config,inventory:v.inventory?loadLocal(v.inventory):null,
      fileRoot,acceptanceCommit:v['acceptance-commit'],mode:v.synthetic?'synthetic':'repository'});
    // wx impedisce sovrascrittura anche attraverso symlink; nessun file creato nel target.
    if(v.json)writeFileSync(v.json,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
    const md=toMarkdown(result);
    if(v.markdown)writeFileSync(v.markdown,md,{flag:'wx'});
    else process.stdout.write(md);
    return result.ready?0:1;
  }catch{
    process.stderr.write('F7: opzioni, evidenze o destinazione non utilizzabili. Nessun dettaglio di contenuto esportato.\n');return 2;
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)process.exitCode=main();
