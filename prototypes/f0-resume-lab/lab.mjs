import {openSaves,localSaves} from './sav/store.mjs';
import {examine} from './sav/schema.mjs';
import {synthetic} from './sav/fixture.mjs';
import {recoveryBridge} from './rec/bridge.mjs';
import {TabletLab,fixtures,coldCheckpoint,ReceiptView} from './rec/recovery.mjs';
export {ReceiptView};
const copy=structuredClone;
export class ResumeLab {
  #db; #controller; #hook; #bridged=false; #saves; #head; #tablet; #state; #now; #remaining=60000; #started; #intent; #busy=false; #closed=false;
  constructor(db,{now=()=>performance.now(),testOnly=false,hook,onHeld,controller}={}) {
    this.#db=db;this.#controller=controller;this.#now=now;
    this.#hook=testOnly?hook:undefined;this.#saves=localSaves(db,{enabled:testOnly,onHeld:testOnly?onHeld:undefined});
  }
  static async connect(name='utr-f0-resume-lab',options={}) {
    const controller=new AbortController();
    const requestSignal=options.signal;
    const cancel=()=>controller.abort();
    if(requestSignal?.aborted)cancel();
    requestSignal?.addEventListener('abort',cancel,{once:true});
    let lab;
    try {
      const db=await openSaves(name,{signal:controller.signal,onInvalidated:reason=>{
        requestSignal?.removeEventListener('abort',cancel);
        lab?.close();options.onInvalidated?.(reason);
      }});
      if(controller.signal.aborted){db.close();throw Error('closed');}
      lab=new ResumeLab(db,{...options,controller});return lab;
    } catch(e) {requestSignal?.removeEventListener('abort',cancel);throw e;}
  }
  close(){if(!this.#closed){this.#closed=true;this.#tablet=null;this.#state=null;this.#intent=null;
    if(this.#controller)this.#controller.abort();else this.#db.close();}}
  async #confirmed(head){
    this.#available();
    await this.#saves.assertCurrent(head);
    this.#available();
  }
  async #afterCommit(op) {
    const next=await this.#saves.read();
    if(next.value?.checkpointId!==op.checkpointId)throw Error('stale');
    if(this.#hook)await this.#hook('after-readback');
    await this.#confirmed(next);
    return next;
  }
  #available(){if(this.#closed)throw Error('closed');}
  async #exclusive(run){this.#available();if(this.#busy)throw Error('busy');this.#busy=true;try{return await run();}finally{this.#busy=false;}}
  async create(n,deliver,{absent=[],eliminated=[]}={}) {return this.#exclusive(async()=>{
    const expected=await this.#saves.read();
    if(expected.status!=='empty'||this.#tablet)throw Error('boundary');
    if(this.#hook)await this.#hook('after-create-base');
    const roster=fixtures(n); // minimum initial: original REC function still requires 3
    if(eliminated.length>2||[...absent,...eliminated].some(id=>!roster.some(x=>x.playerId===id)))throw Error('fixture');
    const people=roster.filter(p=>!eliminated.includes(p.playerId)).map(({uid,...p})=>({...p,absent:absent.includes(p.playerId),
      character:{...p.character,controller:absent.includes(p.playerId)||eliminated.includes(p.character.controller)?'p1':p.character.controller}}));
    if(!people.some(p=>p.playerId==='p1'))throw Error('fixture'); // commander fixture, no gameplay succession
    const game={schema:1,campaign:'demo-utr',effects:0,players:people,initialPlayers:n,eliminated,verifiers:[]};
    const restore=await TabletLab.coldStart(await coldCheckpoint(game));if(!restore.lab)throw Error('fixture');
    const tablet=restore.lab;
    const codes=[];
    for(const p of people)await tablet.issueFixture(p.playerId,code=>codes.push([p.playerId,code]));
    const state=synthetic();
    state.players=people.map(p=>({id:p.playerId,name:'Équipage '+p.playerId,absent:p.absent}));
    state.crew=people.map(p=>({id:p.character.id,owner:p.playerId,controller:p.character.controller,role:p.playerId==='p1'?'comandante':'guardiamarina',hp:80,maxHp:100}));
    state.equipment[0].location=people.at(-1).character.id;
    state.privateState.personal=people.map(p=>({id:p.playerId,objective:p.personal.objective,clues:[p.personal.clue],cards:[p.personal.card]}));
    state.privateState.recovery=await tablet.checkpointFixture();
    const op=await this.#saves.prepare(state,{kind:'initial',expected});
    this.#available();
    await this.#saves.commit(op);
    const next=await this.#afterCommit(op);
    this.#head=next;this.#tablet=tablet;this.#state=next.value.state;
    for(const [id,code] of codes)deliver(id,code);
    return this.board();
  });}
  async #decode(state){
    const game=JSON.parse(state.privateState.recovery.shape);
    if(game.campaign!==state.campaignId||game.players?.length!==state.players.length||game.verifiers?.length!==state.players.length||
      !game.players.every(p=>state.players.some(x=>x.id===p.playerId&&x.absent===p.absent)&&state.crew.some(c=>c.id===p.character.id&&c.owner===p.playerId&&c.controller===p.character.controller)&&state.privateState.personal.some(s=>s.id===p.playerId&&s.objective===p.personal.objective&&s.clues[0]===p.personal.clue&&s.cards[0]===p.personal.card)))throw Error('mapping');
    const r=await TabletLab.coldStart(state.privateState.recovery);if(!r.lab)throw Error('recovery-checkpoint');return r.lab;
  }
  async restore(){return this.#exclusive(async()=>{
    if(this.#tablet||this.#intent)throw Error('live');
    const head=await this.#saves.read();if(!head.value)throw Error('empty');
    const state=head.value.state, tablet=await this.#decode(state);
    if(this.#hook)await this.#hook('after-restore-digest');
    await this.#confirmed(head);
    this.#state=state;this.#tablet=tablet;this.#head=head;return this.board();
  });}
  exportBackup(){this.#available();return this.#saves.exportLatest();}
  async importBackup(raw,confirmed){return this.#exclusive(async()=>{
    if(this.#tablet||this.#intent||!confirmed)throw Error('confirmation');
    const expected=await this.#saves.read({forImport:true});
    if(this.#hook)await this.#hook('after-import-base');
    const data=await examine(raw);await this.#decode(data.state);this.#available();
    const op=await this.#saves.prepareImport(raw,{expected,confirmed:true});await this.#saves.commit(op);
    await this.#afterCommit(op);
  });}
  board(){
    if(!this.#tablet)return null;
    const v=this.#tablet.publicView();
    const remaining=Math.max(0,this.#started===undefined?this.#remaining:this.#remaining-(this.#now()-this.#started));
    return {...v,turn:this.#state.turn,generation:this.#head.value.generation,storage:this.#head.status,
      fuel:this.#state.resources.fuel,remainingMs:remaining,pendingSave:!!this.#intent};
  }
  scope(uid){return this.#tablet?.privateView(uid)??null;}
  #freeze(){if(this.#started!==undefined){this.#remaining=this.board().remainingMs;this.#started=undefined;}}
  pause(){if(this.#tablet){this.#freeze();this.#tablet.pause();}}
  disconnect(uid){if(this.#tablet){this.#tablet.disconnect(uid);if(this.board().phase!=='active')this.#freeze();}}
  // Adapter only for the laboratory; once selected, it cannot be bypassed
  // through the local-only recovery entry points on this instance.
  connectRecoveryBridge(transport) {
    if(this.#busy||this.#intent||!this.#tablet||this.#bridged||this.board().phase==='active')throw Error('bridge-boundary');
    const tablet=this.#tablet,bridge=recoveryBridge(tablet,transport);
    this.#bridged=true;
    const live=()=>this.#tablet===tablet&&!this.#busy&&!this.#intent;
    return Object.freeze({
      authorize:async(uid,player,code)=>{
        if(!live())return null;
        const request=tablet.request(tablet.pair(uid).ticket,player);
        const handle=await bridge.authorize(request,code);return live()?handle:null;
      },
      recover:async(handle,opts)=>{
        if(!live())return 'blocked';
        const status=await bridge.recover(handle,opts);return live()?status:'closed';
      },
      acknowledge:async(phone)=>live()&&await bridge.acknowledge(phone)&&live(),
      resume:async()=>{
        if(!live()||!await bridge.resume()||!live())return false;
        this.#started??=this.#now();return true;
      }
    });
  }
  async permit(uid,player,code){
    if(this.#bridged||this.#busy||this.#intent||!this.#tablet)return null;
    const t=this.#tablet,ticket=t.pair(uid).ticket;
    const q=t.request(ticket,player);
    const permit=await t.authorize(q,code);return this.#tablet===t?permit:null;
  }
  recover(permit,fault){if(this.#bridged||this.#busy||this.#intent||!this.#tablet)return {status:'blocked'};return this.#tablet.transfer(permit,fault);}
  ack(uid,provided=this.scope(uid)){
    if(this.#bridged||this.#busy||this.#intent||!provided||provided.uid!==uid)return false;
    return this.#tablet?.ack(provided,provided.barrier,provided.revision)??false;
  }
  resume(){
    if(this.#bridged||this.#busy||this.#intent||!this.#tablet||!this.#tablet.resume())return false;
    this.#started??=this.#now();return true;
  }
  command(scope,id){
    if(this.#busy||this.#intent||!this.#tablet)return 'blocked';
    const tablet=this.#tablet;
    const before=tablet.publicView().effects;
    const accepted=tablet.enqueue(scope,id);
    if(accepted.status!=='pending')return accepted.status;
    const result=tablet.commit(scope,id);
    if(tablet.publicView().effects===before+1){
      this.#state.resources.fuel++; // deliberately synthetic effect, not real economy
      this.#state.randomness.cursor++;
    }
    return result.status;
  }
  receipt(scope,id){return this.#tablet?.terminalReceipt(scope,id)??null;}
  async consolidate(inject){return this.#exclusive(async()=>{
    if(!this.#tablet||(!this.#intent&&this.board().phase!=='active'))throw Error('paused');
    if(!this.#intent){
      const state=copy(this.#state);state.turn++;
      state.journal.push({id:'j-'+state.journal.length,turn:state.turn,event:'fine-turno'});
      state.events=state.events.filter(e=>e.expires>=state.turn);
      state.privateState.recovery=await this.#tablet.checkpointFixture();
      this.#available();
      const op=await this.#saves.prepare(state,{kind:'end-turn',expected:this.#head});
      this.#intent={op};
    }
    try{
      const op=this.#intent.op;
      const answer=await this.#saves.commit(op,{inject});const next=await this.#afterCommit(op);
      this.#head=next;this.#state=next.value.state;this.#intent=null;
      return {...this.board(),bytes:op.byteLength,answer};
    }catch(e){this.pause();if((e.code??e.message)==='stale')this.close();throw e;}
  });}
}
