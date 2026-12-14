// node diag.cjs replays/X.json [frames] -- film the first frames of a replay and print the first checkpoint mismatches
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: false, args: ['--mute-audio'] });
  const p = await b.newPage({ viewport: { width: 640, height: 360 } });
  p.on('pageerror', e => console.log('ERR', e.message));
  await p.goto('http://127.0.0.1:8781/index.html?film=' + process.argv[2]);
  await p.waitForFunction(() => window.filmReady, null, { timeout: 120000 });
  console.log('dbg', JSON.stringify(await p.evaluate(() => window.__ctr.dbg())));
  const n = +(process.argv[3] || 400);
  for (let i = 0; i < n; i++) await p.evaluate(() => window.filmFrame());
  console.log('desync', JSON.stringify(await p.evaluate(() => window.filmDesync.slice(0, 3))));
  await b.close();
})();
