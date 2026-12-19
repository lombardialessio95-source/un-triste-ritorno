# POST-22 · Rapporto per CONTROLLO

**Candidata verificata in ambiente isolato.** Base `c9560da39d2a134fcc3e22a6c06b505463416948`; commit collaudato `de1c3c3829c2aecccc9bdc6cfa2eccea03b06adf`; tree `7d6445dd7f89030511c87bee347a70537c01ab84`; ramo `dot/POST-22`. Le immagini e questa relazione non modificano il codice collaudato.

## Modifiche

- Dotazioni Standard (10/10/10, predefinita), Agevolata (15/15/15), Abbondante (20/20/20) e Personalizzata nello stesso ultimo passo di creazione per multiplayer e demo. Scafo sempre 100. Campi interi diretti, +/−, riepilogo, ripristino ai valori standard. La scelta entra nel motore soltanto alla creazione; il salvataggio contiene i valori effettivi della nave, non una seconda fonte da applicare alla ripresa. Limiti validi soltanto all'inizio. [Regola 12](REGOLA-12.md).
- Plancia: nomi per la sostituzione obbligatoria e per la conferma pubblica di fine turno; per le procedure segrete solo conteggi quando compatibili con la riservatezza, altrimenti messaggio generico. Nessuna risposta personale visibile. Il comando successivo non compare mentre sono dovute sostituzioni; quando possibile, è disponibile il comando per applicarle dalla plancia.
- Corretto il falso allarme del simulatore POST-21: la lettura del turno viene aggiornata prima di asserire la consultazione. Nessuna variazione al modo in cui l'applicazione conta i turni.
- Contratto iniziale condiviso con il futuro simulatore. [Fattibilità POST-23](PREDISPOSIZIONE-POST-23.md): strategie, isolamento delle informazioni, composizioni, campionamento e tempi ipotetici. Nessuna simulazione statistica massiva avviata.

## Collaudo

[Run 50462354752](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50462354752): **65/65** verifiche, zero fallite o saltate. Build Node 22.16.0, Chromium e Firebase Auth/Realtime Database Emulator. Il runner ha rimosso la configurazione operativa e ha usato una rete di sola loopback. Non sono state usate credenziali reali o Firebase operativo.

| Prova | Risultato |
|---|---|
| [Cumulativo](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50462354752/job/155704600771) | 62/62. Profili standard, agevolato, abbondante; minimi, massimi e combinazioni personalizzate; errori di validazione; tour della schermata in demo/multiplayer. Checkpoint serializzato, ricaricato, e prova con 134 carburante in un salvataggio per verificare che non venga ricondotto a 100. Proiezioni e sostituzione. Sei telefoni: 17/9/7 reali in partita, nessun ammutinamento al turno 1, Verdetto alieno risolto solo dopo le sei scelte. |
| [Multiplayer](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50462354752/job/155704600467) | 3/3. Dieci turni fino alla vittoria in due scenari controllati: ordinario con quattro telefoni e demo con due compagni virtuali (inclusa ripresa). Terza prova, tre telefoni: fotogramma privato ritardato e pausa alla disconnessione reale del client emulato. |

Rules RTDB identiche alla base (blob `f2a7d7d5b44b04f26b1aa45bc406af382bfb278c`); le campagne emulatori hanno esercitato creazione, connessione e gioco con quelle Rules. Nessun nuovo servizio, dipendenza o piano. Compatibilità verificata con le Rules versionate, non con una copia osservata in console. La prova export/import è sul formato di backup e ripristino, non trasferimento su tablet fisici. Le vittorie dei casi controllati non stimano il bilanciamento; non è stata ripetuta una campagna alla cieca completa a sei dopo la correzione del falso allarme. Nessun collaudo su dispositivi fisici.

## Immagini

[Configurazione multiplayer](immagini/risorse-multiplayer.png) · [Configurazione demo](immagini/risorse-demo.png). Schermate catturate da Chromium con valori sintetici, non mockup.

Nessun merge in main, rilascio o intervento sul Firebase operativo. Nessun costo aggiuntivo.
