// Everyone on the beach shares one rig: a pose is hands, feet, hips and shoulders, and the elbows and knees are solved.
// Body parts are instanced, so a crowd of sixty costs about twenty draw calls.
import * as THREE from 'three';
import { TAU } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Skin a tube through elliptical rings: [y, halfWidth, halfDepth, zOffset]. */
export function loft(rings, seg = 12, caps = true) {
  const P = [], I = [], n = rings.length;
  for (const [y, rx, rz, z = 0, x = 0] of rings) for (let i = 0; i < seg; i++) { const a = i / seg * TAU; P.push(x + Math.cos(a) * rx, y, z + Math.sin(a) * rz); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; I.push(a, a + seg, b, b, a + seg, b + seg); }
  if (caps) for (const [j, f] of [[0, 0], [n - 1, 1]]) { const c = P.length / 3, r = rings[j]; P.push(r[4] || 0, r[0], r[3] || 0); for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; f ? I.push(a, c, b) : I.push(a, b, c); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  // make sure faces point outwards whichever way the rings were listed
  if (rings[0][0] > rings[n - 1][0]) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; } }
  g.computeVertexNormals(); return g;
}
const merge = (list) => {
  const P = [], N = [], I = []; let o = 0;
  for (const [g, m] of list) { const h = g.clone(); if (m) h.applyMatrix4(m); P.push(...h.attributes.position.array); N.push(...h.attributes.normal.array); if (h.index) for (const i of h.index.array) I.push(i + o); else for (let i = 0; i < h.attributes.position.count; i++) I.push(i + o); o += h.attributes.position.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
};
const paint = (list) => { const g = merge(list), c = [], k = new THREE.Color(); for (const [h, , hex] of list) { k.set(hex); for (let i = 0; i < h.attributes.position.count; i++) c.push(k.r, k.g, k.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
const T = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? V(s, s, s) : V(...s));

// A second torso, and swimwear cut from the same rings so it always fits.
const TORSO_F = [[-.02, .122, .092], [.06, .118, .088], [.14, .121, .093], [.22, .140, .112, -.012], [.28, .152, .130, -.022], [.33, .155, .116, -.013], [.385, .160, .096], [.43, .130, .078, .005], [.47, .065, .058, .01], [.53, .046, .048, .008]];
function shell(rings, lo, hi, grow) {
  const at = (y) => { let j = 1; while (j < rings.length - 1 && rings[j][0] < y) j++; const p = rings[j - 1], q = rings[j], t = Math.min(1, Math.max(0, (y - p[0]) / (q[0] - p[0]))); return [y, ...[1, 2, 3].map((k) => (p[k] || 0) + ((q[k] || 0) - (p[k] || 0)) * t + (k < 3 ? grow : 0))]; };
  const out = []; for (let i = 0; i <= 8; i++) out.push(at(lo + (hi - lo) * i / 8)); return loft(out, 20, false);
}
const straps = (w) => [-1, 1].map((s) => [new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * .085, .315, -.125), V(s * .092, .385, -.092), V(s * .088, .425, -.02), V(s * .084, .405, .07), V(s * .075, .32, .098)]), 14, w * .36, 6)]);

