// Renderer, bloom, final grade, and a governor that trades resolution for frame rate.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { clamp, lerp } from './util.js';

const Grade = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uSpeed: { value: 0 }, uWet: { value: 0 }, uAsp: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uSpeed, uWet, uAsp; varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uT) * 43758.5453); }
  void main(){ vec2 q = vUv - 0.5; float r2 = dot(q, q); vec2 uv = vUv;
    if (uWet > 0.01) { uv += 0.012 * uWet * vec2(sin(vUv.y * 23.0 + uT * 5.0), cos(vUv.x * 19.0 + uT * 4.0)); }
    vec3 c = texture2D(tDiffuse, uv).rgb;
    if (uSpeed > 0.01) { vec3 s = c; for (int i = 1; i < 6; i++) s += texture2D(tDiffuse, uv - q * float(i) * 0.011 * uSpeed * r2 * 4.0).rgb; c = s / 6.0; }
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.10); c = mix(c, c * vec3(0.93, 1.0, 1.05), smoothstep(0.35, 0.0, l) * 0.6); c = mix(c, c * vec3(1.03, 1.0, 0.95), smoothstep(0.5, 1.0, l));
    c *= 1.0 - r2 * 0.55; c = mix(c, c * vec3(0.55, 0.85, 0.92) + vec3(0.0, 0.03, 0.04), uWet * 0.8);
    c += (h(vUv) - 0.5) * 0.014; gl_FragColor = vec4(c, 1.0); }`,
};

// One invalid pixel (NaN or infinity) would be smeared across the screen by the bloom blur. Test the bits, since compilers may optimise isnan away.
const CLEAN = 'vec3 clean(vec3 c){ uvec3 b = floatBitsToUint(c) & 0x7f800000u; return any(equal(b, uvec3(0x7f800000u))) ? vec3(0.0) : clamp(c, 0.0, 64.0); }\n';

export class View {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(58, 1, .12, 16000);
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt); this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .32, .75, 1.05); this.composer.addPass(this.bloom);
    const hp = this.bloom.materialHighPassFilter, src = hp.fragmentShader; hp.fragmentShader = src.replace('void main()', CLEAN + 'void main()').replace(/(vec4 texel = texture2D\(\s*tDiffuse,\s*vUv\s*\);)/, '$1 texel.rgb = clean(texel.rgb);'); if (!hp.fragmentShader.includes('clean(texel')) console.warn('bloom guard not applied');
    this.composer.addPass(new OutputPass()); this.grade = new ShaderPass(Grade); this.composer.addPass(this.grade);
    this.max = Math.min(devicePixelRatio || 1, 1.75); this.q = Math.min(this.max, 1.5); this.acc = 0; this.n = 0; this.auto = true;
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth || 1, h = innerHeight || 1; this.w = w; this.h = h; this.r.setPixelRatio(this.q); this.r.setSize(w, h, false); this.composer.setPixelRatio(this.q); this.composer.setSize(w, h);
    this.bloom.resolution?.set(w / 2, h / 2); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  /** On tall phones widen the lens so the action still fits. */
  fov(f) { const a = this.cam.aspect; const v = a < 1.2 ? Math.min(86, f * lerp(1.32, 1, clamp((a - .5) / .7))) : f; if (Math.abs(v - this.cam.fov) > .01) { this.cam.fov = v; this.cam.updateProjectionMatrix(); } }
  get px() { return this.h * this.q / (2 * Math.tan(this.cam.fov * Math.PI / 360)); }
  /** Lower the resolution when frames run long; climb back when they don't. A 60 Hz screen never reports under 16.7 ms,
   *  so climbing is a trial: if it costs frames, it is undone and the next trial waits twice as long. */
  setQ(q) { this.q = q; this.bloom.enabled = q >= .8 || q >= this.max; this.resize(); }
  govern(dt) {
    if (!this.auto || dt > .25 || document.hidden) return; this.acc += dt; if (++this.n < 50) return; const ms = this.acc / this.n * 1000; this.acc = this.n = 0;
    this.wait ??= 3; this.cool = Math.max(0, (this.cool ?? 2) - 1);
    if (ms > 21) {
      if (this.trial) { this.wait = Math.min(60, this.wait * 2); this.cool = this.wait; this.setQ(this.trial); this.trial = 0; return; }
      if (this.held) { if (!this.cool) this.held = false; return; }
      if (this.q <= .55) return;
      // Three cuts with no gain: something else sets the pace (a 30 Hz power saver, say), so give the pixels back.
      if (!this.drops) { this.drops = 0; this.from = { q: this.q, ms }; }
      else if (this.drops >= 3 && ms > this.from.ms * .93) { this.setQ(this.from.q); this.drops = 0; this.held = true; this.cool = 40; return; }
      this.drops++; this.cool = this.wait; this.setQ(Math.max(.55, this.q * .84));
    } else {
      this.drops = 0; this.trial = 0;
      if (ms < 17.8 && this.q < this.max && !this.cool) { this.trial = this.q; this.cool = this.wait; this.setQ(Math.min(this.max, this.q * 1.12)); }
    }
  }
  render(exposure, t) { this.r.toneMappingExposure = exposure; this.grade.uniforms.uT.value = t % 10; this.composer.render(); }
}
