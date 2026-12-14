import json, sys
for f in sys.argv[1:]:
    L = json.load(open(f)); print('==', f.split('/')[-1], len(L) / 2, 's')
    def runs(key, fn=lambda v: v):
        out, cur, t0 = [], None, 0
        for e in L:
            v = fn(e[key])
            if v != cur:
                if cur not in (None, False, 0): out.append((cur, t0, e['t']))
                cur, t0 = v, e['t']
        if cur not in (None, False, 0): out.append((cur, t0, L[-1]['t']))
        return out
    print(' guns:', [(v, round(a), round(b)) for v, a, b in runs('ph') if v >= 2])
    print(' open:', [(round(a), round(b)) for v, a, b in runs('open')])
    print(' dark:', [(round(a), round(b)) for v, a, b in runs('dark')])
    print(' firing>=4 shots:', [(round(a), round(b)) for v, a, b in runs('shots', lambda v: v >= 4) if b - a >= 1.5])
    print(' boost:', [(round(a), round(b)) for v, a, b in runs('boost') if b - a >= 1.5])
    print(' pit:', [(round(a), round(b)) for v, a, b in runs('inPit')])
    print(' dead at:', next((e['t'] for e in L if e['dead']), None), ' best pos:', min(e['pos'] for e in L), ' score end:', L[-1]['score'])
