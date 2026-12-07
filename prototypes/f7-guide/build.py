from pathlib import Path
import re, json, csv, html, io, argparse, hashlib
P=Path(__file__).resolve().parent
parser=argparse.ArgumentParser()
parser.add_argument('revision', type=Path)
parser.add_argument('--check',action='store_true')
args=parser.parse_args()
source=args.revision.read_bytes()
PIN='6a8d15e504e13daac1f3c2b24eaf5a59bde80a0e'
COMMIT='03d9f8af229c6780c571682f3c26807056768927'
assert hashlib.sha1(f'blob {len(source)}\0'.encode()+source).hexdigest()==PIN, 'Il documento deve essere il blob originale 2.26'
source=source.decode()
q=json.loads((P/'questioni.json').read_text())
events=json.loads((P/'catalogo.json').read_text())
assert len(events)==45 and len({x['id'] for x in events})==45
assert not any('**Prova:' in ' '.join(x.values()) for x in events)
h=html.escape
def inline(s):return re.sub(r'\*\*([^*]+)\*\*',r'<strong>\1</strong>',h(s))
def n(s): return str(s).zfill(2)
groups={'rapido':'1,7,116,157','navigazione':'2,4,46,186','risorse':'3,9-12,148,162,183','indizi':'5,136-140',
'fine':'6,172,174','turno':'8,149,163','esplorazione':'13-16,17-18,34-37,42-45,141-147,165,187-188',
'combattimento':'19-30,38-41,190','oggetti':'31-33,111,128','eventi':'47-49,94,166',
'speciali':'50-52,100-104,106,171,173,179','traditori':'53-58,121,130-135,169,176-178','politica':'59-64,118,120,129,164',
'pirati':'65-76','decisionali':'77-93','automatici':'95-99,105','mercanti':'107-110,112-115','equipaggio':'117,119,123',
'comando':'122,124-127,170,175','salvataggi':'150-151,158,167','connessione':'152-153',
'gestione':'154-156,159-161','privacy':'180,185,189,191-195','matrice':'168,181-182,184,196-197'}
def ids(spec):
    result=[]
    for part in spec.split(','):
        t=list(map(int,part.split('-')))
        result+=list(range(t[0],t[-1]+1))
    return result
assign={}
for sec, spec in groups.items():
    for num in ids(spec):
        assert num not in assign, (num,sec,assign.get(num))
        assign[num]=sec
