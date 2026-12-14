// film.mjs REPLAY.json OUT.mp4 -- re-render a recorded race frame by frame at a locked 1920x1080 / 60 fps, HUD included,
// with the song dubbed back in. Smooth no matter how fast the machine is (the game runs on a virtual clock here).
// needs: npm i playwright-core   (uses your installed Google Chrome)
import { chromium } from 'playwright-core';
import { spawn, execSync } from 'child_process';
import fs from 'fs'; import path from 'path'; import net from 'net';
const [RP, OUT] = process.argv.slice(2);
if (!RP || !OUT) { console.log('usage: node film.mjs replays/X.json out.mp4'); process.exit(1); }
const DIR = path.dirname(new URL(import.meta.url).pathname); process.chdir(DIR);
const R = JSON.parse(fs.readFileSync(RP, 'utf8'));
const PORT = 8781;
const up = await new Promise(r => { const s = net.connect(PORT, '127.0.0.1', () => { s.end(); r(true); }); s.on('error', () => r(false)); });
const srv = up ? null : spawn('python3', ['serve.py', String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 700));
const W = 1920, H = 1080, FPS = 60, dur = R.endT + 0.05;
const song = R.song && R.song.path ? path.resolve(DIR, decodeURIComponent(R.song.path)) : null;
const ff = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-'];
// soundtrack: the first song from 0, then every mid-race song change starting at its moment on the race clock
const segs = [{ t: 0, file: song }].concat((R.switches || []).map(w => ({ t: w.segT0, file: path.resolve(DIR, decodeURIComponent(w.path)) })))
  .filter(g => g.file && fs.existsSync(g.file));
segs.forEach(g => ff.push('-i', g.file));
ff.push('-map', '0:v');
if (segs.length) {
  const fc = segs.map((g, k) => {
    const end = k + 1 < segs.length ? segs[k + 1].t : dur, ms = Math.round(g.t * 1000);
    return `[${k + 1}:a]aresample=48000,atrim=0:${(end - g.t).toFixed(3)},asetpts=PTS-STARTPTS,adelay=${ms}|${ms}[s${k}]`;
  });
  fc.push(`${segs.map((g, k) => `[s${k}]`).join('')}amix=inputs=${segs.length}:normalize=0,atrim=0:${dur.toFixed(3)},afade=t=out:st=${Math.max(0, dur - 1.5).toFixed(3)}:d=1.5[aout]`);
  ff.push('-filter_complex', fc.join(';'), '-map', '[aout]', '-c:a', 'aac', '-b:a', '256k');
}
const vaapi = fs.existsSync('/dev/dri/renderD128');
if (vaapi) ff.push('-vaapi_device', '/dev/dri/renderD128', '-filter:v', 'format=nv12,hwupload', '-c:v', 'h264_vaapi', '-qp', '18');
else ff.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p');
ff.push('-shortest', '-movflags', '+faststart', OUT);
const enc = spawn('ffmpeg', ff, { stdio: ['pipe', 'inherit', 'inherit'] });
const exe = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
const browser = await chromium.launch({ executablePath: exe, headless: false,
  args: ['--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H + 120}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', e => console.log('page error:', e.message));
await page.goto(`http://127.0.0.1:${PORT}/index.html?film=${encodeURIComponent(RP)}`);
await page.waitForFunction(() => window.filmReady, null, { timeout: 120000 });
const t0 = Date.now(); let n = 0, r; const stateLog = [];   // OUT.json: what's happening every 0.5 s (for picking clips)
console.log(`filming ${R.song.title} — ${dur.toFixed(1)} s of race, ${Math.ceil(dur * FPS)} frames`);
do {
  r = await page.evaluate(() => window.filmFrame());
  if (n % 30 === 0) stateLog.push(await page.evaluate(() => { const s = window.__ctr.st; return { t: +window.filmT0Fix || 0, ph: s.phaser, open: !!(s.open && s.s > s.open.s0 - 30 && s.s < s.open.s1 + 5), boost: s.boosting, shots: s.shots.length, dark: s.dark > 0.3, lights: s.lights, dead: s.dead, pos: s.pos, score: Math.round(s.score), inPit: s.inPit }; }).then(o => Object.assign(o, { t: n / FPS })));
  const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
  if (!enc.stdin.write(jpg)) await new Promise(res => enc.stdin.once('drain', res));
  if (++n % 300 === 0) { const el = (Date.now() - t0) / 1000; process.stdout.write(`\r  ${(r.t).toFixed(1)} / ${dur.toFixed(1)} s   ${(n / el).toFixed(1)} frames/s   eta ${Math.round((dur * FPS - n) / (n / el))} s   `); }
} while (!r.done);
const desync = await page.evaluate(() => window.filmDesync.length);
fs.writeFileSync(OUT.replace(/\.mp4$/, '') + '.json', JSON.stringify(stateLog));
await browser.close(); enc.stdin.end();
await new Promise(res => enc.on('close', res));
if (srv) srv.kill();
console.log(`\nwrote ${OUT} — ${n} frames in ${Math.round((Date.now() - t0) / 1000)} s` + (desync ? `  (WARNING: ${desync} checkpoints differ from the recorded race)` : '  (checkpoints match the recorded race)'));