const UA = .285, FA = .265, TH = .45, SH = .44;
const GEO = {
  pelvis: () => loft([[-.11, .10, .09], [-.07, .155, .115, .01], [0, .168, .125, .012], [.07, .155, .112], [.14, .14, .10]], 20),
  torso: () => loft([[-.02, .138, .098], [.08, .142, .10], [.2, .165, .115, -.005], [.3, .182, .118, -.005], [.38, .185, .105], [.43, .15, .085, .005], [.47, .075, .065, .01], [.53, .053, .055, .008]], 20),
  torsoF: () => loft(TORSO_F, 20),
  pelvisF: () => loft([[-.11, .10, .09], [-.07, .165, .118, .014], [0, .176, .130, .017], [.07, .153, .113, .005], [.14, .122, .094]], 20),
  onepiece: () => merge([[shell(TORSO_F, -.03, .325, .006)], ...straps(.018)]),
  bikini: () => merge([[shell(TORSO_F, .215, .325, .007)], ...straps(.010)]),
  brief: () => loft([[-.115, .098, .09, .004], [-.07, .171, .124, .014], [0, .182, .136, .017], [.045, .170, .127, .012]], 20, false),
  briefM: () => loft([[-.115, .098, .09, .004], [-.07, .161, .121, .01], [0, .174, .131, .012], [.05, .164, .122, .004]], 20, false),
  head: () => merge([[loft([[-.125, .03, .035, -.045], [-.105, .05, .06, -.03], [-.06, .066, .08, -.014], [0, .074, .093, -.002], [.05, .077, .098, .004], [.09, .068, .088, .006], [.118, .045, .06, .008], [.13, .012, .016, .01]], 14)], [new THREE.SphereGeometry(.014, 6, 5), T(0, -.018, -.096, 0, 0, 0, [1, 1.6, 1.3])], [new THREE.SphereGeometry(.02, 6, 5), T(.076, -.005, .008, 0, 0, 0, [.5, 1.2, .9])], [new THREE.SphereGeometry(.02, 6, 5), T(-.076, -.005, .008, 0, 0, 0, [.5, 1.2, .9])]]),
  face: () => paint([
    ...[-1, 1].flatMap((s) => [[new THREE.SphereGeometry(.0135, 10, 7), T(s * .031, .014, -.0845, 0, -s * .3, 0, [1.12, .62, .5]), '#f4efe8'], [new THREE.SphereGeometry(.0068, 8, 6), T(s * .031, .0145, -.0905, 0, 0, 0, [1, 1.05, .5]), '#22160f'], [new THREE.CapsuleGeometry(.0034, .024, 3, 6), T(s * .032, .037, -.0905, 0, s * .35, Math.PI / 2 - s * .10), '#2a1b13']]),
    [new THREE.CapsuleGeometry(.0048, .030, 3, 6), T(0, -.055, -.0935, 0, 0, Math.PI / 2, [1, 1, .6]), '#a4504a'], [new THREE.CapsuleGeometry(.0036, .020, 3, 6), T(0, -.0625, -.0915, 0, 0, Math.PI / 2, [1, 1, .6]), '#b8655c']]),
  hair: () => loft([[-.055, .055, .04, .055], [-.01, .078, .062, .045], [.035, .084, .096, .012], [.075, .081, .102, .004], [.11, .062, .08, .008], [.138, .03, .04, .012], [.144, .005, .006, .012]], 12),
  longhair: () => loft([[-.27, .03, .018, .09], [-.22, .062, .03, .085], [-.1, .078, .046, .066], [0, .087, .07, .04], [.05, .088, .102, .012], [.09, .078, .096, .008], [.125, .045, .056, .012], [.148, .006, .008, .014]], 12),
  // short curls: a close cap with small coils packed over it, hairline cut above the face and ears
  curls: () => {
    const out = [[loft([[-.05, .052, .04, .05], [-.01, .076, .062, .043], [.035, .083, .094, .012], [.075, .081, .101, .004], [.11, .064, .082, .008], [.138, .034, .044, .012], [.144, .005, .006, .012]], 12)]], n = 150, ball = new THREE.OctahedronGeometry(1, 1);
    for (let i = 0; i < n; i++) {
      const u = 1 - (i + .5) / n * 1.62, q = Math.sqrt(Math.max(0, 1 - u * u)), a = i * 2.39996, x = Math.cos(a) * q, z = Math.sin(a) * q, line = z < -.35 ? .052 : z < .15 ? .022 - (z + .35) * .06 : -.05; const y = .038 + u * .108; if (y < line) continue;
      const s = .0165 + .004 * Math.sin(i * 7.3); out.push([ball, T(x * .083, y, .006 + z * .101, i, i * 2.1, 0, [s, s * .92, s])]);
    }
    return merge(out);
  },
  cap: () => merge([[loft([[.028, .088, .108, .004], [.08, .084, .104, .006], [.12, .06, .074, .01], [.147, .01, .012, .01]], 12)], [new THREE.CylinderGeometry(.075, .075, .008, 12), T(0, .034, -.1, .12, 0, 0, [.95, 1, 1.05])]]),
  helmet: () => loft([[.01, .1, .122, .006], [.05, .104, .128, .008], [.1, .092, .115, .01], [.14, .06, .078, .014], [.162, .01, .014, .016]], 14),
  shades: () => merge([[new THREE.BoxGeometry(.066, .036, .02), T(-.036, .012, -.094, 0, .22)], [new THREE.BoxGeometry(.066, .036, .02), T(.036, .012, -.094, 0, -.22)], [new THREE.BoxGeometry(.158, .009, .1), T(0, .022, -.045)]]),
  uparm: () => loft([[.03, .025, .025], [.015, .046, .047], [-.05, .049, .05], [-.15, .043, .044], [-UA, .035, .036], [-UA - .03, .02, .02]], 9),
  sleeve: () => loft([[.045, .03, .03], [.02, .058, .06], [-.05, .061, .062], [-.17, .06, .062]], 9),
  forearm: () => merge([[loft([[.03, .02, .02], [.01, .036, .037], [-.07, .04, .038], [-.18, .029, .026], [-FA, .024, .02]], 9)], [loft([[-FA + .01, .022, .018], [-FA - .05, .042, .018], [-FA - .1, .04, .016, -.006], [-FA - .15, .03, .012, -.014], [-FA - .175, .012, .006, -.018]], 8)]]),
  thigh: () => loft([[.05, .04, .04], [.02, .082, .088], [-.08, .083, .09], [-.25, .068, .074], [-.38, .053, .057], [-TH, .05, .054], [-TH - .04, .03, .034]], 10),
  shorts: () => loft([[.06, .06, .06], [.02, .094, .104], [-.1, .098, .108], [-.27, .096, .1]], 10),
  shin: () => loft([[.04, .03, .03], [.0, .05, .052], [-.09, .054, .062, .012], [-.2, .046, .052, .01], [-.34, .031, .034], [-SH, .032, .036], [-SH - .03, .025, .03]], 10),
  foot: () => loft([[-.075, .042, .12, -.045], [-.055, .046, .128, -.047], [-.02, .04, .1, -.03], [.01, .034, .055, 0], [.035, .028, .034, .006]], 10),
};
const PAIRED = new Set(['uparm', 'sleeve', 'forearm', 'thigh', 'shorts', 'shin', 'foot']);