assert set(assign)==set(range(1,198)), sorted(set(range(1,198))-assign.keys())
heads={int(g[1]):(i,g[2]) for i,l in enumerate(source.splitlines(),1) if i<627 and (g:=re.fullmatch(r'### (\d{2,3}) — (.+)',l))}
assert set(assign)-heads.keys()=={17,18,20}
precedences=[
('1,6,8','149, 157, 163, 172, 174','Sequenza/chiusura consolidate e vittoria integra prima degli effetti non liquidati.'),
('2,4,5','46, 136–140, 163, 186','Mappa, forme/frequenza degli indizi e ordine di risoluzione integrano il testo iniziale.'),
('3,16,42,45,143','162, 165, 183','Rendimento 2/1/1 soltanto per il deposito facile di carburante; limiti quantitativi e spedizione consolidati.'),
('7,116','180','Narratore automatico solo sul tablet; nessuna autorità di gioco.'),
('9-12,31-33,111,128','148, 162, 165','Azione operativa unica; ricalcolo proporzionale PV e limiti. Statistiche base non definitive.'),
('13-15,43-44,141-147,188','165, 183','Quattro personaggi, rientro, privacy, deposito facile e fallback rientri.'),
('19,21-30,38-41','147, 152, 165','Ordine del round, fuga, rinforzi, arrotond e pausa.'),
('34-37','112, 162, 165','Bottino non medico nei parziali; riserva medica fino all’ultimo rientro vivo.'),
('47-49,94-99','162, 166','Catalogo ammissibile 45, categoria relativa anche se vuota, arrotond e cap.'),
('50-52','127, 163, 166, 171–172','Indisponibilità e reggenza; specchio a fine operazioni e priorità vittoria.'),
('53-58','121, 164, 166, 169.H, 173, 179','Guardia univocità, sospettati distinti, riserva effettiva, indisponibilità e successione.'),
('59-64,118-120,129','127–129, 163–164','Voto per umano, comando effettivo e scambio con identità/PV conservati.'),
('65-76','162–163, 166','Probabilità di riferimento consolidate, turno immutato, danno sul residuo e rientro.'),
('77-93','121, 162, 164, 166','Ammissibilità, singolo voto per umano, privacy; 77–78 un evento, 88 respinto.'),
('100-106','163, 166, 171–173, 179','Scadenze, doppia autorizzazione, vittoria e riserva recuperabile; 105 respinto.'),
('107-115','162–165','Commercio senza duplicazioni; cap e consegna secondo le regole consolidate.'),
('117,121-127,154-156','162, 164, 167, 170, 174–175, 179','Posto/titolarità separati, successioni ed eccezione superstiti.'),
('130-135','155, 164, 176–178','Obiettivi, sospensione e verifica personale atomicamente consolidati.'),
('136-140','163–165','Uso/passaggio privacy, un tentativo per indizio e intercettazione prima della chiusura.'),
('148-151,153,158-161','163, 165, 167, 172','Checkpoint iniziale/fine turno/terminale, amministrazione e dati privati.'),
('152','164, 167, 171','Pausa senza avanzamento; non equivale ad assenza o rinuncia alla doppia firma.'),
('168-169','170–175, 176–178, 179, 182–184; verbale 2.11','Risolte A–G/I per le approvazioni specifiche; H resta verifica dei modelli, niente bilanciamento certificato.'),
('185-195','196–197; verbale 2.25','Direzione approvata; materiali e voce prototipali, approvazione/generazione finali distinte.')]
pmap={}
for row, refs, why in precedences:
 for num in ids(row):pmap.setdefault(num,[]).append((refs,why))
issues={}
def issue(groups, key, label):
 for num in ids(groups):issues.setdefault(num,[]).append((key,label))
issue('59-62,87,90-91,118,121,129,132,164','eventi','Chiusure, visibilità e casi di voto/proiezione da precisare (F4).')
issue('2,4,5,10,46,136-140,148','galassia','Campionamento, indizi, minigiochi o azione non applicabile (F2).')
issue('13-16,19,23-30,31,37,40-45,142-147,165,183,187-188','planeta','Parametri e casi limite esplorazione/scontri (F3).')
issue('53-58,65,68-69,73,103,166,169,173,179','eventi','Ammissibilità, conseguenze o indagine non certificate (F4).')
issue('122,124-127,154,156,159-161,167,170,174-175','identita','Casi limite e conflitti Q01–Q06: applicare solo le precedenze approvate.')
issue('31,40,150-153,157,167-168,180-184,191-195,197','tecnica','Implementazione, hardware e/o bilanciamento ancora da verificare.')
issue('169,176-179','documento','Nota storica 169.G e prevalenza delle approvazioni esplicite 176–178; non modifica del corpus.')
special={
17:('Sostituzioni: numero confluito nel consolidamento 16', heads[16][0], 'coperta — confluita nel 16'),
18:('Raccolta e interazioni: numero confluito nel consolidamento 16', heads[16][0], 'coperta — confluita nel 16'),
20:('Nessuna intestazione autonoma nel corpus', None, 'non applicabile — non ricostruita'),
}
nonapp={88,105,168,181,182,184,196,197}
sections=[]
for block in (P/'guida.txt').read_text().split('\n@@ '):
 header, *chunk=block.removeprefix('@@ ').splitlines()
 slug,title,keys=(x.strip() for x in header.split('|'))
 sections.append((slug,title,keys,chunk))
