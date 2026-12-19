"""POST-25: analyze paired campaigns; no third-party packages."""
import argparse
import collections as C
import csv
import gzip
import html
import itertools as I
import json
import math
from pathlib import Path

TARGETS = (.20, .35, .50, .70, .85)
STATES = ('win', 'loss', 'incomplete', 'error')
POLICIES = ('random', 'prudent', 'exploratory', 'investigative', 'adaptive', 'esperta')
STOCK = ('fuel', 'materials', 'medical')

def wilson(x, n):
    if not n:
        return (0., 1.)
    z = 1.959963984540054
    p = x/n
    d = 1 + z*z/n
    q = z * math.sqrt(p*(1-p)/n + z*z/(4*n*n))
    return max(0., (p+z*z/(2*n)-q)/d), min(1., (p+z*z/(2*n)+q)/d)

def key(row):
    return (row['crew'], row['strategy'], row.get('skill','medium'),
            row.get('condition','ordinary'), *(row['resources'][k] for k in STOCK))

def records(paths):
    ids, seen, world = set(), set(), {}
    for path in paths:
        f = gzip.open if str(path).endswith('.gz') else open
        with f(path, 'rt', encoding='utf-8') as stream:
            for line in stream:
                if not line.strip():
                    continue
                row = json.loads(line)
                phase, seed, outcome = (row[k] for k in ('phase','seed','outcome'))
                k = key(row)
                unit = (k[0], seed)
                identity = (phase, k, seed)
                if (phase not in ('pilot','explore','refine','confirm')
                    or outcome not in STATES or row['id'] in ids
                    or identity in seen or world.get(unit, phase) != phase):
                    raise ValueError(f'Esito/campione non valido o duplicato: {row["id"]}')
                if k[0] not in range(3,7) or k[1] not in POLICIES:
                    raise ValueError(f'Equipaggio o strategia sconosciuti: {row["id"]}')
                ids.add(row['id'])
                seen.add(identity)
                world[unit] = phase
                yield row

def cell_rows(rows):
    groups = C.defaultdict(list)
    for r in rows:
        groups[(r['phase'], *key(r))].append(r)
    result = []
    for (phase, crew, strategy, skill, condition, *stock), rr in sorted(groups.items()):
        c = C.Counter(r['outcome'] for r in rr)
        n = len(rr)
        concluded = c['win']+c['loss']
        unresolved = n-concluded
        lo, hi = wilson(c['win'], concluded)
        result.append(dict(phase=phase, crew=crew, strategy=strategy, skill=skill,
            condition=condition, **dict(zip(STOCK,stock)), n=n,
            **{s:c[s] for s in STATES}, attempted_win=c['win']/n,
            resolved_win=c['win']/concluded if concluded else None,
            complete_wilson_low=lo if concluded else None,
            complete_wilson_high=hi if concluded else None,
            unresolved_min=c['win']/n, unresolved_max=(c['win']+unresolved)/n,
            conservative95_low=wilson(c['win'],n)[0],
            optimistic95_high=wilson(c['win']+unresolved,n)[1]))
    return result

def pair_rows(rows):
    groups = C.defaultdict(dict)
    for r in rows:
        crew,strategy,skill,condition,*stock = key(r)
        groups[(r['phase'],crew,skill,condition,*stock)][(strategy,r['seed'])] = r['outcome']
    result = []
    for (phase,crew,skill,condition,*stock), lookup in sorted(groups.items()):
        for a,b in I.combinations(POLICIES,2):
            c = C.Counter((lookup[a,s], lookup[b,s]) for x,s in lookup if x==a and (b,s) in lookup)
            n = sum(c.values())
            if not n:
                continue
            only_a,only_b = c['win','loss'],c['loss','win']
            complete = sum(c[x,y] for x in ('win','loss') for y in ('win','loss'))
            discord = only_a+only_b
            if discord and discord < 1000:
                p = min(1., 2*sum(math.comb(discord,i)/(2**discord) for i in range(min(only_a,only_b)+1)))
            else:
                p = 1. if not discord else None
            result.append(dict(phase=phase,crew=crew,skill=skill,condition=condition,**dict(zip(STOCK,stock)),
                strategy_a=a,strategy_b=b,paired=n,both_terminal=complete,
                only_a=only_a,only_b=only_b,inconclusive=n-complete,
                paired_complete_delta=(only_b-only_a)/complete if complete else None,
                mcnemar_exact_descriptive=p))
    return result

def pareto(cells):
    def stock(c): return tuple(c[k] for k in STOCK)
    return [c for c in cells if not any(
        stock(d)!=stock(c) and all(x<=y for x,y in zip(stock(d),stock(c))) for d in cells)]

