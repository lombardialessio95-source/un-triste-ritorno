#!/usr/bin/env python3
"""Aggregate POST-23 JSONL. Standard library only; no simulation or tuning."""
import argparse
import csv
import json
import math
import statistics
from collections import Counter, defaultdict
from html import escape
from pathlib import Path

TARGETS = (.20, .35, .50, .70, .85)
RESOURCE_NAMES = ('fuel', 'materials', 'medical')

def wilson(w, n, z=1.959963984540054):
    if not n:
        return None, None
    p = w/n
    den = 1+z*z/n
    mid = (p+z*z/(2*n))/den
    rad = z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den
    return max(0,mid-rad), min(1,mid+rad)

def quantile(values, q):
    if not values:
        return None
    s = sorted(values)
    i = q*(len(s)-1)
    return s[int(i)] + (i-int(i))*(s[math.ceil(i)]-s[int(i)])

def decode(r):
    resources = r['resources']
    if isinstance(resources, dict):
        resources = [resources[k] for k in RESOURCE_NAMES]
    if len(resources) != 3:
        raise ValueError('bad resource tuple')
    phase = r.get('phase', r.get('stage', 'unspecified'))
    scenario = r.get('scenario', r.get('condition', 'ordinary'))
    skill = r.get('skill','default')
    key = (phase, r.get('players',r.get('crew')), r['strategy'], scenario, str(skill), *resources)
    status = r['outcome']
    if status not in ('win','loss','incomplete','error','timeout'):
        raise ValueError(f'unknown outcome {status!r}')
    return key, status

def group(rows):
    groups = defaultdict(dict)
    for r in rows:
        key, status = decode(r)
        seed = (r['seed'], r.get('policySeed'))
        if seed in groups[key] and groups[key][seed] != r:
            raise ValueError(f'conflicting duplicate {key!r}, {seed!r}')
        groups[key][seed] = r
    return groups

FIELDS = ('phase','players','strategy','scenario','skill',*RESOURCE_NAMES)
def summaries(groups):
    output=[]
    for key, entries in sorted(groups.items()):
        rs=list(entries.values()); n=len(rs)
        tally=Counter(r['outcome'] for r in rs)
        w,l=tally['win'],tally['loss']; terminal=w+l
        turns=[r['turns'] for r in rs if r['outcome'] in ('win','loss') and isinstance(r.get('turns'),(int,float))]
        lo,hi=wilson(w,terminal)
        output.append(dict(zip(FIELDS,key)) | dict(n=n, terminal=terminal, wins=w, losses=l,
            incomplete=n-terminal, timeout=tally['timeout'], errors=tally['error'],
            win_rate=w/terminal if terminal else None, loss_rate=l/terminal if terminal else None,
            wilson_low=lo,wilson_high=hi, all_attempts_lower=w/n,all_attempts_upper=(n-l)/n,
            turns_mean=statistics.mean(turns) if turns else None,
            turns_p10=quantile(turns,.1),turns_median=quantile(turns,.5),turns_p90=quantile(turns,.9)))
    return output

def flattened(d, prefix=''):
    for key, value in d.items():
        name = prefix+key
        if isinstance(value, dict):
            yield from flattened(value,name+'.')
        else:
            yield name, value

def detail(groups):
    metrics=[]; causes=[]
    for key, entries in sorted(groups.items()):
        labels=dict(zip(FIELDS,key)); bins=defaultdict(list); counts=Counter()
        for r in entries.values():
            status=r['outcome']; counts[status, str(r.get('cause') or 'not recorded')]+=1
            for k,v in flattened({'elapsedMs':r.get('elapsedMs'),'actions':r.get('actions'), **(r.get('metrics') or {})}):
                if type(v) in (float,int) and math.isfinite(v):
                    bins[k,status].append(v)
        for (k,status),v in sorted(bins.items()):
            metrics.append(labels | dict(metric=k,outcome=status,n=len(v),mean=statistics.mean(v),
                p10=quantile(v,.1),median=quantile(v,.5),p90=quantile(v,.9),total=sum(v)))
        causes.extend(labels | dict(outcome=o,cause=c,n=n) for (o,c),n in sorted(counts.items()))
    return metrics, causes

