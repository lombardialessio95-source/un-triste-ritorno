# Banco locale F0-R03-LAB

Misura la crescita di deduplicazione, comandi, ricevute e osservazioni del dimostratore PING. Non cambia UN TRISTE RITORNO. Non gira sul servizio operativo e non richiede Firebase, credenziali, compilazione del gioco, aggiornamenti di dipendenze o browser.

## Riproduzione

Richiede **Node 24.22.3** (usato qui), con `stripTypeScriptTypes` integrato in modalità transform. Il runtime può indicare che questa API è sperimentale.

```sh
cd prototypes/f0-r03-lab
node --test lab.test.mjs
node --expose-gc bench.mjs /tmp/utr-r03-risultati
```

Per una prova rapida: `FAST=1 SAMPLES=1 node --expose-gc bench.mjs /tmp/utr-r03-rapido`. Non usare tale modalità per attestare l'intera matrice: misura 100 e 1.000, non i carichi superiori. L'output è locale, in una directory esterna al prototipo; contiene risultati sintetici CSV/JSON, non copie di partite o segreti reali. Lo script sovrascrive i due file di risultato dentro la directory di output indicata. Non puntare a un output che vuoi conservare.

## Moduli e confini

- `vendor/core/`, `vendor/network/`: originali byte per byte della candidata F0-D `5e9fea4ab838cdfc13c308de083b2e82dc7b9f95`; solo i cinque moduli necessari. `provenienza.json` fissa commit, tree e blob/SHA-256 per ciascuno. `load.mjs` verifica i byte, traduce in JS in una directory temporanea e la rimuove. Non riscrive il codice originale.
- `lab.mjs`: fixture PING e trasporto locale in memoria, non un emulatore di sicurezza Firebase. Il vero `RoomSequencer` percorre le due varianti, applica il vero nucleo e usa il vero confronto ricevute. Le misure di letture e aggiornamenti sono chiamate del trasporto simulato, **non** richieste, banda o quote RTDB.
- `full`: ogni osservazione esamina tutti i comandi ancora registrati. `delta`: fornisce soltanto aggiunte immutabili del medesimo batch più una consegna duplicata, preservando ordinamento lessicografico UID/ID del medesimo confine di osservazione. Il banco **prepara** differenze da un registro append-only; non scansiona lo snapshot completo per simularne la derivazione. Non sostituire un listener con uno stream privo di ordinamento, cursore e catch-up: la prova negativa documenta la differenza.
- Il microbenchmark `array/index` confronta il vero `apply` su PING prevalidati con un Set incrementale più registro append-only. L'indice trattiene tutti i marker, ma la variante non replica la semantica di snapshot immutabile a ogni comando. Convalida solo lo stato finale e gli esiti per questa fixture; è una direzione sperimentale, non una patch al sequencer.
- `bench.mjs`: 3 e 12 client sintetici, 100/1.000/10.000/50.000 comandi (non cap di campagna), batch da 250, tre campioni misurati dopo riscaldamento. Alterna l'ordine delle varianti. Tempi wall del caso, CPU processo, tempi scansione/serializzazione, heap/RSS prima e dopo, conteggi e byte JSON. Confronta effetti, proiezioni e ricevute tra le due varianti a ogni campione. p95 con 3 punti è il massimo osservato, non una stima affidabile della coda di produzione. RSS/heap istantanei, non picchi e non misura di perdita memoria.
- `lab.test.mjs`: regressioni su revoca, deduplicazione, concorrenza logica dentro una sola autorità, ACK/risposte perse, incertezza e invarianti, oltre a un controesempio puramente astratto alla rimozione dei marker senza prova.

## Interpretazione

Separare il costo della scansione lunga dal costo delle copie integrali di `accepted`. Un'osservazione incrementale non riduce da sola la memoria e i byte dei registri: riceve meno righe nel banco, ma mantiene tutte le prove necessarie. Una pulizia reale richiederebbe formalizzare la copertura di epoca, UID e intenzioni pendenti, conservare un marcatore anti-replay durevole e immutabile e dimostrare la stessa cronologia delle ricevute dopo retry e ripresa. Nessun TTL, limite di durata, cancellazione o sostituzione del checkpoint è proposta come già approvata. Il trasporto deduplica per UID/ID durante la sessione; l'idempotenza semantica di azioni future con ID diversi è un problema distinto. Altri livelli, Firebase Spark reale, dispositivi fisici, crash e migrazioni non sono stati collaudati.
