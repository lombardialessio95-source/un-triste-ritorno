export type OpeningStage='browser'|'auth'|'local'|'registry'|'room'|'invite';
export class RoomOpeningError extends Error {
 readonly reason:'denied'|'timeout'|'unavailable';
 constructor(readonly stage:OpeningStage, problem:unknown){
  super('Room opening: '+stage); this.name='RoomOpeningError';
  const s=String(problem);
  this.reason=/permission.denied|unauthori|operation-not-allowed|app-not-authorized/i.test(s)?'denied':/uncertain|timeout|network|fetch/i.test(s)?'timeout':'unavailable';
 }
}
export function openingMessage(e:unknown):string{
 const stage=e instanceof RoomOpeningError?e.stage:'room';
 if(stage==='browser')return 'Apri il gioco dal suo indirizzo HTTPS.';
 if(stage==='auth')return 'Il tablet non riesce a collegarsi al servizio di gioco. Controlla Internet e riprova.';
 if(stage==='local')return 'Non riesco ad accedere alla campagna. Chiudi le altre schede del gioco e riprova.';
 if(stage==='registry'&&e instanceof RoomOpeningError&&e.reason==='denied')return 'Il servizio non riconosce questo tablet per la campagna. Riprova dal browser che hai usato per crearla.';
 if(stage==='invite')return 'La stanza è aperta, ma il link non è ancora pronto. Riprova a preparare l’invito.';
 return 'Non ho potuto confermare l’apertura della stanza. La campagna è salvata: riprova.';
}
