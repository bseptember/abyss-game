// ═══════════════════════════════════════════════════════════
//  A B Y S S  —  Infinite Descent
//  The rules, the screens and the loop. Drawing is in world.ts
//  and shaders.ts, sound in audio.ts. No downloaded assets.
// ═══════════════════════════════════════════════════════════

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { AudioEngine } from './audio';
import { GradeShader } from './shaders';
import { World, type Frame } from './world';
import { titleLayout } from './title-layout';
import { THEMES } from './themes';
import * as R from './rules';
import {
  BEST_KEY, LEVELS, SKINS, boardKey, goalLine, levelLock, levelUnlocked, loadProgress, recordRun, saveProgress,
  skinLock, skinUnlocked, type LevelId, type LevelInfo, type SkinId, type SkinInfo, type Progress,
} from './progress';
import './style.css';

// ─── Rules ─────────────────────────────────────────────────

const {
  CLASSIC, GATE_POOL, GATE_SPACING, GATE_INITIAL_GAP, GATE_MIN_GAP, GATE_GAP_SHRINK, GATE_FIRST_Z,
  PLAYER_MAX_R, PLAYER_SMOOTH, PLAYER_AHEAD, SPEED_INIT, SPEED_MAX, SPEED_ACCEL, TAU,
} = R;

const TOUCH_AIM_SENS = 1.35; // relative-drag gain (screen fractions → aim)
const KEY_AIM_SPEED = 1.8;   // keyboard aim travel per second (screen fractions)

const DEPTH_MILESTONES = [250, 500, 1000, 2000, 3500, 5000, 7500, 10000, 15000, 20000];

const LB_MAX = 10;

// ─── Device ────────────────────────────────────────────────

const IS_MOBILE = matchMedia('(max-width: 768px), (pointer: coarse)').matches;
const USE_RELATIVE_AIM = matchMedia('(pointer: coarse)').matches || IS_MOBILE;
const REDUCE_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOW_POWER = IS_MOBILE || (navigator.hardwareConcurrency || 8) <= 4;
const IS_TV = /Tizen|SMART-TV|SmartTV|Web0S|NetCast|BRAVIA|AFT[A-Z]|GoogleTV|Android TV/i.test(navigator.userAgent);
const MAX_DPR = LOW_POWER ? 1.25 : 1.75;
// Adaptive resolution: if frames stay slow, step the render scale down toward
// ADAPT_MIN_DPR; if they recover, step back up. The rules run on real time, so
// only sharpness changes.
const ADAPT_MIN_DPR = 0.75;
const ADAPT_STEP = 0.85;
const ADAPT_SLOW_FRAME = 1 / 46;
const ADAPT_FAST_FRAME = 1 / 56;

// ─── Small helpers ─────────────────────────────────────────

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const smooth = (t: number) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const $ = (id: string) => document.getElementById(id) as HTMLElement;

function haptic(pattern: number | number[]) {
  try {
    if (USE_RELATIVE_AIM && 'vibrate' in navigator) navigator.vibrate(pattern);
  } catch { /* unsupported */ }
}

function setPanelVisible(el: HTMLElement, visible: boolean) {
  el.classList.toggle('hidden', !visible);
  el.setAttribute('aria-hidden', visible ? 'false' : 'true');
  if ('inert' in el) (el as HTMLElement & { inert: boolean }).inert = !visible;
}

// ─── Leaderboard (kept on this device) ─────────────────────

interface LeaderboardEntry {
  id: string;
  score: number;
  depth: number;
  date: string;
}

function getLeaderboard(level: LevelId): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(boardKey(level));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is LeaderboardEntry => e && typeof e.score === 'number')
      .map((e) => ({
        id: typeof e.id === 'string' ? e.id : `${e.score}-${e.depth}-${e.date}`,
        score: e.score,
        depth: e.depth,
        date: e.date,
      }))
      .slice(0, LB_MAX);
  } catch { return []; }
}

/** Returns entry id when inserted, or null if skipped. */
function addToLeaderboard(level: LevelId, score: number, depth: number): string | null {
  if (score <= 0) return null;

  const entries = getLeaderboard(level);
  const entry: LeaderboardEntry = {
    id: `${Date.now()}-${score}-${Math.random().toString(36).slice(2, 8)}`,
    score,
    depth: Math.floor(depth),
    date: new Date().toLocaleDateString(),
  };
  entries.push(entry);
  entries.sort((a, b) => b.score - a.score);
  const trimmed = entries.slice(0, LB_MAX);
  try { localStorage.setItem(boardKey(level), JSON.stringify(trimmed)); } catch { /* ok */ }
  return trimmed.some((e) => e.id === entry.id) ? entry.id : null;
}

function renderLeaderboard(listEl: HTMLElement, level: LevelId, highlightId: string | null) {
  const entries = getLeaderboard(level);
  listEl.textContent = '';

  if (entries.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'lb-empty';
    empty.textContent = 'No runs yet';
    listEl.appendChild(empty);
    return;
  }

  const span = (cls: string, text: string) => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  };
  let current: HTMLElement | null = null;
  entries.forEach((entry, i) => {
    const li = document.createElement('li');
    if (highlightId && entry.id === highlightId) { li.classList.add('lb-current'); current = li; }
    li.appendChild(span('lb-rank', String(i + 1)));
    li.appendChild(span('lb-score', String(entry.score)));
    li.appendChild(span('lb-depth', `${entry.depth} m`));
    listEl.appendChild(li);
  });
  listEl.scrollTop = 0;
  if (current) {
    const li = current as HTMLElement;
    const below = li.offsetTop + li.offsetHeight - listEl.offsetTop - listEl.clientHeight;
    if (below > 0) listEl.scrollTop = below + 4;
  }
}

// ─── Screens ───────────────────────────────────────────────

type ScreenName = 'title' | 'levels' | 'skins' | 'playing' | 'paused' | 'dying' | 'over';

const levelName = (id: LevelId) => LEVELS.find((l) => l.id === id)!.name;

/** A small drawing of each level's obstacle: hot is closed, white is the way. */
const ICONS: Record<LevelId, string> = {
  shaft: '<circle class="i-ring" cx="24" cy="24" r="19"/><path class="i-hot" d="M24 24 38 11M24 24 38 37M24 24 12 9M24 24 5 24M24 24 12 39"/><path class="i-way" d="M38.3 11.5A19 19 0 0 1 38.3 36.5"/>',
  caves: '<circle class="i-ring" cx="24" cy="24" r="19"/><circle class="i-hot" cx="28" cy="21" r="10"/><circle class="i-way" cx="28" cy="21" r="7"/><path class="i-hot" d="M18 21C12 18 9 14 9 12M25 31C22 37 18 40 14 40M36 27C40 29 42 33 42 34"/>',
  brass: '<circle class="i-ring" cx="24" cy="24" r="19"/><path class="i-hot i-fill" d="M24 24 17 6.5 31 6.5ZM24 24 42.7 27.5 35.7 39.6ZM24 24 12.3 39.6 5.3 27.5Z"/><circle class="i-hot" cx="24" cy="24" r="5"/>',
  glacier: '<circle class="i-ring" cx="24" cy="24" r="19"/><path class="i-hot" d="M7 33 33 7M15 41 41 15M9 22 22 9M26 39 39 26"/><path class="i-way" d="M11 37 37 11"/>',
  reactor: '<circle class="i-ring" cx="24" cy="24" r="19"/><circle class="i-hot" cx="24" cy="24" r="7"/><circle class="i-way" cx="24" cy="24" r="11"/><circle class="i-hot" cx="24" cy="24" r="15"/>',
};

class UI {
  private startScreen = $('start-screen');
  private hud = $('hud');
  private pauseScreen = $('pause-screen');
  private gameOver = $('game-over');
  private scoreEl = $('score');
  private depthEl = $('depth-value');
  private speedFill = $('speed-fill');
  private finalScoreEl = $('final-score');
  private scoreUnitEl = $('score-unit');
  private newRecordEl = $('new-record');
  private startBestEl = $('start-best');
  private runStatsEl = $('run-stats');
  private startBtn = $('start-btn');
  private retryBtn = $('retry-btn');
  private resumeBtn = $('resume-btn');
  private tutorialEl = $('tutorial');
  private leaderboardList = $('leaderboard-list');
  private flashEl = $('screen-flash');
  private milestoneEl = $('milestone');
  private levelScreen = $('level-screen');
  private skinScreen = $('skin-screen');
  private levelList = $('level-list');
  private skinList = $('skin-list');
  private no3d = $('no-3d');
  private tutorialTimer = 0;
  private flashTimer = 0;
  private scorePulseTimer = 0;
  private milestoneTimer = 0;
  private shownScore = -1;
  private shownDepth = -1;
  private depthAt = 0;
  private shownSpeed = -1;

