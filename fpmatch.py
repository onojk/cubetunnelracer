#!/usr/bin/env python3
"""fpmatch.py -- find the real names of the generically named songs in the game library.

Fingerprints every song in songs.json with fpcalc (chromaprint), then for each generic track
(mathmusic* folders, "Title (n)" names) looks for the same audio among the properly named
album tracks (the DistroKid releases). Also groups generic tracks that are the same audio.
Writes /tmp/sl/fpmatch.json and a readable /tmp/sl/fpmatch.txt. Read-only: renames nothing.
"""
import json, os, re, subprocess, sys, urllib.parse as U
from concurrent.futures import ProcessPoolExecutor
from collections import Counter, defaultdict

ROOT = os.path.expanduser('~/cubetunnelracer')
CACHE = os.path.expanduser('~/.cache/ctr-names/')+'fp_cache.json'
d = json.load(open(os.path.join(ROOT, 'songs.json')))
S = d if isinstance(d, list) else d['songs']

def fpath(s): return os.path.join(ROOT, U.unquote(s['path']))
def generic(s):
    return s.get('album', '').startswith('mathmusic') or bool(re.search(r'\(\d+\)$', s.get('title', '')))

def fp(p):
    try:
        out = subprocess.run(['nice', '-n', '19', 'fpcalc', '-raw', '-length', '90', p], capture_output=True, text=True, timeout=120).stdout
        m = re.search(r'FINGERPRINT=(.*)', out)
        return p, [int(x) for x in m.group(1).split(',')] if m else None
    except Exception:
        return p, None

cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
todo = [fpath(s) for s in S if fpath(s) not in cache and os.path.exists(fpath(s))]
print(f'{len(S)} songs, {len(todo)} to fingerprint', flush=True)
with ProcessPoolExecutor(max_workers=2) as ex:
    for k, (p, f) in enumerate(ex.map(fp, todo, chunksize=8)):
        cache[p] = f
        if k % 200 == 0:
            print(k, flush=True); json.dump(cache, open(CACHE, 'w'))
json.dump(cache, open(CACHE, 'w'))

# inverted index of fingerprint words (top 20 bits) -> songs, to find candidates fast
def words(f): return set(x >> 12 for x in f) if f else set()
W = {i: words(cache.get(fpath(s))) for i, s in enumerate(S)}
inv = defaultdict(set)
for i, w in W.items():
    for x in w: inv[x].add(i)

def sim(a, b):
    A, B = W[a], W[b]
    return len(A & B) / max(1, min(len(A), len(B)))

gen = [i for i, s in enumerate(S) if generic(s)]
res = []
for i in gen:
    c = Counter()
    for x in W[i]:
        if len(inv[x]) < 60: c.update(inv[x])
    best, bests, dup = None, 0, []
    for j, _ in c.most_common(40):
        if j == i: continue
        sc = sim(i, j)
        if generic(S[j]):
            if sc > 0.45: dup.append(j)
        elif sc > bests: best, bests = j, sc
    res.append({'i': i, 'album': S[i]['album'], 'title': S[i]['title'], 'match': best if bests > 0.35 else None,
                'score': round(bests, 3), 'match_title': S[best]['title'] if best is not None and bests > 0.35 else None,
                'match_album': S[best]['album'] if best is not None and bests > 0.35 else None, 'dups': dup})
json.dump(res, open(os.path.expanduser('~/.cache/ctr-names/')+'fpmatch.json', 'w'), indent=0)
with open(os.path.expanduser('~/.cache/ctr-names/')+'fpmatch.txt', 'w') as fo:
    for r in res:
        fo.write(f"{r['i']}|{r['album']}|{r['title']}|{r['score']}|{r['match_album'] or ''}|{r['match_title'] or ''}|dups={','.join(map(str, r['dups']))}\n")
print('matched', sum(1 for r in res if r['match'] is not None), 'of', len(res))
