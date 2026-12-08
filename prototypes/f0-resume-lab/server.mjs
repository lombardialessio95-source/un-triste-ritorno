import http from 'node:http';
import {readFile} from 'node:fs/promises';
const root=new URL('./',import.meta.url);
const assets=new Map([['index.html','text/html'],['style.css','text/css'],
  ...['ui','lab','sav/store','sav/fixture','sav/schema','rec/recovery','rec/bridge'].map(m=>[m+'.mjs','text/javascript'])]);
// Loopback only. No Firebase, no network application calls, no upload endpoint.
export async function serve(port=0) {
  const server=http.createServer(async(req,res)=>{
    const file=req.url==='/'?'index.html':req.url.slice(1);
    if(req.method!=='GET'||!assets.has(file)){res.writeHead(404).end();return;}
    try {const b=await readFile(new URL(file,root));
      res.writeHead(200,{'content-type':assets.get(file)+'; charset=utf-8','x-content-type-options':'nosniff'}).end(b);
    } catch {res.writeHead(500).end();}
  });
  await new Promise((ok,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',ok);});
  return {server,origin:'http://127.0.0.1:'+server.address().port};
}
if(process.argv[1] && import.meta.url===new URL('file:'+process.argv[1]).href){
  const {origin}=await serve(Number(process.argv[2]??41672)); console.log('Banco locale: '+origin);
}