  constructor() {
    if (USE_RELATIVE_AIM) {
      $('controls-detail').textContent = 'Drag anywhere on the screen to steer.';
      $('tutorial-sub').textContent = 'Drag anywhere on the screen';
    } else if (IS_TV) {
      $('controls-detail').textContent = 'Arrows on your remote steer. Back pauses.';
      $('tutorial-sub').textContent = 'Hold the arrows on your remote';
    }
    window.addEventListener('resize', () => this.fit());
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts) fonts.ready.then(() => this.fit()).catch(() => { /* ok */ });
  }

  /** Large text or a very small screen: a panel whose pieces no longer fit becomes a page that scrolls. */
  fit() {
    let any = false;
    document.body.classList.remove('long');
    for (const p of [this.startScreen, this.levelScreen, this.skinScreen, this.pauseScreen, this.gameOver, this.no3d]) {
      const at = p.scrollTop;
      p.classList.remove('long');
      if (p.classList.contains('hidden')) continue;
      const long = p.scrollHeight > p.clientHeight + 1 || this.crowded(p);
      p.classList.toggle('long', long);
      p.scrollTop = at;
      any = any || long;
    }
    document.body.classList.toggle('long', any);
  }

  /** Nothing sticks out, but do pieces lie on each other, or is the list too low for one card? */
  private crowded(p: HTMLElement): boolean {
    if (p === this.levelScreen) {
      const tallest = Math.max(0, ...Array.from(this.levelList.children).map((c) => (c as HTMLElement).offsetHeight));
      return this.levelList.clientHeight < tallest + 12;
    }
    const foot = this.startScreen.querySelector('.start-foot')!;
    if (p === this.startScreen && foot.getBoundingClientRect().top < innerHeight * titleLayout(innerWidth / innerHeight).bottom) return true;   // on the 3D letters
    const pick = p === this.gameOver ? '.over-main > *:not(.hidden):not(#unlocked), .unlock, #board-title, #leaderboard-list, .over-actions'
      : p === this.pauseScreen ? '#pause-screen .word, #quit-btn, #score, #depth, #fs-btn'
      : p === this.startScreen ? '.subtitle, #fs-btn' : '';
    if (!pick) return false;
    // what is in each piece, not the empty room beside it; the results stand under each other anyway
    const own = p === this.gameOver ? '.over-main > *' : '#hud *';
    const boxes = Array.from(document.querySelectorAll(pick)).map((e) => {
      const r = document.createRange();
      r.selectNodeContents(e);
      const { left, top, right, bottom } = (e.matches('button, .unlock, #leaderboard-list') ? e : r).getBoundingClientRect();
      return { left, top, right, bottom, own: e.matches(own) };
    });
    return boxes.some((a, i) => boxes.some((b, j) => j > i && !(a.own && b.own)
      && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
  }

  /** This browser cannot draw 3D: say so, with the one link ready for a remote's OK. */
  showNo3d() {
    setPanelVisible(this.startScreen, false);
    setPanelVisible(this.no3d, true);
    this.fit();
    const keyMode = () => document.documentElement.classList.add('key-mode');
    if (IS_TV) keyMode();
    window.addEventListener('keydown', keyMode);
    this.focusSoon(this.no3d.querySelector<HTMLElement>('a')!);
  }

  onPress(id: string, fn: () => void) {
    $(id).addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  }

  syncMute(muted: boolean) {
    for (const id of ['mute-btn-start', 'mute-btn-pause']) {
      $(id).textContent = muted ? 'Sound off' : 'Sound on';
      $(id).setAttribute('aria-pressed', muted ? 'true' : 'false');
    }
  }

  show(name: ScreenName) {
    setPanelVisible(this.startScreen, name === 'title');
    setPanelVisible(this.hud, name === 'playing' || name === 'paused');
    setPanelVisible(this.pauseScreen, name === 'paused');
    setPanelVisible(this.gameOver, name === 'over');
    setPanelVisible(this.levelScreen, name === 'levels');
    setPanelVisible(this.skinScreen, name === 'skins');
    document.body.classList.toggle('picking', name === 'levels' || name === 'skins');
    document.body.classList.toggle('playing', name === 'playing' || name === 'dying');
    document.body.classList.toggle('paused', name === 'paused');
    this.fit();
    for (const p of [this.startScreen, this.skinScreen, this.pauseScreen, this.gameOver]) p.scrollTop = 0;
    if (name === 'title') this.focusSoon(this.startBtn);
    if (name === 'levels') this.focusSoon($('level-play'));
    if (name === 'skins') this.focusSoon($('skin-use'));
    if (name === 'paused') this.focusSoon(this.resumeBtn);
    if (name === 'over') this.focusSoon(this.retryBtn);
    if (name === 'playing' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private focusSoon(el: HTMLElement) {
    // Panels fade in, so the button cannot take focus until that settles. Poll briefly.
    let attempts = 0;
    const tryFocus = () => {
      attempts++;
      if (getComputedStyle(el).visibility !== 'hidden') {
        try { el.focus({ preventScroll: !el.closest('.long') }); } catch { /* ok */ }
        return;
      }
      if (attempts < 16) window.setTimeout(tryFocus, 40);
    };
    tryFocus();
  }

  /** Arrow keys walk between the buttons of the open screen. */
  moveFocus(dx: number, dy: number): boolean {
    const panel = [this.startScreen, this.levelScreen, this.skinScreen, this.pauseScreen, this.gameOver].find((p) => !p.classList.contains('hidden'));
    if (!panel) return false;
    const items = Array.from(panel.querySelectorAll<HTMLElement>('button, a[href]')).filter((e) => e.offsetWidth > 0);
    const now = document.activeElement as HTMLElement | null;
    if (!now || items.indexOf(now) < 0) { items[0]?.focus(); return true; }
    // the levels are one list: each press goes to the next card, also where the list is scrolled
    const next = dy && now.parentElement === this.levelList ? (dy > 0 ? now.nextElementSibling : now.previousElementSibling) : null;
    if (next) { (next as HTMLElement).focus(); return true; }
    const c = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width / 2, h: r.height / 2 }; };
    const a = c(now);
    let best: HTMLElement | null = null, bestD = Infinity;
    for (const e of items) {
      if (e === now) continue;
      const b = c(e);
      const along = (b.x - a.x) * dx + (b.y - a.y) * dy;
      // distance across, ignoring the part where the two boxes overlap
      const across = Math.max(0, dx ? Math.abs(b.y - a.y) - a.h - b.h : Math.abs(b.x - a.x) - a.w - b.w);
      if (along <= 4) continue;
      const d = along + across * 2.5 + (dx ? Math.abs(b.y - a.y) : Math.abs(b.x - a.x)) * 0.2;
      if (d < bestD) { bestD = d; best = e; }
    }
    if (best) { best.focus(); return true; }
    // No button that way: scroll on, so a remote can also read what is out of sight.
    for (const e of [panel, this.leaderboardList]) {
      if (!dy || !panel.contains(e) || e.scrollHeight <= e.clientHeight + 1) continue;
      const was = e.scrollTop;
      e.scrollTop = was + dy * e.clientHeight * 0.5;
      if (e.scrollTop !== was) return true;
    }
    return false;
  }

  mainAction(name: ScreenName): HTMLElement | null {
    return name === 'title' ? this.startBtn : name === 'paused' ? this.resumeBtn : name === 'over' ? this.retryBtn
      : name === 'levels' ? $('level-play') : name === 'skins' ? $('skin-use') : null;
  }

  /** The title says what to go for, and its two doors what is chosen now. */
  setChoices(p: Progress) {
    $('goal').textContent = goalLine(p);
    $('level-now').textContent = levelName(p.level);
    $('skin-now').textContent = SKINS.find((s) => s.id === p.skin)!.name;
  }

  private card(cls: string, on: boolean, locked: boolean, fn: () => void) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `${cls}${on ? ' on' : ''}${locked ? ' locked' : ''}`;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  private line(cls: string, text: string) {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    return s;
  }

  renderLevels(p: Progress, look: LevelId, pick: (id: LevelId) => void) {
    const at = this.levelList.scrollTop;
    this.levelList.textContent = '';
    for (const l of LEVELS) {
      const locked = !levelUnlocked(p, l.id), b = this.card('level-card', l.id === look, locked, () => pick(l.id));
      b.dataset.id = l.id;
      const icon = document.createElement('span');
      icon.className = `level-icon lv-${l.id}`;
      icon.innerHTML = `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">${ICONS[l.id]}</svg>`;
      const text = document.createElement('span');
      text.className = 'card-text';
      const best = p.depth[l.id] || 0;
      text.appendChild(this.line('card-name', l.name));
      text.appendChild(this.line('card-blurb', l.blurb));
      text.appendChild(this.line('card-state', locked ? `Locked. ${levelLock(p, l.id)}` : best ? `Best ${best} m` : 'Open. Not flown yet'));
      b.appendChild(icon);
      b.appendChild(text);
      this.levelList.appendChild(b);
    }
    this.levelList.scrollTop = at;
    const play = $('level-play'), open = levelUnlocked(p, look);
    play.textContent = open ? 'Play' : 'Locked';
    play.setAttribute('aria-disabled', open ? 'false' : 'true');
    play.setAttribute('aria-label', open ? `Play ${levelName(look)}` : `${levelName(look)} is locked. ${levelLock(p, look)}`);
  }

  /** Puts the chosen card in sight and gives it the focus back after a redraw. */
  keepInView(list: 'level' | 'skin', id: string) {
    const el = (list === 'level' ? this.levelList : this.skinList).querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest' });
  }

  renderSkins(p: Progress, look: SkinId, pick: (id: SkinId) => void) {
    this.skinList.textContent = '';
    for (const k of SKINS) {
      const locked = !skinUnlocked(p, k.id), b = this.card('skin-card', k.id === look, locked, () => pick(k.id));
      b.dataset.id = k.id;
      b.appendChild(this.line('card-name', k.name));
      b.appendChild(this.line('card-state', locked ? 'Locked' : k.id === p.skin ? 'Flying' : 'Open'));
      this.skinList.appendChild(b);
    }
    const s = SKINS.find((k) => k.id === look)!, open = skinUnlocked(p, look);
    $('skin-about').textContent = open ? s.blurb : `${s.blurb} ${skinLock(p, look)}.`;
    const use = $('skin-use');
    use.textContent = !open ? 'Locked' : look === p.skin ? 'Flying it' : 'Fly this';
    use.setAttribute('aria-disabled', open ? 'false' : 'true');
    this.fit();
  }

  /** `stay`: someone who never passed a gate keeps the words until the first one is behind them. */
  showTutorial(stay: boolean) {
    setPanelVisible(this.tutorialEl, true);
    clearTimeout(this.tutorialTimer);
    if (!stay) this.tutorialTimer = window.setTimeout(() => this.hideTutorial(), 5200);
  }

  hideTutorial() {
    clearTimeout(this.tutorialTimer);
    setPanelVisible(this.tutorialEl, false);
  }

  showGameOver(level: LevelId, score: number, best: number, depth: number, isNewBest: boolean, nearMiss: number, won: { levels: LevelInfo[]; skins: SkinInfo[] }) {
    const got = [...won.levels.map((l) => `New level: ${l.name}`), ...won.skins.map((k) => `New skin: ${k.name}`)];
    const unlocked = $('unlocked');
    unlocked.textContent = '';
    for (const t of got) unlocked.appendChild(this.line('unlock', t));
    unlocked.classList.toggle('hidden', !got.length);
    unlocked.setAttribute('aria-hidden', got.length ? 'false' : 'true');
    $('board-title').textContent = level === 'shaft' ? 'Top 10 on this device' : `Top 10: ${levelName(level)}`;
    this.finalScoreEl.textContent = String(score);
    this.scoreUnitEl.textContent = score === 1 ? 'gate' : 'gates';
    this.runStatsEl.textContent = '';
    for (const [value, label] of [
      [`${Math.floor(depth)} m`, 'Depth'],
      [String(nearMiss), nearMiss === 1 ? 'Near miss' : 'Near misses'],
      [String(best), 'Best'],
    ]) {
      const cell = document.createElement('div'), v = document.createElement('span'), l = document.createElement('span');
      cell.className = 'stat-cell';
      v.className = 'stat-value';
      v.textContent = value;
      l.className = 'stat-label';
      l.textContent = label;
      cell.appendChild(v);
      cell.appendChild(l);
      this.runStatsEl.appendChild(cell);
    }
    this.newRecordEl.classList.toggle('hidden', !isNewBest);
    this.newRecordEl.setAttribute('aria-hidden', isNewBest ? 'false' : 'true');
    const id = addToLeaderboard(level, score, depth);
    this.show('over');
    renderLeaderboard(this.leaderboardList, level, id);
    this.gameOver.classList.remove('landing');
    this.fit();                             // now that the results are in
    void this.gameOver.offsetWidth;
    this.gameOver.classList.add('landing');
  }

  setBest(best: number) {
    this.startBestEl.textContent = best > 0 ? `Best ${best}` : '';
    this.startBestEl.classList.toggle('hidden', best <= 0);
    this.startBestEl.setAttribute('aria-hidden', best > 0 ? 'false' : 'true');
  }

  // The page is only touched when a number really changes: layout is dear on a cheap phone.
  updateScore(score: number) {
    if (score === this.shownScore) return;
    this.shownScore = score;
    this.scoreEl.textContent = String(score);
  }

  updateDepth(depth: number) {
    const d = Math.floor(depth), now = performance.now();
    if (d === this.shownDepth || (depth > 0 && now - this.depthAt < 120)) return;
    this.depthAt = now;
    this.shownDepth = d;
    this.depthEl.textContent = String(d);
  }

  updateSpeed(t: number) {
    const s = Math.round(clamp01(t) * 100);
    if (s === this.shownSpeed) return;
    this.shownSpeed = s;
    this.speedFill.style.transform = `scaleX(${s / 100})`;
  }

  pulseScore() {
    this.scoreEl.classList.add('score-pulse');
    clearTimeout(this.scorePulseTimer);
    this.scorePulseTimer = window.setTimeout(() => this.scoreEl.classList.remove('score-pulse'), 130);
  }

  flashDeath() {
    if (REDUCE_MOTION) return;
    this.flashEl.classList.remove('flash-death');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('flash-death');
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => this.flashEl.classList.remove('flash-death'), 720);
  }

  showMilestone(text: string) {
    this.hideTutorial();
    this.milestoneEl.textContent = text;
    this.milestoneEl.classList.remove('hidden', 'milestone-show');
    void this.milestoneEl.offsetWidth; // restart animation
    this.milestoneEl.classList.add('milestone-show');
    clearTimeout(this.milestoneTimer);
    this.milestoneTimer = window.setTimeout(() => this.hideMilestone(), 1500);
  }

  hideMilestone() {
    clearTimeout(this.milestoneTimer);
    this.milestoneEl.classList.add('hidden');
    this.milestoneEl.classList.remove('milestone-show');
  }
}

