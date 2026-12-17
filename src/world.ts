// The shaft and everything in it. This file only draws: the rules, the gates'
// positions and every hit test live in main.ts and are passed in each frame.

import * as THREE from 'three';
import * as S from './shaders';
import { CAP, LETTERS } from './title-shapes';

const TAU = Math.PI * 2;
const SECTION = 40;            // length of one stretch of rock between two frames
const SECTIONS = 8;
const ROCK_R = 11.5;
export const VIEW_FAR = 330;

type Uniforms = Record<string, { value: any }>;

export interface GateView {
  z: number; gapAngle: number; gapSize: number;
  active: boolean; passed: boolean; flashTimer: number;
}

export interface Frame {
  dt: number; time: number;
  cameraZ: number;                        // run distance: gates and level numbers are placed by this
  shaftZ: number;                         // rock scroll: never jumps back, so a new run has no visible cut
  camX: number; camY: number; camBack: number; camRoll: number; fov: number; lookX: number; lookY: number;
  playerX: number; playerY: number; bank: number; pitch: number;
  shipVisible: boolean; thrust: number;
  shipLag: number;                        // 1 still behind the camera .. 0 in its place
  speed: number;                          // metres per second, for streaks
  depth: number;                          // picks the kind of rock
  lamp: number;                           // 0 dark .. 1 full
  lampX: number; lampY: number; lampZ: number;
  gates: GateView[];
  heat: number;                           // overall heat of closed bars
  hitGate: GateView | null;               // the gate that broke you stays white hot
  title: number;                          // 1 title letters in place .. 0 gone past the camera
}

// ─── What the rock is like, by depth ───────────────────────

interface Stratum {
  d: number; a: number[]; b: number[]; c: number[]; reach: number;
  rock: number[]; wet: number; relief: number; frames: number; silt: number;
}
const STRATA: Stratum[] = [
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
];
const STRATUM_BLEND = 130;

// ─── Small mesh builder ────────────────────────────────────

class Mesh3 {
  pos: number[] = []; nor: number[] = []; g: number[] = []; idx: number[] = [];
  quad(p: number[][], n: number[][], g: number[][]) {
    const b = this.pos.length / 3;
    for (let i = 0; i < 4; i++) { this.pos.push(...p[i]); this.nor.push(...n[i]); this.g.push(...g[i]); }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  flat(p: number[][], g: number[]) {
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const v = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const q = [n[0] / l, n[1] / l, n[2] / l];
    this.quad(p, [q, q, q, q], [g, g, g, g]);
  }
  /** Box between two corners. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, g: number[]) {
    this.flat([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], g);
    this.flat([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], g);
    this.flat([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], g);
    this.flat([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], g);
    this.flat([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], g);
    this.flat([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], g);
  }
  /** Sweep a profile of (radius, z) points round the axis. Outside is to the left of travel along +z. */
  lathe(profile: [number, number, number[]][], seg: number) {
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, z0, g0] = profile[k], [r1, z1, g1] = profile[k + 1];
      const l = Math.hypot(r1 - r0, z1 - z0) || 1;
      const nr = (z1 - z0) / l, nz = -(r1 - r0) / l;
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        this.quad(
          [[r0 * ca, r0 * sa, z0], [r0 * cb, r0 * sb, z0], [r1 * cb, r1 * sb, z1], [r1 * ca, r1 * sa, z1]],
          [[nr * ca, nr * sa, nz], [nr * cb, nr * sb, nz], [nr * cb, nr * sb, nz], [nr * ca, nr * sa, nz]],
          [g0, g0, g1, g1],
        );
      }
    }
  }
  turn(from: number, a: number) {       // rotate vertices added since `from` about z
    const c = Math.cos(a), s = Math.sin(a);
    for (const arr of [this.pos, this.nor]) {
      for (let i = from * 3; i < arr.length; i += 3) {
        const x = arr[i], y = arr[i + 1];
        arr[i] = x * c - y * s; arr[i + 1] = x * s + y * c;
      }
    }
  }
  get count() { return this.pos.length / 3; }
  build(into: THREE.BufferGeometry = new THREE.BufferGeometry()) {
    into.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    into.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    into.setAttribute('aG', new THREE.Float32BufferAttribute(this.g, 3));
    into.setIndex(this.idx);
    return into;
  }
}

const rnd = (seed: number) => {        // fixed seed: the rock is the same on every visit
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
};

interface Spark { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number }
interface Shard { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; s: number }

// ─── World ─────────────────────────────────────────────────

