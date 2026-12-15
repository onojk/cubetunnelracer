# Cube Tunnel Racer icon artwork, built from Jonathan's art tiles (atlas.jpg, 64x64 grid of 64-px tiles).
# Three options side by side in icon_options.png:  A tunnel vortex  ·  B ship in the tunnel  ·  C tunnel + CTR
import json, math, os, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
os.chdir(os.path.expanduser('~/cubetunnelracer'))
meta = json.load(open('atlas.json')); G = meta['grid']; N = meta['tiles']
A = Image.open('atlas.jpg').convert('RGB'); T = A.width // G
rnd = random.Random(7)
def tile(k): k %= N; return A.crop(((k % G) * T, (k // G) * T, (k % G + 1) * T, (k // G + 1) * T))
# pick colourful tiles (high saturation) for the tunnel
cands = []
for k in rnd.sample(range(N), 600):
    t = tile(k).convert('HSV').resize((8, 8)); s = sum(p[1] for p in t.getdata()) / 64; v = sum(p[2] for p in t.getdata()) / 64
    cands.append((s * 0.7 + v * 0.3, k))
cands.sort(reverse=True); POOL = [k for _, k in cands[:160]]
S = 1024
def glow(img, r, gain=1.0):
    g = img.filter(ImageFilter.GaussianBlur(r))
    return Image.eval(g, lambda x: min(255, int(x * gain)))
def tunnel(dark=1.0, twist=7, rings=11):
    im = Image.new('RGB', (S, S), (4, 3, 10))
    for r in range(rings):                      # outermost first, each ring smaller and twisted
        sc = 0.80 ** r; side = S * 1.25 * sc; n = 7; ts = side / n
        ring = Image.new('RGBA', (int(side) + 2, int(side) + 2), (0, 0, 0, 0))
        shade = max(0.18, (1 - r / rings) ** 0.9) * dark
        for i in range(n):
            for j in range(n):
                if 0 < i < n - 1 and 0 < j < n - 1: continue          # frame only
                t = tile(POOL[(r * 31 + i * 7 + j * 13) % len(POOL)]).resize((int(ts) + 2, int(ts) + 2), Image.LANCZOS)
                t = Image.eval(t, lambda x, sh=shade: int(x * sh))
                ring.paste(t, (int(i * ts), int(j * ts)))
        # neon edge on the inner rim
        d = ImageDraw.Draw(ring); w = max(2, int(ts * 0.06))
        d.rectangle([ts, ts, side - ts, side - ts], outline=(61, 255, 210, int(255 * min(1, 0.35 + r / rings))), width=w)
        ring = ring.rotate(r * twist, resample=Image.BICUBIC, expand=True)
        im.paste(ring, ((S - ring.width) // 2, (S - ring.height) // 2), ring)
    # light at the end of the tunnel + overall neon bloom
    core = Image.new('RGB', (S, S)); ImageDraw.Draw(core).ellipse([S/2 - 70, S/2 - 70, S/2 + 70, S/2 + 70], fill=(170, 255, 240))
    im = ImageChops.add(im, glow(core, 60, 1.6)); im = ImageChops.add(im, glow(core, 16))
    im = ImageChops.add(im, Image.eval(glow(im, 18), lambda x: int(x * 0.35)))
    return im
def ship(im):
    # the player's ship seen from behind: a cross of art cubes with white edges, orange afterburner
    cs = 92; cx, cy = S // 2, int(S * 0.68)
    cells = [(0, -2), (0, -1), (0, 0), (-1, 0), (1, 0), (-2, 0.35), (2, 0.35), (0, 1)]
    fl = Image.new('RGB', (S, S)); d = ImageDraw.Draw(fl)
    d.ellipse([cx - 90, cy + 120, cx + 90, cy + 330], fill=(255, 120, 20)); d.ellipse([cx - 45, cy + 130, cx + 45, cy + 250], fill=(255, 235, 170))
    im = ImageChops.add(im, glow(fl, 40, 1.3))
    for k, (x, y) in enumerate(cells):
        t = tile(POOL[(k * 17 + 3) % len(POOL)]).resize((cs, cs), Image.LANCZOS)
        x0, y0 = int(cx + x * cs - cs / 2), int(cy + y * cs - cs / 2)
        im.paste(t, (x0, y0)); ImageDraw.Draw(im).rectangle([x0, y0, x0 + cs - 1, y0 + cs - 1], outline=(240, 255, 250), width=5)
    edge = Image.new('RGB', (S, S)); d = ImageDraw.Draw(edge)
    for x, y in cells:
        x0, y0 = int(cx + x * cs - cs / 2), int(cy + y * cs - cs / 2); d.rectangle([x0, y0, x0 + cs, y0 + cs], outline=(61, 255, 210), width=10)
    return ImageChops.add(im, glow(edge, 14, 1.2))
def ctr(im):
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', 300)
    txt = Image.new('RGB', (S, S)); ImageDraw.Draw(txt).text((S / 2, S * 0.5), 'CTR', font=f, anchor='mm', fill=(61, 255, 210))
    dark = Image.new('L', (S, S), 0); ImageDraw.Draw(dark).rounded_rectangle([140, 350, S - 140, S - 350], 40, fill=150)
    im = Image.composite(Image.new('RGB', (S, S), (4, 3, 10)), im, dark.filter(ImageFilter.GaussianBlur(30)))
    im = ImageChops.add(im, glow(txt, 30, 1.5)); im = ImageChops.add(im, glow(txt, 8))
    ImageDraw.Draw(im).text((S / 2, S * 0.5), 'CTR', font=f, anchor='mm', fill=(255, 255, 255))
    return im
opts = {'A': tunnel(), 'B': ship(tunnel(dark=0.8)), 'C': ctr(tunnel())}
os.makedirs('android/icon_art', exist_ok=True)
for k, im in opts.items(): im.save(f'android/icon_art/icon_{k}.png')
# preview sheet: each option at Play size, plus how it reads masked to a round launcher icon at phone size
sheet = Image.new('RGB', (3 * 540 + 20, 540 + 200), (20, 18, 30)); d = ImageDraw.Draw(sheet)
fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34)
for i, (k, im) in enumerate(opts.items()):
    x = 20 + i * 540; sheet.paste(im.resize((512, 512), Image.LANCZOS), (x, 20)); d.text((x + 10, 30), k, font=fs, fill=(255, 255, 255))
    small = im.resize((144, 144), Image.LANCZOS); m = Image.new('L', (144, 144), 0); ImageDraw.Draw(m).ellipse([0, 0, 143, 143], fill=255)
    sheet.paste(small, (x + 60, 560), m); sheet.paste(im.resize((96, 96), Image.LANCZOS), (x + 260, 584))
    d.text((x + 380, 610), 'phone\nsize', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 22), fill=(200, 200, 210))
sheet.save('android/icon_art/icon_options.png'); print('ok')