// ─── Game ──────────────────────────────────────────────────

type Gate = R.Gate;

class AbyssGame {
  private renderer!: THREE.WebGLRenderer;
  private world!: World;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private grade: ShaderPass | null = null;
  private usePost = false;

  private screen: ScreenName = 'title';
  private raf = 0;
  private lastTime = 0;
  private clock = 0;                       // seconds, drives idle motion
  private tabHidden = false;
  private skip = false;

  // Run
  private gates: Gate[] = [];
  private titleGates: Gate[] = [];
  private gateFarZ = 0;
  private gapSize = GATE_INITIAL_GAP;
  private lastGapAngle = 0;
  private path: R.Path = { x: 0, y: 0, angle: 0 };
  private dealt = 0;                       // gates set up so far in this run
  private progress: Progress;
  private level: LevelId = 'shaft';        // the level being flown, or shown behind the menus
  private look: SkinId = 'lamp';           // the craft being shown in the picker
  private opened = false;                  // this run has already earned the next level
  private score = 0;
  private bestScore = 0;
  private depth = 0;
  private speed = SPEED_INIT;
  private cameraZ = 0;
  private prevZ = 0;
  private shaftBase = 0;                   // keeps the rock continuous from one run to the next
  private playerX = 0;
  private playerY = 0;
  private targetX = 0;
  private targetY = 0;
  private milestoneIdx = 0;
  private nearMissCount = 0;
  private beatBestThisRun = false;

