// The ocean, and the wave you ride.
// The wave is a table of hand-drawn cross-sections, from open swell to barrel to whitewater. The GPU draws
// from that table and the surfer's physics reads the same numbers, so the board always sits on the water you see.
import * as THREE from 'three';
import { U, SKY_GLSL } from './env.js';
import { clamp, lerp, smooth, COAST } from './util.js';

// Each row lists [towards shore, height] in units of wave height. Column n is the same bit of water in every row.
// 0-4 back of the wave, 5-6 crest, 7-9 lip, 10-13 face, 14 trough, 15-16 flat water in front.
const back = (a, b, c, d) => [[-8, 0], [-5.5, a], [-3.6, b], [-2.2, c], [-1.15, d]];
const front = [[4.4, -.03], [8, 0]];
const STAGES = [
  /* swell  */ [...back(.02, .12, .34, .54), [-.5, .615], [-.25, .625], [0, .62], [.15, .605], [.35, .575], [.75, .47], [1.25, .32], [1.8, .15], [2.4, .03], [3.2, -.03], [5, -.02], [8, 0]],
  /* steep  */ [...back(.03, .16, .42, .78), [-.55, .95], [-.3, .99], [-.12, 1], [0, .985], [.1, .94], [.2, .86], [.4, .62], [.64, .36], [1, .12], [1.85, -.06], ...front],
  /* feather*/ [...back(.03, .16, .42, .79), [-.5, .96], [-.15, 1.03], [.16, 1.05], [.37, .97], [.28, .91], [.2, .8], [.22, .56], [.36, .3], [.72, .06], [1.6, -.1], ...front],
  /* barrel */ [...back(.03, .15, .40, .76), [-.5, .93], [-.05, 1.04], [.62, 1.0], [1.36, .5], [1.08, .66], [.42, .86], [.02, .6], [.08, .27], [.5, 0], [1.6, -.1], ...front],
  /* close  */ [...back(.03, .14, .36, .68), [-.5, .85], [-.05, .95], [.85, .86], [1.8, .02], [1.5, .34], [.75, .72], [.2, .52], [.24, .22], [.72, -.01], [2.1, -.08], ...front],
  /* foam   */ [...back(.02, .10, .24, .42), [-.5, .52], [0, .6], [.5, .66], [.95, .62], [1.25, .53], [1.5, .42], [1.72, .3], [1.92, .19], [2.15, .08], [2.7, -.01], [4.4, -.01], [8, 0]],
  /* spent  */ [...back(.01, .04, .09, .16), [-.5, .2], [0, .24], [.5, .28], [.95, .29], [1.25, .27], [1.5, .23], [1.75, .17], [2, .1], [2.3, .04], [2.9, 0], [4.6, 0], [8, 0]],
];
const NP = 17, SUB = 8, COLS = (NP - 1) * SUB + 1, PER = 10, ROWS = (STAGES.length - 1) * PER + 1;
export const VMAX = NP - 1;
const table = new Float32Array(COLS * ROWS * 4);
{
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const at = (st, i, k) => STAGES[st][clamp(i, 0, NP - 1)][k];
  for (let r = 0; r < ROWS; r++) {
    const st = Math.min(STAGES.length - 2, Math.floor(r / PER)), f = smooth(-.15, 1.15, r / PER - st);
    const g = (f - smooth(-.15, 1.15, 0)) / (smooth(-.15, 1.15, 1) - smooth(-.15, 1.15, 0));
    for (let c = 0; c < COLS; c++) {
      const i = Math.min(NP - 2, Math.floor(c / SUB)), t = c / SUB - i, o = (r * COLS + c) * 4;
      for (let k = 0; k < 2; k++) {
        const v = (s) => cr(at(s, i - 1, k), at(s, i, k), at(s, i + 1, k), at(s, i + 2, k), t);
        table[o + k] = lerp(v(st), v(st + 1), g);
      }
    }
  }
  // channel 2: how far along the water surface this column is, so foam and ripples stream up the face
  const ref = 2 * PER; let arc = 0; const A = [0];
  for (let c = 1; c < COLS; c++) { const a = (ref * COLS + c) * 4, b = a - 4; arc += Math.hypot(table[a] - table[b], table[a + 1] - table[b + 1]); A.push(arc); }
  const mid = A[6 * SUB];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) table[(r * COLS + c) * 4 + 2] = A[c] - mid;
}
const half = new Uint16Array(table.length); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(table[i]);
const waveTex = new THREE.DataTexture(half, COLS, ROWS, THREE.RGBAFormat, THREE.HalfFloatType);
waveTex.minFilter = waveTex.magFilter = THREE.LinearFilter; waveTex.needsUpdate = true;

