// Walks every screen at every size and fails on anything cut off, broken, overlapping,
// too small to tap, without a visible focus, or out of reach of a remote.
//
// Not part of `npm test`, because it needs a browser:
//   npm install --no-save --prefix .tmp playwright
//   node .tmp/node_modules/playwright/cli.js install chromium
//   node tests/fit.browser.mjs                 (--shots <folder> for pictures, --only 320x568 for one size)
//
// It builds a test copy into .tmp/, serves it on 127.0.0.1:3798 and closes it at the end.
// The 3D loop is stopped (one frame per screen is drawn, and only for pictures), so it also
// runs without a graphics card. One game page per kind of device is reused for all sizes.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '.tmp');
const { chromium } = createRequire(path.join(TMP, 'x.js'))('playwright');
const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1]; };
const SHOTS = arg('--shots') && path.resolve(arg('--shots'));
const ONLY = arg('--only') && new RegExp(arg('--only'));
const PORT = 3798, URL_ = `http://127.0.0.1:${PORT}/`, DIST = path.join(TMP, 'fit-dist');

// width, height, touch
const SIZES = [
  [320, 568, 1], [360, 740, 1], [412, 915, 1], [740, 360, 1], [568, 320, 1], [667, 375, 1], [690, 220, 1],
  [768, 1024, 1], [1366, 768, 0], [1920, 1080, 0],
];

// ─── Inside the page ───────────────────────────────────────

/** Puts the game on one screen, with the longest words and numbers it can show. */
function setScreen({ name, draw }) {
  const g = window.__abyss, ui = g.ui, $ = (id) => document.getElementById(id);
  const full = () => ({
    level: 'brass', skin: 'bird', depth: { shaft: 12840, caves: 2300, brass: 1900, glacier: 1200, reactor: 900 },
    score: { shaft: 420, caves: 70, brass: 128, glacier: 30, reactor: 20 }, total: { gates: 4000, depth: 90000, near: 300, runs: 99 },
  });
  const fresh = () => ({ level: 'shaft', skin: 'lamp', depth: {}, score: {}, total: { gates: 0, depth: 0, near: 0, runs: 0 } });
  const key = (l) => (l === 'shaft' ? 'abyss-leaderboard' : `abyss-leaderboard-${l}`);
  const use = (p) => { g.progress = p; g.bestScore = p.score[p.level] || 0; g.showLevel(p.level); ui.setChoices(p); ui.setBest(g.bestScore); };
  ui.hideTutorial(); ui.hideMilestone();
  localStorage.clear();
  const [screen, kind] = name.split('-');
  use(kind === 'full' ? full() : fresh());
  g.screen = 'title';
  if (screen === 'title') g.go('title');
  if (screen === 'levels') { ui.show('title'); g.openPicker('levels'); if (kind !== 'full') g.lookLevel('reactor'); }
  if (screen === 'skins') { ui.show('title'); g.openPicker('skins'); g.lookSkin(kind === 'full' ? 'moth' : 'bird'); }
  if (screen === 'play' || screen === 'pause') {
    g.start();
    if (kind === 'full') {
      ui.updateScore(428); ui.depthAt = 0; ui.updateDepth(12840); ui.updateSpeed(1);
      ui.showMilestone('The Brassworks open'); clearTimeout(ui.milestoneTimer);
    } else clearTimeout(ui.tutorialTimer);
    if (screen === 'pause') g.pause();
  }
  if (screen === 'over') {
    g.go('dying');
    if (kind === 'full') {
      const rows = Array.from({ length: 10 }, (_, i) => ({ id: `r${i}`, score: 127 - i * 9, depth: 3900 - i * 270, date: '' }));
      localStorage.setItem(key('brass'), JSON.stringify(rows));
      ui.showGameOver('brass', 128, 128, 12840, true, 23, { levels: [{ name: 'Blue Glacier' }], skins: [{ name: 'Rocket Bird' }, { name: 'Saucer' }] });
    } else ui.showGameOver('shaft', 0, 0, 131, false, 0, { levels: [], skins: [] });
    g.screen = 'over';
  }
  // one picture, then still
  if (!draw) return;
  g.clock = 3; g.deathTime = 3; g.dive = 1;
  if (screen === 'play' || screen === 'pause') { g.renderStill(); return; }
  g.tabHidden = false; g.lastTime = performance.now(); g.loop(); g.tabHidden = true;
}

