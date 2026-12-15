#!/usr/bin/env python3
"""Build the game's assets from Jonathan's library:
   atlas.jpg/atlas.json  <- ~/cubebots/build/atlas.png (8192 -> 4096, same 64x64 tile grid)
   music -> ~/radio/music (symlink) and songs.json (every mp3, URL-safe paths)"""
import os, json, urllib.parse
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.expanduser('~/cubebots/build/atlas.png')
meta = json.load(open(os.path.splitext(SRC)[0] + '.json'))
if not os.path.exists(os.path.join(HERE, 'atlas.jpg')):
    im = Image.open(SRC).convert('RGB').resize((4096, 4096), Image.LANCZOS)
    im.save(os.path.join(HERE, 'atlas.jpg'), quality=88)
json.dump({'grid': meta['grid'], 'tiles': meta['cubes'] * 6}, open(os.path.join(HERE, 'atlas.json'), 'w'))
MUS = os.path.expanduser('~/radio/music')
link = os.path.join(HERE, 'music')
if not os.path.islink(link): os.symlink(MUS, link)
scan = {}
try: scan = json.load(open(os.path.join(HERE, 'vocal_scan.json')))
except Exception: pass
songs = []
for album in sorted(os.listdir(MUS)):
    d = os.path.join(MUS, album)
    if not os.path.isdir(d): continue
    for f in sorted(os.listdir(d)):
        if f.lower().endswith(('.mp3', '.wav', '.ogg', '.flac', '.m4a')):
            title = os.path.splitext(f)[0]
            if len(title) > 5 and title[:2].isdigit() and title[2:5] == ' - ': title = title[5:]
            songs.append({'album': album, 'title': title, 'inst': (scan.get(album) or {}).get('instrumental'),
                          'path': 'music/' + urllib.parse.quote(album) + '/' + urllib.parse.quote(f)})
# real names (DistroKid titles, named math-music takes) from name_songs.py, kept across rescans
try:
    names = json.load(open(os.path.join(HERE, 'song_names.json')))
    for s in songs: s.update(names.get(s['album'] + '|' + s['title'], {}))
except FileNotFoundError: pass
json.dump(songs, open(os.path.join(HERE, 'songs.json'), 'w'))
print(f"atlas ok ({meta['cubes'] * 6} tiles), {len(songs)} songs, {sum(1 for x in songs if x['inst'])} instrumental")
