import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const files={'/':'index.html','/ui.mjs':'ui.mjs','/authority.mjs':'authority.mjs'};
export async function serve(port=0){
 const server=http.createServer(async(req,res)=>{
  const file=Object.hasOwn(files,req.url.split('?')[0])&&files[req.url.split('?')[0]];
  if(!file){res.writeHead(404).end();return;}
  try{res.writeHead(200,{'Content-Type':file.endsWith('.mjs')?'text/javascript':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(await readFile(new URL(file,import.meta.url)));}
  catch{res.end();}
 });
 await new Promise((resolve,reject)=>server.once('error',reject).listen(port,'127.0.0.1',resolve));
 return {server,origin:'http://127.0.0.1:'+server.address().port};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log((await serve(41673)).origin);
