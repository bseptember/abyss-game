// The craft you can fly. Seen from behind, so each one is shaped to read from
// there: its outline, how it moves and what it leaves behind. Hit size is the
// same for all of them.

import * as THREE from 'three';
import type { SkinId } from './progress';
import { Mesh3, TAU } from './mesh';

export interface Trail {
  /** Where the trail leaves the craft, (x, y) in metres, at time t. */
  at: (t: number) => [number, number][];
  width: number;
  colour: number[] | null;      // null: the level's own pale light
  length: number;               // times the usual
  strength: number;
}

export interface Part {
  mesh: Mesh3;
  /** Where the part turns about, and how it moves with time. */
  pivot?: [number, number, number];
  move?: (o: THREE.Object3D, t: number) => void;
}

export interface SkinShape {
  steel: number[];
  accent: number[] | null;      // cold light on the craft; null: the level's
  glow: number[];               // the engine's soft light
  parts: Part[];
  trail: Trail;
  /** Nose-down lean, so a flat craft shows its outline from behind. */
  tilt?: number;
  /** How much further back a wide craft is held in the picker. */
  far?: number;
}

const fixed = (pts: [number, number][]) => () => pts;

/** A thin solid plate from an outline in (x, z), at height y(x). */
function plate(m: Mesh3, pts: [number, number][], thick: number, g: number[], lift: (x: number) => number = () => 0) {
  for (const s of [1, -1]) {
    for (let i = 1; i + 1 < pts.length; i++) {
      const v = (k: number) => [pts[k][0], lift(pts[k][0]) + s * thick, pts[k][1]];
      const gg = s > 0 ? g : [g[0] * 0.65, g[1], g[2]];
      if (s > 0) m.tri(v(0), v(i + 1), v(i), gg); else m.tri(v(0), v(i), v(i + 1), gg);
    }
  }
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
    m.flat([[x0, lift(x0) + thick, z0], [x1, lift(x1) + thick, z1], [x1, lift(x1) - thick, z1], [x0, lift(x0) - thick, z0]], [g[0] * 1.3, g[1], g[2]]);
  }
}

/** The engine seen from behind: a ring and a lit core. */
function engine(m: Mesh3, r: number, z: number, light = 1.3) {
  m.lathe([[r * 0.55, z + 0.17, [0.2, light * 0.8, 0]], [r * 0.68, z, [0.6, 0.55, 0]], [r, z, [1.4, 0, 0]], [r * 1.15, z + 0.3, [1, 0, 0]]], 10);
  m.lathe([[0.0, z + 0.2, [0, light * 1.15, 0]], [r * 0.57, z + 0.16, [0, light * 0.7, 0]]], 10);
}

function lamp(): SkinShape {
  // three swept fins round a dark hull
  const m = new Mesh3();
  const hull = [1, 0, 0], edge = [1.5, 0, 0];
  m.lathe([[0.16, -0.78, [0.2, 1.1, 0]], [0.20, -0.95, [0.6, 0.55, 0]], [0.30, -0.95, edge], [0.36, -0.6, hull], [0.40, 0.0, hull], [0.30, 0.8, hull], [0.12, 1.5, edge], [0.0, 1.75, edge]], 10);
  m.lathe([[0.0, -0.74, [0, 1.5, 0]], [0.17, -0.78, [0, 0.9, 0]]], 10);
  for (let k = 0; k < 3; k++) {
    const f = m.count, t = 0.05;
    const A = [0.32, 0.75], B = [0.95, -0.35], C = [1.0, -1.15], D = [0.34, -0.7];   // (out, z)
    for (const s of [-t, t]) {
      const p = [[A[0], s, A[1]], [B[0], s * 0.4, B[1]], [C[0], s * 0.4, C[1]], [D[0], s, D[1]]];
      m.flat(s > 0 ? p : p.reverse(), [1.15, 0, 0]);
    }
    m.flat([[D[0], -t * 1.4, D[1]], [D[0], t * 1.4, D[1]], [C[0], t, C[1]], [C[0], -t, C[1]]], [0.8, 0.28, 0]);
    m.box(0.93, -0.055, -1.22, 1.04, 0.055, -0.3, [0.6, 1.0, 0]);
    m.turn(f, Math.PI / 2 + (k * TAU) / 3);
  }
  return {
    steel: [0.42, 0.50, 0.52], accent: null, glow: [0.42, 0.56, 0.58], parts: [{ mesh: m }],
    trail: { at: fixed([0, 1, 2].map((k) => { const a = Math.PI / 2 + (k * TAU) / 3; return [Math.cos(a) * 0.985, Math.sin(a) * 0.985]; })), width: 0.05, colour: null, length: 1, strength: 1 },
  };
}

