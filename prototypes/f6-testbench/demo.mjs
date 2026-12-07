const resource=(key,before,after,gained,spent)=>({key,before,after,gained,spent});
export const DEMO_IDS=['ledger-ok','ledger-fail','gear-dup','repeat-fail','privacy-fail','network-missing','future-engine'];
export function illustrativeAdapter() {
  const d={
    'ledger-ok':{resources:[resource('hull',100,98,0,2),resource('fuel',10,11,2,1),resource('repair',10,10,0,0),resource('medical',10,9,0,1)],
      gear:{before:[{id:'object1',location:'hold'}],after:[{id:'object1',location:'seat1'}],acquired:[],lost:[]},
      effects:[{epoch:'1',key:'cmd1',applied:true},{epoch:'1',key:'cmd1',applied:false}],
      projections:{grants:[{recipient:'tablet',field:'public'}],sent:[{recipient:'tablet',field:'public'}]}},
    'ledger-fail':{resources:[resource('hull',100,100,0,0),resource('fuel',10,12,2,1),resource('repair',10,10,0,0),resource('medical',10,10,0,0)]},
    'gear-dup':{gear:{before:[],after:[{id:'X',location:'a'},{id:'X',location:'b'}],acquired:['X'],lost:[]}},
    'repeat-fail':{effects:[{epoch:'1',key:'cmd1',applied:true},{epoch:'1',key:'cmd1',applied:true}]},
    'privacy-fail':{projections:{grants:[{recipient:'P1',field:'private'}],sent:[{recipient:'tablet',field:'private'}]}}
  };
  return {
    describe:()=>({id:'utr-fixture-v1',source:'illustrative'}),
    async run({caseId,caseKind}) {
      if(caseKind!=='diagnostic'||caseId==='future-engine') return {status:'not-implemented'};
      if(caseId==='network-missing') return {status:'skip',code:'fixture-no-network'};
      const trace=d[caseId];
      if(!trace) return {status:'not-implemented'};
      return {status:'pass',trace,
        telemetry:caseId==='ledger-ok'?{turns:1,activeGameMs:12000,outcome:'unfinished',resourceGains:{fuel:2},resourceSpent:{hull:2,fuel:1,medical:1},deaths:0,replacements:0,gearAcquired:0,gearLost:0,events:{P01:1},clues:{single:1}}:undefined
      };
    }
  };
}
