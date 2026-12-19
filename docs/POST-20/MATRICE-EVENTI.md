# POST-20 · Collaudo individuale degli eventi

Una prova controllata del motore per ogni voce del catalogo, non una partita dal vivo per evento. Lo scenario imposta risorse, equipaggiamento e casualità solo nel test. Le risposte passano dall'autorizzazione e dal risolutore reali; la prova controlla titolo/intro pubblici dove ammessi, segretezza iniziale dei casi riservati, esito terminale nel turno corretto, assenza di doppio tiro e rifiuto di risposte tardive. Per i casi decisionali, una scelta legale per ogni risposta richiesta, **non tutte le diramazioni**. Le regressioni F4 esistenti verificano anche effetti numerici e alternative. S03 resta disattivato per regolamento: non viene simulato come evento attivo.

Comando dopo `npm run build`: `node --test tests/f4-events.test.mjs tests/post20-event-catalogue.test.mjs`, 55/55 (45 voci + 10 regressioni).

| ID | Evento | Percorso verificato | Esito |
|---|---|---|---|
| P01 | Un carico alla deriva | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P02 | Corrente favorevole | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P03 | Riparazioni di fortuna | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P04 | Impulso rigenerante | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P05 | Una cura inattesa | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P06 | Relitto militare | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P07 | Magazzino abbandonato | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P08 | Trasmissione dimenticata | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P09 | Deposito di emergenza | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| P10 | Stazione di manutenzione automatica | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N01 | Tempesta ionica | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N02 | Perdita di carburante | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N03 | Cortocircuito | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N04 | Guasto al refrigeratore medico | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N05 | Microframmenti spaziali | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N06 | Scarica energetica | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N07 | Radiazione cosmica | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N08 | Equipaggiamento danneggiato | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N09 | Incendio nel magazzino | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| N10 | Cedimento strutturale | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| D01 | Un segnale disperato | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D02 | Il prezzo della salvezza | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D03 | Contaminazione | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D04 | Un'offerta irrinunciabile | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D05 | La legge del più forte | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D06 | Il passeggero misterioso | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D07 | Il patto segreto | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D08 | L'informatore | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D09 | Il capro espiatorio | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D10 | L'asta al buio | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D11 | Il messaggio dal futuro | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D12 | Il verdetto alieno | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D13 | Il diritto di veto | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D14 | L'ultima parola | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| D15 | L'ordine impossibile | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| S01 | Una triste scelta | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| S02 | Universo dello specchio | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| S03 | Un traditore è tra di noi | Esclusione regolamentare verificata | Superato |
| S04 | Attacco pirata | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| S05 | Il debito alieno | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| S06 | Doppio comando | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| S07 | La nave maledetta | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |
| S08 | Il custode del segreto | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| S09 | La legge marziale | Scelte autorizzate fino all’esito; rifiuto di riapertura e risposta tardiva | Superato |
| S10 | Protocollo di emergenza | Automatico: attivazione, esito pubblico e rifiuto del doppio tiro | Superato |

## Verifica attraverso l'interfaccia

Con Chromium e Firebase Auth/RTDB Emulator in locale, tablet 1250 × 850 e tre telefoni 390 × 844; applicazione isolata da servizi esterni.

- **S05 Il debito alieno**, primo turno, rotta 111: titolo, introduzione e immagine visibili; nessun Prosegui prima della consultazione del primo ufficiale e della scelta del comandante; «Rinuncia» sul telefono; risultato ancora visibile dopo 1,4 secondi, proseguimento esplicito dalla plancia.
- **P01 Un carico alla deriva**, primo turno, rotta 112: introduzione e variazioni delle risorse visualizzate, risultato ancora visibile dopo 1,4 secondi; continuazione esplicita e passaggio alle attività di bordo.

[Debito alieno](prove/debito-alieno.webp) · [Carico alla deriva](prove/carico-alla-deriva.webp) · [Log grezzo browser](prove/EVENTI-CHROMIUM.txt).
Due scenari controllati di primo turno, non due campagne complete. Nessuna prova su telefono o tablet fisico; audio non verificato su hardware.
