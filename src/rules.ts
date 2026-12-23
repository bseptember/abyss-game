// The rules of the fall, with nothing drawn: speeds, gates, obstacles and every
// hit test. main.ts plays them, world.ts draws them, tests/ prove them.

export const TAU = Math.PI * 2;

export const GATE_POOL = 16;
export const GATE_SPACING = 30;
export const GATE_INITIAL_GAP = Math.PI * 0.9;   // ~162° opening
export const GATE_MIN_GAP = Math.PI * 0.26;      // ~47° opening
export const GATE_GAP_SHRINK = 0.010;
export const GATE_FIRST_Z = 140;                 // first gate distance: gives time to orient

export const PLAYER_RADIUS = 0.4;
export const PLAYER_MAX_R = 8.5;
export const PLAYER_SMOOTH = 6;
export const PLAYER_AHEAD = 12;                  // the craft flies this far in front of the run position

export const SPEED_INIT = 18;
export const SPEED_MAX = 130;
export const SPEED_ACCEL = 0.7;

// ─── Obstacles ─────────────────────────────

export const CLASSIC = 0;      // the bulkhead with one open slice
export const IRIS = 1;         // Glow Caves: a round hole that winds shut
export const TURBINE = 2;      // Brassworks: three turning blades
export const JAWS = 3;         // Blue Glacier: two sliding walls with a slot between
export const RINGS = 4;        // Reactor: a ring-shaped way through

export type Kind = 0 | 1 | 2 | 3 | 4;

/** How far the drawing may run behind the aim: nothing moves in the last moments. */
export const LOCK_SECONDS = 0.35;
export const TURBINE_SPIN = 1.1;               // radians a second
export const TURBINE_HUB = 1.5;
export const BLADES = 3;

export interface Gate {
  z: number; gapAngle: number; gapSize: number;
  passed: boolean; active: boolean; flashTimer: number;
  kind: Kind;
  /** Where the obstacle ends up (see poseOf). Meaning depends on the kind. */
  a: number; b: number; c: number;
  /** A point that is certainly open when the craft gets there. */
  sx: number; sy: number;
  /** Way of turning / sliding, and the speed the craft should have on arrival. */
  dir: number; v: number;
}

export function newGate(): Gate {
  return { z: 0, gapAngle: 0, gapSize: GATE_INITIAL_GAP, passed: false, active: false, flashTimer: 0, kind: CLASSIC, a: 0, b: 0, c: 0, sx: 0, sy: 0, dir: 1, v: SPEED_INIT };
}

export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const speedRatio = (speed: number) => clamp01((speed - SPEED_INIT) / (SPEED_MAX - SPEED_INIT));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function wrapAngle(a: number) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

export function speedAt(speed: number, ahead: number) {
  return Math.min(SPEED_MAX, Math.sqrt(speed * speed + 2 * SPEED_ACCEL * Math.max(0, ahead)));
}

/** Room the craft's body takes, as an angle, at this distance from the middle. */
const bodyAngle = (radius: number) => Math.asin(Math.min(1, PLAYER_RADIUS / Math.max(radius, 0.35)));

/**
 * Advance the gap position by a bounded random step so gates form a flowing,
 * reachable line rather than random cross-tunnel teleports. The step tightens
 * as speed rises (less reaction time), which keeps deaths fair, not cheap.
 */
export function nextGapAngle(last: number, speed: number, rand: () => number): number {
  const maxStep = Math.PI * (0.85 - 0.4 * speedRatio(speed));
  const minStep = Math.PI * 0.12;
  const mag = minStep + rand() * (maxStep - minStep);
  const dir = rand() < 0.5 ? -1 : 1;
  return ((last + dir * mag) % TAU + TAU) % TAU;
}

/** 0 .. 1 as a run goes on: how tight the new obstacles are. */
export const hardness = (count: number) => clamp01(count / 60);

/** Which obstacle stands at gate `index` of a level. The first is always the plain one. */
export function kindAt(special: Kind, index: number): Kind {
  return index % 3 === 0 ? CLASSIC : special;
}

