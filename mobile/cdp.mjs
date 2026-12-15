// Attach to the app's WebView over adb (port 9333), reload, and print console output + errors
import { chromium } from 'playwright-core';
const b = await chromium.connectOverCDP('http://localhost:9333');
const p = b.contexts().flatMap(c => c.pages()).find(pg => pg.url().includes('appassets')) || b.contexts()[0].pages()[0];
p.on('console', m => console.log('CONSOLE', m.type(), m.text()));
p.on('pageerror', e => console.log('PAGEERROR', e.message));
p.on('requestfailed', r => console.log('REQFAIL', r.url(), r.failure()?.errorText));
p.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
await p.reload(); await p.waitForTimeout(6000);
console.log('STATE', await p.evaluate(() => [document.querySelectorAll('canvas').length, typeof window.__ctr, document.getElementById('msg')?.textContent]));
process.exit(0);
