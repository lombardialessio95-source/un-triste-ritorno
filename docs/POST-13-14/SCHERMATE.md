# Dal menu alla prima decisione

## Osservazioni dirette su Pages
Ispezionati menu, ingressi tablet e telefono senza invito e, in Modalità prova locale, plancia comune e Giocatore 1 al primo turno. Le viste locali non dimostrano lo stato del multiplayer su hardware fisico.

### 1 · Apertura
Cinque percorsi competono nello stesso elenco. In static/index.html usare l'illustrazione della nave a destra, dissolvenza nel nero a sinistra sotto il logo e le azioni. Prima azione «Gioca sul tablet», poi «Entra dal telefono» e «Demo con tablet e telefono». Raggruppare Partita singola e Modalità prova in «Altre modalità» mantenendo gli URL. In verticale logo sopra, ritaglio nave basso, azioni entro la prima schermata. Sostituire il suggerimento sul codice stanza con «Apri l’invito o inquadra il QR del tablet». Senza invito sul telefono aggiungere un ritorno al menu.

### 2 · Campagne
Oggi Nuova, Riprendi e Carica una copia precedono la plancia. Portare in evidenza l'ultima campagna se presente con nome, turno disponibile e Riprendi. Al primo uso evidenziare Nuova campagna. Tenere importazione e voce tra opzioni secondarie. Distinguere graficamente demo e partita ordinaria. In attesa mostrare QR ad alto contrasto con bordo bianco, Condividi e nomi con stato testuale. Errori vicino al comando con Riprova e dettagli richiudibili.

In src/saves/local-authority.ts e src/ui/game-tablet.ts aggiungere eliminazione del singolo salvataggio locale inattivo. Menu dedicato, nome e turno nel dialogo «Eliminare … da questo tablet?». Spiegare perdita locale e proporre esportazione dove disponibile. Annulla predefinito. Ricontrollare identità, versione e blocco tra schede al momento della conferma. Operazione atomica limitata alla campagna selezionata. Mai cancellare l'intero archivio, credenziali, altre campagne o dati remoti. In caso di conflitto fermarsi e aggiornare la lista.

### 3 · Plancia
Nella prova il titolo ricompare, i comandi vocali occupano una riga e due pannelli quasi vuoti per turno e sessione spingono le risorse sotto i primi 580 px. Riunire turno, fase e connessione in una fascia. Pausa sempre visibile. Raggruppare Prova voce, attivazione, voce scelta e riascolto sotto Voce. Mostrare una sola riga per Scafo, Carburante, Materiali, Scorte mediche con valori reali. Connessione normale compatta, interruzione evidente.

In orizzontale circa 60% mappa e 40% decisione corrente. Rendere visibile chi deve agire e su quale dispositivo senza rivelare segreti. Nove settori selezionabili, griglia 9×9, legenda con simboli più colore, evidenza distinta di posizione e selezione. Mostrare costo e conferma solo dove previsti. In verticale portare prima la decisione, poi la mappa espandibile. Cronologia secondaria. Mantenere selezione e scorrimento durante gli aggiornamenti.

### 4 · Telefono e personaggi
Nella prova ho letto «Comandante · Comandante» e visto un riquadro senza volto. Verificare dati, percorso e caricamento del ritratto anche nella build Pages. Evitare duplicazione di nome e professione. Su telefono mostrare ritratto, nome, ruolo, PV e stato, poi scelta corrente a portata di pollice. Equipaggiamento e diario espandibili. Se non ci sono azioni spiegare l'attesa quando la causa è nota. Niente informazioni private sulla plancia o nella voce.

Ritratti originali fotorealistici 4:5, volto intero, luce morbida calda e bordo freddo, uniforme e strumenti riconoscibili per professione. Variare età adulta, tratti e fisionomie. Per ogni ruolo proporre Uomo/Donna in selezione con anteprima se compatibile a complessità contenuta. Conservare ID, regole, statistiche e segreti. Persistenza e stessa resa dopo rientro, variante di default per vecchie campagne. Se manca un file, mostrare emblema e ruolo. Se serve cambiare Rules rinviare la sola scelta e spiegare il vincolo.

### 5 · Stati da controllare in sviluppo
Per combattimento evidenziare bersaglio, costo, effetto e conferma. Per votazioni mostrare pubblicamente solo avanzamento consentito. Minigiochi con timer leggibile senza coprire i bersagli. Negli eventi dare spazio a immagine, conseguenza nota e opzioni. In pausa e riconnessione mantenere ben visibile il motivo e la prossima azione. Non introdurre nuovi esiti o ritardi.
