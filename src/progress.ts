// What a player has earned, kept on this device: best depth per level, totals,
// the chosen level and craft. The old keys (abyss-best, abyss-leaderboard,
// abyss-muted) stay exactly as they were and still belong to The Shaft.

export const BEST_KEY = 'abyss-best';
export const LB_KEY = 'abyss-leaderboard';
export const PROGRESS_KEY = 'abyss-progress';

export type LevelId = 'shaft' | 'caves' | 'brass' | 'glacier' | 'reactor';
export type SkinId = 'lamp' | 'dart' | 'moth' | 'bird' | 'manta' | 'gyro' | 'saucer';

export interface LevelInfo {
  id: LevelId;
  name: string;
  blurb: string;
  /** Depth to reach, in the level before, to open this one. */
  needs: number;
}

export const LEVELS: LevelInfo[] = [
  { id: 'shaft', name: 'The Shaft', blurb: 'Steel bulkheads. Fly through the open side.', needs: 0 },
  { id: 'caves', name: 'Glow Caves', blurb: 'Round iris doors that wind shut to size.', needs: 500 },
  { id: 'brass', name: 'The Brassworks', blurb: 'Turbines. Slip between the turning blades.', needs: 600 },
  { id: 'glacier', name: 'Blue Glacier', blurb: 'Ice jaws that slide. Find the slot.', needs: 700 },
  { id: 'reactor', name: 'The Reactor', blurb: 'Ring doors. Through the middle, or around it.', needs: 800 },
];

export interface Totals { gates: number; depth: number; near: number; runs: number }

export interface SkinInfo {
  id: SkinId;
  name: string;
  blurb: string;
  /** What it takes: `best` is the deepest single run in any level. */
  by: 'start' | 'best' | keyof Totals;
  needs: number;
}

export const SKINS: SkinInfo[] = [
  { id: 'lamp', name: 'Lamp', blurb: 'The craft you started with.', by: 'start', needs: 0 },
  { id: 'dart', name: 'Dart', blurb: 'Long and thin, two swept wings.', by: 'best', needs: 500 },
  { id: 'moth', name: 'Moth', blurb: 'Broad wings that beat.', by: 'gates', needs: 100 },
  { id: 'manta', name: 'Manta', blurb: 'A flat glider with a long tail.', by: 'best', needs: 1000 },
  { id: 'bird', name: 'Rocket Bird', blurb: 'Beak, wings and a rocket on its back.', by: 'depth', needs: 6000 },
  { id: 'gyro', name: 'Gyro', blurb: 'A core inside two spinning rings.', by: 'near', needs: 30 },
  { id: 'saucer', name: 'Saucer', blurb: 'A turning disc with running lights.', by: 'best', needs: 2000 },
];

export interface Progress {
  level: LevelId;
  skin: SkinId;
  depth: Partial<Record<LevelId, number>>;
  score: Partial<Record<LevelId, number>>;
  total: Totals;
}

export interface Store { getItem(key: string): string | null; setItem(key: string, value: string): void }

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0);

export const boardKey = (level: LevelId) => (level === 'shaft' ? LB_KEY : `${LB_KEY}-${level}`);

export function blank(): Progress {
  return { level: 'shaft', skin: 'lamp', depth: {}, score: {}, total: { gates: 0, depth: 0, near: 0, runs: 0 } };
}

export function levelUnlocked(p: Progress, id: LevelId): boolean {
  const i = LEVELS.findIndex((l) => l.id === id);
  if (i < 0) return false;
  for (let k = 1; k <= i; k++) if ((p.depth[LEVELS[k - 1].id] || 0) < LEVELS[k].needs) return false;
  return true;
}

export const bestDepth = (p: Progress) => Math.max(0, ...LEVELS.map((l) => p.depth[l.id] || 0));

export function skinHave(p: Progress, s: SkinInfo): number {
  return s.by === 'start' ? 0 : s.by === 'best' ? bestDepth(p) : p.total[s.by];
}

export const skinUnlocked = (p: Progress, id: SkinId) => {
  const s = SKINS.find((k) => k.id === id);
  return !!s && (s.by === 'start' || skinHave(p, s) >= s.needs);
};

const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

export function levelLock(p: Progress, id: LevelId): string {
  const i = LEVELS.findIndex((l) => l.id === id);
  if (i <= 0 || levelUnlocked(p, id)) return '';
  const before = LEVELS[i - 1], l = LEVELS[i];
  if (!levelUnlocked(p, before.id)) return `Opens after ${before.name}`;
  return `Reach ${thousands(l.needs)} m in ${before.name} (best ${thousands(p.depth[before.id] || 0)} m)`;
}

