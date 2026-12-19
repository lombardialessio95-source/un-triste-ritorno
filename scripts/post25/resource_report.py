"""Descriptive one-resource contrasts on matched seeds (ordinary cases)."""
import argparse, csv, gzip, json, statistics
from collections import defaultdict, Counter
from pathlib import Path
KEYS=('fuel','materials','medical')

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('paths',nargs='+',type=Path);p.add_argument('--out',required=True,type=Path);o=p.parse_args()
 data=defaultdict(dict); policies=defaultdict(list)
 for path in o.paths:
  with (gzip.open(path,'rt',encoding='utf-8') if path.suffix=='.gz' else path.open(encoding='utf-8')) as f:
   for raw in f:
    r=json.loads(raw)
    pkey=(r['phase'],r['crew'],r['strategy'],r['skill'],r['condition'])
    stock=tuple(r['resources'][k] for k in KEYS)
    key=pkey+(r['seed'],)
    if stock in data[key]: raise ValueError(f'Traiettoria duplicata: {key}, {stock}')
    data[key][stock]=r
    policies[pkey].append(r)
 o.out.mkdir(parents=True,exist_ok=True)
 d=defaultdict(Counter)
 for key,rows in data.items():
  values=sorted(rows)
  for i,s in enumerate(values):
   for t in values[i+1:]:
    delta=[a for a in range(3) if s[a]!=t[a]]
    if len(delta)!=1:continue
    a,b=rows[s],rows[t]
    z=d[key[:-1]+(KEYS[delta[0]],s,t)]
    z['attempts']+=1
    if a['outcome'] not in ('win','loss') or b['outcome'] not in ('win','loss'):
     z['unresolved']+=1; continue
    z['gained_win']+=int(a['outcome']=='loss' and b['outcome']=='win')
    z['lost_win']+=int(a['outcome']=='win' and b['outcome']=='loss')
    z['same_result']+=int(a['outcome']==b['outcome'])
 with (o.out/'risorse-una-alla-volta.csv').open('w',newline='',encoding='utf-8') as f:
  w=csv.writer(f);w.writerow(['phase','crew','strategy','skill','condition','resource','lower','upper','matched','unresolved','gained_win','lost_win','same_result'])
  for (p,n,s,k,g,r,a,b),z in sorted(d.items()):
   w.writerow([p,n,s,k,g,r,'/'.join(map(str,a)),'/'.join(map(str,b)),*[z[x] for x in ('attempts','unresolved','gained_win','lost_win','same_result')]])
 with (o.out/'strategie-e-cause.csv').open('w',newline='',encoding='utf-8') as f:
  w=csv.writer(f);w.writerow(['phase','crew','strategy','skill','condition','attempts','wins','losses','incomplete','errors','crew_loss','fuel_loss','debt_loss','median_turns','mean_battles','mean_dungeons','mean_clues','mean_replacements','mean_hull_damage'])
  for key,group in sorted(policies.items()):
   counts=Counter(r['outcome'] for r in group);cause=Counter(r['cause'] for r in group if r['outcome']=='loss')
   finished=[r for r in group if r['outcome'] in ('win','loss')]
   def avg(k):
    x=[r.get('metrics',{}).get(k) for r in finished];x=[v for v in x if isinstance(v,(int,float))]
    return round(statistics.mean(x),4) if x else ''
   w.writerow([*key,len(group),*[counts[k] for k in ('win','loss','incomplete','error')],*[cause[k] for k in ('LOSS_CREW','LOSS_FUEL','LOSS_DEBT')],statistics.median(r['turns'] for r in finished) if finished else '',*[avg(k) for k in ('battles','dungeons','cluesDecoded','replacements','hullDamage')]])
if __name__=='__main__':main()
