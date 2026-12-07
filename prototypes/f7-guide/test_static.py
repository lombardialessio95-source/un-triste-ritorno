from pathlib import Path
import csv, json, re, unittest
from html.parser import HTMLParser
from collections import Counter
import urllib.parse
P=Path(__file__).resolve().parent
class Scan(HTMLParser):
 def __init__(self,file):
  super().__init__(convert_charrefs=True)
  self.ids=[];self.href=[];self.remote=[]
  self.data=file.read_text();self.feed(self.data)
 def handle_starttag(self,t,attrs):
  a=dict(attrs)
  if 'id' in a:self.ids.append(a['id'])
  if 'href' in a:self.href.append(a['href'])
  for k in ['src','href','srcset','action','data']:
   if k in a and re.match(r'^\s*(https?:|//|javascript:|data:)',a[k],re.I):self.remote.append(a[k])
pages={n:Scan(P/n) for n in ('index.html','matrice.html')}
rows=list(csv.DictReader((P/'matrice.csv').open()))
events=json.loads((P/'catalogo.json').read_text())
class Guide(unittest.TestCase):
 def test_numbers_and_order(self):
  self.assertEqual([int(x['numero']) for x in rows],list(range(1,198)))
  self.assertEqual(len([s for s in pages['matrice.html'].ids if re.fullmatch(r'r\d{2,3}',s)]),197)
  self.assertEqual(len(set(x['fonte_rev_2.26_riga'] for x in rows if x['fonte_rev_2.26_riga'])),194)
 def test_omissions_and_precedence(self):
  r={int(x['numero']):x for x in rows}
  for n in [88,105]: assert 'respinta' in r[n]['stato']
  self.assertFalse(r[20]['fonte_rev_2.26_riga'])
  for n in [17,18]:self.assertEqual(r[n]['fonte_rev_2.26_riga'],r[16]['fonte_rev_2.26_riga'])
  for n,s in [(143,'183'),(36,'165'),(6,'172'),(57,'173'),(169,'176')]:self.assertIn(s,r[n]['disposizioni_successive'])
  self.assertTrue(all(x['argomento'] and x['stato'] and x['sezione'] in pages['index.html'].ids for x in rows))
 def test_links_and_unique_anchors(self):
  for filename,page in pages.items():
   self.assertEqual(len(page.ids),len(set(page.ids)))
   for href in page.href:
    p,_,frag=href.partition('#');dst=pages[p or filename]
    if frag:self.assertIn(urllib.parse.unquote(frag),dst.ids)
 def test_catalogue(self):
  self.assertEqual(len(events),45)
  self.assertEqual(Counter(x['id'][0] for x in events),Counter(P=10,N=10,D=15,S=10))
  for x in events:
   self.assertIn('evento-'+x['id'],pages['index.html'].ids)
   self.assertNotIn('**Prova:', ' '.join(x.values()))
  self.assertNotIn('Il codice della discordia',pages['index.html'].data)
  self.assertNotIn('Il dilemma della fiducia',pages['index.html'].data)
 def test_no_remote_or_runtime_inputs(self):
  for page in pages.values():
   self.assertEqual(page.remote,[])
   self.assertNotRegex(page.data,r'\b(fetch|XMLHttpRequest|sendBeacon|localStorage|indexedDB)\s*\(')
   self.assertNotRegex(page.data,r'\bimport\s*\(')
   self.assertNotRegex(page.data,r'\burl\s*\(')
  self.assertNotIn('Q01 —',pages['index.html'].data)
  self.assertNotIn('proiezioni o assenza di prova con un colpevole compatibile',pages['index.html'].data)
 def test_content_coverage(self):
  s=pages['index.html'].data
  for x in ['1+2+3','codice personale']:
   self.assertIn(x,s)
  for x in ['2/1/1','3/2/1','Ultimo','197','voti nominali segreti']:
   self.assertIn(x.lower(),s.lower())
 def test_print_and_progressive(self):
  for page in pages.values():
   self.assertIn('@media print',page.data)
   self.assertIn('<main id="contenuto" tabindex="-1">',page.data)
   self.assertNotIn('<noscript>',page.data) # Contenuto primario già statico.
   self.assertRegex(page.data,r'<div class="search" hidden>')
if __name__=='__main__':unittest.main(verbosity=2)
