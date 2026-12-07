import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {resolve,relative,isAbsolute,sep} from 'node:path';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const pathId = p => 'file#'+sha256(p).slice(0,16);
export const relPath = p => typeof p==='string' && p.length>0 && p.length<=512 && !p.includes('\\') && !p.includes(':') && !isAbsolute(p) && p.split('/').every(x=>x&&x!=='.'&&x!=='..'&&!/[\u0000-\u001f]/u.test(x));

export function readInside(root,p){
  if(!relPath(p))return null;
  try {
    let v=root;
    for(const segment of p.split('/')){v=resolve(v,segment);if(lstatSync(v).isSymbolicLink())return null;}
    const r=relative(root,realpathSync(v));
    return r&&!r.startsWith('..'+sep)&&!isAbsolute(r)&&lstatSync(v).isFile()?readFileSync(v):null;
  }catch{return null;}
}

export function walk(root,limit=25000){
  const files=new Map(), anomalies=[];
  let capped=false;
  function descend(prefix){
    let entries;
    try{entries=readdirSync(resolve(root,prefix),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'));}
    catch{anomalies.push({code:'unreadable-directory',file:pathId(prefix||'.')});return;}
    for(const item of entries){
      if(['.git','node_modules'].includes(item.name)&&item.isDirectory())continue;
      if(files.size+anomalies.length>=limit){capped=true;return;}
      const path=prefix?prefix+'/'+item.name:item.name;
      if(!relPath(path)){anomalies.push({code:'unsafe-name',file:pathId(path)});continue;}
      if(item.isSymbolicLink()){anomalies.push({code:'symlink-not-followed',file:pathId(path)});continue;}
      if(item.isDirectory()){descend(path);continue;}
      if(!item.isFile()){anomalies.push({code:'special-file',file:pathId(path)});continue;}
      try{files.set(path,{size:lstatSync(resolve(root,path)).size});}
      catch{anomalies.push({code:'unreadable-file',file:pathId(path)});}
    }
  }
  descend('');
  return {files,anomalies,capped};
}
