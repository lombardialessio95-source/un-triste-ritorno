import {unpack,type Photo} from './gameplay-wire.js';

export function samePhonePhoto(a:Photo|null,b:Photo|null,generation:string|undefined){
 return !!a&&!!b&&a.generation===generation&&a.generation===b.generation&&
  a.epoch===b.epoch&&a.revision===b.revision&&a.stamp===b.stamp;
}

type Frame<T>={photo:Photo;data:T};
/** In-memory, display-only. Retaining a frame never authorizes a command. */
export class ConfirmedPhoneProjection<T extends {personal:unknown}>{
 private current:Frame<T>|undefined;
 private checked:Frame<T>|undefined;
 erase(){this.current=undefined;this.checked=undefined;}
 display(pub:Photo|null,priv:Photo|null,generation:string|undefined,authorized:boolean){
  if(!authorized||!pub||!priv||!generation||pub.generation!==generation||
    priv.generation!==generation||pub.epoch!==priv.epoch){
   this.erase();return undefined;
  }
  if(!this.checked||this.checked.photo!==priv){
   try{this.checked={photo:priv,data:unpack(priv) as unknown as T};}
   catch{this.erase();return undefined;}
  }
  // Denial/null on the private channel takes effect immediately, even before
  // the public callback for the corresponding frame arrives.
  if(!this.checked.data?.personal){this.erase();return undefined;}
  if(this.current&&(this.current.photo.generation!==generation||this.current.photo.epoch!==pub.epoch))
   this.current=undefined;
  if(samePhonePhoto(pub,priv,generation)&&(!this.current||pub.revision>=this.current.photo.revision))
   this.current=this.checked;
  return this.current;
 }
}