export const SKIN = ['#f0c6a4', '#e0ab82', '#c98d62', '#a86f48', '#7c4d30', '#5a3724', '#f4d3b8', '#b87c52'];
const DARK = new Set(['#7c4d30', '#5a3724']);
const HAIR = ['#2a1b14', '#15100e', '#5b3a22', '#a9793f', '#d9b36b', '#7a7068', '#6b2f1c'];
const WEAR = ['#f2efe6', '#22303a', '#e4572e', '#2f7f9a', '#f2b632', '#7fae8a', '#d86f84', '#41506b', '#f4f4f0', '#b9402f', '#8cc0cf', '#2b2b2d', '#e9d8b4'];
export function randomLook(r) {
  const fem = r.chance(.5), hat = r();
  return { skin: r.pick(SKIN), hair: r.pick(HAIR), top: r.pick(WEAR), bottom: r.pick(WEAR), shoe: r.pick(['#f3f1ea', '#22252a', '#c94b32', '#d9d2c0']), long: fem, fem, cap: hat < .22 ? r.pick(WEAR) : null, helmet: null, shades: r.chance(.55), sleeves: r.chance(.7), shirtless: !fem && r.chance(.2), pants: r.chance(.22), scale: fem ? r.range(.9, .98) : r.range(.97, 1.06) };
}