export interface Path { x: number; y: number; angle: number }

/** The next certainly-open point: near enough the last one to be flown to in time. */
function nextSafe(path: Path, kind: Kind, speed: number, rand: () => number) {
  const reach = lerp(7.2, 3.4, clamp01(speedRatio(speed) * 1.5));     // less time, shorter step
  const band = (r: number) =>
    kind === RINGS ? r <= 0.8 || (r >= 3.6 && r <= 5.6) :
    kind === IRIS ? r >= 1.0 && r <= 6.0 :
    kind === TURBINE ? r >= 3.4 && r <= 6.4 :
    kind === JAWS ? r <= 5.6 :
    r >= 3.0 && r <= 6.2;
  for (let i = 0; i < 40; i++) {
    const a = rand() * TAU, m = 1.6 + rand() * (reach - 1.6);
    const x = path.x + Math.cos(a) * m, y = path.y + Math.sin(a) * m;
    if (band(Math.hypot(x, y))) { path.x = x; path.y = y; return; }
  }
  // Nothing suitable by chance: move toward a legal radius on the same bearing, never more than the reach.
  const r = Math.hypot(path.x, path.y), bearing = r > 0.01 ? Math.atan2(path.y, path.x) : rand() * TAU;
  const want = kind === RINGS ? (r < 2.2 ? 0.8 : 3.6) : kind === TURBINE ? Math.min(6.4, Math.max(3.4, r)) : kind === JAWS ? Math.min(5.6, r) : Math.min(6.0, Math.max(3.0, r));
  const to = r + Math.max(-reach, Math.min(reach, want - r));
  path.x = Math.cos(bearing) * to;
  path.y = Math.sin(bearing) * to;
}

export interface Placing {
  index: number;          // how many gates came before this one in the run
  speed: number;          // speed now
  ahead: number;          // metres from the craft to this gate
  gapSize: number;        // current width of the plain bulkhead
}

/** Set a gate up for level obstacle `kind`, moving the open path on. */
export function placeGate(g: Gate, path: Path, kind: Kind, p: Placing, rand: () => number) {
  const h = hardness(p.index);
  g.kind = kind;
  g.gapSize = p.gapSize;
  g.passed = false;
  g.flashTimer = 0;
  g.dir = rand() < 0.5 ? -1 : 1;
  g.v = speedAt(p.speed, p.ahead);
  g.a = g.b = g.c = 0;
  if (p.index === 0) {
    const a = rand() * TAU;
    path.x = Math.cos(a) * 4.5;
    path.y = Math.sin(a) * 4.5;
  } else nextSafe(path, kind, g.v, rand);                       // the speed it will be flown at
  g.sx = path.x;
  g.sy = path.y;
  const r = Math.hypot(path.x, path.y), bearing = Math.atan2(path.y, path.x);
  g.gapAngle = (bearing + TAU) % TAU;
  if (kind === CLASSIC) {
    // the open side need not be centred on the path, only hold it comfortably
    const room = Math.max(0, p.gapSize / 2 - bodyAngle(r) - 0.22);
    g.gapAngle = (bearing + (rand() * 2 - 1) * room + TAU) % TAU;
  } else if (kind === IRIS) {
    const hole = lerp(3.5, 2.3, h), off = rand() * (hole - 1.4), a = rand() * TAU;
    g.a = path.x + Math.cos(a) * off;
    g.b = path.y + Math.sin(a) * off;
    g.c = hole;
  } else if (kind === TURBINE) {
    g.b = lerp(0.34, 0.54, h);                                     // half width of a blade
    g.a = bearing + Math.PI / BLADES + (rand() * 2 - 1) * 0.08;    // the path sits mid-way between two blades
  } else if (kind === JAWS) {
    const half = lerp(2.7, 1.7, h), phi = rand() * Math.PI;
    g.a = phi;
    g.b = path.x * Math.cos(phi) + path.y * Math.sin(phi) + (rand() * 2 - 1) * (half - 1.4);
    g.c = half;
  } else {
    const width = lerp(4.0, 2.7, h);
    if (r < 2.2) { g.a = 0; g.b = lerp(3.4, 2.8, h); }
    else { g.a = r - width / 2; g.b = r + width / 2; }
  }
}

