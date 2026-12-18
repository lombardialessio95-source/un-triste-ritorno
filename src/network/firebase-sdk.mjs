import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, inMemoryPersistence, browserSessionPersistence, browserLocalPersistence, setPersistence } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, get, set, update, onValue, onDisconnect, goOffline, goOnline } from 'firebase/database';

// Single deadline from before token acquisition through body decoding. A timed-out
// token promise cannot be cancelled by Auth, but its eventual result cannot launch fetch.
export async function readServerDeadline(path,getToken,request,active=()=>true,timeout=10000,externalSignal,endpoint){
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(externalSignal?.aborted)abort();else externalSignal?.addEventListener('abort',abort,{once:true});
  let timer,stop;
  const ensure=()=>{if(!active()||controller.signal.aborted)throw Error('Server read uncertain or closed');};
  try{
    const cutoff=new Promise((_,reject)=>{
      stop=()=>reject(Error('Server read uncertain or closed'));
      if(controller.signal.aborted)stop();else controller.signal.addEventListener('abort',stop,{once:true});
      timer=setTimeout(abort,timeout);
    });
    const operation=(async()=>{
      ensure();const idToken=await getToken();ensure();
      const url=new URL((endpoint??'http://127.0.0.1:9000')+'/'+path.split('/').map(encodeURIComponent).join('/')+'.json');
      if(!endpoint)url.searchParams.set('ns','demo-un-triste-ritorno-default-rtdb');
      url.searchParams.set('auth',idToken);
      const response=await request(url,{cache:'no-store',signal:controller.signal});
      ensure();
      if(!response.ok)throw Error(response.status===401||response.status===403?'permission_denied':'Server read failed: '+response.status);
      const value=await response.json();ensure();return value;
    })();
    return await Promise.race([operation,cutoff]);
  }finally{clearTimeout(timer);if(stop)controller.signal.removeEventListener('abort',stop);externalSignal?.removeEventListener('abort',abort);controller.abort();}
}

// Deliberately emulator-only. No production project or external host can be selected.
export async function openEmulator(role, active = () => true, durableIdentity=false, identity=role) {
  const ensureActive = () => { if (!active()) throw new Error('Page closed'); };
  ensureActive();
  if (!['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)) throw new Error('Local browser required');
  if (role !== undefined && role !== 'tablet' && role !== 'phone') throw new Error('Invalid role');
  const projectId = 'demo-un-triste-ritorno';
  const app = initializeApp({ projectId, apiKey: 'demo-key', databaseURL: `https://${projectId}-default-rtdb.firebaseio.com` }, role ? 'f0b-'+identity : crypto.randomUUID());
  let closing,db;
  const reads=new AbortController();
  const close = () => {reads.abort();if(db)goOffline(db);return closing ??= deleteApp(app);};
  try {
    const auth = getAuth(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    db = getDatabase(app);
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    await setPersistence(auth, role ? (durableIdentity?browserLocalPersistence:browserSessionPersistence) : inMemoryPersistence);
    ensureActive();
    await auth.authStateReady();
    ensureActive();
    const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
    ensureActive();
    if (!user.isAnonymous) throw new Error('Anonymous identity required');
    return {
      uid: user.uid,
      read: async path => (await get(ref(db, path))).val(),
      // A server-only read for reconciliation: SDK get() can fall back to local cache.
      // Host and namespace remain fixed to the demo emulator; no token is logged.
      readServer: (path,signal) => readServerDeadline(path,()=>user.getIdToken(),fetch,()=>active()&&!reads.signal.aborted,10000,signal?AbortSignal.any([signal,reads.signal]):reads.signal),
      write: (path, value) => set(ref(db, path), value),
      update: (path, values) => update(ref(db, path), values),
      subscribe: (path, next, error) => onValue(ref(db, path), s => next(s.val()), error),
      armDisconnect: (path,value) => {ensureActive();return onDisconnect(ref(db,path)).set(value);},
      connection: online => {ensureActive();if(online)goOnline(db);else goOffline(db);},
      close
    };
  } catch (error) { try { await close(); } catch (cleanupError) { console.warn('Firebase cleanup failed', cleanupError); } throw error; }
}

// Physical-device transport, disabled by default. No operational Firebase
// request is made unless the owner supplies an explicit deployment config.
export async function openGame(role, active=()=>true, demo) {
  const valid=demo===undefined||(role==='tablet'?demo==='host':['player','wing-1','wing-2'].includes(demo));
  if(!valid)throw Error('Invalid demo identity');
  const identity=demo===undefined?role:'post12-'+demo;
  if(['localhost','127.0.0.1','[::1]'].includes(globalThis.location?.hostname))return openEmulator(role,active,true,identity);
  if(!globalThis.isSecureContext||!active()||!['tablet','phone'].includes(role))throw Error('Secure gameplay origin required');
  const {config}=await import(new URL('../game-firebase-config.mjs',import.meta.url).href);
  const projectId='un-triste-ritorno-c18a8';
  const databaseURL='https://un-triste-ritorno-c18a8-default-rtdb.europe-west1.firebasedatabase.app';
  if(!active()||config?.enabled!==true||config.projectId!==projectId||config.databaseURL!==databaseURL||
     config.authDomain!==projectId+'.firebaseapp.com'||typeof config.apiKey!=='string'||!config.apiKey)throw Error('Firebase operativo non abilitato');
  const app=initializeApp({projectId,databaseURL,apiKey:config.apiKey,authDomain:config.authDomain,appId:config.appId},'utr-game-'+identity);
  const reads=new AbortController();let closing,db;
  const ensure=()=>{if(!active()||reads.signal.aborted)throw Error('Page closed');};
  const close=()=>{reads.abort();if(db)goOffline(db);return closing??=deleteApp(app);};
  const within=(p,ms=12000)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Authentication timeout')),ms);
    Promise.resolve(p).then(v=>{clearTimeout(timer);resolve(v);},e=>{clearTimeout(timer);reject(e);});
  });
  try{
    const auth=getAuth(app);
    await within(setPersistence(auth,browserLocalPersistence));ensure();
    await within(auth.authStateReady());ensure();
    const user=auth.currentUser??(await within(signInAnonymously(auth))).user;ensure();
    if(!user.isAnonymous)throw Error('Anonymous identity required');
    db=getDatabase(app);
    return {
      uid:user.uid,
      read:async path=>(await get(ref(db,path))).val(),
      readServer:(path,signal)=>readServerDeadline(path,()=>user.getIdToken(),fetch,()=>active()&&!reads.signal.aborted,10000,signal?AbortSignal.any([signal,reads.signal]):reads.signal,databaseURL),
      write:(path,value)=>set(ref(db,path),value),
      update:(path,values)=>update(ref(db,path),values),
      subscribe:(path,next,error)=>onValue(ref(db,path),s=>next(s.val()),error),
      armDisconnect:(path,value)=>{ensure();return onDisconnect(ref(db,path)).set(value);},
      connection:online=>{ensure();if(online)goOnline(db);else goOffline(db);},
      close
    };
  }catch(e){await close();throw e;}
}
