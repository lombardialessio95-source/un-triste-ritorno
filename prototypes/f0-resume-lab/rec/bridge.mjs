/*
 * Compone l'autorità locale con il trasporto demo. Gli ingressi non sono una API remota.
 * Nessun codice, verificatore o ticket attraversa dispatch.
 */
export function recoveryBridge(lab,{dispatch,confirm,roomHead}) {
  const handles=new WeakMap(), completed=new WeakSet(), acknowledged=new Map();
  let active=null, last=null;
  return {
    async authorize(request,code) {
      if(active) return null;
      const permit=await lab.authorize(request,code);
      const plan=lab.recoveryWirePlan(permit);
      if(!plan) return null;
      const handle=Object.freeze({});
      handles.set(handle,{permit,plan});
      return handle;
    },
    async recover(handle,{simulateMissingReply=false}={}) {
      const prepared=handles.get(handle);
      if(!prepared) return 'denied';
      if(completed.has(handle)) return 'committed';
      if(active) return 'busy';
      if(last && last!==handle) return 'uncertain';
      active=handle;
      try {
        if(!last && !lab.recoveryWirePlan(prepared.permit)) return 'stale';
        let outcome;
        try { outcome=await dispatch(prepared.plan); }
        catch { last=handle;return 'uncertain'; }
        if(outcome==='denied'||outcome==='stale') return last?'uncertain':outcome;
        if(!['committed','already-committed'].includes(outcome) || simulateMissingReply){
          last=handle;return 'uncertain';
        }
        // On replay, the local state and barrier must not be reset again.
        const locally=lab.transfer(prepared.permit);
        if(locally.status!=='committed') {last=handle;return 'uncertain';}
        last=null;
        completed.add(handle);
        return 'committed';
      } finally {active=null;}
    },
    async acknowledge(phone) {
      const gate=lab.publicView(),scope=lab.privateView(phone.uid);
      if(active||last||gate.phase==='active'||!scope) return false;
      const evidence=await confirm(phone,gate.room);
      if(active||last||evidence?.publicRevision===undefined||evidence?.generation!==scope.generation
        ||evidence?.epoch!==scope.epoch||evidence?.playerId!==scope.playerId) return false;
      if(!lab.ack(scope,gate.barrier,gate.revision)) return false;
      acknowledged.set(scope.playerId,{uid:scope.uid,generation:scope.generation,
        remoteRevision:evidence.publicRevision,localBarrier:gate.barrier});
      return true;
    },
    async resume() {
      if(active||last) return false;
      const view=lab.publicView();
      const head=await roomHead(view.room);
      const now=lab.publicView();
      if(active||last||now.barrier!==view.barrier||now.revision!==view.revision||head?.epoch!==view.epoch
         ||Object.entries(head.bindings??{}).length!==view.expected) return false;
      if(Object.entries(head.bindings).some(([p,b])=>{
        const a=acknowledged.get(p);
        return !a||a.uid!==b.uid||a.generation!==b.generation||a.localBarrier!==view.barrier
          ||a.remoteRevision!==head.revision;
      })) return false;
      return lab.resume();
    }
  };
}
