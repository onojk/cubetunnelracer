# Builds mobile/www: the game exactly as the phone app ships it -- game files + the 8 campaign songs (Opus 128k)
import json, os, shutil, subprocess, urllib.parse
os.chdir(os.path.expanduser('~/cubetunnelracer'))
W = 'mobile/www'; os.makedirs(W + '/music', exist_ok=True); os.makedirs(W + '/vendor', exist_ok=True)
for f in ['index.html', 'game.js', 'sfx.js', 'atlas.json', 'atlas.jpg', 'vendor/three.module.js', 'vendor/three.core.js']: shutil.copy(f, W + '/' + f)
camp = json.loads(subprocess.run(['node', 'mobile/camp8.mjs', 'songs.json'], capture_output=True, text=True, check=True).stdout)
out = []
for i, s in enumerate(camp):
    dst = f'{W}/music/{i + 1:02d}.ogg'
    if not os.path.exists(dst):
        subprocess.run(['nice', '-n', '19', 'ffmpeg', '-v', 'error', '-y', '-i', urllib.parse.unquote(s['path']), '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'libopus', '-b:a', '128k', dst], check=True)
    out.append(dict(s, path=f'music/{i + 1:02d}.ogg', orig=s['path']))
json.dump(out, open(W + '/songs.json', 'w'), indent=1)
check = json.loads(subprocess.run(['node', 'mobile/camp8.mjs', W + '/songs.json'], capture_output=True, text=True).stdout)
assert [c['title'] for c in check] == [s['title'] for s in camp], 'phone build would pick different campaign songs'
print('www ready:', len(out), 'songs,', round(sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(W) for f in fs) / 1e6, 1), 'MB')
