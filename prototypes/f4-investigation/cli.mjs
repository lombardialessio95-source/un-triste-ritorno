import {readFileSync} from 'node:fs';
import {audit,observe,synthetic} from './validator.mjs';
import {campaign,example,reconstruct,deliveredClaim} from './alibis.mjs';

const [command,...args]=process.argv.slice(2);
try{
  const experimental=args.includes('--ipotesi');
  const positional=args.filter(x=>x!=='--ipotesi');
  let result;
  if(command==='demo'&&positional.length<=1){
    const n=Number(positional[0]??5);
    result={persone:n,simmetrico:audit(synthetic(n)),
      esempioCondizionale:n>=5?{
        senzaPremessa:audit(synthetic(n,{conditional:true})),
        conPremessa:experimental?audit(synthetic(n,{conditional:true}),{experimental:true}):'Usa --ipotesi per mostrare il confronto, non approvato.'
      }:'Servono X e Y distinte soltanto per questo esempio.'};
  }else if(command==='campagna'&&args.length===0){
    result=campaign();
  }else if(command==='ricostruisci'&&positional.length<=1){
    const fixture=positional.length===1?JSON.parse(readFileSync(positional[0],'utf8')):example(3,{family:3});
    const {input,evidence}=fixture;
    result={ricostruzione:reconstruct(input,evidence)};
    if(experimental){
      result.avviso='Opzioni diagnostiche, non regole approvate. Le carte non sono materiale pubblico.';
      result.senzaConfessione=reconstruct(input,evidence,{knownSite:input.rooms[0],requireInnocentLie:true,privateWitnesses:true});
      const {speaker}=evidence.find(x=>x.speaker===input.suspects[1]);
      const withConfession=[...evidence,deliveredClaim(input,speaker,input.rooms[2],{kind:'confession'})];
      result.confessioneComeRacconto=reconstruct(input,withConfession,{knownSite:input.rooms[0]});
      result.confessioneComeVerita=reconstruct(input,withConfession,{knownSite:input.rooms[0],admitTruthfulConfessions:true});
    }
  }else if((command==='audit'||command==='osserva')&&positional.length===1){
    const {model,received}=JSON.parse(readFileSync(positional[0],'utf8'));
    result=command==='audit'?audit(model,{experimental}):observe(model,received??[],{experimental});
  }else throw Error('usage');
  process.stdout.write(JSON.stringify(result,null,2)+'\n');
}catch{
  console.error('Uso: node cli.mjs demo [3…12] [--ipotesi] | audit modello.json [--ipotesi] | osserva modello.json [--ipotesi] | campagna | ricostruisci [file.json] [--ipotesi]. Dati invalidi o file non leggibile.');
  process.exitCode=2;
}
