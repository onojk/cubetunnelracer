# Google Play feature graphic, 1024x500: the art-tile tunnel (icon_A) stretched wide, darkened, with the neon title
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops
os.chdir(os.path.expanduser('~/cubetunnelracer/android'))
A = Image.open('icon_art/icon_A.png').convert('RGB')
W, H = 1024, 500
bg = A.resize((W, W), Image.LANCZOS).crop((0, (W - H) // 2, W, (W - H) // 2 + H))
shade = Image.new('L', (W, H), 0); ImageDraw.Draw(shade).rounded_rectangle([60, 140, W - 60, H - 110], 44, fill=190)
bg = Image.composite(Image.new('RGB', (W, H), (5, 4, 11)), bg, shade.filter(ImageFilter.GaussianBlur(40)))
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf', 70)
fs = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
txt = Image.new('RGB', (W, H)); d = ImageDraw.Draw(txt)
d.text((W / 2, H * 0.46), 'CUBE TUNNEL RACER', font=f, anchor='mm', fill=(197, 139, 255))
d.text((W / 2, H * 0.62), 'every cube is a piece of art', font=fs, anchor='mm', fill=(61, 255, 210))
g = txt.filter(ImageFilter.GaussianBlur(14)); g = Image.eval(g, lambda x: min(255, int(x * 1.8)))
out = ImageChops.add(bg, g)
d = ImageDraw.Draw(out)
d.text((W / 2, H * 0.46), 'CUBE TUNNEL RACER', font=f, anchor='mm', fill=(255, 255, 255))
d.text((W / 2, H * 0.62), 'every cube is a piece of art', font=fs, anchor='mm', fill=(225, 255, 248))
out.save('play_feature_1024x500.png'); print('feature graphic done')
