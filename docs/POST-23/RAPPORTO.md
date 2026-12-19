# POST-23 — Rapporto per CONTROLLO

**Non è stata individuata una dotazione minima che permetta di raccomandare il 50% di vittorie.** Le risorse aggiuntive, da sole, non hanno portato la strategia adattiva vicino al bersaglio nelle quattro celle confermate, neppure a 100/100/100. Il miglior risultato osservato in conferma è 75 carburante, 30 materiali, 30 scorte, **cinque giocatori e strategia prudente**: 53 vittorie, 157 sconfitte, 175 campagne incomplete su 385. È una configurazione utile da riprovare, non una difficoltà calibrata.

## Campioni ed esiti

| Fase | Tentativi | Vittorie | Sconfitte | Incomplete | Errori del runner |
|---|---:|---:|---:|---:|---:|
| Pilot | 40 | 0 | 31 | 9 | 0 |
| Esplorazione | 8.000 | 314 | 5.704 | 1.982 | 0 |
| Affinamento | 512 | 29 | 379 | 104 | 0 |
| Conferma indipendente | 1.925 | 122 | 1.242 | 561 | 0 |
| **Totale** | **10.477** | **465** | **7.356** | **2.656** | **0** |

Il totale non è una stima per il gioco: mescola politiche, risorse, equipaggi e fasi. Il pilot non concorre alle stime. Le incomplete non sono sconfitte. Nessuna inferenza oltre il motore e le politiche esaminate.

### Conferma indipendente: 385 tentativi per riga

Dotazione nell'ordine carburante/materiali/scorte mediche. L'intervallo Wilson al 95% riguarda **soltanto le partite arrivate a un esito**. La fascia con incomplete è una descrizione del campione: da nessuna incompleta vinta a tutte vinte. Non è un intervallo di confidenza né presuppone che le incomplete siano casuali.

| Equipaggio e politica | Dotazione | V / S / inc. | Vittorie su tutte | Tra le concluse (IC 95%) | Fascia con incomplete | Turni mediani, concluse |
|---|---|---:|---:|---:|---:|---:|
| 4 adattiva | 20/10/0 | 20 / 278 / 87 | 5,2% | 6,7% (4,4–10,1%) | 5,2–27,8% | 32 |
| 4 adattiva | 100/100/100 | 16 / 258 / 111 | 4,2% | 5,8% (3,6–9,3%) | 4,2–33,0% | 24 |
| 5 adattiva | 40/20/20 | 16 / 278 / 91 | 4,2% | 5,4% (3,4–8,7%) | 4,2–27,8% | 39 |
| 5 adattiva | 100/100/100 | 17 / 271 / 97 | 4,4% | 5,9% (3,7–9,2%) | 4,4–29,6% | 30 |
| 5 prudente | 75/30/30 | 53 / 157 / 175 | 13,8% | 25,2% (19,8–31,5%) | 13,8–59,2% | 95,5 |

**Difficoltà:** 20% e 35% non identificati con affidabilità; 50% non raggiunto né consigliabile dalle osservazioni; 70% e 85% non supportati neppure dallo scenario estremo favorevole delle incomplete delle celle confermate. Per 75/30/30 la fascia comprende il 50%, ma solo perché 175 partite non hanno dato esito: non è evidenza di 50%. Non si può escludere una configurazione non testata o una politica umana migliore. Nessuna frontiera minima robusta per un livello di difficoltà, quindi nessuna tabella di preset da pubblicare. Le cinque celle confermate sono state congelate prima del run, senza ottimizzare sui risultati della conferma.

## Cosa sposta il risultato

