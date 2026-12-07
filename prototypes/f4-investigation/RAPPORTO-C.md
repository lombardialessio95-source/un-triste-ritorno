# Rapporto a CONTROLLO — F4-I-PROT-C · Risoluzione delle indagini

## Perimetro e decisione

Repository `lombardialessio95-source/un-triste-ritorno`, branch `dot/F4-I-PROT`; base e parent atteso `aedb70809f02698be46355879d33a7edcd630cd9`, tree base `0b29895f1d03fa60307b996294f108fc9589238c`. Riferimento documentale `dd9dda8c11b05a7030955fdb808c43a34055808c` (2.23); memoria 2.24 `936c11419da61483dae0d04fcb4302dbbfe2e9c5`, blob `f1747439361688a740a40b4b711edb0c8bac1280`. Continuità, rapporto F4-PRE-B e candidati precedenti: regole 53–56, 121, 164, 166, 169.H. Solo il prototipo isolato. Zero costi aggiuntivi, nuove dipendenze, workflow, uso Firebase o integrazione.

**Esito:** validatore consolidato, **nessun modello certificato per S03**. Dei 630 casi con 3–12 umani, i 423 esaminabili restano ambigui e 207 hanno sospettati insufficienti/non validi per la coppia proposta. Applicare la regola 166: senza un modello verificato, S03 non è estraibile. Risultato finito dimostrato; non è una prova universale contro qualsiasi possibile modello futuro.

## Contratto delle prove

- **Pubblico:** soltanto nomi dei coinvolti (56); il luogo del furto non è assunto disponibile nel caso base. Il comandante effettivo, anche provvisorio, non è uno dei due sospettati (166).
- **Ottenuto:** dichiarazione iniziale prescritta, alibi composto da luogo e opzionalmente compagno, durante interrogatorio individuale. Non affermare alcun compagno non equivale a dichiararsi soli. Ripetere lo stesso fatto non aggiunge una prova. Una seconda versione va distinta da quella iniziale; non si accumulano due versioni iniziali diverse.
- **Facoltativo:** confessione volontaria (55). Nessuna garanzia che avvenga. Le parole di una correzione non ricevono un bollino automatico di verità. Il prototipo separa il racconto ricevuto dall'opzione controfattuale che lo assume vero.
- **Privato:** carta reale, istruzione di mentire, carte non mostrate, identità effettiva, ubicazione non rivelata. Nessun peso dedotto da metadati segreti. Il risultato diagnostico non è una schermata di gioco; il filtro non autentica un telefono.
- **Composizione:** identificativi umani e posti distinti; più posti non generano più testimoni. Disponibilità e reggenza stabilite prima della scelta del modello; nuove coppie alternative sono provate prima dell'estrazione, mai a indagine attiva (164). Una disconnessione reale sospende la procedura: non equivale ad assenza e non fa avanzare il prototipo.

## Ricostruzione, esempio concreto e completezza

Ogni mondo finito ha un sospettato, un luogo del furto, e una posizione per ogni testimone umano. Si impone soltanto che il sospettato colpevole sia nella stanza del furto; non che sia solo. Le posizioni degli altri sono enumerate nel prodotto cartesiano. Le carte ipotetiche sono dedotte confrontando ogni dichiarazione con quella disposizione. Con `s` sospettati, `L` stanze totali, `K` possibili luoghi del furto e `p` interrogabili, il numero di mondi visitati è `s × K × L^(p−1)`. I contatori e l'oracolo indipendente (che enumera prima le posizioni di tutti e soltanto dopo valuta i sospettati) verificano la completezza **nella grammatica dichiarata**. Limite 400.000 mondi; oltre, risultato non esaminabile e nessuna promozione parziale.

Esperimento minimo: Lea comanda. Ada dichiara «Ero con Bruno in sala motori»; Bruno dichiara «Ero con Ada sul ponte». Una contraddizione, ma non una soluzione:

| Ipotesi privata sintetica | Luogo reale Ada | Luogo reale Bruno | Carte iniziali |
|---|---|---|---|
| Ada colpevole | Sala motori | Infermeria | Ada falsa, Bruno (innocente) falso |
| Bruno colpevole | Infermeria | Sala motori | Ada (innocente) falsa, Bruno falso |

Persino concedendo, **solo per stress test**, «furto in sala motori» e «almeno un innocente ha una carta falsa», i due mondi restano compatibili. La CLI conta 3 mondi con Ada e 2 con Bruno per questo transcript; senza le due premesse extra, 9 + 9. Ripetizioni e nessuna confessione lasciano due sospettati. «Ho mentito: ero in infermeria», detto da Bruno, lascia ambiguità come racconto. Con entrambe le condizioni *luogo del furto noto* e *correzione effettivamente vera e riconoscibile come tale*, resta 1 mondo con Ada e 0 con Bruno: esempio condizionale, non approvato. La sola confessione vera, senza il luogo noto, non basta in questo modello. Nessuna confessione è imposta.

