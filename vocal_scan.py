#!/usr/bin/env python3
"""Tell instrumental albums from vocal ones: Demucs-separate two 20 s clips per album, measure the vocal share.
Writes vocal_scan.json as it goes (resumable). Run with ~/cubesing/.venv/bin/python."""
import os, sys, json, subprocess, time
import numpy as np, torch
from demucs.pretrained import get_model
from demucs.apply import apply_model
torch.set_num_threads(max(1, (os.cpu_count() or 4) - 2))
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'vocal_scan.json')
MUS = os.path.expanduser('~/radio/music'); SR = 44100
res = json.load(open(OUT)) if os.path.exists(OUT) else {}
model = get_model('htdemucs'); model.eval()
VI = model.sources.index('vocals')
def clip(path, at, dur=20):
    raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-ss', str(at), '-t', str(dur), '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy()
    return torch.from_numpy(x)
def dur_of(path):
    try: return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout)
    except Exception: return 0
albums = sorted(d for d in os.listdir(MUS) if os.path.isdir(os.path.join(MUS, d)))
t0 = time.time()
for n, al in enumerate(albums):
    if al in res: continue
    tracks = sorted(f for f in os.listdir(os.path.join(MUS, al)) if f.lower().endswith(('.mp3', '.wav', '.ogg', '.flac', '.m4a')))
    if not tracks: res[al] = {'tracks': 0, 'ratio': None}; continue
    picks = sorted({tracks[0], tracks[len(tracks) // 2]})
    ratios = []
    for f in picks:
        p = os.path.join(MUS, al, f); d = dur_of(p)
        x = clip(p, max(0, d * 0.4 - 10))
        if x.shape[1] < SR * 5: continue
        ref = x.mean(0); xn = (x - ref.mean()) / (ref.std() + 1e-8)
        with torch.no_grad():
            src = apply_model(model, xn[None], device='cpu', shifts=0, split=True, overlap=0.1, progress=False)[0]
        voc = src[VI].pow(2).mean().item(); tot = sum(src[i].pow(2).mean().item() for i in range(len(model.sources)))
        ratios.append(voc / (tot + 1e-9))
    r = max(ratios) if ratios else None
    res[al] = {'tracks': len(tracks), 'ratio': r, 'clips': [round(v, 3) for v in ratios], 'instrumental': (r is not None and r < 0.06)}
    json.dump(res, open(OUT, 'w'), indent=0)
    el = time.time() - t0
    print(f'[{n + 1}/{len(albums)}] {al}: vocal share {r if r is None else round(r, 3)} -> {"INSTRUMENTAL" if res[al]["instrumental"] else "vocals"}  ({el / 60:.1f} min)', flush=True)
print('done')
