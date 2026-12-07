# F6-PRE · Banco dimostrativo isolato

Non è il gioco e non riproduce le sue meccaniche. Riferimento: continuità 2.24, commit `936c11419da61483dae0d04fcb4302dbbfe2e9c5`; checkpoint documentale precedente `dd9dda8c11b05a7030955fdb808c43a34055808c`. Nessun SDK, servizio, workflow, dipendenza o rete durante l'uso.

```sh
cd prototypes/f6-testbench
node --test test.mjs
node cli.mjs --seed 20261207 --json /tmp/utr-f6.json --csv /tmp/utr-f6.csv
node cli.mjs --seed 20261207 --matrix
```

Node 22+ (collaudato su 24.22.3). `--stable` omette i tempi, per riproducibilità byte per byte; `--players 3..12`, `--survivors 1..n`, `--profile prudente|equilibrata|rischiosa`. `--matrix` produce 12 run (3–12 e 1/2 superstiti) in JSON, non CSV. Codice di uscita 1 se fallisce una riga, **atteso** in demo: quattro negativi intenzionali (saldo, equipaggiamento, duplicazione, privacy), un positivo, uno saltato (rete dimostrativa non disponibile), un diagnostico non implementato e 437 righe inventariate non eseguite. 2 indica configurazione/esportazione non valida. Un `skip` non è un `pass`; senza motore la percentuale di vittoria è null.

## Cataloghi

- `scenarios.json`: 195 righe originali dei 13 rapporti con matrice trasversale, ID qualificato, oracolo, livello e fase. File/linea/hash dei rapporti preservati. La matrice dipendenze separata non aggiunge una riga ai 195: voce tecnica in regressioni. I riferimenti espliciti sono estratti solo da citazioni numeriche riconoscibili; il contesto di fase è una mappa separata, non copertura verificata. Per i casi dove il rapporto fornisce solo il criterio, la fixture è da concretizzare.
- `events.json`: 45 schede, ammissibilità, oracolo ed effetti/criteri, peso per categoria e regole; nessuna estrazione o assegnazione esiti. Sono fuori 88 e 105.
- `rules.json`: 197 numeri indicizzati; 194 intestazioni, 17/18 rinviano al consolidamento 16, 20 senza intestazione, 88/105 respinte. I numeri senza legame diretto restano da trasformare in oracoli specifici; le righe indicali non attestano conformità.
- `regressions.json`: indice statico suite tecniche, riserve e collaudi storici di F0 distinti da quanto eseguito qui.
- `fixtures.mjs`: seed uint32 e RNG del banco versionato, non casualità del gioco. Contratti di stimolo e identità fittizie; né successioni, assenze né trasferimenti sono applicati come regole dal banco.
- `spark.mjs`: confronto aritmetico, non verifica del consumo effettivo. Riferimenti ufficiali [limiti RTDB](https://firebase.google.com/docs/database/usage/limits), [tariffe Spark](https://firebase.google.com/pricing), [contabilizzazione RTDB](https://firebase.google.com/docs/database/usage/billing). 100 connessioni, 1 GB archiviato, 10 GB scaricati/mese come soglie decimali prudenziali; inserire dati mensili comprensivi di overhead e traffico concorrente. Chiamate SDK, byte di payload e byte contabilizzati non sono equivalenti.

## Collegare in futuro un motore reale

`node cli.mjs --adapter /percorso/adattatore-fidato.mjs --json out.json --csv out.csv`. Il modulo **locale e fidato** esporta default con `describe()` e `run()` secondo `contracts.mjs`. Associa ogni ID a fixture/oracolo revisionati, restituisce `not-implemented` per ciò che manca, rispetta `signal` senza effetti residui; l'adattatore reale deve dichiarare il commit. Le metriche di gioco provengono soltanto da esso. Tenere un esito terminale per partita, confrontare stesso commit e registrare seed/strategia/hardware. Il runner non fa correzioni per avvicinarsi a 40/60, non fa simulazioni di equilibrio. Le tre strategie sono intenzioni e un contratto di scelta su azioni legali, non implementazioni o forzature RNG.

La traccia richiede conti prima/dopo, oggetti identificabili, applicazioni causali epoca/chiave e soli nomi sintetici di campo/destinatario confrontati con la matrice di autorizzazione. L'adattatore deve costruire le autorizzazioni indipendentemente da quanto osserva, campionare al confine giusto e fornire tutte le proiezioni pertinenti. Il banco non può controllare dati omessi o un adattatore che dichiari un pass falso. Esporta codici strutturati, non log liberi, payload, persone, URL o segreti. La metrica processo è CPU/RSS/heap Node, non dispositivo/browser né consumo di gioco. Le metriche di RTDB, listener e timer restano non misurate sul motore. F6 integrativa subordinata alle approvazioni precedenti e a mandato distinto.