/** Which cross-section we are in, d metres ahead of the breaking point. */
function stageAt(d, H, hollow) {
  const e = d / H, b = -.35 - 2.6 * hollow;
  if (e > 5) return lerp(1, 0, clamp((e - 5) / 11));
  if (e > 1.6) return lerp(2, 1, (e - 1.6) / 3.4);
  if (e > 0) return lerp(3, 2, e / 1.6);
  if (e > b) return lerp(3.35, 3, (e - b) / -b);
  if (e > b - 1) return lerp(4, 3.35, e - b + 1);
  if (e > b - 3) return lerp(5, 4, (e - b + 3) / 2);
  return lerp(6, 5, clamp((e - b + 26) / 23));
}

export const AHEAD = 120, BEHIND = 105;
export class Wave {
  constructor() { this.x = 300; this.L = 0; this.H = 2; this.hollow = .5; this.cap = 0; this.dir = 1; this.z0 = 0; this.amp = 1; }
  stage(d) { return Math.min(stageAt(d, this.H, this.hollow), this.cap); }
  fade(d) { return this.amp * smooth(AHEAD, AHEAD - 70, d) * smooth(-BEHIND, -BEHIND + 45, d); }
  /** Front-most column whose water is at world x, d metres ahead of the curl. 16 = flat water in front of the wave, 0 = behind it. */
  columnAt(d, x) {
    let px = this.point(d, 16, this.tmp ??= new THREE.Vector3()).x; if (x <= px) return 16;
    for (let v = 15.75; v > 0; v -= .25) { const q = this.point(d, v, this.tmp).x; if (q >= x) return v + .25 * (1 - (x - px) / Math.max(1e-4, q - px)); px = q; } return 0;
  }
  zAt(L) { return this.z0 - this.dir * L; }
  /** World point on the water at d metres ahead of the curl, column v. */
  point(d, v, out) {
    const r = clamp(this.stage(d) * PER, 0, ROWS - 1.001), c = clamp(v * SUB, 0, COLS - 1.001), r0 = r | 0, c0 = c | 0, fr = r - r0, fc = c - c0;
    const g = (R, K, k) => table[(R * COLS + K) * 4 + k], m = (k) => lerp(lerp(g(r0, c0, k), g(r0, c0 + 1, k), fc), lerp(g(r0 + 1, c0, k), g(r0 + 1, c0 + 1, k), fc), fr);
    return out.set(this.x - m(0) * this.H, m(1) * this.H * this.fade(d), this.zAt(this.L + d));
  }
}

