// What each level looks and sounds like. The rock changes by depth in The Shaft;
// the other levels are one place each. Ember stays the colour of danger everywhere.

import type { LevelId } from './progress';
import { CLASSIC, IRIS, JAWS, RINGS, TURBINE, type Kind } from './rules';
import { Mesh3, TAU, rnd } from './mesh';

export interface Stratum {
  d: number; a: number[]; b: number[]; c: number[]; reach: number;
  rock: number[]; wet: number; relief: number; frames: number; silt: number;
}

export interface Sound {
  /** The drone's two notes (Hz), the rushing air's colour, and the notes gates ring. */
  low: number; air: number; scale: number[];
  /** A small sound of the place, now and then. */
  extra: 'none' | 'drip' | 'tick' | 'wind' | 'hum';
}

export interface Theme {
  special: Kind;
  strata: Stratum[];
  steel: number[];              // gates, obstacles and dressing
  cold: number[];               // the pale light of the way through
  emit: number[];               // what glows in the walls
  lamp: number[];               // the small lights on the dressing
  silt: number[]; swirl: number; streak: number;
  spill: number;                // how much the hot gates warm the wall
  style: number;                // rock picture, see BAKE_FRAG
  sound: Sound;
}

const PENTATONIC = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0, 440.0, 523.25];

export const THEMES: Record<LevelId, Theme> = {
  shaft: {
    special: CLASSIC,
    strata: [
      // cut rock, steel frames, work lamps
      { d: 0, a: [0.008, 0.015, 0.019], b: [0.045, 0.088, 0.098], c: [0.66, 0.80, 0.79], reach: 58, rock: [0.52, 0.58, 0.58], wet: 0.35, relief: 2.4, frames: 1, silt: 0.55 },
      // wet, green-black; nobody maintains this any more
      { d: 500, a: [0.005, 0.016, 0.015], b: [0.022, 0.074, 0.066], c: [0.45, 0.68, 0.60], reach: 58, rock: [0.34, 0.44, 0.40], wet: 0.95, relief: 2.8, frames: 0.55, silt: 0.8 },
      // ice
      { d: 1000, a: [0.018, 0.034, 0.050], b: [0.100, 0.165, 0.215], c: [0.74, 0.85, 0.94], reach: 66, rock: [0.74, 0.92, 1.04], wet: 1.1, relief: 1.7, frames: 0, silt: 0.45 },
      // black glass
      { d: 2000, a: [0.004, 0.006, 0.010], b: [0.018, 0.028, 0.044], c: [0.38, 0.47, 0.58], reach: 60, rock: [0.10, 0.13, 0.16], wet: 2.6, relief: 3.2, frames: 0, silt: 0.35 },
      // whiteout
      { d: 3500, a: [0.085, 0.098, 0.096], b: [0.290, 0.325, 0.315], c: [0.88, 0.92, 0.89], reach: 48, rock: [0.62, 0.64, 0.60], wet: 0.2, relief: 2.2, frames: 0, silt: 1.0 },
      // past the light
      { d: 5000, a: [0.003, 0.004, 0.005], b: [0.010, 0.016, 0.018], c: [0.26, 0.33, 0.34], reach: 66, rock: [0.36, 0.38, 0.39], wet: 1.2, relief: 3.4, frames: 0, silt: 0.5 },
    ],
    steel: [0.40, 0.47, 0.48], cold: [0.80, 0.95, 0.96], emit: [0, 0, 0], lamp: [0.62, 0.78, 0.80],
    silt: [0.80, 0.95, 0.96], swirl: 0, streak: 1, spill: 1, style: 0,
    sound: { low: 73.42, air: 210, scale: PENTATONIC, extra: 'none' },
  },
  caves: {
    special: IRIS,
    strata: [{ d: 0, a: [0.006, 0.010, 0.030], b: [0.018, 0.060, 0.105], c: [0.30, 0.78, 0.66], reach: 56, rock: [0.20, 0.34, 0.48], wet: 0.7, relief: 3.0, frames: 1, silt: 1.0 }],
    steel: [0.26, 0.42, 0.40], cold: [0.72, 1.0, 0.70], emit: [0.30, 1.05, 0.42], lamp: [0.55, 1.0, 0.45],
    silt: [0.60, 1.0, 0.45], swirl: 0.25, streak: 0.35, spill: 0.55, style: 1,
    sound: { low: 61.74, air: 150, scale: [164.81, 196.0, 220.0, 246.94, 293.66, 329.63, 392.0, 440.0, 493.88, 587.33], extra: 'drip' },
  },
  brass: {
    special: TURBINE,
    strata: [{ d: 0, a: [0.030, 0.020, 0.008], b: [0.135, 0.095, 0.035], c: [0.86, 0.74, 0.46], reach: 62, rock: [0.88, 0.66, 0.30], wet: 1.5, relief: 2.6, frames: 1, silt: 0.45 }],
    steel: [0.66, 0.52, 0.26], cold: [1.0, 0.96, 0.78], emit: [0.95, 0.80, 0.42], lamp: [1.0, 0.86, 0.50],
    silt: [1.0, 0.86, 0.52], swirl: -0.12, streak: 1.6, spill: 0.7, style: 2,
    sound: { low: 82.41, air: 330, scale: [130.81, 155.56, 174.61, 196.0, 233.08, 261.63, 311.13, 349.23, 392.0, 466.16], extra: 'tick' },
  },
  glacier: {
    special: JAWS,
    strata: [{ d: 0, a: [0.050, 0.130, 0.240], b: [0.205, 0.420, 0.600], c: [0.80, 0.94, 1.0], reach: 74, rock: [0.76, 1.12, 1.45], wet: 1.6, relief: 2.6, frames: 1, silt: 1.0 }],
    steel: [0.30, 0.50, 0.74], cold: [0.86, 0.97, 1.0], emit: [0.16, 0.46, 0.80], lamp: [0.80, 0.92, 1.0],
    silt: [1.0, 1.0, 1.0], swirl: 0.55, streak: 0.12, spill: 0.22, style: 3,
    sound: { low: 98.0, air: 640, scale: [196.0, 220.0, 246.94, 293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25], extra: 'wind' },
  },
  reactor: {
    special: RINGS,
    strata: [{ d: 0, a: [0.022, 0.004, 0.034], b: [0.095, 0.022, 0.135], c: [0.74, 0.38, 0.92], reach: 60, rock: [0.34, 0.22, 0.44], wet: 1.9, relief: 2.4, frames: 1, silt: 0.6 }],
    steel: [0.44, 0.32, 0.58], cold: [0.94, 0.80, 1.0], emit: [0.95, 0.18, 1.15], lamp: [0.95, 0.45, 1.0],
    silt: [0.90, 0.55, 1.0], swirl: 1.1, streak: 2.4, spill: 0.5, style: 4,
    sound: { low: 55.0, air: 260, scale: [138.59, 164.81, 185.0, 207.65, 246.94, 277.18, 329.63, 369.99, 415.3, 493.88], extra: 'hum' },
  },
};

