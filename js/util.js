// Small shared helpers. Everything random here is seeded, so a given run can be repeated.
import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = (list) => list[Math.floor(f() * list.length)];
  f.chance = (p) => f() < p;
  return f;
}

// ---- Coast layout. s = metres south of El Porto; world z = -s. ----
export const COAST = { porto: 0, mbPier: 900, hermosa: 1500, hbPier: 2250, redondo: 2960, finish: 3560, north: -420, south: 3760, waterline: 95 };
export const PATH_Y = 2;

/** Centre line of the bike path (world x) at distance s. */
export function pathX(s) {
  const calm = 1 - 0.85 * smooth(1420, 1540, s) + 0.85 * smooth(2960, 3060, s);
  const pier = smooth(0, 70, Math.abs(s - COAST.mbPier));
  const end = 1 - smooth(3380, 3460, s);
  return (3.2 * Math.sin(s / 64) + 1.6 * Math.sin(s / 29 + 1)) * calm * pier * end;
}
export const pathSlope = (s) => (pathX(s + 1) - pathX(s - 1)) / 2;
/** Half width of the rideable surface. */
export const pathHalf = (s) => lerp(3.1, 4.3, smooth(1470, 1540, s) - smooth(2940, 3000, s));
/** Ground height of the beach (kept in step with the GLSL copy in water.js). */
export function sandY(x, s) {
  let y;
  if (x < 20) y = PATH_Y; else if (x < 95) y = 2 - 2 * Math.pow((x - 20) / 75, 1.5); else y = -0.04 * (x - 95);
  return lerp(y, -3, smooth(2990, 3020, s) * smooth(8, 11, x));
}

/** Tileable noise. R,G = surface normal xy, B = height, A = cells (foam). */
export function makeNoiseTexture(size = 256) {
  const r = rng(7), hgt = new Float32Array(size * size);
  const lattice = (n) => Float32Array.from({ length: n * n }, () => r());
  for (let o = 0, n = 4, amp = 1; o < 6; o++, n *= 2, amp *= 0.52) {
    const g = lattice(n);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * n, fy = y / size * n, ix = fx | 0, iy = fy | 0;
      const u = smooth(0, 1, fx - ix), v = smooth(0, 1, fy - iy), jx = (ix + 1) % n, jy = (iy + 1) % n;
      hgt[y * size + x] += amp * lerp(lerp(g[iy * n + ix], g[iy * n + jx], u), lerp(g[jy * n + ix], g[jy * n + jx], u), v);
    }
  }
  let lo = 1e9, hi = -1e9; for (const h of hgt) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const N = 14, pts = Array.from({ length: N * N }, () => [r(), r()]);
  const data = new Uint8Array(size * size * 4), H = (x, y) => (hgt[((y + size) % size) * size + (x + size) % size] - lo) / (hi - lo);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = (H(x - 1, y) - H(x + 1, y)) * 9, ny = (H(x, y - 1) - H(x, y + 1)) * 9;
    const cx = x / size * N, cy = y / size * N, ix = cx | 0, iy = cy | 0;
    let d1 = 9, d2 = 9;
    for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const p = pts[((iy + j + N) % N) * N + (ix + i + N) % N], d = Math.hypot(ix + i + p[0] - cx, iy + j + p[1] - cy);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const k = (y * size + x) * 4;
    data[k] = clamp(nx * .5 + .5) * 255; data[k + 1] = clamp(ny * .5 + .5) * 255; data[k + 2] = H(x, y) * 255;
    data[k + 3] = clamp(1 - (d2 - d1) * 1.5) * 255;           // bright along cell walls: lacy foam
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
export const NOISE = makeNoiseTexture();

/** Collects boxes, cylinders and arbitrary geometry into one vertex-coloured mesh. */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _v = new THREE.Vector3(), _n3 = new THREE.Matrix3();
const cache = {};
const unit = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  cyl: () => new THREE.CylinderGeometry(1, 1, 1, 10, 1),
  cone: () => new THREE.CylinderGeometry(0, 1, 1, 8, 1),
  sph: () => new THREE.SphereGeometry(1, 10, 7),
};
export class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  add(geo, matrix, color) {
    const base = this.p.length / 3, P = geo.attributes.position, N = geo.attributes.normal, C = geo.attributes.color;
    _n3.getNormalMatrix(matrix); _c.set(color ?? 0xffffff);
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(matrix); this.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize(); this.n.push(_v.x, _v.y, _v.z);
      if (C && color === undefined) this.c.push(C.getX(i), C.getY(i), C.getZ(i)); else this.c.push(_c.r, _c.g, _c.b);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.i.push(base + geo.index.getX(i));
    else for (let i = 0; i < P.count; i++) this.i.push(base + i);
    return this;
  }
  put(kind, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    const g = cache[kind] ??= unit[kind]();
    return this.add(g, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)), color);
  }
  /** Box given by its centre and full size. */
  box(x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0) { return this.put('box', x, y, z, sx, sy, sz, color, rx, ry, rz); }
  /** Round bar between two points. */
  bar(ax, ay, az, bx, by, bz, r, color) {
    const d = new THREE.Vector3(bx - ax, by - ay, bz - az), len = d.length();
    _q.setFromUnitVectors(_v.set(0, 1, 0), d.normalize());
    return this.add(cache.cyl ??= unit.cyl(), _m.compose(_p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), _q, _s.set(r, len, r)), color);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
  get empty() { return !this.i.length; }
}