/** Open-ocean height, the same sum the vertex shader does. rect = [x0, x1, z0, z1] of the riding wave, where it fades to flat. */
export function oceanY(x, z, t, chop = 1, rect) {
  const st = (a, b, v) => smooth(0, 1, (v - a) / (b - a)), a = lerp(.3, 1.05, st(300, 150, x)) * st(92, 150, x), along = .6 + .4 * Math.sin(z * .021 + 2 * Math.sin(z * .006));
  const ph = (x + 5.6 * t + 9 * Math.sin(z * .011) + 4 * Math.sin(z * .037 + 1)) / 52 * 6.2832, c = Math.max(0, .5 + .5 * Math.cos(ph));
  const y = a * along * chop * (Math.pow(c, lerp(1.5, 5, st(260, 140, x))) - .18) + .1 * Math.sin(t * .62 + z * .02) * st(130, 98, x) + .1 * Math.sin(x * .16 + z * .11 + t * .9);
  if (!rect) return y; const qx = Math.max(rect.x - x, x - rect.y, 0), qz = Math.max(rect.z - z, z - rect.w, 0); return y * st(0, 22, Math.hypot(qx, qz));
}

const SAND = /* glsl */`
float sandY(vec2 p){ float x = p.x, s = -p.y; float t = clamp((x - 20.0) / 75.0, 0.0, 1.0);
  float y = x < 95.0 ? 2.0 - 2.0 * pow(t, 1.5) : -0.04 * (x - 95.0);
  return mix(y, -3.0, smoothstep(2990.0, 3020.0, s) * smoothstep(8.0, 11.0, x)); }`;

