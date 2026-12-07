# UN TRISTE RITORNO · F0-E-SCHEMA-LAB

Laboratorio Node isolato, su dati esclusivamente sintetici. Il PING originale F0-D calcola il delta della sessione: il laboratorio conserva separatamente il totale consolidato. I risultati non autorizzano integrazioni nel gioco.

## Riproduzione

Richiede Node 24 (verificato con 24.22.3). Nessuna installazione o connessione.

```sh
cd prototypes/f0-e-schema-lab
node run.mjs
node run.mjs --json /tmp/utr-schema-test.json
node demo.mjs
node migrate.mjs fixtures/legacy-v1.json /tmp/utr-copia-v2.json demo copiav1
```

Il runner esce 1 se fallisce una prova o nessuna viene eseguita; `--only "13"` seleziona un gruppo e marca gli altri SKIP. Il comando di migrazione non sovrascrive alcun file, richiede supporto agli hard link nel filesystem di destinazione e non importa posti dal vecchio registro. L'API può ricevere una lista di identità stabili da una fonte locale attendibile separata; nel demo è una fixture esplicita, non recupero reale. Un vecchio UID non assegna alcun posto.

## Modello

- **Campagna**: `campaignId` e stato dimostrativo (`pingTotal`, roster di `playerId` con note sintetiche riservate).
- **Consolidato**: busta v2 con `checkpointId`, `previousId`, generazione, confine iniziale/fine turno o import tecnico, SHA-256 del JSON canonico. Il digest trova corruzione accidentale: non firma, cifra o dimostra l'autorizzazione dell'import.
- **RAM**: nuova stanza + epoca UUID per il riavvio a freddo, aliquota della sessione F0-D, legami tecnici, ricevute, piani e barriera. In caso di riconnessione con RAM viva si conservano stanza, epoca, effetti e marker.
- **Separazione**: i marker di trasporto impediscono un replay nella stessa sessione; non descrivono gli effetti di dominio né sostituiscono le chiavi semantiche di una futura azione. Non si azzerano quando cambia solo il checkpoint.
- **Incertezza**: il test conserva una richiesta immutabile e blocca attività dipendenti. Solo una prova del banco legata esattamente alla richiesta promuove la RAM. L'assenza di prove non equivale a mancato commit. Se la fonte controllata conferma che non c'è stato commit, si può riusare lo stesso scope/UID/ID/payload dopo la barriera. Una chiusura effettiva non trasferisce intenzioni o code vecchie nella nuova epoca.
- **Archivio**: due copie, CAS su byte canonici, nuova generazione legata alla precedente; una scelta esplicita può leggere la precedente se la corrente è corrotta, ma non per aggirare una versione futura. Nessun recupero automatico di dati da RTDB.

## Alternative effettivamente eseguite

| | A · `base-plus` | B · `split-total` |
|---|---|---|
| RAM | Ancora immutabile più delta dal PING v1 | Totale RAM esplicito, con registro e delta separati |
| Invariante | `totale = base + delta`, `delta = marker.length` nel motore originale | `totaleRAM = base + delta`, verificato al confine |
| Consolidamento | Salva il totale, sposta il cursore senza toccare l'ancora o i marker | Salva il totale, mantiene il controllo incrociato con l'ancora iniziale |
| Trade-off | Un valore denormalizzato in meno, adatto al contatore additivo | Confine più naturale per futuro stato di dominio, ma doppia fonte numerica nel PING sperimentale |

Entrambe scrivono la stessa busta v2. Raccomandazione non definitiva: A per il dimostratore PING; per il futuro stato di dominio mantenere la separazione da sessione/dedup senza imporre che sia una somma, e progettare le invarianti specifiche. R03 non è chiuso e non sono previsti TTL/compattazione.

## Provenienza e limiti

Le tre copie in `reference/` sono identiche ai blob di F0-D `5e9fea4ab838cdfc13c308de083b2e82dc7b9f95`; `original.mjs` controlla gli hash Git prima dell'import. Il solo adattamento è la risoluzione Node degli import .js verso .ts. Nessuna riscrittura del motore PING. La fixture v1 è verificata con codec e motore originali. Matrice e raccordi: [CONTRATTI.md](CONTRATTI.md).

Nessuna IndexedDB, Firebase, SDK, Rules, crash reale, autenticazione reale, proiezione server o promessa di atomicità distribuita. I limiti sintetici di input (8 MiB e 32 livelli) non sono decisioni sulla durata della campagna. Il filtro dei dati è strutturale e presume un chiamante fidato, non è un controllo di accesso per telefoni. L'unicità degli UUID è probabilistica; il futuro bootstrap deve verificare stanza/epoca e l'autorità corrente. Non usare dati o credenziali reali.
