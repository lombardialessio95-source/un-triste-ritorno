// Generato da src/data.ts con node build.mjs.



export const tablet                   = [['menu','Menu iniziale'],['lobby','Lobby'],['galassia','Navigazione a settori'],['nave','Plancia nave'],['dungeon','Esplorazione planetaria'],['evento','Evento e narrazione'],['voti','Votazione pubblica'],['diario','Diario di bordo'],['indizi','Indizi comuni'],['campagna','Gestione campagna'],['salvataggi','Salvataggi'],['finale','Conclusione']];
export const phone                   = [['accesso','Accesso'],['riconnessione','Riconnessione'],['personaggi','Scelta personaggi'],['scheda','Scheda personale'],['bordo','Azioni a bordo'],['pianeta','Movimento e interazioni'],['combattimento','Combattimento'],['armeria','Armeria e commercio'],['decifrazione','Decifrazione'],['messaggi','Messaggi e obiettivi'],['voto','Votazione segreta'],['indagine','Interrogatori e accuse'],['decisione','Decisioni speciali'],['pausa','Indisponibilità e pausa']];
export const crew=[['◇','Comandante','Mara','command'],['◆','Primo ufficiale','Elio','command'],['⚙','Ingegnere','Neri','tech'],['⌁','Comunicazioni','Vera',''],['⊕','Sicurezza','Sami','tech'],['✚','Medico','Iris',''],['▱','Guardiamarina','Ari','']];
export const themes=['Base tecnologica','Caverne aliene','Rovine antiche','Laboratorio contaminato','Relitto alla deriva'];
export const themeColors=['#12232a','#262236','#343324','#182d26','#352826'];
export function sectorCells(sector        )              {return Array.from({length:81},(_,i)=>{const coord=String(sector)+String(1+Math.floor(i/9))+String(1+i%9);return {coord,kind:coord==='111'?'attuale':i===1?'visitata':i%11===5?'esclusa':'candidata'};});}