const WATER_FRAG = SKY_GLSL + SAND + /* glsl */`
uniform vec3 uDeep, uShallow; uniform vec4 uRect; uniform float uWaveOn;
varying vec3 vW; varying vec3 vN; varying vec2 vRest; varying float vFoam; varying float vThin; varying float vLace;
#ifdef WAVE
varying float vIn; varying vec2 vCol;
#endif
void main(){
  #ifndef WAVE
  if (uWaveOn > 0.5 && vW.x > uRect.x && vW.x < uRect.y && vW.z > uRect.z && vW.z < uRect.w) discard;
  #endif
  #ifdef WAVE
  // the falling edge of the lip breaks into fingers instead of ending in a clean line
  if (vCol.y > 2.15 && vCol.y < 4.9) { float fing = texture2D(uNoise, vec2(vW.z * 0.19, uTime * 0.05)).b * 0.6 + texture2D(uNoise, vec2(vW.z * 0.83, 0.3 + uTime * 0.11)).b * 0.6 - 0.18;
    if (abs(vCol.x - 8.05) < fing * 1.25 * smoothstep(2.15, 2.9, vCol.y) * smoothstep(4.9, 4.3, vCol.y)) discard; }
  #endif
  vec3 toP = vW - cameraPosition; float dist = length(toP); vec3 V = -toP / max(dist, 1e-4);
  float t = uTime; vec2 p = vRest;
  // three ripple scales, each fading out before it would shimmer
  vec2 a = p * vec2(1.0, 0.55);          // wind chop runs in short ridges across the swell
  vec2 n1 = texture2D(uNoise, a * 0.034 + vec2(t * 0.006, t * 0.004)).rg - 0.5;
  vec2 n2 = texture2D(uNoise, a * 0.127 + vec2(-t * 0.013, t * 0.017)).rg - 0.5;
  vec2 n3 = texture2D(uNoise, a.yx * 0.47 + vec2(t * 0.045, -t * 0.03)).rg - 0.5;
  float near = exp(-dist * 0.012), mid = exp(-dist * 0.0022);
  vec2 rip = n1 * 0.30 + n2 * 0.30 * mid + n3 * 0.26 * near;
  #ifdef WAVE
  rip *= mix(1.0, 0.42, vThin);
  #endif
  vec3 N = normalize(dot(vN, vN) > 1e-8 ? vN : vec3(0.0, 1.0, 0.0)); vec3 T = normalize(cross(vec3(0.0, 0.0, 1.0), N) + 1e-4); vec3 B = cross(N, T);
  N = normalize(N + T * rip.x * 0.8 + B * rip.y * 0.8);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  F = mix(F, min(F, 0.62), 1.0 - mid * 0.6);
  vec3 R = reflect(-V, N); R.y = abs(R.y) * 0.96 + 0.03;
  vec3 refl = skyColor(R);
  float sunUp = smoothstep(-0.03, 0.05, uSunDir.y);
  float rs = clamp(dot(normalize(R), uSunDir), 0.0, 1.0);
  vec3 glit = uSunCol * sunUp * (pow(rs, 420.0) * 14.0 * (0.4 + near) + pow(rs, 60.0) * 0.75);
  // colour of the water body
  float depth = max(vW.y - sandY(vW.xz), 0.0);
  float amb = 0.32 + 0.4 * dot(uHorizon, vec3(0.333));
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 body = mix(uShallow, uDeep, smoothstep(0.2, 5.5, depth + 1.2 * n1.x));
  body *= amb * (0.55 + 0.45 * N.y) + uSunCol * ndl * 0.22 * sunUp;
  // light coming through the thin top of a wave, strongest looking into the sun
  vec3 toSun = normalize(vec3(uSunDir.x, 0.12, uSunDir.z)); float into = clamp(dot(-V, toSun), 0.0, 1.0);
  vec3 through = mix(uShallow, vec3(0.10, 0.80, 0.70), 0.5) * mix(uSunCol, vec3(dot(uSunCol, vec3(0.333))), 0.55);
  body += through * vThin * (0.10 + 0.95 * pow(into, 2.5)) * (0.35 + 0.65 * max(sunUp, 0.25)) * 0.85;
  #ifdef WAVE
  // inside the tube there is no sky to reflect, only lit water
  vec3 tube = mix(uDeep * amb, through * 0.55, 0.18 + 0.82 * pow(into, 1.6));
  refl = mix(refl, tube, vIn); F = mix(F, F * 0.45, vIn); glit *= 1.0 - vIn; body = mix(body, body * 0.75 + tube * 0.75, vIn);
  #endif
  vec3 c = mix(body, refl, F) + glit * (0.25 + 0.75 * F) * (1.0 - vFoam * 0.8);
  // foam
  vec4 f1 = texture2D(uNoise, p * 0.11 + n1 * 0.10), f2 = texture2D(uNoise, p * 0.37 + n2 * 0.08);
  float cells = f1.a * 0.55 + f2.a * 0.45, lump = f1.b * 0.6 + f2.b * 0.4;
  float solid = smoothstep(1.0 - vFoam, 1.32 - vFoam, lump * 0.75 + cells * 0.35 + 0.12) * step(0.01, vFoam);
  float lace = smoothstep(0.52, 0.95, cells + vLace * 0.42 - 0.28 * (1.0 - vLace)) * smoothstep(0.0, 0.25, vLace) * (0.45 + 0.55 * lump);
  float foam = clamp(max(solid, lace * 0.8), 0.0, 1.0);
  #ifndef WAVE
  foam = max(foam, smoothstep(0.17, 0.03, depth + (cells - 0.5) * 0.12) * 0.85);
  #endif
  vec3 fN = normalize(N + vec3(f2.r - 0.5, 0.0, f2.g - 0.5) * 1.3 + vec3(f1.r - 0.5, 0.0, f1.g - 0.5) * 1.1);
  vec3 foamCol = vec3(0.90, 0.95, 0.96) * (mix(uZenith, uHorizon, 0.6) * (0.50 + 0.28 * fN.y) + uSunCol * sunUp * (max(dot(fN, uSunDir), 0.0) * 0.55 + 0.10 + 0.22 * pow(into, 3.0))) * (0.72 + 0.4 * lump);
  #ifdef WAVE
  foamCol = mix(foamCol, tube * 0.8 + vec3(0.16, 0.22, 0.21) * (0.4 + uSunCol), vIn * 0.85); foam *= 1.0 - 0.45 * vIn;   // foam seen from inside glows with the water behind it
  #endif
  c = mix(c, foamCol, foam);
  float fog = 1.0 - exp(-uFog * uFog * dist * dist * 0.9);
  c = mix(c, hazeAt(toP), fog);
  #ifdef WAVE
  gl_FragColor = vec4(c, 1.0);
  #else
  gl_FragColor = vec4(c, mix(smoothstep(0.0, 0.30, depth), 1.0, foam * 0.85) * smoothstep(-0.02, 0.05, depth + foam * 0.02));
  #endif
}`;

