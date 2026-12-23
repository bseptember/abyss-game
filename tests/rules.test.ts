// Every level can be passed, and what is drawn is what is tested.  npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/rules.ts';

const SPECIAL: [string, R.Kind][] = [['The Shaft', R.CLASSIC], ['Glow Caves', R.IRIS], ['The Brassworks', R.TURBINE], ['Blue Glacier', R.JAWS], ['The Reactor', R.RINGS]];

const seeded = (seed: number) => {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
};

/** The openings the game would deal, one gate after another, as main.ts deals them. */
function* deal(special: R.Kind, seed: number, gates: number) {
  const rand = seeded(seed), path: R.Path = { x: 0, y: 0, angle: 0 };
  let speed = R.SPEED_INIT, gap = R.GATE_INITIAL_GAP, z = R.GATE_FIRST_Z, angle = rand() * R.TAU;
  for (let i = 0; i < gates; i++) {
    const g = R.newGate();
    g.z = z;
    if (special === R.CLASSIC) {
      angle = i === 0 ? angle : R.nextGapAngle(angle, speed, rand);
      Object.assign(g, { kind: R.CLASSIC, gapAngle: angle, gapSize: gap, v: R.speedAt(speed, z) });
    } else {
      R.placeGate(g, path, R.kindAt(special, i), { index: i, speed, ahead: i === 0 ? z - R.PLAYER_AHEAD : R.GATE_SPACING, gapSize: gap }, rand);
    }
    yield g;
    gap = Math.max(gap - R.GATE_GAP_SHRINK, R.GATE_MIN_GAP);
    speed = R.speedAt(speed, R.GATE_SPACING);
    z += R.GATE_SPACING;
  }
}

/** A point of the gate that lets the craft through, the one needing least movement. */
function way(g: R.Gate, x: number, y: number, from = 0, to = 7.5) {
  let best: { x: number; y: number; d: number } | null = null;
  for (let r = from; r <= to; r += 0.5) for (let k = 0; k < (r ? 72 : 1); k++) {
    const a = (k / 72) * R.TAU, px = Math.cos(a) * r, py = Math.sin(a) * r, c = R.passCloseness(g, px, py);
    if (c < 0 || c > 0.55) continue;
    const d = Math.hypot(px - x, py - y);
    if (!best || d < best.d) best = { x: px, y: py, d };
  }
  return best;
}

test('every gate of every level has a comfortable way through', () => {
  for (const [name, special] of SPECIAL) for (let seed = 1; seed <= 40; seed++) {
    let i = 0;
    for (const g of deal(special, seed, 250)) {
      if (special !== R.CLASSIC) assert.ok(R.passCloseness(g, g.sx, g.sy) >= 0, `${name} seed ${seed} gate ${i}: the dealt path is blocked`);
      assert.ok(way(g, 0, 0), `${name} seed ${seed} gate ${i}: no way through`);
      i++;
    }
  }
});

// A flyer that only looks at the next gate and steers like a player (same
// smoothing, same top speed curve, a reaction delay) gets to 6 000 m in every level.
for (const [name, special] of SPECIAL) {
  test(`${name} can be flown to 6 000 m`, () => {
    for (let seed = 1; seed <= 25; seed++) {
      const gates = [...deal(special, seed * 7919, 200)];
      const p = { x: 0, y: 0 };
      let speed = R.SPEED_INIT, cam = 0, i = 0, tx = 0, ty = 0, since = 0, aimFor = -1;
      // The new levels are flown plainly: aim at the opening and wait. The Shaft keeps
      // its own old gap dealing, so its flyer steers like a player: it flicks past.
      const dt = 1 / 60, react = 0.08;
      let gx = 0, gy = 0;
      while (cam < 6000) {
        speed = Math.min(speed + R.SPEED_ACCEL * dt, R.SPEED_MAX);
        const prev = cam;
        cam += speed * dt;
        since += dt;
        if (aimFor !== i && since >= react) {
          const g = gates[i];
          const s = special === R.CLASSIC ? way(g, p.x, p.y, 3, 5)! : { x: g.sx, y: g.sy };
          gx = s.x; gy = s.y; aimFor = i;
        }
        const flick = special === R.CLASSIC ? 1.5 : 0;
        tx = gx + (gx - p.x) * flick; ty = gy + (gy - p.y) * flick;
        R.follow(p, tx, ty, dt);
        const g = gates[i];
        if (prev + R.PLAYER_AHEAD < g.z && cam + R.PLAYER_AHEAD >= g.z) {
          assert.ok(R.passCloseness(g, p.x, p.y) >= 0, `${name} seed ${seed}: hit at gate ${i}, ${Math.round(cam)} m`);
          i++;
          since = 0;
        }
      }
      assert.ok(i > 190);
    }
  });
}

