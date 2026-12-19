# POST-21 · secondo collaudo dopo la conferma di sbarco

**Nessun esito terminale.** I tre tentativi della candidata `676da10` hanno avanzato oltre gli stalli iniziali. Run [50435910168](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50435910168).

## A · [log](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50435910168/job/155620382280)

- Turno 1: salto 111; consolidato (Scafo 100, Carburante 10, Materiali 11, Scorte mediche 9); indizi condivisi 0. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, Prepara spedizione, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×4, raccolta della spedizione ×2, abilità professionale, combattimento, ritorno all’ingresso ×4, rientro, azione utile sul terminale, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 2: salto 112; consolidato (Scafo 100, Carburante 10, Materiali 11, Scorte mediche 9); indizi condivisi 1. Azioni tentate: risposta alla consultazione ×3, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×4, raccolta della spedizione, ritorno all’ingresso ×4, rientro, apertura indizio, memorizzazione, scelta nella decifrazione ×5, decifrazione, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 3: salto 113; Il diritto di veto; consolidato (Scafo 100, Carburante 9, Materiali 11, Scorte mediche 9); indizi condivisi 2; Turno 3: sospensione simulata di un telefono; pausa osservata in 125 ms; riconnessione dal pulsante in 842 ms; plancia invariata.. Azioni tentate: risposta alla consultazione ×3, seleziona coordinata, salto, risposta personale all’evento ×7, Prosegui, apertura indizio, memorizzazione, scelta nella decifrazione ×5, decifrazione, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 4: salto 114. Azioni tentate: risposta alla consultazione ×3, seleziona coordinata, salto.

Turni consolidati: 3.

## B · [log](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50435910168/job/155620382529)

- Turno 1: salto 111; consolidato (Scafo 100, Carburante 10, Materiali 10, Scorte mediche 7); indizi condivisi 0. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×4, abilità professionale, combattimento ×4, raccolta della spedizione, ritorno all’ingresso ×4, rientro, azione utile sul terminale, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 2: Consultazione: 5 tocchi concorrenti su telefoni indipendenti; l’ordine di consegna non è presunto.; salto 112; consolidato (Scafo 100, Carburante 10, Materiali 11, Scorte mediche 7); indizi condivisi 0. Azioni tentate: seleziona coordinata, salto, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×4, raccolta della spedizione ×2, ritorno all’ingresso ×4, rientro, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 3: salto 113; consolidato (Scafo 100, Carburante 10, Materiali 12, Scorte mediche 4); indizi condivisi 0; Turno 3: sospensione simulata di un telefono; pausa osservata in 65 ms; riconnessione dal pulsante in 833 ms; plancia invariata.. Azioni tentate: risposta alla consultazione ×5, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×4, raccolta della spedizione ×2, abilità professionale, combattimento ×2, ritorno all’ingresso ×4, rientro, azione utile sul terminale, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 4: salto 114; consolidato (Scafo 100, Carburante 9, Materiali 13, Scorte mediche 4); indizi condivisi 0. Azioni tentate: risposta alla consultazione ×5, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×4, raccolta della spedizione, ritorno all’ingresso ×4, rientro, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno.

Turni consolidati: 4.

## C · [log](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50435910168/job/155620382552)

- Turno 1: salto 199; consolidato (Scafo 100, Carburante 10, Materiali 11, Scorte mediche 0); indizi condivisi 0. Azioni tentate: apertura diario personale ×4, Inizia il primo turno, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione, selezione pedina, esplorazione ×6, raccolta della spedizione ×2, abilità professionale ×2, combattimento ×10, ritorno all’ingresso ×6, rientro, azione utile sul terminale ×4, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 2: salto 198; Protocollo di emergenza. Azioni tentate: risposta alla consultazione ×3, seleziona coordinata, salto, Prosegui, azione utile sul terminale ×88.

Turni consolidati: 1.

## Interruzioni diagnosticate

- A: Playwright attendeva «Prepara spedizione» dopo che la transizione lo aveva sostituito con la scelta dell'equipaggio. Il controllo della disponibilità ora tollera la scomparsa tra due letture della UI.
- B: il controllo attendeva «Partita chiusa.» ma non confermava il dialogo di chiusura; ora conferma la richiesta esatta del tablet. Il ripristino non va dichiarato superato su questa esecuzione. La sospensione e la riconnessione provate prima di quel punto sono riportate nei diari.
- C: un'azione facoltativa sul telefono veniva respinta e ritentata, mentre il tasto «Termina attività di bordo» restava disponibile. Il banco passa oltre dopo un tentativo facoltativo per telefono in ciascun turno. Non è confermato un difetto del gioco per quell'azione.

Non sono stime di durata al tavolo né risultati sul bilanciamento. Il nuovo commit cambia il banco di prova, non le regole o il gameplay.