// ---- The player's own look ----
export const TONES = [['#f6d9c0', 'Porcelain'], ['#eec19c', 'Fair'], ['#d9a273', 'Honey'], ['#bd8153', 'Tan'], ['#96603c', 'Bronze'], ['#734527', 'Brown'], ['#54321f', 'Deep brown'], ['#3a2217', 'Espresso']];
export const CLOTH = [['#e4572e', 'Coral'], ['#f2b632', 'Sunshine'], ['#1f9d8f', 'Teal'], ['#2467a8', 'Ocean blue'], ['#d8608a', 'Hibiscus'], ['#f3efe4', 'White'], ['#22282d', 'Black']];
export const SWIM = { woman: { one: 'One-piece', two: 'Bikini', rash: 'Rash guard', suit: 'Wetsuit' }, man: { shorts: 'Board shorts', brief: 'Swim briefs', rash: 'Rash guard', suit: 'Wetsuit' } };
export const defaultLook = () => ({ who: 'woman', tone: 2, wear: 'one', cloth: 0 });
export function checkLook(l) { const d = defaultLook(), o = { ...d, ...l }; if (!SWIM[o.who]) o.who = d.who; if (!SWIM[o.who][o.wear]) o.wear = Object.keys(SWIM[o.who])[0]; if (!TONES[o.tone]) o.tone = d.tone; if (!CLOTH[o.cloth]) o.cloth = d.cloth; return o; }
/** From this skin tone down, hair is short and curly. */
const CURLY = 4;
/** Turn the choices from the menu into something People.dress understands. */
export function wearing(l, land) {
  const { who, tone, wear, cloth } = checkLook(l), fem = who === 'woman', skin = TONES[tone][0], c = CLOTH[cloth][0], dark = '#1d2a33';
  const L = { fem, long: fem, curly: tone >= CURLY, skin, hair: ['#c79a4e', '#8a5a30', '#5b3a22', '#3b2519', '#241812', '#1a1210', '#120d0c', '#0f0b0a'][tone], shades: false, scale: fem ? .95 : 1.01 };
  if (wear === 'suit' && !land) return { ...L, suit: '#20303a', suit2: c };
  if (wear === 'rash' || wear === 'suit') return { ...L, top: c, sleeves: true, bottom: cloth === 6 ? '#3c4a52' : dark };
  if (wear === 'one') return { ...L, top: c, bottom: c, cover: 'one', bare: true };
  if (wear === 'two') return { ...L, top: c, bottom: c, cover: 'two', brief: true, bare: true };
  if (wear === 'brief') return { ...L, top: skin, bottom: c, shirtless: true, brief: true, bare: true };
  return { ...L, top: skin, bottom: c, shirtless: true };
}

export function newPose() {
  return { pel: V(0, .95, 0), pelR: new THREE.Euler(), chest: new THREE.Euler(), head: new THREE.Euler(), hand: [V(-.25, .8, 0), V(.25, .8, 0)], foot: [V(-.1, .08, 0), V(.1, .08, 0)], knee: [V(-.1, 0, -1), V(.1, 0, -1)], elbow: [V(-.4, -.3, .8), V(.4, -.3, .8)], toe: [new THREE.Euler(), new THREE.Euler()] };
}

const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), q1 = new THREE.Quaternion(), one = V(1, 1, 1), a = V(), b = V(), c = V(), d = V(), e = V(), f = V(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
/** Place a limb segment hanging from p towards q, with its front facing pole. */
function seg(out, p, q, pole) { b.subVectors(p, q).normalize(); c.copy(pole).negate().addScaledVector(b, pole.dot(b)).normalize(); a.crossVectors(b, c); return out.makeBasis(a, b, c).setPosition(p); }
/** Two-bone solve. Returns the middle joint in `mid` and the reachable end in `end`. */
function solve(root, target, pole, l1, l2, mid, end) {
  d.subVectors(target, root); let L = d.length(); d.divideScalar(L || 1); L = Math.min(L, (l1 + l2) * .999); L = Math.max(L, Math.abs(l1 - l2) + .02);
  end.copy(root).addScaledVector(d, L);
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  e.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); mid.copy(root).addScaledVector(d, x).addScaledVector(e, h);
}