def thresholds(cells):
    groups = C.defaultdict(list)
    for c in cells:
        if c['phase']=='confirm':
            groups[(c['crew'],c['strategy'],c['skill'],c['condition'])].append(c)
    out=[]
    for (crew,strategy,skill,condition), group in sorted(groups.items()):
        for target in TARGETS:
            eligible = [c for c in group if c['conservative95_low'] >= target]
            unresolved = [c for c in group if c['optimistic95_high'] >= target]
            for c in pareto(eligible) or [{}]:
                out.append(dict(crew=crew,strategy=strategy,skill=skill,condition=condition,
                    target=target, status=('supported_among_tested' if c else
                    'not_demonstrated' if unresolved else 'below_in_all_confirmed_cells'),
                    cells_tested=len(group), **{k:c.get(k) for k in (*STOCK,'n','attempted_win','conservative95_low')},
                    best_optimistic95_upper=max(d['optimistic95_high'] for d in group)))
    return out

def proposals(cells):
    out=[]
    for crew in range(3,7):
        group = [c for c in cells if c['crew']==crew and c['phase'] in ('explore','refine')
                 and c['strategy']=='esperta' and c['skill']=='medium' and c['condition']=='ordinary']
        if not group:
            continue
        def s(c): return tuple(c[k] for k in STOCK)
        best = max(group,key=lambda c:(c['conservative95_low'], c['attempted_win'],c['n'],s(c)))
        near = max(group,key=lambda c:(c['optimistic95_high'],c['conservative95_low'],c['n'],s(c)))
        targets=[s(best),s(near),(100,100,100)]
        for t in TARGETS:
            matches=pareto([c for c in group if c['attempted_win']>=t])
            if matches:
                targets.append(s(max(matches,key=lambda c:(c['conservative95_low'],c['n'],s(c)))))
        for config in dict.fromkeys(targets):
            for policy in ('esperta','adaptive','prudent'):
                out.append(dict(crew=crew,strategy=policy,skill='medium',condition='ordinary',
                                resources=dict(zip(STOCK,config))))
    return out

def write_csv(path, rows):
    if not rows:
        path.write_text('',encoding='utf-8')
        return
    with path.open('w',newline='',encoding='utf-8') as f:
        writer=csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

def plot(path, cells, selector):
    selected = [c for c in cells if c['phase']==selector]
    if not selected: return
    selected.sort(key=lambda c:(c['crew'],c['strategy'],*(c[k] for k in STOCK)))
    w=980
    parts=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{100+28*len(selected)}">',
        '<title>Vittorie e margine degli esiti non risolti</title>',
        f'<rect width="100%" height="100%" fill="white"/><text x="15" y="25" font-size="18">POST-25 · {selector} · vittorie per configurazione</text>',
        '<text x="15" y="49" font-size="14">Punto: vittorie / tentativi. Linea: minimo–massimo se tutti gli esiti aperti fossero persi o vinti.</text>']
    for i,c in enumerate(selected):
        y=86+28*i
        label=f'{c["crew"]} · {c["strategy"]} · '+ '/'.join(str(c[k]) for k in STOCK)+f' · n={c["n"]}'
        lo,hi=(350+590*c[k] for k in ('unresolved_min','unresolved_max'))
        parts += [f'<text x="15" y="{y+4}" font-size="13">{html.escape(label)}</text>',
                  f'<path d="M350 {y}h590" stroke="#e1e5eb"/>',
                  f'<path d="M{lo} {y}H{hi}" stroke="#0f6198" stroke-width="4"/>',
                  f'<circle cx="{lo}" cy="{y}" r="5" fill="#132f47"/>',
                  f'<text x="{lo+7}" y="{y+12}" font-size="11">{c["attempted_win"]:.1%}</text>']
    path.write_text('\n'.join(parts+['</svg>']),encoding='utf-8')

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs',type=Path,nargs='+')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--proposal',type=Path)
    opt = parser.parse_args()
    rows=list(records(opt.inputs))
    if not rows: raise ValueError('Nessuna campagna nei file indicati')
    opt.out.mkdir(exist_ok=True,parents=True)
    cells=cell_rows(rows)
    write_csv(opt.out/'celle.csv',cells)
    write_csv(opt.out/'confronti-accoppiati.csv',pair_rows(rows))
    write_csv(opt.out/'soglie.csv',thresholds(cells))
    causes=C.Counter((r['phase'],*key(r),r['outcome'],r.get('cause') or 'non disponibile') for r in rows)
    write_csv(opt.out/'cause.csv',[dict(phase=p,crew=n,strategy=s,skill=k,condition=t,
        fuel=f,materials=m,medical=h,outcome=o,cause=c,n=x)
        for (p,n,s,k,t,f,m,h,o,c),x in sorted(causes.items())])
    if opt.proposal:
        opt.proposal.parent.mkdir(exist_ok=True,parents=True)
        opt.proposal.write_text(json.dumps(proposals(cells),indent=2)+'\n',encoding='utf-8')
    plot(opt.out/'conferma.svg',cells,'confirm')
    plot(opt.out/'esplorazione-esperta.svg',[c for c in cells if c['strategy']=='esperta'],'explore')
    summary = dict(attempts=len(rows), phase={p:dict(C.Counter(r['outcome'] for r in rows if r['phase']==p))
                   for p in sorted({r['phase'] for r in rows})})
    (opt.out/'totali.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')

if __name__ == '__main__':
    main()
