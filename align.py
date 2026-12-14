#!/usr/bin/env python3
"""align.py RECORDING SONG GUESS_S [WINDOW_S] -- find where the song starts inside the screen recording's audio
(music + sound effects), by cross-correlating loudness envelopes. Prints the offset in seconds."""
import sys, subprocess, numpy as np
rec, song, guess = sys.argv[1], sys.argv[2], float(sys.argv[3]); win = float(sys.argv[4]) if len(sys.argv) > 4 else 12
SR = 4000
def pcm(path, ss, dur):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(max(0, ss)), '-t', str(dur), '-i', path, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768
def env(x, hop=20):                      # 200 Hz loudness envelope, onset-weighted
    n = len(x) // hop; e = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-9)
    d = np.maximum(0, np.diff(np.log(e), prepend=np.log(e[0]))); return d - d.mean()
s = env(pcm(song, 0, 40)); r0 = guess - win
r = env(pcm(rec, r0, 40 + 2 * win))
c = np.correlate(r, s, 'valid'); k = int(np.argmax(c)); fr = 200
print(f"{r0 + k / fr:.3f}  (peak {c[k] / (np.sqrt((s * s).sum() * (r[k:k + len(s)] ** 2).sum()) + 1e-9):.2f})")