/**
 * Does the craft at (x, y) get through? Returns -1 for a hit, otherwise how
 * close it came: 0 dead centre of the opening, 1 grazing the edge.
 */
export function passCloseness(g: Gate, x: number, y: number): number {
  const r = Math.hypot(x, y);
  if (g.kind === IRIS) {
    const limit = g.c - PLAYER_RADIUS, d = Math.hypot(x - g.a, y - g.b);
    return d < limit ? d / limit : -1;
  }
  if (g.kind === TURBINE) {
    if (r < TURBINE_HUB + PLAYER_RADIUS) return -1;
    const step = TAU / BLADES;
    let d = (((Math.atan2(y, x) - g.a) % step) + step) % step;
    d = Math.min(d, step - d);                               // angle to the nearest blade's middle
    const edge = g.b + bodyAngle(r), room = step / 2 - edge;
    return d > edge ? clamp01(1 - (d - edge) / Math.max(0.02, room)) : -1;
  }
  if (g.kind === JAWS) {
    const limit = g.c - PLAYER_RADIUS, d = Math.abs(x * Math.cos(g.a) + y * Math.sin(g.a) - g.b);
    return d < limit ? d / limit : -1;
  }
  if (g.kind === RINGS) {
    const lo = g.a > 0 ? g.a + PLAYER_RADIUS : 0, hi = g.b - PLAYER_RADIUS;
    if (r >= hi || (g.a > 0 && r <= lo)) return -1;
    if (g.a <= 0) return r / hi;
    const mid = (lo + hi) / 2;
    return Math.abs(r - mid) / ((hi - lo) / 2);
  }
  const diff = wrapAngle(Math.atan2(y, x) - g.gapAngle);
  // Account for player body radius so near-miss edges feel fair
  const halfGap = Math.max(0.02, g.gapSize / 2 - bodyAngle(r));
  return Math.abs(diff) >= halfGap ? -1 : Math.abs(diff) / halfGap;
}

export interface Pose { a: number; b: number; c: number }

const POSE: Pose = { a: 0, b: 0, c: 0 };

/**
 * What the obstacle looks like `dist` metres before the craft reaches it. It
 * moves while far off and is in its final place for the last LOCK_SECONDS, so
 * what you see as you arrive is exactly what is tested.
 */
export function poseOf(g: Gate, dist: number): Pose {
  const left = Math.max(0, dist / Math.max(1, g.v) - LOCK_SECONDS);
  const ease = left < 0.6 ? left * left / 1.2 : left - 0.3;          // settles without a jerk
  POSE.a = g.a; POSE.b = g.b; POSE.c = g.c;
  if (g.kind === IRIS) POSE.c = g.c + 2.2 * clamp01(left / 1.4);
  else if (g.kind === TURBINE) POSE.a = g.a - g.dir * TURBINE_SPIN * ease;
  else if (g.kind === JAWS) POSE.b = g.b + g.dir * 2.4 * Math.sin(Math.min(ease, 40) * 2.1);
  else if (g.kind === RINGS) {
    const swing = 1.1 * Math.sin(ease * 2.6) * g.dir;
    if (g.a > 0) { POSE.a = Math.max(0.3, g.a + swing); POSE.b = g.b + swing; }
    else POSE.b = g.b + Math.abs(swing);
  }
  return POSE;
}

/** Steering as the game does it: aim at (tx, ty), the craft follows. */
export function follow(p: { x: number; y: number }, tx: number, ty: number, dt: number) {
  p.x += (tx - p.x) * PLAYER_SMOOTH * dt;
  p.y += (ty - p.y) * PLAYER_SMOOTH * dt;
  const d = Math.hypot(p.x, p.y);
  if (d > PLAYER_MAX_R) { p.x *= PLAYER_MAX_R / d; p.y *= PLAYER_MAX_R / d; }
}
