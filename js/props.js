// Things people ride: surfboards, the eBike, cruisers and skateboards. Plus the wildlife.
import * as THREE from 'three';
import { Batch, TAU, lerp, rng } from './util.js';
import { loft } from './people.js';

export const BOARDS = {
  foam: { name: 'Foamie 8’0', who: 'Rookie', len: 2.44, wid: .6, thick: .085, nose: .72, tail: .8, turn: 1.75, speed: 1.0, assist: 1, forgive: 2.4, air: 0, pop: .84, stats: [5, 2, 3], note: 'Big, soft and stable. Catches everything, shrugs off whitewater and still gets airborne.' },
  short: { name: 'Shortboard 5’10', who: 'Experienced', len: 1.8, wid: .5, thick: .055, nose: .16, tail: .62, turn: 3.3, speed: 1.1, assist: .25, forgive: .85, air: 1, pop: 1, stats: [2, 5, 5], note: 'Snaps, barrels and airs. Loses speed the moment you stop working it.' },
  long: { name: 'Longboard 9’6', who: 'Experienced', len: 2.9, wid: .58, thick: .07, nose: .7, tail: .66, turn: 1.55, speed: 1.07, assist: .55, forgive: 1.25, air: 0, pop: .86, nose10: 1, stats: [4, 2, 4], note: 'Long, smooth trim. Hold the trick button to hang ten, tap it to fly.' },
};

export function makeBoard(type) {
  const B = BOARDS[type], rings = []; const n = 26;
  for (let i = 0; i <= n; i++) {
    const t = i / n * 2 - 1, a = Math.abs(t);                       // -1 tail, +1 nose
    const full = t > 0 ? B.nose : B.tail, w = B.wid / 2 * Math.pow(Math.max(0, 1 - Math.pow(a, lerp(2.0, 4.5, full))), lerp(.95, .5, full)) + .004;
    rings.push([t * B.len / 2, w, B.thick / 2 * Math.pow(1 - a ** 3 * .75, .8), (Math.max(0, t) ** 2.6 * .14 + Math.max(0, -t) ** 3 * .05) * (type === 'short' ? 1.15 : 1)]);
  }
  const g = loft(rings, 20); g.rotateX(-Math.PI / 2); const P = g.attributes.position, uv = []; for (let i = 0; i < P.count; i++) uv.push(P.getX(i) / B.wid + .5, P.getZ(i) / B.len + .5); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const c = document.createElement('canvas'); c.width = 256; c.height = 1024; const k = c.getContext('2d'), R = (x, y, w, h, f) => { k.fillStyle = f; k.fillRect(x, y, w, h); };
  // canvas top = tail end (v flips), bottom = nose
  if (type === 'foam') { R(0, 0, 256, 1024, '#2f9fc4'); R(0, 0, 40, 1024, '#f6f1e4'); R(216, 0, 40, 1024, '#f6f1e4'); R(0, 700, 256, 60, '#f7c234'); R(0, 772, 256, 26, '#e4572e'); R(124, 0, 8, 1024, '#1f7d9d'); k.fillStyle = 'rgba(255,255,255,.12)'; for (let i = 0; i < 900; i++) k.fillRect((i * 97) % 256, (i * 53.7) % 1024, 2, 2); }
  if (type === 'short') { R(0, 0, 256, 1024, '#f8f6ef'); k.fillStyle = '#e8503a'; k.beginPath(); k.moveTo(0, 560); k.lineTo(256, 420); k.lineTo(256, 520); k.lineTo(0, 660); k.fill(); k.fillStyle = '#157a86'; k.beginPath(); k.moveTo(0, 680); k.lineTo(256, 540); k.lineTo(256, 580); k.lineTo(0, 720); k.fill(); R(126, 0, 4, 1024, '#b9a88a'); R(56, 40, 144, 190, '#23272a'); for (let i = 0; i < 9; i++) R(56, 52 + i * 20, 144, 3, '#3a4044'); }
  if (type === 'long') { R(0, 0, 256, 1024, '#f3e3bf'); R(40, 0, 176, 1024, '#c4452d'); R(56, 0, 144, 1024, '#f3e3bf'); R(108, 0, 14, 1024, '#c4452d'); R(134, 0, 14, 1024, '#c4452d'); R(124, 0, 8, 1024, '#8a5a33'); R(0, 0, 256, 120, '#c4452d'); R(0, 930, 256, 94, '#c4452d'); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true; t.anisotropy = 8;
  const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map: t, roughness: type === 'foam' ? .62 : .22, clearcoat: type === 'foam' ? 0 : .8, clearcoatRoughness: .12 })); m.castShadow = true;
  const f = new Batch(); const fs = new THREE.Shape(); fs.moveTo(-.06, .03); fs.quadraticCurveTo(-.01, -.09, .085, -.13); fs.quadraticCurveTo(.045, -.05, .06, .03); const fg = new THREE.ExtrudeGeometry(fs, { depth: .006, bevelEnabled: true, bevelThickness: .003, bevelSize: .003, bevelSegments: 1, curveSegments: 7 }).translate(0, 0, -.003).rotateY(-Math.PI / 2); for (const x of type === 'long' ? [0] : [-.15, 0, .15]) { const k = type === 'long' ? 1.5 : 1; f.add(fg, new THREE.Matrix4().makeRotationZ(x * -.7).scale(new THREE.Vector3(1, k, k)).setPosition(x, -.02, B.len * (x ? .36 : .42)), '#1d2529'); } const fm = new THREE.Mesh(f.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true })); const grp = new THREE.Group(); grp.add(m, fm); grp.userData.B = B; return grp;
}

