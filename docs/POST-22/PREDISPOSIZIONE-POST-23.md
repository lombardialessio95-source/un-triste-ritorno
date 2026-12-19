# POST-23 — fattibilità (studio non avviato)

Eseguire il motore autorevole in Node, senza browser/RTDB, riutilizzando l'ingresso di creazione, le proiezioni e i contratti di gioco. Passare all'ingresso condiviso gli stessi valori iniziali approvati; omissione = Standard. Non riscrivere il motore e non modificare un salvataggio per cambiare la dotazione. Separare le API browser eventualmente richieste dagli adattatori, non dalle regole.

## Strategie e riservatezza

Stratificare per numero di giocatori, composizione e presenza di professioni accorpate. Confrontare politiche dichiarate prima della prova: prudente (riserva e rifornimento prima del salto), equilibrata (indizi, settori e opportunità), rischiosa (più esplorazioni e rischio accettato). Ogni politica riceve soltanto vista pubblica, vista personale propria e azioni legalmente disponibili. Il coordinatore risolve le azioni tramite il motore; stato grezzo, destinazione vincente, seme del motore e viste altrui non passano mai alle politiche. Caso di controllo: due viste lecite uguali e segreti differenti devono produrre la stessa scelta a parità di RNG della politica. Non considerare timeout, difetti o politiche incomplete come sconfitte; tenere separata la quota di esiti non osservati.

## Disegno, ostacoli e tempi indicativi

Fissare unità statistica, strategie, vincoli e costo della dotazione prima di esaminare le vittorie. Le tre risorse non hanno un unico minimo naturale: indicare dotazioni Pareto-minime o fissare prima una funzione costo. Accoppiare semi tra dotazioni, ma tenere un campione di conferma separato. Per un tasso vicino al 50%, circa ±5 punti al 95% richiede orientativamente 385 esiti indipendenti per strato; usare intervalli binomiali e analizzare la quota di esiti censurati.

Tempi non misurati: a 0,1–1 s per campagna, 1.000 campagne richiederebbero circa 2–17 min seriali; a 5 s, circa 83 min. Misurare prima p50/p95, memoria e quota incompleta su 20–50 campagne, quindi stabilire l'eventuale concorrenza entro le risorse gratuite. Ostacoli da verificare: eventi rari, voti simultanei, sostituzioni, copertura e qualità delle politiche, separazione delle proiezioni e rappresentatività del comportamento al tavolo. Nessuno studio massivo, misura di prestazioni o valutazione del 50% avviati in POST-22.
