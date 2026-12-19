# POST-24 — Collaudo dei blocchi di avanzamento

Il 19 dicembre 2026 il proprietario ha approvato la scelta simultanea dei bersagli prima dei danni e l'attesa quando tutto l'equipaggio superstite è temporaneamente indisponibile. L'attesa procede un turno alla volta con penalità, debiti, controlli di sopravvivenza e scadenze. Non rimuove le indisponibilità e non simula assenze di rete.

## Confronto riproducibile

[400 coppie di campagne](confronto.csv) con motore POST-23 002e4d09b4a75251b4c3c9ceac1f982479f0706d e candidata 3325d758438272d9dd9125814aaa491c2e326a90. Esecuzione locale Node 24.24 con trasformazione TypeScript, runCampaign chiamato con seed, policySeed, crew, strategy e resources del CSV, skill medium, maxTurns 500, maxActions 18000. Venti combinazioni di equipaggio e strategia, dieci semi per ciascuna delle due dotazioni 15/15/15 e 75/30/30 per combinazione. Nessun Firebase operativo.

| Versione | Vittorie | Sconfitte | Incomplete |
|---|---:|---:|---:|
| POST-23 | 23 | 264 | 113 |
| POST-24 | 25 | 375 | 0 |

Prima si fermavano 73 alla conferma comandante, 22 in incontro, 14 nelle procedure e 4 in ammutinamento. Le 287 già concluse mantengono lo stesso esito. Fra quelle sbloccate si osservano 2 vittorie e 111 sconfitte. Nessuna stima della difficoltà umana o garanzia di assenza di altri blocchi. Preset invariati.

Con il seme della politica corretto a 108156502 nel secondo ammutinamento si riproducono tutti i sette blocchi originari. Le sette partite si concludono nella candidata.

## Verifiche

[Run 50479153112](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50479153112) con compilazione Node 22.16, 63 test del motore e delle sessioni, 3 multiplayer e 62 cumulativi superati senza salti. Chromium e Firebase Auth e RTDB emulati con rete isolata per le prove multiplayer. Nessun dispositivo Android fisico.

La precedente suite storica core.test.mjs ha due controlli falliti, esclusi dal run mirato finale. Richiedono ancora la dicitura F0-A nelle pagine e l'assenza dell'identificativo di produzione nel sorgente dell'adattatore. Verifiche e file interessati coincidono con main. Nessun cambiamento a Firebase, Rules o versione pubblicata.