- **Carburante:** prima causa di sconfitta nell'esplorazione (3.019 su 5.704), seguito da equipaggio (2.612) e debito (73). Nel gruppo prudente 75/30/30, tra le 210 concluse, il consumo medio osservato è 112,8 e il recupero 58,9: il rifornimento sostiene giri aggiuntivi, ma non pareggia il consumo medio. A 100/100/100 il carburante cessa di essere la causa terminale nelle due celle adattive, ma tutte le sconfitte sono per equipaggio. Non c'è evidenza che l'abbondanza renda la sconfitta quasi impossibile.
- **Materiali e scorte:** la medicina viene effettivamente spesa (13,3 unità in media nelle concluse da 20/10/0 con quattro persone, tutte recuperate durante la campagna); i materiali vengono anch'essi usati. A risorse fisse, le variazioni di medicina nel piccolo affinamento da quattro hanno prodotto 2, 1 e 3 vittorie su 32 con 0, 10 e 20 scorte; quelle di materiali da cinque hanno prodotto 2/32 in tutte e tre le celle 10/20/30. Non è una prova che i materiali siano inutili o che la medicina peggiori l'esito. Il contrasto carburante 30/40/50 con 20/20 ha prodotto 2, 2 e 3 vittorie su 32. Servono confronti con meno stalli; le differenze piccole sono imprecise.
- **Equipaggi e politiche:** con le stesse 20 dotazioni e cinque politiche, su 2.000 tentativi per numerosità: 46 vittorie da tre, 73 da quattro, 133 da cinque, 62 da sei. In ciascuna ci sono 454–533 incomplete. In esplorazione la prudente ha 93 vittorie/1.600, casuale 81, investigativa 61, adattiva 40, esplorativa 39. La scelta conta, ma nessuna politica è stata calibrata contro gruppi umani. Il quinto giocatore e le professioni accorpate cambiano insieme: non è un confronto causale. Il valore specifico dell'Ingegnere non è isolabile da questi dati; per stimarlo serve confrontare equipaggi autorizzati con la stessa politica, cambiando solo la disponibilità o assegnazione della competenza.
- **Indizi e durata:** nelle concluse prudenti da cinque, media 19,7 indizi pubblici decifrati o già condivisi e 396,6 coordinate ancora candidate. Nelle adattive da cinque a 40/20/20, 8,9 indizi e 567,4 candidate. Più informazione non equivale a trovare la meta; candidate rimaste riflettono anche visite e segnali sovrapposti. La durata prudente (mediana 95,5 turni) è un preciso svantaggio pratico rispetto ai 30–39 delle adattive da cinque. Non sono tempi al tavolo.
- **Scafo, abilità e tradimenti:** danni allo scafo osservati in 3.304 delle 6.018 campagne esplorative concluse, anche se non sono emersi come causa terminale in quel campione. Affinamento su 32 semi per cella: adattiva da 4 ha 0/32 a decifrazione bassa, 2/32 media e 2/32 alta; da 5, 2/32, 2/32 e 3/32. Nella variante ostile, ad accesso limitato al proprio obiettivo, 2/32 da 4 (come controllo) e 3/32 da 5 (controllo 2/32); non stima l'effetto causale dei tradimenti o un vantaggio affidabile. Non c'è una misura indipendente della prestazione umana nei quattro minigiochi.

## Ostacoli e prossime mosse

1. **Correggere e collaudare i blocchi di avanzamento con un mandato distinto, prima di ritoccare il bilanciamento.** Nell'esplorazione le fasi delle 1.982 interruzioni sono: conferma del comandante 1.237, incontro 497, procedure di bordo 184, ammutinamento 64. [Diagnosi con semi riproducibili](DIAGNOSI.md): mancano comandi legali oppure il motore rifiuta l'unico comando proposto in casi campione. Le frequenze di fase non sono frequenze delle singole sottocause. Nessuna correzione di gioco in questo incarico.
2. **Per la prossima prova, non prometterei il 50%.** Terrei il preset Standard invariato e userei 75/30/30 soltanto come configurazione di laboratorio da cinque, con rifornimenti pianificati e una sessione lunga. Prima di proporre un preset servono esiti osservabili al tavolo e un confronto dopo le correzioni.
3. **Prestazioni del banco, non misure umane:** CPU, tempi e RSS del pilot sono [qui](PILOTA.md). Le metriche di risorse sono deltas netti osservati per comando; cambiamenti che si compensano nella stessa transazione possono sparire. I campi di conteggio di dungeons/combattimenti/eventi sono rilevazioni da proiezione; indizi privati non sono ricostruiti, le sostituzioni contano procedure, l'ammutinamento conta procedure concluse e non solo deposizioni. Morti individuali e causalità per professione non misurate come serie affidabili. Semi, cause, indicatori e comandi accettati sono conservati per verifica.

## Riproduzione e file

- [Protocollo](METODO.md), [analisi statistica](METODO-ANALISI.md), [selezione indipendente](SELEZIONE-CONFERMA.md).
- [Dati e manifest](data/), [riepilogo CSV](risultati/riepilogo.csv), [cause CSV](risultati/cause.csv), [effetti accoppiati CSV](risultati/risorse-accoppiate.csv), [metriche CSV compresso](risultati/metriche.csv.gz).
- Grafici Wilson: [quattro, adattiva](risultati/vittorie-000.svg), [cinque, adattiva](risultati/vittorie-001.svg), [cinque, prudente](risultati/vittorie-002.svg). Il [risultato Pareto](risultati/pareto.csv) è vuoto: nessuna configurazione di conferma raggiunge i criteri considerando le incomplete.
- Codice `scripts/post23`; con Node 22.16 eseguire `npm run build:core` e `node --test tests/post23*.test.mjs`, poi il runner con fase, semi/manifest, shard e campione registrati. I test confrontano l'avvio con il motore reale e verificano che destinazione, RNG del mondo e dossier altrui non modifichino le scelte a parità di vista. I 48 archivi dei due run hanno conteggi e digest delle righe decodificate verificati. Runner standard isolati, costo aggiuntivo zero.
- [Run esplorazione](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50465251130) · [Run affinamento e conferma](https://github.com/lombardialessio95-source/un-triste-ritorno/actions/runs/50467579987). Nessuna pubblicazione, merge, intervento Firebase o modifica delle regole o del bilanciamento.
