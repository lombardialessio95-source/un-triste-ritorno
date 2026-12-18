# Un triste ritorno · POST-13/14

Candidata per CONTROLLO sul ramo `dot/POST-13-14`, base main `2c1cfa58ed78cd4e173981f68c98b43b022e11a2` (continuità 2.95).

- **Menu.** Logo ufficiale, nave originale in WebP, pulsanti grandi e tre ingressi principali. Le due modalità precedenti restano sotto «Altre modalità».
- **Campagne.** Eliminazione della sola campagna locale selezionata: nome, turno, annullamento predefinito e conferma esplicita. Copia scaricabile nel catalogo ordinario. La cancellazione ricontrolla salvataggio e blocco tra schede dentro la transazione; nessuna cancellazione in Firebase o nell’altro archivio.
- **Personaggi e interfaccia.** Quattordici ritratti originali WebP (uomo/donna per sette professioni). La scelta estetica è ricordata per ruolo nel browser; non viene sincronizzata tra dispositivi. Le statistiche, i segreti e i salvataggi non cambiano. Fallback con simbolo e ruolo. Plancia e telefono danno precedenza alla decisione corrente, con risorse compatte, pausa leggibile e inventario e messaggi richiudibili. La demo conserva ingressi e compagni virtuali.
- **Dungeon.** Nuova planimetria 2D con collegamenti tracciati solo dai percorsi pubblici, stanze numerate, ambienti non esplorati tratteggiati e indicatori pubblici di equipaggio, nemici e risorse. I gruppi in stanze diverse sono distinti; una stanza non esplorata non rivela i contenuti. Generatore e meccaniche invariati.

### Immagini prima/dopo

[Menu](prove/menu.webp) · [Catalogo](prove/catalogo.webp) · [Plancia](prove/plancia.webp) · [Scheda e voto](prove/scheda-voto.webp) · [Dungeon](prove/dungeon.webp). Catture Chromium di due build con dati sintetici. Il confronto del dungeon usa la stessa planimetria parziale come scenario di prova.

### Collaudo eseguito

- Build TypeScript e bundle Firebase riusciti. Otto casi passati nei file UI mirati e regressioni locali (Chromium/Node): quattro risoluzioni per menu, tablet e telefono; cancellazione annullata, bloccata con altra scheda attiva e confermata con copia; altre campagne intatte; caricamento, ricarica e fallback ritratti; planimetria parziale; partita locale e salvataggi offline. Una correzione al banco ha sostituito la pagina isolata con due schede dello stesso profilo; poi il caso cancellazione è passato.
- 17/17 casi Node di spedizione e combattimento.
- 2/2 casi Chromium con Auth/RTDB Emulator: demo con due compagni virtuali, stessa identità dopo ripresa, due turni; lobby normale, tre telefoni, invito, rientro e sostituzione. Non sono prove su hardware fisico o sul servizio operativo.

Non collaudati: scansione fisica, contrasto di ogni schermata, ingrandimento caratteri e rotazione su dispositivi reali, narrazione udibile su Android e profilo CPU/GPU su hardware. La revisione usa i flussi e i controlli esistenti: non riscrive individualmente ogni evento o minigioco. Asset nuovi serviti in locale; nessun CDN.

Rules, configurazione Firebase, memoria permanente e main invariati. Nessun costo aggiuntivo, merge o deploy.
