import {commit,createFixture,prepare,receiptFor,restore,serialize} from './core.mjs';

const scope={epoch:'lab-epoch',actor:'red'};
const key=JSON.stringify([scope.epoch,scope.actor,'probe']);
const sampleAction={kind:'sampleOnce',slot:'slot'};
const exclusiveKey=JSON.stringify([scope.actor,sampleAction.slot]);
const moveUnits={kind:'moveUnits',from:'red_a',to:'red_b',quantity:1};
const moveItem={kind:'moveItem',from:'red_a',to:'red_b',item:'amber'};
const actions=[sampleAction,moveUnits,moveItem];
const rejectedByKind={
  sampleOnce:[],moveUnits:['owner','same-bin','funds','overflow'],moveItem:['owner','same-bin','item']
};
const request=action=>({id:'probe',action});
const expected=(kind,status,reason,n)=>status==='accepted'
  ? reason===null && (kind==='sampleOnce' ? n===0||n===0xffffffff : n===null)
  : status==='rejected' && rejectedByKind[kind].includes(reason) && n===null;

export function runReceiptMatrix(seed){
  const baseline=serialize(createFixture(seed));
  const results=[];
  function run(label,want,fixture,error='receipt'){
    let actual='accepted';
    try{restore(JSON.stringify(fixture));}catch(e){actual=e.message;}
    results.push({label,want:want?'accepted':error,actual,
      status:actual===(want?'accepted':error)?'PASS':'FAIL'});
  }
  for(const action of actions) for(const status of ['accepted','rejected','paused'])
    for(const reason of [null,'owner','same-bin','funds','overflow','item','unrecognized'])
      for(const sample of [null,0,0xffffffff,-1,0x100000000,1.5,'0']){
        const s=JSON.parse(baseline);
        s.revision=1;
        s.receipts[key]={intent:action,receipt:{status,reason,sample}};
        if(action.kind==='sampleOnce' && status==='accepted' && (sample===0||sample===0xffffffff)){
          s.exclusive[exclusiveKey]=sample;
          s.rng.cursor=1;
        }
        const label=JSON.stringify([action.kind,status,reason,sample]);
        run(label,expected(action.kind,status,reason,sample),s);
      }
  const invalid=(label,mutate,error='receipt')=>{
    const s=JSON.parse(baseline);
    s.revision=1;s.rng.cursor=1;s.exclusive[exclusiveKey]=0;
    s.receipts[key]={intent:sampleAction,receipt:{status:'accepted',reason:null,sample:0}};
    mutate(s);run(label,false,s,error);
  };
  invalid('sample-index mismatch',s=>{s.exclusive[exclusiveKey]=1;});
  invalid('sample index missing',s=>{delete s.exclusive[exclusiveKey];});
  invalid('orphan index entry',s=>{s.exclusive[JSON.stringify(['red','orphan'])]=2;},'ledger');
  invalid('RNG cursor mismatch',s=>{s.rng.cursor=0;},'ledger');
  invalid('receipt revision mismatch',s=>{s.revision=0;},'ledger');
  const legit=[
    [sampleAction,'accepted',null],[moveUnits,'accepted',null],[moveItem,'accepted',null],
    [{...moveUnits,to:'blue_b'},'rejected','owner'],
    [{...moveUnits,to:'red_a'},'rejected','same-bin'],
    [{...moveUnits,quantity:301},'rejected','funds'],
    [moveUnits,'rejected','overflow'],
    [{...moveItem,to:'blue_b'},'rejected','owner'],
    [{...moveItem,to:'red_a'},'rejected','same-bin'],
    [{...moveItem,item:'azure'},'rejected','item']
  ];
  for(const [action,status,reason] of legit){
    const config=JSON.parse(baseline);
    if(reason==='overflow')config.balances.red_b.units=Number.MAX_SAFE_INTEGER;
    const start=restore(JSON.stringify(config));
    const plan=prepare(start,scope,request(action));
    const done=commit(start,plan.handle);
    const reborn=restore(serialize(done.state));
    const beforeReplay=serialize(reborn);
    const sameRequest=prepare(reborn,scope,request(action));
    const afterReplay=receiptFor(reborn,scope,'probe');
    const actual=receiptFor(reborn,scope,'probe');
    const good=done.status==='committed' && actual?.status===status && actual?.reason===reason &&
      (action.kind==='sampleOnce'?Number.isInteger(actual.sample):actual.sample===null) &&
      actual===afterReplay && sameRequest.status==='replay' && !Object.hasOwn(sameRequest,'handle') &&
      beforeReplay===serialize(reborn) &&
      serialize(reborn)===serialize(done.state);
    results.push({label:'legit '+action.kind+' '+status+' '+reason,want:'round trip/replay',
      actual:good?'round trip/replay':'mismatch',status:good?'PASS':'FAIL'});
  }
  return {seed,counts:{PASS:results.filter(x=>x.status==='PASS').length,
    FAIL:results.filter(x=>x.status==='FAIL').length},results};
}