function dart(): SkinShape {
  const m = new Mesh3();
  m.lathe([[0.10, -1.0, [0.5, 0.6, 0]], [0.22, -0.8, [1.2, 0, 0]], [0.20, 0.3, [1, 0, 0]], [0.10, 1.5, [1.3, 0, 0]], [0.0, 2.3, [1.5, 0, 0]]], 8);
  engine(m, 0.2, -1.05);
  for (const s of [-1, 1]) {
    plate(m, [[0.12 * s, 0.9], [1.45 * s, -0.95], [1.4 * s, -1.25], [0.16 * s, -0.6]], 0.035, [1.2, 0, 0]);
    m.box(1.34 * s - 0.05, -0.05, -1.45, 1.34 * s + 0.05, 0.05, -0.6, [0.5, 1.2, 0]);
    // twin tail fins in a wide V
    m.flat([[0.12 * s, 0.12, -0.3], [0.5 * s, 0.75, -1.15], [0.45 * s, 0.7, -1.3], [0.12 * s, 0.12, -0.95]], [1.1, 0.12, 0]);
  }
  return {
    tilt: 0.42, far: 1.5,
    steel: [0.78, 0.68, 0.36], accent: [1.0, 0.92, 0.55], glow: [0.72, 0.60, 0.30], parts: [{ mesh: m }],
    trail: { at: fixed([[-1.34, 0], [1.34, 0]]), width: 0.035, colour: [1.0, 0.88, 0.45], length: 1.9, strength: 1.3 },
  };
}

function moth(): SkinShape {
  const body = new Mesh3();
  body.lathe([[0.0, -0.95, [1.2, 0.3, 0]], [0.24, -0.7, [0.8, 0, 0]], [0.30, -0.2, [1.1, 0, 0]], [0.18, 0.15, [0.7, 0, 0]], [0.30, 0.45, [1.1, 0, 0]], [0.18, 0.85, [1.2, 0, 0]], [0.0, 1.0, [1.3, 0, 0]]], 9);
  for (const s of [-1, 1]) {
    body.flat([[0.1 * s, 0.12, 0.9], [0.45 * s, 0.75, 1.3], [0.52 * s, 0.72, 1.3], [0.16 * s, 0.1, 0.9]], [0.9, 0.35, 0]);
    body.box(0.45 * s - 0.08, 0.68, 1.24, 0.45 * s + 0.08, 0.84, 1.36, [0.4, 1.3, 0]);
  }
  const wing = (s: number) => {
    const m = new Mesh3();
    plate(m, [[0, 0.75], [0.55 * s, 0.95], [1.3 * s, 0.6], [1.35 * s, 0.05], [0.8 * s, -0.2], [0, 0.0]], 0.02, [1.35, 0.22, 0]);
    plate(m, [[0, -0.05], [0.7 * s, -0.3], [0.9 * s, -0.75], [0.55 * s, -1.05], [0, -0.55]], 0.02, [1.05, 0.28, 0]);
    // eye spots
    plate(m, [[0.78 * s, 0.55], [1.02 * s, 0.4], [0.82 * s, 0.22], [0.6 * s, 0.4]], 0.045, [0.5, 1.1, 0]);
    plate(m, [[0.48 * s, -0.55], [0.62 * s, -0.66], [0.5 * s, -0.8], [0.38 * s, -0.66]], 0.045, [0.5, 1.0, 0]);
    return m;
  };
  const beat = (s: number) => (o: THREE.Object3D, t: number) => { o.rotation.z = s * (0.12 + Math.sin(t * 9) * 0.62); };
  return {
    tilt: 0.62,
    steel: [0.66, 0.50, 0.78], accent: [0.90, 0.80, 1.0], glow: [0.50, 0.36, 0.66],
    parts: [{ mesh: body }, { mesh: wing(1), move: beat(1) }, { mesh: wing(-1), move: beat(-1) }],
    trail: {
      at: (t) => { const a = 0.12 + Math.sin(t * 9) * 0.62; return [[Math.cos(a) * 1.3, Math.sin(a) * 1.3], [-Math.cos(a) * 1.3, Math.sin(a) * 1.3]]; },
      width: 0.11, colour: [0.72, 0.52, 0.95], length: 1.1, strength: 0.75,
    },
  };
}

