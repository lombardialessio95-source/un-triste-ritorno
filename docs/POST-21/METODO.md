# POST-21 · Protocollo delle campagne alla cieca

Base accettata: `0e1a477d40f54061770da28b7a44f1b010e749a0`. Continuità vigente verificata: revisione 3.14 di `docs/CONTINUITA.md`, integrata dalle direttive POST-21 del proprietario. Gioco servito da Chromium con il vero motore e le Rules versionate su Auth/Realtime Database Emulator, mai con il Firebase operativo.

| Campagna | Giocatori | Obiettivo, non esito prefissato |
|---|---:|---|
| A | 4 | Cercare la vittoria con professioni accorpate |
| B | 6 | Giocare fino all'esito con tutte le professioni separate |
| C | 4 | Affrontare i rischi e gli eventuali conflitti; rilevare la sconfitta se avviene |

- Una campagna fresca per scenario. Il generatore usa la casualità dell'applicazione; nessuna iniezione di semi, vincitore, risorse o stato di gioco. Le scelte di rotta partono dalla mappa pubblica e dagli indizi ormai noti.
- La risposta si compie sul terminale che ha titolo per farlo. Leggere una scelta privata sul proprio telefono è consentito; non può influenzare la strategia di un altro partecipante se il dato non è stato legittimamente condiviso. Il diario comune non stampa schede private, collegamenti di invito, identificativi Firebase, risposte segrete o salvataggi.
- Le perturbazioni previste (lentezza, sospensione e rientro) sono dichiarate nel diario. Non cambiano lo stato del gioco direttamente. I casi rari del motore sono separati dagli esiti delle campagne browser.
- Nessun limite di turni. Un'interruzione del banco o il raggiungimento del tempo massimo del runner si registra come **prova non conclusa**, non come sconfitta. Una sconfitta non autorizza prove a ripetizione per cercare una vittoria da presentare al suo posto.
- Il runner GitHub Actions è standard in un repository pubblico. Il build scarica dipendenze con il normale accesso; le partite si svolgono in una rete di sistema senza uscita e con sola interfaccia loopback. La configurazione operativa non viene servita. Le partite restano sul branch di collaudo: niente deploy, cambio Rules o merge.

## Lettura dei risultati

Tenere distinti: turni consolidati, turno terminale, tempo misurato dal browser, attesa effettivamente misurata e tempo stimato per le deliberazioni umane. Le tre partite forniscono esempi di giocabilità e frizione, non una stima affidabile del rapporto vittorie/sconfitte. Fuori da una prova apposita non attribuire effetti causali a una professione, a una strategia, alla mappa o a uno squilibrio economico.
