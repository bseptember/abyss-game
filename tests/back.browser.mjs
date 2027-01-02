// Back never throws a player out of a run and never loses one; from the title one Back leaves.
//
// Not part of `npm test`, because it needs a browser (see tests/fit.browser.mjs for installing one):
//   node tests/back.browser.mjs            (another test build: give its folder)
//
// Buttons are pressed with real taps. Back is the browser's own: a small test extension asks
// Chrome for it, and like the button on a phone that skips steps which were added without a touch
// (page.goBack() does not skip, so it would hide that fault).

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
  DIST = path.join(TMP, 'back-dist');
  const { build } = await import('vite');
  await build({ root: ROOT, mode: 'test', logLevel: 'error', build: { outDir: DIST, emptyOutDir: true } });
}
const EXT = path.join(TMP, 'back-button');
fs.mkdirSync(EXT, { recursive: true });
fs.writeFileSync(path.join(EXT, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Back button', version: '1', background: { service_worker: 'sw.js' } }));
fs.writeFileSync(path.join(EXT, 'sw.js'), '');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((q, s) => {
  const where = new URL(q.url, 'http://x').pathname;
  if (where === '/before') { s.writeHead(200, { 'content-type': 'text/html' }); s.end('<title>before</title>the page before the game'); return; }
  const f = path.join(DIST, path.normalize(where).replace(/\/$/, '/index.html'));
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(s);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const GAME = `http://127.0.0.1:${server.address().port}/`;

let bad = 0, count = 0;

/** One phone with its own history: the page before the game, then the game. */
async function phone(name, story) {
  const home = fs.mkdtempSync(path.join(TMP, 'phone-'));
  const context = await chromium.launchPersistentContext(home, {
    channel: 'chromium', viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const lines = [], errors = [];
  try {
    const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 });
    const page = context.pages()[0];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${GAME}before`);
    await page.goto(GAME);
    await page.waitForFunction(() => window.__abyss);
    const wait = (ms = 450) => page.waitForTimeout(ms);
    const press = () => sw.evaluate(async () => { const [t] = await chrome.tabs.query({ active: true }); await chrome.tabs.goBack(t.id).catch(() => {}); });
    // asked while the page is being left there is no answer: ask again a moment later
    const where = async (again = 5) => {
      if (page.url() !== GAME) return 'left';
      const s = await page.evaluate(() => window.__abyss.screen).catch(() => '');
      if (s || !again) return s || 'no answer';
      await wait(200);
      return where(again - 1);
    };
    await story({
      page, wait, press, where,
      back: async () => { await press(); await wait(); },
      // a button counts only when nothing covers it
      tap: async (id) => {
        await page.waitForFunction((sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), t = r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && e.contains(t); }, id, { timeout: 5000 });
        const b = await page.locator(id).boundingBox();
        await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        await wait();
      },
      check: async (what, want) => {
        const got = await where(), ok = [].concat(want).includes(got);
        count++; if (!ok) bad++;
        lines.push(`  ${ok ? '✔' : '✖'} ${what}: ${got}${ok ? '' : `, wanted ${want}`}`);
      },
    });
  } catch (e) { bad++; lines.push(`  ✖ did not finish: ${String(e).slice(0, 200)}`); }
  if (errors.length) { bad++; lines.push(`  ✖ ${errors.join('; ')}`); }
  await context.close();
  fs.rmSync(home, { recursive: true, force: true });
  console.log([name, ...lines].join('\n'));
}

const STORIES = [
  ['Back again and again in a run', async ({ tap, back, check }) => {
    await tap('#start-btn'); await check('one tap starts a run', 'playing');
    for (let i = 1; i <= 6; i++) { await back(); await check(`Back ${i}`, i % 2 ? 'paused' : 'playing'); }
    await back(); await tap('#resume-btn'); await check('Resume', 'playing');
    await back(); await check('Back pauses again', 'paused');
    await tap('#quit-btn'); await check('Title screen', 'title');
    await back(); await check('Back from the title leaves', 'left');
  }],
  ['Quick presses in a run', async ({ page, tap, back, press, wait, check }) => {
    await tap('#start-btn');
    await press(); await press(); await wait(700); await check('two at once', ['playing', 'paused']);
    await press(); await press(); await wait(700); await check('two more', ['playing', 'paused']);
    await back(); await check('and one more', ['playing', 'paused']);
    // Without the drawing the game has a phone's real speed here; at 13 pictures a second a long burst can still get out.
    await page.evaluate(() => { window.__abyss.draw = () => {}; });
    for (let i = 0; i < 8; i++) { await press(); await wait(80); }
    await wait(700); await check('eight, as fast as a thumb can', ['playing', 'paused']);
  }],
  ['A reload in a run', async ({ page, tap, back, wait, check }) => {
    await tap('#start-btn'); await page.reload(); await wait(600); await check('the title', 'title');
    await back(); await check('one Back leaves', 'left');
  }],
  ['A reload in a run, then a new run', async ({ page, tap, back, wait, check }) => {
    await tap('#start-btn'); await page.reload(); await wait(600);
    await tap('#start-btn'); await check('Enter the abyss', 'playing');
    for (let i = 1; i <= 3; i++) { await back(); await check(`Back ${i}`, i % 2 ? 'paused' : 'playing'); }
    await tap('#quit-btn'); await back(); await check('title, then Back leaves', 'left');
  }],
  ['A reload in a run, and a tap before the script is there', async ({ page, tap, back, wait, check }) => {
    await tap('#start-btn');
    let letGo; const held = new Promise((ok) => { letGo = ok; });
    await page.route('**/*.js', async (r) => { await held; await r.continue(); });
    await page.reload({ waitUntil: 'commit' });
    await page.waitForFunction(() => { const b = document.getElementById('start-btn'); return b && getComputedStyle(b).minHeight === '60px'; });
    await tap('#start-btn'); letGo();
    await page.waitForFunction(() => window.__abyss); await wait(600); await check('the run starts', 'playing');
    for (let i = 1; i <= 3; i++) { await back(); await check(`Back ${i}`, i % 2 ? 'paused' : 'playing'); }
  }],
  ['Levels and Skins', async ({ tap, back, check }) => {
    await tap('#levels-btn'); await check('Levels', 'levels');
    await back(); await check('Back closes it', 'title');
    await tap('#skins-btn'); await back(); await check('Skins, Back', 'title');
    await tap('#levels-btn'); await tap('#level-play'); await check('Play from Levels', 'playing');
    await back(); await check('Back pauses', 'paused');
    await tap('#quit-btn'); await back(); await check('title, then Back leaves', 'left');
  }],
  ['Back as the craft breaks', async ({ page, tap, press, back, wait, check }) => {
    await tap('#start-btn');
    await page.evaluate(() => { const g = window.__abyss; g.score = 3; g.depth = 190; g.die(g.gates[0]); });
    await press(); await wait(1000); await check('the result still comes', 'over');
    const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('abyss-leaderboard') || '[]').length);
    await check(`the run is in the Top 10 (${rows})`, rows === 1 ? ['over', 'title'] : 'a run in the Top 10');
    await back(); await check('Back goes to the title', 'title');
    await back(); await check('Back leaves', 'left');
  }],
  ['Title screen, and at once a new run', async ({ page, tap, back, check }) => {
    await tap('#start-btn'); await tap('#pause-btn');
    await page.evaluate(() => { document.getElementById('quit-btn').click(); document.getElementById('start-btn').click(); });
    await new Promise((ok) => setTimeout(ok, 500)); await check('the new run', 'playing');
    for (let i = 1; i <= 3; i++) { await back(); await check(`Back ${i}`, i % 2 ? 'paused' : 'playing'); }
  }],
];
// four phones at a time: more only makes a busy computer slower
const todo = STORIES.slice();
await Promise.all([0, 1, 2, 3].map(async () => { for (let s = todo.shift(); s; s = todo.shift()) await phone(s[0], s[1]); }));
server.close();
console.log(`${count} checks, ${bad} wrong`);
process.exitCode = bad ? 1 : 0;
