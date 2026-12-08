const copy = structuredClone;
export const plausibleId = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x) && !['__proto__','constructor','prototype'].includes(x);
const hex = b => Array.from(b, x => x.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const digest = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const sameDigest = (a,b) => { let diff = a.length ^ b.length; for (let i=0;i<a.length;i++) diff |= a[i] ^ b[i]; return diff === 0; };
const status = (name, more={}) => ({status:name,...more});
const IDs = (...xs) => xs.every(plausibleId);
const own = (o,k) => Object.hasOwn(o,k) ? o[k] : undefined;

export function fixtures(n=3) {
  if (!Number.isInteger(n) || n<3 || n>12) throw new RangeError('Da 3 a 12 posti');
  return Array.from({length:n}, (_,i)=>({playerId:'p'+(i+1),uid:'phone'+(i+1),absent:false,
    personal:{objective:'obiettivo-demo-'+(i+1),clue:'indizio-demo-'+(i+1),card:'carta-demo-'+(i+1),individual:'nota-demo-'+(i+1)},
    character:{id:'pg'+(i+1),title:'p'+(i+1),controller:i===1?'p1':'p'+(i+1),brief:'scheda-demo-'+(i+1)}}));
}
export function coldCheckpoint(game) {
  const shape=JSON.stringify(game);
  return digest(shape).then(bytes=>({shape,sha256:hex(bytes)}));
}
function validateGame(game) {
  if (game?.schema!==1 || !plausibleId(game.campaign) || !Array.isArray(game.players) ||
      game.players.length<1 || game.players.length>12 || !Number.isSafeInteger(game.effects) || game.effects<0) return false;
  const eliminated=game.eliminated??[];
  if(!Array.isArray(eliminated)||new Set(eliminated).size!==eliminated.length||
    eliminated.some(id=>!plausibleId(id)||game.players.some(p=>p.playerId===id))||
    (game.players.length<3 && (!Number.isInteger(game.initialPlayers)||game.initialPlayers<3||game.initialPlayers!==game.players.length+eliminated.length))) return false;
  const ids=new Set(game.players.map(p=>p?.playerId)), cs=new Set(game.players.map(p=>p?.character?.id));
  return ids.size===game.players.length && cs.size===ids.size && game.players.every(p=>
    plausibleId(p.playerId) && typeof p.absent==='boolean' && plausibleId(p.character?.id) &&
    p.character.title===p.playerId && ids.has(p.character.controller) && typeof p.character.brief==='string' &&
    ['objective','clue','card','individual'].every(k=>typeof p.personal?.[k]==='string'));
}
export class TabletLab {
  #game; #state; #vault = new Map(); #pairs = new Map(); #permits = new WeakMap(); #requests = new WeakSet(); #sessionIds;
  constructor(n=3, coldGame=null, terminalUids=null) {
    const roster=fixtures(coldGame?Math.max(n,3):n);
    if (terminalUids!==null && (terminalUids.length!==n || !terminalUids.every(plausibleId) || new Set(terminalUids).size!==n))
      throw new TypeError('Terminali sintetici non validi');
    if (terminalUids) roster.forEach((p,i)=>{p.uid=terminalUids[i];});
    const game=coldGame??{schema:1,campaign:'sintetica',effects:0,players:roster.map(({uid,...p})=>p)};
    if (!validateGame(game)) throw new TypeError('Checkpoint non riconosciuto');
    this.#game=copy(game);
    this.#sessionIds={room:'r'+random(),epoch:'e'+random()};
    this.#state={...this.#sessionIds, barrier:0, revision:0, phase:coldGame?'paused':'active', effects:game.effects,
      bindings:Object.fromEntries(game.players.map((p,i)=>[p.playerId,{uid:coldGame?null:roster[i].uid,generation:coldGame?0:1,absent:p.absent}])),
      receipts:{}, pending:{}, outcomes:{}, acks:{}, transferPending:null};
  }
  static async coldStart(checkpoint) {
    if (typeof checkpoint?.shape!=='string' || checkpoint.shape.length>200_000 || hex(await digest(checkpoint.shape))!==checkpoint.sha256)
      return status('checkpoint-invalid');
    try {const game=JSON.parse(checkpoint.shape), lab=new TabletLab(game?.players?.length,game);
      // Il fixture porta solo verificatori nel checkpoint locale riservato. Nessun UID o token.
      if (!Array.isArray(game.verifiers)||game.verifiers.length>game.players.length) throw Error();
      for (const [id,salt,hash] of game.verifiers) {
        if (!own(lab.#state.bindings,id)||lab.#vault.has(id)||typeof salt!=='string'||typeof hash!=='string'||
            !/^[a-f0-9]{32}$/.test(salt)||!/^[a-f0-9]{64}$/.test(hash)) throw Error();
        lab.#vault.set(id,{salt,hash:Uint8Array.from(hash.match(/../g),v=>parseInt(v,16))});
      }
      return status('restored',{lab});}
    catch {return status('checkpoint-invalid');}
  }
  async checkpointFixture() {
    return coldCheckpoint({schema:this.#game.schema,campaign:this.#game.campaign,players:this.#game.players,effects:this.#state.effects, eliminated:this.#game.eliminated??[],initialPlayers:this.#game.initialPlayers??this.#game.players.length,
      verifiers:[...this.#vault].map(([id,v])=>[id,v.salt,hex(v.hash)])});
  }
  #find(uid) {
    return plausibleId(uid) ? Object.entries(this.#state.bindings).find(([,b])=>b.uid===uid):undefined;
  }
  #scope(uid) {
    const entry=this.#find(uid);
    return entry?{...this.#sessionIds,uid, playerId:entry[0],generation:entry[1].generation}:null;
  }
  #isCurrent(s) {
    if (!s || s.room!==this.#sessionIds.room || s.epoch!==this.#sessionIds.epoch) return false;
    const c=this.#scope(s.uid);
    return !!c && c.playerId===s.playerId && c.generation===s.generation;
  }
  publicView() {
    const s=this.#state;
    return {room:s.room,epoch:s.epoch,revision:s.revision,barrier:s.barrier,phase:s.phase,effects:s.effects,
      playerCount:this.#game.players.length,expected:this.#game.players.filter(p=>!p.absent).length};
  }
  privateView(uid) {
    const s=this.#scope(uid);
    if (!s) return null;
    const p=this.#game.players.find(p=>p.playerId===s.playerId);
    return {...s, revision:this.#state.revision,barrier:this.#state.barrier,
      personal:copy(p.personal), characters:this.#game.players.filter(x=>x.character.controller===s.playerId).map(x=>copy(x.character))};
  }
  async issueFixture(playerId, deliverPrivately) {
    // Solo un canale dimostrativo esplicitamente separato: non usare callback di logging.
    if (!own(this.#state.bindings,playerId) || this.#vault.has(playerId) || typeof deliverPrivately!=='function') return false;
    const code=random(), salt=random(), record={salt,hash:await this.#verifyDigest(playerId,salt,code)};
    if (this.#vault.has(playerId)) return false;
    this.#vault.set(playerId,record);
    deliverPrivately(code);
    return true;
  }
  #verifyDigest(playerId,salt,code) {return digest(JSON.stringify(['utr-rec-lab-v1',this.#game.campaign,playerId,salt,code]));}
  #invalidate() { this.#state.barrier++; this.#state.revision++; this.#state.acks={}; }
  pause() { this.#state.phase='paused'; this.#invalidate(); }
  disconnect(uid) {if (this.#find(uid)?.[1].absent===false) this.pause();}
  pair(uid) {
    if (!plausibleId(uid)||this.#find(uid)||this.#state.phase==='active') return status('denied');
    const ticket=random(); this.#pairs.set(ticket,{uid,barrier:this.#state.barrier});
    return status('paired',{ticket});
  }
  request(ticket,playerId,requestId='q'+random()) {
    const pair=this.#pairs.get(ticket), binding=own(this.#state.bindings,playerId);
    if (!pair||!binding||!IDs(playerId,requestId)||pair.barrier!==this.#state.barrier) return null;
    const request=Object.freeze({...this.#sessionIds,requestId,playerId,newUid:pair.uid,expectedUid:binding.uid,expectedGeneration:binding.generation,barrier:pair.barrier,ticket});
    this.#requests.add(request); return request;
  }
  async authorize(request, code) {
    const q=this.#requests.has(request)?copy(request):null, pair=this.#pairs.get(q?.ticket), v=this.#vault.get(q?.playerId);
    if (!q||!pair||pair.uid!==q.newUid||pair.barrier!==q.barrier||!v||!IDs(q.requestId,q.playerId,q.newUid)||
        q.room!==this.#sessionIds.room||q.epoch!==this.#sessionIds.epoch||typeof code!=='string'||!/^[a-f0-9]{32}$/.test(code))
      return null;
    if (!sameDigest(v.hash,await this.#verifyDigest(q.playerId,v.salt,code))) return null;
    const permit=Object.freeze({});
    this.#permits.set(permit,q);
    return permit;
  }
  recoveryWirePlan(permit) {
    const q=this.#permits.get(permit), s=this.#state;
    const binding=own(s.bindings,q?.playerId);
    if(!q||!binding||q.barrier!==s.barrier||s.phase==='active'||binding.uid!==q.expectedUid
      ||binding.generation!==q.expectedGeneration||this.#find(q.newUid)) return null;
    const p=this.#game.players.find(p=>p.playerId===q.playerId);
    return {room:q.room,epoch:q.epoch,playerId:p.playerId, oldUid:q.expectedUid,
      newUid:q.newUid,generation:q.expectedGeneration,requestId:q.requestId,key:this.#pendingKey(q),
      authorizedView:{playerId:p.playerId,...copy(p.personal),characters:Object.fromEntries(this.#game.players
        .filter(p=>p.character.controller===q.playerId).map(p=>[p.character.id,copy(p.character)]))}};
  }
  #pendingKey(q) {return JSON.stringify([q.room,q.epoch,q.requestId,q.playerId,q.newUid,q.expectedUid,q.expectedGeneration,q.barrier]);}
  transfer(permit,{loseReply=false,deny=false,uncertainBeforeCommit=false}={}) {
    const q=this.#permits.get(permit);
    if (!q) return status('denied');
    const s=this.#state, key=this.#pendingKey(q), previous=own(s.outcomes,q.requestId);
    if (s.transferPending && s.transferPending!==key) return status('uncertain');
    if (previous) {
      if (previous.key!==key) return status('denied');
      s.transferPending=null;
      return status('committed',{generation:previous.generation});
    }
    const b=own(s.bindings,q.playerId);
    if (!b||s.phase==='active'||b.uid!==q.expectedUid||b.generation!==q.expectedGeneration||this.#find(q.newUid)||
        s.barrier!==q.barrier) return status(s.transferPending===key?'uncertain':'stale');
    if (deny) {if (s.transferPending===key) return status('uncertain'); return status('denied');}
    if (uncertainBeforeCommit) {s.transferPending=key;return status('uncertain');}
    // Sincrono, nessun await e nessuna callback tra mutazioni: unica autorità locale.
    const generation=b.generation+1;
    s.bindings[q.playerId]={...b,uid:q.newUid,generation};
    for (const [k,p] of Object.entries(s.pending)) if (p.scope.playerId===q.playerId) delete s.pending[k];
    this.#invalidate(); s.phase='aligning';
    this.#pairs.delete(q.ticket);
    s.outcomes[q.requestId]={key,generation};
    s.transferPending=loseReply?key:null;
    return status(loseReply?'uncertain':'committed',loseReply?{}:{generation});
  }
  reconnect(uid) {
    const view=this.privateView(uid);
    return view ? status('realign',{view}) : status('denied');
  }
  ack(scope,barrier,revision) {
    const s=this.#state;
    if (!this.#isCurrent(scope)||s.phase==='active'||s.transferPending||s.barrier!==barrier||s.revision!==revision) return false;
    s.acks[scope.playerId]=true; s.phase='aligning'; return true;
  }
  resume() {
    const s=this.#state;
    if (s.phase==='active') return true;
    const expected=Object.entries(s.bindings).filter(([,b])=>!b.absent);
    if (s.phase!=='aligning'||s.transferPending||(expected.length<3&&!(this.#game.players.length<3&&expected.length===this.#game.players.length))||expected.some(([p,b])=>!b.uid||!s.acks[p])) return false;
    s.phase='active'; return true;
  }
  #commandKey(scope, commandId) {
    return JSON.stringify([scope.room,scope.epoch,scope.uid,scope.generation,commandId]);
  }
  enqueue(scope,commandId) {
    if (!this.#isCurrent(scope)||!plausibleId(commandId)||this.#state.phase!=='active') return status('denied');
    const k=this.#commandKey(scope,commandId);
    if (this.#state.receipts[k]) return status('committed');
    if (!this.#state.pending[k]) this.#state.pending[k]={scope:copy(scope)};
    return status('pending');
  }
  commit(scope,commandId) {
    if (!this.#isCurrent(scope)||!plausibleId(commandId)) return status('denied');
    const s=this.#state,k=this.#commandKey(scope,commandId);
    if (s.receipts[k]) return status('committed');
    if (s.phase!=='active'||!s.pending[k]) return status('denied');
    delete s.pending[k]; s.effects++; s.revision++;
    s.receipts[k]={status:'committed',commandId,revision:s.revision};
    return status('committed');
  }
  terminalReceipt(scope,commandId) {
    if (!this.#isCurrent(scope)||!plausibleId(commandId)) return null;
    const row=this.#state.receipts[this.#commandKey(scope,commandId)];
    return row?copy(row):null;
  }
}

// Ogni lettura cattura il contesto, poi lo verifica anche DOPO await, su errore e assenza.
export class ReceiptView {
  #generation=0; #scope=null; #eligible=true; #intention=null; #cell=null;
  enable(scope) {this.#generation++;this.#scope=copy(scope);this.#eligible=!!scope;this.#cell=null;}
  invalidate() {this.#generation++;this.#eligible=false;this.#scope=null;this.#cell=null;}
  intend(id) {this.#generation++;this.#intention=id;this.#cell=null;}
  state() {return {eligible:this.#eligible, receipt:this.#cell?copy(this.#cell):null};}
  async verify(read,isAuthorized) {
    const gen=this.#generation, scope=this.#scope, id=this.#intention;
    if (!this.#eligible||!id||!isAuthorized(scope)) return false;
    let data;
    try{data=await read(scope,id);} catch {data=null;}
    if (gen!==this.#generation||!this.#eligible||id!==this.#intention||!isAuthorized(scope)) return false;
    this.#cell=data?.commandId===id&&data.status==='committed'
      ? {status:'committed',commandId:id,revision:data.revision}
      : {status:'unverified'};
    return true;
  }
}