def paired(groups):
    # Compare one resource at a time; missing/nonterminal pairs are explicit.
    buckets=defaultdict(list)
    for key, entries in groups.items():
        for axis in range(3):
            i=5+axis; buckets[(axis,key[:i]+key[i+1:])].append((key,entries))
    out=[]
    for (axis, _), cells in sorted(buckets.items()):
        cells.sort()
        for i,(a,ar) in enumerate(cells):
            for b,br in cells[i+1:]:
                seeds=ar.keys() & br.keys()
                p=Counter((ar[s]['outcome'],br[s]['outcome']) for s in seeds)
                n=sum(p[x,y] for x in ('win','loss') for y in ('win','loss'))
                gain=p['loss','win']; drop=p['win','loss']
                out.append(dict(zip(FIELDS,a)) | dict(axis=RESOURCE_NAMES[axis],higher=b[5+axis],
                    matched=len(seeds),terminal_pairs=n,nonterminal_pairs=len(seeds)-n,
                    gain=gain, drop=drop,delta=(gain-drop)/n if n else None))
    return out

def frontier(summary, minimum):
    """Dominance only within a stratum and among qualified observed cells."""
    out=[]
    buckets=defaultdict(list)
    for row in summary:
        buckets[tuple(row[k] for k in FIELDS[:5])].append(row)
    for rows in buckets.values():
        for target in TARGETS:
            good=[r for r in rows if r['terminal']>=minimum and r['win_rate']>=target]
            for r in good:
                stock=tuple(r[k] for k in RESOURCE_NAMES)
                if any(tuple(q[k] for k in RESOURCE_NAMES)!=stock and
                       all(q[k]<=r[k] for k in RESOURCE_NAMES) for q in good):
                    continue
                out.append(r | {'target':target,'qualified_using_point_estimate':True,
                                'target_supported_at_95pct': r['wilson_low']>=target,
                                'target_supported_without_excluding_incomplete':r['all_attempts_lower']>=target})
    return out

def write_csv(path, rows):
    fields=list(dict.fromkeys(k for r in rows for k in r)) or list(FIELDS)
    with path.open('w',newline='',encoding='utf-8') as f:
        writer=csv.DictWriter(f, fieldnames=fields);writer.writeheader();writer.writerows(rows)

def chart(folder, summary):
    groups=defaultdict(list)
    for r in summary:
        groups[tuple(r[k] for k in FIELDS[:5])].append(r)
    for i,(labels,rows) in enumerate(sorted(groups.items())):
        rows.sort(key=lambda r: tuple(r[k] for k in RESOURCE_NAMES))
        title=escape('POST-23 · '+' / '.join(map(str,labels)))
        width=740; height=77+len(rows)*24
        parts=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" font-family="system-ui" font-size="12">',
               f'<rect width="{width}" height="{height}" fill="white"/><text x="12" y="22">{title}</text>']
        for target in (0,.2,.35,.5,.7,.85,1):
            x=160+target*510
            parts.extend([f'<line x1="{x}" y1="50" x2="{x}" y2="{height-18}" stroke="#ddd"/>',
                          f'<text x="{x-9}" y="42">{target:.0%}</text>'])
        for j,r in enumerate(rows):
            y=65+j*24; label='/'.join(str(r[k]) for k in RESOURCE_NAMES)
            parts.append(f'<text x="10" y="{y+4}">{label} ({r["terminal"]}/{r["n"]})</text>')
            x=lambda p: round(160+510*p,2)
            if r['terminal']:
                parts.extend([f'<line x1="{x(r["wilson_low"])}" y1="{y}" x2="{x(r["wilson_high"])}" y2="{y}" stroke="#126279" stroke-width="2"/>',
                              f'<circle cx="{x(r["win_rate"])}" cy="{y}" r="4" fill="#126279"/>'])
        (folder/f'vittorie-{i:03}.svg').write_text(''.join(parts)+'</svg>',encoding='utf-8')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path, nargs='+')
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--minimum',type=int,default=385)
    ns=parser.parse_args()
    def rows():
        for path in ns.inputs:
            with path.open(encoding='utf-8') as f:
                for line,n in zip(f,range(1,10**12)):
                    if line.strip():
                        try: yield json.loads(line)
                        except json.JSONDecodeError as ex: raise ValueError(f'{path}:{n}: {ex}') from ex
    gs=group(rows()); sm=summaries(gs); metrics, causes=detail(gs)
    ns.out.mkdir(parents=True,exist_ok=True)
    for name,data in [('riepilogo',sm),('risorse-accoppiate',paired(gs)),('pareto',frontier(sm,ns.minimum)),
                      ('metriche',metrics),('cause',causes)]:
        write_csv(ns.out/f'{name}.csv',data)
    chart(ns.out,sm)
    print(f'{sum(r["n"] for r in sm)} attempts; {sum(r["terminal"] for r in sm)} terminal; {len(sm)} strata')

if __name__=='__main__':
    main()
