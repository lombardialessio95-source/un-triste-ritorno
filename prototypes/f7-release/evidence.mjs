import {spawnSync} from 'node:child_process';
import {realpathSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
import {readInside,relPath,sha256,walk} from './paths.mjs';
import {CHECK,row} from './scan.mjs';
const phaseIds=Array.from({length:7},(_,i)=>'F'+i);
const testIds=['pwa-device','offline-recovery','spark-budget','rules-review','restore-rehearsal','rollback-rehearsal'];
const versionRe=/^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-[a-zA-Z0-9.-]{1,24})?$/;
const projectOrigin=/^https:\/\/github\.com\/lombardialessio95-source\/un-triste-ritorno(?:\.git)?$/i;
const documentedBase='03d9f8af229c6780c571682f3c26807056768927';
const oid=/^[a-f0-9]{40}$/;
const hash=/^[a-f0-9]{64}$/;
export function git(root,args){
  const r=spawnSync('git',['-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null','-C',root,...args],{env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0'},maxBuffer:2_000_000,timeout:15000});
  return r.status===0?r.stdout:null;
}
export function localIdentity(root){
  const top=git(root,['rev-parse','--show-toplevel']);
  if(!top||top.toString().trim()!==root)return null;
  const commit=git(root,['rev-parse','--verify','HEAD^{commit}'])?.toString().trim();
  const tree=git(root,['rev-parse','--verify','HEAD^{tree}'])?.toString().trim();
  const clean=git(root,['status','--porcelain=v1','--untracked-files=all']);
  if(!oid.test(commit??'')||!oid.test(tree??'')||!clean)return null;
  return {commit,tree,clean:clean.length===0};
}
const parse=b=>{try{return JSON.parse(b?.toString('utf8'));}catch{return null;}};
const tracks=(root,ancestor,descendant)=>oid.test(ancestor??'')&&oid.test(descendant??'')&&
  git(root,['merge-base','--is-ancestor',ancestor,descendant])!==null;
function safeLocal(base,p){
  if(!relPath(p))return null;
  // Version 1 volutamente limita l'analisi di singoli artefatti a 64 MiB.
  try {if(statSync(resolve(base,p)).size>64*1024*1024)return null;}
  catch{return null;}
  return readInside(base,p);
}
function reportArtifact(fileRoot,artifact){
  if(!relPath(artifact?.path)||!hash.test(artifact?.sha256??'')||!Number.isSafeInteger(artifact?.bytes)||artifact.bytes<0)
    return 'invalid-artifact-metadata';
  const file=safeLocal(fileRoot,artifact.path);
  return file===null?'artifact-absent-or-not-readable':file.length!==artifact.bytes||sha256(file)!==artifact.sha256?'artifact-mismatch':null;
}
function compareManifests(dirA,dirB){
  if(!dirA||!dirB||dirA===dirB)return null;
  const get=path=>{
    const scan=walk(path);
    if(scan.anomalies.length||scan.capped||!scan.files.size)return null;
    const out=new Map();
    for(const [p,info] of scan.files){const buf=safeLocal(path,p);if(!buf||buf.length!==info.size)return null;out.set(p,sha256(buf));}
    return out;
  };
  const a=get(dirA),b=get(dirB);
  if(!a||!b)return null;
  if(a.size!==b.size)return false;
  return [...a].every(([p,h])=>b.get(p)===h);
}
export function auditEvidence({root,fileRoot,inventory,acceptanceCommit,mode}){
  const docs=[], identity=localIdentity(root);
  const dependent=(id,title,reason)=>row(id,title,CHECK.unknown,reason);
  const add=(id,title,pass,reason)=>docs.push(row(id,title,pass?CHECK.pass:CHECK.fail,reason));
  if(!inventory)docs.push(dependent('inventory-release','Inventario versione / commit / tree','Inventario di rilascio non fornito.'));
  else if(inventory.versionSchema!==1||!versionRe.test(inventory.version??'')||!oid.test(inventory.commit??'')||!oid.test(inventory.tree??''))add('inventory-release','Inventario versione / commit / tree',false,'Schema inventario 1 non valido.');
  else if(!identity)docs.push(dependent('inventory-release','Inventario versione / commit / tree','Serve checkout Git completo alla radice; gli SHA dichiarati non bastano.'));
  else {
    const markerBytes=safeLocal(fileRoot,inventory.versionMarker);
    const marker=markerBytes?.toString('utf8').trim();
    add('inventory-release','Inventario versione / commit / tree',identity.clean&&inventory.commit===identity.commit&&inventory.tree===identity.tree&&marker===inventory.version,
       'Confrontati HEAD, tree, stato pulito e marker di versione dell’artefatto locale; risultati non diffusi dalla CLI.');
  }
  if(!Array.isArray(inventory?.artifacts)||inventory.artifacts.length===0)
    docs.push(dependent('artifacts','Artefatti, dimensioni e SHA-256','Nessun inventario artefatti da verificare.'));
  else {
    const findings=inventory.artifacts.slice(0,200).map(x=>reportArtifact(fileRoot,x)).filter(Boolean).map(code=>({code}));
    if(inventory.artifacts.length>200||new Set(inventory.artifacts.map(x=>x?.path)).size!==inventory.artifacts.length)findings.push({code:'invalid-artifact-list'});
    docs.push(row('artifacts','Artefatti, dimensioni e SHA-256',findings.length?CHECK.fail:CHECK.pass,
      'Disponibilità e hash confrontati localmente, non firma o verifica dei contenuti interni degli archivi.',findings));
  }
  if(inventory?.rebuild?.directoryA&&inventory?.rebuild?.directoryB){
    let same=null;
    try{
      const names=[inventory.rebuild.directoryA,inventory.rebuild.directoryB];
      const direct=names.every(n=>relPath(n)&&n.split('/').length===1);
      const dirs=direct?names.map(n=>realpathSync(resolve(fileRoot,n))):[];
      same=dirs.length===2&&dirs.every((d,i)=>d===resolve(fileRoot,names[i]))?compareManifests(...dirs):null;
    } catch {}
    docs.push(row('repro','Riproducibilità: confronto due output',same===null?CHECK.unknown:same?CHECK.pass:CHECK.fail,
      'Confronto completo dei due output già prodotti; verificare separatamente toolchain, indipendenza e corrispondenza al candidato.'));
  } else docs.push(dependent('repro','Riproducibilità: confronto due output','Due build pulite indipendenti non fornite o non verificabili; il diagnostico non lancia build.'));

  const manifestPath='docs/release-acceptances.json';
  const origin=git(root,['remote','get-url','origin'])?.toString().trim();
  const originMain=git(root,['rev-parse','--verify','refs/remotes/origin/main^{commit}'])?.toString().trim();
  const trusted=mode==='repository'&&projectOrigin.test(origin??'')&&identity?.clean&&
    tracks(root,documentedBase,acceptanceCommit)&&tracks(root,acceptanceCommit,originMain)&&tracks(root,acceptanceCommit,identity.commit);
  const ledger=trusted?parse(git(root,['show',acceptanceCommit+':'+manifestPath])):null;
  const invalidLedger=trusted&&ledger!==null&&(ledger.schemaVersion!==1||!Array.isArray(ledger.entries)||!Array.isArray(ledger.releaseChecks));
  const evidenceMatches=(e)=>{
    if(!e||!relPath(e.evidencePath)||!e.evidencePath.startsWith('docs/release-evidence/')||!hash.test(e.evidenceSha256??''))return false;
    const bytes=git(root,['show',acceptanceCommit+':'+e.evidencePath]);
    return Boolean(bytes?.length)&&sha256(bytes)===e.evidenceSha256;
  };
  for(const phase of phaseIds){
    const id='phase-'+phase,label='Accettazione effettiva '+phase;
    if(invalidLedger){add(id,label,false,'Formato registro ufficiale non valido.');continue;}
    const entries=ledger?.entries?.filter(e=>e?.phase===phase)??[];
    if(!entries.length){docs.push(dependent(id,label,'Nessuna accettazione ufficiale verificabile nel registro Git selezionato.'));continue;}
    const e=entries[0];
    add(id,label,entries.length===1&&e.authority==='CONTROLLO'&&e.decision==='accepted'&&
        e.scope==='integrated'&&tracks(root,e.acceptedCommit,acceptanceCommit)&&evidenceMatches(e),
        'Verificati decisione integrativa, commit antenato e hash dell’evidenza, nel commit di fiducia indicato.');
  }
  const descriptions={
    'pwa-device':'Installazione e aggiornamento PWA su dispositivi',
    'offline-recovery':'Interruzione rete, pausa e riconnessione',
    'spark-budget':'Quote Spark e osservabilità misurata',
    'rules-review':'Regole Firebase e riservatezza',
    'restore-rehearsal':'Ripristino backup provato fuori produzione',
    'rollback-rehearsal':'Rollback e compatibilità generazioni'
  };
  for(const id of testIds){
    const matches=ledger?.releaseChecks?.filter(e=>e?.id===id)??[];
    if(!matches.length){docs.push(dependent(id,descriptions[id],'Nessuna prova effettiva nel registro di fiducia per questa candidata.'));continue;}
    const x=matches[0];
    add(id,descriptions[id],matches.length===1&&x.authority==='CONTROLLO'&&x.result==='passed'&&x.executed===true&&
      x.scope==='real-candidate'&&oid.test(x.candidateCommit??'')&&tracks(root,x.candidateCommit,acceptanceCommit)&&
      x.candidateTree===inventory?.deploymentTree&&hash.test(x.candidateTree??'')&&evidenceMatches(x),
      'Prova effettiva depositata da CONTROLLO; legame a commit, hash di distribuzione e documento verificati, prova non rieseguita.');
  }
  // Nessun input esterno può scegliere lo stato di questo sbarramento.
  const deploy=inventory?.deploymentTree;
  const measured=deploymentDigest(root,inventory?.deploymentDir);
  docs.push(!deploy||!measured?dependent('deployment-digest','Impronta albero distribuzione','Manca impronta o albero di distribuzione verificabile.'):
    row('deployment-digest','Impronta albero distribuzione',hash.test(deploy)&&deploy===measured?CHECK.pass:CHECK.fail,'Impronta SHA-256 del manifest ordinato dei file effettivi della cartella di distribuzione.'));
  return {rows:docs,identity,trust:ledger&&!invalidLedger?'verified-git-ledger-provided-by-operator':'not-established'};
}
export function deploymentDigest(root,path){
  if(path!=='.'&&!relPath(path))return null;
  const base=resolve(root,path);
  try{if(realpathSync(base)!==base)return null;}catch{return null;}
  const scan=walk(base);
  if(scan.anomalies.length||scan.capped||!scan.files.size)return null;
  const all=[...scan.files.keys()].sort().map(p=>{const b=safeLocal(base,p);return b&&[p,sha256(b)];});
  if(all.some(v=>!v))return null;
  return sha256(JSON.stringify(all));
}
