// The jukebox, plus every other sound: the sea, the motor and the effects are synthesised here.
// The songs were written for this game and rendered to music/*.mp3 from code. No samples or recordings are used.
import { clamp } from './util.js';

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const TUNES = [
  { id: 'southbay', name: 'South Bay Bounce', tag: 'West Coast funk' },
  { id: 'disco', name: 'Strand Disco', tag: 'Disco house' },
  { id: 'reverb', name: 'Pier Break', tag: 'Surf rock' },
  { id: 'neon', name: 'Neon Sunset', tag: 'Synthwave' },
  { id: 'island', name: 'Island Time', tag: 'Reggae' },
  { id: 'lowtide', name: 'Low Tide', tag: 'Lo-fi beats' },
];

export class Audio {
  constructor() { this.on = false; this.vol = { music: .8, sfx: .9 }; this.throttle = {}; this.all = [...TUNES]; this.queue = []; this.now = null; this.buf = new Map(); this.turn = 0; this.onsong = () => { }; }
  /** Must be called from a click or key press. */
  start() {
    if (this.on) { this.c.resume(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.c = new AC({ latencyHint: 'interactive' }); this.on = true; const lim = c.createDynamicsCompressor(); lim.threshold.value = -5; lim.ratio.value = 14; lim.attack.value = .002; lim.release.value = .12; lim.connect(c.destination); this.master = c.createGain(); this.master.gain.value = .66; this.master.connect(lim); this.mg = c.createGain(); this.mg.connect(this.master); this.sg = c.createGain(); this.sg.connect(this.master); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.lp.connect(this.mg); this.setVol(); if (!this.now) this.play(this.order[0]);
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = this.long ??= this.longNoise(); s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.sg); s.start(0, Math.random() * 3); return { b, g: g.gain, f: b.frequency }; };
    this.sea = loop('lowpass', 520, .3); this.wash = loop('bandpass', 1500, .4); this.roar = loop('lowpass', 300, .5); this.hiss = loop('highpass', 2600, .4); this.wind = loop('bandpass', 700, .6); this.motor = [1, 2.01, 3.98].map((k, i) => { const o = c.createOscillator(); o.type = i ? 'triangle' : 'sawtooth'; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; const g = c.createGain(); g.gain.value = 0; o.connect(f).connect(g).connect(this.sg); o.start(); return { o, g: g.gain, k, a: [.026, .02, .012][i] }; });
    this.timer = setInterval(() => { if (c.state !== 'running') return; this.sea.g.setTargetAtTime(.10 + .05 * Math.sin(c.currentTime * .5), c.currentTime, .4); this.wash.g.setTargetAtTime(.022 + .028 * Math.max(0, Math.sin(c.currentTime * .5 - .8)) ** 2, c.currentTime, .4); }, 50);
  }
  longNoise() { const c = this.c, n = c.sampleRate * 4, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let p = 0; for (let i = 0; i < n; i++) { p = .86 * p + .5 * (Math.random() * 2 - 1); d[i] = p; } return b; }
  mute(m) { this.muted = m; this.setVol(); }
  setVol() { if (!this.on) return; const k = this.muted ? 0 : 1; this.mg.gain.setTargetAtTime(k * this.vol.music * 1.1, this.c.currentTime, .05); this.sg.gain.setTargetAtTime(k * this.vol.sfx, this.c.currentTime, .05); }
  // ---------- songs ----------
  /** What plays, in order: the songs you picked, or all of them if you picked none. */
  get order() { const q = this.queue.map((id) => this.all.find((t) => t.id === id)).filter(Boolean); return q.length ? q : this.all; }
  get label() { return this.now || this.order[0]; }
  /** Add or remove a song from your list. Adding one also plays it. */
  pick(id) { this.start(); const i = this.queue.indexOf(id); if (i >= 0) { this.queue.splice(i, 1); if (this.now?.id === id) this.play(this.order[0]); } else { this.queue.push(id); this.play(this.all.find((t) => t.id === id)); } }
  next() { const o = this.order, i = o.indexOf(this.now); return this.play(o[(i + 1) % o.length]); }
  /** Start the list from the top. */
  rewind() { if (this.now !== this.order[0]) this.play(this.order[0]); }
  async fetchSong(t) {
    if (!this.buf.has(t.id)) this.buf.set(t.id, (async () => { const raw = t.file ? await t.file.arrayBuffer() : await (await fetch(`music/${t.id}.mp3`)).arrayBuffer(); return this.c.decodeAudioData(raw); })());
    try { return await this.buf.get(t.id); } catch (e) { this.buf.delete(t.id); throw e; }
  }
  async play(t) {
    if (!this.on) { this.now = t; return t; } const turn = ++this.turn, c = this.c; this.now = t; this.onsong(); this.fade();
    let b; try { b = await this.fetchSong(t); } catch { if (turn !== this.turn) return t; if (t.file) { this.all = this.all.filter((x) => x !== t); this.queue = this.queue.filter((x) => x !== t.id); this.play(this.order[0]); } else setTimeout(() => turn === this.turn && this.play(t), 4000); return t; }
    if (turn !== this.turn) return t; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.setValueAtTime(.0001, c.currentTime); g.gain.linearRampToValueAtTime(t.file ? .8 : 1, c.currentTime + .06); s.connect(g).connect(this.lp); s.onended = () => { if (turn === this.turn) this.next(); }; s.start(); this.src = s; this.sgain = g; this.onsong();
    // decoded songs are large, so keep only this one and the next
    const o = this.order, n = o[(o.indexOf(t) + 1) % o.length]; for (const k of [...this.buf.keys()]) if (k !== t.id && k !== n.id) this.buf.delete(k); setTimeout(() => { if (turn === this.turn && this.on) this.fetchSong(n).catch(() => { }); }, 3000); return t;
  }
  fade() { if (!this.src) return; const t = this.c.currentTime, s = this.src; this.sgain.gain.cancelScheduledValues(t); this.sgain.gain.setTargetAtTime(.0001, t, .06); s.stop(t + .4); this.src = null; }
  load(files) { const list = [...files]; if (!list.length) return; this.start(); const add = list.map((file, i) => ({ id: 'own' + Date.now() + i, file, name: file.name.replace(/\.[^.]+$/, '').slice(0, 30), tag: 'Your music' })); this.all.push(...add); this.queue.push(...add.map((t) => t.id)); this.play(add[0]); }
  pause(p) { if (!this.on) return; p ? this.c.suspend() : this.c.resume(); }
  to(p, v, k = .08) { p.setTargetAtTime(v, this.c.currentTime, k); }
  quiet() { if (!this.on) return; for (const m of this.motor) this.to(m.g, 0); for (const l of [this.roar, this.hiss, this.wind]) this.to(l.g, 0, .3); this.to(this.lp.frequency, 20000, .2); if (this.src) this.to(this.src.playbackRate, 1, .1); }
  surf(o) { if (!this.on) return; this.to(this.roar.g, .19 * o.roar + .22 * o.tube, .15); this.to(this.roar.f, 260 + 500 * o.roar - 200 * o.tube, .15); this.to(this.hiss.g, .02 * o.speed + .07 * o.turn * o.speed + .04 * o.tube, .06); this.to(this.wind.g, .03 * o.speed, .1); this.to(this.lp.frequency, o.tube > .3 ? 650 : 20000, .18); }
  ride(o) { if (!this.on) return; const v = clamp(o.v / 17); for (const m of this.motor) { this.to(m.o.frequency, (62 + v * 150 + (o.air ? 30 : 0)) * m.k, .06); this.to(m.g, o.crash ? 0 : m.a * (.25 + v * (o.boost ? 1.5 : .8)), .08); } this.to(this.wind.g, .1 * v * v, .1); this.to(this.wind.f, 450 + 900 * v, .1); this.to(this.hiss.g, o.air || o.crash ? 0 : .018 * v, .05); this.to(this.lp.frequency, o.crash ? 700 : 20000, .1); if (this.src) this.to(this.src.playbackRate, o.crash ? .72 : 1, o.crash ? .18 : .3); }   // a crash drags the record
  blip(f, f2, dur, vol, type = 'sine', at = 0) { const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(g).connect(this.sg); o.start(t); o.stop(t + dur + .02); }
  burst(f, q, dur, vol, type = 'bandpass', f2 = f, a = .005) { const c = this.c, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.long; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(.0005, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.exponentialRampToValueAtTime(.0005, t + dur); s.connect(b).connect(g).connect(this.sg); s.start(t, Math.random() * 2); s.stop(t + dur + .02); }
  click() { if (this.on) this.burst(3200, 2, .05, .25); }
  sfx(n, k = .5) {
    if (!this.on) return; const now = this.c.currentTime; if (now - (this.throttle[n] ?? -1) < .05) return; this.throttle[n] = now; const vary = 1 + (Math.random() - .5) * .1, B = (...a) => this.burst(...a), P = (...a) => this.blip(...a);
    switch (n) {
      case 'pop': B(900, .8, .35, .6, 'bandpass', 300); P(220, 440, .16, .14, 'triangle'); break; case 'snap': B(1800 * vary, .6, .5, .35 + .5 * k, 'bandpass', 700); B(4500, .7, .7, .2 + .3 * k, 'highpass', 3000, .03); break;
      case 'trick': [0, 4, 7, 12].slice(0, 2 + Math.round(k * 2)).forEach((s, i) => P(mtof(76 + s), mtof(76 + s), .22, .10, 'triangle', i * .06)); break; case 'wipe': B(700, .4, 1.5, 1.1, 'lowpass', 160); B(2500, .5, 1.1, .5, 'bandpass', 500, .02); break; case 'splash': B(1400, .5, .7, .5 * k + .2, 'bandpass', 400); break;
      case 'dolphin': for (let i = 0; i < 5; i++) P(2600 + Math.random() * 1200, 4200 + Math.random() * 1800, .09 + Math.random() * .12, .022, 'sine', i * .13 + Math.random() * .05); break; case 'tube': B(300, .5, 1.2, .6, 'lowpass', 900, .3); break; case 'spit': B(3000, .5, .9, .7, 'bandpass', 900, .04); break; case 'cheer': for (let i = 0; i < 9; i++) P(500 + Math.random() * 500, 700 + Math.random() * 600, .5 + Math.random() * .4, .035, 'sawtooth', Math.random() * .25); B(1700, .5, 1.6, .35, 'bandpass', 1300, .2); [0, 4, 7, 12, 16].forEach((s, i) => P(mtof(72 + s), mtof(72 + s), .4, .10, 'triangle', i * .09)); break;
      case 'score': for (let i = 0; i < 3 + k * 5; i++) P(mtof(69 + [0, 2, 4, 7, 9, 12, 14, 16][i]), mtof(69 + [0, 2, 4, 7, 9, 12, 14, 16][i]), .25, .1, 'triangle', i * .07); break; case 'bell': for (const at of [0, .13]) { P(2350, 2340, .9, .16, 'sine', at); P(5170, 5150, .4, .06, 'sine', at); } break; case 'hop': P(160, 330, .16, .2, 'triangle'); B(600, 1, .14, .3); break; case 'land': P(130, 55, .16, .5 * k + .15); B(500, .8, .14, .4 * k + .1); break;
      case 'whoosh': B(500, 1.2, .32, .4, 'bandpass', 1900, .1); break; case 'crash': P(170, 45, .3, .7); B(900, .5, .5, .9, 'bandpass', 300); for (let i = 0; i < 4; i++) P(1700 + Math.random() * 1500, 1500, .14, .09, 'square', .08 + i * .09); break; case 'disc': { const s = [0, 2, 4, 7, 9, 12, 14, 16][k % 8]; P(mtof(81 + s), mtof(81 + s), .16, .10, 'triangle'); P(mtof(93 + s), mtof(93 + s), .1, .04); break; } case 'cell': P(330, 880, .28, .16, 'triangle'); break; case 'up': P(mtof(67 + k), mtof(79 + k), .22, .13, 'square'); break;
    }
  }
}