function manta(): SkinShape {
  const body = new Mesh3();
  plate(body, [[0, 1.3], [0.55, 0.45], [0.5, -0.55], [0, -0.9], [-0.5, -0.55], [-0.55, 0.45]], 0.09, [1.45, 0.16, 0]);
  body.box(-0.05, -0.05, -2.4, 0.05, 0.05, -0.8, [1.1, 0.35, 0]);
  body.box(-0.13, -0.04, -2.65, 0.13, 0.04, -2.4, [0.5, 1.3, 0]);
  for (const s of [-1, 1]) {
    // the two horns at the front
    plate(body, [[0.2 * s, 1.15], [0.36 * s, 1.85], [0.5 * s, 0.95]], 0.04, [1.3, 0.1, 0]);
    body.box(0.2 * s - 0.08, 0.1, -0.35, 0.2 * s + 0.08, 0.17, 0.15, [0.3, 1.2, 0]);
  }
  const wing = (s: number) => {
    const m = new Mesh3();
    plate(m, [[0, 0.75], [0.85 * s, 0.1], [1.25 * s, -0.6], [0.55 * s, -0.4], [0, -0.55]], 0.035, [1.15, 0.06, 0], (x) => Math.abs(x) * Math.abs(x) * 0.1);
    m.box(1.18 * s - 0.05, 0.1, -0.72, 1.18 * s + 0.05, 0.2, -0.45, [0.4, 1.4, 0]);
    return m;
  };
  const flap = (s: number) => (o: THREE.Object3D, t: number) => { o.rotation.z = s * Math.sin(t * 3.2) * 0.34; };
  return {
    tilt: 0.62, far: 1.9,
    steel: [0.24, 0.62, 0.95], accent: [0.45, 0.90, 1.0], glow: [0.20, 0.46, 0.72],
    parts: [{ mesh: body }, { mesh: wing(1), move: flap(1) }, { mesh: wing(-1), move: flap(-1) }],
    trail: { at: (t) => [[Math.sin(t * 4) * 0.22, 0]], width: 0.17, colour: [0.35, 0.78, 1.0], length: 2.4, strength: 0.9 },
  };
}

function bird(): SkinShape {
  const body = new Mesh3();
  // a round bird, head up over its back so it shows from behind
  body.lathe([[0.0, -0.85, [1, 0, 0]], [0.30, -0.6, [1, 0, 0]], [0.46, -0.1, [1.15, 0, 0]], [0.40, 0.35, [1.1, 0, 0]], [0.0, 0.65, [1.2, 0, 0]]], 10);
  let f = body.count;
  body.lathe([[0.0, -0.4, [1.7, 0, 0]], [0.34, -0.12, [1.8, 0, 0]], [0.36, 0.15, [1.7, 0, 0]], [0.0, 0.42, [1.6, 0, 0]]], 9);
  body.move(f, 0, 0.72, 0.55);
  for (const s of [-1, 1]) body.box(0.25 * s - 0.09, 0.8, 0.4, 0.25 * s + 0.09, 0.97, 0.56, [0.1, 1.6, 0]);   // eyes
  body.tri([-0.18, 0.74, 0.9], [0.18, 0.74, 0.9], [0, 0.66, 1.6], [1.0, 1.1, 0]);                             // beak
  body.tri([0.18, 0.74, 0.9], [-0.18, 0.74, 0.9], [0, 0.54, 1.4], [0.8, 1.0, 0]);
  body.tri([-0.05, 1.04, 0.5], [0.05, 1.04, 0.5], [0, 1.42, 0.15], [1.2, 0.8, 0]);                              // crest
  for (const a of [-0.55, 0, 0.55]) {                                                                          // tail fan
    f = body.count;
    plate(body, [[-0.09, -0.55], [0.09, -0.55], [0.2, -1.35], [0, -1.5], [-0.2, -1.35]], 0.025, [0.75, 0.3, 0]);
    body.turn(f, a * 0.9);
    body.move(f, -Math.sin(a) * 0.25, -0.05, 0);
  }
  // the rocket strapped under it
  f = body.count;
  body.lathe([[0.19, -0.75, [1.8, 0, 0]], [0.19, 0.45, [1.8, 0.05, 0]], [0.0, 0.8, [2.0, 0, 0]]], 8);
  engine(body, 0.19, -0.95, 1.6);
  body.move(f, 0, -0.55, 0);
  const wing = (s: number) => {
    const m = new Mesh3();
    plate(m, [[0.3 * s, 0.4], [0.9 * s, 0.35], [1.35 * s, -0.05], [1.15 * s, -0.15], [1.2 * s, -0.4], [0.9 * s, -0.35], [0.85 * s, -0.55], [0.3 * s, -0.2]], 0.035, [1.6, 0.06, 0]);
    plate(m, [[0.95 * s, 0.2], [1.3 * s, -0.04], [1.0 * s, -0.05]], 0.05, [0.6, 1.0, 0]);
    return m;
  };
  const flap = (s: number) => (o: THREE.Object3D, t: number) => { o.rotation.z = s * Math.sin(t * 11) * 0.55; };
  return {
    steel: [0.12, 0.66, 0.54], accent: [1.0, 0.93, 0.45], glow: [0.80, 0.72, 0.36],
    parts: [{ mesh: body }, { mesh: wing(1), move: flap(1) }, { mesh: wing(-1), move: flap(-1) }],
    trail: { at: (t) => [[Math.sin(t * 23) * 0.05, -0.55], [Math.sin(t * 31 + 2) * 0.2, -0.55]], width: 0.13, colour: [1.0, 0.90, 0.40], length: 1.5, strength: 1.0 },
  };
}

