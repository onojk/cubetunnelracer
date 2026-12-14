#!/usr/bin/env python3
"""teaser.py RECORDING OUT.mp4 [INTRO.mp4] [CLIPS.json]  (CLIPS.json: [[file, start, dur, overlay|null], ...]) -- cut a ~70 s YouTube teaser (16:9 1080p60) from a gameplay recording.
Clips crossfade (video + audio); title over the menu at the start, an end card at the finish."""
import sys, subprocess, os
REC, OUT = sys.argv[1], sys.argv[2]
MUSIC = None
INTRO = sys.argv[3] if len(sys.argv) > 3 else None
CLIPS = sys.argv[4] if len(sys.argv) > 4 else None
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FONT2 = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
X = 0.45  # crossfade seconds
clips = [  # (start s, duration s, overlay)
    (42.5, 3.8, 'title'),
    (52, 7, None), (64, 6, None), (90, 6, None), (106, 6, None), (136, 6, None),
    (142, 6, None), (170, 7, None), (198, 6, None), (222, 7, None), (240, 7.5, None),
    (120, 6.5, 'end'),
]
def esc(t): return t.replace(':', r'\:').replace("'", "’")
def text(t, size, y, font=FONT, start=0.25, color='white'):
    return (f"drawtext=fontfile={font}:text='{esc(t)}':fontsize={size}:fontcolor={color}:x=(w-text_w)/2:y={y}"
            f":shadowcolor=black@0.85:shadowx=3:shadowy=3:alpha='min(1,max(0,(t-{start})/0.4))'")
if CLIPS:
    import json
    J = json.load(open(CLIPS))
    MUSIC = J.get('music') if isinstance(J, dict) else None      # [song file, start s]: one continuous track under the gameplay
    clips = [(c[1], c[2], c[3], c[0]) for c in (J['clips'] if isinstance(J, dict) else J)]
else: clips = [c + (REC,) for c in clips]
if INTRO: clips = [(0, 5.6, 'intro', INTRO)] + [c for c in clips if c[2] != 'title']          # the intro replaces the menu title clip
args = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y']
for st, du, ov, src in clips:
    args += (['-i', src] if ov == 'intro' else ['-ss', str(st), '-t', str(du), '-i', src])
fc = []
for k, (st, du, ov, src) in enumerate(clips):
    crop = '' if ov == 'intro' else ('crop=1920:1080:0:60,' if '1200' in os.popen(f'ffprobe -v error -show_entries stream=height -of csv=p=0 "{src}"').read() else 'scale=1920:1080,')
    v = f"[{k}:v]{crop}setpts=PTS-STARTPTS,fps=60,settb=1/60,format=yuv420p"
    if ov is None:   # small work-in-progress bug, bottom left
        v += f",drawtext=fontfile={FONT}:text='CUBE TUNNEL RACER · work in progress':fontsize=26:fontcolor=white@0.55:x=36:y=h-60:shadowcolor=black@0.6:shadowx=2:shadowy=2"
    if ov == 'title':
        v += ',' + text('WORKING ON A NEW GAME', 92, '(h/2)-120') + ',' + text('teaser preview', 54, '(h/2)+10', FONT2, 0.8, '#ffe08a')
    if ov == 'end':   # blurred, darkened gameplay behind the end card
        v += ',gblur=sigma=28,eq=brightness=-0.22:saturation=1.25'
        v += ',' + text('CUBE TUNNEL RACER', 104, '(h/2)-150') + ',' + text('coming soon', 58, '(h/2)-10', FONT2, 0.6, '#ffe08a') \
             + ',' + text("every cube is Jonathan Kendall's art", 40, '(h/2)+90', FONT2, 1.1, '#cfe8ff')
    fc.append(v + f"[v{k}]")
    if not MUSIC: fc.append(f"[{k}:a]aresample=48000,asetpts=PTS-STARTPTS[a{k}]")
# chain crossfades
vprev, aprev, t = 'v0', 'a0', clips[0][1]
for k in range(1, len(clips)):
    off = t - X
    fc.append(f"[{vprev}][v{k}]xfade=transition=fade:duration={X}:offset={off:.3f}[vx{k}]")
    if not MUSIC: fc.append(f"[{aprev}][a{k}]acrossfade=d={X}[ax{k}]")
    vprev, aprev, t = f'vx{k}', f'ax{k}', off + clips[k][1]
if MUSIC:   # replace the clip-by-clip audio: intro sound design, then the song runs straight through under every cut
    mi = len(clips); args += ['-ss', str(MUSIC[1]), '-i', MUSIC[0]]
    d0 = (clips[0][1] - X) if clips[0][2] == 'intro' else 0
    fc.append(f"[{mi}:a]aresample=48000,afade=t=in:st=0:d=0.35,adelay={int(d0 * 1000)}|{int(d0 * 1000)}[mus]")
    if clips[0][2] == 'intro':
        fc.append(f"[0:a]aresample=48000,apad[ia];[ia][mus]amix=inputs=2:duration=longest:normalize=0,atrim=0:{t:.3f}[amix]")
    else: fc.append(f"[mus]atrim=0:{t:.3f}[amix]")
    aprev = 'amix'
fc.append(f"[{vprev}]fade=t=out:st={t - 1.0:.3f}:d=1.0[vout]")
fc.append(f"[{aprev}]afade=t=out:st={t - 1.2:.3f}:d=1.2,loudnorm=I=-14:TP=-1.5:LRA=11[aout]")
args += ['-filter_complex', ';'.join(fc), '-map', '[vout]', '-map', '[aout]',
         '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', OUT]
print(f'teaser length ~{t:.1f} s, {len(clips)} clips')
subprocess.run(args, check=True)
print('wrote', OUT)