test('each level has an obstacle the others do not', () => {
  const kinds = SPECIAL.map(([, k]) => new Set([...deal(k, 3, 30)].map((g) => g.kind)));
  SPECIAL.forEach(([, k], i) => {
    assert.ok(kinds[i].has(k));
    if (k !== R.CLASSIC) kinds.forEach((set, j) => { if (j !== i) assert.ok(!set.has(k)); });
  });
});

test('a new obstacle is closed somewhere: it is not decoration', () => {
  for (const [, k] of SPECIAL) for (const g of deal(k, 11, 30)) {
    let hits = 0, all = 0;
    for (let x = -8; x <= 8; x += 0.5) for (let y = -8; y <= 8; y += 0.5) if (Math.hypot(x, y) <= 8.5) { all++; if (R.passCloseness(g, x, y) < 0) hits++; }
    assert.ok(hits / all > 0.3);
  }
});

test('a moving obstacle is exactly where it is tested before the craft arrives', () => {
  for (const [, k] of SPECIAL) for (const g of deal(k, 5, 60)) {
    for (const d of [0, g.v * R.LOCK_SECONDS * 0.99]) {
      const pose = R.poseOf(g, d);
      assert.deepEqual([pose.a, pose.b, pose.c], [g.a, g.b, g.c]);
    }
  }
});

test('the moving obstacles do move while far off', () => {
  for (const k of [R.IRIS, R.TURBINE, R.JAWS, R.RINGS] as R.Kind[]) {
    const g = [...deal(k, 9, 10)].find((x) => x.kind === k)!;
    const seen = new Set<string>();
    for (let d = 6; d < 48; d += 3) { const p = R.poseOf(g, d); seen.add(`${p.a.toFixed(2)} ${p.b.toFixed(2)} ${p.c.toFixed(2)}`); }
    assert.ok(seen.size > 5);
  }
});

// The first level must play as it did: same numbers, same test.
test('The Shaft keeps its rules', () => {
  assert.deepEqual([R.SPEED_INIT, R.SPEED_MAX, R.SPEED_ACCEL, R.GATE_SPACING, R.GATE_GAP_SHRINK, R.GATE_FIRST_Z, R.PLAYER_RADIUS, R.PLAYER_MAX_R, R.PLAYER_SMOOTH], [18, 130, 0.7, 30, 0.01, 140, 0.4, 8.5, 6]);
  const g = R.newGate();
  g.gapAngle = 1;
  g.gapSize = 1.2;
  const half = 0.6 - Math.asin(0.4 / 5);
  const at = (a: number) => R.passCloseness(g, Math.cos(a) * 5, Math.sin(a) * 5);
  assert.ok(at(1 + half - 0.001) >= 0);
  assert.equal(at(1 + half + 0.001), -1);
  assert.equal(at(1 - half - 0.001), -1);
  const rand = seeded(2);
  assert.ok(Math.abs(R.wrapAngle(R.nextGapAngle(0, 130, rand))) <= Math.PI * 0.45 + 1e-9);
});