/** Everything a person would call broken on the screen as it stands. */
function inspect({ touch, screen }) {
  const W = innerWidth, H = innerHeight, out = [];
  const label = (e) => (e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ')[0]}`) + ` "${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
  const shown = (e) => { for (let n = e; n && n !== document; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; } return true; };
  const scrolls = (n) => /auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1;
  const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
  const meet = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
  /** What is left of a box after its parents cut it, and whether anything was cut for good. */
  const cut = (e, r0) => {
    let seen = { ...r0 }, lost = '';
    for (let n = e.parentElement, off = 0; n; n = n.parentElement) {
      const root = n === document.documentElement, s = getComputedStyle(n);
      if (!root && s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const c = root ? { l: 0, t: 0, r: W, b: H } : box(n.getBoundingClientRect());
      const slide = !root && scrolls(n);
      if (r0.l < c.l - 1 || r0.r > c.r + 1) lost = lost || `cut at the side by ${label(n).split(' ')[0]}`;
      if (!slide && !off && (r0.t < c.t - 1 || r0.b > c.b + 1)) lost = lost || `cut at the top or bottom by ${label(n).split(' ')[0]}`;
      if (slide && r0.t + n.scrollTop < c.t - 1) lost = lost || 'above where scrolling can reach';
      if (slide) off = 1;
      seen = meet(seen, c);
    }
    return { seen, lost, any: seen.r - seen.l > 1 && seen.b - seen.t > 1 };
  };

  // words
  const items = [], walker = document.createTreeWalker(document.getElementById('ui'), NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const e = t.parentElement;
    if (!t.data.trim() || e.id === 'title-word' || !shown(e)) continue;
    const range = document.createRange(), host = e.closest('button, a');
    range.selectNodeContents(t);
    const lines = Array.from(range.getClientRects()).map((r) => { const k = (r.bottom - r.top) * 0.16; return { l: r.left, t: r.top + k, r: r.right, b: r.bottom - k }; });
    let lost = '';
    for (const r of lines) {
      const c = cut(e, r);
      lost = lost || c.lost;
      if (host) { const b = box(host.getBoundingClientRect()); if (r.l < b.l || r.r > b.r || r.t < b.t - 1 || r.b > b.b + 1) lost = lost || 'runs out of its button'; }
      items.push({ e, host, r: c.seen, any: c.any, text: true });
    }
    if (lost) out.push(`words: ${label(e)} ${lost}`);
    for (const m of t.data.matchAll(/[^\s-]+-?/g)) {
      range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length);
      if (new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size > 1) out.push(`broken word: "${m[0]}" in ${label(e)}`);
    }
  }
  // buttons and links
  const controls = Array.from(document.querySelectorAll('#ui button, #ui a[href]')).filter(shown);
  for (const e of controls) {
    const b = box(e.getBoundingClientRect()), c = cut(e, b);
    if (c.lost) out.push(`button: ${label(e)} ${c.lost}`);
    if (b.r - b.l < 43.9 || b.b - b.t < 43.9) out.push(`small: ${label(e)} ${Math.round(b.r - b.l)} x ${Math.round(b.b - b.t)}`);
    items.push({ e, host: e, r: c.seen, any: c.any });
  }
  // things on top of each other (a bar that stays put while the rest scrolls under it is meant to)
  const pinned = (e) => { for (let n = e; n; n = n.parentElement) if (getComputedStyle(n).position === 'sticky') return n; return null; };
  const slides = (a, b) => { const p = pinned(a), q = pinned(b), s = (p || q) && (p || q).closest('.panel'); return !!s && p !== q && scrolls(s) && s.contains(a) && s.contains(b); };
  const pairs = new Set();
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (!a.any || !b.any || a.e === b.e || (a.host && a.host === b.host) || slides(a.e, b.e) || a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const m = meet(a.r, b.r);
    if (m.r - m.l > 2 && m.b - m.t > 2) pairs.add(`overlap: ${label(a.e)} and ${label(b.e)}`);
  }
  out.push(...pairs);
  // the title's words must stay off the 3D letters, unless the panel has gone dark
  const foot = document.querySelector('.start-foot');
  if (screen === 'title' && !foot.closest('.long')) {
    const w = window.__abyss.world;
    w.update(window.__abyss.titleFrame(0));
    let low = 0;
    for (const { mesh: m } of w.letters) {
      m.updateMatrixWorld(); m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      for (const x of [b.min.x, b.max.x]) low = Math.max(low, (1 - b.min.clone().setX(x).setZ(b.max.z).applyMatrix4(m.matrixWorld).project(w.camera).y) / 2 * H);
    }
    for (const i of items) if (foot.contains(i.e) && i.r.t < low - 3) out.push(`on the 3D letters: ${label(i.e)} by ${Math.round(low - i.r.t)} px`);
  }
  // what scrolls must scroll under a finger
  if (touch) for (const e of document.querySelectorAll('#ui *')) if (shown(e) && scrolls(e) && !/pan-y|auto|manipulation/.test(getComputedStyle(e).touchAction)) out.push(`no touch scroll: ${label(e)}`);

  // the remote: from the main button, arrows must reach every button and bring every word into sight
  const g = window.__abyss;
  const main = g && g.ui.mainAction(screen);
  if (main) {
    const m = box(main.getBoundingClientRect()), v = cut(main, m).seen;
    const choosing = /card/.test(document.activeElement.className) && H < 300;      // a chosen card fills so low a screen
    if (!choosing && v.b - v.t < Math.min(m.b - m.t, 44)) out.push(`main button out of sight when the screen opens: ${label(main)}`);
    document.documentElement.classList.add('key-mode');
    const panel = main.closest('.panel'), want = controls.filter((e) => panel.contains(e));
    const words = Array.from(new Set(items.filter((i) => i.text && panel.contains(i.e)).map((i) => i.e))), met = new Set();
    const look = () => { for (const e of words) { const r = e.getBoundingClientRect(), k = r.height * 0.16; const c = cut(e, { l: r.left, t: r.top + k, r: r.right, b: r.bottom - k }); if (c.seen.b - c.seen.t >= Math.min(r.height * 0.66, H * 0.4) - 1) met.add(e); } };
    look();
    const went = new Set([main]), queue = [main];
    while (queue.length) {
      const at = queue.shift();
      for (const [x, y] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        at.focus();
        // a long list may take several presses in the same direction
        for (let n = 0; n < 30; n++) {
          const was = document.activeElement, far = () => panel.scrollTop + document.getElementById('leaderboard-list').scrollTop, top = far();
          g.ui.moveFocus(x, y); look();
          const now = document.activeElement;
          if (!went.has(now)) { went.add(now); queue.push(now); }
          if (now !== was || far() === top) break;
        }
      }
    }
    for (const e of want) if (!went.has(e)) out.push(`no way with arrows: ${label(e)}`);
    for (const e of words) if (!met.has(e)) out.push(`never in sight with arrows: ${label(e.closest('li') || e)}`);
    for (const e of went) {
      e.focus();
      const s = getComputedStyle(e), w = parseFloat(s.outlineWidth), ring = s.outlineStyle === 'none' ? 0 : w + Math.max(0, parseFloat(s.outlineOffset));
      if (ring < 2) { out.push(`no focus ring: ${label(e)}`); continue; }
      const b = box(e.getBoundingClientRect()), c = cut(e, { l: b.l - ring, t: b.t - ring, r: b.r + ring, b: b.b + ring }).seen;
      const gone = Math.max(c.l - (b.l - ring), c.t - (b.t - ring), b.r + ring - c.r, b.b + ring - c.b);
      // half of the thick line must still be there on every side
      if (gone > w / 2 + 0.5) out.push(`focus ring cut off: ${label(e)} by ${Math.round(gone)} px`);
    }
    main.focus({ preventScroll: true });
    document.documentElement.classList.remove('key-mode');
  }
  return Array.from(new Set(out));
}

// ─── Outside the page ──────────────────────────────────────

await build({ root: ROOT, mode: 'test', logLevel: 'error', build: { outDir: DIST, emptyOutDir: true } });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = http.createServer((q, s) => {
  const f = path.join(DIST, path.normalize(new URL(q.url, URL_).pathname).replace(/\/$/, '/index.html'));
  if (!f.startsWith(DIST) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(s);
});
await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
const GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: GL });
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

