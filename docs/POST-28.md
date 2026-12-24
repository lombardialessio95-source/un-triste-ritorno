# POST-28 · Partita locale e trasmissioni

Per preparare il gioco, aprite **Partita locale** con Internet sul tablet e su ogni telefono. Aspettate il messaggio di conferma. Salvate la pagina nei preferiti dello stesso browser. Se il browser cancella la cache, ripetete la preparazione.

1. Collegate tutti alla stessa rete Wi-Fi privata. Internet ora può mancare. Se l’hotspot separa i dispositivi usate un’altra rete.
2. Sul tablet aprite **Tablet**, create o riprendete la campagna e premete **Collega un telefono**.
3. Su un telefono aprite **Telefono**. Toccate **Leggi il QR del tablet** e consentite la fotocamera. Sul tablet toccate **Leggi la risposta del telefono** e inquadrate il secondo QR. Tenete i codici riservati.
4. Scegliete il nome sul telefono e confermate sul tablet. Ripetete la procedura per ciascun giocatore. Tenete le pagine aperte e in primo piano.
5. Se perdete il collegamento provate a riaprire il telefono da Strumenti sul tablet, abbinate nuovamente e confermate il posto. Se necessario riprendete dall’ultimo turno salvato.

La modalità online usa ancora Firebase. La modalità locale usa un canale dati WebRTC per telefono, senza server di segnalazione e senza relay. Il tablet gestisce in memoria la stanza e conserva le campagne nel browser. Nessuna migrazione dei dati o modifica delle regole Firebase. Non aprite la stessa campagna contemporaneamente in due modalità.

## Trasmissioni

Conservate l’azione di almeno un personaggio a bordo. Dopo l’intercettazione toccate **Decifra** sul telefono. Il personaggio con la professione Comunicazioni ha la prova più facile. Curare o riparare consuma l’azione. Chi ha iniziato deve completare il minigioco o abbandonarlo prima di proseguire. In caso di errore il tentativo si può ripetere dal turno successivo.

## Collaudo

Il workflow post28-check verifica la cache offline, i permessi delle schede, lo scambio dei codici QR e un turno con tre telefoni in browser. Per le prove online usa gli emulatori Auth e Database. I test automatizzati non verificano le fotocamere fisiche, la configurazione dei singoli router o la sospensione delle schede da parte di iOS.
