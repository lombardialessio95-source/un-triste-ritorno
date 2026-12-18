export type OpeningStage='browser'|'auth'|'local'|'registry'|'room'|'invite';
type OpeningReason='denied'|'timeout'|'configuration'|'unavailable';
function reasonOf(problem:unknown):OpeningReason{
 const code=problem&&typeof problem==='object'&&'code' in problem?String(problem.code):'';
 const detail=code+' '+String(problem);
 if(/operation-not-allowed|app-not-authorized|invalid-api-key|configuration-not-found|Firebase operativo non abilitato/i.test(detail))return 'configuration';
 if(/permission.denied|unauthori/i.test(detail))return 'denied';
 if(/incert|timeout|network|fetch/i.test(detail))return 'timeout';
 return 'unavailable';
}
export class RoomOpeningError extends Error {
 readonly reason:OpeningReason;
 constructor(readonly stage:OpeningStage, problem:unknown){
  super('Room opening: '+stage); this.name='RoomOpeningError';this.reason=reasonOf(problem);
 }
}
export function openingMessage(e:unknown):string{
 const stage=e instanceof RoomOpeningError?e.stage:'room';
 const reason=e instanceof RoomOpeningError?e.reason:'unavailable';
 if(stage==='browser')return 'Apri il gioco dal suo indirizzo HTTPS.';
 if(stage==='local')return 'Non riesco ad accedere alla campagna. Chiudi le altre schede del gioco e riprova.';
 if(stage==='auth'){
  if(reason==='configuration')return 'L’accesso online al gioco non è configurato correttamente. La campagna è salvata. Avvisa chi gestisce il gioco.';
  return 'Il tablet non riesce a collegarsi al gioco. La campagna è salvata: controlla Internet e riprova.';
 }
 if(stage==='registry'&&reason==='denied')return 'Non ho accesso alla campagna online. La copia locale è salvata: riprova dallo stesso browser usato per crearla. Se non funziona, avvisa chi gestisce il gioco.';
 if(stage==='room'&&reason==='denied')return 'Il servizio online non ha autorizzato l’apertura. La campagna è salvata. Se succede ancora, avvisa chi gestisce il gioco.';
 if(stage==='invite'){
  if(reason==='denied')return 'La stanza è aperta, ma il servizio non ha autorizzato l’invito. Riprova; se succede ancora, avvisa chi gestisce il gioco.';
  return 'La stanza è aperta, ma il link non è ancora pronto. Riprova a preparare l’invito.';
 }
 return 'Non ho potuto confermare l’apertura della stanza. La campagna è salvata: riprova.';
}
