// Boot, input, and the loop that ties the two games together.
import * as THREE from 'three';
import { View } from './view.js';
import { Env, U } from './env.js';
import { World } from './world.js';
import { Water } from './water.js';
import { People } from './people.js';
import { Fx } from './fx.js';
import { Surf } from './surf.js';
import { Ride } from './ride.js';
import { Look } from './look.js';
import { Cover } from './cover.js';
import { Wildlife, makeBoard } from './props.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { clamp, damp } from './util.js';

class Input {
  constructor(g) {
    this.g = g; this.k = {}; this.x = 0; this.tx = 0; this.edge = {}; const map = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Space: 'jump', ShiftLeft: 'boost', ShiftRight: 'boost', KeyB: 'bell', KeyE: 'bell', KeyX: 'wheel' };
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat && !g.idle) g.running ? g.pause() : g.canResume && g.resume(); return; } if (g.mode === 'cover') { if (!e.repeat && !/^(Tab|Shift|Alt|Control|Meta|F\d)/.test(e.key)) { e.preventDefault(); g.enter(); } return; } if (e.code === 'KeyM' && !e.repeat) return g.nextSong(); const a = map[e.code]; if (!a || g.idle || !g.running) return; e.preventDefault(); if (!e.repeat) this.press(a); });
    addEventListener('keyup', (e) => { const a = map[e.code]; if (a) this.release(a); }); addEventListener('blur', () => { this.k = {}; this.tx = 0; });
    const s = document.getElementById('stick'), nub = s.firstElementChild; let id = null, x0 = 0; s.onpointerdown = (e) => { id = e.pointerId; x0 = e.clientX; s.setPointerCapture(id); }; s.onpointermove = (e) => { if (e.pointerId !== id) return; this.tx = clamp((e.clientX - x0) / 46, -1, 1); if (Math.abs(e.clientX - x0) > 46) x0 = e.clientX - Math.sign(e.clientX - x0) * 46; nub.style.setProperty('--x', this.tx); }; s.onpointerup = s.onpointercancel = () => { id = null; this.tx = 0; nub.style.setProperty('--x', 0); };
  }
  press(a) { this.k[a] = 1; this.edge[a] = 1; } release(a) { this.k[a] = 0; }
  read() {
    const k = this.k, e = this.edge, p = navigator.getGamepads?.()[0], ax = p ? (Math.abs(p.axes[0]) > .15 ? p.axes[0] : 0) : 0, pb = (i) => !!p?.buttons[i]?.pressed, touch = this.g.ui.touch; const pj = pb(0), pl = pb(2);
    const o = { x: clamp((k.right ? 1 : 0) - (k.left ? 1 : 0) + this.tx + ax, -1, 1), up: !!k.up || pb(7) || (touch && (this.g.mode === 'ride' || this.g.surf.st === 'paddle') && !k.down), down: !!k.down || pb(6) || pb(1), jump: !!e.jump || (pj && !this.pj), trick: !!k.jump || pj, boost: !!k.boost || pb(5), wheel: !!k.wheel || pb(3), bell: !!e.bell || (pl && !this.pl) }; this.pj = pj; this.pl = pl; this.edge = {}; return o;
  }
}