export class People {
  constructor(scene, cap) {
    this.cap = cap; this.parts = {}; const mat = new THREE.MeshStandardMaterial({ roughness: .78 });
    const inked = new THREE.MeshStandardMaterial({ roughness: .55, vertexColors: true }), gloss = new THREE.MeshStandardMaterial({ roughness: .18, metalness: .1 }), wet = new THREE.MeshStandardMaterial({ roughness: .62 });
    for (const k in GEO) {
      const im = new THREE.InstancedMesh(GEO[k](), k === 'shades' || k === 'helmet' ? gloss : k === 'hair' || k === 'longhair' ? wet : k === 'face' ? inked : mat, cap * (PAIRED.has(k) ? 2 : 1));
      im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; if (k === 'curls') im.material = new THREE.MeshStandardMaterial({ roughness: .95 }); for (let i = 0; i < im.count; i++) { im.setMatrixAt(i, zero); im.setColorAt(i, new THREE.Color(1, 1, 1)); }
      this.parts[k] = im; scene.add(im);
    }
    this.looks = []; this.top = 0;
  }
  dress(i, L) {
    if (L.curly === undefined && DARK.has(L.skin) && i < 14 && i % 4) L = { ...L, curly: true, hair: i % 3 ? '#15100e' : '#241812' };
    this.looks[i] = L; const col = new THREE.Color(), set = (k, h, both) => { col.set(h); if (both) { this.parts[k].setColorAt(i * 2, col); this.parts[k].setColorAt(i * 2 + 1, col); } else this.parts[k].setColorAt(i, col); this.parts[k].instanceColor.needsUpdate = true; };
    const suit = L.suit; set('head', L.skin); for (const k of ['torso', 'torsoF']) set(k, suit || (L.shirtless || L.cover ? L.skin : L.top)); for (const k of ['pelvis', 'pelvisF']) set(k, suit || (L.brief ? L.skin : L.bottom)); for (const k of ['onepiece', 'bikini']) set(k, L.top); for (const k of ['brief', 'briefM']) set(k, L.bottom); set('hair', L.hair); set('longhair', L.hair); set('curls', L.hair); set('cap', L.cap || '#fff'); set('helmet', L.helmet || '#fff'); set('shades', '#101214');
    set('uparm', suit || L.skin, 1); set('sleeve', suit || L.top, 1); set('forearm', L.suit ? L.suit2 || suit : L.skin, 1); set('thigh', suit || (L.pants ? L.bottom : L.skin), 1); set('shorts', suit || L.bottom, 1); set('shin', suit || (L.pants ? L.bottom : L.skin), 1); set('foot', L.shoe || L.skin, 1);
  }
  hide(i) { for (const k in this.parts) { const p = this.parts[k]; if (PAIRED.has(k)) { p.setMatrixAt(i * 2, zero); p.setMatrixAt(i * 2 + 1, zero); } else p.setMatrixAt(i, zero); } }
  /** Write figure i. root is a world matrix, facing local -z. */
  pose(i, root, P) {
    this.top = Math.max(this.top, i); const L = this.looks[i], F = L.fem, s = L.scale || 1, S = (k, n, m) => this.parts[k].setMatrixAt(n, m2.multiplyMatrices(R, m)), R = mA0.copy(root).scale(f.set(s, s, s));
    m1.compose(P.pel, q1.setFromEuler(P.pelR), one); S('pelvis', i, F ? zero : m1); S('pelvisF', i, F ? m1 : zero); S('brief', i, L.brief && F ? m1 : zero); S('briefM', i, L.brief && !F ? m1 : zero);
    mA.compose(a.set(0, .1, 0), q1.setFromEuler(P.chest), one); mA.premultiply(m1); S('torso', i, F ? zero : mA); S('torsoF', i, F ? mA : zero); S('onepiece', i, L.cover === 'one' ? mA : zero); S('bikini', i, L.cover === 'two' ? mA : zero);
    mB.compose(a.set(0, .62, -.012), q1.setFromEuler(P.head), one); mB.premultiply(mA);
    S('head', i, mB); S('face', i, mB); const hat = L.cap || L.helmet, curl = L.curly && !hat; S('hair', i, (L.curly ? !hat : L.long || L.helmet) ? zero : mB); S('longhair', i, L.long && !L.curly ? mB : zero); S('curls', i, curl ? mB : zero); if (curl) this.curlTop = Math.max(this.curlTop || 0, i + 1); S('cap', i, L.cap && !L.helmet ? mB : zero); S('helmet', i, L.helmet ? mB : zero); S('shades', i, L.shades ? mB : zero);
    for (let k = 0; k < 2; k++) {
      const sd = k ? 1 : -1, n = i * 2 + k;
      sh.set(sd * (F ? .149 : .174), .385, 0).applyMatrix4(mA); solve(sh, P.hand[k], P.elbow[k], UA, FA + .05, mid, end);
      seg(ma, sh, mid, P.elbow[k]); if (F) ma.scale(slimA); S('uparm', n, ma); S('sleeve', n, L.suit || (!L.shirtless && L.sleeves) ? ma : zero); seg(ma, mid, end, neg.copy(P.elbow[k]).negate()); if (F) ma.scale(slimA); S('forearm', n, ma);
      sh.set(sd * .09, -.03, 0).applyMatrix4(m1); solve(sh, P.foot[k], P.knee[k], TH, SH, mid, end);
      seg(ma, sh, mid, P.knee[k]); if (F) ma.scale(slimL); S('thigh', n, ma); S('shorts', n, L.pants || L.suit || L.bare ? zero : ma); seg(ma, mid, end, P.knee[k]); if (F) ma.scale(slimL); S('shin', n, ma);
      ma.compose(end, q1.setFromEuler(P.toe[k]), one); S('foot', n, ma);
    }
  }
  flush() { const n = this.top + 1; for (const k in this.parts) { this.parts[k].count = k === 'curls' ? this.curlTop || 0 : PAIRED.has(k) ? n * 2 : n; this.parts[k].instanceMatrix.needsUpdate = true; } this.top = this.curlTop = 0; }   // curls are detailed, so only draw as many as are on show
}
const slimA = V(.84, 1, .84), slimL = V(.95, 1, .93), mA0 = new THREE.Matrix4(), ma = new THREE.Matrix4(), sh = V(), mid = V(), end = V(), neg = V();

