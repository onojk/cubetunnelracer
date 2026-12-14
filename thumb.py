#!/usr/bin/env python3
"""thumb.py VIDEO SECONDS OUT.jpg -- 1280x720 YouTube thumbnail: a gameplay frame, vignette, big title."""
import sys, subprocess
V, T, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
B = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
d = lambda txt, size, y, col, bw: (f"drawtext=fontfile={B}:text='{txt}':fontsize={size}:fontcolor={col}:x=(w-text_w)/2:y={y}"
                                   f":borderw={bw}:bordercolor=black@0.9:shadowcolor=black:shadowx=6:shadowy=6")
vf = ','.join(['scale=1280:720', 'eq=saturation=1.35:contrast=1.12', 'vignette=PI/4',
               'drawbox=x=0:y=470:w=1280:h=250:color=black@0.45:t=fill',
               d('CUBE TUNNEL', 118, 478, 'white', 6), d('RACER', 118, 590, '#ffe08a', 6),
               "drawbox=x=40:y=40:w=360:h=74:color=#ff3fa4@0.92:t=fill",
               f"drawtext=fontfile={B}:text='NEW GAME':fontsize=54:fontcolor=white:x=62:y=50"])
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', T, '-i', V, '-frames:v', '1', '-vf', vf, '-q:v', '2', OUT], check=True)
print('wrote', OUT)
