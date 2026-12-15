# Launcher + Play Store icons from Jonathan's art: a 3x3 block of atlas tiles with a neon CTR badge
import json, os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont
os.chdir(os.path.dirname(os.path.abspath(__file__)))
A = Image.open('../atlas.jpg').convert('RGB'); meta = json.load(open('../atlas.json'))
n = meta.get('cols') or meta.get('n') or int(meta.get('tiles', 64) ** 0.5); t = A.width // n
tiles = [A.crop(((k % n) * t, (k // n) * t, (k % n + 1) * t, (k // n + 1) * t)) for k in (3, 11, 27, 40, 5, 19, 33, 48, 52)]
def icon(S):
    im = Image.new('RGB', (S, S)); c = S // 3
    for i, tl in enumerate(tiles): im.paste(tl.resize((c + 1, c + 1)), ((i % 3) * c, (i // 3) * c))
    ov = Image.new('RGBA', (S, S), (5, 4, 11, 120)); im = Image.alpha_composite(im.convert('RGBA'), ov)
    try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', int(S * 0.27))
    except OSError: f = ImageFont.load_default()
    glow = Image.new('RGBA', (S, S)); d = ImageDraw.Draw(glow)
    d.text((S / 2, S / 2), 'CTR', font=f, anchor='mm', fill=(61, 255, 210, 255))
    im = Image.alpha_composite(im, glow.filter(ImageFilter.GaussianBlur(S / 40)))
    ImageDraw.Draw(im).text((S / 2, S / 2), 'CTR', font=f, anchor='mm', fill=(255, 255, 255, 255))
    return im.convert('RGB')
for d, S in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    os.makedirs(f'app/src/main/res/mipmap-{d}', exist_ok=True); icon(S).save(f'app/src/main/res/mipmap-{d}/ic_launcher.png')
icon(512).save('play_icon_512.png'); print('icons done')