/** P = A mixed towards B. */
export function mixPose(P, B, k) { for (const n of ['pel', 'pelR', 'chest', 'head']) lerpV(P[n], B[n], k); for (const n of ['hand', 'foot', 'knee', 'elbow', 'toe']) for (let i = 0; i < 2; i++) lerpV(P[n][i], B[n][i], k); return P; }
const lerpV = (p, q, k) => p.set(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, p.z + (q.z - p.z) * k);
// ---- Ready-made movement. ph is a phase in radians. ----
export function walkPose(P, ph, k = 1, run = 0) {
  const st = .27 + .3 * run, lift = .1 + .2 * run;
  P.pel.set(0, .935 - .03 * run + .022 * Math.cos(ph * 2) * (1 + run), 0); P.pelR.set(-.03 - .1 * run, .12 * Math.sin(ph) * k, .03 * Math.cos(ph)); P.chest.set(-.02 - .08 * run, -.2 * Math.sin(ph) * k, 0); P.head.set(.06 + .12 * run, .08 * Math.sin(ph), 0);
  for (let i = 0; i < 2; i++) {
    const p = ph + (i ? Math.PI : 0), sd = i ? 1 : -1, sw = Math.sin(p), up = Math.max(0, Math.cos(p));
    P.foot[i].set(sd * .085, .08 + up * lift + Math.max(0, sw) * run * .12, -sw * st); P.toe[i].set(-Math.max(0, Math.cos(p + .9)) * .5, 0, 0); P.knee[i].set(sd * .06, 0, -1);
    const az = sw * (.24 + .1 * run); P.hand[i].set(sd * (.25 - .06 * run), .86 + .22 * run + Math.abs(az) * .25, -.06 + az - .12 * run); P.elbow[i].set(sd * .35, -.4, .9);
  }
  return P;
}
/** Standing easy, weight on one leg. */
export function standPose(P, t) {
  const s = Math.sin(t * .7), b = Math.sin(t * 1.7) * .006; P.pel.set(.03 * s, .972 + b, 0); P.pelR.set(-.02, .05 * s, .05 * s); P.chest.set(-.02 + b, -.05 * s, -.06 * s); P.head.set(.05, .12 * Math.sin(t * .43), 0);
  for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; P.foot[i].set(sd * .125, .08, i ? -.05 : .04); P.toe[i].set(0, -sd * .22, 0); P.knee[i].set(sd * .15, 0, -1); if (i) { P.hand[i].set(.21 + .035 * s, 1.03, -.02); P.elbow[i].set(1, .1, .35); } else { P.hand[i].set(-.27, .77 + b, -.03); P.elbow[i].set(-.5, -.3, .8); } } return P;
}
export function skatePose(P, ph, lean = 0) {      // roller skater: long side-to-side pushes
  P.pel.set(.07 * Math.sin(ph), .9, .05); P.pelR.set(-.28, 0, -.08 * Math.sin(ph) + lean); P.chest.set(-.28, .2 * Math.sin(ph), 0); P.head.set(.42, 0, 0);
  for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1, w = Math.max(0, Math.sin(ph + (i ? Math.PI : 0))); P.foot[i].set(sd * (.1 + .3 * w), .15 + .1 * w * w, .34 * w - .04); P.toe[i].set(-.3 * w, -sd * .5 * w, 0); P.knee[i].set(sd * .2, 0, -1); P.hand[i].set(sd * .34, .95 + .1 * w, .2 - .5 * w); P.elbow[i].set(sd * .7, -.2, .7); }
  return P;
}
/** Sideways stance for boards. crouch 0-1, lean rolls the body, tw turns the shoulders, face = +1 or -1 for which way the chest points. */
export function boardPose(P, { crouch = .4, lean = 0, tw = 0, face = 1, spread = .42, arms = 0, y = .08, t = 0, back = 0 }) {
  P.pel.set(face * (.03 - .16 * crouch), y + .84 - .42 * crouch, .04 + back); P.pelR.set(0, -face * (1.15 - tw * .4), 0); P.chest.set(-.2 - .55 * crouch, face * (.35 + tw * .7), lean * .5); P.head.set(.15 + .3 * crouch, face * .62, 0);
  for (let i = 0; i < 2; i++) {
    const fr = (i ? 1 : -1) * face < 0 ? 1 : -1;           // which foot leads
    P.foot[i].set(0, y, -fr * spread); P.toe[i].set(0, -face * (fr > 0 ? 1.05 : 1.5), 0); P.knee[i].set(face * 1, .1, -fr * .5);
    const sw = Math.sin(t * 2 + i * 2) * .03;
    P.hand[i].set(face * (.22 - .1 * tw * fr) + lean * .1, y + 1.12 - .5 * crouch + arms * .28 + sw + fr * lean * .25, -fr * (.55 + .1 * arms) + tw * .15); P.elbow[i].set(-face * .2, -.6, -fr * .2);
  }
  return P;
}
export function sitPose(P, t = 0) {
  P.pel.set(0, .14, 0); P.pelR.set(.35, 0, 0); P.chest.set(.05, 0, 0); P.head.set(-.25, .3 * Math.sin(t * .4), 0);
  for (let i = 0; i < 2; i++) { const sd = i ? 1 : -1; P.foot[i].set(sd * .13, .08, -.62); P.knee[i].set(sd * .3, 1, -.2); P.toe[i].set(.2, 0, 0); P.hand[i].set(sd * .3, .06, .34); P.elbow[i].set(sd * .5, 0, .6); }
  return P;
}
