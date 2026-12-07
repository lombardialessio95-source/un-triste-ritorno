import {readFileSync} from 'node:fs';
import {schema} from './original.mjs';
import {migrate} from './checkpoint.mjs';
import {Session,LocalPublisher} from './session.mjs';

export const legacy=readFileSync(new URL('./fixtures/legacy-v1.json',import.meta.url),'utf8');
export const players=Object.freeze([
  Object.freeze({playerId:'crew-1',note:'indizio riservato ALFA'}),
  Object.freeze({playerId:'crew-2',note:'carta riservata BETA'}),
  Object.freeze({playerId:'crew-3',note:'obiettivo riservato GAMMA'}),
]);
export const meta=Object.freeze({campaignId:'camp-demo',checkpointId:'cp-import',players});
export const checkpoint=()=>migrate(legacy,meta);
export const uids=Object.freeze(['old-phone','other-phone','phone-3']);
export function start(layout,bytes=checkpoint(), terminals=uids) {
  const s=new Session(bytes,layout);
  terminals.forEach((uid,i)=>s.bind(uid,players[i].playerId));
  s.resume(s.alignment(),terminals);
  return s;
}
export function prep(s,id='ping-1',uid='old-phone',scope=s.alignment()) {
  return s.prepare(scope.room,uid,schema.command(scope.epoch,id));
}
export function hit(s,id='ping-1',uid='old-phone',outcome='ack',publisher=new LocalPublisher()) {
  const candidate=prep(s,id,uid);
  if(candidate.status!=='prepared') return candidate.status;
  return s.publish(candidate.handle,publisher,outcome);
}
