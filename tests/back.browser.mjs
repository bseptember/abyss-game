// Back in the middle of a run opens and closes the pause sheet: it never throws the run away.
//
// Not part of `npm test`, because it needs a browser (see tests/fit.browser.mjs for installing one):
//   npm run build
//   node tests/back.browser.mjs            (another build: give its folder)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(path.join(ROOT, '.tmp/x.js'))('playwright');
const DIST = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((q, s) => {
  const f = path.join(DIST, path.normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(s);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('data:text/html,before the game');
await page.goto(`http://127.0.0.1:${server.address().port}/`);

// a button counts only when it is on the screen and nothing covers it (sheets fade in and out)
const shown = (id) => page.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); const t = r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && e.contains(t); }, id);
const where = async () => (page.url().startsWith('data:') ? 'left' : await shown('#resume-btn') ? 'paused'
  : await shown('#start-btn') ? 'title' : 'playing');
const tap = async (id) => { const b = await page.locator(id).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
const back = async () => { await page.goBack({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(450); };

let bad = 0;
const check = async (name, want) => { const got = await where(); if (got !== want) bad++; console.log(`${got === want ? '✔' : '✖'} ${name}: ${got}${got === want ? '' : `, wanted ${want}`}`); };

await page.waitForTimeout(600);
await tap('#start-btn');
await page.waitForTimeout(450);
await check('one tap starts a run', 'playing');
for (let i = 1; i <= 8; i++) { await back(); await check(`Back ${i} in a row`, i % 2 ? 'paused' : 'playing'); }
if (await where() !== 'paused') await back();
await tap('#resume-btn');
await page.waitForTimeout(450);
await check('Resume by tap', 'playing');
await back();
await check('Back pauses again', 'paused');
await tap('#quit-btn');
await page.waitForTimeout(450);
await check('Title screen button', 'title');
await back();
await check('Back from the title leaves', 'left');
if (errors.length) { bad++; console.log(errors.join('; ')); }
await browser.close();
server.close();
console.log(`${bad} wrong`);
process.exitCode = bad ? 1 : 0;
