// Someone who has never seen the game: do they know what to do, and is there a first success in 30 seconds?
//
// Not part of `npm test`, because it needs a browser (see tests/fit.browser.mjs for installing one):
//   node tests/first30.browser.mjs            (another test build: give its folder; about a minute)
//
// Real drags on a 360 x 740 phone with empty storage. Only the drawing is left out, so that the
// game keeps its real speed on a computer without a graphics card.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.tmp');
const { chromium } = createRequire(path.join(TMP, 'x.js'))('playwright');
let DIST = process.argv[2] && path.resolve(process.argv[2]);
if (!DIST) {
  DIST = path.join(TMP, 'first30-dist');
  const { build } = await import('vite');
  await build({ root: ROOT, mode: 'test', logLevel: 'error', build: { outDir: DIST, emptyOutDir: true } });
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((q, s) => {
  const f = path.join(DIST, path.normalize(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(s);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch();

let bad = 0;
const check = (ok, text) => { if (!ok) bad++; console.log(`${ok ? '✔' : '✖'} ${text}`); };
const shown = (id) => { const e = document.getElementById(id); return !e.classList.contains('hidden') && getComputedStyle(e).visibility !== 'hidden'; };
const state = (page) => page.evaluate((src) => {
  const g = window.__abyss, see = eval(src), next = g.gates.filter((x) => x.active && !x.passed).sort((a, b) => a.z - b.z)[0];
  return { screen: g.screen, run: g.runTime, score: g.score, words: see('tutorial'), mark: see('milestone') ? document.getElementById('milestone').textContent : '', gap: next ? next.gapAngle : 0 };
}, `(${shown})`);

async function newcomer(saved) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  if (saved) await page.addInitScript((s) => localStorage.setItem('abyss-progress', s), JSON.stringify(saved));
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const t0 = Date.now();
  await page.waitForFunction(() => window.__abyss);
  await page.evaluate(() => { window.__abyss.draw = () => {}; });
  const cdp = await context.newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return {
    page, seconds: () => (Date.now() - t0) / 1000, close: () => context.close(),
    press: async (id) => { const b = await page.locator(id).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); },
    drag: async (dx, dy) => {
      await touch('touchStart', 180, 480);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', 180 + dx * i / 6, 480 + dy * i / 6); await page.waitForTimeout(25); }
      await touch('touchEnd');
    },
  };
}

// What someone who does nothing sees: the words must still be there when the first gate arrives.
async function idle() {
  const p = await newcomer();
  await p.press('#start-btn');
  let last = 0, end = 0;
  while (p.seconds() < 20) { const s = await state(p.page); if (s.screen !== 'playing') break; end = s.run; if (s.words) last = s.run; await p.page.waitForTimeout(60); }
  check(last > 0 && end - last < 0.25, `words on how to steer are seen until ${last.toFixed(1)} s, the first gate comes at ${end.toFixed(1)} s`);
  await p.close();
}

// A slow reader with a rough hand: reads the title, waits, drags about the right way, tries again.
async function rough(n, rand) {
  const p = await newcomer();
  await p.page.waitForTimeout(3000 + rand() * 3000);
  await p.press('#start-btn');
  let first = 0, mark = '', runs = 1, acted = -1, at = 2.5 + rand() * 2.5;
  while (p.seconds() < 30) {
    const s = await state(p.page);
    if (s.score && !first) first = p.seconds();
    if (first) { mark = mark || s.mark; if (mark || p.seconds() > first + 1) break; }
    if (s.screen === 'over') { await p.page.waitForTimeout(1500); await p.press('#retry-btn'); runs++; acted = -1; }
    if (s.screen === 'playing' && acted < 0 && s.run > at) {
      acted = 1;
      const a = s.gap + (rand() * 2 - 1) * 1.0, far = 35 + rand() * 60;     // up to 57 degrees wrong
      await p.drag(-Math.cos(a) * far, -Math.sin(a) * far);
    }
    await p.page.waitForTimeout(50);
  }
  await p.close();
  return { first, mark, runs };
}

// Someone who has passed a gate before gets the short words and no first-gate mark.
async function known() {
  const p = await newcomer({ level: 'shaft', skin: 'lamp', depth: { shaft: 200 }, score: { shaft: 3 }, total: { gates: 3, depth: 200, near: 0, runs: 1 } });
  await p.press('#start-btn');
  await p.page.waitForTimeout(5900);
  check(!(await state(p.page)).words, 'someone who has passed a gate before gets the short words, as always');
  await p.close();
}

// A fixed order of chances, so two builds meet the same people (the gates themselves stay random).
const dice = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const PEOPLE = 12, got = [];
const jobs = [idle, known, ...Array.from({ length: PEOPLE }, (_, i) => async () => { got.push(await rough(i, dice(i * 7919 + 17))); })];
await Promise.all([0, 1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));
const won = got.filter((g) => g.first).map((g) => g.first).sort((a, b) => a - b);
check(won.length === PEOPLE, `${won.length} of ${PEOPLE} rough newcomers pass a gate within 30 s (middle ${(won[won.length >> 1] || 0).toFixed(1)} s, latest ${(won[won.length - 1] || 0).toFixed(1)} s)`);
check(got.every((g) => !g.first || g.mark === 'First gate'), `the first gate is named for ${got.filter((g) => g.mark === 'First gate').length} of ${won.length}`);
await browser.close();
server.close();
console.log(`${bad} wrong`);
process.exitCode = bad ? 1 : 0;