titles={slug:title for slug,title,_,_ in sections}
assert set(assign.values())==set(titles)
rows=[]
for num in range(1,198):
 slug=assign[num]
 if num in special:
  topic,line,status=special[num]
 else:
  line,topic=heads[num]
  if num in [88,105]:status='non applicabile — respinta'
  elif num in nonapp:status='non applicabile — direttiva o verifica'
  elif num in issues:status='aperta — nucleo documentato'
  else:status='coperta'
 if num==20:slug='matrice'
 if num in [88,105]:slug='eventi'
 rows.append(dict(numero=n(num),argomento=topic,linea=line,sezione=slug, stato=status, precedenze=pmap.get(num,[]), aperte=issues.get(num,[])))
assert len(rows)==len(set(x['numero'] for x in rows))==197
index={slug:{'id':slug,'title':title} for slug,title,_,_ in sections}
def anchor(slug):return ('matrice.html' if slug=='matrice' else '#'+slug)
def navlink(slug):return f'<a href="{anchor(slug)}">{h(titles[slug])}</a>'
def related(line):return '<p class="related"><small>Vedi anche</small> '+''.join(navlink(x) for x in line[2:].split())+'</p>'
contents=[]
for slug,title,keys,chunk in sections:
 body=[]
 current=None
 def close():
  global current
  if current is not None: body.append('</'+current+'>')
  current=None
 for l in chunk:
  if l.startswith('- ') or re.match(r'^\d+\. ',l):
   tag='ul' if l.startswith('- ') else 'ol'
   if current!=tag:close();body.append('<'+tag+'>');current=tag
   body.append('<li>'+inline(re.sub(r'^(-|\d+\.) ','',l))+'</li>')
  else:
   close()
   if l.startswith('~ '):body.append(related(l))
   elif l.startswith('> '):body.append('<blockquote>'+inline(l[2:])+'</blockquote>')
   elif l.startswith('! '):body.append('<p class="notice">'+inline(l[2:])+'</p>')
   elif l:body.append('<p>'+inline(l)+'</p>')
 close()
 if slug in ['automatici','decisionali','speciali']:
  prefixes={'automatici':'PN','decisionali':'D','speciali':'S'}[slug]
  for e in events:
   if e['id'][0] not in prefixes:continue
   body.append('<article class="event" id="evento-'+e['id']+'"><h3>'+h(e['id']+' · '+e['nome'])+'</h3>'+
    '<p>'+inline(e['criterio'])+'</p><p>'+inline(e['effetto'])+'</p></article>')
 links=' · '.join(x['numero'] for x in rows if x['sezione']==slug)
 if links:body.append('<p class="refs">Riferimenti principali: '+links+'</p>')
 if slug=='matrice':body.append('<p><a href="matrice.html">Apri il registro per CONTROLLO</a></p>')
 contents.append(f'<section id="{slug}" class="panel" data-search="{h(keys)}"><h2 tabindex="-1">{h(title)}</h2>'+''.join(body)+'<a class="toplink" href="#indice">Torna all’indice</a></section>')
css=(P/'stile.css').read_text()
js=(P/'guida.js').read_text()
def frame(title, body):
 return f'''<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="dark light"><title>{title}</title><style>{css}</style></head>
<body>{body}<script>{js}</script></body></html>\n'''
def header(id, title, lead, back='#indice'):
 return f'<a class="skip" href="#contenuto">Vai al contenuto</a><header><p class="label">UN TRISTE RITORNO · CONSULTAZIONE OFFLINE</p><h1>{title}</h1><p>{lead}</p><div class="actions"><a href="{back}">'+('Indice' if back=='#indice' else 'Torna alla guida')+'</a><button type="button" class="print" hidden>Stampa o salva PDF</button></div></header>'
def search(top, label):
 return f'<div class="search" hidden><label for="cerca">{label}</label><div><input id="cerca" type="search" placeholder="{top}" autocomplete="off" spellcheck="false"><button type="button" id="azzera">Azzera</button></div><p id="risultati" aria-live="polite"></p></div>'