/** Bicycle parts in vertex colours, nose pointing to -z. e = true for the moped-style eBike. */
export function bikeParts(o = {}) {
  const { e = true, frame = '#e8e2d3', dark = '#1b1f22', accent = '#e4572e', R = e ? .33 : .34, tyre = e ? .062 : .03 } = o, wb = e ? .62 : .54, F = new Batch(), K = new Batch(), W = new Batch();
  W.add(new THREE.TorusGeometry(R - tyre, tyre, 10, 30).rotateY(Math.PI / 2), new THREE.Matrix4(), dark); W.add(new THREE.TorusGeometry(R - tyre * 2.05, .014, 6, 30).rotateY(Math.PI / 2), new THREE.Matrix4(), e ? '#a9b0b2' : '#d5d8d8'); W.put('cyl', 0, 0, 0, e ? .07 : .03, .09, e ? .07 : .03, '#3a4145', 0, 0, Math.PI / 2);
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; W.bar(.02 * (i % 2 * 2 - 1), 0, 0, 0, Math.cos(a) * (R - tyre * 2), Math.sin(a) * (R - tyre * 2), .003, '#c9cdcd'); }
  const by = .30, sh = e ? .78 : .92; // bottom bracket height, saddle
  if (e) {
    F.bar(0, .74, -.36, 0, by, .02, .032, frame); F.bar(0, .80, -.38, 0, .72, .16, .028, frame); F.bar(0, by, .02, 0, .72, .2, .026, frame); for (const s of [-.06, .06]) { F.bar(s, by, .03, s, R, wb, .017, frame); F.bar(s, .72, .2, s, R, wb, .015, frame); F.bar(s, .73, .1, s, .73, .72, .015, frame); }
    F.add(loft([[-.19, .055, .08], [-.17, .068, .1], [.17, .068, .1], [.19, .055, .08]], 12).rotateX(Math.PI / 2 - .12), new THREE.Matrix4().makeTranslation(0, .63, -.13), dark); F.box(0, .63, -.13, .142, .05, .24, accent, 0, -.12);
    const seat = loft([[-.40, .09, .035, .015], [-.37, .115, .05], [-.05, .125, .055, .012], [.2, .11, .05], [.36, .07, .035, -.01]], 14).rotateX(-Math.PI / 2); F.add(seat, new THREE.Matrix4().makeTranslation(0, sh + .02, .34), '#7b4a2c'); for (let i = 0; i < 8; i++) F.box(0, sh + .072, .1 + i * .075, .2, .006, .008, '#54301b');
    F.put('cyl', 0, R, wb, .1, .1, .1, dark, 0, 0, Math.PI / 2); F.box(0, .78, .8, .13, .055, .03, '#ff2b18'); F.box(0, .56, .95, .1, .014, .3, dark, 0, -.5);
    for (const s of [-.085, .085]) K.bar(s, .82, -.40, s, R, -wb, .021, dark); K.box(0, .82, -.405, .22, .035, .06, dark); K.bar(0, .76, -.385, 0, .98, -.33, .02, '#c9cdcd'); K.put('cyl', 0, .84, -.5, .082, .1, .082, dark, Math.PI / 2); K.put('cyl', 0, .84, -.553, .07, .01, .07, '#fff6da', Math.PI / 2); K.box(0, .70, -wb, .13, .012, .34, dark);
    for (const s of [-1, 1]) { K.bar(0, .97, -.335, s * .1, 1.0, -.33, .014, dark); K.bar(s * .1, 1.0, -.33, s * .25, 1.14, -.26, .014, dark); K.bar(s * .25, 1.14, -.26, s * .37, 1.13, -.16, .014, dark); K.bar(s * .29, 1.136, -.23, s * .385, 1.128, -.145, .021, accent); }
  } else {
    F.bar(0, .8, -.36, 0, by, 0, .02, frame); F.bar(0, .84, -.36, 0, .62, .13, .017, frame); F.bar(0, by, 0, 0, .86, .2, .018, frame); for (const s of [-.05, .05]) { F.bar(s, by, 0, s, R, wb, .011, frame); F.bar(s, .74, .16, s, R, wb, .010, frame); } F.add(loft([[-.13, .03, .02], [-.05, .05, .03], [.1, .11, .04], [.14, .1, .03]], 10).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, sh, .2), '#3b2a20');
    for (const s of [-.05, .05]) K.bar(s, .78, -.38, s, R, -wb, .012, '#d5d8d8'); K.bar(0, .76, -.37, 0, 1.0, -.32, .014, '#d5d8d8'); for (const s of [-1, 1]) { K.bar(0, 1.0, -.32, s * .2, 1.08, -.27, .012, '#d5d8d8'); K.bar(s * .2, 1.08, -.27, s * .33, 1.05, -.1, .015, '#3b2a20'); }
    if (o.basket) { K.box(0, .92, -.56, .34, .22, .24, '#b48a54'); K.box(0, 1.0, -.56, .28, .1, .18, '#e8c25a'); }
  }
  F.put('cyl', 0, by, .0, .075, .03, .075, '#8b9294', 0, 0, Math.PI / 2);
  const crank = new Batch(); for (const s of [-1, 1]) { crank.bar(s * .085, 0, 0, s * .085, -s * .16, 0, .012, '#9aa1a3'); crank.box(s * .14, -s * .16, 0, .1, .022, .08, dark); }
  return { frame: F.geometry(), fork: K.geometry(), wheel: W.geometry(), crank: crank.geometry(), wb, R, by, e };
}
const mat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .15 });
export class Bike extends THREE.Group {
  constructor(o) {
    super(); const p = this.p = bikeParts(o), m = mat(), mk = (g) => { const x = new THREE.Mesh(g, m); x.castShadow = true; x.receiveShadow = true; return x; };
    this.frame_ = mk(p.frame); this.steer = new THREE.Group(); this.fork = mk(p.fork); this.w1 = mk(p.wheel); this.w2 = mk(p.wheel); this.crank = mk(p.crank);
    // the fork turns about the head tube
    this.steer.position.set(0, .8, -.38); this.steer.rotation.x = 0; this.fork.position.set(0, -.8, .38); this.w1.position.set(0, p.R - .8, -p.wb + .38); this.steer.add(this.fork, this.w1); this.w2.position.set(0, p.R, p.wb); this.crank.position.set(0, p.by, 0); this.add(this.frame_, this.steer, this.w2, this.crank);
    const lamp = this.lamp = new THREE.Mesh(new THREE.CircleGeometry(.066, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.6, 2.8) })); lamp.position.set(0, .04, -.18); lamp.rotation.y = Math.PI; this.steer.add(lamp); this.tail = new THREE.Mesh(new THREE.PlaneGeometry(.12, .045), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, .15, .08) })); this.tail.position.set(0, .78, .818); this.add(this.tail);
  }
  spin(dist, turn, pedal) { this.w1.rotation.x -= dist / this.p.R; this.w2.rotation.x -= dist / this.p.R; this.steer.rotation.y = turn; this.crank.rotation.x = -pedal; }
}
/** Seat, bars and pedals for the rider. side-to-side lean comes from the root matrix. */
export function bikePose(P, ph, { e = true, turn = 0, tuck = 0, hop = 0 } = {}) {
  P.pel.set(0, (e ? .93 : .99) + hop * .12, e ? .27 : .22); P.pelR.set(-.16 - tuck * .25, 0, 0); P.chest.set((e ? -.12 : -.2) - tuck * .35, -turn * .4, 0); P.head.set(.24 + tuck * .5, turn * .7, 0);
  for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, c = Math.cos(turn), n = Math.sin(turn), hx = s * .33, hz = (e ? .19 : .24); P.hand[i].set(hx * c + hz * n, e ? 1.18 : 1.1, -.38 - hx * n + hz * c); P.elbow[i].set(s * .8, -.5, .35); const a = ph + (i ? Math.PI : 0); P.foot[i].set(s * .13, .30 + .085 + Math.cos(a) * .16, Math.sin(a) * .16 - .02); P.toe[i].set(-.12, 0, 0); P.knee[i].set(s * .16, .3, -1); }
  return P;
}
export function skateGeo() { const b = new Batch(); b.box(0, .105, 0, .2, .014, .56, '#c98d4e'); b.box(0, .125, -.35, .19, .014, .17, '#c98d4e', 0, .3); b.box(0, .125, .35, .19, .014, .17, '#c98d4e', 0, -.3); b.box(0, .114, 0, .19, .006, .56, '#1c1f21'); for (const z of [-.22, .22]) { b.box(0, .08, z, .1, .03, .05, '#a9b0b2'); for (const x of [-.09, .09]) b.put('cyl', x, .035, z, .034, .04, .034, '#f2b632', 0, 0, Math.PI / 2); } return b.geometry(); }
export function rollerGeo() { const b = new Batch(); b.box(0, -.075, -.045, .06, .03, .22, '#e8e4da'); for (const z of [-.12, .03]) for (const x of [-.04, .04]) b.put('cyl', x, -.105, z, .03, .03, .03, '#e4572e', 0, 0, Math.PI / 2); b.box(0, .06, .0, .085, .12, .1, '#f6f3ea'); return b.geometry(); }
export function dogGeo() { const b = new Batch(), c = '#b98652'; b.put('sph', 0, .34, .02, .1, .115, .27, c); b.put('sph', 0, .47, -.27, .075, .08, .1, c); b.put('sph', 0, .44, -.37, .035, .035, .06, '#5a3b22'); b.bar(0, .4, -.2, 0, .47, -.27, .06, c); for (const x of [-.05, .05]) { b.put('cone', x * 1.1, .56, -.25, .025, .09, .03, '#7a5230'); for (const z of [-.17, .19]) b.bar(x, .3, z, x, .02, z - .02, .024, c); } b.bar(0, .4, .26, 0, .56, .36, .018, c); b.put('cyl', 0, .43, -.2, .068, .025, .068, '#d8442e', .7); return b.geometry(); }
export function discGeo() { const b = new Batch(); b.put('cyl', 0, 0, 0, .34, .025, .34, '#f0b21e', Math.PI / 2); b.put('cyl', 0, 0, 0, .13, .035, .13, '#e4572e', Math.PI / 2); b.put('cyl', 0, 0, 0, .025, .045, .025, '#fff', Math.PI / 2); for (const r of [.2, .27]) b.add(new THREE.TorusGeometry(r, .006, 4, 24), new THREE.Matrix4().makeTranslation(0, 0, .014), '#a86f08'); return b.geometry(); }
export function cellGeo() { const b = new Batch(); b.put('cyl', 0, 0, 0, .15, .42, .15, '#1d3a40'); b.put('cyl', 0, 0, 0, .156, .24, .156, '#4be0c4'); b.put('cyl', 0, .24, 0, .06, .07, .06, '#d8dedc'); return b.geometry(); }
export function rampGeo() { const g = new THREE.BufferGeometry(), w = .95, l = 2.1, h = .62, p = [[-w, 0, l / 2], [w, 0, l / 2], [w, h, -l / 2], [-w, h, -l / 2], [-w, 0, -l / 2], [w, 0, -l / 2]], f = [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4], [1, 5, 2], [0, 3, 4]]; g.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap((t) => t.flatMap((i) => p[i])), 3)); g.computeVertexNormals(); const b = new Batch(); b.add(g, new THREE.Matrix4(), '#c79a62'); const a = Math.atan2(h, l); for (const z of [-.55, 0, .55]) b.box(0, h * (.5 - z / l) + .012, z, 1.86, .012, .16, z ? '#e4572e' : '#f4efe2', 0, a); return b.geometry(); }

