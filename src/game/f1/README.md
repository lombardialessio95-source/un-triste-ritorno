# F1-CORE-APP

Moduli applicativi puri, indipendenti da F0 e non collegati all'applicazione.
Base memoria 2.56 (`289aaa693cca6fb18fa80d7dae6a10f131c2d2c5`),
commit `b75f15f5b7c313d26656b069a16be7ca65d02fc3`.

## Contratti

- `createCampaign`: da 3 a 12 persone, abbinamenti espliciti, sei ruoli
  principali unici, comandante esclusivo, guardiamarina specializzati e
  dotazione della regola 12. Il catalogo PV va iniettato: i valori indicativi
  della regola 31 non sono impostati come default.
- Slot stabile distinto da incarnazione, titolare, assegnatario definitivo
  e controllante. Prima morte: sostituzione dal turno successivo, PV del
  nuovo ruolo, niente oggetti ricreati. Seconda: eliminazione del posto.
  Solo equipaggiamenti realmente posseduti passano all'armeria o restano nella
  stanza indicata dal motore. Le assenze volontarie e i trasferimenti
  temporanei sono transazioni al confine, senza azzeramento degli effetti
  e senza trasferimento dei messaggi. Cambio di comando per esito di
  ammutinamento già convalidato: ruoli/dotazione, PV proporzionali,
  resto dei controlli in un'operazione, conservazione di vite e identità.
- `newRun` e `createRun`: adottano l'identità tecnica della sessione
  separatamente dal dominio. Conservano in RAM esiti terminali immutabili,
  per epoca, attore e ID. Ritentare con lo stesso ID e intento restituisce il
  risultato storico; modifica del payload o revisione fuori data non
  riapplicano effetti. Separazione fra azione di un giocatore e attestazione
  fidata dal tablet. Il chiamante deve invocare `submit` con un giocatore
  già autorizzato; non esporre `apply`, `setPaused` o `snapshot` alla rete.
  Dopo una riconnessione con RAM intatta si conserva la stessa istanza.
- Sequenza di fase 163, conferma dell'autorità effettiva, ordine della
  liquidazione e uscita immediata dopo arrivo vincente a scafo integro.
  Cura e riparazione di bordo con costi 1/2/3, +20 limitato al massimo e
  una azione operativa per slot/turno. Sono previsti confini espliciti
  per ricevute degli altri moduli, non procedure di gameplay simulate:
  l'host attesta per esempio l'esito della navigazione o della spedizione
  dopo che il modulo competente lo ha risolto. Non è un pulsante da
  esporre ai telefoni. Una conferma di fase fuori ordine non è accettata.
- `checkpointBoundary` restituisce lo snapshot autorevole solo al confine
  iniziale, fine turno o esito terminale. È privato e non è un codec o una
  scrittura su disco; F0 dovrà controllare l'effettiva conferma del checkpoint.
- Proiezioni con campi espliciti: stato nave e diario pubblico, scheda/equipaggiamento
  dei soli personaggi controllati dal destinatario, messaggi legati alla persona.
  Un fatto tattico non diventa automaticamente pubblico. Nessuna auth, rete,
  Firebase, timer o I/O. `RandomPort` convalida l'intervallo inclusivo; non
  introduce un algoritmo e F1 non effettua estrazioni proprie.

## Rimane fuori da questa candidata

Q01 parità nella gerarchia, Q02 sostituzioni contese/assenti, Q03
eliminazione con deleghe, Q04 titolarità e rientro dopo trasferimento
definitivo, Q05 autorizzazioni amministrative controverse, Q06 dotazione
e ruolo lasciato nella successione militare definitiva. Nei percorsi che
dipendono da queste decisioni il motore blocca o restituisce la questione.
Non viene attribuita d'ufficio un'autorità di conferma se nessun personaggio
è operativo dopo una prima morte; questo non equivale a sconfitta.
Non implementati votazioni/elezioni e gestione completa dei nuovi
partecipanti occasionali. Decifrazione e altri effetti vengono dal
motore competente, come navigazione, incontri e procedure degli eventi.
Un'azione a pieno PV/scafo non addebita risorse mentre manca la decisione
su come vada trattata. Nessuna validazione del gioco integrato.

Direzione riusata da F1-PRE (identità stabili, separazione motore/proiezioni/
sessione e priorità) e CORE-C (intento canonico, ricevuta terminale,
idempotenza, RNG esplicito). Nessun file del dimostratore è stato copiato
nel motore né usato come dipendenza.

### Collaudo locale

```sh
npm run build
node --test tests/f1-core.test.mjs
```
