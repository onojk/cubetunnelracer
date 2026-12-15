#!/usr/bin/env python3
"""dkcompare.py -- compare the game library's titles with the real DistroKid titles (dk_tracks.csv).
Matches albums by normalised name and tracks by their 'NN - ' track number. Read-only.
Writes ~/.cache/ctr-names/dkcompare.txt (differences) and dkmap.json (library index -> DistroKid title/album)."""
import csv, json, os, re, unicodedata, urllib.parse as U
from collections import defaultdict
ROOT = os.path.expanduser('~/cubetunnelracer'); OUT = os.path.expanduser('~/.cache/ctr-names/')
d = json.load(open(os.path.join(ROOT, 'songs.json'))); S = d if isinstance(d, list) else d['songs']

def fix(t):  # undo UTF-8 read as cp1252 ("â€™" -> "’")
    try: return t.encode('cp1252').decode('utf-8')
    except Exception: return t
def norm(t):
    t = unicodedata.normalize('NFKD', fix(t)).lower()
    return re.sub(r'[^a-z0-9]+', '', t)

dk = defaultdict(dict); dkalb = {}
for r in csv.DictReader(open(os.path.expanduser('~/musiclib-tools/data/dk_tracks.csv'), encoding='utf-8')):
    k = norm(r['album']); dk[k][int(r['track_no'] or 0)] = r['title']; dkalb[k] = r['album']
dktitles = {norm(t): (t, dkalb[a]) for a, m in dk.items() for t in m.values()}

diff, mp, nomatch_alb = [], {}, set()
for i, s in enumerate(S):
    a = norm(s.get('album', '')); b = U.unquote(os.path.basename(s.get('path', '')))
    m = re.match(r'(\d+)\s*-\s*', b); t = s.get('title', '')
    real, ralb = None, None
    if a in dk and m and int(m.group(1)) in dk[a]: real, ralb = dk[a][int(m.group(1))], dkalb[a]
    elif norm(t) in dktitles: real, ralb = dktitles[norm(t)]
    elif a not in dk: nomatch_alb.add(s.get('album', ''))
    if real:
        mp[i] = {'title': real, 'album': ralb}
        if real != t or ralb != s.get('album', ''): diff.append(f"{i}|{s.get('album','')} -> {ralb}|{t} -> {real}")
json.dump(mp, open(OUT + 'dkmap.json', 'w'))
open(OUT + 'dkcompare.txt', 'w').write('\n'.join(diff) + '\n\n## library albums with no DistroKid album:\n' + '\n'.join(sorted(nomatch_alb)))
print(len(S), 'songs;', len(mp), 'matched to DistroKid;', len(diff), 'differ;', len(nomatch_alb), 'albums not on DistroKid')