export const SECTION = 40;            // length of one stretch of rock between two frames
const ROCK_R = 11.5;

/** The wall's distance from the axis, per level. Never nearer than 10.9. */
export function wall(level: LevelId, lite: boolean): { around: number; along: number; flat: boolean; radius: (i: number, j: number, a: number, z: number) => number } {
  const R = rnd(7);
  if (level === 'caves') {
    // round, swollen flowstone
    const blobs = Array.from({ length: 26 }, () => ({ a: R() * TAU, z: R() * SECTION, s: 0.9 + R() * 2.4, h: (R() - 0.35) * 3.2 }));
    return {
      around: lite ? 40 : 72, along: lite ? 24 : 44, flat: false,
      radius: (_i, _j, a, z) => {
        let h = 0.9;
        for (const b of blobs) {
          const da = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a)) * ROCK_R, dz = z - b.z;
          h -= b.h * Math.exp(-(da * da + dz * dz) / (b.s * b.s * 2));
        }
        return ROCK_R + h;
      },
    };
  }
  if (level === 'brass') {
    // twelve flat plates with a proud band at intervals
    const step = TAU / 12;
    return {
      around: 48, along: 20, flat: true,
      radius: (_i, j, a) => {
        const d = ((a % step) + step) % step - step / 2;
        const band = j % 5 === 0 ? 0 : 0.75;
        return (10.95 + band) / Math.cos(d);
      },
    };
  }
  if (level === 'glacier') {
    const A = lite ? 26 : 34, L = lite ? 12 : 16;
    const h = Array.from({ length: A * L }, () => R());
    return { around: A, along: L, flat: true, radius: (i, j) => 11.0 + h[(j % L) * A + (i % A)] * 2.9 };
  }
  if (level === 'reactor') {
    const step = TAU / 8;
    return {
      around: 64, along: 16, flat: true,
      radius: (i, j, a) => {
        const d = ((a % step) + step) % step - step / 2;
        const slot = i % 8 >= 3 && i % 8 <= 4 ? 1.0 : 0;
        return (11.0 + slot + (j % 4 === 2 ? 0.45 : 0)) / Math.cos(d);
      },
    };
  }
  // The Shaft: ledges and slabs that lean into it.
  const slab: number[][] = [];
  for (let k = 0; k < 9; k++) slab.push(Array.from({ length: 11 }, () => R()));
  const sm = (x: number) => { const t = Math.min(1, Math.max(0, (x - 0.32) / 0.36)); return t * t * (3 - 2 * t); };
  const at = (x: number, y: number) => slab[((y % 9) + 9) % 9][((x % 11) + 11) % 11];
  const along = lite ? 20 : 40;
  return {
    around: lite ? 40 : 72, along, flat: false,
    radius: (_i, j, a, z) => {
      const u = (a / TAU) * 11, v = (z / SECTION) * 8;
      const i = Math.floor(u), k = Math.floor(v), f = sm(u - i), g = sm(v - k);
      const x0 = at(i, k) + (at(i + 1, k) - at(i, k)) * f, x1 = at(i, k + 1) + (at(i + 1, k + 1) - at(i, k + 1)) * f;
      const ends = Math.min(1, Math.min(j, along - j) / (along * 0.1));
      return Math.max(10.9, ROCK_R + ends * (x0 + (x1 - x0) * g - 0.28) * 3.4);
    },
  };
}

