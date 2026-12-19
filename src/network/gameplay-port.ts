// Tablet-only bridge. The domain engine owns rules and state; this module
// never exposes trusted effects or full snapshots to client transport.
import {token} from '../core/schema.js';

export type Json=null|boolean|number|string|readonly Json[]|{readonly [key:string]:Json};
export function canonical(value:unknown):string {
  function normalize(v:unknown):Json {
    if(v===null||typeof v==='string'||typeof v==='boolean')return v;
    if(typeof v==='number'&&Number.isFinite(v))return v;
    if(Array.isArray(v))return v.map(normalize);
    if(v&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)){
      return Object.fromEntries(Object.keys(v).filter(k=>(v as Record<string,unknown>)[k]!==undefined).sort().map(k=>[k,normalize((v as Record<string,unknown>)[k])]));
    }
    throw Error('Non JSON domain value');
  }
  return JSON.stringify(normalize(value));
}
export const copyJson=(value:unknown):Json=>JSON.parse(canonical(value)) as Json;
export function immutableJson(value:unknown):Json {
  const v=copyJson(value);
  function freeze(x:Json):Json {if(x&&typeof x==='object'){for(const item of Object.values(x))freeze(item);Object.freeze(x);}return x;}
  return freeze(v);
}
export type GameRequest=Readonly<{epoch:string;id:string;revision:number;action:Json}>;
export type GameReceipt=Readonly<{status:string;revision:number;original?:string}>;
export type DomainBoundary=Readonly<{kind:string;snapshot:unknown}>;
export interface GameplayPort {
  revision():number;
  livePlayerCount?():number;
  expectedPlayers?():readonly string[];
  setPaused(paused:boolean):void;
  submit(playerId:string,request:GameRequest):GameReceipt;
  publicView():unknown;
  personalView(playerId:string):unknown;
  phoneSharedView?():unknown;
  checkpoint():DomainBoundary|null;
  parallelChoices?(playerId:string):ReadonlyMap<string,string>;
}
// The authority must read the binding, membership and admission from the
// authenticated transport, not from a player-provided identity.
export type VerifiedBinding=Readonly<{uid:string;playerId:string;epoch:string;generation:string}>;
export type Gate=Readonly<{epoch:string;generation:string;active:boolean}>;
export class GameplayBridge {
  private gate:Gate;
  private bindings=new Map<string,VerifiedBinding>();
  private busy=false;
  private failed=false;
  private readonly players:ReadonlySet<string>;
  constructor(private readonly engine:GameplayPort,epoch:string,players:ReadonlySet<string>){
    if(!token(epoch))throw Error('Invalid epoch');
    this.players=new Set(players);
    this.gate={epoch,generation:'none',active:false};
    engine.setPaused(true);
  }
  suspend(){
    this.gate={...this.gate,active:false};this.bindings.clear();this.engine.setPaused(true);
  }
  livePlayerCount(){return this.engine.livePlayerCount?.()??this.players.size;}
  expectedPlayers():readonly string[]{
    const ids=this.engine.expectedPlayers?.()??[...this.players];
    if(new Set(ids).size!==ids.length||ids.some(id=>!this.players.has(id)))throw Error('Invalid gameplay roster');
    return [...ids];
  }
  align(generation:string,bindings:readonly VerifiedBinding[],expected:readonly string[]=this.expectedPlayers()){
    this.suspend();
    if(this.failed||this.busy||!token(generation))throw Error('Alignment unavailable');
    const next=new Map<string,VerifiedBinding>(),ids=new Set<string>();
    for(const b of bindings){
      if(!token(b.uid)||!this.players.has(b.playerId)||b.epoch!==this.gate.epoch||b.generation!==generation||next.has(b.uid)||ids.has(b.playerId))throw Error('Invalid binding');
      next.set(b.uid,Object.freeze({...b}));ids.add(b.playerId);
    }
    const finalDisplay=expected.length===0&&(this.engine.publicView() as {phase?:string}|null)?.phase==='terminal';
    if(!finalDisplay&&(ids.size!==expected.length||expected.some(id=>!ids.has(id))))throw Error('Incomplete alignment');
    this.bindings=next;this.gate={epoch:this.gate.epoch,generation,active:true};this.engine.setPaused(false);
  }
  private authorized(binding:VerifiedBinding):boolean{
    const b=this.bindings.get(binding.uid);
    return this.gate.active&&!this.failed&&!!b&&b.playerId===binding.playerId&&b.epoch===binding.epoch&&b.generation===binding.generation;
  }
  submit(binding:VerifiedBinding,input:unknown):GameReceipt{
    const invalid=()=>({status:'invalid',revision:this.engine.revision()});
    if(this.busy||!this.authorized(binding)||!input||typeof input!=='object')return invalid();
    const q=input as Partial<GameRequest>;
    if(Object.keys(q).length!==4||q.epoch!==this.gate.epoch||!token(q.id)||q.id.length>64||!Number.isSafeInteger(q.revision)||(q.revision as number)<0||!Object.hasOwn(q,'action'))return invalid();
    let action:Json;
    try{action=copyJson(q.action);}catch{return invalid();}
    this.busy=true;
    try{
      const r=this.engine.submit(binding.playerId,{epoch:q.epoch,id:q.id,revision:q.revision!,action});
      // No arbitrary engine error message or private payload crosses the wire.
      return {status:r.status,revision:r.revision,...(r.original?{original:r.original}:{})};
    }catch(e){this.failed=true;this.suspend();throw e;}
    finally{this.busy=false;}
  }
  prepareRestoredAbsences(action:Json):GameReceipt{
    if(this.gate.active||this.busy||this.failed)throw Error('Administrative boundary unavailable');
    const q=action as {kind?:unknown;contested?:unknown;change?:{kind?:unknown}}|null;
    const motor=this.engine as GameplayPort&{host?:(q:GameRequest)=>GameReceipt};
    if(!motor.host||q?.kind!=='administration'||q.contested!==false||q.change?.kind!=='temporaryControl')
      throw Error('Solo assenze e deleghe non contestate prima del riallineamento');
    this.busy=true;
    try{
      motor.setPaused(false);
      return motor.host({epoch:this.gate.epoch,id:crypto.randomUUID(),revision:motor.revision(),action});
    }catch(e){this.failed=true;throw e;}
    finally{this.busy=false;this.suspend();}
  }
  get revision(){return this.engine.revision();}
  host(bindingGeneration:string,request:GameRequest):GameReceipt{
    if(!this.gate.active||this.gate.generation!==bindingGeneration||this.failed||this.busy||request.epoch!==this.gate.epoch)throw Error('Host gate closed');
    const motor=this.engine as GameplayPort&{host?:(q:GameRequest)=>GameReceipt};
    if(!motor.host)throw Error('Host action unavailable');
    this.busy=true;try{return motor.host(request);}catch(e){this.failed=true;this.suspend();throw e;}finally{this.busy=false;}
  }
  get canCheckpoint(){return !this.failed&&!this.busy&&this.engine.checkpoint()!==null;}
  hostView():Json{const port=this.engine as GameplayPort&{hostView?:()=>unknown};return copyJson(port.hostView?.()??{});}
  tabletView():Json{return copyJson(this.engine.publicView());}
  parallelChoices(binding:VerifiedBinding):ReadonlyMap<string,string>{
    if(!this.authorized(binding))throw Error('Binding not aligned');
    return this.engine.parallelChoices?.(binding.playerId)??new Map();
  }
  phoneView(binding:VerifiedBinding):Json{
    if(!this.authorized(binding))throw Error('Binding not aligned');
    return copyJson({public:this.engine.phoneSharedView?.()??this.engine.publicView(),personal:this.engine.personalView(binding.playerId)});
  }
  boundary():{kind:string;snapshot:Json}{
    if(this.gate.active||this.busy||this.failed)throw Error('Boundary unavailable');
    const b=this.engine.checkpoint();
    if(!b)throw Error('Domain not consolidated');
    return {kind:b.kind,snapshot:copyJson(b.snapshot)};
  }
}
