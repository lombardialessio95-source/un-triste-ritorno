# POST-23 — Selezione congelata prima della conferma

Esplorazione: 8.000 tentativi, 314 vittorie, 5.704 sconfitte, 1.982 incomplete, 0 errori del runner; 20 tentativi per cella. Nessuna quota aggregata qui descrive una difficoltà: si mescolano 400 celle. Una cella può mostrare una quota condizionale promettente anche soltanto perché molte partite non arrivano a un esito. Fonte: run 50465251130 con verifica dei 16 digest e delle righe.

Selezione per conferma:
- Bilanciata/adattiva 4 giocatori: 20/10/0, miglior numero esplorativo di vittorie (5/20, 4 incomplete), più 100/100/100, massimo consentito (1/20, 5 incomplete).
- Bilanciata/adattiva 5 giocatori: 40/20/20, miglior numero esplorativo di vittorie (3/20, 9 incomplete), più 100/100/100 (1/20, 5 incomplete).
- Prudente 5 giocatori: 75/30/30, contrasto di strategia, massimo osservato nell'intera griglia (6/20, 7 incomplete).
- 385 tentativi nuovi, accoppiati entro la stessa composizione, per ciascuna cella: 1.925. Queste cinque celle verificano i segnali migliori e i massimi testati, non una frontiera globale. Non c'è evidenza esplorativa sufficiente per selezionare celle affidabili per ogni obiettivo 20/35/50/70/85. Non si scelgono celle nuove dai risultati della conferma.

In parallelo, ma con namespace dei semi differente, 512 tentativi di affinamento: Standard, variazioni a una risorsa, due livelli di decifrazione e comportamento ostile consentito (il ruolo deve emergere legittimamente). Le celle sono definite in refine-cells.json. La conferma è stata congelata dall'esplorazione e non usa gli esiti di affinamento per la selezione. L'affinamento resta un confronto esplorativo a bassa numerosità; non farne una raccomandazione definitiva.
