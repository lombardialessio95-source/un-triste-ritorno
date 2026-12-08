import test from 'node:test';
import assert from 'node:assert/strict';
import {gameInviteCode,gameInviteUrl,showGameInvite} from '../dist/ui/game-invite.js';

const room='F10A0000B901C20D';
const page='https://test:private@example.test/un-triste-ritorno/game-tablet.html?personale=privato#altro';
const invite='https://example.test/un-triste-ritorno/game-phone.html#stanza='+room;
test('POST-02: link di progetto con solo il codice stanza e lettura rigorosa',()=>{
 const url=gameInviteUrl(room,page);
 assert.equal(url.href,invite);
 assert.equal(url.search,'');
 assert.equal(gameInviteCode(url.hash),room);
 for(const value of ['', '#stanza=<img>', '#stanza='+room+'&nome=Segreto', '#stanza='+room.toLowerCase()]){
  assert.equal(gameInviteCode(value),null);
 }
 assert.throws(()=>gameInviteUrl('un codice personale',page));
});
test('POST-02: condivisione, annullamento, copia e scelta manuale',async()=>{
 const status={textContent:''};
 const field={hidden:true,value:'',focus(){this.focused=true;},select(){this.selected=true;}};
 const originalNav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
 const nav={};
 Object.defineProperty(globalThis,'window',{value:{location:{href:page}},configurable:true});
 Object.defineProperty(globalThis,'navigator',{value:nav,configurable:true});
 try{
  nav.share=async data=>assert.equal(data.url,invite);
  nav.clipboard={writeText:async()=>assert.fail('non copiare dopo condivisione')};
  await showGameInvite(room,field,status);
  assert.equal(field.hidden,true);
  nav.share=async()=>{throw Object.assign(new Error('annullata'),{name:'AbortError'});};
  await showGameInvite(room,field,status);
  assert.equal(field.hidden,true);
  nav.share=async()=>{throw new Error('indisponibile');};
  nav.clipboard.writeText=async href=>assert.equal(href,invite);
  await showGameInvite(room,field,status);
  assert.match(status.textContent,/Link copiato/);
  nav.clipboard.writeText=async()=>{throw new Error('nessun permesso');};
  await showGameInvite(room,field,status);
  assert.equal(field.hidden,false);
  assert.equal(field.value,invite);
  assert.equal(field.focused,true);
  assert.equal(field.selected,true);
  nav.share=async()=>{field.value='';throw new Error('stanza chiusa');};
  field.selected=false;
  await showGameInvite(room,field,status);
  assert.equal(field.hidden,true);
  assert.equal(field.selected,false);
 }finally{
  if(originalNav)Object.defineProperty(globalThis,'navigator',originalNav);else delete globalThis.navigator;
  if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else delete globalThis.window;
 }
});
