import {prepare, commit, receiptFor} from './core.mjs';

// Solo simulazione di decisione locale con prova referenziale dello stesso
// candidato. Nessuna fiducia in un cache hit, null o timeout di rete.
export function singleWriter(initial) {
  let state=initial, waiting=null;
  return Object.freeze({
    current:()=>state,
    begin(scope,request) {
      // Lo stato autorevole non è promosso durante la preparazione.
      if(waiting) return 'uncertain';
      const plan=prepare(state,scope,request);
      if(plan.status!=='prepared') return plan.status;
      waiting={plan:plan.handle,scope:{...scope},requestId:request.id};
      return 'prepared';
    },
    dispatch({dropConfirmation=false}={}) {
      if(!waiting) return 'idle';
      const proposed=commit(state,waiting.plan);
      if(proposed.status!=='committed') return 'uncertain';
      if(dropConfirmation) return {status:'uncertain',authority:proposed.state};
      state=proposed.state;
      const receipt=receiptFor(state,waiting.scope,waiting.requestId);
      waiting=null;
      return {status:'committed',receipt};
    },
    reconcile(authority) {
      if(!waiting) return 'idle';
      let result;
      try {result=commit(authority,waiting.plan);} catch {return 'uncertain';}
      if(result.status!=='already-committed') return 'uncertain';
      state=authority;
      const receipt=receiptFor(state,waiting.scope,waiting.requestId);
      waiting=null;
      return {status:'committed',receipt};
    }
  });
}
