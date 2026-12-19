# POST-25 · Strategie e bilanciamento

**16.145 campagne, nessuna interrotta.** Il miglior risultato di conferma è **85 vittorie su 385 (22,1%)** con cinque giocatori, strategia prudente e **100 carburante, 50 materiali, 50 scorte mediche**. Intervallo Wilson al 95%: 18,2–26,5%. Per una prova al tavolo sceglierei 75/30/30 come alternativa meno ricca: 70/385 (18,2%; 14,6–22,3%), non un preset calibrato.

## Cosa è stato verificato

| Fase | Tentativi | Vittorie | Sconfitte | Incomplete | Errori |
|---|---:|---:|---:|---:|---:|
| Esplorazione | 9.600 | 400 | 9.200 | 0 | 0 |
| Conferma indipendente | 6.545 | 804 | 5.741 | 0 | 0 |

Il pilot separato ha concluso 36 partite, tutte sconfitte; escluso dalle stime. Esplorazione: 20 dotazioni, equipaggi da tre a sei, sei strategie, 20 semi condivisi entro ciascun equipaggio, senza assumere che scelte diverse producano i medesimi eventi futuri. Conferma: 17 celle congelate prima della prova, 385 nuovi semi per cella, senza riutilizzo entro equipaggio fra le due fasi. Limiti tecnici 500 turni e 18.000 azioni. Wilson puntuale per cella, non copertura simultanea. Competenza media nei minigiochi e condizione ordinaria: simulazione del motore, non stima per il tavolo né studio isolato sui traditori.

| Strategia | Vittorie su 1.600 esplorative | Quota |
|---|---:|---:|
| Prudente | 153 | 9,6% |
| Investigativa | 74 | 4,6% |
| Casuale | 62 | 3,9% |
| Esperta | 53 | 3,3% |
| Adattiva | 46 | 2,9% |
| Esplorativa | 12 | 0,8% |

L'esperta sceglie squadra e medikit usando competenze, ferite comunicate volontariamente e rischi visibili; pianifica rifornimento e rientro e privilegia gli indizi condivisibili. Non riceve seme del motore, coordinate segrete, stanze non viste o schede private altrui. Con quattro giocatori a 30/15/15, prudente 36/385 ed esperta 23/385 (33 vittorie solo prudente, 20 solo esperta). Con cinque a 40/20/20: prudente 52/385, esperta 25/385 (48 solo prudente, 21 solo esperta). Non imputare la differenza a una singola euristica.

## Dotazioni minime

| Obiettivo | Esito |
|---:|---|
| 20% | La stima migliore è 22,1%, ma il suo intervallo scende sotto il 20%. Né soglia stabile né minimo dimostrati. |
| 35% | Sopra i limiti superiori di tutte le celle confermate (massimo 26,5%). |
| 50% | Non supportato dalle celle confermate. |
| 70% | Non supportato dalle celle confermate. |
| 85% | Non supportato dalle celle confermate. |

La griglia non copre ogni tripla possibile: non è una prova matematica di impossibilità. Non si presume che le risorse siano intercambiabili o che aumentarle migliori sempre l'esito. I confronti a una sola risorsa sono separati nei dati. Nessuna raccomandazione di cambio preset sulla sola base di questo studio.

## Cause e proposte, non applicate

Nelle 5.741 sconfitte di conferma: **3.419 per equipaggio**, **2.282 per carburante**, **40 per debito**. Nella stessa griglia esplorativa l'esperta ha 993 sconfitte per equipaggio contro 408 della prudente. Affronta mediamente più incontri (16,33 contro 13,64) in meno turni di dungeon (18,28 contro 28,43). La relazione è descrittiva, non prova una causa unica. La casuale registra 1.490 sconfitte per carburante su 1.600 tentativi.

1. **Prima la sopravvivenza durante le spedizioni.** Proverei, una modifica alla volta, un rientro meno punitivo con feriti oppure un percorso sicuro riconoscibile nei dungeon favorevoli. Misurare il turno della prima perdita e i rientri riusciti, oltre alle vittorie. Nell'esperta separare il merito di scelta squadra/medikit dalla frequenza di ingaggio.
2. **Poi rifornimenti a basso rischio identificabili in anticipo.** Misurare carburante netto e morti per rifornimento con gli stessi semi del confronto di base. Più scorte iniziali, da sole, non risolvono il problema.
3. **Infine resa degli indizi.** La prudente decifra mediamente 9,49 contro 6,11 dell'esperta nella medesima griglia. La durata può spiegare parte dello scarto. Misurare coordinate eliminate per indizio e turni necessari; non dare al simulatore la soluzione nascosta. Prima delle nuove regole fare anche una prova con persone reali.

## Riproduzione

[GitHub Actions esplorazione](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50487661192) · [Conferma](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50490684437) · [Dati e checksum](data/) · [Risultati e grafici](risultati/). Prima del campione: 10 verifiche Node (determinismo, proiezioni informative, regressioni POST-24 e comportamento esperto) e 4 Python sul metodo. Build Node 22.16 in Actions. Dopo npm ci e npm run build:core, avviare scripts/post25/run.mjs con --phase explore oppure --phase confirm --cells docs/POST-25/celle-conferma.json --repeats 385, specificando --out. Aggregare con scripts/post25/analyze.py e scripts/post25/resource_report.py. Riferimento motore ea7f429e62e04b675fcc819487896ed0f4f0215e; solo simulatore, test, analisi e workflow sul ramo dedicato. Gioco, Firebase, Rules e main invariati. Nessun costo o pubblicazione.
