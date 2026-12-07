import {MemoryArchive} from './archive.mjs';
import {checkpoint,hit,prep,start,uids} from './fixtures.mjs';
import {strategies} from './session.mjs';
for(const strategy of strategies) {
  const b=checkpoint(), archive=new MemoryArchive(b), s=start(strategy,b);
  const fromLegacy=s.publicView().counter;
  const first=hit(s);
  s.save(archive,s.candidate('end-1'));
  const publishedWithoutAck=hit(s,'post','old-phone','lost-after');
  const beforeProof=s.publicView().counter;
  const reconciliation=s.reconcile();
  s.resume(s.alignment(),uids);
  const hot=s.alignment();
  const afterProof=hot.counter;
  s.abandon();
  const cold=start(strategy,archive.snapshot()[0]);
  const restored=cold.publicView().counter;
  const oldCommand=prep(cold,'post','old-phone',hot).status;
  const newCommand=hit(cold,'post');
  const duplicate=hit(cold,'post');
  console.log(JSON.stringify({strategy,fromLegacy,first,publishedWithoutAck,beforeProof,reconciliation,
    afterProof,restored,newEpoch:cold.alignment().epoch!==hot.epoch,oldCommand,newCommand,duplicate,
    finalCounter:cold.publicView().counter}));
}
