# Raccordi candidati, da approvare

## Confini

1. **Salvataggio**: solo inizio confermato o fine turno risolta; il laboratorio non ha turni di gameplay. La richiesta locale dimostrativa `candidate` va chiamata esclusivamente da quel confine. Nessuna autoscrittura da PING, perdita connessione o pagehide.
2. **Piano**: creato su un'istanza e una fotografia precisa. Gare tra piani della stessa RAM invalidano le basi obsolete. Transazione candidata e checkpoint non sono la stessa operazione.
3. **Esiti**: confermato, definitivamente non commesso, incerto. Una ricevuta isolata non basta in rete: confermare proiezione/revisione/dati autorizzati, stanza ed epoca, oltre alla prova autorevole. Niente retry con nuovo ID quando un esito rimane incerto.
4. **Restart**: perdi RAM → scegli checkpoint valido della campagna attesa → nuova stanza/epoca → ricostruisci binding tramite adapter autorizzato → allinea i terminali → apri comandi. RAM viva → nessuna lettura di checkpoint per annullare una traiettoria; pausa/riallineamento sul contesto esistente.

| Componente | Raccordo futuro | Prova aggiuntiva necessaria |
|---|---|---|
| RoomSequencer / creazione stanza | Oggi parte da `initial(epoch)` e pubblico zero. Definire init single-writer da consolidato verificato: delta e marker a zero solo per nuova epoca, proiezione cumulativa e ricevute coerenti senza aprire invii prima della barriera. | Ritardi tra bootstrap stanza e pubblicazione, perdita ACK, rifiuto vecchia generazione, proiezioni correnti con SDK/Rules. |
| SessionCoordinator | Conservare pausa/generazione/barriera F0-D. Gli ACK riguardano stesso room/epoch/binding e revisione confermata; piani non inviati invalidati; trasmessi restano da riconciliare. | Interruzioni nel bootstrap e match della revisione, vecchie callback, non ripresa con una sola proiezione. |
| Indicizzazione locale (IndexedDB / SAV-C) | Verifica hash prima della transazione e confronto esatto cursore+campagna+fence, conserva copia precedente; rileggere esito incerto prima del successivo avanzamento. | Schede concorrenti, crash e quota reale, cambio versione, ripristino esplicito da copia sana. L'IDB non autorizza da sé l'istanza RAM. |
| REC-C / RESUME | Separare `playerId` da UID e processo. Riassegnare soltanto binding tecnico autorizzato; proiettare per destinatario. Replay remoto non è modalità di recupero. | Codice/verificatore mai fuori dal contesto previsto, sostituzione con revoca, presenza e ACK, recupero con più client. Nessuna nuova policy qui. |
| Authority Lab | Passare handle/fence al confine di commit locale **e** di pubblicazione. Esclusione locale non basta per altri profili/dispositivi. Niente takeover solo per timeout. | Sospensione o vecchio writer, bootstrap orfano, perdita fence, assenza prove. Il banco dimostra CAS locale, non mutua esclusione. |
| CORE-DETERMINISM-LAB | Stato/versione/cursore RNG andranno nel dominio durevole quando autorizzati, esiti consolidati non ricalcolati. Adottare piani opachi e base esatta, non scegliere RNG qui. | Parità dopo restore con primi comandi, schema futuro e migrazioni esplicite; invarianti per effetti semantici. |
| F0-R03-LAB | Il registro sessione può avere indice incrementale solo con evidenza di delta completo, ordine, catch-up, ricevute coerenti. I marker del vivo non si perdono. | Test di buchi, ordinamento, carico e retention; nessun benchmark duplicato o chiusura R03. |

## Piano di verifica applicativa, non autorizzato qui

- Revisionare lo schema e definire le fonti della migrazione. Il v1 di F0-D contiene soltanto l'effetto aggregato PING, non dati campagna o storia semantica. Non inventare giocatori o azioni dai UID.
- Validare copia e metadati, conservare l'originale e l'ultima generazione valida, chiedere conferma nell'interfaccia futura prima di sostituirla. Una copia formalmente integra ma di altra campagna non è un fallback.
- Acquisire autorità singola prima di aprire la RAM operativa. Il consolidato locale non è una ricevuta remota, e il commit remoto non salva lo stato a fine turno. Prevedere bootstrap interrompibile, prove a confine e gate chiuso su incoerenza.
- Verificare insieme regressioni F0-D, snapshot e ricevute con SDK/emulatore, originali/nuovi client, backup e ripristino, prove reali su browser e dispositivi quando autorizzate. Nessuna transazione atomica distribuita è implicata.
- Per CONTROLLO restano aperti scelta definitiva dello schema e dell'autorità, politica delle stanze precedenti, binding/revoca e recupero, cifratura/slot/verificatori, idempotenza semantica e criteri di import. Nessuna decisione Q01–Q06.

Riferimenti: regole 149–153 (fine turno, ripresa, pausa, identità), 158/160–164 (storia, invarianti e privacy), 167/181 (campagna, tablet e confine persistente), 197 (modularità); F0-E-PRE e rev. 2.37–2.39. Non vengono modificate né riclassificate le regole.