  // Feel
  private runTime = 0;
  private dive = 0;                        // 0 title framing .. 1 in flight
  private fromTitle = false;
  private bank = 0;
  private pitch = 0;
  private camLeanX = 0;
  private camLeanY = 0;
  private camRoll = 0;
  private shake = 0;
  private squeeze = 0;
  private kick = 0;
  private deathTime = 0;
  private hitGate: Gate | null = null;

  // Adaptive quality
  private dprCap = MAX_DPR;
  private frameEma = 1 / 60;
  private adaptClock = 0;
  private adaptGood = 0;
  private adaptDrops = 0;
  private adaptProbe: number | null = null;
  private adaptLocked = false;

  // Input
  private pointerX = 0.5;
  private pointerY = 0.5;
  private keys = new Set<string>();
  private dragActive = false;
  private dragOriginX = 0;
  private dragOriginY = 0;
  private aimAtDragStartX = 0.5;
  private aimAtDragStartY = 0.5;
  private screenSince = 0;

  private audio = new AudioEngine(LOW_POWER);

  constructor(private ui: UI) {
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* blocked */ }
    this.progress = loadProgress(store || { getItem: () => null, setItem: () => { /* nowhere to keep it */ } });
    this.bestScore = this.progress.score[this.progress.level] || 0;
  }

  private save() {
    try { saveProgress(window.localStorage, this.progress); } catch { /* ok */ }
  }

  init(): boolean {
    const canvas = $('game-canvas') as HTMLCanvasElement;
    THREE.ColorManagement.enabled = false;       // colours are authored as they appear on screen
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
    } catch {
      return false;
    }
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x030608);
    // Asking a shader for its errors waits until it is built; test builds still ask.
    this.renderer.debug.checkShaderErrors = import.meta.env.MODE !== 'production';
    this.sizeCanvas();                           // before anything is drawn: a later change would wait for it
    this.world = new World(this.renderer, LOW_POWER, GATE_POOL);

    if (!LOW_POWER) this.buildPost();
    this.sizeView();

    for (let i = 0; i < GATE_POOL; i++) this.gates.push(R.newGate());
    for (let i = 0; i < 6; i++) this.titleGates.push(R.newGate());
    this.showLevel(this.progress.level);
    this.world.setSkin(this.progress.skin);
    this.look = this.progress.skin;
    this.ui.setChoices(this.progress);

    this.ui.syncMute(this.audio.isMuted());
    this.ui.setBest(this.bestScore);
    this.setupPointer(canvas);
    this.setupKeys();
    this.setupButtons();
    this.setupHistory();

    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('orientationchange', () => window.setTimeout(() => this.onResize(), 250));
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('blur', () => { this.keys.clear(); if (this.screen === 'playing') this.pause(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.screen === 'playing') this.pause(); });
    canvas.addEventListener('webglcontextrestored', () => {
      this.world.bakeRock();
      if (this.screen === 'paused') this.renderStill();      // the loop draws nothing while paused
    });

    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts) fonts.load('40px "Abyss Stencil"').then(() => { if (this.screen === 'playing') this.placeMark(); }).catch(() => { /* ok */ });

    this.go('title');
    this.answerEarlyPress();
    this.lastTime = performance.now();
    this.loop();
    return true;
  }

  /** The title's buttons are on screen before this script is: index.html keeps the last one pressed until now. */
  private answerEarlyPress() {
    const take = (window as unknown as { abyssEarly?: () => string }).abyssEarly, id = take ? take() : '';
    if (!id || document.hidden) return;
    $(id).click();
    // Some phones only let sound begin inside a press, so the next one wakes it if it is still asleep.
    const on = ['touchend', 'click', 'keydown'];
    const wake = () => { on.forEach((t) => window.removeEventListener(t, wake, true)); this.audio.wake(); };
    on.forEach((t) => window.addEventListener(t, wake, true));
  }

  private buildPost() {
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.world.scene, this.world.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.55, 0.86);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader as any);
    this.composer.addPass(this.grade);
    this.usePost = true;
  }

  // ─── Moving between screens ──────────

  private go(name: ScreenName) {
    this.screen = name;
    this.screenSince = performance.now();
    this.ui.show(name);
  }

  // ─── Levels and craft ────────────────

  /** Puts a level behind the menus: its rock, its obstacle and its sound. */
  private showLevel(id: LevelId) {
    this.level = id;
    this.world.setLevel(id);
    this.audio.setPlace(THEMES[id].sound);
    const special = THEMES[id].special;
    this.titleGates.forEach((g, i) => {
      g.gapAngle = i * 1.15 + 0.4;
      g.gapSize = Math.PI * (0.62 - i * 0.04);
      g.active = true;
      g.passed = false;
      g.kind = i % 2 ? R.CLASSIC : special;
      g.dir = i % 4 ? 1 : -1;
      g.v = 30;
      // a fixed, handsome pose for each kind
      if (g.kind === R.IRIS) { g.a = Math.cos(g.gapAngle) * 2.5; g.b = Math.sin(g.gapAngle) * 2.5; g.c = 3.4; }
      else if (g.kind === R.TURBINE) { g.a = g.gapAngle; g.b = 0.46; }
      else if (g.kind === R.JAWS) { g.a = g.gapAngle; g.b = i ? -1.5 : 1.2; g.c = 2.4; }
      else if (g.kind === R.RINGS) { g.a = i % 4 ? 0 : 3.4; g.b = i % 4 ? 3.2 : 6.4; }
    });
  }

  private openPicker(name: 'levels' | 'skins') {
    if (this.screen !== 'title') return;
    this.audio.resume();
    this.audio.press();
    if (name === 'levels') this.ui.renderLevels(this.progress, this.level, (id) => this.lookLevel(id));
    else {
      this.look = this.progress.skin;
      this.ui.renderSkins(this.progress, this.look, (id) => this.lookSkin(id));
    }
    this.holdHistory(1);
    this.go(name);
  }

  private closePicker() {
    if (this.screen !== 'levels' && this.screen !== 'skins') return;
    // a locked level was only being looked at
    if (this.level !== this.progress.level) this.showLevel(this.progress.level);
    this.world.setSkin(this.progress.skin);
    this.ui.setChoices(this.progress);
    this.ui.setBest(this.bestScore);
    this.go('title');
    this.settleHistory();
  }

  private lookLevel(id: LevelId) {
    if (this.screen !== 'levels') return;
    this.audio.tick();
    this.showLevel(id);
    if (levelUnlocked(this.progress, id)) {
      this.progress.level = id;
      this.bestScore = this.progress.score[id] || 0;
      this.save();
    }
    this.ui.renderLevels(this.progress, id, (x) => this.lookLevel(x));
    this.ui.keepInView('level', id);
  }

  private lookSkin(id: SkinId) {
    if (this.screen !== 'skins') return;
    this.audio.tick();
    this.look = id;
    this.world.setSkin(id);
    this.ui.renderSkins(this.progress, id, (x) => this.lookSkin(x));
    this.ui.keepInView('skin', id);
  }

  private useSkin() {
    if (this.screen !== 'skins' || !skinUnlocked(this.progress, this.look)) return;
    this.audio.press();
    this.progress.skin = this.look;
    this.save();
    this.closePicker();
  }

  private start() {
    const s = this.screen;
    if (s !== 'title' && s !== 'over' && s !== 'levels') return;
    if (s === 'levels' && !levelUnlocked(this.progress, this.level)) return;
    this.audio.resume();
    this.audio.press();
    this.audio.startFall();

    this.fromTitle = this.screen === 'title';
    this.shaftBase += this.cameraZ;          // the rock carries on from where it was
    this.holdHistory();

    this.score = 0;
    this.depth = 0;
    this.speed = SPEED_INIT;
    this.cameraZ = 0;
    this.prevZ = 0;
    this.playerX = this.playerY = this.targetX = this.targetY = 0;
    this.pointerX = this.pointerY = 0.5;
    this.gapSize = GATE_INITIAL_GAP;
    this.milestoneIdx = 0;
    this.nearMissCount = 0;
    this.beatBestThisRun = false;
    this.runTime = 0;
    this.dive = 0;
    this.bank = this.pitch = this.shake = this.squeeze = this.kick = 0;
    this.camLeanX = this.camLeanY = this.camRoll = 0;
    this.hitGate = null;
    this.dragActive = false;

    this.gateFarZ = GATE_FIRST_Z + (GATE_POOL - 1) * GATE_SPACING;
    this.lastGapAngle = Math.random() * TAU;
    if (this.level !== this.progress.level) this.showLevel(this.progress.level);
    this.world.setSkin(this.progress.skin);
    this.bestScore = this.progress.score[this.level] || 0;
    const next = LEVELS[LEVELS.findIndex((l) => l.id === this.level) + 1];
    this.opened = !next || levelUnlocked(this.progress, next.id);
    this.dealt = 0;
    this.gates.forEach((g, i) => {
      g.z = GATE_FIRST_Z + i * GATE_SPACING;
      g.active = true;
      this.deal(g, i === 0 ? GATE_FIRST_Z - PLAYER_AHEAD : GATE_SPACING);
    });

    this.world.reset();
    this.placeMark();
    this.ui.hideMilestone();
    this.ui.updateScore(0);
    this.ui.updateDepth(0);
    this.ui.updateSpeed(0);
    this.go('playing');
    this.ui.showTutorial(!this.progress.total.gates);

    this.frameEma = 1 / 60;
    this.adaptClock = -2;                     // ~3 s warm-up: uploads cause start-up stalls
    this.adaptGood = 0;
    this.adaptProbe = null;
  }

  private pause() {
    if (this.screen !== 'playing') return;
    this.keys.clear();
    this.dragActive = false;
    this.audio.hush(true);
    this.go('paused');
  }

  /** `byBack`: Back closed the pause sheet, so no history may be written (Chrome would skip it). */
  private unpause(byBack = false) {
    if (this.screen !== 'paused') return;
    this.audio.resume();
    this.audio.hush(false);
    if (!byBack) this.holdHistory();
    this.lastTime = performance.now();
    this.go('playing');
  }

  /** Back to the title from pause or game over. */
  private home() {
    if (this.screen === 'title') return;
    this.audio.stopFall(0.15);
    this.ui.hideMilestone();
    this.ui.hideTutorial();
    this.world.reset();
    this.hitGate = null;
    this.shaftBase += this.cameraZ;
    this.cameraZ = 0;
    this.ui.setBest(this.bestScore);
    this.ui.setChoices(this.progress);
    this.go('title');
    this.settleHistory();
  }

  private die(gate: Gate) {
    if (this.screen !== 'playing') return;
    this.hitGate = gate;
    this.deathTime = 0;
    for (const g of this.gates) if (g.passed) g.active = false;   // the camera backs up past them
    this.keys.clear();
    this.dragActive = false;
    this.ui.hideMilestone();
    this.ui.hideTutorial();
    this.audio.shatter();
    this.ui.flashDeath();
    haptic([40, 30, 80]);
    this.shake = 1.1;
    this.world.shatter(this.playerX, this.playerY, this.cameraZ + PLAYER_AHEAD, this.speed);

    const isNewBest = this.score > 0 && this.score > this.bestScore;
    if (isNewBest) {
      this.bestScore = this.score;
      // the old key is still The Shaft's best, so nothing earlier is lost
      if (this.level === 'shaft') try { localStorage.setItem(BEST_KEY, String(this.bestScore)); } catch { /* ok */ }
    }
    const won = recordRun(this.progress, { level: this.level, depth: this.depth, score: this.score, near: this.nearMissCount });
    this.save();
    this.go('dying');
    const token = this.screenSince;
    window.setTimeout(() => {
      if (this.screen !== 'dying' || this.screenSince !== token) return;
      this.ui.showGameOver(this.level, this.score, this.bestScore, this.depth, isNewBest, this.nearMissCount, won);
      this.screen = 'over';
      this.screenSince = performance.now();
      if (isNewBest) {
        this.audio.newBest();
        haptic([18, 40, 18, 40, 60]);
      }
    }, 640);
  }

  // ─── Back button (phone, browser, TV) ─
  // While a run is open two history steps sit on top of the title. Back pauses,
  // Back again closes the pause sheet: Back never throws a run away or leaves the
  // game in the middle of one (the sheet's Title screen button does that).

  private at = 0;                          // the history step we stand on, as far as we know
  private away = false;                    // on our own way down to the title's step
  private lookAgain = 0;

  private setupHistory() {
    this.at = this.historyLevel();         // more than 0 after a reload in the middle of a run
    if (!this.at) try { history.replaceState({ abyss: 0 }, ''); } catch { /* ok */ }
    window.addEventListener('popstate', () => {
      const was = this.at;
      this.at = this.historyLevel();
      if (this.away) {
        this.away = false;
        // a new run or a menu was opened while we were on our way
        if (this.screen !== 'title') { this.holdHistory(this.screen === 'levels' || this.screen === 'skins' ? 1 : 2); return; }
      } else if (this.at < was) this.back();
      if (!this.away) this.settleHistory();
    });
    this.settleHistory();
  }

  private historyLevel() { const s = history.state as { abyss?: number } | null; return (s && s.abyss) || 0; }

  /** New steps, only ever after a touch or a key: Chrome's Back skips the others. */
  private holdHistory(top = 2) {
    if (this.away) return;                 // the steps are added on arrival
    try { for (let i = this.historyLevel() + 1; i <= top; i++) { history.pushState({ abyss: i }, ''); this.at = i; } } catch { /* ok */ }
  }

  /** The title stands on the lowest step, so one Back leaves. A run stands on the highest: a step
      that Back has used is walked up again (nothing new is written), so quick presses stay in too.
      A press can cancel our walk without a word, so look again a little later. */
  private settleHistory(looks = 3) {
    const n = this.historyLevel();
    if (this.screen === 'title') {
      if (n > 0 && !this.away) { this.at = 0; this.away = true; history.go(-n); }
    } else if (this.screen !== 'levels' && this.screen !== 'skins' && n < 2) {
      history.go(2 - n);
      clearTimeout(this.lookAgain);
      if (looks) this.lookAgain = window.setTimeout(() => this.settleHistory(looks - 1), 120);
    }
  }

  /** One level up. Returns false on the title, where Back may leave the game. */
  private back(): boolean {
    if (this.screen === 'title') return false;
    if (this.screen === 'playing') this.pause();
    else if (this.screen === 'paused') this.unpause(true);
    else if (this.screen === 'levels' || this.screen === 'skins') this.closePicker();
    else if (this.screen === 'over') this.home();
    return true;                           // as the craft breaks: nothing, the result is on its way
  }

  // ─── Input ───────────────────────────

  private setupButtons() {
    const ui = this.ui;
    ui.onPress('start-btn', () => this.start());
    ui.onPress('levels-btn', () => this.openPicker('levels'));
    ui.onPress('skins-btn', () => this.openPicker('skins'));
    ui.onPress('level-back', () => { this.audio.press(); this.closePicker(); });
    ui.onPress('skin-back', () => { this.audio.press(); this.closePicker(); });
    ui.onPress('level-play', () => this.start());
    ui.onPress('skin-use', () => this.useSkin());
    ui.onPress('retry-btn', () => this.start());
    ui.onPress('resume-btn', () => this.unpause());
    ui.onPress('pause-btn', () => this.pause());
    ui.onPress('quit-btn', () => { this.audio.press(); this.home(); });
    ui.onPress('home-btn', () => { this.audio.press(); this.home(); });
    const mute = () => {
      this.audio.setMuted(!this.audio.isMuted());
      ui.syncMute(this.audio.isMuted());
      this.audio.resume();
      this.audio.press();
    };
    ui.onPress('mute-btn-start', mute);
    ui.onPress('mute-btn-pause', mute);
  }

  private setupKeys() {
    const root = document.documentElement;
    const keyMode = (on: boolean) => root.classList.toggle('key-mode', on);
    keyMode(IS_TV || (matchMedia('(hover: none)').matches && !matchMedia('(pointer: coarse)').matches));
    window.addEventListener('pointerdown', () => keyMode(false), true);

    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    window.addEventListener('keydown', (e) => {
      const key = e.key, target = e.target as HTMLElement | null;
      if (key === 'Escape') {
        e.preventDefault();
        if (this.screen === 'paused') this.unpause(); else this.back();
        return;
      }
      if (key === 'Backspace' || key === 'GoBack' || key === 'BrowserBack' || key === 'XF86Back' || e.keyCode === 10009 || e.keyCode === 461) {
        if (this.back()) e.preventDefault();
        return;
      }
      if (this.screen === 'playing') {
        this.keys.add(key.toLowerCase());
        if (key === 'Tab') keyMode(true);
        // OK does nothing in flight, unless someone went to the pause button with Tab
        if ((key === ' ' || key === 'Enter') && !e.repeat && target && target.id === 'pause-btn') return;
        if (arrows[key] || key === ' ' || key === 'Enter') e.preventDefault();
        return;
      }
      if (arrows[key]) {
        e.preventDefault();
        keyMode(true);
        // A held steering key must not walk off the retry button as the run ends.
        if (e.repeat || performance.now() - this.screenSince < 300) return;
        if (this.ui.moveFocus(arrows[key][0], arrows[key][1])) this.audio.tick();
        return;
      }
      if (key === 'Tab') keyMode(true);
      if (key === 'Enter' || key === ' ') {
        const main = this.ui.mainAction(this.screen);
        const on = target && target.closest ? target.closest('a, button') : null;
        if (on && on !== main) return;          // a focused link or other button does its own job
        e.preventDefault();
        if (!e.repeat && main) main.click();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  private setupPointer(canvas: HTMLCanvasElement) {
    const setAbsolute = (x: number, y: number) => {
      this.pointerX = clamp01(x / innerWidth);
      this.pointerY = clamp01(y / innerHeight);
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'playing') return;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ok */ }
      if (USE_RELATIVE_AIM || e.pointerType === 'touch') {
        this.dragActive = true;
        this.dragOriginX = e.clientX;
        this.dragOriginY = e.clientY;
        this.aimAtDragStartX = this.pointerX;
        this.aimAtDragStartY = this.pointerY;
      } else {
        setAbsolute(e.clientX, e.clientY);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (this.screen !== 'playing') return;
      if (this.dragActive) {
        // Same scale on both axes so a thumb-length of travel steers equally
        // far up/down as left/right on a portrait phone.
        const span = Math.min(innerWidth, innerHeight);
        this.pointerX = clamp01(this.aimAtDragStartX + ((e.clientX - this.dragOriginX) / span) * TOUCH_AIM_SENS);
        this.pointerY = clamp01(this.aimAtDragStartY + ((e.clientY - this.dragOriginY) / span) * TOUCH_AIM_SENS);
      } else if (!USE_RELATIVE_AIM && e.pointerType !== 'touch') {
        setAbsolute(e.clientX, e.clientY);
      }
    });

    const endDrag = (e: PointerEvent) => {
      this.dragActive = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ok */ }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  }

  private pollKeys(dt: number) {
    const step = KEY_AIM_SPEED * dt, k = this.keys;
    if (k.has('a') || k.has('arrowleft')) this.pointerX = Math.max(0, this.pointerX - step);
    if (k.has('d') || k.has('arrowright')) this.pointerX = Math.min(1, this.pointerX + step);
    if (k.has('w') || k.has('arrowup')) this.pointerY = Math.max(0, this.pointerY - step);
    if (k.has('s') || k.has('arrowdown')) this.pointerY = Math.min(1, this.pointerY + step);
  }

  private onVisibility() {
    this.tabHidden = document.hidden;
    if (document.hidden) {
      if (this.screen === 'playing') this.pause();
      cancelAnimationFrame(this.raf);
      this.audio.suspend();
    } else {
      this.audio.wake();
      this.lastTime = performance.now();
      cancelAnimationFrame(this.raf);
      this.loop();
    }
  }

  // ─── Loop ────────────────────────────

  private loop = () => {
    if (this.tabHidden) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const raw = (now - this.lastTime) / 1000;

    if (this.screen === 'paused') { this.lastTime = now; return; }     // frozen frame stays up
    if (this.screen === 'over' && LOW_POWER) {                          // half rate behind the results
      this.skip = !this.skip;
      if (this.skip) return;
    }
    this.lastTime = now;
    const dt = Math.min(Math.max(raw, 0), 0.05);
    this.clock += dt;

    if (this.screen === 'playing') {
      this.adapt(raw);
      this.update(dt);
    }
    // update() may have ended the run
    const f = this.screen === 'title' ? this.titleFrame(dt) : this.screen === 'levels' ? this.levelFrame(dt)
      : this.screen === 'skins' ? this.skinFrame(dt) : this.screen === 'playing' ? this.playFrame(dt) : this.wreckFrame(dt);
    this.world.update(f);
    this.draw();
  };

  private draw() {
    if (this.usePost && this.composer && this.grade) {
      (this.grade.uniforms as any).uTime.value = this.clock;
      (this.grade.uniforms as any).uSqueeze.value = REDUCE_MOTION ? 0 : this.squeeze;
      this.composer.render();
    } else {
      this.renderer.render(this.world.scene, this.world.camera);
    }
  }

  private update(dt: number) {
    this.pollKeys(dt);
    this.runTime += dt;

    this.speed = Math.min(this.speed + SPEED_ACCEL * dt, SPEED_MAX);
    const speedT = (this.speed - SPEED_INIT) / (SPEED_MAX - SPEED_INIT);

    this.prevZ = this.cameraZ;
    this.cameraZ += this.speed * dt;
    this.depth += this.speed * dt;

    this.targetX = (0.5 - this.pointerX) * 2 * PLAYER_MAX_R;
    this.targetY = -(this.pointerY - 0.5) * 2 * PLAYER_MAX_R;
    this.playerX += (this.targetX - this.playerX) * PLAYER_SMOOTH * dt;
    this.playerY += (this.targetY - this.playerY) * PLAYER_SMOOTH * dt;
    const dist = Math.sqrt(this.playerX ** 2 + this.playerY ** 2);
    if (dist > PLAYER_MAX_R) {
      this.playerX *= PLAYER_MAX_R / dist;
      this.playerY *= PLAYER_MAX_R / dist;
    }

    this.audio.setFall(speedT);
    this.ui.updateDepth(this.depth);
    this.ui.updateSpeed(speedT);

    if (this.milestoneIdx < DEPTH_MILESTONES.length && this.depth >= DEPTH_MILESTONES[this.milestoneIdx]) {
      this.ui.showMilestone(`${DEPTH_MILESTONES[this.milestoneIdx]} m`);
      this.audio.depthMark();
      haptic([12, 30, 12]);
      this.milestoneIdx++;
    }
    const next = this.opened ? null : LEVELS[LEVELS.findIndex((l) => l.id === this.level) + 1];
    if (next && this.depth >= next.needs) {
      this.opened = true;
      this.ui.showMilestone(`${next.name} open`);
      this.audio.newBest();
    }
    // The next number is sprayed on only once the last one is behind the camera.
    if (this.milestoneIdx > 0 && this.depth > DEPTH_MILESTONES[this.milestoneIdx - 1] + 60) this.placeMark();

    this.updateGates(dt, speedT);
  }

  private placeMark() {
    if (this.milestoneIdx < DEPTH_MILESTONES.length) this.world.setMark(DEPTH_MILESTONES[this.milestoneIdx]);
  }

  /** Sets one gate up. `ahead` is how far past the one before it stands. */
  private deal(gate: Gate, ahead: number) {
    const index = this.dealt++, special = THEMES[this.level].special;
    if (special === CLASSIC) {
      // The Shaft deals as it always has: a bounded random step from the last gap.
      if (index > 0) this.lastGapAngle = R.nextGapAngle(this.lastGapAngle, this.speed, Math.random);
      gate.kind = CLASSIC;
      gate.gapAngle = this.lastGapAngle;
      gate.gapSize = this.gapSize;
      gate.passed = false;
      gate.flashTimer = 0;
      return;
    }
    R.placeGate(gate, this.path, R.kindAt(special, index), {
      index, speed: this.speed, gapSize: this.gapSize,
      ahead: index === 0 ? ahead : gate.z - this.cameraZ - PLAYER_AHEAD,
    }, Math.random);
  }

  private updateGates(dt: number, speedT: number) {
    for (const gate of this.gates) {
      if (!gate.active) continue;
      if (gate.flashTimer > 0) gate.flashTimer -= dt;

      if (!gate.passed && this.prevZ + PLAYER_AHEAD < gate.z && this.cameraZ + PLAYER_AHEAD >= gate.z) {
        const closeness = R.passCloseness(gate, this.playerX, this.playerY);
        if (closeness < 0) {
          this.die(gate);
          return;
        }
        gate.passed = true;
        gate.flashTimer = 0.3;
        this.score++;
        const pan = -Math.cos(gate.gapAngle);               // +x is the left of the screen
        this.audio.pass(this.score, pan, speedT);
        this.ui.updateScore(this.score);
        this.ui.pulseScore();
        haptic(12);
        // The first gate ever: say so, and the steering words have done their work.
        if (this.score === 1 && !this.progress.total.gates) this.ui.showMilestone('First gate');

        // Surpassing your record mid-run: a distinct, one-time high point.
        if (!this.beatBestThisRun && this.bestScore > 0 && this.score > this.bestScore) {
          this.beatBestThisRun = true;
          this.ui.showMilestone('New best');
          this.audio.newBest();
          haptic([12, 30, 12]);
        }

        this.gapSize = Math.max(this.gapSize - GATE_GAP_SHRINK, GATE_MIN_GAP);

        // 0 = dead centre of the gap, 1 = grazing the barrier edge.
        this.kick = Math.max(this.kick, 0.35 + closeness * 0.3);
        if (closeness > 0.6) this.shake = Math.max(this.shake, closeness * 0.32);
        // Genuine near-miss: reward the tight squeeze with a distinct cue.
        if (closeness > 0.74) {
          this.nearMissCount++;
          this.squeeze = 1;
          this.audio.scrape(pan);
          haptic([10, 24]);
          let x = this.playerX, y = this.playerY;
          if (gate.kind === CLASSIC) {
            const r = Math.max(1, Math.hypot(x, y)), side = Math.sign(R.wrapAngle(Math.atan2(y, x) - gate.gapAngle));
            const a = gate.gapAngle + side * (gate.gapSize / 2);
            x = Math.cos(a) * r; y = Math.sin(a) * r;
          }
          this.world.spark(x, y, gate.z - 0.6, 18, 5 + this.speed * 0.06);
        }
      }

      if (gate.z < this.cameraZ - 30) {
        this.gateFarZ += GATE_SPACING;
        gate.z = this.gateFarZ;
        this.deal(gate, GATE_SPACING);
      }
    }
  }

  // ─── Camera and light ────────────────

  /** On a tall phone the camera sits further back and follows the craft, so it never leaves the screen. */
  private framing() {
    const a = innerWidth / Math.max(1, innerHeight), tall = smooth((1.15 - a) / 0.65);
    return { tall, fov: 78 + 13 * tall, back: 2.2 * tall, follow: 0.16 + 0.50 * tall };
  }

  private frame: Frame = {
    dt: 0, time: 0, cameraZ: 0, shaftZ: 0, camX: 0, camY: 0, camBack: 0, camRoll: 0, fov: 78, lookX: 0, lookY: 0,
    playerX: 0, playerY: 0, bank: 0, pitch: 0, shipVisible: false, shipLag: 0, thrust: 0, speed: 0, depth: 0,
    lamp: 1, lampX: 0, lampY: 0, lampZ: 14, gates: [], heat: 1, hitGate: null, title: 1, preview: false,
  };

  private titleLook(tall: number) { return 4.2 - 10.2 * tall; }

  private titleFrame(dt: number): Frame {
    const f = this.frame, v = this.framing(), t = this.clock, calm = REDUCE_MOTION ? 0 : 1;
    this.cameraZ += 3.2 * dt * calm;
    this.titleGates.forEach((g, i) => {
      g.z = this.cameraZ + 74 + i * 34;
      g.gapAngle += dt * calm * (i % 2 ? -0.11 : 0.085) * (1 + i * 0.12);
    });
    f.dt = dt; f.time = t * calm;
    f.cameraZ = this.cameraZ; f.shaftZ = this.shaftBase + this.cameraZ;
    f.camX = Math.sin(t * 0.21) * 0.7 * calm; f.camY = Math.cos(t * 0.17) * 0.5 * calm;
    f.camBack = v.back; f.camRoll = Math.sin(t * 0.13) * 0.015 * calm; f.fov = v.fov;
    f.lookX = 0; f.lookY = this.titleLook(v.tall);
    f.shipVisible = false; f.thrust = 0; f.speed = 3.2; f.depth = 0;
    f.lamp = 0.85 + Math.sin(t * 0.9) * 0.05 * calm; f.lampX = Math.sin(t * 0.31) * 2.5 * calm; f.lampY = 5.5; f.lampZ = 9;
    f.gates = this.titleGates; f.heat = 0.62; f.hitGate = null; f.title = 1; f.preview = false;
    return f;
  }

  /** Choosing a level: its own obstacle hangs close, above the list. */
  private levelFrame(dt: number): Frame {
    const f = this.titleFrame(dt), wide = innerWidth > innerHeight;
    this.titleGates.forEach((g, i) => { g.z = this.cameraZ + 36 + i * 34; });
    f.title = 0;
    f.fov = wide ? 70 : f.fov;
    f.lookX = wide ? -52 : 0;              // shift the shaft clear of the list
    f.lookY = wide ? 0 : -42;
    f.lamp = 1; f.lampZ = 24;
    return f;
  }

  /** Choosing a craft: held up close and turned about, its trail behind it. */
  private skinFrame(dt: number): Frame {
    const f = this.titleFrame(dt), wide = innerWidth > innerHeight, t = this.clock;
    this.titleGates.forEach((g, i) => { g.z = this.cameraZ + 90 + i * 34; });
    this.cameraZ += 6 * dt;
    f.cameraZ = this.cameraZ; f.shaftZ = this.shaftBase + this.cameraZ;
    f.camX = 0; f.camY = 0.9; f.camBack = 0; f.camRoll = 0; f.fov = 68;
    f.lookX = wide ? (innerHeight < 260 ? -62 : -34) : 0; f.lookY = wide ? -8 : -30;   // a short screen: clear of the cards
    f.playerX = Math.sin(t * 0.8) * 0.15;
    f.playerY = 0; f.bank = Math.sin(t * 1.1) * 0.14; f.pitch = 0.1;
    f.shipVisible = true; f.shipLag = 0; f.thrust = 0.7; f.speed = 11; f.title = 0; f.preview = true;
    f.lamp = 1; f.lampX = 2.5; f.lampY = 3; f.lampZ = 1; f.heat = 0.5;
    return f;
  }

  private playFrame(dt: number): Frame {
    const f = this.frame, v = this.framing(), speedT = (this.speed - SPEED_INIT) / (SPEED_MAX - SPEED_INIT);
    const k = (rate: number) => 1 - Math.exp(-rate * dt);
    const calm = REDUCE_MOTION ? 0 : 1;

    // Title to run is one shot: the letters go by and the craft drops into view.
    this.dive = Math.min(1, this.dive + dt / (this.fromTitle && calm ? 1.15 : 0.6));
    const d = calm ? easeOut(this.dive) : 1, plunge = this.fromTitle ? Math.sin(Math.PI * Math.min(1, this.dive * 1.1)) * calm : 0;

    this.bank += (-this.targetX * 0.055 * calm - (this.targetX - this.playerX) * 0.05 * calm - this.bank) * k(8);
    this.pitch += ((this.targetY - this.playerY) * -0.05 * calm - this.pitch) * k(8);
    this.camLeanX += (this.playerX * v.follow - this.camLeanX) * k(calm ? 5 : 9);
    this.camLeanY += (this.playerY * v.follow - this.camLeanY) * k(calm ? 5 : 9);
    this.camRoll += (-this.playerX * 0.018 * calm - this.camRoll) * k(4);
    this.shake *= Math.exp(-7 * dt);
    this.squeeze *= Math.exp(-5.5 * dt);
    this.kick *= Math.exp(-6 * dt);

    const t = this.clock, sh = this.shake * calm;
    f.dt = dt; f.time = t;
    f.cameraZ = this.cameraZ; f.shaftZ = this.shaftBase + this.cameraZ + (this.fromTitle ? plunge * 4 : 0);
    f.camX = this.camLeanX + (Math.sin(t * 61) + Math.sin(t * 37)) * 0.3 * sh;
    f.camY = this.camLeanY + (Math.sin(t * 53) + Math.sin(t * 43)) * 0.3 * sh;
    f.camBack = v.back - this.kick * 0.5 * calm;
    f.camRoll = this.camRoll;
    f.fov = v.fov + (speedT * (10 - 4 * v.tall) + this.kick * 1.6 + plunge * 9) * calm;
    f.lookX = 0; f.lookY = this.fromTitle ? this.titleLook(v.tall) * (1 - d) : 0;
    f.playerX = this.playerX; f.playerY = this.playerY; f.bank = this.bank; f.pitch = this.pitch;
    f.shipVisible = true; f.shipLag = 1 - d; f.thrust = 0.35 + speedT * 0.65 + plunge * 0.6;
    f.speed = this.speed + plunge * 55; f.depth = this.depth;
    f.lamp = (0.45 + 0.55 * d) * (1 - 0.42 * this.squeeze * calm);
    f.lampX = this.playerX; f.lampY = this.playerY; f.lampZ = PLAYER_AHEAD + 2;
    f.gates = this.gates; f.heat = 1; f.hitGate = null;
    f.title = this.fromTitle && calm ? 1 - Math.min(1, this.dive * 1.5) : 0;
    f.preview = false;
    return f;
  }

  /** After the hit: a held beat, then slow pieces, a dying lamp and the hot gate that did it. */
  private wreckFrame(dt: number): Frame {
    const f = this.frame, v = this.framing(), calm = REDUCE_MOTION ? 0 : 1;
    this.deathTime += dt;
    const t = this.deathTime;
    const slow = t < 0.075 * calm ? 0 : 0.35 + 0.65 * smooth((t - 0.1) / 0.5);
    this.shake *= Math.exp(-(t < 0.08 ? 1 : 5.5) * dt);
    const sh = this.shake * calm, out = easeOut(t / 3.2) * calm;
    f.dt = dt * slow; f.time = this.clock;
    f.cameraZ = this.cameraZ; f.shaftZ = this.shaftBase + this.cameraZ;
    f.camX = this.camLeanX * (1 - out * 0.7) + (Math.sin(t * 71) + Math.sin(t * 47)) * 0.34 * sh + Math.sin(this.clock * 0.2) * 0.25 * out;
    f.camY = this.camLeanY * (1 - out * 0.7) + (Math.sin(t * 59) + Math.sin(t * 41)) * 0.34 * sh;
    f.camBack = v.back + out * (7 + 12 * v.tall);
    f.camRoll = this.camRoll * (1 - out) + out * 0.05;
    f.fov = v.fov; f.lookX = 0; f.lookY = 0;
    f.shipVisible = false; f.shipLag = 0; f.thrust = 0; f.speed = 2;
    f.depth = this.depth;
    // The lamp gives out: one dip, a weak return, then nearly nothing.
    f.lamp = calm ? Math.max(0.10, (1 - smooth(t / 0.28)) * 0.9 + 0.35 * smooth((t - 0.30) / 0.1) * (1 - smooth((t - 0.45) / 0.8))) : 0.2;
    f.lampX = this.playerX; f.lampY = this.playerY; f.lampZ = PLAYER_AHEAD - 2.5;
    f.gates = this.gates; f.heat = 0.8; f.hitGate = this.hitGate; f.title = 0;
    return f;
  }

  // ─── Size and speed ──────────────────

  private pixelRatio() { return Math.min(devicePixelRatio || 1, this.dprCap); }

  private sizeCanvas() { this.renderer.setDrawingBufferSize(innerWidth, innerHeight, this.pixelRatio()); }

  private sizeView() {
    const cam = this.world.camera;
    cam.aspect = innerWidth / Math.max(1, innerHeight);
    cam.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio());
      this.composer.setSize(innerWidth, innerHeight);
    }
  }

  private onResize() {
    this.sizeCanvas();
    this.sizeView();
    if (this.screen === 'paused') this.renderStill();
  }

  /** Redraw once while paused: the phone was turned, or the 3D context came back empty. */
  private renderStill() {
    this.world.update(this.playFrame(0));
    this.draw();
  }

  /**
   * Trade sharpness for frame rate when frames stay slow, and back again. A strong
   * machine first loses its extra light passes. Each step down has to prove itself:
   * if it doesn't speed frames up, it is undone and adapting stops.
   */
  private adapt(rawDt: number) {
    if (this.adaptLocked || rawDt > 0.25) return;   // ignore resume / tab-switch hitches
    this.frameEma += (rawDt - this.frameEma) * 0.08;
    this.adaptClock += rawDt;
    if (this.adaptClock < 1) return;                // decide at most once a second
    this.adaptClock = 0;

    if (this.usePost) {
      if (this.frameEma > ADAPT_SLOW_FRAME) { this.usePost = false; this.adaptClock = -2; }
      return;
    }
    if (this.adaptProbe !== null) {
      const before = this.adaptProbe;
      this.adaptProbe = null;
      if (this.frameEma > before * 0.95) {
        this.dprCap = Math.min(MAX_DPR, this.dprCap / ADAPT_STEP);
        this.adaptLocked = true;
        this.onResize();
        return;
      }
    }
    if (this.frameEma > ADAPT_SLOW_FRAME && this.dprCap > ADAPT_MIN_DPR) {
      this.adaptProbe = this.frameEma;
      this.dprCap = Math.max(ADAPT_MIN_DPR, this.dprCap * ADAPT_STEP);
      this.adaptGood = 0;
      this.adaptDrops++;
      this.adaptClock = -2;                         // let the new size settle before judging it
      this.onResize();
    } else if (this.frameEma < ADAPT_FAST_FRAME && this.dprCap < MAX_DPR && this.adaptDrops < 3) {
      if (++this.adaptGood >= 8) {
        this.dprCap = Math.min(MAX_DPR, this.dprCap / ADAPT_STEP);
        this.adaptGood = 0;
        this.adaptClock = -2;
        this.onResize();
      }
    } else {
      this.adaptGood = 0;
    }
  }
}

