# App icons from the chosen artwork (icon_art/icon_C.png = tunnel + neon CTR, made by icon_art.py):
#  - adaptive icon (Android 8+): the launcher masks it to a circle / squircle itself, so the CTR art is placed in
#    the visible middle 72 of 108 dp and the tunnel (icon_A) fills the bleed around it
#  - legacy square + round PNGs for older launchers, and the 512-px Play Store icon
import os
from PIL import Image, ImageDraw
os.chdir(os.path.dirname(os.path.abspath(__file__)))
C = Image.open('icon_art/icon_C.png').convert('RGB'); A = Image.open('icon_art/icon_A.png').convert('RGB')
S = 1024; bg = A.resize((S, S), Image.LANCZOS); inner = int(S * 72 / 108)
bg.paste(C.resize((inner, inner), Image.LANCZOS), ((S - inner) // 2, (S - inner) // 2))
R = 'app/src/main/res'
os.makedirs(f'{R}/drawable-nodpi', exist_ok=True); os.makedirs(f'{R}/mipmap-anydpi-v26', exist_ok=True)
bg.resize((432, 432), Image.LANCZOS).save(f'{R}/drawable-nodpi/ic_bg.png')
Image.new('RGBA', (432, 432), (0, 0, 0, 0)).save(f'{R}/drawable-nodpi/ic_fg.png')
xml = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@drawable/ic_bg" />\n    <foreground android:drawable="@drawable/ic_fg" />\n</adaptive-icon>\n'
for n in ('ic_launcher', 'ic_launcher_round'): open(f'{R}/mipmap-anydpi-v26/{n}.xml', 'w').write(xml)
for d, s in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    os.makedirs(f'{R}/mipmap-{d}', exist_ok=True)
    sq = C.resize((s, s), Image.LANCZOS); sq.save(f'{R}/mipmap-{d}/ic_launcher.png')
    m = Image.new('L', (s * 4, s * 4), 0); ImageDraw.Draw(m).ellipse([0, 0, s * 4 - 1, s * 4 - 1], fill=255)
    rd = Image.new('RGBA', (s, s), (0, 0, 0, 0)); rd.paste(sq, (0, 0), m.resize((s, s), Image.LANCZOS)); rd.save(f'{R}/mipmap-{d}/ic_launcher_round.png')
C.resize((512, 512), Image.LANCZOS).save('play_icon_512.png')
print('icons done')