/** A dolphin, nose to -z, about 2.4 m long. */
function dolphinGeo() {
  const g = loft([[-1.2, .022, .05, .02], [-1.0, .045, .085, .01], [-.7, .10, .15], [-.35, .175, .22], [0, .215, .25], [.3, .205, .24], [.55, .165, .20, .005], [.72, .13, .155, .012], [.82, .085, .09, .035], [.88, .05, .045, .055], [1.0, .042, .032, .06], [1.12, .03, .022, .062], [1.16, .01, .008, .062]], 16).rotateX(-Math.PI / 2), P = g.attributes.position, c = [], top = new THREE.Color('#4a5c69'), bot = new THREE.Color('#c3ccd0'), k = new THREE.Color();
  for (let i = 0; i < P.count; i++) { const h = P.getY(i); k.copy(bot).lerp(top, Math.min(1, Math.max(0, .5 + h * 6))); c.push(k.r, k.g, k.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  const b = new Batch(); b.add(g, new THREE.Matrix4());
  const fin = (pts, w, m, col = '#42535f') => { const s = new THREE.Shape(); s.moveTo(...pts[0]); for (let i = 1; i < pts.length; i += 2) s.quadraticCurveTo(...pts[i], ...pts[i + 1]); b.add(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelThickness: w * .5, bevelSize: w * .5, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, -w / 2), m, col); };
  const M = (x, y, z, rx, ry, rz) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
  fin([[0, 0], [.12, .26], [.36, .30], [.27, .18], [.36, 0], [.18, -.05], [0, 0]], .022, M(0, .22, -.12, 0, -Math.PI / 2, 0));
  for (const s of [-1, 1]) { fin([[0, 0], [.16, .06], [.40, .26], [.30, .24], [.05, .16], [0, .1], [0, 0]], .02, M(s * .16, -.13, -.42, Math.PI / 2, s < 0 ? Math.PI : 0, 0).multiply(new THREE.Matrix4().makeRotationX(s * .45))); fin([[0, 0], [.18, -.02], [.36, .20], [.2, .14], [0, .16], [-.02, .08], [0, 0]], .02, M(0, .02, 1.12, Math.PI / 2, s < 0 ? Math.PI : 0, 0)); }
  return b.geometry();
}
/** Dolphins that surf the face behind the rider and leap out through the crest. Under the surface they show as shadows in the water. */
export class Pod {
  constructor(scene) {
    const g = dolphinGeo(), bend = { value: 0 }; this.bend = bend; const flex = (m) => { m.onBeforeCompile = (s) => { s.uniforms.uB = bend; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat bz = position.z + 0.2; transformed.y += sin(uB + instanceMatrix[3].z * 0.4 - bz * 1.6) * 0.09 * bz * bz * step(0.0, bz) - 0.05 * bz * bz;'); }; m.customProgramCacheKey = () => 'dolphin' + m.type; return m; };
    this.solid = new THREE.InstancedMesh(g, flex(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .2, metalness: .05 })), 4); this.solid.castShadow = true;
    this.ghost = new THREE.InstancedMesh(g, flex(new THREE.MeshBasicMaterial({ color: '#06262e', opacity: .62, depthFunc: THREE.GreaterDepth, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor })), 4); this.ghost.renderOrder = -1;
    for (const x of [this.solid, this.ghost]) { x.frustumCulled = false; x.visible = false; scene.add(x); } this.m = new THREE.Matrix4(); this.s = new THREE.Vector3(); this.p = [0, 1, 2, 3].map(() => new THREE.Vector3()); this.t = 99; this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.f = new THREE.Vector3(); this.u = new THREE.Vector3(); this.x = new THREE.Vector3(); this.o = new THREE.Vector3(); this.wet = [1, 1, 1, 1];
  }
  go(n = 3) { this.t = 0; this.n = n; this.d0 = null; }
  hide() { this.t = 99; this.solid.visible = this.ghost.visible = false; }
  /** w = the wave, d = where the rider is along it. splash(point, size) is called as they leave and enter the water. */
  update(dt, w, d, dir, splash) {
    const LAST = 8.4; if (this.t > LAST) { this.solid.visible = this.ghost.visible = false; return; } this.t += dt; this.bend.value += dt * 9; this.d0 = this.d0 === null ? d : this.d0 + (d - this.d0) * Math.min(1, dt * 1.2); this.solid.visible = this.ghost.visible = true; this.ghost.material.opacity = .62 * Math.min(1, this.t * 1.5, (LAST - this.t) * 1.5);
    const at = (t, i, out) => { // rise from behind, draw level, leap, and slide back under
      const q = t - i * .42, along = Math.max(this.d0 - 3.5 + q * 2.35 - i * .7, 1.4), k = (q % 3.1 - 1.75) / 1.15, air = q > 1.7 && k > 0 && k < 1 ? 4 * k * (1 - k) : 0, v = 9.9 + .5 * Math.sin(q * 1.3 + i) + (i % 2) * .5; w.point(along, v, out); out.x += .42 * (1 - air) - .5 * air; out.y += -.1 + air * (1.0 + w.H * .34); out.air = air; return out; };
    for (let i = 0; i < 4; i++) {
      if (i >= this.n) { this.m.makeScale(0, 0, 0); this.solid.setMatrixAt(i, this.m); this.ghost.setMatrixAt(i, this.m); continue; }
      const p = at(this.t, i, this.a), air = p.air; at(this.t + .06, i, this.b); this.f.subVectors(this.b, p); this.f.z -= dir * .06 * 4.5; this.f.y *= .8; this.f.normalize(); this.u.set(-.35 * (1 - air), 1, 0).normalize(); this.x.crossVectors(this.f, this.u).normalize(); this.u.crossVectors(this.x, this.f); this.m.makeBasis(this.x, this.u, this.o.copy(this.f).negate()).setPosition(p); const s = .92 - .07 * (i % 3); this.m.scale(this.s.set(s, s, s)); this.solid.setMatrixAt(i, this.m); this.ghost.setMatrixAt(i, this.m);
      const dry = air > .35; if (dry !== this.wet[i]) { this.wet[i] = dry; if (this.t > .5) splash(p, dry ? .5 : 1); }
    }
    this.solid.instanceMatrix.needsUpdate = this.ghost.instanceMatrix.needsUpdate = true;
  }
}

/** Dolphins offshore and a line of pelicans gliding down the coast. */
export class Wildlife {
  constructor(scene) {
    this.r = rng(5); const d = new Batch(), c = '#5d6f7a'; const body = loft([[-1.05, .03, .05], [-.7, .1, .13], [-.2, .2, .23], [.25, .21, .24], [.62, .14, .16], [.78, .07, .07, .02], [1.02, .03, .03, .04]], 12).rotateX(-Math.PI / 2); d.add(body, new THREE.Matrix4(), c); d.put('cone', 0, .32, .1, .03, .3, .15, c, .5); for (const x of [-1, 1]) { d.box(x * .24, -.1, -.3, .3, .03, .12, c, x * .5, 0, -x * .4); d.box(x * .16, 0, 1.12, .3, .03, .14, c, -x * .4); }
    this.dol = new THREE.InstancedMesh(d.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .25 }), 5); const b = new Batch(); b.put('sph', 0, 0, 0, .13, .12, .5, '#6b5d4f'); b.bar(0, .02, -.4, 0, .12, -.62, .06, '#e9dcc0'); b.bar(0, .12, -.62, 0, .04, -.95, .035, '#c9a25a');
    const wing = new THREE.BufferGeometry(); const P = []; for (const s of [-1, 1]) { const q = [[0, .04, -.16], [s * .75, .12, -.2], [s * 1.3, .02, .02], [s * .7, .1, .16], [0, .04, .2]]; for (const t of [[0, 1, 3], [0, 3, 4], [1, 2, 3]]) for (const i of t) P.push(...q[i]); } wing.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wing.computeVertexNormals(); b.add(wing, new THREE.Matrix4(), '#54483d');
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .9 }); this.t = { value: 0 }; m.onBeforeCompile = (s) => { s.uniforms.uT = this.t; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat fl = sin(uT * 6.0 + instanceMatrix[3].z) * smoothstep(-0.1, 0.8, sin(uT * 0.5 + instanceMatrix[3].z * 0.1)); transformed.y += abs(position.x) * abs(position.x) * 0.45 * fl;'); };
    this.birds = new THREE.InstancedMesh(b.geometry(), m, 9); for (const x of [this.dol, this.birds]) { x.frustumCulled = false; scene.add(x); } this.m = new THREE.Matrix4(); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1.5, 1.5, 1.5); this.one = new THREE.Vector3(1.2, 1.2, 1.2);
  }
  update(t, z, x = 330, near = 0) {
    this.t.value = t; const cyc = t % 34, k0 = Math.floor(t / 34);
    for (let i = 0; i < 5; i++) { const u = cyc - i * .55, hop = u % 2.6, on = u > 0 && cyc < 15, a = hop / 1.25, y = on && a < 1 ? Math.sin(a * Math.PI) * 1.7 - .5 : -3; this.q.setFromEuler(this.e.set(on ? Math.cos(a * Math.PI) * .9 : 0, 0, 0)); this.m.compose(this.v.set(x + i * 3.1 % 7 + (k0 % 3) * 14, y, z - (near ? -34 : 65) - u * 5.2 + i * 2), this.q, this.s); this.dol.setMatrixAt(i, this.m); }
    this.dol.instanceMatrix.needsUpdate = true; const cz = ((t * 9) % 520) - 220;
    for (let i = 0; i < 9; i++) { const j = i - 2; this.q.identity(); this.m.compose(this.v.set(112 + Math.abs(j) * 1.7, 9 + Math.sin(t * .4 + i * .3) * .8, z - cz + Math.abs(j) * 2.5 + (j < 0 ? .8 : 0)), this.q, this.one); this.birds.setMatrixAt(i, this.m); } this.birds.instanceMatrix.needsUpdate = true;
  }
}
