import {extname,posix} from 'node:path';
import {pathId,relPath,readInside,walk} from './paths.mjs';

export const CHECK = Object.freeze({pass:'SUPERATO',fail:'FALLITO',skip:'SALTATO',unknown:'NON ANCORA VERIFICABILE'});
export function row(id,label,status,reason,findings=[]){
  return {id,label,status,reason,executed:status===CHECK.pass||status===CHECK.fail,findings};
}
const textExt=/\.(?:html?|css|m?[jt]sx?|cjs|json|webmanifest|yaml|yml|txt|xml|md|ini|toml|conf|properties|pem|key|env)$/i;
const assetExt=/\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|webm|mp3|wav|ogg|mp4)$/i;
const pluck=(s,re,kind)=>Array.from(s.matchAll(re),m=>({token:m[1],kind}));
const jsRef=/(?:\b(?:import|export)\s+(?:(?:[^'";\n]+?\s+from\s*)?)|\b(?:import|require)\s*\(\s*)["']([^"'\n]+)["']/g;
const cssRef=s=>pluck(s,/(?:\burl\(\s*|@import\s+)["']?([^)"'\s;]+)["']?/g,'asset');
const report=(ctx,id,label,reason,findings=[],partial=false)=>row(id,label,findings.length?CHECK.fail:partial?CHECK.unknown:CHECK.pass,reason,findings);
const goodJson=(b)=>{try{return JSON.parse(b?.toString('utf8'));}catch{return null;}};
const isMedia=p=>assetExt.test(p);
function normalizedRef(raw){
  if(typeof raw!=='string')return null;
  const s=raw.trim().replaceAll('&amp;','&');
  if(!s||/^(?:data|mailto|tel|blob):/i.test(s))return {ignore:true};
  if(/^\/\//.test(s)||/^https?:/i.test(s)) {
    try{return {origin:new URL(s.startsWith('//')?'https:'+s:s).origin};}catch{return null;}
  }
  if(/^[a-z][a-z0-9+.-]*:/i.test(s)||/%(?:2f|5c|00)/i.test(s))return null;
  const p=s.split(/[?#]/,1)[0];
  try{return {path:decodeURIComponent(p),anchor:s.includes('#')?decodeURIComponent(s.split('#').slice(1).join('#')):null};}catch{return null;}
}
function literalsInPrecache(s){
  return Array.from(s.matchAll(/\b(?:addAll|precacheAndRoute)\(\s*\[([^\]]{0,12000})\]/g),m=>m[1]).flatMap(b=>
    Array.from(b.matchAll(/(?:^|,)\s*["']([^"'\n]+)["']\s*(?=,|$)/g),m=>({token:m[1],kind:'asset'})));
}
function links(file,s) {
  const x=extname(file).toLowerCase();
  if(x==='.html'||x==='.htm'){
    const clean=s.replace(/<!--[\s\S]*?-->/g,'');
    return [
      ...pluck(clean,/\b(?:src|href|poster|action|data)\s*=\s*"([^"]+)"/gi,'link'),
      ...pluck(clean,/\b(?:src|href|poster|action|data)\s*=\s*'([^']+)'/gi,'link'),
      ...pluck(clean,/\b(?:src|href|poster|action|data)\s*=\s*([^"'\s=>][^\s>]*)/gi,'link'),
      ...Array.from(clean.matchAll(/\bsrcset\s*=\s*["']([^"']+)["']/gi),m=>m[1]).filter(x=>!x.trimStart().startsWith('data:'))
        .flatMap(set=>set.split(',').map(p=>({token:p.trim().split(/\s+/,1)[0],kind:'asset'}))),
      ...cssRef(clean),...pluck(clean,jsRef,'module')
    ];
  }
  if(x==='.css')return cssRef(s);
  if(/\.[cm]?[jt]sx?$/.test(x))return [...pluck(s,jsRef,'module'),
    ...pluck(s,/\b(?:fetch|new\s+URL|register)\(\s*["']([^"']+)["']/g,'link'),...literalsInPrecache(s)];
  if(x==='.webmanifest'||/(^|\/)manifest\.json$/.test(file)){
    const m=goodJson(s);
    return [
      ...[m?.start_url,m?.scope,m?.id].filter(v=>typeof v==='string').map(token=>({token,kind:'link'})),
      ...[...(Array.isArray(m?.icons)?m.icons:[]),...(Array.isArray(m?.screenshots)?m.screenshots:[])]
        .filter(p=>typeof p?.src==='string').map(p=>({token:p.src,kind:'asset'}))
    ];
  }
  return [];
}
function looksSave(o){
  if(!o||typeof o!=='object'||Array.isArray(o))return false;
  const roots=[o,o.state,o.campaign,o.payload,o.game].filter(x=>x&&typeof x==='object');
  return roots.some(x=>{
    const names=Object.keys(x).map(k=>k.toLowerCase());
    const has=(...keys)=>keys.some(k=>names.includes(k));
    return has('campaignid','campaign_id','sessionid','idcampagna','targetcoordinate','destination','seeddestinazione','winningcoordinate','coordinatavincente')&&
      has('players','playerstates','giocatori','crew','personaggi')&&has('turn','turnid','round','turno','history','diario','ship','nave','state');
  });
}
function credentialCodes(s,file){
  const codes=[];
  if(/-----BEGIN (?:ENCRYPTED |OPENSSH |RSA |EC |DSA )?PRIVATE KEY-----/.test(s))codes.push('private-key-block');
  if(/\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|sk_live_[A-Za-z0-9]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16})\b/.test(s))codes.push('provider-secret-pattern');
  if(/\b(?:secret|private[_-]?key|client[_-]?secret|auth[_-]?token|password|access[_-]?token|service[_-]?key)\b["']?\s*[:=]\s*["']?([\w+./=-]{12,})/gi.test(s)){
    const vals=Array.from(s.matchAll(/\b(?:secret|private[_-]?key|client[_-]?secret|auth[_-]?token|password|access[_-]?token|service[_-]?key)\b["']?\s*[:=]\s*["']?([\w+./=-]{12,})/gi),m=>m[1]);
    if(vals.some(x=>!/(?:example|placeholder|replace|changeme|synthetic|env\.|process\.|dummy|your[_-]|redacted|not[_-]set)/i.test(x)))codes.push('sensitive-assignment');
  }
  if(/(?:^|\/)\.env(?:\.[^/]+)?$/.test(file)&&!/\.(?:example|template|sample)$/i.test(file)&&/^\s*[A-Z][A-Z0-9_]+\s*=\s*\S+/m.test(s))codes.push('populated-env-file');
  if(/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s/@:]+:[^\s/@]+@/i.test(s))codes.push('credential-bearing-uri');
  return codes;
}
const fileFinding=(p,code,extra)=>({file:pathId(p),code,...extra});
function existingPath(raw,files){
  if(files.has(raw))return raw;
  if(files.has(raw.replace(/\/$/,'')+'/index.html'))return raw.replace(/\/$/,'')+'/index.html';
  return null;
}
export function staticAudit(root,config={}){
  const {files,anomalies,capped}=walk(root);
  const limit=config.maxFileBytes??2_000_000;
  const limitText=config.maxTextBytes??4_000_000;
  const deployment=config.deploymentDir;
  const inDeploy=p=>deployment==='.'||p===deployment||p.startsWith(deployment+'/');
  const required=Array.isArray(config.requiredFiles)?config.requiredFiles:[];
  const knownOrigins=new Set(config.allowedExternalOrigins??[]);
  const owned=new Set(config.assetRoots??[]);
  const sourceRoots=config.sourceRoots??[];
  const ignoredAssets=new Set(config.dynamicAssets??[]);
  const htmlAnchors=new Map();
  const missing=[],badPaths=[],external=[],secrets=[],saves=[],large=[],partialFiles=[],invalidManifests=[],depUsage=new Set(),referenced=new Set(),proto=[];
  const rootEvidence=deployment==='.'?files.has('index.html'):relPath(deployment)&&files.has(deployment+'/index.html');
  if(!rootEvidence)missing.push({code:'missing-deployment-index'});
  for(const p of required)if(!files.has(p))missing.push(fileFinding(p,'missing-required-file'));
  const checkManifest=config.manifestPath;
  if(checkManifest&&!files.has(checkManifest))invalidManifests.push({code:'manifest-absent'});
  for(const [p,info] of files){
    const publish=inDeploy(p);
    if(publish&&/(^|\/)prototypes(?:\/|$)/.test(p))proto.push(fileFinding(p,'prototype-in-deployment'));
    if(publish&&info.size>limit)large.push(fileFinding(p,'file-over-budget',{bytes:info.size}));
    const needRead=textExt.test(p)||/(^|\/)\.env(?:\.[^/]+)?$/.test(p)||/(?:save|salvataggio|checkpoint|backup|campaign|campagna)/i.test(p);
    if(!needRead)continue;
    if(info.size>limitText){partialFiles.push(fileFinding(p,'text-size-limit'));continue;}
    const b=readInside(root,p);if(!b){partialFiles.push(fileFinding(p,'unreadable'));continue;}
    const s=b.toString('utf8');
    for(const code of credentialCodes(s,p))secrets.push(fileFinding(p,code));
    const o=/\.json$/i.test(p)?goodJson(s):null;
    if(looksSave(o))saves.push(fileFinding(p,'game-save-shape'));
    else if(/(?:^|\/)(?:saves?|salvataggi|backups?)\/[^/]+\.(?:zip|tar|gz|enc|bin)$/i.test(p))saves.push(fileFinding(p,'archive-in-save-directory-review'));
    if((/(^|\/)(?:manifest\.json|[^/]+\.webmanifest)$/i.test(p)&&publish)||p===checkManifest){
      const m=goodJson(s);
      if(!m||typeof m.start_url!=='string'||!m.start_url||!Array.isArray(m.icons)||!m.icons.length||
        m.icons.some(i=>typeof i?.src!=='string'||!i.src))invalidManifests.push(fileFinding(p,'invalid-manifest-shape'));
    }
    const source=sourceRoots.some(x=>x==='.'||p===x||p.startsWith(x+'/'));
    if(publish||source){
      for(const {token,kind} of links(p,s)){
        if(kind==='module'&&!/^[./]|^[a-z][a-z0-9+.-]*:/i.test(token)){
          if(source){const parts=token.split('/');depUsage.add(parts[0].startsWith('@')?parts.slice(0,2).join('/'):parts[0]);}
          if(publish&&!/^node:/.test(token))badPaths.push(fileFinding(p,'bare-deployed-import'));
          continue;
        }
        if(!publish)continue;
        const ref=normalizedRef(token);
        if(!ref){badPaths.push(fileFinding(p,'unsupported-or-malformed-reference'));continue;}
        if(ref.ignore)continue;
        if(ref.origin){if(!knownOrigins.has(ref.origin))external.push(fileFinding(p,'unexpected-external-origin'));continue;}
        if(ref.path.startsWith('/')||ref.path.includes('\\')||ref.path.includes(':')){badPaths.push(fileFinding(p,'absolute-or-unsupported-reference'));continue;}
        const target=ref.path?posix.normalize(posix.join(posix.dirname(p),ref.path)):p;
        if(target.startsWith('../')||!inDeploy(target)){badPaths.push(fileFinding(p,'reference-outside-deployment'));continue;}
        const found=existingPath(target,files);
        if(!found)missing.push(fileFinding(p,'referenced-file-absent'));
        else {
          referenced.add(found);
          if(ref.anchor&&!ref.anchor.startsWith(':~:text=')&&/\.html?$/i.test(found)){
            if(!htmlAnchors.has(found)){
              const contents=(files.get(found)?.size??Infinity)<=limitText?readInside(root,found):null;
              htmlAnchors.set(found,contents?new Set(Array.from(contents.toString('utf8').replace(/<!--[\s\S]*?-->/g,'').matchAll(/\b(?:id|name)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s=>]+))/gi),m=>m[1]??m[2]??m[3])):null);
            }
            const anchors=htmlAnchors.get(found);
            if(anchors&&!anchors.has(ref.anchor))missing.push(fileFinding(p,'referenced-anchor-absent'));
          }
        }
      }
    }
  }
  const dead=[];
  for(const [p] of files)if(inDeploy(p)&&isMedia(p)&&!referenced.has(p)&&!ignoredAssets.has(p)&&
     (!owned.size||[...owned].some(x=>p.startsWith(x+'/'))))dead.push(fileFinding(p,'asset-without-literal-reference'));

  const manifest=goodJson(readInside(root,'package.json'));
  const lock=goodJson(readInside(root,'package-lock.json'));
  const deps=Object.keys(manifest?.dependencies??{});
  const declaredRuntime=new Set(config.dynamicDependencies??[]);
  const unused=deps.filter(n=>!depUsage.has(n)&&!declaredRuntime.has(n)).map(n=>({file:pathId('dep:'+n),code:'dependency-without-literal-use'}));
  const rootLock=lock?.packages?.[''];
  const mapMatch=(a,b)=>Object.keys(a??{}).length===Object.keys(b??{}).length&&Object.keys(a??{}).every(k=>a[k]===b?.[k]);
  const needsLock=Boolean(manifest)&&(deps.length+Object.keys(manifest.devDependencies??{}).length>0);
  const lockErr=needsLock&&(!rootLock||!mapMatch(manifest.dependencies,rootLock.dependencies)||!mapMatch(manifest.devDependencies,rootLock.devDependencies));
  const noScan=capped||anomalies.length>0||partialFiles.length>0;
  const rows=[
    report(null,'inventory','Inventario ispezionabile','Nessun link simbolico seguito; inventario con limite dichiarato.',anomalies,capped),
    report(null,'required','File richiesti e riferimenti locali','Controllo statico di index, contratto file e riferimenti letterali; hash degli elementi indicati con codice file.',missing,noScan),
    report(null,'pages','Percorsi GitHub Pages','Riferimenti relativi e confinati alla cartella di distribuzione; distinzione maiuscole/minuscole esatta.',badPaths,noScan||!rootEvidence),
    report(null,'remote','Risorse esterne inattese','Origini letterali confrontate con allowlist esatta; nessuna richiesta di rete eseguita.',external,noScan||!rootEvidence),
    report(null,'orphan-assets','Asset senza uso apparente','Controllo euristico: dichiarare gli asset usati dinamicamente; non prova asset inutilizzato.',dead,noScan||!rootEvidence),
    report(null,'size','Budget peso file','Peso grezzo dei file nella cartella di distribuzione, non traffico/accounting.',large,noScan||!rootEvidence),
    report(null,'credentials','Indicatori di segreti','Analisi a pattern locale senza mostrare percorsi, righe o valori; non è garanzia di assenza.',secrets,noScan),
    report(null,'saves','Possibili salvataggi reali','Forma JSON e archivi sospetti: controllo conservativo, richiede revisione locale.',saves,noScan),
    row('dependencies','Dipendenze runtime senza uso apparente',unused.length?CHECK.fail:!manifest||!sourceRoots.length||noScan?CHECK.unknown:CHECK.pass,'Solo dipendenze runtime e import letterali; devDependencies, transitive e import dinamici da esaminare separatamente.',unused),
    row('lock','Coerenza dichiarazioni e lockfile',lockErr?CHECK.fail:!manifest?CHECK.skip:CHECK.pass,'Confronto manifest/lockfile; non attesta che una build sia riproducibile.',lockErr?[{code:'lock-disagrees'}]:[]),
    row('manifest','Forma manifest opzionale',invalidManifests.length?CHECK.fail:!checkManifest?CHECK.unknown:CHECK.pass,'Controllo statico di forma e riferimenti. Nessuna installazione PWA provata.',invalidManifests),
    report(null,'prototype-scope','Separazione prototipi e distribuzione','I prototipi possono stare nel codice sorgente, non nell’albero degli asset pubblicabili.',proto,noScan||!rootEvidence)
  ];
  return {rows,scannedFiles:files.size,partial:partialFiles.length,capped};
}
