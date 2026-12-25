// The cover: slow-motion shots from the real game, cut together behind the title. The Pier is in every one.
import { COAST, clamp, damp, smooth, lerp } from './util.js';

const PIER = -COAST.mbPier;
// where: how far north of the Pier the shot starts. from/to: camera offsets from the surfer. at: where it looks, also as an offset.
const SHOTS = [
  { kind: 'surf', len: 6.4, slow: .29, H: 2.3, d: 4.2, where: 50, warm: 1.1, air: 6.9, spin: 1, grab: true, from: [-5.6, -.9, 3.6], to: [-5.6, -1.1, 2.4], at: [1.4, .75, -2.6], fov: 52, steady: .62 },
  { kind: 'ride', len: 4.6, slow: .55, s: 846, fov: 50 },
  { kind: 'surf', len: 5.4, slow: .5, H: 1.9, where: 58, warm: 1.2, pod: 3, from: [-6.6, .35, 5.6], to: [-6.2, .5, 5.0], at: [1.8, .35, -2.6], fov: 50, steady: 0 },
  { kind: 'surf', len: 5.6, slow: .7, H: 1.75, where: 92, warm: 1.4, from: [-30, 5.4, 26], to: [-22, 4.2, 20], at: [26, 1.2, -36], fov: 40, steady: 0 },
];
export class Cover {
  constructor(g) { this.g = g; this.i = 0; this.t = 0; this.still = matchMedia('(prefers-reduced-motion:reduce)').matches; }
  /** Put shot i on screen, with everything already moving. */
  cut(i) {
    const g = this.g, S = this.S = SHOTS[this.i = i % SHOTS.length], on = g.audio.on; this.t = 0; g.audio.on = false; g.isDemo = true;
    if (S.kind === 'ride') { g.begin('ride'); const R = g.ride; R.s = S.s; R.V = 7.5; R.x = .9; R.time = 0; this.warm(.7); }
    else {
      const save = g.ui.save, { spot, board, tod } = save; Object.assign(save, { spot: 'pier', board: board === 'long' && !S.air ? 'long' : 'short', tod: 'golden' }); g.begin('surf'); Object.assign(save, { spot, board, tod });
      const s = g.surf, w = s.wave; w.H = S.H; w.cap = 5; w.amp = 1; w.hollow = S.hollow || .16; w.x = 236; w.L = w.z0 - (PIER + S.where + s.spot.vc * S.warm) - (S.d || 9); for (const f of s.foes) f.gone = true; s.foes = [];
      Object.assign(s, { st: 'ride', t: s.popT + 3, popped: 2, d: S.d || 9, v: 12, psi: .1, V: s.spot.vc * 1.15, yield: false, podIn: 1e9 }); g.env.set('cover'); if (S.pod) { s.pod.go(S.pod); s.pod.d0 = 12; } this.warm(S.warm);
      if (S.air) { s.v = 9.8; s.psi = .95; s.frame(s.d, s.v); s.launch(); s.air.vy = S.air; }
    }
    this.camera(0); g.audio.on = on;
  }
  warm(s) { for (let t = 0; t < s; t += 1 / 60) this.sim(1 / 60); }
  sim(dt) {
    const g = this.g, S = this.S, s = g.surf, o = { x: 0, up: true, down: false, jump: false, trick: false, boost: false, wheel: false, bell: false };
    if (S.kind === 'ride') { const R = g.ride; for (const n of R.N) if ((n.x < R.x + .4 || n.s < R.s + 26) && !n.off) { n.x = n.x0 = 60; n.off = true; } o.wheel = R.tilt < .62 + .1 * Math.sin(R.time * 2); R.x = damp(R.x, .9, 4, dt); }
    else if (s.st === 'air') { const a = s.air; if (S.spin && a.t > .12 && a.t < .62) o.x = s.dir * -.5 * S.spin; o.down = S.grab && a.t > .22; }
    else o.x = clamp((s.v - (12 - 1.1 * Math.sin(s.time * 1.5))) * .5 - s.psi * .4, -1, 1) * s.dir;
    g.cur.update(dt, o); if (S.kind === 'ride') g.env.set('cover'); g.fx.update(dt); g.time += dt;
  }
  step(dt) {
    if (!this.S) this.cut(0); this.t += dt; if (this.t > this.S.len && !this.hold) { if (this.still) { if (this.t < 60) return; } this.cut(this.i + 1); this.g.ui.flash(); return; }
    const g = this.g, on = g.audio.on, d = dt * this.S.slow; g.audio.on = false; const n = Math.max(1, Math.ceil(d * 60)); if (!this.still) for (let i = 0; i < n; i++) this.sim(d / n); this.camera(dt); g.audio.on = on;
  }
  camera() {
    const g = this.g, S = this.S, C = g.view.cam, k = smooth(0, 1, this.t / S.len), tall = C.aspect < 1, far = tall ? 1.12 : 1; let p, q = [0, 0, 0], a;
    if (S.kind === 'ride') { const R = g.ride; p = R.pos; q = [lerp(-3.3, -2.7, k), .62, lerp(3.4, 2.2, k)]; a = [1.0, 1.15, -1.8]; }
    else { p = g.surf.pos; for (let i = 0; i < 3; i++) q[i] = lerp(S.from[i], S.to[i], k); a = S.at; }
    const y = S.kind === 'ride' ? 2.4 : lerp(p.y, 1.9, S.steady); C.position.set(p.x + q[0] * far, Math.max(.75, y + q[1]), p.z + q[2] * far); if (S.kind === 'surf') C.position.y = Math.max(C.position.y, g.surf.surfaceY(C.position.x, C.position.z) + .5);
    C.up.set(0, 1, 0); C.lookAt(p.x + a[0], y + a[1], p.z + a[2]); g.view.fov(S.fov * (tall ? 1.15 : 1)); C.fov0 = S.fov; g.view.grade.uniforms.uSpeed.value = 0; g.cur.focus = p;
  }
}