guide=header('guida','Manuale di bordo','Guida rapida e manuale · regole 2.26 · prototipo documentale, non una partita')+f'<main id="contenuto" tabindex="-1"><nav id="indice" aria-label="Indice della guida"><h2>Indice</h2>{search("Es. rientro o debito alieno","Cerca per parola chiave")}<ul>'+''.join('<li data-target="'+slug+'"><a href="#'+slug+'">'+h(title)+'</a></li>' for slug,title,_,_ in sections)+'</ul></nav>'+''.join(contents)+'</main><footer>Revisione del corpus: 2.26. Nessuna risorsa esterna o dato della campagna.</footer>'
row_html=[]
for x in rows:
 refs='; '.join(f'{a}: {b}' for a,b in x['precedenze']) or '—'
 open_='; '.join(f'<a href="#q-{group}">{h(label)}</a>' for group,label in x['aperte']) or '—'
 jump=f'<a href="index.html#{x["sezione"]}">{h(titles[x["sezione"]])}</a>' if x['sezione']!='matrice' else 'Appendice'
 line=f'§ {x["numero"]}, riga {x["linea"]}' if x['linea'] else '—'
 row_html.append(f'<tr id="r{x["numero"]}" data-search="{h("regola "+x["numero"])}"><th scope="row">{x["numero"]}</th><td>{h(x["argomento"])}</td><td>{line}</td><td>{jump}</td><td>{h(refs)}</td><td>{h(x["stato"])}</td><td>{open_}</td></tr>')
label_keys={'identita':'Q01–Q06 · Partecipanti, controllo e successioni','galassia':'F2 · Galassia, indizi e azioni','planeta':'F3 · Esplorazione e combattimenti','eventi':'F4 e F4-I · Decisioni, effetti e indagini','tecnica':'Tecnica, voce e bilanciamento','documento':'Omissioni, riferimenti superati e contraddizioni'}
groups_html=''.join(f'<section id="q-{k}" class="panel"><h3>{h(label_keys[k])}</h3><ul>'+''.join('<li>'+h(s)+'</li>' for s in vals)+'</ul></section>' for k,vals in q.items())
matrix=header('matrice','Registro 01–197','Appendice di lavoro per CONTROLLO. Copertura documentale, non risultati di gioco.', 'index.html')+'<main id="contenuto" tabindex="-1">'+search('Es. 183 o successione','Filtra il registro')+f'<p>Fonte: <code>docs/CONTINUITA.md</code>, revisione 2.26, commit <code>{COMMIT}</code>; le righe sono riferite a quel blob.</p><p>Le righe «aperte» rinviano a questioni che non cambiano qui il nucleo approvato. «Non applicabile» distingue norme respinte o senza intestazione e direttive non operative per i giocatori. La matrice contiene esattamente i numeri 01–197.</p><div class="table-wrap" tabindex="0" role="region" aria-label="Registro delle regole, scorrevole"><table><caption>Tracciabilità delle 197 voci</caption><thead><tr><th>Numero</th><th>Argomento</th><th>Fonte</th><th>Guida</th><th>Precedenze</th><th>Copertura</th><th>Questioni aperte</th></tr></thead><tbody>'+''.join(row_html)+'</tbody></table></div><h2 id="questioni">Questioni aperte e note di precedenza</h2>'+groups_html+'</main>'
stream=io.StringIO(newline='')
w=csv.writer(stream,lineterminator='\n')
w.writerow(['numero','argomento','fonte_rev_2.26_riga','sezione','disposizioni_successive','stato','questioni_aperte'])
for r in rows:w.writerow([r['numero'],r['argomento'],r['linea'] or '',r['sezione'], '; '.join(f'{a}: {b}' for a,b in r['precedenze']),r['stato'],'; '.join(t for _,t in r['aperte'])])
targets={'index.html':frame('Un triste ritorno | Manuale di bordo',guide),'matrice.html':frame('Un triste ritorno | Registro 01–197',matrix),'matrice.csv':stream.getvalue()}
for name,content in targets.items():
 data=content.encode()
 if args.check:assert (P/name).read_bytes()==data, f'{name} non riproducibile'
 else:(P/name).write_bytes(data)
print('197 righe uniche; 45 schede evento; '+str(len(sections))+' sezioni; '+('compilazione riproducibile' if args.check else 'HTML e CSV generati'))
