# POST-21 · primi sei tentativi (non conclusivi)

Nessuna delle sei partite ha raggiunto una vittoria o una sconfitta. Il limite esterno di 40 minuti ha interrotto tentativi ripetitivi del collaudo; non è il tempo di una partita né una misura del bilanciamento. Colonne e diari riportano solo osservazioni dell'interfaccia, non stato segreto.

## A · [run 50430650208, job 155602994794](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50430650208/job/155602994794)

- Turno 1: salto 111. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione ×6421.

Interrotto al turno 1; turni consolidati: 0.

## B · [run 50430650208, job 155602994470](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50430650208/job/155602994470)

- Turno 1: salto 111; consolidato (Scafo 100, Carburante 9, Materiali 10, Scorte mediche 10); indizi condivisi visibili 0. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 2: salto 112. Azioni tentate: risposta alla consultazione ×5, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione ×6406.

Interrotto al turno 2; turni consolidati: 1.

## C · [run 50430650208, job 155602994758](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50430650208/job/155602994758)

- Turno 1: salto 199; Una triste scelta. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, risposta personale all’evento ×6686.

Interrotto al turno 1; turni consolidati: 0.

## A · [run 50431148272, job 155604676373](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50431148272/job/155604676373)

- Turno 1: salto 111. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, equipaggio della spedizione, invio spedizione ×6493.

Interrotto al turno 1; turni consolidati: 0.

## B · [run 50431148272, job 155604676432](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50431148272/job/155604676432)

- Turno 1: salto 111; Il capro espiatorio. Azioni tentate: Inizia il primo turno, seleziona coordinata, salto, risposta personale all’evento ×6006.

Interrotto al turno 1; turni consolidati: 0.

## C · [run 50431148272, job 155604676147](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50431148272/job/155604676147)

- Turno 1: salto 199; consolidato (Scafo 100, Carburante 9, Materiali 10, Scorte mediche 8); indizi condivisi visibili 0. Azioni tentate: apertura diario personale ×4, Inizia il primo turno, seleziona coordinata, salto, Prosegui, termina attività di bordo, Intercetta trasmissione, Vai al rientro, Conferma fine turno, Apri il turno seguente.
- Turno 2: salto 198; L'ultima parola. Azioni tentate: risposta alla consultazione ×3, seleziona coordinata, salto, risposta personale all’evento ×6192.

Interrotto al turno 2; turni consolidati: 1.

## Diagnosi del banco

- Spedizione: il banco chiudeva il dialogo «Inviare la squadra selezionata sul pianeta?» come annullato perché non rientrava nelle conferme riconosciute. È un difetto dimostrabile del banco, non una conferma che il gioco impedisca lo sbarco. La correzione risponde al dialogo reale dalla plancia.
- Eventi: il primo pulsante riconosciuto poteva monopolizzare il tentativo prima di passare al telefono successivo. Il nuovo banco evita di ripetere la stessa risposta quando le scelte visibili del telefono non cambiano, registra gli esiti sintetici delle ricevute e non tratta più un semplice clic come avanzamento. Il motivo di eventuali rifiuti dell'applicazione resta da verificare dai nuovi log.
- Nessuna modifica alle Rules, al bilanciamento o alla configurazione operativa. I rapporti di POST-20-C riguardano scenari controllati e non sostituiscono le campagne alla cieca.
