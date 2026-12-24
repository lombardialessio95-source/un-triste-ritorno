// The tablet owns the tree. Each paired channel gets a new identity and
// can only see its own private projection. No tree is copied to the phone.
export function store(){
 const tree=Object.create(null),listeners=new Set();
 const read=path=>path.split('/').reduce((x,k)=>x&&Object.hasOwn(x,k)?x[k]:null,tree)??null;
 function put(path,value){
  const keys=path.split('/'),last=keys.pop();
  let obj=tree;
  for(const key of keys)obj=obj[key]??=Object.create(null);
  if(value===null)delete obj[last];else obj[last]=structuredClone(value);
 }
 let queued=false;
 function notify(){
  if(queued)return;
  queued=true;queueMicrotask(()=>{queued=false;for(const f of [...listeners])f()});
 }
 function client(invite){
  const uid=crypto.randomUUID(),armed=new Map(),subs=new Set();
  let online=true,closed=false;
  function allow(path,method,value){
   if(!invite)return;
   if(path==='.info/connected'&&method==='read')return;
   const entry='campaignInvites/'+invite+'/entry',room=read(entry)?.room;
   if(path===entry&&method==='read'&&room)return;
   const base='rooms/'+room+'/';
   if(!room||!path.startsWith(base))throw Error('Accesso negato');
   const [key,id,child,extra,...rest]=path.slice(base.length).split('/');
   const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(x);
   if(rest.length||path.includes('//')||path.endsWith('/'))throw Error('Percorso non valido');
   if(method==='read'&&id===uid&&!child&&['admissions','requests','members'].includes(key))return;
   if(method==='write'&&key==='requests'&&id===uid&&!child&&!read(path)&&value?.invite===invite&&
      uuid(value.seat)&&read(entry).seats[value.seat]===value.name&&Object.keys(value).length===3)return;
   if(read(base+'members/'+uid)!==true)throw Error('permission_denied');
   if(method==='read'){
    if(!id&&['session','public','gamePublic'].includes(key))return;
    if(key==='tabletPresence'&&id==='links'&&uuid(child)&&!extra)return;
    if(id===uid&&!child&&['gamePrivate','private','acks','gameAcks','gameReceipts'].includes(key))return;
    if(id===uid&&uuid(child)&&!extra&&['gameReceipts','gameInbox'].includes(key))return;
   }
   if(id!==uid)throw Error('Accesso negato');
   if(method==='write'&&!child&&['acks','gameAcks'].includes(key)&&JSON.stringify(value).length<2048)return;
   if(method==='write'&&key==='gameInbox'&&uuid(child)&&!extra&&!read(path)&&typeof value?.payload==='string'&&
      value.stamp===read(base+'gamePublic/stamp')&&JSON.stringify(value).length<8192)return;
   if(key==='presence'){
    if(method==='arm'&&child==='links'&&uuid(extra)&&value==='gone')return;
    if(method==='update'&&!child&&uuid(value?.current)&&Object.keys(value).length===2&&
       value['links/'+value.current]==='live'&&armed.has(path+'/links/'+value.current))return;
   }
   throw Error('permission_denied');
  }
  function get(path){allow(path,'read');return path==='.info/connected'?online:structuredClone(read(path))}
  function disconnect(){
   online=false;for(const [p,v] of armed)put(p,v);armed.clear();notify();
  }
  return {uid,read:async p=>get(p),readServer:async p=>get(p),
   async write(p,v){allow(p,'write',v);put(p,v);notify()},
   async update(p,v){allow(p,'update',v);for(const [k,x] of Object.entries(v))put(p+'/'+k,x);notify()},
   async armDisconnect(p,v){allow(p,'arm',v);armed.set(p,v)},
   connection(on){if(!on)disconnect();else{online=true;notify()}},
   subscribe(p,next,error){
    let last;
    function run(){
     if(closed||!listeners.has(run))return;
     try{const v=get(p),key=JSON.stringify(v);if(key!==last){last=key;next(v)}}
     catch(e){stop();error(e)}
    }
    function stop(){listeners.delete(run);subs.delete(stop)}
    listeners.add(run);subs.add(stop);queueMicrotask(run);return stop;
   },
   async close(){closed=true;disconnect();for(const stop of subs)stop()}
  };
 }
 return client;
}

// Messages are ordered; chunking keeps each SCTP message below 16 KiB.
function channel(dc,receive){
 let buffer='';
 dc.onmessage=({data})=>{
  if(typeof data!=='string'||(buffer+=data.slice(1)).length>2000000){dc.close();return}
  if(data[0]==='!'){const msg=buffer;buffer='';try{receive(JSON.parse(msg))}catch{dc.close()}}
 };
 return obj=>{
  if(dc.readyState!=='open')return;
  const s=JSON.stringify(obj);
  for(let i=0;i<s.length;){
   let end=Math.min(s.length,i+4000);
   if(end<s.length&&/[\uD800-\uDBFF]/.test(s[end-1]))end--;
   dc.send((end===s.length?'!':'+')+s.slice(i,end));i=end;
  }
 };
}
export function serve(dc,t,invite){
 const subs=new Map();
 const send=channel(dc,async ({n,op,path,value})=>{
  try{
   if(!Number.isSafeInteger(n))throw Error();
   if(op==='stop'){subs.get(n)?.();subs.delete(n);return}
   if(op==='subscribe'){
    if(subs.size>=48)throw Error();
    subs.set(n,t.subscribe(path,v=>send({n,v}),()=>send({n,error:true})));return;
   }
   if(!['write','update','read','armDisconnect','connection'].includes(op))throw Error();
   send({n,v:await t[op](path,value)});
  }catch{send({n,error:true})}
 });
 dc.onclose=()=>t.close();
 dc.onopen=()=>send({uid:t.uid,invite});
}
export function remote(dc,ready,lost){
 let seq=0,live=true;const pending=new Map();
 const send=channel(dc,({n,v,error,uid,invite})=>{
  if(uid){ready({uid,read:p=>call('read',p),readServer:p=>call('read',p),
   write:(p,v)=>call('write',p,v),update:(p,v)=>call('update',p,v),
   armDisconnect:(p,v)=>call('armDisconnect',p,v),connection:on=>void call('connection',on).catch(()=>{}),
   subscribe(path,ok,fail){
    const n=++seq;pending.set(n,{ok,fail,sub:true});send({n,op:'subscribe',path});
    return ()=>{pending.delete(n);send({n,op:'stop'})}
   },async close(){dc.close()}},invite);return}
  const job=pending.get(n);if(!job)return;
  if(!job.sub||error)pending.delete(n);
  if(error)job.fail(Error('permission_denied'));else job.ok(v);
 });
 function call(op,path,value){
  return new Promise((ok,fail)=>{
   if(!live)return fail(Error('Disconnesso'));
   const n=++seq;pending.set(n,{ok,fail});send({n,op,path,value});
  });
 }
 dc.onclose=()=>{live=false;for(const job of [...pending.values()])job.fail(Error('Disconnesso'));pending.clear();lost()};
}