let screens = 0;
const faults = [];
const report = (where, list) => { screens++; for (const f of list) faults.push(`${where}: ${f}`); };
const check = (where, ok, text) => report(where, ok ? [] : [text]);

// The game asks for frames for ever; here it gets none, and is drawn by hand.
const NO_LOOP = () => { window.requestAnimationFrame = () => 0; };
const LIGHT = () => { Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2 }); };   // skips costly light passes
const NO_3D = () => { HTMLCanvasElement.prototype.getContext = () => null; };
const STILL = '*, *::before, *::after { transition: none !important; animation: none !important; }';

async function open(w, h, touch, { init = [], reducedMotion, moves, from = browser } = {}) {
  const context = await from.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch, reducedMotion: reducedMotion || null });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  for (const f of [NO_LOOP, ...(SHOTS ? [] : [LIGHT]), ...init]) await page.addInitScript(f);
  await page.goto(URL_);
  if (!moves) await page.addStyleTag({ content: STILL });
  await page.evaluate(() => document.fonts.load('40px "Abyss Stencil"'));
  return { page, close: () => context.close() };
}
async function resize(page, w, h, text) {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate((k) => {
    const r = document.documentElement;
    r.style.fontSize = '';
    if (k !== 1) r.style.fontSize = `${parseFloat(getComputedStyle(r).fontSize) * k}px`;
    window.dispatchEvent(new Event('resize'));
  }, text / 100);
}

