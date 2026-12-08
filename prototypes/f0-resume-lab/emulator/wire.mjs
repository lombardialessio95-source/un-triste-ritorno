/*
 * Plan trusted by the local tablet; this layer does not verify personal codes.
 * Use exclusively against loopback demo Auth and RTDB.
 */
export function planRecovery(current,p) {
  if (!current||current.epoch!==p.epoch) return {status:'stale'};
  const a=current.outcomes?.[p.requestId];
  if(a) return {status:a.key===p.key?'already-committed':'denied'};
  const before=current.bindings[p.playerId];
  if (!before||(before.uid??null)!==p.oldUid||before.generation!==p.generation||current.members?.[p.newUid])
    return {status:'stale'};
  const next=structuredClone(current), gen=p.generation+1;
  next.members??={};next.private??={};
  if(before.uid){delete next.members[before.uid];delete next.private[before.uid];}
  // The new client gets a newly built projection, not the old UID's records.
  // Receipts of the old UID are preserved unless cleanup is explicitly approved.
  next.bindings[p.playerId]={uid:p.newUid,generation:gen};
  next.members[p.newUid]={playerId:p.playerId,generation:gen};
  next.private[p.newUid]={...p.authorizedView,generation:gen};
  (next.outcomes??={})[p.requestId]={key:p.key,generation:gen};
  next.revision++;
  next.public={...next.public,revision:next.revision};
  return {status:'candidate',next};
}
