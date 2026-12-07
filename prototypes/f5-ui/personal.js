// Fixture sintetiche. Non sono un controllo degli accessi server.
export function privateDemo(role,screen){
 if(screen==='messaggi')return role==='comando' ? {label:'Solo il tuo terminale',text:'F4-PRIVATO-CAPITANO · Avviso simulato del comandante. Questo dettaglio non appartiene alla plancia.'} : {label:'Solo il tuo terminale',text:'F4-PRIVATO-TECNICO · Scheda privata sintetica. Nessun obiettivo reale è stato assegnato.'};
 if(screen==='indagine'&&role==='comando')return {label:'Solo comandante effettivo',text:'F4-PRIVATO-INDAGINE · Rapporti sintetici: Elio e Vera sono disponibili all’interrogatorio. Nessuna carta altrui è inclusa.'};
 return null;
}