const jobs = [];
const SCREENS = ['title-new', 'title-full', 'levels-new', 'levels-full', 'skins-new', 'skins-full', 'play-new', 'play-full', 'pause-new', 'pause-full', 'over-new', 'over-full'];
const MAIN = { title: 'title', levels: 'levels', skins: 'skins', play: 'playing', pause: 'paused', over: 'over' };
const wanted = SIZES.filter(([w, h]) => !ONLY || ONLY.test(`${w}x${h}`));

for (const sizes of [wanted.filter((_, i) => i % 2 === 0 && _[2]), wanted.filter((_, i) => i % 2 && _[2]), wanted.filter((s) => !s[2])]) if (sizes.length) {
  jobs.push([`sizes ${sizes.map((s) => s.slice(0, 2).join('x'))}`, async () => {
    const touch = sizes[0][2], game = await open(sizes[0][0], sizes[0][1], touch), no = await open(sizes[0][0], sizes[0][1], touch, { init: [NO_3D] });
    const album = SHOTS && await (await browser.newContext()).newPage();
    for (const [w, h] of sizes) for (const text of [100, 200]) {
      const size = `${w}x${h}-${text}`, pics = [];
      await resize(game.page, w, h, text);
      for (const name of SCREENS) {
        await game.page.evaluate(setScreen, { name, draw: !!SHOTS });
        if (SHOTS) pics.push([name, await game.page.screenshot({ type: 'jpeg', quality: 72 })]);
        report(`${size} ${name}`, await game.page.evaluate(inspect, { touch, screen: MAIN[name.split('-')[0]] }));
        // at the usual text size these screens have room, and must look as they always did
        if (text === 100 && Math.min(w, h) >= 360) check(`${size} ${name}`, await game.page.evaluate(() => !document.querySelector('.long')), 'turned into a scrolling page though it fits');
      }
      await resize(no.page, w, h, text);
      if (SHOTS) pics.push(['no-3d', await no.page.screenshot({ type: 'jpeg', quality: 72 })]);
      report(`${size} no-3d`, await no.page.evaluate(inspect, { touch, screen: '' }));
      if (SHOTS) await sheet(album, size, w, h, pics);
    }
    await game.close(); await no.close();
  }]);
}

/** All screens of one size on one picture. */
async function sheet(page, size, w, h, pics) {
  const tw = w > h ? 480 : 250, cols = w > h ? 3 : 7;
  await page.goto('about:blank');
  await page.setViewportSize({ width: cols * (tw + 8) + 8, height: 600 });
  await page.setContent(`<style>body{margin:8px;background:#555;font:13px sans-serif;color:#fff;width:${cols * (tw + 8)}px}figure{display:inline-block;margin:0 8px 8px 0;width:${tw}px;vertical-align:top}img{width:100%;display:block}</style>`
    + pics.map(([n, b]) => `<figure>${n}<img src="data:image/jpeg;base64,${b.toString('base64')}"></figure>`).join('').replace(/> </g, '><'));
  await page.screenshot({ path: path.join(SHOTS, `${size}.jpg`), type: 'jpeg', quality: 70, fullPage: true });
}

