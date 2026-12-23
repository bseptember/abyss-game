// Small mesh builder for everything solid: rock dressing, the craft, broken pieces.
// aG = (shade, cold light, heat)

import * as THREE from 'three';

export const TAU = Math.PI * 2;

export class Mesh3 {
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
  tri(a: number[], b: number[], c: number[], g: number[]) { this.flat([a, b, c, c], g); }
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
  move(from: number, x: number, y: number, z: number) {
    for (let i = from * 3; i < this.pos.length; i += 3) { this.pos[i] += x; this.pos[i + 1] += y; this.pos[i + 2] += z; }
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

export const rnd = (seed: number) => {        // fixed seed: the rock is the same on every visit
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
};
