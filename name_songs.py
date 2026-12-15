#!/usr/bin/env python3
"""name_songs.py -- give the game library its real song names. Run from ~/cubetunnelracer; writes song_names.json
(album|title -> {album, title}) and applies it to songs.json. make_assets.py re-applies song_names.json on every rescan.
 1. DistroKid releases: real title + album from ~/musiclib-tools/data/dk_tracks.csv, matched by album + track number
    (restores the ':' and '/' that filenames can't hold).
 2. The never-released math-music takes (mathmusic1..23): new names from generic_names.py.
 3. The mathmusicNN folders of named singles: a real album name."""
import csv, json, os, re, sys, unicodedata, urllib.parse as U
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from generic_names import ALBUMS, SINGLES_ALBUM, ALBUM_RENAMES
HERE = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(HERE, 'songs.json')))
norm = lambda t: re.sub(r'[^a-z0-9]+', '', unicodedata.normalize('NFKD', t).lower())
dk, dkalb = {}, {}
for r in csv.DictReader(open(os.path.expanduser('~/musiclib-tools/data/dk_tracks.csv'), encoding='utf-8')):
    k = norm(r['album']); dk.setdefault(k, {})[int(r['track_no'] or 0)] = r['title']; dkalb[k] = r['album']
key = lambda s: s['album'] + '|' + s['title']
names, n_dk, n_gen, n_alb = {}, 0, 0, 0
# 1. DistroKid
for s in S:
    a = norm(s['album']); m = re.match(r'(\d+)\s*-\s*', U.unquote(os.path.basename(s['path'])))
    if a in dk and m and int(m.group(1)) in dk[a]:
        t, al = dk[a][int(m.group(1))], dkalb[a]
        if t != s['title'] or al != s['album']: names[key(s)] = {'album': al, 'title': t}; n_dk += 1
# 2. math-music takes, in natural order inside each folder
nat = lambda t: [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', t)]
groups = {}
for s in S:
    m = re.fullmatch(r'mathmusic(\d+)', s['album'])
    if not m: continue
    n = int(m.group(1))
    if n <= 8: groups.setdefault('golden', []).append(s)
    elif n <= 23:
        if n == 10 and 'Infinite Grid' in s['title']: groups.setdefault('mathmusic9', []).append(s)
        else: groups.setdefault(s['album'], []).append(s)
    else:
        names[key(s)] = {'album': ALBUM_RENAMES.get(s['album'], SINGLES_ALBUM), 'title': re.sub(r' \(1\)$', '', s['title'])}; n_alb += 1
used = set(s['title'] for s in S)
for g, lst in groups.items():
    album, titles = ALBUMS[g]
    lst.sort(key=lambda s: (nat(s['album']), nat(s['title'])))
    for i, s in enumerate(lst):
        t = titles[i] if i < len(titles) else f'{titles[i % len(titles)]} (Take {i // len(titles) + 1})'
        while t in used: t += ' II'
        used.add(t); names[key(s)] = {'album': album, 'title': t}; n_gen += 1
json.dump(names, open(os.path.join(HERE, 'song_names.json'), 'w'), indent=1, ensure_ascii=False)
for s in S:
    if key(s) in names: s.update(names[key(s)])
json.dump(S, open(os.path.join(HERE, 'songs.json'), 'w'))
print(f'{n_dk} DistroKid names restored, {n_gen} math-music takes named, {n_alb} singles given an album -> song_names.json')