/** What stands at each joint of the rock, and where its small lights are (angle, radius, z). */
export function dressing(level: LevelId, lite: boolean): { mesh: Mesh3; lights: [number, number, number][]; spin: number; size: number } {
  const m = new Mesh3(), R = rnd(31);
  const lights: [number, number, number][] = [];
  if (level === 'caves') {
    // glowing toadstools and hanging tendrils growing in from the wall
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU + R() * 0.5, len = 0.8 + R() * 1.5, cap = 0.35 + R() * 0.45, z = (R() - 0.5) * 14;
      let f = m.count;
      m.box(11.6 - len, -0.11, -0.11, 12.4, 0.11, 0.11, [0.6, 0.12, 0]);
      m.move(f, 0, 0, z); m.turn(f, a);
      f = m.count;
      // the cap: a flat dome facing down the shaft, lit from underneath
      const n = 9;
      for (let i = 0; i < n; i++) {
        const p = (i / n) * TAU, q = ((i + 1) / n) * TAU, x = 11.6 - len;
        const rim = (t: number) => [x + 0.25, Math.cos(t) * cap, Math.sin(t) * cap];
        m.tri([x - 0.35, 0, 0], rim(q), rim(p), [1.1, 0.75, 0]);
        m.tri([x + 0.3, 0, 0], rim(p), rim(q), [0.7, 0.25, 0]);
      }
      m.move(f, 0, 0, z); m.turn(f, a);
      lights.push([a, 11.6 - len - 0.45, z]);
    }
    return { mesh: m, lights, spin: 0, size: 1.7 };
  }
  if (level === 'brass') {
    // a great toothed wheel that turns
    const d = [0.8, 0, 0], l = [1.15, 0, 0];
    m.lathe([[12.8, 0.7, d], [10.9, 0.7, l], [10.9, -0.7, d], [12.8, -0.7, d]], lite ? 40 : 64);
    m.lathe([[10.6, 0.25, l], [10.25, 0.0, [1.3, 0.12, 0]], [10.6, -0.25, l]], lite ? 40 : 64);
    for (let i = 0; i < 28; i++) {
      const f = m.count;
      m.box(9.75, -0.36, -0.55, 11.0, 0.36, 0.55, [1.05, 0, 0]);
      m.turn(f, (i / 28) * TAU);
    }
    for (let i = 0; i < 4; i++) lights.push([(i / 4) * TAU + 0.4, 9.9, -0.9]);
    return { mesh: m, lights, spin: 0.22, size: 1.2 };
  }
  if (level === 'glacier') {
    // icicles
    for (let k = 0; k < (lite ? 16 : 24); k++) {
      const a = R() * TAU, len = 1.0 + R() * 2.0, w = 0.25 + R() * 0.45, z = (R() - 0.5) * 30, f = m.count;
      const tip = [12.4 - len - 1.0, 0, -0.6], base = [[12.4, -w, -w], [12.4, w, -w], [12.4, w, w], [12.4, -w, w]];
      for (let i = 0; i < 4; i++) m.tri(tip, base[(i + 1) % 4], base[i], [1.35 - (i % 2) * 0.5, 0.10 + (i % 2) * 0.10, 0]);
      m.move(f, 0, 0, z); m.turn(f, a);
    }
    for (let i = 0; i < 3; i++) lights.push([(i / 3) * TAU + 1.1, 10.3, i * 6 - 6]);
    return { mesh: m, lights, spin: 0, size: 0.9 };
  }
  // reactor: an eight-sided coil ring with glowing windings
  const d = [0.7, 0, 0], l = [1, 0, 0];
  m.lathe([[12.6, 1.3, d], [10.7, 1.0, l], [10.3, 0.35, [1.2, 0.9, 0]], [10.3, -0.35, l], [10.7, -1.0, d], [12.6, -1.3, d]], 8);
  for (let i = 0; i < 8; i++) {
    const f = m.count;
    m.box(10.1, -0.9, -0.14, 11.0, 0.9, 0.14, [0.6, 0.85, 0]);
    m.turn(f, ((i + 0.5) / 8) * TAU);
    lights.push([((i + 0.5) / 8) * TAU, 9.95, 0]);
  }
  return { mesh: m, lights, spin: -0.35, size: 1.4 };
}