// ─── Fullscreen toggle ─────────────────────────────────────
// Phones have no F11. Touch devices only, and only where element fullscreen
// exists (iPhone Safari has none, so the button never appears there).

type FsDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

function setupFullscreenToggle() {
  const btn = document.getElementById('fs-btn');
  const doc = document as FsDocument;
  const root = document.documentElement as FsElement;
  if (!btn || !matchMedia('(pointer: coarse)').matches) return;
  if (!(doc.fullscreenEnabled || doc.webkitFullscreenEnabled)) return;

  const isFullscreen = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement);
  const sync = () => {
    const on = isFullscreen();
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
  };

  // Never let the tap reach the canvas (steering) or the global Space/Enter handler.
  const stop = (e: Event) => e.stopPropagation();
  btn.addEventListener('pointerdown', stop);
  btn.addEventListener('touchstart', stop, { passive: true });
  btn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') stop(e); });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    try {
      const p = isFullscreen()
        ? (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.())
        : (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen?.());
      Promise.resolve(p).catch(() => { /* denied or interrupted */ });
    } catch { /* unsupported */ }
  });
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  sync();
  btn.hidden = false;
}

// ─── Init ──────────────────────────────────────────────────

const ui = new UI();
const game = new AbyssGame(ui);
if (game.init()) {
  setupFullscreenToggle();
} else {
  ui.showNo3d();
}
// Test builds only: lets a script steer. Never in what we publish.
if (import.meta.env.MODE !== 'production') (window as unknown as { __abyss: AbyssGame }).__abyss = game;