// Keys, as a person presses them. The loop stays stopped, so nobody dies meanwhile.
jobs.push(['keys', async () => {
  const { page, close } = await open(1366, 768, 0);
  const at = () => page.evaluate(() => document.activeElement.id);
  const on = () => page.evaluate(() => window.__abyss.screen);
  const ring = () => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none');
  const settle = () => page.waitForTimeout(350);        // arrows rest for 300 ms after a screen opens
  await settle();
  check('keys title', await at() === 'start-btn', 'the start button does not hold the focus');
  await page.keyboard.press('Enter'); await settle();
  check('keys start', await on() === 'playing', 'OK does not start the game');
  await page.mouse.move(600, 300); await page.mouse.down(); await page.mouse.up();
  await page.keyboard.press('Tab');
  check('keys play, Tab', await at() === 'pause-btn' && await ring(), `Tab gives no visible focus on the pause button (focus: ${await at()})`);
  await page.keyboard.press('Enter'); await settle();
  check('keys play, OK on the pause button', await on() === 'paused', 'the focused pause button does not answer to OK');
  if (await on() !== 'paused') { await page.keyboard.press('Escape'); await settle(); }
  check('keys pause', await at() === 'resume-btn', 'the resume button does not hold the focus');
  await page.keyboard.press('ArrowDown');
  check('keys pause, down', await at() === 'mute-btn-pause' && await ring(), 'down does not go to the sound button');
  await page.keyboard.press('Escape'); await settle();
  check('keys resume', await on() === 'playing', 'Escape does not resume');
  // fly on without steering until the run ends, then play again with OK
  await page.evaluate(() => { const g = window.__abyss; for (let i = 0; i < 36000 && g.screen === 'playing'; i++) g.update(1 / 60); });
  check('keys end of a run', await on() === 'dying', 'a run without steering never ends');
  await page.waitForTimeout(1100);
  check('keys game over', await on() === 'over' && await at() === 'retry-btn', 'Descend again does not hold the focus');
  await page.keyboard.press('Enter'); await settle();
  check('keys again', await on() === 'playing', 'OK does not start the next run');
  await close();
}]);

// No 3D with a remote: the one link must have the focus, and show it.
jobs.push(['no-3d focus', async () => {
  const { page, close } = await open(1920, 1080, 0, { init: [NO_3D] });
  await page.waitForTimeout(200);
  const has = () => page.evaluate(() => { const a = document.activeElement; return !!a.closest('#no-3d') && a.tagName === 'A'; });
  check('no-3d focus', await has(), 'nothing holds the focus, so a remote cannot press the link');
  await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  if (!await has()) await page.keyboard.press('Tab');
  check('no-3d ring', await has() && await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none'), 'the focused link shows no ring');
  await close();
}]);

// The browser's own text size setting, at 200%.
jobs.push(['text setting', async () => {
  const big = await chromium.launch({ args: [...GL, '--blink-settings=defaultFontSize=32'] });
  for (const [w, h, touch, least] of [[360, 740, 1, 32], [1366, 768, 0, 26]]) {
    const { page, close } = await open(w, h, touch, { from: big });
    const px = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    check(`text setting ${w}x${h}`, px >= least, `large text in the browser settings does nothing (text stays ${px} px)`);
    await close();
  }
  await big.close();
}]);

// Less motion: nothing may depend on an animation to be seen. A plain fade is fine.
jobs.push(['less motion', async () => {
  for (const [w, h, touch] of [[360, 740, 1], [1366, 768, 0]]) {
    const { page, close } = await open(w, h, touch, { reducedMotion: 'reduce', moves: true });
    for (const name of ['title-full', 'play-full', 'pause-new', 'over-full']) {
      await page.evaluate(setScreen, { name, draw: false });
      const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.animationName || !/opacity|visibility|color/.test(a.transitionProperty)).map((a) => a.animationName || a.transitionProperty));
      check(`${w}x${h} less motion ${name}`, !moving.length, `still moves: ${moving}`);
      await page.waitForFunction(() => !document.getAnimations().length, null, { polling: 100 });
      await page.waitForTimeout(100);
      report(`${w}x${h} less motion ${name}`, await page.evaluate(inspect, { touch, screen: MAIN[name.split('-')[0]] }));
    }
    await close();
  }
}]);

// Three at a time: more only makes a busy computer slower.
const todo = ONLY ? jobs.filter(([name]) => name.startsWith('sizes')) : jobs;
await Promise.all([0, 1, 2].map(async () => {
  for (let j = todo.shift(); j; j = todo.shift()) {
    try { await j[1](); } catch (e) { faults.push(`${j[0]}: did not finish: ${String(e).slice(0, 300)}`); }
  }
}));
await browser.close();
server.close();

for (const f of faults) console.log(`✖ ${f}`);
console.log(`${screens} checks, ${faults.length} faults`);
process.exitCode = faults.length ? 1 : 0;