export class Water {
  constructor(scene) {
    this.u = { ...U, uRect: { value: new THREE.Vector4() }, uWaveOn: { value: 0 }, uChop: { value: 1 }, uTab: { value: waveTex }, uW: { value: new THREE.Vector4() }, uW2: { value: new THREE.Vector4() }, uZ0: { value: 0 } };
    this.makeOcean(scene); this.makeWave(scene);
  }
  makeOcean(scene) {
    const xs = [0, 30, 55]; for (let x = 66; x < 330; x += 2.2) xs.push(x); for (let x = 330, st = 3; x < 9000; x += st, st *= 1.09) xs.push(x);
    const hz = [0]; for (let z = 0, st = 4; z < 9000; st *= z > 260 ? 1.12 : 1) { z += st; hz.push(z); }
    const zs = [...hz.slice(1).reverse().map((z) => -z), ...hz], P = [], I = [], w = xs.length;
    for (const z of zs) for (const x of xs) P.push(x, 0, z);
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, fragmentShader: WATER_FRAG,
      vertexShader: /* glsl */`
      uniform float uTime, uChop, uWaveOn; uniform vec4 uRect; varying vec3 vW, vN; varying vec2 vRest; varying float vFoam, vThin, vLace;
      float ph(vec2 p){ return (p.x + 5.6 * uTime + 9.0 * sin(p.y * 0.011) + 4.0 * sin(p.y * 0.037 + 1.0)) / 52.0 * 6.2832; }
      float harbour(vec2 p){ return 1.0 - smoothstep(2960.0, 3040.0, -p.y) * smoothstep(150.0, 128.0, p.x); }
      float height(vec2 p){
        float x = p.x, a = mix(0.30, 1.05, smoothstep(300.0, 150.0, x)) * smoothstep(92.0, 150.0, x);
        float along = 0.6 + 0.4 * sin(p.y * 0.021 + 2.0 * sin(p.y * 0.006));
        float c = max(0.5 + 0.5 * cos(ph(p)), 0.0);
        float y = a * along * uChop * (pow(c, mix(1.5, 5.0, smoothstep(260.0, 140.0, x))) - 0.18);
        y += 0.10 * sin(uTime * 0.62 + p.y * 0.02) * smoothstep(130.0, 98.0, x);
        y += 0.10 * sin(p.x * 0.16 + p.y * 0.11 + uTime * 0.9);
        y *= harbour(p);
        vec2 q = max(max(vec2(uRect.x, uRect.z) - p, p - vec2(uRect.y, uRect.w)), 0.0);
        return y * mix(1.0, smoothstep(0.0, 22.0, length(q)), uWaveOn);
      }
      void main(){
        vec3 p = position; p.z += floor(cameraPosition.z / 4.0) * 4.0;
        float y = height(p.xz), e = 1.1;
        vN = normalize(vec3(y - height(p.xz + vec2(e, 0.0)), e, y - height(p.xz + vec2(0.0, e))));
        p.y = y; vW = p; vRest = p.xz + vec2(uTime * 0.25, 0.0);
        // foam sits on the breaking front and trails out behind it
        float q = fract(ph(p.xz) / 6.2832), along = 0.6 + 0.4 * sin(p.z * 0.021 + 2.0 * sin(p.z * 0.006));
        float brk = smoothstep(168.0, 136.0, p.x + 22.0 * (1.0 - along)) * harbour(p.xz) * uChop * smoothstep(0.35, 0.7, along + 0.25);
        float d = min(q, 1.0 - q);
        vFoam = brk * smoothstep(0.13, 0.02, d) * 0.95;
        vLace = brk * (smoothstep(0.62, 0.0, q) * 0.9 + 0.25);
        vThin = smoothstep(0.35, 0.95, y) * 0.35 * smoothstep(300.0, 170.0, p.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    });
    this.ocean = new THREE.Mesh(g, m); this.ocean.frustumCulled = false; this.ocean.renderOrder = 2; scene.add(this.ocean);
  }
  makeWave(scene) {
    const ds = []; for (let d = -BEHIND; d < AHEAD;) { ds.push(d); d += lerp(.32, 3.2, smooth(6, 60, Math.abs(d + 3))); } ds.push(AHEAD);
    const P = [], I = []; for (const d of ds) for (let c = 0; c < COLS; c++) P.push(d, c / (COLS - 1), 0);
    for (let j = 0; j < ds.length - 1; j++) for (let i = 0; i < COLS - 1; i++) { const a = j * COLS + i; I.push(a, a + 1, a + COLS, a + 1, a + COLS + 1, a + COLS); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, defines: { WAVE: 1 }, side: THREE.DoubleSide, fragmentShader: WATER_FRAG,
      // uW = x, curl position L, height H, hollow. uW2 = stage cap, direction, amplitude
      vertexShader: /* glsl */`
      uniform float uTime, uZ0; uniform vec4 uW, uW2; uniform sampler2D uTab, uNoise; varying vec3 vW, vN; varying vec2 vRest; varying float vFoam, vThin, vLace, vIn; varying vec2 vCol;
      const float ROWS = ${ROWS}.0, COLS = ${COLS}.0;
      float stage(float d){ float e = d / uW.z, b = -0.35 - 2.6 * uW.w, u;
        if (e > 5.0) u = mix(1.0, 0.0, clamp((e - 5.0) / 11.0, 0.0, 1.0));
        else if (e > 1.6) u = mix(2.0, 1.0, (e - 1.6) / 3.4);
        else if (e > 0.0) u = mix(3.0, 2.0, e / 1.6);
        else if (e > b) u = mix(3.35, 3.0, (e - b) / -b);
        else if (e > b - 1.0) u = mix(4.0, 3.35, e - b + 1.0);
        else if (e > b - 3.0) u = mix(5.0, 4.0, (e - b + 3.0) / 2.0);
        else u = mix(6.0, 5.0, clamp((e - b + 26.0) / 23.0, 0.0, 1.0));
        return min(u, uW2.x); }
      vec3 tab(float u, float v){ return texture2D(uTab, vec2((v * (COLS - 1.0) + 0.5) / COLS, (u * ${PER}.0 + 0.5) / ROWS)).xyz; }
      float boil(vec3 r, float u, float v){ // whitewater is lumpy
        float k = smoothstep(4.2, 5.0, u) * smoothstep(0.26, 0.40, v) * smoothstep(0.88, 0.76, v);
        vec2 q = vec2(r.z * uW.z, r.x); return k * (texture2D(uNoise, vec2(r.x * 0.045 + uTime * 0.09, v * 0.9 - uTime * 0.35)).b * 1.0 + texture2D(uNoise, vec2(r.x * 0.14, v * 2.2 - uTime * 0.6)).b * 0.45 - 0.72); }
      vec3 pos(float d, float v, out vec3 t, out float u){
        u = stage(d); t = tab(u, v);
        float f = uW2.z * smoothstep(${AHEAD}.0, ${AHEAD - 70}.0, d) * smoothstep(-${BEHIND}.0, -${BEHIND - 45}.0, d);
        float L = uW.y + d, b = boil(vec3(L, 0.0, t.z), u, v) * uW.z * 0.34 * f;
        return vec3(uW.x - t.x * uW.z - b * 0.5, t.y * uW.z * f + b, uZ0 - uW2.y * L);
      }
      void main(){
        float d = position.x, v = position.y, u, u2; vec3 t, q;
        vec3 p = pos(d, v, t, u);
        float ev = 0.004, ed = 0.25;
        vec3 Tv = pos(d, min(v + ev, 1.0), q, u2) - pos(d, max(v - ev, 0.0), q, u2), Td = pos(d + ed, v, q, u2) - pos(d - ed, v, q, u2);
        // where two columns of the wave meet there is no slope to measure, so face up instead of dividing by zero
        vec3 nn = -uW2.y * cross(Tv, Td); float nl = dot(nn, nn); vN = nl > 1e-12 ? nn / sqrt(nl) : vec3(0.0, 1.0, 0.0); vW = p;
        float ends = smoothstep(0.80, 0.98, v) + smoothstep(0.14, 0.0, v);
        vRest = vec2(mix(uW.x - t.z * uW.z, p.x, ends) + uTime * 0.25, p.z);
        float i = v * 16.0, f = uW2.z;
        float lip = smoothstep(6.4, 7.6, i) * smoothstep(9.9, 8.6, i);
        float white = smoothstep(3.75, 4.9, u);
        vCol = vec2(i, u); float shut = smoothstep(3.3, 3.9, u);
        float lipd = smoothstep(6.9, 7.9, i) * smoothstep(9.3 + shut, 8.4 + shut, i);
        vFoam = max(max(lip * 0.52, lipd * 0.85) * smoothstep(1.7, 2.8, u), white * smoothstep(3.6, 5.6, i) * smoothstep(14.4, 13.2, i));
        vFoam = max(vFoam, smoothstep(3.3, 4.0, u) * smoothstep(10.5, 8.5, abs(i - 13.0) * 4.0 + 6.5) * 0.85) * smoothstep(0.1, 0.5, f);
        vFoam *= mix(1.0, 0.66, smoothstep(5.2, 6.0, u));
        float face = smoothstep(9.0, 10.5, i) * smoothstep(14.8, 12.5, i);
        vLace = max(face * smoothstep(0.9, 2.6, u) * 0.43, smoothstep(4.0, 5.2, u) * smoothstep(0.6, 3.5, i) * smoothstep(15.6, 14.0, i) * 0.95) * smoothstep(0.1, 0.5, f);
        vLace = max(vLace, smoothstep(2.2, 3.2, u) * smoothstep(3.6, 5.4, i) * smoothstep(8.0, 6.5, i) * 0.6);
        vThin = smoothstep(4.4, 6.5, i) * smoothstep(13.4, 9.6, i) * smoothstep(0.0, 1.5, u) * smoothstep(4.7, 3.8, u) * f;
        vIn = smoothstep(7.9, 8.7, i) * smoothstep(13.6, 11.6, i) * smoothstep(2.1, 3.0, u) * smoothstep(5.0, 4.2, u);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    });
    this.wave = new THREE.Mesh(g, m); this.wave.frustumCulled = false; this.wave.visible = false; this.wave.renderOrder = -2;   // drawn first, so dolphins under its surface can be tinted before people go on top
    scene.add(this.wave);
  }
  /** Push the wave the game is simulating to the GPU, or null for plain ocean. */
  sync(w) {
    const u = this.u; this.wave.visible = !!w; u.uWaveOn.value = w ? 1 : 0; u.uChop.value = w ? .45 : 1;
    if (!w) return;
    u.uW.value.set(w.x, w.L, w.H, w.hollow); u.uW2.value.set(w.cap, w.dir, w.amp, 0); u.uZ0.value = w.z0;
    const a = w.zAt(w.L + AHEAD), b = w.zAt(w.L - BEHIND);
    u.uRect.value.set(w.x - 8 * w.H + .05, w.x + 8 * w.H - .05, Math.min(a, b) + .05, Math.max(a, b) - .05);
  }
}