class Game {
  constructor() {
    this.view = new View(document.getElementById('c')); const sc = this.view.scene; this.env = new Env(sc, this.view.r); this.world = new World(sc); this.water = new Water(sc); this.people = new People(sc, 56); this.fx = new Fx(sc); this.life = new Wildlife(sc); this.audio = new Audio();
    const b = makeBoard('long').children[0]; this.crewBoards = new THREE.InstancedMesh(b.geometry, b.material, 11); { const c = new THREE.Color(); ['#ffffff', '#ffd9a0', '#bfe3ea', '#ffffff', '#f7b9a4', '#d8f0c8', '#ffffff', '#ffe08a', '#a9d8f0', '#ffffff', '#ffc2ad'].forEach((h, i) => this.crewBoards.setColorAt(i, c.set(h))); } this.crewBoards.frustumCulled = false; this.crewBoards.visible = false; sc.add(this.crewBoards);
    this.isDemo = true; this.mode = 'menu'; this.running = true; this.shk = 0; this.time = 0; this.surf = new Surf(this); this.ride = new Ride(this); this.look = new Look(this); this.cover = new Cover(this); this.ui = new UI(this); this.input = new Input(this); this.last = 0; this.front();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (!this.idle && this.running) this.pause(); this.audio.pause(true); } else if (this.running) this.audio.pause(false); });
  }
  get idle() { return this.mode === 'menu' || this.mode === 'cover'; }
  get cur() { return this[this.kind]; }
  begin(kind) { this.surf.stop(); this.ride.stop(); this.look.stop(); this.fx.clear(); this.audio.quiet(); this.kind = kind; this.running = true; this.shk = 0; for (let i = 0; i < this.people.cap; i++) this.people.hide(i); if (kind === 'surf') { const s = this.ui.save; this.surf.start(s); } else if (kind === 'look') this.look.start(); else { this.seed = this.isDemo ? 77 : (Math.random() * 1e6) | 0; this.ride.start(); } }
  /** The menu background is the real game, played by the bot. */
  demo() { if (this.mode !== 'menu') return; this.isDemo = true; const on = this.audio.on; this.audio.on = false; this.begin(this.ui.tabId); this.audio.on = on; }
  /** The title screen. Its shots are the real game too. */
  front() { this.mode = 'cover'; this.off = 1; this.ui.mode('cover'); this.cover.cut(0); }
  enter() { if (this.mode !== 'cover' || !this.open) return; this.audio.start(); this.audio.pause(false); this.audio.click(); document.body.classList.add('sound'); this.menu(); (this.ui.first ? document.querySelector('#who button') : document.getElementById('goSurf')).focus({ preventScroll: true }); }
  /** Draw every cover shot once behind the still picture, so that the cuts are smooth later. */
  async ready() { const rest = () => new Promise((r) => setTimeout(r, 30)); if (!this.cover.still) for (const i of [1, 2]) { this.cover.cut(i); this.draw(0); await rest(); } this.cover.cut(0); this.draw(0); await rest(); this.open = true; this.last = performance.now(); document.body.classList.remove('loading'); this.ui.cover(); }
  menu() { this.mode = 'menu'; this.canResume = false; this.audio.pause(false); this.audio.quiet(); this.ui.mode('menu'); this.ui.sync(); this.demo(); }
  play(kind) { this.audio.start(); this.audio.pause(false); this.audio.click(); if (kind === 'ride') this.audio.rewind(); this.mode = kind; this.isDemo = false; this.canResume = true; this.ui.mode(kind); this.input.edge = {}; this.input.k = {}; this.begin(kind); document.getElementById('c').focus(); }
  pause() { if (!this.running || this.idle) return; this.running = false; this.audio.pause(true); this.ui.paused(); }
  resume() { this.running = true; this.audio.pause(false); this.ui.closeSheet(); this.input.edge = {}; }
  nextSong() { this.audio.start(); this.audio.next(); const l = this.audio.label; if (this.mode !== 'menu') this.ui.hint(`Now playing: ${l.name}`, 1.8); }
  shake(k) { if (!this.isDemo) this.shk = Math.min(1, this.shk + k); }
  surfDone(r) { if (this.isDemo) return this.demo(); this.finishSoon(() => this.ui.surfResult(r), 500); }
  rideDone(r) { if (this.isDemo) return; this.finishSoon(() => this.ui.rideResult(r), 2300); }
  finishSoon(f, ms) { this.canResume = false; const m = this.mode; setTimeout(() => { if (this.mode === m && this.cur.done) f(); }, ms); }
  bot(dt) { if (this.kind === 'look') return null; // plays the menu background, and the automated tests
    if (this.kind === 'surf') { const s = this.surf, t = s.time, o = { x: 0, up: true, down: false, jump: false, trick: false, boost: false, bell: false }; if (s.st === 'paddle') o.jump = s.t > s.popT - .02 && !s.yield; else { const near = s.d < 8, w = Math.sin(t * (s.B.air ? 2.5 : 1.7)); let up = w > .15 ? 1 : w < -.25 ? -1 : 0; if (s.v < 10.6 && s.psi > .1 && s.V < s.spot.vc) up = -1; if (s.spotId === 'pier' && Math.abs(s.pos.z + 900) < 16) up = clamp((s.v - 12.1) * 1.2 - s.psi * 1.6, -1, 1); o.up = near; o.down = s.d > 17; if (!this.botTube && s.d < 4.5) up = clamp((s.v - 12.2) * .8 - s.psi * 1.4, -1, 1); if (this.botTube && s.d < 9) { up = clamp((s.v - 12.4) - s.psi * 2, -1, 1); o.up = s.d < -.8 * s.wave.H; o.down = s.d > -.3; } const f = s.foes.find((f) => !f.hit && f.rel < 1 && f.v < 16.1 && f.L - s.wave.L - s.d > -1 && f.L - s.wave.L - s.d < 15 && Math.abs(f.v - s.v) < 3.4); if (f && f.kind !== 'rival') { const w = f.v > 13.4 ? 11.2 : f.v > 11.5 ? 14.6 : 13.6; up = clamp((s.v - w) * 1.1 - s.psi * 1.5, -1, 1); } o.x = up * s.dir; if (s.st === 'air') { const a = s.air, p = s.airs % 4; o.x = (p === 1 || p === 3) && Math.abs(a.spin) < 5.5 ? s.dir : 0; o.down = p !== 3 && a.t > .15 && a.vy > -3; o.up = false; o.jump = (p === 2 || p === 3) && a.t > .1; } else if (!f && !this.botTube && s.d > 5 && s.d < 15 && s.popped > 3 && s.airCd < -4.5) o.jump = o.trick = true; } return o; }
    const r = this.ride, o = { x: 0, up: true, down: false, jump: false, trick: false, boost: r.bat > .5 && this.botFast, bell: false }; let best = 0, bs = -1e9; const hw = .8 * 3.1; for (let i = -6; i <= 6; i++) { const x = i / 6 * hw; let c = -Math.abs(x - r.x) * .5 - Math.abs(x - .9) * .25; for (const n of r.N) { const d = n.s - r.s; if (d < -1 || d > 34) continue; const tt = d / Math.max(2, r.V - n.v), nx = n.x + (n.cv ? n.cv * tt * 1.1 : 0), g = Math.abs(nx - x) - n.r - .42; if (g < .5) c -= (.5 - g) * 22 * (1.25 - d / 34) + 2; } for (const it of r.items) if (!it.got && it.k !== 'ramp' && it.s > r.s && it.s < r.s + 14 && Math.abs(it.x - x) < .4) c += 1; if (c > bs) { bs = c; best = x; } } o.x = clamp((best - r.x) * 1.5, -1, 1); o.jump = r.N.some((n) => n.hop && !n.gone && n.s - r.s < 3.6 && n.s > r.s && Math.abs(n.x - r.x) < .6); if (bs < -9 && r.V > 4) o.down = true; o.wheel = !o.down && r.time % 11 > 5 && r.tilt < (r.tiltV > 0 ? .85 : .6); return o;
  }
  step(dt) { if (this.mode === 'cover') { this.cover.step(dt); U.uTime.value = this.time; return; } // one frame of simulation, in slices no longer than 1/60 s
    const I = this.isDemo || this.auto ? null : this.input.read(); const n = Math.max(1, Math.ceil(dt / (1 / 60) - .01)), h = dt / n; const on = this.audio.on; if (this.isDemo) this.audio.on = false; for (let i = 0; i < n; i++) { const J = I || this.bot(h); if (i && I) J.jump = J.bell = false; if (this.isDemo && this.cur.st === 'done') break; this.cur.update(h, J); this.fx.update(h); this.time += h; } if (this.isDemo) this.audio.on = on; if (this.isDemo && this.kind === 'ride' && (this.ride.s > 3300 || this.ride.done)) this.demo(); U.uTime.value = this.time;
  }
  draw(dt) {
    const C = this.view.cam, f = this.cur.focus; if (this.shk > .01) { const a = this.shk * .09, t = this.time * 40; C.position.x += Math.sin(t) * a; C.position.y += Math.cos(t * 1.3) * a; C.rotateZ(Math.sin(t * .9) * a * .3); this.shk = damp(this.shk, 0, 5, dt); }
    const w = this.view.w, h = this.view.h, s = this.off = damp(this.off ?? 1, this.mode === 'menu' ? 1 : 0, 4, dt || .016); if (this.mode === 'cover') { if (w > h * 1.1) C.setViewOffset(w, h, -w * .13, h * .02, w, h); else C.setViewOffset(w, h, 0, h * .02, w, h); } else if (s > .002) { if (w > 700) C.setViewOffset(w, h, -w * .17 * s, 0, w, h); else C.setViewOffset(w, h, 0, h * .24 * s, w, h); } else if (C.view) C.clearViewOffset(); C.updateMatrixWorld();
    if (f) this.env.follow(f.x, this.kind === 'surf' ? 0 : 2, f.z - (this.kind === 'ride' ? 16 : 0), C); this.world.update(this.time, C.position.z); if (this.kind === 'surf' && this.surf.spot) this.life.update(this.time, this.surf.wave.z0, this.surf.wave.x + 21, 1); else this.life.update(this.time, C.position.z); this.fx.m.uniforms.uPx.value = this.view.px; this.view.grade.uniforms.uWet.value = damp(this.view.grade.uniforms.uWet.value, this.kind === 'surf' && this.surf.st === 'wipe' && this.surf.wipeT > .35 && this.surf.wipeT < 1.5 ? .9 : 0, 6, dt || .016); this.ui.update(dt); this.view.render(this.env.exposure, this.time);
  }
  loop(t) { requestAnimationFrame((x) => this.loop(x)); const dt = Math.min(.1, (t - this.last) / 1000 || 0); this.view.govern((t - this.last) / 1000 || 0); this.last = t; if (this.running) this.step(dt); this.draw(this.running ? dt : 0); }
}

const font = Promise.race([document.fonts?.load('700 100px "Barlow Condensed"') ?? 0, new Promise((r) => setTimeout(r, 1800))]).catch(() => { });
font.then(() => { try { const g = window.game = new Game(); const test = location.hash === '#test'; if (test) { g.view.auto = false; } g.ready().then(() => { window.ready = true; if (!test) g.loop(performance.now()); }); } catch (e) { console.error(e); const b = document.getElementById('goPlay'); b.className = 'bad'; b.firstChild.textContent = 'This game needs WebGL 2. Try another browser, or turn on hardware acceleration.'; } });
