# CORE-DETERMINISM-LAB

Primitive **dimostrative** di UN TRISTE RITORNO. Nessun motore di gioco, Firebase, dipendenza runtime, asset, schema applicativo o checkpoint operativo. File JSON e vettori esclusivamente sintetici.

## Riproduzione

Dalla cartella del prototipo, con Node:

```sh
node run.mjs
node run.mjs --seed 1 --seed 17 --seed 4294967295 --benchmark \
  --json /tmp/det-risultati.json --csv /tmp/det-risultati.csv
node run.mjs --seed 17 --no-negative
```

Usare file di output nuovi: non si sovrascrivono file esistenti. Exit 1 se un caso fallisce; una prova negativa superata dimostra che un dato o una sequenza errati vengono respinti. `--no-negative` produce righe `SKIP`, non `PASS`. La prova comparata usa le stesse routine in due runtime reali. Con Playwright e Chromium già disponibili:

```sh
PLAYWRIGHT_MODULE=/percorso/a/playwright \
CHROMIUM_EXECUTABLE=/percorso/a/chromium \
node browser.cjs /tmp/det-parita-browser.json
```

Il server temporaneo ascolta solo in loopback, invia soltanto i moduli autorizzati, non carica dati dall'esterno, non richiede un account e termina alla fine. Non è un sito o un gioco giocabile.

## Confini API

- `random.mjs`: seed intero senza segno a 32 bit, RNG esplicito, stato `{algorithm,word,cursor}`, transizione pura, validazione e restore. Due candidati non crittografici: xorshift32 (seed zero rifiutato), incremento + mescolamento Mulberry32. Output interi grezzi, nessuna distribuzione o probabilità di gameplay.
- `core.mjs`: API sintetiche `createFixture`, `preview`, `prepare`, `commit`, `paused`, `serialize`, `restore`, `publicView`, `receiptFor`. Solo l'autorità locale riceve snapshot completi e oggetti preparati. Le azioni muovono quantità o oggetti fra contenitori autorizzati della fixture oppure assegnano un risultato pseudocasuale a uno slot esclusivo. Non sono regole di gioco.
- `prepare` costruisce senza modificare lo stato di partenza e restituisce un riferimento opaco al piano; `commit` promuove solo rispetto alla sua istanza immutabile e mai durante la pausa. Un piano vecchio non è automaticamente ritentato o ricalcolato. Il riferimento vive solo in processo, non è un autenticatore o un dato serializzabile.
- Dedup di trasporto: chiave esatta `[epoca, attore, ID richiesta]`, intenzione normalizzata e ricevuta conservata. Stesso ID/intenzione legge il risultato già registrato; stesso ID/intenzione diversa è collisione. Esclusività semantica nella fixture: `[attore, slot]` riusa l'esito anche con nuovo ID. Nella vita reale epoca e attore devono derivare da un contesto autorizzato; qui sono ingressi sintetici fidati. Non esporre `receiptFor` come API anonima.
- `pending.mjs`: simulazione locale con un solo coordinatore. Incertezza senza prova mantiene il candidato originale, blocca una seconda intenzione e non tenta una nuova estrazione. L'evidenza è l'identità in memoria dello stato candidato: non prova scritture remote, riconciliazione distribuita o ripartenza di un comando in volo dopo crash.
- `serialize` è privata, comprende stato RNG e ricevute; `restore` valida schema, indici, inventari e coerenza dei riferimenti, non autentica un file modificato intenzionalmente. `publicView` costruisce una whitelist indipendente con pausa e soli saldi della fixture; nessun contenuto privato, stato RNG o esito esclusivo viene copiato. Conservare segreti lontano dagli strumenti di telemetria e fuori dalle proiezioni.
- `bank.mjs` contiene scenari e oracoli. `benchmark.mjs` usa warmup e misure p50/p95. `run.mjs` esporta esiti dei test e benchmark in JSON/CSV; `browser.cjs` verifica la parità fra Node e Chromium.

I due algoritmi non sono scelte definitive, non sono sorgenti per segreti o credenziali e non sono validati per qualità statistica di gioco. Le misure includono controlli e allocazioni. I registri sono conservati integralmente e validati a ogni nuova transizione: semplice per un dimostratore, **non** proposta di implementazione per campagne estese. Non decidere compattazione o conservazione dal banco. Il limite di 300 comandi usato qui è esclusivamente una taglia di misura, non un limite applicativo. Fonti tecniche: [Marsaglia, Xorshift RNGs](https://www.jstatsoft.org/article/view/v008i14); continuità 2.36 e F1-PRE A/B, regole 162–164, 167, 181, 197.

## CORE-T-E01 · Ricevute terminali

Riprodurre la matrice con `node receipt-matrix-node.mjs [risultato.json]`.
Il runner Chromium `browser.cjs` verifica anche la matrice e la parità
con Node, senza benchmark. Mantiene il controllo separato di SKIP.
La correzione è confinata al validatore del laboratorio: un ripristino
non costituisce autenticazione della cronologia, né verifica lo stato storico
che ha determinato un rifiuto. I risultati casuali validi devono ancora
corrispondere all'indice esclusivo e al cursore secondo i vincoli esistenti.