/** The title's one line on what to go for, in the chosen level. */
export function goalLine(p: Progress): string {
  const next = LEVELS[LEVELS.findIndex((l) => l.id === p.level) + 1], best = p.score[p.level] || 0;
  if (next && (p.depth[p.level] || 0) < next.needs) return `Reach ${thousands(next.needs)} m to open ${next.name}.`;
  return best ? `Beat your best: ${best} ${best === 1 ? 'gate' : 'gates'}.` : 'Pass as many gates as you can.';
}

export function skinLock(p: Progress, id: SkinId): string {
  const s = SKINS.find((k) => k.id === id);
  if (!s || skinUnlocked(p, id)) return '';
  const have = skinHave(p, s), of = `${thousands(have)} of ${thousands(s.needs)}`;
  if (s.by === 'best') return `Reach ${thousands(s.needs)} m in one run (best ${thousands(have)} m)`;
  if (s.by === 'depth') return `Fall ${thousands(s.needs)} m in all (${of})`;
  if (s.by === 'gates') return `Pass ${thousands(s.needs)} gates in all (${of})`;
  if (s.by === 'near') return `Make ${thousands(s.needs)} near misses (${of})`;
  return `Play ${thousands(s.needs)} runs (${of})`;
}

/** Reads what is saved. A player from before levels existed is credited for runs already on the Top 10. */
export function loadProgress(store: Store): Progress {
  const p = blank();
  let raw: string | null = null;
  try { raw = store.getItem(PROGRESS_KEY); } catch { return p; }
  if (raw) {
    try {
      const s = JSON.parse(raw) as Partial<Progress>;
      for (const l of LEVELS) {
        const d = num(s.depth?.[l.id]), c = num(s.score?.[l.id]);
        if (d) p.depth[l.id] = d;
        if (c) p.score[l.id] = c;
      }
      for (const k of Object.keys(p.total) as (keyof Totals)[]) p.total[k] = num(s.total?.[k]);
      if (LEVELS.some((l) => l.id === s.level) && levelUnlocked(p, s.level as LevelId)) p.level = s.level as LevelId;
      if (SKINS.some((k) => k.id === s.skin) && skinUnlocked(p, s.skin as SkinId)) p.skin = s.skin as SkinId;
    } catch { /* damaged: rebuild from the old keys below */ }
  }
  try {
    const list: unknown = JSON.parse(store.getItem(LB_KEY) || '[]');
    const runs = Array.isArray(list) ? list.filter((e) => e && typeof e.score === 'number') : [];
    const best = num(parseInt(store.getItem(BEST_KEY) || '0', 10));
    // gate 1 is at 140 m and each after it 30 m on; the craft is 12 m ahead of the run
    const deepest = Math.max(0, best ? 128 + (best - 1) * 30 : 0, ...runs.map((e) => num(e.depth)));
    if (deepest > (p.depth.shaft || 0)) p.depth.shaft = deepest;
    if (best > (p.score.shaft || 0)) p.score.shaft = best;
    if (!raw) {
      p.total.gates = runs.reduce((t, e) => t + num(e.score), 0);
      p.total.depth = runs.reduce((t, e) => t + num(e.depth), 0);
      p.total.runs = runs.length;
    }
  } catch { /* no old runs */ }
  return p;
}

export function saveProgress(store: Store, p: Progress) {
  try { store.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch { /* private window or full */ }
}

export interface Run { level: LevelId; depth: number; score: number; near: number }

/** Books a finished run and says what it opened. */
export function recordRun(p: Progress, run: Run): { levels: LevelInfo[]; skins: SkinInfo[] } {
  const hadL = LEVELS.filter((l) => levelUnlocked(p, l.id)), hadS = SKINS.filter((s) => skinUnlocked(p, s.id));
  const d = num(run.depth), s = num(run.score);
  if (d > (p.depth[run.level] || 0)) p.depth[run.level] = d;
  if (s > (p.score[run.level] || 0)) p.score[run.level] = s;
  p.total.gates += s;
  p.total.depth += d;
  p.total.near += num(run.near);
  p.total.runs += 1;
  return {
    levels: LEVELS.filter((l) => levelUnlocked(p, l.id) && !hadL.includes(l)),
    skins: SKINS.filter((k) => skinUnlocked(p, k.id) && !hadS.includes(k)),
  };
}
