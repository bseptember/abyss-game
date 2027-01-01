// A tap made before the game's script has arrived must be answered when it does.
//
// Not part of `npm test`, because it needs a browser (see tests/fit.browser.mjs for installing one):
//   npm run build
//   node tests/early-tap.browser.mjs            (another build: give its folder, e.g. .tmp/before)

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
const URL_ = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch();

const screen = () => (document.body.classList.contains('playing') ? 'playing'
  : ['start-screen', 'level-screen', 'skin-screen', 'no-3d'].find((id) => !document.getElementById(id).classList.contains('hidden')) || 'none');

// what is pressed before the script arrives, then what must be open once it has run
const CASES = [
  ['nothing pressed', [], 'start-screen'],
  ['one tap on Enter the abyss', ['#start-btn'], 'playing'],
  ['three taps on it', ['#start-btn', '#start-btn', '#start-btn'], 'playing'],
  ['a tap on Levels', ['#levels-btn'], 'level-screen'],
  ['a tap on Skins', ['#skins-btn'], 'skin-screen'],
  ['Levels, then Enter the abyss', ['#levels-btn', '#start-btn'], 'playing'],
  ['a tap beside the buttons', ['.subtitle'], 'start-screen'],
  ['a tap, but no 3D', ['#start-btn'], 'no-3d', () => { HTMLCanvasElement.prototype.getContext = () => null; }],
  ['a tap, then another app in front', ['#start-btn'], 'start-screen', () => { Object.defineProperty(document, 'hidden', { get: () => true }); }],
];

let bad = 0;
async function run([name, taps, want, init]) {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // Every sound system the game makes, to see that sound runs and that only one run began.
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    window.__sound = [];
    window.AudioContext = class extends Real { constructor() { super(); window.__sound.push(this); } };
  });
  if (init) await page.addInitScript(init);
  let letGo;
  const held = new Promise((ok) => { letGo = ok; });
  await page.route('**/*.js', async (r) => { await held; await r.continue(); });
  await page.goto(URL_, { waitUntil: 'commit' });
  await page.waitForFunction(() => { const b = document.getElementById('start-btn'); return b && getComputedStyle(b).minHeight === '60px'; });
  for (const t of taps) { const b = await page.locator(t).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }
  const before = await page.evaluate(screen);
  letGo();
  await page.waitForLoadState('domcontentloaded');
  const now = await page.evaluate(screen);
  const steps = await page.evaluate(() => history.length);
  const sound = await page.evaluate(() => new Promise((ok) => setTimeout(() => ok(window.__sound.map((s) => s.state).join()), 300)));
  const faults = [];
  if (before !== 'start-screen') faults.push(`before the script: ${before}`);
  if (now !== want) faults.push(`open: ${now}, wanted: ${want}`);
  if (want === 'playing' && steps !== 4) faults.push(`history has ${steps} steps, wanted 4: a run began more or less than once`);
  if (want === 'playing' && sound !== 'running') faults.push(`sound: ${sound || 'none'}`);
  if (errors.length) faults.push(errors.join('; '));
  if (faults.length) bad++;
  console.log(`${faults.length ? '✖' : '✔'} ${name}${faults.length ? `: ${faults.join(', ')}` : ''}`);
  await context.close();
}
// three at a time: more only makes a busy computer slower
const todo = CASES.slice();
await Promise.all([0, 1, 2].map(async () => { for (let c = todo.shift(); c; c = todo.shift()) await run(c).catch((e) => { bad++; console.log(`✖ ${c[0]}: ${String(e).slice(0, 200)}`); }); }));
await browser.close();
server.close();
console.log(`${CASES.length} cases, ${bad} wrong`);
process.exitCode = bad ? 1 : 0;