**Dimostrazione per la grammatica provata:** senza limite pubblico alle bugie e senza prova necessaria verificabile, fissato un luogo del furto e assunta una coppia valida A/B, per ciascuna ipotesi colloco il candidato nella stanza del furto e dispongo l'altro sospettato in una stanza diversa da quella che dichiara. Questa mossa è possibile con almeno due stanze ed è sufficiente a rendere falsa almeno una dichiarazione di un innocente. Gli altri interrogabili possono avere posizioni qualsiasi; le loro carte sono vere o false in funzione della disposizione scelta. In ciascuna ipotesi tutte le dichiarazioni iniziali rimangono identiche e nessuno è obbligato a confessare. La simmetria è informativa, non dipende dall'abilità dei giocatori. La prova non copre grammatica libera, prove positive riconosciute, più presenze simultanee per la stessa persona, contenuti privati acquisiti attraverso altri canali, né vincoli fisici/addizionali non attestati.

## Test e difetti

- Baseline rilanciata: **26/26** superati, 0 falliti, 0 saltati. Suite dopo consolidamento: **41/41** (26 mantenuti + 15 nuovi), 0 falliti, 0 saltati. Dettagli riproducibili in `evidence/tests.log`.
- **630 configurazioni** = 10 numerosità (3–12) × 7 composizioni × 9 assegnazioni di coppie di stanze. Regolare, controllo multiplo, reggenza, assente, indisponibile, e coppia alternativa per gli ultimi due. 423 ambigue, 207 non ammissibili, 0 univoche, 0 incoerenti nella campagna senza confessioni; **4.782.834 mondi visitati complessivamente**, non un insieme globale di partite distinte. 144 conteggi confrontati con oracolo indipendente, inclusi casi con confessione; uguaglianza esatta.
- **Falso positivo riprodotto:** eliminare il rivale dai mondi forniti all'API storica produce «univoca» sul dominio mutilato. Il valore storico non autorizzava il gioco; la nuova ricostruzione non accetta quella lista come base e ritrova il rivale.
- **Falso negativo evitato:** la non ammissibilità di un modello che dipende da confessioni non implica che ogni transcript completo sia ambiguo. Controfattuale distinto; nessun esito condizionale diventa `deployable`.
- Corrette due incoerenze del validatore precedente: possibile dichiarare due posti al comando per lo stesso umano (ora respinto); discordanza tra tipo di prova dichiarato e tipo codificato nell'identificativo (ora filtrata). Coperti inoltre compagni indisponibili, duplicati e ordine, revisione dell'autorità, assenza di dichiarazioni, confessione inconsistente/irrilevante, più correzioni parziali, limite finito e input di caso precedente, dati privati o non ricevuti.
- **Non eseguiti/non applicabili:** integrazione F4/S03, prove con persone reali, tablet/telefono, red team di privacy in rete, Firebase, benchmark di gioco o metrica 40/60, screenshot (CLI). Il supporto multi-posto è a livello di identità e disponibilità; la grammatica usa un personaggio rappresentante per persona.

## Benchmark e file

Linux / Node v24.22.3; 15 batch dopo warm-up. Mediane dei batch per singola ricostruzione; luogo non dato, almeno un innocente bugiardo nel test, tre stanze:

| Umani | Mondi/audit | Iterazioni misurate | Mediana | RSS del processo a fine serie |
|---:|---:|---:|---:|---:|
| 3 | 18 | 15.000 | circa 0,005 ms | 49,5 MB |
| 6 | 486 | 7.500 | circa 0,037 ms | 51,2 MB |
| 9 | 13.122 | 900 | circa 0,712 ms | 55,4 MB |
| 12 | 354.294 | 75 | circa 19,114 ms | 55,8 MB |

Audit storico: 8 espansioni di transcript, 15.000 misure, mediana 0,034 ms; non confrontabile direttamente perché verifica un problema diverso. RSS istantanea di processo, non picco né crescita attribuibile a una singola chiamata. Misure ambientali, non su hardware di gioco. Valori sorgente in `evidence/benchmark.json`.

Aggiunti `alibis.mjs`, `alibis.test.mjs`, questo rapporto e cinque evidenze (`runtime.txt`, `tests.log`, `example.json`, `campaign.json`, `benchmark.json`). Modificati `README.md`, `cli.mjs`, `validator.mjs`, `benchmark.mjs`. Nessun asset visivo/screenshot per C. L'identificativo finale e il tree sono riportati nel manifest di consegna, esterno all'albero che identificano.

## Opzioni per il proprietario (nessuna adottata)

La scelta più piccola adesso è conservare 166 e non estrarre S03 finché non esista un modello dimostrato. Prima di ritoccare il regolamento, verificare se i testi approvati contengano già un fatto discriminante deducibile e garantito, dimostrando su quale osservazione si fonda. Se non c'è e il proprietario vuole sbloccare S03, si può autorizzare **una** prova necessaria e indipendentemente riconoscibile, per esempio un riscontro pertinente non falsificabile mostrato solo al comandante durante l'interrogatorio. Opzione più astratta: rendere pubblico e garantito che fra due attestazioni specifiche una sia vera, predisponendo carte tali che entrambe sarebbero false sotto il candidato non colpevole. Non basta comunque enunciare il vincolo: bisogna provare che separi i mondi per ogni configurazione autorizzata. Non servono confessioni obbligatorie, poteri speciali, né mostrare tutte le carte; nessuna delle opzioni figura nel codice come regola di gioco.
