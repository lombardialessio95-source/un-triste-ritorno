# POST-21 · Rapporto per CONTROLLO

**Tre campagne sono arrivate a un finale naturale nell’insieme dei collaudi, tutte sconfitte per carburante esaurito.** L’obiettivo di vittoria della campagna A non è stato raggiunto. Non tutte e tre si sono concluse sulla stessa revisione degli strumenti di prova: il secondo tentativo B, sull’ultima candidata, è rimasto incompleto.

| Campagna | Equipaggio | Esito mostrato in plancia | Turno finale | Tempo osservato nel banco |
|---|---|---|---:|---:|
| A | 4, professioni accorpate | Sconfitta, carburante esaurito | 22 | 3 min 47 s |
| B | 6, professioni separate | Sconfitta, carburante esaurito | 16 | 3 min 49 s |
| C | 4, profilo più rischioso | Sconfitta, carburante esaurito | 25 | 5 min 28 s |

- A e C: [run 50453189402](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50453189402), candidata `15b677d`. B: [run 50445466724](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50445466724), `3c4be62`. Il codice applicativo di queste revisioni è lo stesso; nel frattempo è cambiato il banco.
- Il run recente risulta rosso perché la nuova B ha aperto il turno 2 e poi il banco ha sollevato un’asserzione di consultazione al turno 1. Il log registra il comando «Apri il turno seguente» e la schermata di voto al turno 2: l’asserzione usa una lettura precedente durante la transizione. Non è una sconfitta né una riproduzione dimostrata di ammutinamento al primo turno.
- [Diari dei turni, risorse, rotte e log](DIARI-FINALI.md). Tracce delle esecuzioni incomplete: [iniziali](DIARI-TENTATIVI-INIZIALI.md), [secondo](DIARI-SECONDO-COLLAUDO.md), [terzo](DIARI-TERZO-COLLAUDO.md), [quarto](DIARI-QUARTO-COLLAUDO.md), [quinto](DIARI-QUINTO-COLLAUDO.md). Nessun timeout riclassificato come esito di gioco.

## Giocabilità verificata

Tablet e telefoni Chromium indipendenti, emulatori isolati. Campagne senza semi fissati, comandi effettivi dell’interfaccia, rotte e decisioni da informazioni visibili al singolo ruolo. Niente salti di fase, risorse aggiunte o esiti forzati.

- Navigazione, carburante, spedizioni, combattimento, raccolta e rientro; equipaggi accorpati e separati; sostituzioni; consultazioni, eventi visibili, acquisizione e decifrazione di indizi. Il «Verdetto alieno» è stato completato in C dopo aver corretto il banco. Acquisto di equipaggiamento tentato in C; il log non basta per attestare l’intera gestione inventario.
- Sospensione simulata di un telefono con pausa, riconnessione e plancia invariata. In B, chiusura e ripresa dal catalogo al quarto turno con stesso invito, sei telefoni pronti e checkpoint pubblico intatto; cinque tocchi concorrenti durante una consultazione, senza presumere l’ordine di consegna.
- Due difetti applicativi corretti: obiettivi segreti esposti al titolare con nomi tecnici; mancanza della causa dell’esito e della rivelazione finale prevista sulla plancia. Le simulazioni hanno mostrato la causa della sconfitta in plancia; le proiezioni di riservatezza e rivelazione sono state verificate separatamente (12/12 verifiche mirate di motore/proiezione, non campagne).
- Non verificati end-to-end in modo conclusivo: vittoria senza rotta preparata; tutte le varianti di tradimenti, sabotaggi, successione e minigiochi; assenza di perdite/duplicazioni per ogni possibile ritardo; esperienza su dispositivi fisici. Le prove controllate dei mandati precedenti non equivalgono a verifica durante queste campagne.

## Valutazione critica

1. **Carburante e indizi.** Tutti i finali osservati erano a scafo 100 e carburante zero. C è risalita fino a 16 carburante al turno 10, ma è scesa a 4 al turno 14: le scorte non garantiscono margine contro costi ravvicinati. Al penultimo checkpoint B aveva cinque indizi condivisi, A e C quattro ciascuna. In queste rotte non sono bastati per individuare la meta prima di restare senza carburante. Le rotte del banco (prima o ultima candidata visibile) non riproducono il ragionamento di un tavolo esperto; tre sconfitte non stimano la frequenza di vittoria né dimostrano che sia necessario cambiare i coefficienti.
2. **Combattimenti e professioni.** Si è potuto esplorare e rifornirsi anche con equipaggio ridotto, ma i combattimenti hanno avuto molti comandi e ci sono state sostituzioni. Indizio utile per un prossimo test al tavolo: quando l’Ingegnere non è disponibile, confrontare sbarco, rifornimento e tempi di decisione. Non sono stati isolati contributo o difficoltà di ciascuna professione, né rarità, mortalità o frequenza degli eventi come stime generalizzabili.
3. **Passaggi e attese.** Per prima cosa renderei evidente in plancia *chi deve ancora agire*, senza rivelare risposta o voto. Poi metterei più in risalto le sostituzioni dovute prima del passaggio alla consultazione. Infine misurerei il tempo al tavolo riservando una sessione alla pianificazione della rotta e una alle fasi di combattimento. Sono proposte, non modifiche apportate. I 4–5½ minuti del banco non sono plausibili tempi umani: per una prima pianificazione, ipotizzando 2–4 minuti medi a turno per discussione, lettura e comandi, una partita da 16–25 turni potrebbe occupare circa 30–100 minuti, oltre alla preparazione. È una stima condizionale non misurata; i turni con dungeon o discussioni possono durare di più.

Candidata tecnica: `15b677dc894da53eb16dead72bfd188c1c36680b`, tree `e0846ffecb448b6459dbee68207e91162f03b873`, ramo `dot/POST-21`. Nessun merge, pubblicazione, modifica al bilanciamento, alle Rules o a Firebase operativo; nessun costo aggiuntivo. **Rapporto consegnato, non raccomandazione di pubblicazione o certificazione del bilanciamento.**