export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(78, 1, 0.3, 420);

  private u: Uniforms;
  private rockTarget: THREE.WebGLRenderTarget | null = null;
  private sections!: THREE.InstancedBufferAttribute;
  private frames!: THREE.InstancedBufferAttribute;
  private gateA!: THREE.InstancedBufferAttribute;
  private gateB!: THREE.InstancedBufferAttribute;
  private gateGeo!: THREE.InstancedBufferGeometry;
  private beamGeo!: THREE.InstancedBufferGeometry;
  private beamA!: THREE.InstancedBufferAttribute;
  private beamB!: THREE.InstancedBufferAttribute;
  private ship = new THREE.Group();
  private shipMat!: THREE.ShaderMaterial;
  private ribbon!: THREE.Mesh;
  private ribbonPos!: Float32Array;
  private history: number[] = [];        // x, y, run distance, bank: newest first
  private glowGeo!: THREE.InstancedBufferGeometry;
  private glowS!: THREE.InstancedBufferAttribute;
  private glowC!: THREE.InstancedBufferAttribute;
  private glowN = 0;
  private shards!: THREE.InstancedMesh;
  private shardData: Shard[] = [];
  private shardTime = -1;
  private sparks: Spark[] = [];
  private letters: { mesh: THREE.Mesh; i: number; w: number }[] = [];
  private lettersGroup = new THREE.Group();
  private paint!: THREE.Mesh;
  private paintCanvas = document.createElement('canvas');
  private paintTex!: THREE.CanvasTexture;
  private paintMark = -1;
  private pipes!: THREE.Mesh;
  private frameAmount = 1;
  private seen: GateView[] = [];
  private m4 = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();

  constructor(private renderer: THREE.WebGLRenderer, private lite: boolean, gatePool: number) {
    const v3 = (a: number[]) => ({ value: new THREE.Vector3(a[0], a[1], a[2]) });
    const s = STRATA[0];
    this.u = {
      uFogA: v3(s.a), uFogB: v3(s.b), uFogC: v3(s.c), uFogK: { value: 1 / s.reach },
      uRock: { value: null }, uRockCol: v3(s.rock), uWet: { value: s.wet }, uRelief: { value: s.relief },
      uLamp: v3([0, 0, 14]), uLampI: { value: 1 }, uTime: { value: 0 }, uSteel: v3([0.40, 0.47, 0.48]),
      uColdCol: v3([0.80, 0.95, 0.96]),
      uGate0: { value: new THREE.Vector4(-99, 0, 0, 0) }, uGate1: { value: new THREE.Vector4(-99, 0, 0, 0) },
      uScroll: { value: 0 }, uStreak: { value: 1 }, uSilt: { value: 1 },
    };
    this.bakeRock();
    this.buildRock();
    this.buildFrames();
    this.buildPipes();
    this.buildGates(gatePool);
    this.buildBeams();
    this.buildBottom();
    this.buildShip();
    this.buildRibbon();
    this.buildSilt();
    this.buildGlows();
    this.buildShards();
    this.buildLetters();
    this.buildPaint();
  }

  // ─── Building ────────────────────────

  private mat(vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}, own: Uniforms = {}) {
    return new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...this.u, ...own }, fog: false, toneMapped: false, ...extra });
  }

  private steel(own: Uniforms = {}, defines?: Record<string, string>) {
    const p: THREE.ShaderMaterialParameters = { side: THREE.DoubleSide };
    if (defines) p.defines = defines;
    return this.mat(S.STEEL_VERT, S.STEEL_FRAG, p, {
      uKey: { value: new THREE.Vector3(0, 0, 0.0001) }, uGlow: { value: 1 }, uHeat: { value: 0 }, uFogMul: { value: 1 }, ...own,
    });
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, order = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    this.scene.add(m);
    return m;
  }

  /** Draws the rock picture on the graphics chip. Called again if the browser drops the 3D context. */
  bakeRock() {
    const size = this.lite ? 512 : 1024;
    if (!this.rockTarget) {
      this.rockTarget = new THREE.WebGLRenderTarget(size, size, {
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
        minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
        generateMipmaps: true, depthBuffer: false,
        anisotropy: Math.min(this.lite ? 2 : 8, this.renderer.capabilities.getMaxAnisotropy()),
      });
    }
    const sc = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({ vertexShader: S.BAKE_VERT, fragmentShader: S.BAKE_FRAG, depthTest: false });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    sc.add(quad);
    this.renderer.setRenderTarget(this.rockTarget);
    this.renderer.render(sc, this.camera);
    this.renderer.setRenderTarget(null);
    quad.geometry.dispose();
    mat.dispose();
    this.u.uRock.value = this.rockTarget.texture;
  }

  private buildRock() {
    // One stretch of bored rock: ledges and slabs that lean into the shaft.
    const R = rnd(7), A = this.lite ? 40 : 72, L = this.lite ? 20 : 40;
    const slab: number[][] = [];
    for (let k = 0; k < 9; k++) slab.push(Array.from({ length: 11 }, () => R()));
    const sm = (x: number) => { const t = Math.min(1, Math.max(0, (x - 0.32) / 0.36)); return t * t * (3 - 2 * t); };
    const at = (x: number, y: number) => slab[((y % 9) + 9) % 9][((x % 11) + 11) % 11];
    const bump = (a: number, z: number) => {
      const u = (a / TAU) * 11, v = (z / SECTION) * 8;
      const i = Math.floor(u), j = Math.floor(v), f = sm(u - i), g = sm(v - j);
      const x0 = at(i, j) + (at(i + 1, j) - at(i, j)) * f, x1 = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * f;
      return x0 + (x1 - x0) * g;
    };
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= L; j++) {
      const z = (j / L) * SECTION;
      const ends = Math.min(1, Math.min(j, L - j) / (L * 0.1));
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * TAU;
        const r = Math.max(10.9, ROCK_R + ends * (bump(i === A ? 0 : a, z) - 0.28) * 3.4);
        pos.push(Math.cos(a) * r, Math.sin(a) * r, z);
        uv.push((i / A) * 4, z / 18);
      }
    }
    for (let j = 0; j < L; j++) for (let i = 0; i < A; i++) {
      const b = j * (A + 1) + i;
      idx.push(b, b + 1, b + A + 2, b, b + A + 2, b + A + 1);
    }
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    base.setIndex(idx);
    base.computeVertexNormals();
    const n = base.getAttribute('normal') as THREE.BufferAttribute;
    for (let j = 0; j <= L; j++) {          // close the seam
      const a = j * (A + 1), b = a + A;
      const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
    if (n.getX(0) * pos[0] + n.getY(0) * pos[1] > 0) {   // make every normal face the axis
      for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('normal', n);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.sections = new THREE.InstancedBufferAttribute(new Float32Array((SECTIONS + 1) * 2), 2);
    geo.setAttribute('iW', this.sections);
    geo.instanceCount = SECTIONS + 1;
    this.add(geo, this.mat(S.ROCK_VERT, S.ROCK_FRAG, { side: THREE.DoubleSide }), 2);
  }

  private buildFrames() {
    // Steel ring beam at every joint, with plates across it.
    const m = new Mesh3();
    const d = [0.75, 0, 0], l = [1, 0, 0];
    m.lathe([[12.6, 0.9, d], [10.75, 0.9, l], [10.75, 0.6, l], [11.25, 0.6, d], [11.25, -0.6, d], [10.75, -0.6, l], [10.75, -0.9, l], [12.6, -0.9, d]], this.lite ? 40 : 64);
    for (let i = 0; i < 10; i++) {
      const f = m.count;
      m.box(10.55, -0.35, -1.0, 11.6, 0.35, 1.0, [0.85, 0, 0]);
      m.turn(f, (i / 10) * TAU + 0.2);
    }
    const geo = m.build(new THREE.InstancedBufferGeometry()) as THREE.InstancedBufferGeometry;
    this.frames = new THREE.InstancedBufferAttribute(new Float32Array((SECTIONS + 1) * 3), 3);
    geo.setAttribute('iW', this.frames);
    geo.instanceCount = SECTIONS + 1;
    this.add(geo, this.steel({}, { SECTIONS: '1' }), 1);
  }

  private buildPipes() {
    // Guide rails and pipes run the whole way down, so they need no scrolling.
    const m = new Mesh3();
    const runs: [number, number, number][] = [[3.62, 10.75, 0.26], [3.70, 10.9, 0.15], [3.765, 10.95, 0.11], [6.05, 10.8, 0.2], [1.45, 10.85, 0.16], [1.52, 10.95, 0.1]];
    const g = [0.9, 0, 0];
    for (const [a, r, w] of runs) {
      const cx = Math.cos(a) * r, cy = Math.sin(a) * r, seg = 6;
      for (let k = 0; k < 14; k++) {
        const z0 = -14 + k * k * 1.45, z1 = -14 + (k + 1) * (k + 1) * 1.45;
        for (let i = 0; i < seg; i++) {
          const p = (i / seg) * TAU, q = ((i + 1) / seg) * TAU;
          const n0 = [Math.cos(p), Math.sin(p), 0], n1 = [Math.cos(q), Math.sin(q), 0];
          const c = (n: number[], z: number) => [cx + n[0] * w, cy + n[1] * w, z];
          m.quad([c(n0, z0), c(n1, z0), c(n1, z1), c(n0, z1)], [n0, n1, n1, n0], [g, g, g, g]);
        }
      }
    }
    this.pipes = this.add(m.build(), this.steel(), 1);
  }

  private buildGates(pool: number) {
    const P: number[] = [], N: number[] = [], G: number[] = [], I: number[] = [];
    const quad = (p: number[][], n: number[], g: number[][]) => {
      const b = P.length / 4;
      for (let i = 0; i < 4; i++) { P.push(...p[i]); N.push(...n); G.push(...g[i]); }
      I.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    const CLOSED = 0, OPEN = 1, FULL = 2;
    /** Bar that follows the circle: raised ridge in front, which carries the heat. */
    const hoop = (seg: number, n: number, r0: number, r1: number, z0: number, deep: number, shade: number, hot: number, cold = 0) => {
      const mid = (r0 + r1) / 2, up = Math.min(0.28, (r1 - r0) * 0.35);
      const tilt = Math.hypot(up, (r1 - r0) / 2), nx = up / tilt, nz = -(r1 - r0) / 2 / tilt;
      // [r, z, heat] to [r, z, heat], then the face's normal (out, z) and shade
      const faces: [number, number, number, number, number, number, number, number, number][] = [
        [r0, z0, 0.1, mid, z0 - up, 1, -nx, nz, 1], [mid, z0 - up, 1, r1, z0, 0.1, nx, nz, 1],
        [r0, z0 + deep, 0, r0, z0, 0.1, -1, 0, 0.7], [r1, z0, 0.1, r1, z0 + deep, 0, 1, 0, 0.7],
      ];
      for (const [ra, za, ha, rb, zb, hb, nr, nzz, k] of faces) {
        for (let i = 0; i < n; i++) {
          const ta = i / n, tb = (i + 1) / n;
          const ga = [shade * k, ha * hot, ha * cold, za], gb = [shade * k, hb * hot, hb * cold, zb];
          quad([[seg, ta, ra, 0], [seg, tb, ra, 0], [seg, tb, rb, 0], [seg, ta, rb, 0]], [0, nr, nzz], [ga, ga, gb, gb]);
        }
      }
    };
    /** Straight bar from the hub outward, `off` metres to the side of its angle. */
    const spoke = (t: number, off: number, w: number, r0: number, r1: number, deep: number, shade: number, hot: number, ridge = 0.5) => {
      const a0 = off - w / 2, a1 = off + w / 2, am = a0 + w * ridge, up = 0.3, n = 4;
      const faces: [number, number, number, number, number, number, number, number, number][] = [
        [a0, 0, 0.1, am, -up, 1, -0.5, -0.86, 1], [am, -up, 1, a1, 0, 0.1, 0.5, -0.86, 1],
        [a0, deep, 0, a0, 0, 0.1, -1, 0, 0.7], [a1, 0, 0.1, a1, deep, 0, 1, 0, 0.7],
      ];
      for (const [oa, za, ha, ob, zb, hb, na, nz, k] of faces) {
        for (let i = 0; i < n; i++) {
          const ra = r0 + (r1 - r0) * (i / n), rb = r0 + (r1 - r0) * ((i + 1) / n);
          const ga = [shade * k, ha * hot, 0, za], gb = [shade * k, hb * hot, 0, zb];
          quad([[CLOSED, t, ra, oa], [CLOSED, t, rb, oa], [CLOSED, t, rb, ob], [CLOSED, t, ra, ob]], [na, 0, nz], [ga, ga, gb, gb]);
        }
      }
    };
    const plate = (t0: number, t1: number, r0: number, r1: number, z: number, n: number, shade: number) => {
      for (let i = 0; i < n; i++) {
        const a = t0 + (t1 - t0) * (i / n), b = t0 + (t1 - t0) * ((i + 1) / n);
        const gi = [shade, 0.10, 0, z], go = [shade, 0.02, 0, z];
        quad([[CLOSED, a, r0, 0], [CLOSED, b, r0, 0], [CLOSED, b, r1, 0], [CLOSED, a, r1, 0]], [0, 0, -1], [gi, gi, go, go]);
      }
    };
    const K = this.lite ? 36 : 60;
    hoop(FULL, this.lite ? 44 : 72, 10.0, 11.9, -0.15, 1.7, 1.0, 0);       // collar, bolted to the rock
    hoop(CLOSED, K, 9.0, 10.0, 0, 1.2, 0.95, 0.75);                         // outer hoop
    hoop(CLOSED, K, 6.75, 7.25, 0.1, 0.8, 0.9, 0.55);
    hoop(CLOSED, K, 4.3, 4.72, 0.1, 0.8, 0.9, 0.6);
    hoop(CLOSED, Math.round(K * 0.6), 2.1, 2.45, 0.1, 0.7, 0.9, 0.7);
    const SP = 10;
    for (let i = 1; i < SP; i++) spoke(i / SP, 0, i % 2 ? 0.34 : 0.5, i % 2 ? 2.2 : 0.4, 9.2, 0.8, 0.9, 0.5);
    // The two lips of the opening: the thickest, hottest steel in the gate, flush with the hit line.
    spoke(0, 0.36, 0.72, 0.3, 10, 1.3, 1, 1.15, 0.25);
    spoke(1, -0.36, 0.72, 0.3, 10, 1.3, 1, 1.15, 0.75);
    plate(0, 1, 7.2, 9.1, 0.42, K, 0.55);
    for (let i = 0; i < SP; i += 2) plate(i / SP, (i + 1) / SP, 4.7, 6.8, 0.5, 4, 0.5);
    hoop(OPEN, 16, 9.72, 10.02, -0.25, 0.9, 0.9, 0, 1.0);                   // pale strip: the way through
    hoop(FULL, 14, 0.02, 0.55, -0.3, 1.0, 0.9, 1.0);                         // hub

    const geo = this.gateGeo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((P.length / 4) * 3), 3));
    geo.setAttribute('aP', new THREE.Float32BufferAttribute(P, 4));
    geo.setAttribute('aN', new THREE.Float32BufferAttribute(N, 3));
    geo.setAttribute('aG', new THREE.Float32BufferAttribute(G, 4));
    geo.setIndex(I);
    this.gateA = new THREE.InstancedBufferAttribute(new Float32Array(pool * 4), 4);
    this.gateB = new THREE.InstancedBufferAttribute(new Float32Array(pool * 2), 2);
    geo.setAttribute('iA', this.gateA);
    geo.setAttribute('iB', this.gateB);
    geo.instanceCount = 0;
    this.add(geo, this.mat(S.GATE_VERT, S.GATE_FRAG, { side: THREE.DoubleSide }), 0);
  }

  private buildBeams() {
    const P: number[] = [], I: number[] = [];
    const sheet = (pts: number[][]) => { const b = P.length / 4; for (const p of pts) P.push(...p); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const Z = 5, A = 12;
    for (let j = 0; j < Z; j++) {
      const w0 = j / Z, w1 = (j + 1) / Z;
      for (let i = 0; i < A; i++) sheet([[0.16, i / A, 9.7, w0], [0.16, (i + 1) / A, 9.7, w0], [0.16, (i + 1) / A, 9.7, w1], [0.16, i / A, 9.7, w1]]);
      for (const t of [0.02, 0.35, 0.65, 0.98]) sheet([[0.02, t, 0.8, w0], [0.17, t, 9.7, w0], [0.17, t, 9.7, w1], [0.02, t, 0.8, w1]]);
    }
    for (let i = 0; i < A; i++) sheet([[0.05, i / A, 0.6, 0], [0.05, (i + 1) / A, 0.6, 0], [0.20, (i + 1) / A, 9.7, 0], [0.20, i / A, 9.7, 0]]);
    const geo = this.beamGeo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((P.length / 4) * 3), 3));
    geo.setAttribute('aP', new THREE.Float32BufferAttribute(P, 4));
    geo.setIndex(I);
    this.beamA = new THREE.InstancedBufferAttribute(new Float32Array(4 * 4), 4);
    this.beamB = new THREE.InstancedBufferAttribute(new Float32Array(4 * 2), 2);
    geo.setAttribute('iA', this.beamA);
    geo.setAttribute('iB', this.beamB);
    geo.instanceCount = 0;
    this.add(geo, this.mat(S.BEAM_VERT, S.BEAM_FRAG, { side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 10);
  }

  /** The light at the far end: a disc in the mist's own pale colour. */
  private buildBottom() {
    this.add(new THREE.CircleGeometry(40, 24), this.mat(
      `void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(position.xy, ${VIEW_FAR - 8}.0, 1.0); }`,
      `uniform vec3 uFogC; void main(){ gl_FragColor = vec4(uFogC, 1.0); }`, { side: THREE.DoubleSide }), 3);
  }

  private buildShip() {
    // Seen from behind for the whole game, so the back is the front: a dark hull,
    // three swept fins, a pale engine ring and lit fin tips that show the bank.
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
    this.shipMat = this.steel({ uSteel: { value: new THREE.Vector3(0.42, 0.50, 0.52) }, uKey: { value: new THREE.Vector3(0.25, 0.75, -0.6) }, uFogMul: { value: 0.35 } });
    const hullMesh = new THREE.Mesh(m.build(), this.shipMat);
    hullMesh.frustumCulled = false;
    this.ship.add(hullMesh);
    this.scene.add(this.ship);
  }

  private readonly RIB = 22;
  private buildRibbon() {
    const n = this.RIB * 2 * 3;                        // one ribbon per fin tip
    this.ribbonPos = new Float32Array(n * 3);
    const al = new Float32Array(n), idx: number[] = [];
    for (let k = 0; k < 3; k++) for (let i = 0; i < this.RIB; i++) {
      const b = (k * this.RIB + i) * 2;
      al[b] = al[b + 1] = Math.pow(1 - i / (this.RIB - 1), 1.6);
      if (i < this.RIB - 1) idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPos, 3));
    geo.setAttribute('aA', new THREE.BufferAttribute(al, 1));
    geo.setIndex(idx);
    this.ribbon = this.add(geo, this.mat(
      `attribute float aA; varying float vA; void main(){ vA = aA * smoothstep(1.5, 5.0, position.z - cameraPosition.z); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      `uniform vec3 uColdCol; varying float vA; void main(){ gl_FragColor = vec4(uColdCol * vA * 0.5, 1.0); }`,
      { side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 11);
  }

  private buildSilt() {
    const n = this.lite ? 130 : 320, R = rnd(21), pos: number[] = [], end: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = R() * TAU, r = 1.6 + Math.sqrt(R()) * 8.6, z = R() * 120;
      for (const e of [0, 1]) { pos.push(Math.cos(a) * r, Math.sin(a) * r, z); end.push(e); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aEnd', new THREE.Float32BufferAttribute(end, 1));
    const l = new THREE.LineSegments(geo, this.mat(S.SILT_VERT, S.SILT_FRAG, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    l.frustumCulled = false;
    l.renderOrder = 9;
    this.scene.add(l);
  }

  private readonly GLOWS = 110;
  private buildGlows() {
    const q = new THREE.PlaneGeometry(1, 1);
    const geo = this.glowGeo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', q.getAttribute('position'));
    geo.setIndex(q.getIndex());
    this.glowS = new THREE.InstancedBufferAttribute(new Float32Array(this.GLOWS * 4), 4);
    this.glowC = new THREE.InstancedBufferAttribute(new Float32Array(this.GLOWS * 3), 3);
    geo.setAttribute('iS', this.glowS);
    geo.setAttribute('iC', this.glowC);
    geo.instanceCount = 0;
    this.add(geo, this.mat(S.GLOW_VERT, S.GLOW_FRAG, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), 12);
  }

  private buildShards() {
    const m = new Mesh3(), g = [1.2, 0, 0.22];
    const a = [0, 0.5, 0], b = [-0.28, -0.3, 0.1], c = [0.3, -0.24, -0.08], d = [0.03, -0.02, 0.2];
    for (const [p, q, r] of [[a, b, c], [a, d, b], [b, d, c], [c, d, a]]) m.flat([p, q, r, r], g);
    const n = 34;
    this.shards = new THREE.InstancedMesh(m.build(), this.steel({
      uSteel: { value: new THREE.Vector3(0.5, 0.58, 0.6) }, uKey: { value: new THREE.Vector3(0.2, 0.6, -0.5) }, uHeat: { value: 1 }, uFogMul: { value: 0.5 },
    }), n);
    this.shards.frustumCulled = false;
    this.shards.visible = false;
    this.scene.add(this.shards);
    for (let i = 0; i < n; i++) this.shardData.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1 });
  }

  private buildLetters() {
    'ABYSS'.split('').forEach((ch, i) => {
      const L = LETTERS[ch], k = 1 / CAP;
      const shapes = L.parts.map((p) => {
        const s = new THREE.Shape();
        for (let j = 0; j < p.length; j += 2) {
          const x = (p[j] - L.w / 2) * k, y = (p[j + 1] - CAP / 2) * k;
          if (j) s.lineTo(x, y); else s.moveTo(x, y);
        }
        s.closePath();
        return s;
      });
      const geo = new THREE.ExtrudeGeometry(shapes, { depth: 0.15, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.010, bevelSegments: 1, steps: 1 });
      geo.translate(0, 0, -0.16);                     // its face sits exactly at the letter's own depth
      const at = geo.getAttribute('position'), n = at.count, g = new Float32Array(n * 3);
      for (let j = 0; j < n; j++) g[j * 3] = 0.78 + at.getY(j) * 0.72;      // lit from above, lost below
      geo.setAttribute('aG', new THREE.BufferAttribute(g, 3));
      // every letter is further from the light than the one before
      const mesh = new THREE.Mesh(geo, this.steel({ uSteel: { value: new THREE.Vector3(1.16, 1.28, 1.28).multiplyScalar([1, 0.86, 0.70, 0.55, 0.42][i]) }, uKey: { value: new THREE.Vector3(-0.22, 0.46, -0.72) }, uFogMul: { value: 0.6 } }));
      mesh.frustumCulled = false;
      this.lettersGroup.add(mesh);
      this.letters.push({ mesh, i, w: L.w * k });
    });
    this.scene.add(this.lettersGroup);
  }

  private buildPaint() {
    this.paintCanvas.width = 256;
    this.paintCanvas.height = 256;
    this.paintTex = new THREE.CanvasTexture(this.paintCanvas);
    this.paintTex.generateMipmaps = true;
    this.paintTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.paintTex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], R = 10.82, LEN = 30, SPAN = 0.86, N = 8;
    for (const top of [true, false]) {
      const b = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        // Both walls read upright and left to right from above (+x is screen-left).
        const t = i / N, a = (top ? Math.PI / 2 : -Math.PI / 2) + (t - 0.5) * SPAN;
        for (const e of [0, 1]) { pos.push(Math.cos(a) * R, Math.sin(a) * R, e * LEN); uv.push(top ? t : 1 - t, top ? 1 - e : e); }
        if (i < N) idx.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2, b + i * 2 + 3, b + i * 2 + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.paint = this.add(geo, this.mat(S.PAINT_VERT, S.PAINT_FRAG, { side: THREE.DoubleSide, transparent: true, depthWrite: false }, { uText: { value: this.paintTex }, uZ: { value: -999 } }), 4);
    this.paint.visible = false;
  }

  // ─── Events from the game ────────────

  reset() {
    this.history.length = 0;
    this.sparks.length = 0;
    this.shardTime = -1;
    this.shards.visible = false;
  }

  /** Sprayed level number, placed ahead on the wall. */
  setMark(depth: number) {
    if (depth === this.paintMark) return;
    this.paintMark = depth;
    const c = this.paintCanvas.getContext('2d');
    if (!c) return;
    const W = 256, t = String(depth);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, W);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.font = '200px "Abyss Stencil", sans-serif';
    c.translate(W / 2, 222);
    c.scale(Math.min(1.1, 236 / (c.measureText(t).width || 200)), 1.36);
    c.fillText(t, 0, 0);
    this.paintTex.needsUpdate = true;
  }

  spark(x: number, y: number, z: number, n: number, push: number) {
    const R = Math.random;
    for (let i = 0; i < n && this.sparks.length < 70; i++) {
      const a = R() * TAU, v = push * (0.3 + R());
      this.sparks.push({ x, y, z: z + R() * 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: push * (0.4 + R() * 1.6), life: 0, max: 0.25 + R() * 0.55, size: 0.16 + R() * 0.2 });
    }
  }

  shatter(x: number, y: number, z: number, speed: number) {
    this.shardTime = 0;
    this.shards.visible = true;
    const R = Math.random;
    for (const d of this.shardData) {
      const a = R() * TAU, v = 3 + R() * 13;
      d.p.set(x + (R() - 0.5) * 0.8, y + (R() - 0.5) * 0.8, z - 0.6 + (R() - 0.5) * 1.4);
      d.v.set(Math.cos(a) * v, Math.sin(a) * v, -3 - R() * 9 - speed * 0.04);
      d.r.set(R() * 6, R() * 6, R() * 6);
      d.w.set((R() - 0.5) * 16, (R() - 0.5) * 16, (R() - 0.5) * 16);
      d.s = 0.35 + R() * 0.85;
    }
    this.spark(x, y, z - 0.8, 46, 7);
  }

  // ─── Per frame ───────────────────────

  private applyStrata(depth: number) {
    let i = 0;
    while (i + 1 < STRATA.length && depth >= STRATA[i + 1].d) i++;
    const cur = STRATA[i], prev = STRATA[Math.max(0, i - 1)];
    let t = i === 0 ? 1 : Math.min(1, (depth - cur.d) / STRATUM_BLEND);
    t = t * t * (3 - 2 * t);
    const mix = (a: number, b: number) => a + (b - a) * t;
    const set = (k: string, a: number[], b: number[]) => this.u[k].value.set(mix(a[0], b[0]), mix(a[1], b[1]), mix(a[2], b[2]));
    set('uFogA', prev.a, cur.a);
    set('uFogB', prev.b, cur.b);
    set('uFogC', prev.c, cur.c);
    set('uRockCol', prev.rock, cur.rock);
    this.u.uFogK.value = 1 / mix(prev.reach, cur.reach);
    this.u.uWet.value = mix(prev.wet, cur.wet);
    this.u.uRelief.value = mix(prev.relief, cur.relief);
    this.u.uSilt.value = mix(prev.silt, cur.silt);
    this.frameAmount = mix(prev.frames, cur.frames);
  }

  private glow(x: number, y: number, z: number, size: number, r: number, g: number, b: number) {
    if (this.glowN >= this.GLOWS) return;
    this.glowS.setXYZW(this.glowN, x, y, z, size);
    this.glowC.setXYZ(this.glowN, r, g, b);
    this.glowN++;
  }

  update(f: Frame) {
    const u = this.u, cz = f.cameraZ, sz = f.shaftZ;
    this.applyStrata(f.depth);
    u.uTime.value = f.time % 1000;
    u.uLampI.value = f.lamp;
    u.uLamp.value.set(f.lampX, f.lampY, f.lampZ);
    u.uScroll.value = sz % 120;
    u.uStreak.value = 0.12 + f.speed * 0.020;
    this.glowN = 0;

    const cam = this.camera;
    cam.position.set(f.camX, f.camY, -f.camBack);
    cam.up.set(Math.sin(f.camRoll), Math.cos(f.camRoll), 0);
    cam.lookAt(f.lookX, f.lookY, 100);
    if (Math.abs(cam.fov - f.fov) > 0.01) { cam.fov = f.fov; cam.updateProjectionMatrix(); }

    // rock, frames and their lamps
    const first = Math.floor((sz - 26) / SECTION), on = this.frameAmount;
    for (let i = 0; i <= SECTIONS; i++) {
      const k = first + i, z = k * SECTION - sz;
      const turn = ((Math.imul(k, 2654435761) >>> 8) % 628) / 100;
      this.sections.setXY(i, z, turn);
      const keep = on > 0.98 || (((k * 7 + 3) % 10) + 10) % 10 / 10 < on;
      this.frames.setXYZ(i, z, turn * 0.3, keep ? 1 : 1.22);       // an absent frame sits inside the rock
      if (keep && on > 0.1) for (let j = 0; j < 3; j++) {
        if (on < 0.98 && (k + j) % 3) continue;                    // below the working levels most lamps are dead
        const a = turn * 0.3 + 0.52 + (j * TAU) / 3;
        this.glow(Math.cos(a) * 10.3, Math.sin(a) * 10.3, z - 1.1, 1.5, 0.62, 0.78, 0.80);
      }
    }
    this.sections.needsUpdate = this.frames.needsUpdate = true;
    this.pipes.visible = on > 0.3;

    // bulkheads, nearest first so hidden parts are never shaded
    const seen = this.seen;
    seen.length = 0;
    for (const g of f.gates) if (g.active && g.z - cz > -f.camBack - 2 && g.z - cz < VIEW_FAR - 20) seen.push(g);
    seen.sort((a, b) => a.z - b.z);
    let beams = 0, near = 0;
    u.uGate0.value.set(-99, 0, 0, 0);
    u.uGate1.value.set(-99, 0, 0, 0);
    for (let i = 0; i < seen.length; i++) {
      const g = seen[i], z = g.z - cz;
      let heat = f.heat, cold = 1, flare = 0;
      if (g.passed) { const t = Math.max(g.flashTimer / 0.3, 0); heat *= 0.12 + 0.35 * t; cold = 0.8 + t * 0.9; flare = t * 0.14; }
      if (g === f.hitGate) { heat = 1.35; cold = 0.15; }
      this.gateA.setXYZW(i, z, g.gapAngle, g.gapSize / 2, heat);
      this.gateB.setXY(i, cold, flare);
      if (near < 2 && z > -6) (near++ ? u.uGate1 : u.uGate0).value.set(z, g.gapAngle, Math.cos(g.gapSize / 2), heat);
      if (beams < (this.lite ? 2 : 4) && z > 0 && z < 130) {
        this.beamA.setXYZW(beams, z, g.gapAngle, g.gapSize / 2, 0);
        this.beamB.setXY(beams, cold * (0.55 + 0.45 * f.heat), 0);
        beams++;
      }
    }
    this.gateGeo.instanceCount = seen.length;
    this.beamGeo.instanceCount = beams;
    this.gateA.needsUpdate = this.gateB.needsUpdate = this.beamA.needsUpdate = this.beamB.needsUpdate = true;

    this.updateShip(f);
    this.updateSparks(f);
    this.updateShards(f);
    this.updateLetters(f);

    const pz = this.paintMark - cz;
    this.paint.visible = this.paintMark > 0 && pz < 220 && pz > -45;
    (this.paint.material as THREE.ShaderMaterial).uniforms.uZ.value = pz;

    this.glowGeo.instanceCount = this.glowN;
    this.glowS.needsUpdate = this.glowC.needsUpdate = true;
  }

  private updateShip(f: Frame) {
    this.ship.visible = f.shipVisible;
    this.ribbon.visible = f.shipVisible && f.thrust > 0;
    if (!f.shipVisible) { this.history.length = 0; return; }
    const z = 12 - f.shipLag * 11, y = f.playerY - f.shipLag * 2.4;
    this.ship.position.set(f.playerX, y, z);
    this.ship.rotation.set(f.pitch, 0, f.bank);
    this.shipMat.uniforms.uGlow.value = 0.85 + f.thrust * 0.35;
    const p = 0.9 + Math.sin(f.time * 31) * 0.06;
    this.glow(f.playerX, y, z - 1.0, (1.5 + f.thrust * 0.9) * p, 0.42, 0.56, 0.58);

    // Ribbons: the last moments of each fin tip, laid out behind the craft.
    const h = this.history, wz = f.cameraZ + z;
    if (f.dt > 0) h.unshift(f.playerX, y, wz, f.bank);
    if (h.length > 4 * 64) h.length = 4 * 64;
    const len = Math.max(1.2, f.speed * (0.16 + f.thrust * 0.02));   // seconds of trail, whatever the frame rate
    const pos = this.ribbonPos;
    let hi = 0;
    for (let i = 0; i < this.RIB; i++) {
      const want = wz - (i / (this.RIB - 1)) * len;
      while (hi + 8 <= h.length && h[hi + 6] > want) hi += 4;
      const has = h.length > hi + 3;
      let x = has ? h[hi] : f.playerX, y = has ? h[hi + 1] : f.playerY, b = has ? h[hi + 3] : f.bank;
      if (hi + 8 <= h.length) {
        const d = h[hi + 2] - h[hi + 6], t = d > 1e-5 ? Math.min(1, (h[hi + 2] - want) / d) : 0;
        x += (h[hi + 4] - x) * t;
        y += (h[hi + 5] - y) * t;
        b += (h[hi + 7] - b) * t;
      }
      const zz = want - f.cameraZ - 1.15, w = 0.05 * (1 - i / this.RIB);
      for (let k = 0; k < 3; k++) {
        const a = Math.PI / 2 + (k * TAU) / 3 + b, c = Math.cos(a), s = Math.sin(a), o = (k * this.RIB + i) * 6;
        pos[o] = x + c * (0.985 - w); pos[o + 1] = y + s * (0.985 - w); pos[o + 2] = zz;
        pos[o + 3] = x + c * (0.985 + w); pos[o + 4] = y + s * (0.985 + w); pos[o + 5] = zz;
      }
    }
    this.ribbon.geometry.getAttribute('position').needsUpdate = true;
  }

  private updateSparks(f: Frame) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += f.dt;
      if (s.life > s.max) { this.sparks.splice(i, 1); continue; }
      const k = 1 - 1.6 * f.dt;
      s.x += s.vx * f.dt; s.y += s.vy * f.dt; s.z += s.vz * f.dt;
      s.vx *= k; s.vy *= k;
      const t = 1 - s.life / s.max;
      this.glow(s.x, s.y, s.z - f.cameraZ, s.size * (0.6 + t), 1.9 * t, 0.75 * t * t, 0.2 * t * t * t);
    }
  }

  private updateShards(f: Frame) {
    if (this.shardTime < 0) return;
    this.shardTime += f.dt;
    const cool = Math.max(0, 1 - this.shardTime / 1.1), drag = Math.max(0, 1 - 1.5 * f.dt);
    const spin = 0.25 + 0.75 * Math.exp(-this.shardTime * 0.9);
    (this.shards.material as THREE.ShaderMaterial).uniforms.uHeat.value = 2.2 * cool * cool;
    for (let i = 0; i < this.shardData.length; i++) {
      const d = this.shardData[i];
      d.v.x *= drag; d.v.y *= drag;
      d.v.z = d.v.z * drag + 1.6 * f.dt;                  // slows, then sinks down the shaft
      d.p.addScaledVector(d.v, f.dt);
      const r = Math.hypot(d.p.x, d.p.y);
      if (r > 10.3) { d.p.x *= 10.3 / r; d.p.y *= 10.3 / r; d.v.x *= -0.4; d.v.y *= -0.4; }
      d.r.x += d.w.x * f.dt * spin; d.r.y += d.w.y * f.dt * spin; d.r.z += d.w.z * f.dt * spin;
      this.m4.compose(this.v1.set(d.p.x, d.p.y, d.p.z - f.cameraZ), this.quat.setFromEuler(d.r), this.v2.setScalar(d.s));
      this.shards.setMatrixAt(i, this.m4);
    }
    this.shards.instanceMatrix.needsUpdate = true;
  }

  /** The title, hung in the shaft: same size on screen, each letter further down than the last. */
  private updateLetters(f: Frame) {
    this.lettersGroup.visible = f.title > 0.001;
    if (!this.lettersGroup.visible) return;
    const cam = this.camera, a = cam.aspect, th = Math.tan((cam.fov * Math.PI) / 360);
    const portrait = a < 1, gap = 0.085;
    let total = gap * 4;
    for (const l of this.letters) total += l.w;
    // Cap height as a share of half the screen height, limited by the width.
    const cap = Math.min(portrait ? 0.62 : 0.68, ((portrait ? 1.80 : 1.56) * a) / total);
    const top = portrait ? 0.52 : 0.47;
    let x = -(total * cap) / 2;
    cam.updateMatrixWorld();
    const out = 1 - f.title;                                        // 0 in place, 1 past the camera
    for (const l of this.letters) {
      const cx = x + (l.w * cap) / 2;
      x += (l.w + gap) * cap;
      const go = Math.min(1, Math.max(0, out * 1.9 - (4 - l.i) * 0.06 - l.i * 0.16));
      const e = go * go * go, rest = 5.2 + l.i * 0.5, sway = 1 - go;
      l.mesh.visible = go < 1;
      l.mesh.position.set(cx * th * rest, (top + Math.sin(f.time * 0.35 + l.i * 1.3) * 0.006 * sway) * th * rest, -(rest * (1 - e) + 0.4 * e)).applyMatrix4(cam.matrixWorld);
      l.mesh.quaternion.copy(cam.quaternion);
      l.mesh.rotateY(Math.sin(f.time * 0.27 + l.i) * 0.045 * sway);
      l.mesh.scale.setScalar(cap * th * rest);
    }
  }
}
