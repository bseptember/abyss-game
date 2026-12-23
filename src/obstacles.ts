// The four obstacles of the new levels, each one shared shape bent into place on
// the graphics chip from the gate's own numbers, so every one of a kind is drawn
// in a single call. Hot bars are closed; the pale line marks the way through.

import * as THREE from 'three';
import { FOG } from './shaders';
import { BLADES, IRIS, JAWS, RINGS, TURBINE, TURBINE_HUB, type Kind } from './rules';
import { TAU } from './mesh';

/** aP means something different for each kind: see `bend` below. aG = shade, heat, cold light, z. */
export const OBSTACLE_VERT = /* glsl */ `
  attribute vec4 aP;
  attribute vec3 aN;
  attribute vec4 aG;
  attribute vec4 iA;      // z, a, b, c
  attribute vec2 iB;      // heat, cold light
  uniform vec3 uLamp; uniform float uLampI; uniform float uTime; uniform vec3 uSteel;
  varying vec3 vCol; varying vec4 vFog; varying vec2 vUv; varying vec2 vEm;
  ${FOG}
  vec2 dir(float t) { return vec2(cos(t), sin(t)); }
  vec2 bend() {
    if (aP.w > 99.0) return dir(aP.x) * aP.y;                       // bolted to the rock: never moves
  #if KIND == 1
    // iris: aP = (angle, 0 hole .. 1 rim, metres from the hole edge, -), iA = (z, centre x, centre y, hole radius)
    vec2 c = iA.yz;
    float t = aP.x + (4.0 - iA.w) * 0.55 * aP.y;                    // the leaves wind as the hole shuts
    vec2 d = dir(t);
    float cd = dot(c, d);
    float far = -cd + sqrt(max(cd * cd - dot(c, c) + 108.0, 0.0));
    return c + d * mix(iA.w + aP.z, max(far, iA.w + aP.z), aP.y);
  #elif KIND == 2
    // turbine: aP = (blade, -1 .. 1 across it, radius, sideways metres), iA = (z, turn, half width, -)
    float t = iA.y + aP.x * ${(TAU / BLADES).toFixed(7)} + aP.y * iA.z;
    vec2 o = dir(t);
    return o * aP.z + vec2(-o.y, o.x) * aP.w;
  #elif KIND == 3
    // jaws: aP = (-1 .. 1 along the lip, 0 lip .. 1 rim, side, metres behind the lip), iA = (z, angle, offset, half slot)
    vec2 n = dir(iA.y), m = vec2(-n.y, n.x);
    float lip = clamp(iA.z + aP.z * (iA.w + aP.w), -10.3, 10.3);
    float t = aP.x * sqrt(max(108.0 - lip * lip, 0.0));
    float far = aP.z * sqrt(max(108.0 - t * t, 0.0));
    float x = mix(lip, far, aP.y);
    return n * x + m * t;
  #else
    // rings: aP = (angle, 0 inner disc / 1 outer wall, metres from the edge, 0 edge .. 1 hub or rim), iA = (z, inner, outer, -)
    float open = step(0.01, iA.y);
    float r = aP.y < 0.5 ? mix(max(iA.y - aP.z, 0.0), 0.0, aP.w) * open
                         : mix(iA.z + aP.z, 10.4, aP.w);
    return dir(aP.x) * r;
  #endif
  }
  void main() {
    vec3 p = vec3(bend(), iA.x + aG.w);
    vec3 n = normalize(aN);
    vec3 L = uLamp - p; float d2 = dot(L, L);
    float dif = max(dot(n, L * inversesqrt(d2)), 0.0) * uLampI * 0.85 / (1.0 + d2 * 0.010);
    vCol = uSteel * aG.x * (dif + 0.10);
    float heat = iB.x * (0.62 + 0.07 * sin(uTime * 1.7 + length(p.xy) * 1.3));
    vEm = vec2(aG.y * heat, aG.z * iB.y);
    vCol += uSteel * aG.x * vec3(0.16, 0.035, 0.008) * heat * step(0.3, aG.y);
    vFog = mist(length(p - cameraPosition));
    vUv = p.xy * 0.085;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

interface Out { P: number[]; N: number[]; G: number[]; I: number[] }
type V4 = [number, number, number, number];

function quad(o: Out, p: V4[], n: number[][], g: V4[]) {
  const b = o.P.length / 4;
  for (let i = 0; i < 4; i++) { o.P.push(...p[i]); o.N.push(...n[i]); o.G.push(...g[i]); }
  o.I.push(b, b + 1, b + 2, b, b + 2, b + 3);
}
const FRONT = [0, 0, -1];
const flat4 = <T>(v: T): T[] => [v, v, v, v];

/** A ridged strip: `at(u, across)` gives aP, the middle stands proud and carries the light. */
function ridge(o: Out, n: number, at: (u: number, across: number) => V4, shade: number, heat: number, cold: number, z: number, lift = 0.3) {
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n;
    for (const [from, to, hf, ht] of [[0, 0.5, 0.15, 1], [0.5, 1, 1, 0.15]] as const) {
      const g0: V4 = [shade, heat * hf, cold * hf, z - (hf === 1 ? lift : 0)];
      const g1: V4 = [shade, heat * ht, cold * ht, z - (ht === 1 ? lift : 0)];
      const nx = from === 0 ? -0.4 : 0.4;
      quad(o, [at(a, from), at(b, from), at(b, to), at(a, to)], flat4([nx, 0.2, -0.9]), [g0, g0, g1, g1]);
    }
  }
}

/** The collar bolted into the rock, the same for every kind, with the pale lip of the way through. */
function collar(o: Out, seg: number) {
  const at = (r0: number, r1: number) => (u: number, s: number): V4 => [u * TAU, r0 + (r1 - r0) * s, 0, 100];
  ridge(o, seg, at(10.0, 11.9), 0.95, 0, 0, -0.1);
  ridge(o, seg, at(9.78, 10.02), 0.9, 0, 0.55, -0.28, 0.1);
}

function iris(o: Out, lite: boolean) {
  const n = lite ? 40 : 60;
  // the plate, darker and dimmer toward the rim
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
    for (let k = 0; k < 3; k++) {
      const s0 = k / 3, s1 = (k + 1) / 3, g0: V4 = [0.9 - k * 0.14, 0.4 - k * 0.08, 0, 0.4], g1: V4 = [0.76 - k * 0.14, 0.32 - k * 0.08, 0, 0.4];
      quad(o, [[a, s0, 0.3, 0], [b, s0, 0.3, 0], [b, s1, 0.3, 0], [a, s1, 0.3, 0]], flat4(FRONT), [g0, g0, g1, g1]);
    }
  }
  // the leaves' overlapping edges
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU;
    ridge(o, 8, (u, s) => [a + u * 0.45 + (s - 0.5) * 0.085, u, 0.35, 0], 0.95, 0.5, 0, 0.12);
  }
  ridge(o, n, (u, s) => [u * TAU, 0, 0.02 + s * 0.85, 0], 1.0, 1.2, 0, 0.0, 0.45);      // the hot edge
  ridge(o, n, (u, s) => [u * TAU, 0, -0.16 + s * 0.18, 0], 0.9, 0, 0.9, -0.25, 0.08);    // the pale line inside it
}

function turbine(o: Out, lite: boolean) {
  const n = lite ? 10 : 16;
  for (let k = 0; k < BLADES; k++) {
    const R0 = TURBINE_HUB, R1 = 9.85;
    // the blade's face, dished a little so the lamp catches it
    for (let i = 0; i < n; i++) {
      const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n;
      for (let j = 0; j < 4; j++) {
        const r0 = R0 + ((R1 - R0) * j) / 4, r1 = R0 + ((R1 - R0) * (j + 1)) / 4;
        const g = (t: number): V4 => [0.7 + 0.6 * (t + 1) * 0.5, 0.52 - 0.06 * j, 0, 0.5 - 0.3 * t];
        quad(o, [[k, a, r0, 0], [k, b, r0, 0], [k, b, r1, 0], [k, a, r1, 0]], flat4(FRONT), [g(a), g(b), g(b), g(a)]);
      }
    }
    // both edges of the blade are hot
    for (const side of [-1, 1]) ridge(o, 8, (u, s) => [k, side, R0 + (9.85 - R0) * u, -side * s * 0.6], 1.0, 1.15, 0, 0.0, 0.45);
    ridge(o, n, (u, s) => [k, -1 + 2 * u, 9.1 + s * 0.6, 0], 0.95, 0.75, 0, 0.0);
    for (const r of [4.0, 6.6]) ridge(o, n, (u, s) => [k, -0.92 + 1.84 * u, r + s * 0.32, 0], 0.9, 0.32, 0, 0.2, 0.16);
  }
  const hub = lite ? 20 : 30;
  ridge(o, hub, (u, s) => [0, (u * Math.PI) / 0.5, 0.05 + s * (TURBINE_HUB - 0.05), 0], 0.9, 0, 0, 0.0, 0.5);
  ridge(o, hub, (u, s) => [u * TAU, TURBINE_HUB - 0.45 + s * 0.5, 0, 100], 1.0, 1.1, 0, -0.5, 0.25);
}

function jaws(o: Out, lite: boolean) {
  const n = lite ? 14 : 22;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const a = -1 + (2 * i) / n, b = -1 + (2 * (i + 1)) / n;
      for (let j = 0; j < 4; j++) {
        const v0 = j / 4, v1 = (j + 1) / 4, g0: V4 = [1.0 - j * 0.11, j ? 0.3 - j * 0.04 : 0.5, 0, 0.45], g1: V4 = [0.9 - j * 0.11, 0.26 - j * 0.05, 0, 0.45];
        quad(o, [[a, v0, side, 0.3], [b, v0, side, 0.3], [b, v1, side, 0.3], [a, v1, side, 0.3]], flat4(FRONT), [g0, g0, g1, g1]);
      }
    }
    ridge(o, n, (u, s) => [-1 + 2 * u, 0, side, 0.02 + s * 0.85], 1.0, 1.2, 0, 0.0, 0.5);        // the hot lip
    ridge(o, n, (u, s) => [-1 + 2 * u, 0, side, -0.18 + s * 0.2], 0.9, 0, 0.9, -0.3, 0.08);       // the pale line
    // fangs of ice along the lip, pointing into the slot but short of the craft's way
    for (let k = 0; k < 9; k++) {
      const u = -0.88 + k * 0.22, w = 0.045, tip: V4 = [u, 0, side, -0.3];
      const g: V4 = [1.25, 0, 0.25, -0.15];
      quad(o, [[u - w, 0, side, 0.15], [u + w, 0, side, 0.15], tip, tip], flat4(FRONT), flat4(g));
    }
    for (const u of [-0.72, -0.36, 0, 0.36, 0.72]) ridge(o, 6, (t, s) => [u + (s - 0.5) * 0.045, t, side, 0.9], 0.9, 0.3, 0, 0.25, 0.2);
    for (const v of [0.42, 0.74]) ridge(o, n, (u, s) => [-1 + 2 * u, v + s * 0.045, side, 0.3], 0.85, 0.22, 0, 0.3, 0.16);
  }
}

function rings(o: Out, lite: boolean) {
  const n = lite ? 40 : 60;
  for (const wallSide of [0, 1]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
      for (let k = 0; k < 3; k++) {
        const s0 = k / 3, s1 = (k + 1) / 3;
        const g0: V4 = [0.62 - k * 0.11, k ? 0.03 : 0.1, 0, 0.4], g1: V4 = [0.52 - k * 0.11, 0.02, 0, 0.4];
        quad(o, [[a, wallSide, 0.3, s0], [b, wallSide, 0.3, s0], [b, wallSide, 0.3, s1], [a, wallSide, 0.3, s1]], flat4(FRONT), [g0, g0, g1, g1]);
      }
    }
    ridge(o, n, (u, s) => [u * TAU, wallSide, 0.02 + s * 0.75, 0], 1.0, 1.2, 0, 0.0, 0.45);
    ridge(o, n, (u, s) => [u * TAU, wallSide, -0.16 + s * 0.18, 0], 0.9, 0, 0.9, -0.25, 0.08);
    // field coils
    for (let k = 0; k < (wallSide ? 12 : 4); k++) {
      const a = (k / (wallSide ? 12 : 4)) * TAU + (wallSide ? 0.13 : 0);
      ridge(o, 5, (u, s) => [a + (s - 0.5) * (wallSide ? 0.07 : 0.2), wallSide, 0.85, u], 1.0, 0.36, 0, 0.18, 0.22);
    }
    ridge(o, n, (u, s) => [u * TAU, wallSide, 1.25 + s * 0.28, 0], 0.9, 0.45, 0, 0.2, 0.18);
  }
}

export function obstacleGeometry(kind: Kind, lite: boolean, pool: number) {
  const o: Out = { P: [], N: [], G: [], I: [] };
  if (kind === IRIS) iris(o, lite);
  else if (kind === TURBINE) turbine(o, lite);
  else if (kind === JAWS) jaws(o, lite);
  else if (kind === RINGS) rings(o, lite);
  collar(o, lite ? 44 : 72);
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((o.P.length / 4) * 3), 3));
  geo.setAttribute('aP', new THREE.Float32BufferAttribute(o.P, 4));
  geo.setAttribute('aN', new THREE.Float32BufferAttribute(o.N, 3));
  geo.setAttribute('aG', new THREE.Float32BufferAttribute(o.G, 4));
  geo.setIndex(o.I);
  geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(pool * 4), 4));
  geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(pool * 2), 2));
  geo.instanceCount = 0;
  return geo;
}
