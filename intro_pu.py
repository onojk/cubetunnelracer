#!/usr/bin/env python3
"""intro.py ATLAS.jpg OUT.mp4 -- 'CUBE TUNNEL RACER' intro: art cubes fly in from deep space, lock into the title,
shimmer, subtitle fades in, then the letters blow out toward the camera. 1920x1080 @ 60 fps, ~5.6 s."""
import sys, subprocess, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
ATLAS, OUT = sys.argv[1], sys.argv[2]
W, H, FPS, DUR = 1920, 1080, 60, 5.6
random.seed(7); np.random.seed(7)
atlas = Image.open(ATLAS).convert('RGB'); G = 64; T = atlas.width // G
tiles = [atlas.crop(((k % G) * T, (k // G) * T, (k % G + 1) * T, (k // G + 1) * T)) for k in random.sample(range(G * G), 600)]
FONT5x7 = {
 'C': ['01110','10001','10000','10000','10000','10001','01110'], 'U': ['10001','10001','10001','10001','10001','10001','01110'],
 'B': ['11110','10001','10001','11110','10001','10001','11110'], 'E': ['11111','10000','10000','11110','10000','10000','11111'],
 'T': ['11111','00100','00100','00100','00100','00100','00100'], 'N': ['10001','11001','10101','10011','10001','10001','10001'],
 'L': ['10000','10000','10000','10000','10000','10000','11111'], 'R': ['11110','10001','10001','11110','10100','10010','10001'],
 'A': ['01110','10001','10001','11111','10001','10001','10001'], ' ': ['00000'] * 7}
lines = ['CUBE TUNNEL', 'RACER']
CS = 25                                    # cube size in pixels
cells = []
for li, text in enumerate(lines):
    cols = len(text) * 6 - 1
    x0 = (W - cols * CS) // 2; y0 = 250 + li * 9 * CS
    for ci, ch in enumerate(text):
        for r, row in enumerate(FONT5x7[ch]):
            for c, bit in enumerate(row):
                if bit == '1': cells.append((x0 + (ci * 6 + c) * CS, y0 + r * CS))
N = len(cells)
cub = []
for k, (tx, ty) in enumerate(cells):
    ang = random.uniform(0, 2 * math.pi)
    cub.append(dict(tx=tx, ty=ty, sx=W / 2 + math.cos(ang) * random.uniform(200, 1400), sy=H / 2 + math.sin(ang) * random.uniform(150, 900),
                    z0=random.uniform(8, 18), delay=(tx / W) * 0.9 + random.uniform(0, 0.35), tile=tiles[k % len(tiles)],
                    spin=random.uniform(2, 6) * random.choice([-1, 1]), ex=random.uniform(-1, 1), ey=random.uniform(-1, 1)))
stars = [dict(x=random.uniform(-1, 1), y=random.uniform(-1, 1), z=random.uniform(0.2, 1), tile=random.choice(tiles)) for _ in range(140)]
bg = Image.new('RGB', (W, H)); bgd = np.zeros((H, W, 3), np.float32)
yy, xx = np.mgrid[0:H, 0:W]; rr = np.hypot((xx - W / 2) / W, (yy - H / 2) / H)
bgd[..., 0] = 26 * (1 - rr); bgd[..., 1] = 12 * (1 - rr); bgd[..., 2] = 44 * (1 - rr)
bg = Image.fromarray(np.clip(bgd, 0, 255).astype(np.uint8))
fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 46)
ease = lambda u: 1 - (1 - u) ** 3
proc = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
                         '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', OUT], stdin=subprocess.PIPE)
sized = {}
def tile_img(t, w, h):
    key = (id(t), w, h)
    if key not in sized:
        im = t.resize((max(1, w), max(1, h)), Image.BILINEAR)
        d = ImageDraw.Draw(im); d.rectangle([0, 0, im.width - 1, im.height - 1], outline=(255, 255, 255) if w > 6 else None)
        sized[key] = im
    return sized[key]
for f in range(int(DUR * FPS)):
    t = f / FPS
    fr = bg.copy()
    # deep-space drift of loose art cubes
    for s in stars:
        z = (s['z'] - t * 0.18) % 1 + 0.05
        px, py = W / 2 + s['x'] * W * 0.5 / z, H / 2 + s['y'] * H * 0.5 / z
        sz = int(6 / z)
        if 0 < px < W and 0 < py < H and sz > 1:
            fr.paste(tile_img(s['tile'], sz, sz).point(lambda v: v * 0.5), (int(px), int(py)))
    explode = max(0.0, (t - 4.45) / 1.0)
    for c in cub:
        u = min(1.0, max(0.0, (t - c['delay']) / 1.35)); e = ease(u)
        if u <= 0: continue
        z = c['z0'] * (1 - e) + 1.0
        x = c['sx'] + (c['tx'] - c['sx']) * e; y = c['sy'] + (c['ty'] - c['sy']) * e
        x = W / 2 + (x - W / 2) / z ** 0.35; y = H / 2 + (y - H / 2) / z ** 0.35
        sz = CS / z ** 0.6
        wsc = abs(math.cos(c['spin'] * (1 - e) * 2.2)) if e < 1 else 1.0          # fake spin: tile turns edge-on
        if explode > 0:                                                         # blow out toward the camera
            k = explode ** 1.6
            x += (x - W / 2) * k * 2.2 + c['ex'] * 300 * k; y += (y - H / 2) * k * 2.2 + c['ey'] * 300 * k; sz *= 1 + 7 * k
        w_ = int(sz * wsc - 1); h_ = int(sz - 1)
        if w_ < 1 or h_ < 1 or x < -sz or x > W or y < -sz or y > H: continue
        im = tile_img(c['tile'], w_, h_)
        if 2.0 < t < 4.5:                                                       # shimmer wave sweeping across the letters
            wv = math.exp(-((c['tx'] / W - (t - 2.0) / 1.6) * 7) ** 2)
            if wv > 0.05: im = Image.blend(im, Image.new('RGB', im.size, (255, 255, 240)), min(0.75, wv * 0.75))
        fr.paste(im, (int(x + (sz - w_) / 2), int(y)))
    # glow: blurred copy added on top
    small = fr.resize((W // 4, H // 4), Image.BILINEAR).filter(ImageFilter.GaussianBlur(6)).resize((W, H), Image.BILINEAR)
    arr = np.asarray(fr, np.float32) + np.asarray(small, np.float32) * 0.55
    if 2.4 < t < 4.6:                                                           # subtitle
        a = min(1, (t - 2.4) / 0.5) * min(1, (4.6 - t) / 0.25)
        txt = Image.new('RGB', (W, 80)); d = ImageDraw.Draw(txt)
        s_ = 'progress update  ·  December 14'; tw = d.textlength(s_, font=fb)
        d.text(((W - tw) / 2, 10), s_, font=fb, fill=(255, 224, 138))
        arr[760:840] += np.asarray(txt, np.float32) * a
    if explode > 0: arr += 255 * max(0, 1 - abs(explode - 0.55) / 0.35) * 0.8   # white flash at the break
    if t < 0.4: arr *= t / 0.4
    proc.stdin.write(np.clip(arr, 0, 255).astype(np.uint8).tobytes())
proc.stdin.close(); proc.wait()
print('wrote', OUT, f'{N} cubes')