function gyro(): SkinShape {
  const core = new Mesh3();
  const R = 0.34, v = [[R, 0, 0], [-R, 0, 0], [0, R, 0], [0, -R, 0], [0, 0, R * 1.3], [0, 0, -R * 1.3]];
  for (const a of [0, 1]) for (const b of [2, 3]) for (const c of [4, 5]) {
    const odd = (a + b + c) % 2;
    core.tri(v[a], v[odd ? c : b], v[odd ? b : c], [0.8, 0.45 + 0.55 * odd, 0]);
  }
  const ring = (r: number, tint: number) => {
    const m = new Mesh3();
    m.lathe([[r - 0.09, 0, [1, tint, 0]], [r, -0.1, [1.3, 0, 0]], [r + 0.09, 0, [1, 0, 0]], [r, 0.1, [1.3, 0, 0]], [r - 0.09, 0, [1, tint, 0]]], 22);
    for (let i = 0; i < 3; i++) {
      const f = m.count;
      m.box(r - 0.14, -0.1, -0.14, r + 0.14, 0.1, 0.14, [0.3, 1.3, 0]);
      m.turn(f, (i / 3) * TAU);
    }
    return m;
  };
  return {
    steel: [0.56, 0.76, 0.66], accent: [0.62, 1.0, 0.80], glow: [0.30, 0.70, 0.52],
    parts: [
      { mesh: core, move: (o, t) => o.rotation.set(t * 1.3, t * 1.9, 0) },
      { mesh: ring(0.78, 0.5), move: (o, t) => o.rotation.set(t * 2.6, 0.5, 0) },
      { mesh: ring(1.08, 0.25), move: (o, t) => o.rotation.set(0.45, t * 2.0, t * 0.7) },
    ],
    trail: {
      // two points circling: the trail is a twisted pair
      at: (t) => [[Math.cos(t * 7) * 0.75, Math.sin(t * 7) * 0.75], [-Math.cos(t * 7) * 0.75, -Math.sin(t * 7) * 0.75]],
      width: 0.06, colour: [0.45, 1.0, 0.70], length: 1.8, strength: 1.2,
    },
  };
}

function saucer(): SkinShape {
  const disc = new Mesh3();
  // turned on a lathe about z, then stood up so its axis is y
  disc.lathe([[0.0, -0.3, [0.7, 0, 0]], [0.6, -0.22, [0.8, 0, 0]], [1.3, -0.04, [1.3, 0, 0]], [1.28, 0.06, [1.5, 0, 0]], [0.55, 0.2, [1.0, 0, 0]], [0.45, 0.46, [0.6, 0.7, 0]], [0.0, 0.6, [0.7, 0.9, 0]]], 20);
  for (let i = 0; i < 8; i++) {
    const f = disc.count;
    disc.box(1.18, -0.09, -0.12, 1.36, 0.09, 0.08, [0.2, i % 2 ? 1.5 : 0.7, 0]);
    disc.turn(f, (i / 8) * TAU);
  }
  disc.lathe([[0.35, -0.34, [0.3, 1.2, 0]], [0.0, -0.4, [0.2, 1.4, 0]]], 12);
  for (let i = 0; i < disc.pos.length; i += 3) {
    const y = disc.pos[i + 1], z = disc.pos[i + 2];
    disc.pos[i + 1] = z; disc.pos[i + 2] = -y;
    const ny = disc.nor[i + 1], nz = disc.nor[i + 2];
    disc.nor[i + 1] = nz; disc.nor[i + 2] = -ny;
  }
  return {
    steel: [0.70, 0.74, 0.86], accent: [0.72, 0.84, 1.0], glow: [0.46, 0.52, 0.84],
    parts: [{ mesh: disc, move: (o, t) => { o.rotation.order = 'XYZ'; o.rotation.set(-0.42, t * 2.4, 0); } }],
    trail: { at: fixed([[-0.95, -0.08], [-0.34, -0.3], [0.34, -0.3], [0.95, -0.08]]), width: 0.04, colour: [0.55, 0.66, 1.0], length: 0.7, strength: 1.1 },
  };
}

export const SHAPES: Record<SkinId, () => SkinShape> = { lamp, dart, moth, manta, bird, gyro, saucer };
