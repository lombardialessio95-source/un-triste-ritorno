import type {Transport} from '../network/rooms.js';
type Loader=()=>Promise<{openEmulator(role:'tablet'|'phone',active?:()=>boolean):Promise<Transport>}>;
export class ClosedPageError extends Error {constructor(){super('Page closed');this.name='ClosedPageError';}}
function safeStop(stop:()=>void){try{stop();}catch(e){console.warn('Subscription cleanup failed',e);}}
export class PageLifetime {
  private live=true;
  private readonly controller=new AbortController();
  get signal(){return this.controller.signal;}
  private transport:Transport|undefined;
  private readonly subs=new Set<()=>void>();
  private readonly closing=new WeakMap<Transport,Promise<void>>();
  get active(){return this.live;}
  ensure(){if(!this.live)throw new ClosedPageError();}
  private closeTransport(t:Transport):Promise<void>{
    const old=this.closing.get(t);if(old)return old;
    const pending=Promise.resolve().then(()=>t.close()).catch(e=>{console.warn('Transport cleanup failed',e);});
    this.closing.set(t,pending);return pending;
  }
  async open(load:Loader,role:'tablet'|'phone'):Promise<Transport>{
    this.ensure();const sdk=await load();this.ensure();
    const raw=await sdk.openEmulator(role,()=>this.active);
    if(!this.active){await this.closeTransport(raw);throw new ClosedPageError();}
    this.transport=raw;
    const call=async<T>(fn:()=>Promise<T>):Promise<T>=>{
      this.ensure();const result=await fn();this.ensure();return result;
    };
    return {
      uid:raw.uid,
      read:path=>call(()=>raw.read(path)),
      readServer:(path,signal)=>call(()=>raw.readServer(path,signal?AbortSignal.any([signal,this.signal]):this.signal)),
      write:(path,value)=>call(()=>raw.write(path,value)),
      update:(path,values)=>call(()=>raw.update(path,values)),
      subscribe:(path,next,error)=>{
        this.ensure();
        let live=true,rawStop:(()=>void)|undefined;
        const stop=()=>{if(!live)return;live=false;this.subs.delete(stop);if(rawStop)safeStop(rawStop);};
        this.subs.add(stop);
        try{
          rawStop=raw.subscribe(path,value=>{if(live&&this.active)next(value);},e=>{if(live&&this.active){stop();error(e);}});
          if(!live)safeStop(rawStop);
        }catch(e){stop();throw e;}
        return stop;
      },
      armDisconnect:(path,value)=>call(()=>{if(!raw.armDisconnect)throw Error('Presence unavailable');return raw.armDisconnect(path,value);}),
      connection:online=>{this.ensure();if(!raw.connection)throw Error('Connection control unavailable');raw.connection(online);},
      close:()=>this.close()
    };
  }
  close():Promise<void>{
    if(this.live){this.live=false;this.controller.abort();for(const stop of [...this.subs])stop();}
    return this.transport?this.closeTransport(this.transport):Promise.resolve();
  }
}
