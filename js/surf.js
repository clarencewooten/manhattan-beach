// Surfing. The board rides the wave table directly: gravity along the face, drive from the pocket,
// and a curl that keeps coming. Everything else (tricks, barrels, wipeouts) hangs off that.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, rng, COAST, TAU } from './util.js';
import { BOARDS, Pod, makeBoard } from './props.js';
import { boardPose, mixPose, newPose, sitPose, wearing, SKIN, CLOTH } from './people.js';
import { Wave, oceanY } from './water.js';
import { U } from './env.js';

export const SPOTS = {
  pier: { name: 'The Pier', H: 1.75, vc: 6.3, c: 3.9, x0: 246, hollow: .32, z0: -(COAST.mbPier - 118), dirs: [1, 1, 1], windowName: 'Chest high, friendly' },
  porto: { name: 'El Porto', H: 3.05, vc: 8.0, c: 4.5, x0: 300, hollow: .92, z0: -40, dirs: [1, -1, 1], windowName: 'Double overhead, hollow' },
};
const WAVES = 3, TOP = 9.7, TRIM = 12.2, SPIN = .8, SEA = 1.5, SHORE = -1.35, FOE0 = 7, FOES = 5, V3 = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Surf {
  constructor(g) { this.g = g; this.wave = new Wave(); this.boards = {}; for (const k in BOARDS) { const b = this.boards[k] = makeBoard(k); b.visible = false; g.view.scene.add(b); } this.P = newPose(); this.pos = V3(); this.fwd = V3(); this.up = V3(); this.nrm = V3(); this.vel = V3(); this.cp = V3(); this.cl = V3(); this.a = V3(); this.b = V3(); this.c = V3(); this.tL = V3(); this.tU = V3(); this.m = new THREE.Matrix4(); this.bm = new THREE.Matrix4(); this.makeTrail(); this.pod = new Pod(g.view.scene); this.P2 = newPose(); this.P3 = newPose(); this.foes = []; }
  makeTrail() {
    const n = this.TN = 70, g = new THREE.BufferGeometry(); this.tp = new Float32Array(n * 6); this.ta = new Float32Array(n * 2); g.setAttribute('position', new THREE.BufferAttribute(this.tp, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.ta, 1)); const I = []; for (let i = 0; i < n - 1; i++) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(I);
    this.trail = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.g.water.u, vertexShader: 'attribute float aA; varying float vA; varying vec3 vW; void main(){ vA = aA; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform sampler2D uNoise; uniform vec3 uHorizon, uSunCol; varying float vA; varying vec3 vW; void main(){ float n = texture2D(uNoise, vW.zy * 0.5).a * 0.5 + texture2D(uNoise, vW.zx * 0.9).b * 0.6; float a = smoothstep(0.42, 0.95, n + vA - 0.5) * min(vA * 1.3, 0.72); gl_FragColor = vec4((uHorizon * 0.55 + uSunCol * 0.42) * vec3(0.95, 1.0, 1.0), a); }' })); this.trail.frustumCulled = false; this.trail.renderOrder = 3; this.trail.visible = false; this.g.view.scene.add(this.trail); this.tr = [];
  }
  start({ spot, board, tod }) {
    this.spotId = spot; this.spot = SPOTS[spot]; this.boardId = board; this.B = BOARDS[board]; this.tod = tod; this.r = rng(spot === 'pier' ? 11 : 23); this.n = 0; this.scores = []; this.best = []; this.done = false; this.raw = 0; this.time = 0; this.missed = 0;
    for (const k in this.boards) this.boards[k].visible = k === board; this.trail.visible = true; this.g.env.set(tod); this.g.env.setSpan(16);
    const P = this.g.people; for (let i = 0; i < P.cap; i++) P.hide(i);
    P.dress(0, wearing(this.g.ui.save.look)); this.manners = 0; this.yielded = false; this.karma = 0; this.podIn = 2.2;
    this.crew = []; for (let i = 1; i < 7; i++) { P.dress(i, { suit: this.r.pick(['#1a1f24', '#20303a', '#2a2a2e']), suit2: this.r.pick(['#1a1f24', '#a93f2d', '#2f7f9a']), skin: this.r.pick(['#e0ab82', '#a86f48', '#7c4d30']), hair: this.r.pick(['#2a1b14', '#d9b36b', '#15100e']), long: i % 2 === 0, fem: i % 2 === 0, scale: .96 }); this.crew.push([this.spot.x0 + this.r.range(28, 52), this.spot.z0 + this.r.range(-46, 40), this.r() * 6]); }
    this.g.crewBoards.visible = true; this.nextWave(true);
  }
  nextWave(first) {
    const w = this.wave, S = this.spot; this.dir = w.dir = S.dirs[this.n % 3]; const T = first ? 8.6 : 7.4; w.z0 = S.z0; w.x = S.x0 + 20 + (T - 4.6) * S.c; w.L = 0; w.H = S.H * [.92, 1, 1.14][this.n % 3]; w.hollow = S.hollow * .5; w.cap = 0; w.amp = .25;
    Object.assign(this, { st: 'paddle', t: 0, d: 5, v: 16, V: 2, psi: SEA, bal: 1, raw: 0, power: 0, popT: T, turnT: T - 2.7, spun: false, sk: 0, burn: false, want: false, tricks: [], combo: 1, tube: 0, tubeT: 0, bestTube: 0, nose: 0, noseT: 0, air: null, cut: null, snapCd: 0, lean: 0, crouch: .5, pierDone: false, endT: 0, L0: 0, sawTube: false, steer: 0, balMin: 1, cAdj: 1, wipeT: 0, dist: 0, topV: 0, paddle: 0, tubeHint: false, wind: 0, tap: null, airCd: 0, slide: 0, glide: null, gapK: undefined, grab: 0 }); this.tr.length = 0;
    this.phase = this.r() * 6; this.g.ui.surfWave(this.n + 1, WAVES, this.dir); this.camSnap = true;
    // where the board has to be when the wave lifts it, then work back to where the paddle out begins
    w.cap = 1.9; w.amp = 1; w.point(5, 12.05, this.a); this.xEnd = this.a.x - S.c * T; w.cap = 0; w.amp = .25; this.xo = this.xEnd + 1.7 + 2.5 * 1.15 - 1.15 * this.turnT; this.raw = this.karma; this.karma = 0;
    // right of way: once a heat, somebody is already sitting deeper than you
    this.yield = this.n === 1 && !this.yielded; this.lineup();
    if (this.yield) this.g.ui.hint('That surfer is closer to the peak, so this wave is theirs. Let it go by.', 7); else this.g.ui.hint('Paddle out and watch for your wave.', Math.max(2, this.turnT - .4)); if (first) this.g.ui.toast(S.name, S.windowName);
  }
  /** Other people around this wave. gap = metres down the line from your takeoff. */
  lineup() {
    const r = this.r, S = this.spot, w = this.wave, P = this.g.people; for (let i = 0; i < FOES; i++) P.hide(FOE0 + i); this.foes = [];
    const add = (kind, L, o) => { const i = this.foes.length, fem = r.chance(.5), c = r.pick(CLOTH)[0], wet = r.chance(.45); P.dress(FOE0 + i, { skin: r.pick(SKIN), hair: r.pick(['#2a1b14', '#d9b36b', '#15100e', '#5b3a22']), long: fem, fem, top: c, bottom: c, scale: fem ? .94 : 1, ...(wet ? { suit: '#1c2329', suit2: c } : fem ? { cover: 'one', bare: true } : { shirtless: true }) }); this.foes.push({ kind, L, slot: FOE0 + i, bi: 6 + i, t: 0, rel: 0, sk: r() * 6, psi: SHORE, v: 16, pos: V3(), y: 0, ...o }); };
    if (this.yield) return add('rival', 1.6, { x: this.xEnd + 1.9 });
    const at = (gap) => this.popT + .4 + gap / (S.vc * 1.04), xAt = (gap, v) => { w.cap = 1.9; w.amp = 1; w.point(9, v, this.a); w.cap = 0; w.amp = .25; return this.a.x - S.c * at(gap); }, k = this.n % 3;
    add('out', 5 + 17, { x: xAt(17, 15.0) - .5 * at(17) - 1.1, psi: SEA }); add('line', 5 + 33 + r() * 3, { x: this.xEnd + 1.9, hold: k === 1 ? 10.9 : 12.1 }); add('crest', 5 + 52, { x: this.xEnd + 4, hold: 7.4 }); if (k) add('out', 5 + 66, { x: xAt(66, 14.7) - .5 * at(66), psi: SEA });
  }
  /** Lay a board on the water at distance L along the wave and world x. Returns the column it sits on. */
  float(o, x, hold, m) {
    const w = this.wave, d = o.L - w.L, z = w.zAt(o.L), far = d > 119 || d < -104; let v = far ? 16 : w.columnAt(d, x); if (hold !== undefined && v < hold) v = hold; const p = o.pos;
    if (v >= 15.95 || v <= .05) { p.set(x, oceanY(x, z, U.uTime.value, .45, this.g.water.u.uRect.value), z); this.a.set(0, .02, 1).normalize(); this.b.set(1, 0, 0); } else { w.point(d, Math.min(16, v + .3), this.a); w.point(d, Math.max(0, v - .3), this.b); this.b.sub(this.a).normalize(); w.point(d, v, p); }
    const f = this.c.set(0, 0, -this.dir).multiplyScalar(Math.cos(o.psi)).addScaledVector(this.b, Math.sin(o.psi)).normalize(), s = this.a.crossVectors(f, UP).normalize(), n = this.b.crossVectors(s, f); m.makeBasis(s, n, f.negate()).setPosition(p.x + n.x * .05, p.y + n.y * .05 + o.y, p.z); return v;
  }
  foeUpdate(dt) {
    const P = this.g.people, cb = this.g.crewBoards, w = this.wave, S = this.spot, Q = this.P2;
    for (let i = 0; i < FOES; i++) {
      const o = this.foes[i]; if (!o || o.gone) { cb.setMatrixAt(6 + i, this.bm.makeScale(0, 0, 0)); if (o?.gone === 1) { P.hide(o.slot); o.gone = 2; } continue; }
      o.t += dt; const d = o.L - w.L; o.sk += dt * (o.kind === 'out' ? 4.2 : this.t > this.turnT ? 7.5 : 1.6); let pose = 'prone';
      if (o.kind === 'out') { o.x += .5 * dt; if (d < 2.4) { o.y = damp(o.y, -1.6, 2.6, dt); if (d < -1.5) o.gone = 1; } o.v = this.float(o, o.x, undefined, this.m); }
      else if (o.kind === 'rival') this.rival(dt, o), pose = o.up ? 'ride' : 'prone';
      else { // waiting for the same wave as you, and pulling back once you have gone past or the curl gets close
        const facing = this.t < this.turnT - .3 + i * .15; o.psi = damp(o.psi, facing ? SEA : SHORE, 5, dt); if (facing) pose = 'sit'; if ((this.st !== 'paddle' && this.d > d + 1.2) || d < 5.5 && this.st !== 'paddle' || o.hit) o.rel = Math.min(1, o.rel + dt * 1.5); const x = o.x - (facing ? 0 : 1.1) * Math.max(0, Math.min(1.5, this.t - this.turnT)), hold = o.rel >= 1 ? undefined : lerp(o.hold, 4.5, o.rel); if (o.rel >= 1) { o.x2 ??= o.pos.x; o.v = this.float(o, o.x2, undefined, this.m); pose = 'sit'; o.psi = damp(o.psi, SEA, 3, dt); if (d < -60) o.gone = 1; } else o.v = this.float(o, x, hold, this.m);
      }
      cb.setMatrixAt(6 + i, this.bm.copy(this.m)); if (o.gone) continue; if (pose === 'prone') this.prone(Q, o.sk, .1); else if (pose === 'sit') this.sit(Q, o.sk); else boardPose(Q, { crouch: .5 + .15 * Math.sin(o.t * 2), lean: Math.sin(o.t * 1.4) * .4, face: this.dir, arms: .4, y: .1, t: o.t }); P.pose(o.slot, this.m, Q);
      if (this.st === 'ride' && !o.hit && o.rel < 1 && o.kind !== 'rival') this.meet(o, d, i);
    }
  }
  /** You and somebody else on the same bit of water. */
  meet(o, d, i) {
    const gap = d - this.d, near = o.pos.distanceTo(this.pos); o.min = Math.min(o.min ?? 99, near);
    if (gap > 0 && gap < 17 && !o.told) { o.told = true; if (o.kind === 'line') { this.g.ui.hint(o.hold > 12 ? 'Surfer on your line. Drop low to go around them.' : 'Surfer up high. Stay low.', 2.2); this.g.ui.say('Heads up!', o.pos); } else if (i === 0) this.g.ui.hint('Someone paddling out. Stay up on the face.', 2); }
    if (near < .85 && this.popped > .5) { o.hit = true; this.bal -= this.boardId === 'foam' ? .45 : .62; this.V *= .72; this.raw *= .8; this.manners--; this.g.shake(.6); this.g.audio.sfx('splash', .8); this.g.audio.sfx('land', 1); this.g.fx.emit(50, o.pos, this.a.set(0, 2.5, 0), { spread: 2, size: .25, life: .8 }); this.g.ui.trick('You ran into a surfer', 'Give people room on the takeoff', 0, true); this.g.ui.say(this.r.pick(['Hey! Watch it!', 'Look where you’re going!', 'Come on, man!']), o.pos); }
    else if (gap < -1.2 && !o.past) { o.past = true; if (o.min < 3.4) { this.manners++; this.score(.35, 'Gave them room', o.kind === 'line' ? 'Good etiquette' : ''); this.g.ui.say(this.r.pick(['Yeeew!', 'Nice one!', 'Go go go!']), o.pos); } }
  }
  /** The surfer with priority. They go; you either let them, or you drop in. */
  rival(dt, o) {
    const w = this.wave, S = this.spot, T = this.popT - .35, t = this.t - T; if (this.t > this.turnT - .5) o.psi = damp(o.psi, t > 0 ? -.12 + .3 * Math.sin(o.t * 1.4) : SHORE, 7, dt); else o.psi = SEA;
    if (t > 0) { if (!o.up) { o.up = true; this.g.audio.sfx('pop'); } o.L += S.vc * 1.05 * smooth(0, 1, t) * dt; } if (this.burn) { o.fall = (o.fall || 0) + dt; if (o.fall > .7) { this.g.fx.emit(60, o.pos, this.a.set(0, 3, 0), { spread: 2.4, size: .35, life: 1 }); this.g.audio.sfx('splash', 1); o.gone = 1; } }
    this.float(o, o.x + 1.0 * Math.min(0, this.t - this.turnT), 12.05 + (t > 0 ? .7 * Math.sin(o.t * 1.4) : 0), this.m); if (!o.told && this.t > 1.2) { o.told = true; this.g.ui.say('I’m going!', o.pos); } if (!o.told2 && t > -1.6) { o.told2 = true; this.g.ui.say('My wave!', o.pos); }
  }
  frame(d, v) { const w = this.wave, e = .12; w.point(d, v, this.pos); w.point(d + .4, v, this.a); w.point(d - .4, v, this.b); this.tL.subVectors(this.a, this.b).normalize(); w.point(d, v - e, this.a); w.point(d, v + e, this.b); this.dPdv = Math.max(.12, this.a.distanceTo(this.b) / (2 * e)); this.tU.subVectors(this.a, this.b).normalize(); this.nrm.crossVectors(this.tL, this.tU).multiplyScalar(-this.dir).normalize(); if (this.nrm.y < -.2 || (this.nrm.y < 0 && this.st !== 'ride')) this.nrm.negate(); }
  score(pts, name, sub = '') {
    const seen = this.tricks.filter((t) => t === name).length, k = pts * Math.pow(.72, seen); this.raw += k; this.tricks.push(name); this.g.ui.trick(name, sub, k); this.g.audio.sfx('trick', Math.min(1, k / 3)); return k;
  }
  get live() { return 10 * (1 - Math.exp(-this.raw / (this.spotId === 'porto' ? 13 : 10))); }
  wipe(why) { if (this.st === 'wipe') return; this.st = 'wipe'; this.wipeT = 0; this.why = why; this.vel.copy(this.tL).multiplyScalar(this.V * .7).add(this.a.set(-2.4, 3.2, 0)); this.wp = this.pos.clone(); this.g.audio.sfx('wipe'); this.g.ui.hold(null); this.g.fx.emit(140, this.pos, this.a.set(-1, 3, 0), { spread: 3.4, size: .5, life: 1.3, box: .8 }); this.g.ui.trick('Wipeout', why, 0, true); this.g.shake(.8); }
  update(dt, I) {
    const w = this.wave, S = this.spot, B = this.B; this.t += dt; this.time += dt; if (this.done) return;
    this.steer = damp(this.steer, I.x * this.dir, 14, dt);          // + is up the face, whichever way the wave breaks
    w.amp = Math.min(1, w.amp + dt * .2);
    if (this.st === 'paddle') this.paddling(dt, I);
    else {
      w.x -= S.c * this.cAdj * dt; w.cap = Math.min(6, w.cap + dt * 2.1); this.vc = S.vc * smooth(0, 1.4, this.t - this.popT) * (this.st === 'ride' ? lerp(.86, 1, smooth(0, 9, this.d)) * lerp(1, 1.12, smooth(20, 40, this.d)) : 1); w.L += this.vc * dt;   // the curl eases off when it is on your tail and hurries when you run away
      const pulse = .5 + .5 * Math.sin(this.t * .42 + this.phase); w.hollow = damp(w.hollow, S.hollow * (this.spotId === 'porto' ? lerp(.55, 1.05, pulse) : lerp(.6, 1.5, smooth(.75, 1, pulse))), 1.2, dt);
      if (this.st === 'ride') this.riding(dt, I); else if (this.st === 'air') this.flying(dt, I); else if (this.st === 'wipe') this.wiping(dt); else if (this.st === 'out') this.endT += dt;
      if (w.x < 141 && this.st === 'ride') { this.st = 'out'; this.endT = 0; if (this.tubeT > .35) this.score(1.2 + this.tubeT, 'Barrel', this.tubeT.toFixed(1) + ' s inside'); this.score(1.2, 'Kick out', 'Rode it all the way'); }
      if (this.st === 'out') { w.amp = Math.max(.05, 1 - this.endT / 3); this.V = damp(this.V, 1.5, 1.2, dt); this.d += (this.V - S.vc * .0) * dt * .2; this.frame(this.d, this.v = damp(this.v, 13.5, 1, dt)); this.place(dt); if (this.endT > 2.6) this.finishWave(); }
      if (this.st === 'wipe' && this.wipeT > 2.9) this.finishWave();
    }
    this.foeUpdate(dt); this.dolphins(dt); this.spray(dt); this.trailUpdate(dt); this.camera(dt); this.crewUpdate(); this.g.water.sync(w); this.hud(I);
  }
  paddling(dt, I) {
    const w = this.wave, S = this.spot, T = this.popT, foam = this.boardId === 'foam', k = clamp((this.t - T + 4.6) / 4.6), sp = this.t - this.turnT, going = sp > SPIN; w.x -= S.c * dt; w.cap = Math.max(w.cap, 1.9 * smooth(.2, 1.05, k)); w.amp = Math.max(w.amp, .3 + .7 * k);
    // paddle out to sea, spin round when the set arrives, then sprint for the beach until the wave picks you up
    if (sp > 0 && !this.spun) { this.spun = true; this.g.audio.sfx('splash', .45); if (!this.yield) this.g.ui.hint(this.g.ui.touch ? 'Here it comes. Pop up when the ring closes.' : 'Here it comes. Press Space to stand up when the ring closes.', 3.4); }
    this.psi = lerp(SEA, SHORE, smooth(0, SPIN, sp)); if (sp > 0 && sp < SPIN) this.g.fx.emit(3, this.pos, this.a.set(0, 1.6, 0), { spread: 1.7, size: .16, life: .6, box: .5 });
    // you always paddle for the wave; holding up is faster
    if (going) this.paddle = Math.min(1, this.paddle + dt * (I.up || foam ? .55 : .42)); this.sk += dt * (sp < 0 ? 4.6 : 3 + this.paddle * 6);
    this.xo += (sp < 0 ? 1.15 : -2.5 * smooth(SPIN * .6, SPIN + .5, sp)) * dt;
    const off = this.t - T, back = this.yield ? smooth(-.5, 1.1, off) : 0; if (this.yield && off > -.35) { w.cap = Math.min(6, w.cap + dt * 2); w.L += S.vc * smooth(-.35, 1, off) * dt; } this.d = 5 - w.L;
    w.point(this.d, 12.05, this.a); const gap = this.xo - this.a.x, x = (this.xo + this.a.x - Math.sqrt(gap * gap + .3)) / 2; this.v = back > 0 ? Math.min(this.v, lerp(12.05, 4, back)) : w.columnAt(this.d, x);
    if (this.v > 15.8) { this.v = 16; const z = w.zAt(5); this.pos.set(x, oceanY(x, z, U.uTime.value, .45, this.g.water.u.uRect.value), z); this.tL.set(0, 0, -this.dir); this.tU.set(1, .035 * Math.sin(this.t * 1.7), 0).normalize(); this.nrm.set(-this.tU.y, this.tU.x, 0); } else this.frame(this.d, this.v);
    this.place(dt);
    const win = foam ? 1.0 : .62, late = 1.0, open = off > -win && off < late; if (going && !this.yield) this.g.ui.pop(clamp(off / 1.6, -1, 1), open, this.paddle); else this.g.ui.pop(null);
    // a press that comes early, or a key held down, still counts: you stand up as soon as the wave has you
    if (I.jump && this.t > .6 && !open) { if (this.yield) this.g.ui.hint('Not this one. Let it go by.', 1.4); else if (sp < 0) this.g.ui.hint('Not yet. Wait for the wave.', 1.2); else if (off < 0) { this.want = true; this.g.ui.hint('A little early. Standing up as the wave lifts you.', 1.6); } }
    if (going && open && (I.jump || !this.yield && (this.want || I.trick))) {
      const q = Math.max(0, 1 - Math.abs(off) / win); this.t = T; this.st = 'ride'; this.V = S.vc * lerp(.98, 1.28, q) * lerp(.85, 1, this.paddle); this.psi = -.55; this.popped = 0; if (!this.yield) this.d = 5; this.v = Math.max(this.v, 11.4); this.g.ui.pop(null); this.g.audio.sfx('pop');
      if (this.yield) { this.burn = true; this.yielded = true; this.manners -= 2; this.g.ui.trick('You dropped in', 'It was their wave. This score is halved', 0, true); this.g.ui.say('Hey! My wave!', this.foes[0].pos); }
      else { this.g.ui.trick(q > .7 ? 'Perfect drop' : 'Up and riding', '', q * .8); this.raw += q * .8; const b = this.g.ui.touch ? 'Air' : 'Space'; this.g.ui.hint(this.boardId === 'long' ? `Tap ${b} to fly off the lip. Hold it to walk to the nose.` : `Steer up and down the wave. Tap ${b} to fly off the lip.`, 4.5); }
    }
    if (this.yield && off > 2.4) { this.yielded = true; this.manners += 2; this.karma = .8; this.g.ui.toast('Good call', 'You gave way. The next one is yours'); this.g.audio.sfx('score', .4); this.nextWave(); }
    else if (!this.yield && off > late + .5) { this.g.ui.pop(null); this.g.ui.toast('It rolled under you', 'Here comes another'); this.missed++; this.nextWave(); }
  }
  riding(dt, I) {
    const w = this.wave, S = this.spot, B = this.B, H = w.H; this.popped += dt; this.snapCd -= dt; this.airCd -= dt; this.slide = Math.max(0, this.slide - dt / .75); this.frame(this.d, this.v);
    if (this.glide) return this.floating(dt);
    // one tap is enough for an air: the surfer drives up the face and launches when they reach the lip
    const free = this.popped > .5 && this.airCd < 0 && !this.cut && this.tube < .3;
    const ahead = this.spotId === 'pier' ? (this.pos.z + COAST.mbPier) * this.dir : -99; if (I.jump && free && ahead > -6 && ahead < 38) this.g.ui.hint('Pier first. Fly once you are through.', 1.4);
    else if (I.jump && free) { if (B.nose10 && this.psi < .3 && this.steer < .3) this.tap = 0; else this.wind = 1.7; }
    if (this.tap !== null) { this.tap += dt; if (!I.trick) { if (this.tap < .24) this.wind = 1.7; this.tap = null; } else if (this.tap > .24) this.tap = null; }
    if (this.wind > 0) { this.wind = free ? this.wind - dt : 0; this.V = Math.max(this.V, S.vc * 1.2); }
    const pocket = lerp(.3, 1, smooth(32, 8, this.d)), onFace = lerp(.22, 1, smooth(14.9, 13.4, this.v)), k = .06, vt = S.vc * 1.52 * B.speed; let nosing = false;
    // drive, gravity, drag
    let acc = pocket * onFace * k * vt * vt * (I.up ? 1.35 : 1) * (I.down ? .25 : 1) - k * this.V * this.V * (I.down ? 1.7 : 1); acc -= 9.8 * this.tU.y * Math.sin(this.psi) * .62; acc -= Math.abs(this.steer) * this.V * (B.air ? .10 : .07);
    // heading
    if (this.cut) this.cutting(dt); else if (this.wind > 0) this.psi = damp(this.psi, 1.05, 8, dt); else {
      const rate = B.turn * lerp(.55, 1.1, smooth(2, S.vc * 1.3, this.V)); this.psi += this.steer * rate * dt; const idle = 1 - Math.min(1, Math.abs(this.steer) * 1.6), want = clamp((this.v - TRIM) * .28, -.5, .6); this.psi += (want - this.psi) * idle * (1 - Math.exp(-dt * lerp(1.2, 2.8, B.assist))); this.psi = clamp(this.psi, -1.45, 1.5);
    }
    // hang ten
    if (B.nose10 && I.trick && this.wind <= 0 && this.tap === null && Math.abs(this.steer) < .5 && Math.abs(this.psi) < .6 && !this.cut) { nosing = true; this.nose = damp(this.nose, 1, 3, dt); if (this.nose > .8) { this.noseT += dt; this.raw += dt * .75 * (.5 + pocket); this.bal -= dt * .16 / B.forgive; this.g.ui.hold('Hang ten', this.noseT); } } else { if (this.noseT > .7) this.score(.5 + this.noseT * .5, 'Hang ten', this.noseT.toFixed(1) + ' s on the nose'); this.noseT = 0; this.nose = damp(this.nose, 0, 5, dt); this.g.ui.hold(null); }
    this.V = clamp(this.V + acc * dt, .5, S.vc * 2.3); this.topV = Math.max(this.topV, this.V); const along = this.V * Math.cos(this.psi), upv = this.V * Math.sin(this.psi) * .72; this.d += (this.wind > 0 ? Math.max(along, this.vc * .96) - this.vc : along - this.vc) * dt; this.v -= upv * dt / this.dPdv; this.dist += this.V * dt;
    // the bottom: a carve back up out of the trough
    if (this.v > 15.2) { this.v = 15.2; if (this.psi < 0) this.psi = damp(this.psi, 0, 6, dt); }
    // the lip
    if (this.v < TOP + .5 && free && (this.wind > 0 || I.trick && this.psi > .3 && !(ahead > -6 && ahead < 38))) return this.launch();
    if (this.v <= TOP && !this.cut) {
      this.v = TOP; const hit = this.V * Math.sin(Math.max(0, this.psi));
      if (this.d > 15 && this.steer > .4 && hit > 1.5) { this.cut = { t: 0, V: this.V }; }
      else if (this.d < 5 && this.d > -.5 && hit > 1 && this.snapCd < 0 && this.popped > 1) this.glide = { t: 0 };
      else if (I.down && hit > 1.5 && this.snapCd < 0) { this.psi = -.75; this.snapCd = .8; this.slide = 1; this.whip = 1; this.V = Math.max(this.V * .95, S.vc * 1.08); this.bal -= .08 / B.forgive; this.score(1.5 + hit / S.vc, 'Tail slide'); this.g.fx.emit(150, this.pos, this.a.set(2.4, 3.4, 0).addScaledVector(this.tL, this.V * .3), { spread: 3, size: .12, life: 1, box: .4, alpha: .8 }); this.g.audio.sfx('snap', .9); }
      else if (hit > 2.4 && this.snapCd < 0) { const q = hit / S.vc; this.psi = -Math.min(1.1, this.psi * .85); this.V *= .93; this.snapCd = .55; this.whip = 1; const big = q > .72 && this.d < 14; this.score((.7 + q * 1.5) * lerp(.7, 1.2, pocket) * (B.air ? 1.1 : .9), big ? 'Off the lip' : q > .5 ? 'Snap' : 'Top turn'); this.a.copy(this.nrm).multiplyScalar(1.5).add(this.b.set(2.6, 3.2 * q + 1.4, 0)).addScaledVector(this.tL, this.V * .35); this.g.fx.emit(B.air ? 170 : 110, this.pos, this.a, { spread: 2.7, size: .12, life: 1.0, box: .35, alpha: .8 }); this.g.audio.sfx('snap', q); this.bal -= .05 / B.forgive; }
      else { this.psi = Math.min(this.psi, -.25); }
    }
    // white water, tube and balance
    const b = (-.35 - 2.6 * w.hollow) * H, tubeOpen = w.hollow > .45, inTube = tubeOpen && this.d < .25 * H && this.d > b - .75 * H && this.v > 9.8;
    if (inTube) { if (!this.tubeT) this.g.audio.sfx('tube'); this.tubeT += dt; this.raw += dt * .8; this.bal -= dt * .12 / B.forgive; nosing = true; this.g.ui.hold('In the barrel', this.tubeT); this.sawTube = true; }
    else { if (this.tubeT > .35 && this.d >= .25 * H) { this.score(1.4 + this.tubeT * 1.1, 'Barrel', this.tubeT.toFixed(1) + ' s inside'); this.bestTube = Math.max(this.bestTube, this.tubeT); this.g.fx.emit(120, this.pos, this.a.copy(this.tL).multiplyScalar(10), { spread: 2.4, size: .3, life: .9, box: .6 }); this.g.audio.sfx('spit'); } if (this.d >= .25 * H || !tubeOpen) this.tubeT = 0; }
    this.tube = damp(this.tube, inTube ? 1 : 0, 5, dt);
    if (tubeOpen && !this.tubeHint && this.spotId === 'porto' && this.t > this.popT + 5) { this.tubeHint = true; this.g.ui.hint('It’s hollow. Hold brake to stall and let the lip come over you.', 5); }
    const eaten = b - .75 * H - this.d; if (!tubeOpen ? this.d < -1.0 : eaten > 0) { if (this.boardId === 'foam') { this.bal -= dt * .30; this.V = Math.max(this.V, S.vc * 1.14); this.d += Math.max(0, Math.min(-1, b) - this.d) * Math.min(1, dt * 3); if (this.popped > 2) this.g.ui.hint('White water. Hold on and steer back to the green face.', 1); } else { this.bal -= dt * .95 / B.forgive; this.V = Math.max(this.V, S.vc * 1.02); } }
    if (this.V < S.vc * .45 && this.popped > 2) this.bal -= dt * .16; if (this.d > 46) this.bal -= dt * .12;
    if (!nosing) this.bal = Math.min(1, this.bal + dt * .16); this.balMin = Math.min(this.balMin, this.bal);
    this.raw += dt * (.05 + .22 * smooth(18, 5, this.d) * smooth(S.vc * .8, S.vc * 1.3, this.V)); if (this.d > 60) { this.st = 'out'; this.endT = 0; this.g.ui.trick('Off the shoulder', 'You outran it', 0); }
    this.frame(this.d, this.v); this.place(dt); this.pier();
    if (this.bal <= 0) this.wipe(tubeOpen && this.d < 0 ? 'The lip caught you' : this.d < 0 ? 'Swallowed by the white water' : 'Lost your balance');
  }
  cutting(dt) { // roundhouse: carve back to the foam, rebound off it
    const c = this.cut; c.t += dt; if (!c.back) { this.psi = Math.min(2.85, this.psi + dt * 3.1); this.v = Math.max(this.v, TOP + .1); if (this.psi > 2 && this.d > 8) this.v = Math.min(13, this.v + dt * 1.2); if (this.d < 6 || c.t > 1.9) c.back = true; this.V = Math.max(this.V, c.V * .82); } else { this.psi += dt * 4.4; if (this.psi > Math.PI * 2 - .55) { this.psi -= Math.PI * 2; this.cut = null; this.V = Math.max(this.V, this.spot.vc * 1.22); this.score(1.7 + c.V * .1, 'Roundhouse cutback'); } }
    if (this.r.chance(.7)) this.g.fx.emit(5, this.pos, this.a.set(1.4, 2.4, 0).addScaledVector(this.tL, 2), { spread: 1, size: .2, life: .7 });
  }
  /** Glide along the top of the breaking section and drop back down in front of it. */
  floating(dt) {
    const f = this.glide, S = this.spot; f.t += dt; this.v = TOP; this.psi = damp(this.psi, 0, 9, dt); this.V = Math.max(this.V, S.vc * 1.1); this.d = Math.min(9, this.d + 5.5 * dt); this.frame(this.d, this.v); { const k = smooth(0, .22, f.t) * smooth(1, .74, f.t); this.w0 ??= V3(); this.wave.point(this.d, 7.3, this.w0); this.w0.y = Math.max(this.w0.y, this.pos.y) + .12; this.pos.lerp(this.w0, k); this.nrm.lerp(UP, k * .8).normalize(); } this.place(dt); this.pier(); if (this.r.chance(.7)) this.g.fx.emit(6, this.pos, this.a.set(1.2, 2, 0).addScaledVector(this.tL, 3), { spread: 1.2, size: .16, life: .7 });
    if (f.t > .95) { this.glide = null; this.psi = -.8; this.snapCd = .6; this.score(1.8, 'Floater'); this.g.audio.sfx('splash', .5); }
  }
  launch() {
    const up = (3 + Math.max(this.V, this.spot.vc) * Math.sin(Math.max(.75, this.psi)) * .42) * this.B.pop; this.wind = 0; this.tap = null; this.airs = (this.airs || 0) + 1; this.st = 'air'; this.air = { vy: up, y: this.pos.y, spin: 0, flip: 0, rate: 0, grab: 0, along: Math.max(this.V * Math.cos(this.psi) * .55 + this.spot.vc * .5, this.spot.vc * .97), t: 0, x: 0, psi: this.psi }; this.g.audio.sfx('snap', 1); this.g.fx.emit(80, this.pos, this.a.set(1.5, 3.5, 0), { spread: 1.8, size: .25, life: 1 }); if (this.airs < 5) this.g.ui.hint(this.g.ui.touch ? 'Steer to spin. Stall to grab. Tap Air again to flip.' : 'Steer to spin. Down to grab. Space again to backflip.', 1.8);
  }
  flying(dt, I) {
    const a = this.air, w = this.wave; a.t += dt; const left = (a.vy + Math.sqrt(Math.max(0, a.vy * a.vy + 18 * Math.max(0, a.y - (a.land ?? a.y - 1))))) / 9; a.vy -= 9.0 * dt;
    if (I.jump && !a.rate && a.t > .08) { if (left > .66) { a.rate = clamp(TAU / (left * .86), 6, 9.6); this.g.audio.sfx('whoosh'); } else this.g.ui.hint('Too late to flip. Start it on the way up.', 1.2); } a.flip = Math.min(TAU, a.flip + a.rate * dt);
    if (I.down) a.grab += dt; this.grab = damp(this.grab, I.down ? 1 : 0, 12, dt);
    a.y += a.vy * dt; a.x += dt * 1.1; a.spin += this.steer * 6.6 * dt; this.d += (a.along - this.spot.vc) * dt; if (Math.abs(this.steer) < .2) { const q = Math.round(a.spin / (2 * Math.PI)) * 2 * Math.PI; a.spin = damp(a.spin, q, a.vy < 0 ? 6 : 2.2, dt); } this.frame(this.d, 11); const land = a.land = this.pos.y; w.point(this.d, 9.2, this.c); this.pos.set(this.c.x - a.x, a.y, this.pos.z); this.psi = damp(this.psi, 0, 2, dt); this.place(dt, true); this.pier();
    if (this.st === 'air' && a.t > .15 && a.y <= land) { const turns = a.spin / (2 * Math.PI), near = Math.round(turns), err = Math.abs(turns - near) * 360; if (err > (this.boardId === 'foam' ? 125 : 95)) return this.wipe('Landed sideways'); if (a.rate && a.flip < TAU - .8) return this.wipe('Under-rotated the flip'); const flip = a.rate > 0, held = a.grab > .25, nm = flip ? (near ? `Rodeo ${Math.abs(near) * 360}` : 'Backflip') : near ? (held ? `${Math.abs(near) * 360}` : `Air ${Math.abs(near) * 360}`) : held ? 'air' : 'Straight air'; const deg = Math.abs(near) * 360; this.st = 'ride'; this.airCd = .7; this.grab = 0; this.v = 11.2; this.psi = -.6; this.V = Math.max(this.V, this.spot.vc * 1.05); this.air = null; this.snapCd = .5; this.bal -= err / 300 + (flip ? .08 : 0); this.score(1 + a.t * 1.2 + deg / 360 * 1.9 + (flip ? 2.1 : 0) + (held ? .5 + Math.min(1, a.grab) : 0), held ? 'Indy ' + nm.toLowerCase() : nm, err < 25 ? 'Stomped' : ''); this.g.fx.emit(70, this.pos, this.a.set(-1, 2.2, 0), { spread: 2, size: .3, life: .8 }); this.g.audio.sfx('splash', .5); this.g.shake(.25); }
  }
  pier() {
    if (this.spotId !== 'pier') return; const p = this.pos, dz = p.z + COAST.mbPier; if (Math.abs(dz) < 6) { for (const [x, z, r] of this.g.world.piles) if (Math.abs(z - p.z) < r + .25 && Math.abs(x - p.x) < r + .28 && p.y < 6) { this.V = 1; this.g.shake(1); return this.wipe('Hit a piling'); } }
    this.xMid = this.wave.point(this.d, TRIM, this.w0 ??= V3()).x;   // where a level line would be, whatever you are doing now
    // the set quietly speeds up or slows down so that mid-face meets a gap, not a piling
    const go = Math.abs(dz) - 5; if (dz * this.dir > 8 && this.st !== 'wipe') { const T = (go + 5) / Math.max(this.spot.vc * .97, this.V * Math.cos(this.psi)), x = this.xMid - this.spot.c * T, k = this.gapK ??= Math.round((x - 15) / 13), need = (this.xMid - (k * 13 + 15)) / T / this.spot.c; this.cAdj = clamp(need, .72, 1.32); }
    if (!this.pierHint && dz < 45 && dz > 20) { this.pierHint = true; this.g.ui.hint('Pier ahead. Aim between the pilings.', 3); } if (!this.pierDone && dz * this.dir < -5.2) { this.pierDone = true; this.score(3.2, 'Shot the pier', 'Clean through the pilings'); this.g.audio.sfx('cheer'); this.pierHint = false; }
  }
  dolphins(dt) {
    const F = this.g.fx; if (this.st === 'ride' && (this.podIn -= dt) < 0) { this.podIn = this.r.range(17, 30); this.pod.go(2 + (this.r() * 2.99 | 0)); this.g.audio.sfx('dolphin'); if (!this.sawPod) { this.sawPod = true; setTimeout(() => this.st === 'ride' && this.g.ui.hint('Dolphins in your wave!', 2.4), 900); } }
    this.pod.update(dt, this.wave, this.d, this.dir, (p, k) => { F.emit(18 * k + 8 | 0, p, this.a.set(-.4, 2.2, 0), { spread: 1.3, size: .14, life: .7, alpha: .7 }); this.g.audio.sfx('splash', .1); });
  }
  wiping(dt) { this.wipeT += dt; const p = this.wp; this.vel.y -= 9.8 * dt; p.addScaledVector(this.vel, dt); const g = .1; if (p.y < g) { if (!this.sunk) { this.sunk = true; this.g.fx.emit(90, p, this.a.set(0, 4, 0), { spread: 2.6, size: .45, life: 1.1 }); this.g.audio.sfx('splash', 1); } this.vel.multiplyScalar(Math.exp(-dt * 3)); this.vel.x -= dt * 3; p.y = damp(p.y, -.3 + .22 * Math.sin(this.wipeT * 5), 6, dt); } else this.sunk = false; this.pos.copy(p); const t = this.wipeT; this.m.makeRotationFromEuler(new THREE.Euler(-t * 5 * Math.exp(-t * .8), t * 2, t * 4 * Math.exp(-t))).setPosition(p.x, p.y - .5, p.z); boardPose(this.P, { crouch: .7, lean: Math.sin(t * 9) * .5, arms: 1.3, face: 1, t: t * 5 }); this.g.people.pose(0, this.m, this.P); const b = this.boards[this.boardId]; b.position.set(p.x + 1.4 * Math.min(1, t * 2), Math.max(.12, p.y + 1.1 - t), p.z + .9 * t); b.rotation.set(t * 2.2 * Math.exp(-t * .9), t * 1.4, Math.sin(t * 3) * Math.exp(-t * .7)); }
  /** Put board and rider on the water. */
  place(dt, air) {
    // taking off and landing swap one way of placing the board for another, so carry the difference over and let it fade
    const E = this.ease ??= V3(), last = this.lastPos ??= V3(); E.multiplyScalar(Math.exp(-8 * dt)); if (!!air !== !!this.wasAir && last.distanceTo(this.pos) < 5) E.add(last).sub(this.pos); this.wasAir = !!air; last.copy(this.pos);
    const c = Math.cos(this.psi), s = Math.sin(this.psi), f = this.fwd.copy(this.tL).multiplyScalar(c).addScaledVector(this.tU, s), b = this.boards[this.boardId], st = this.st; this.lean = damp(this.lean, this.st === 'paddle' ? 0 : this.steer + (this.whip || 0) * -.8, 9, dt); this.whip = damp(this.whip || 0, 0, 4, dt);
    const n = this.up.copy(this.nrm); if (air) { n.set(-.25, 1, 0).normalize(); f.copy(this.tL).applyAxisAngle(UP, this.air.spin * -this.dir); f.y += clamp(this.air.vy * .12, -.4, .4); } else if (this.slide > 0) f.applyAxisAngle(n, this.dir * -1.7 * Math.sin(Math.PI * this.slide ** .8));
    // roll the board onto its rail in a turn: rail towards the wave when climbing
    const side = this.a.crossVectors(f, n).normalize(), roll = clamp(this.lean, -1, 1) * (st === 'ride' ? .5 : .3) * (air ? .3 : 1) * this.dir; n.addScaledVector(side, roll).normalize(); f.addScaledVector(n, -f.dot(n)).normalize(); side.crossVectors(f, n);
    const flat = air ? 0 : .02; this.bm.makeBasis(side, n, this.b.copy(f).negate()).setPosition(this.c.copy(this.pos).addScaledVector(n, flat + this.B.thick / 2).add(this.ease)); b.matrixAutoUpdate = true; b.position.setFromMatrixPosition(this.bm); b.quaternion.setFromRotationMatrix(this.bm); if (this.nose > .05) b.rotateX(-.05 * this.nose);
    // the rider stays nearer upright than the board
    const u = this.b.copy(n).lerp(UP, st === 'paddle' ? .1 : .42).normalize(), s2 = this.a.crossVectors(f, u).normalize(), z = this.c.crossVectors(s2, u); this.m.makeBasis(s2, u, z).setPosition(b.position); const P = this.P, spd = clamp(this.V / (this.spot.vc * 1.5));
    if (st === 'paddle') { this.prone(P); const e = Math.sin(Math.PI * clamp((this.t - this.turnT) / SPIN)) ** .6; if (e > 0) { this.sit(this.P3, 0); for (let k = 0; k < 2; k++) { const s = k ? 1 : -1, a = this.t * 11 + k * 2, back = s === -this.dir ? -1 : 1; this.P3.hand[k].set(s * .58, .04 - Math.sin(a) * .24, -.12 - Math.cos(a) * .42 * back); }   // the inside arm strokes backwards, which is what swings the board round
      mixPose(P, this.P3, e); } if (this.yield) { const q = smooth(-.4, .5, this.t - this.popT); if (q > 0) mixPose(P, this.sit(this.P3, this.t), q); } } else {
      const pop = smooth(0, .45, this.popped ?? 1), walk = this.nose * (this.B.len * .33); this.crouch = damp(this.crouch, air ? .85 : this.tube > .4 ? 1 : .32 + Math.abs(this.steer) * .38 + spd * .18 - this.nose * .3 + (1 - pop) * .7, 8, dt); boardPose(P, { crouch: this.crouch, lean: this.lean * .5, tw: this.steer * .8 + (this.whip || 0) * -1.2, face: this.dir, spread: lerp(this.B.air ? .4 : .36, .13, this.nose), arms: air ? 1 : .2 + spd * .3 + this.nose * .5, y: .1 + this.B.thick / 2, t: this.time });
      if (this.nose > .02) for (const k of [P.pel, ...P.foot, ...P.hand]) { k.z -= walk; k.y += .06 * this.nose; } if (air && this.grab > .02) { const g = this.grab, h = P.hand[this.dir > 0 ? 1 : 0], o = P.hand[this.dir > 0 ? 0 : 1]; P.pel.y -= .1 * g; h.lerp(this.a.set(this.dir * .24, .12, .06), g); o.lerp(this.a.set(-this.dir * .5, 1.35, .35), g); } if (this.tube > .3) { P.hand[this.dir > 0 ? 1 : 0].set(this.dir * .75, .95, -.1); }
    }
    if (air && this.air?.flip) { // turn board and rider together, nose over tail
      this.a.set(this.bm.elements[0], this.bm.elements[1], this.bm.elements[2]).normalize(); const c = this.c.copy(b.position).addScaledVector(n, .6), F = (this.fm ??= new THREE.Matrix4()).makeRotationAxis(this.a, this.air.flip), T = this.fm2 ??= new THREE.Matrix4(); F.premultiply(T.makeTranslation(c.x, c.y, c.z)).multiply(T.makeTranslation(-c.x, -c.y, -c.z)); this.m.premultiply(F); this.bm.premultiply(F); b.position.setFromMatrixPosition(this.bm); b.quaternion.setFromRotationMatrix(this.bm);
    }
    this.g.people.pose(0, this.m, P);
  }
  /** Astride the board, looking out to sea. */
  sit(Q, t) { sitPose(Q, t * .6); Q.pel.set(0, .2, .12); Q.pelR.set(-.1, 0, 0); Q.chest.set(-.12, 0, 0); for (let k = 0; k < 2; k++) { const s = k ? 1 : -1; Q.foot[k].set(s * .36, -.55, -.1); Q.knee[k].set(s * .7, .2, -1); Q.hand[k].set(s * .16, .16, -.38); } return Q; }
  prone(P, t = this.sk, y = .1 + this.B.thick / 2) { P.pel.set(0, y + .13, .28); P.pelR.set(-1.5, 0, 0); P.chest.set(.28, 0, .06 * Math.sin(t)); P.head.set(1.0, 0, 0); for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, a = t + i * Math.PI; P.foot[i].set(s * .1, y + .1, 1.12); P.knee[i].set(0, -1, 0); P.toe[i].set(1.3, 0, 0); P.hand[i].set(s * (.40 + .06 * Math.sin(a)), y + .08 - Math.sin(a) * (Math.sin(a) > 0 ? .34 : .26), -.38 - Math.cos(a) * .44);   // reach forward over the water, pull back under it
    P.elbow[i].set(s, .7, .2); } }
  spray(dt) {
    const w = this.wave, F = this.g.fx, a = this.a, u = this.b; if (w.cap > 2.4 && w.amp > .3) { this.sp = (this.sp || 0) + dt * 340 * w.amp; const e = (-.35 - 2.6 * w.hollow) * w.H; while (this.sp > 1) { this.sp--; const k = F.r();
      if (k < .4) { const tip = F.r() < .6; w.point(lerp(1.2, e - w.H, F.r()), tip ? 7.9 : 7, a); F.emit(1, a, tip ? u.set(-1.6, .2, 0) : u.set(2.8, 1.6, 0), { spread: tip ? .6 : .9, size: .14 + w.H * .05, life: .9, alpha: .5, grav: 6 }); } else if (k < .75) { w.point(e - w.H * (.4 + F.r() * 1.4), 12.8 + F.r() * .8, a); F.emit(1, a, u.set(-1.8, w.H * 1.5 * F.r() + 1.2, -this.dir * 2), { spread: 1.5, size: .3 + w.H * .13, life: .9, alpha: .75 }); } else { w.point(e - w.H * 3 - F.r() * 22, 6 + F.r() * 5, a); F.emit(1, a, u.set(-2, 1.6, 0), { spread: 1.3, size: .35 + w.H * .1, life: .7, alpha: .5 }); } } }
    if (this.st === 'ride' && this.V > 3) { const q = Math.abs(this.steer) * this.V / this.spot.vc; this.rs = (this.rs || 0) + dt * (30 + 230 * q * q); const s = u.crossVectors(this.fwd, this.nrm).multiplyScalar(this.steer * this.dir > 0 ? -1 : 1); a.copy(this.pos).addScaledVector(this.fwd, -this.B.len * .33); const v = this.c.copy(s).multiplyScalar(1.2 + 3 * q).addScaledVector(this.nrm, 1.2 + 2.6 * q).addScaledVector(this.fwd, this.V * .35); const n = this.rs | 0; this.rs -= n; F.emit(n, a, v, { spread: .8 + q * 1.1, size: .06 + .05 * q, life: .6, alpha: .75, box: .14 }); }
  }
  trailUpdate(dt) { // the wake is stored in water coordinates, so it is drawn up the face like the real thing
    const w = this.wave, T = this.tr; for (const p of T) { p.t += dt; p.v -= dt * this.spot.c * .55 / 1.6 / Math.max(.6, w.H * .6) * (p.v > 9.5 ? 1 : 0); p.d = p.L - w.L; } if (this.st === 'ride') { this.tt = (this.tt || 0) - dt; if (this.tt <= 0) { this.tt = .035; T.unshift({ L: w.L + this.d - Math.cos(this.psi) * this.B.len * .3, v: this.v + .03, t: 0, s: .5 + Math.abs(this.steer) * .5 }); if (T.length > this.TN) T.pop(); } }
    for (let i = 0; i < this.TN; i++) { const p = T[i], o = i * 6; if (!p) { this.ta[i * 2] = this.ta[i * 2 + 1] = 0; const l = T[T.length - 1]; if (l && l.p) for (let k = 0; k < 2; k++) this.tp.set([l.p.x, l.p.y, l.p.z], o + k * 3); continue; } p.p ??= V3(); const wd = .05 + p.t * .16; for (let k = 0; k < 2; k++) { w.point(p.L - w.L, clamp(p.v + (k ? wd : -wd), 9, 15.9), p.p); this.tp[o + k * 3] = p.p.x - .035; this.tp[o + k * 3 + 1] = p.p.y + .035; this.tp[o + k * 3 + 2] = p.p.z; this.ta[i * 2 + k] = Math.max(0, 1 - p.t / 2.1) * p.s * (w.stage(p.L - w.L) < 2.9 ? smooth(9.6, 10.6, p.v) : 0); } } this.trail.geometry.attributes.position.needsUpdate = this.trail.geometry.attributes.aA.needsUpdate = true;
  }
  crewUpdate() { const P = this.g.people, t = this.time, cb = this.g.crewBoards, w = this.wave; this.crew.forEach(([x, z, p], i) => { const o = this.co ??= { pos: V3(), y: -.02 }; o.L = (w.z0 - z) / this.dir; o.psi = SEA + Math.sin(p) * .4; this.float(o, x, undefined, this.m); cb.setMatrixAt(i, this.bm.copy(this.m)); const Q = this.sit(this.P2, t + p); P.pose(i + 1, this.m, Q); }); cb.instanceMatrix.needsUpdate = true; P.flush(); }
  surfaceY(x, z) { const w = this.wave, d = (w.z0 - z) / this.dir - w.L; let y = 0; for (let v = 3; v < 15.5; v += .4) { w.point(d, v, this.c); if (Math.abs(this.c.x - x) < .9) y = Math.max(y, this.c.y); } return y; }
  camera(dt) {
    const p = this.pos, w = this.wave, C = this.g.view.cam, H = w.H, D = this.dir, st = this.st, port = C.aspect < 1 ? 1.15 : 1; let bx, by, bz, lx, ly, lz, f = 58;
    if (st === 'paddle') { const k = smooth(this.turnT - .2, this.popT - .3, this.t), o = smooth(0, this.turnT, this.t); bx = p.x - lerp(lerp(4.0, 5.2, o), 6.6, k); by = p.y + lerp(1.75, 1.7, k); bz = p.z + D * lerp(1.7, 6, k); lx = p.x + lerp(8, 1.5, k); ly = p.y + lerp(-.35, .7, k); lz = p.z - D * lerp(.8, 5, k); }
    else if (st === 'wipe') { bx = p.x - 11 - H; by = 3.4 + H * .5; bz = p.z - D * 3; lx = p.x; ly = .8; lz = p.z + D * 1.5; }
    else { const back = (6.4 + H * .5) * port, off = 4.3 + H * .75; bx = p.x - off; by = Math.max(1.5, p.y * .55 + 1.35); bz = p.z + D * back; lx = p.x + .9; ly = p.y * .75 + .55; lz = p.z - D * 5.2; f = 58 + 8 * smooth(this.spot.vc, this.spot.vc * 1.9, this.V) + (st === 'air' ? 3 : 0);
      const k = smooth(.05, .95, this.tube); if (k > 0) { w.point(this.d - 2.7, 13.0, this.c); bx = lerp(bx, this.c.x - .55, k); by = lerp(by, this.c.y + H * .27, k); bz = lerp(bz, this.c.z, k); lx = lerp(lx, p.x - .15, k); ly = lerp(ly, p.y * .5 + H * .28, k); lz = lerp(lz, p.z - D * 6, k); f = lerp(f, 84, k); } }
    if (st !== 'paddle' && this.tube < .3) { const s = this.surfaceY(bx, bz); by = Math.max(by, s + .75); if (s > .8) by += .2; }
    if (this.camSnap) { this.cp.set(bx, by, bz); this.cl.set(lx, ly, lz); this.camSnap = false; } const k = this.tube > .2 ? 9 : 5.5; this.cp.set(damp(this.cp.x, bx, k, dt), damp(this.cp.y, by, 4.5, dt), damp(this.cp.z, bz, k * 2.2, dt)); this.cl.set(damp(this.cl.x, lx, 8, dt), damp(this.cl.y, ly, 6, dt), damp(this.cl.z, lz, 18, dt)); C.position.copy(this.cp); this.g.view.fov(damp(C.fov0 ?? f, f, 4, dt)); C.fov0 = f; C.up.set(0, 1, 0); C.lookAt(this.cl); C.rotateZ(clamp(this.lean, -1, 1) * -.035 * D * (st === 'ride' ? 1 : 0)); this.focus = p; }
  hud(I) { const on = this.st === 'ride' || this.st === 'air'; this.g.ui.surf({ on, speed: this.V * 2.237, score: this.live * (this.burn ? .5 : 1), bal: clamp(this.bal), d: this.d, tubeLen: (.35 + 2.6 * this.wave.hollow) * this.wave.H, dir: this.dir, wave: Math.min(WAVES, this.n + 1), total: this.total() }); this.g.audio.surf({ roar: this.st === 'paddle' ? .2 + .45 * clamp(this.t / this.popT) ** 2 : clamp(1.1 - Math.max(0, this.d) / 34, .25, 1) * this.wave.amp, tube: this.tube, speed: on ? this.V / this.spot.vc : 0, turn: Math.abs(this.steer) }); }
  total() { return [...this.scores].sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0); }
  finishWave() {
    const s = Math.round(this.live * (this.burn ? 50 : 100)) / 100; this.scores.push(s); this.best.push([...new Set(this.tricks)]); this.n++; this.g.audio.sfx('score', s / 10); if (this.n >= WAVES) { this.done = true; this.g.surfDone({ scores: this.scores, total: this.total(), tricks: this.best.flat(), manners: this.manners, spot: this.spotId, board: this.boardId }); } else { this.g.ui.waveScore(s, this.n, WAVES); this.nextWave(); }
  }
  stop() { for (const k in this.boards) this.boards[k].visible = false; this.trail.visible = false; this.g.crewBoards.visible = false; this.pod.hide(); this.g.water.sync(null); }
}
