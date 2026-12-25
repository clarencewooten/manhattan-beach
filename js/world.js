// Ten beach towns' worth of coastline squeezed into four kilometres: El Porto, Manhattan Beach, Hermosa Beach, Redondo Beach.
import * as THREE from 'three';
import { Batch, COAST, NOISE, PATH_Y, clamp, lerp, pathHalf, pathX, rng, sandY, smooth, TAU } from './util.js';
import { SKY_GLSL, U } from './env.js';
import { loft } from './people.js';

const CHUNK = 120, r = rng(31), V = (x, y, z) => new THREE.Vector3(x, y, z);
const inHB = (s) => smooth(1470, 1540, s) - smooth(2940, 3000, s), inRB = (s) => smooth(2940, 3000, s);
/** Where the first row of buildings stands, and how high its ground is. */
export const frontX = (s) => lerp(lerp(-23, -10.5, inHB(s)), -14.5, inRB(s));
const frontY = (s) => lerp(lerp(4.55, 2.1, inHB(s)), 2.05, inRB(s));

// ---------- materials ----------
/** Add world-space grain to a standard material so flat colours stop looking like plastic. */
let programs = 0;
function grain(mat, body, extra = '') {
  const key = 'mb' + programs++; mat.customProgramCacheKey = () => key;   // three would otherwise share one shader between these
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uNoise: { value: NOISE }, uLights: U.uLights, uTime: U.uTime });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec2 vUvm; uniform float uTime;' + (mat.userData.vHead || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (mat.userData.vBegin || ''))
      .replace('#include <project_vertex>', '#include <project_vertex>\n vec4 wpp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wpp = instanceMatrix * wpp;\n#endif\n vWp = (modelMatrix * wpp).xyz;\n#ifdef USE_UV\n vUvm = uv;\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec2 vUvm; uniform sampler2D uNoise; uniform float uLights, uTime;' + extra)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + body)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (mat.userData.glow || ''))
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (mat.userData.bump || ''));
  };
  return mat;
}
const STD = (o) => new THREE.MeshStandardMaterial(o);
export const M = {
  matte: grain(STD({ vertexColors: true, roughness: .88 }), `float g1 = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y) * 0.07).b, g2 = texture2D(uNoise, vec2(vWp.x - vWp.z, vWp.y + vWp.x * 0.3) * 0.61).b; diffuseColor.rgb *= 0.80 + 0.22 * g1 + 0.16 * g2; roughnessFactor *= 0.85 + 0.25 * g2;`),
  glass: (() => { const m = STD({ vertexColors: true, roughness: .07, metalness: .0 }); m.userData.glow = 'totalEmissiveRadiance += vColor.rgb * uLights * (0.18 + 1.25 * smoothstep(0.25, 0.8, texture2D(uNoise, vec2((vWp.x + vWp.z) * 0.031, 0.4)).b) * (0.45 + 0.75 * smoothstep(0.9, 0.2, fract(vWp.y * 0.32))));'; return grain(m, 'diffuseColor.rgb = vec3(0.035, 0.055, 0.065);'); })(),
  rail: STD({ color: '#bcd8dc', transparent: true, opacity: .22, roughness: .05, depthWrite: false }),
  metal: STD({ vertexColors: true, roughness: .38, metalness: .55 }),
  bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 1.7) }),
};
const sandMat = (() => {
  const m = STD({ vertexColors: true, roughness: .95 });
  m.userData.bump = `{ float k = exp(-length(vViewPosition) * 0.03); vec2 b = (texture2D(uNoise, vWp.xz * 0.24).rg - 0.5) * 0.42 + (texture2D(uNoise, vWp.xz * 0.93).rg - 0.5) * 0.22; b *= k * vSandy * (1.0 - vWet * 0.9); normal = normalize(normal + (viewMatrix * vec4(b.x, 0.0, b.y, 0.0)).xyz * 1.3); }`;
  return grain(m, `
    vSandy = smoothstep(0.25, 0.5, vColor.r); float g = texture2D(uNoise, vWp.xz * 0.05).b, h = texture2D(uNoise, vWp.xz * 1.7).b, w = texture2D(uNoise, vWp.xz * 0.012).b;
    diffuseColor.rgb *= 0.78 + 0.18 * g + 0.22 * h + 0.10 * w;
    vWet = smoothstep(0.62, 0.16, vWp.y + (g - 0.5) * 0.3) * step(20.0, vWp.x) * step(-3000.0, vWp.z);
    diffuseColor.rgb *= mix(1.0, 0.42, vWet); roughnessFactor = mix(roughnessFactor, 0.12, vWet * 0.92);
    // raked by the beach tractor, higher up
    diffuseColor.rgb *= 1.0 - 0.05 * smoothstep(0.3, 1.0, sin(vWp.x * 9.0 + g * 6.0)) * vSandy * (1.0 - vWet) * smoothstep(1.2, 1.7, vWp.y) * exp(-length(vViewPosition) * 0.02);`, 'float vWet = 0.0; float vSandy = 0.0;');
})();
const pathMat = grain(STD({ roughness: .9, defines: { USE_UV: '' } }), `
  float s = vUvm.y, x = vUvm.x, hw = vUvm2; float n = texture2D(uNoise, vWp.xz * 0.045).b, f = texture2D(uNoise, vWp.xz * 0.9).b, st = texture2D(uNoise, vWp.xz * 0.013 + 0.4).b;
  float hermosa = smoothstep(1480.0, 1500.0, s) * smoothstep(2975.0, 2955.0, s), wood = step(3400.0, s), green = smoothstep(2985.0, 2990.0, s) * (1.0 - wood);
  vec3 c = mix(vec3(0.40, 0.40, 0.36), vec3(0.48, 0.465, 0.41), hermosa) * (0.74 + 0.20 * n + 0.18 * f) * (0.86 + 0.28 * st);
  float aa = fwidth(s) + 0.012, j = abs(fract(s / 4.0 + 0.5) - 0.5) * 4.0, jx = min(abs(x), 9.0);
  c *= 1.0 - 0.42 * smoothstep(0.02 + aa, 0.012, j) * exp(-aa * 6.0);
  c *= 1.0 - 0.35 * hermosa * smoothstep(0.03, 0.012, jx) ;
  // hairline cracks and tyre polish
  float cr = abs(texture2D(uNoise, vWp.xz * 0.031 + 0.17).b - 0.5); c *= 1.0 - 0.16 * smoothstep(0.004, 0.0, cr) * smoothstep(0.55, 0.62, st);
  c *= 1.0 - 0.07 * (smoothstep(0.5, 0.0, abs(abs(x) - 1.45)));
  float ax = fwidth(x) + 0.004, dash = step(fract(s / 6.0), 0.5), wear = smoothstep(0.28, 0.5, f * 0.6 + n * 0.5);
  float line = smoothstep(0.055 + ax, 0.055, abs(x)) * dash * (1.0 - hermosa) * (1.0 - wood);
  vec3 lane = vec3(0.10, 0.36, 0.20) * (0.8 + 0.4 * n); c = mix(c, lane, green * step(abs(x), hw - 0.45) * 0.85);
  c = mix(c, vec3(0.86, 0.60, 0.10), line * wear);
  float edge = smoothstep(0.05 + ax, 0.05, abs(abs(x) - hw + 0.3)); c = mix(c, vec3(0.80, 0.79, 0.74), edge * wear * (1.0 - wood) * (1.0 - hermosa));
  // boardwalk planks
  float pl = fract(s / 0.19), pid = floor(s / 0.19); vec3 wd = mix(vec3(0.30, 0.20, 0.13), vec3(0.44, 0.33, 0.23), fract(sin(pid * 12.99) * 437.5)) * (0.75 + 0.45 * texture2D(uNoise, vec2(x * 0.06, pid * 0.37)).b);
  wd *= mix(1.0, smoothstep(0.0, 0.08, pl) * smoothstep(1.0, 0.93, pl), exp(-aa * 9.0)); c = mix(c, wd, wood);
  // sand blown across from the beach
  float drift = smoothstep(0.50, 0.75, n * 0.55 + f * 0.25 + smoothstep(hw - 1.5, hw + 0.1, abs(x)) * 0.42 * (x > 0.0 ? 1.0 : 0.55)) * (1.0 - wood) * (1.0 - green * 0.6);
  c = mix(c, vec3(0.74, 0.60, 0.43) * (0.85 + 0.25 * f), drift * 0.9);
  diffuseColor.rgb = c; roughnessFactor = mix(0.92, 0.7, wood);`, 'varying float vUvm2;');
pathMat.userData.vHead = 'attribute float aHalf; varying float vUvm2;'; pathMat.userData.vBegin = 'vUvm2 = aHalf;';
const farMat = grain(STD({ roughness: .85 }), `
  vec3 an = abs(vLn); float side = step(an.y, 0.5); vec2 q = vec2(an.x > 0.5 ? vLp.z : vLp.x, vLp.y); vec2 cell = vec2(2.7, 3.1), id = floor(q / cell), f = fract(q / cell);
  float hs = fract(sin(dot(id, vec2(12.98, 78.2)) + vSeed * 91.7) * 43758.5), wide = step(0.45, fract(hs * 7.3));
  float win = side * step(mix(0.24, 0.06, wide), f.x) * step(f.x, mix(0.76, 0.94, wide)) * step(0.22, f.y) * step(f.y, 0.80) * step(0.12, hs);
  float slab = side * step(0.94, f.y); diffuseColor.rgb *= 0.86 + 0.25 * texture2D(uNoise, vWp.xz * 0.03 + vWp.y * 0.05).b; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, slab);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.075, 0.09), win); roughnessFactor = mix(roughnessFactor, 0.12, win); vWin = win * step(0.52, hs);`, 'varying vec3 vLp, vLn; varying float vSeed; float vWin = 0.0;');
farMat.userData.vHead = 'varying vec3 vLp, vLn; varying float vSeed;';
farMat.userData.vBegin = 'vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vLp = (position + vec3(0.5, 0.5, 0.5)) * sc; vLn = normal; vSeed = fract(instanceMatrix[3].z * 0.137 + instanceMatrix[3].x * 0.071);';
farMat.userData.glow = 'totalEmissiveRadiance += vec3(1.0, 0.62, 0.30) * vWin * uLights * 1.2;';

export function textTexture(text, { w = 1024, h = 256, bg = null, fg = '#fff', font = '700 150px "Barlow Condensed", "Arial Narrow", sans-serif', sub, sub2 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font; g.fillText(text, w / 2, sub ? h * .4 : h * .53, w * .94);
  if (sub) { g.font = sub2 || '600 60px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText(sub, w / 2, h * .8, w * .9); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// ---------- the world ----------
export class World {
  constructor(scene) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.chunks = new Map(); this.piles = []; this.bulbs = []; this.palms = []; this.far = []; this.blink = [];
    this.ground(); this.path(); this.houses(); this.manhattanPier(); this.hermosa(); this.redondo(); this.porto(); this.beachLife(); this.palmTrees(); this.farRows(); this.ridges();
    this.finish();
  }
  /** Batches for the stretch of coast around distance s. */
  at(s) { const k = Math.floor(s / CHUNK); let c = this.chunks.get(k); if (!c) this.chunks.set(k, c = { matte: new Batch(), glass: new Batch(), rail: new Batch(), metal: new Batch() }); return c; }
  sign(tex, w, h, x, y, z, ry = 0, rx = 0, o = {}) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), STD({ map: tex, roughness: .8, transparent: !!o.alpha, side: THREE.DoubleSide, polygonOffset: !!o.decal, polygonOffsetFactor: -2, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: o.glow ?? 0, depthWrite: !o.alpha }));
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0, 'YXZ'); m.receiveShadow = true; m.renderOrder = o.alpha ? 1 : 0; this.group.add(m); return m;
  }
  strip(cols, step, fn) {        // grid of rows along the coast: fn(s, i) -> [x, y, r, g, b]
    const P = [], C = [], I = []; let rows = 0;
    for (let s = COAST.north; s <= COAST.south; s += step, rows++) for (let i = 0; i < cols; i++) { const [x, y, cr, cg, cb] = fn(s, i); P.push(x, y, -s); C.push(cr, cg, cb); }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i; I.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  ground() {
    const sand = [.72, .58, .415], xs = [-12, -8, -5, 0, 5, 8, 10.9, 11.2, 14, 18, 22, 26, 30, 35, 40, 45, 50, 56, 62, 68, 74, 80, 85, 90, 95, 100, 110, 130, 170, 260, 420];
    const bump = (x, s) => (Math.sin(x * .31 + s * .05) + Math.sin(x * .13 - s * .11 + 2) + Math.sin(s * .23 + x * .4)) * .07 * smooth(9, 18, x) * smooth(88, 70, x);
    const add = (g) => { const m = new THREE.Mesh(g, sandMat); m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); };
    add(this.strip(xs.length, 7, (s, i) => [xs[i], sandY(xs[i], s) + bump(xs[i], s) - (xs[i] < 9 ? .04 : 0) - (xs[i] < -4 && inHB(s) + inRB(s) > .3 ? .6 : 0), ...(inRB(s) > .5 && xs[i] < 11 ? [.24, .24, .235] : sand)]));
    // landward side: ice-plant bank and raised walk in Manhattan, flat patios in Hermosa, paving in Redondo, then the hill
    const g = [.16, .23, .09], k = [.225, .22, .21], h = [.2, .22, .12];
    const MB = [[-8.5, 1.98, sand], [-9.6, 2.1, g], [-12.5, 3.5, g], [-15, 4.45, g], [-15.2, 4.5, k], [-23, 4.52, k], [-40, 6.5, h], [-80, 12, h], [-140, 21, h], [-260, 33, h], [-600, 28, h]];
    const HB = [[-4.2, 1.98, k], [-5, 2.0, k], [-6, 2.02, k], [-7, 2.04, k], [-9, 2.05, k], [-10.5, 2.1, k], [-40, 4, h], [-80, 8, h], [-140, 14, h], [-260, 25, h], [-600, 24, h]];
    const RB = HB.map(([x, y, c], i) => [i < 6 ? x * 1.35 : x, y, c]);
    add(this.strip(11, 7, (s, i) => { const a = inHB(s), b = inRB(s), m = (q) => lerp(lerp(MB[i][q], HB[i][q], a), RB[i][q], b), c = b > .5 ? RB[i][2] : a > .5 ? HB[i][2] : MB[i][2]; return [m(0), m(1), ...c]; }));
  }
  path() {
    const P = [], N = [], UV = [], H = [], I = [], step = 2.5, xs = [-1, -.5, 0, .5, 1]; let j = 0;
    for (let s = COAST.north; s <= 3640; s += step, j++) { const c = pathX(s), hw = pathHalf(s) + .05; for (const x of xs) { P.push(c + x * hw, PATH_Y, -s); N.push(0, 1, 0); UV.push(x * hw, s); H.push(hw); } }
    for (let a = 0; a < j - 1; a++) for (let i = 0; i < 4; i++) { const q = a * 5 + i; I.push(q, q + 1, q + 5, q + 1, q + 6, q + 5); }
    const g = new THREE.BufferGeometry(); for (const [k, v, n] of [['position', P, 3], ['normal', N, 3], ['uv', UV, 2], ['aHalf', H, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(I);
    const m = new THREE.Mesh(g, pathMat); m.receiveShadow = true; m.frustumCulled = false; this.group.add(m);
    const paint = (t, s, w = 4.6, h = 2.3) => this.sign(textTexture(t, { w: 512, h: 256, fg: '#e9e4d6', font: '700 170px "Barlow Condensed", "Arial Narrow", sans-serif' }), w, h, pathX(s) + .1, PATH_Y + .015, -s, 0, -Math.PI / 2, { alpha: 1, decal: 1 });
    paint('HERMOSA', 1512); paint('BEACH', 1509.4); paint('REDONDO', 2992); paint('BEACH', 2989.4); for (const s of [2150, 2205, 2310]) paint('SLOW', s, 3.4, 2); paint('EL PORTO', 30);
  }
  // A beach house facing the sea. z is its centre along the coast, w its frontage.
  house(s, w, style) {
    const c = this.at(s), z = -s, x = frontX(s), y0 = frontY(s), dep = r.range(12, 17), fl = r.chance(.75) ? 3 : 2, fh = r.range(2.9, 3.25), H = fl * fh, wall = style.wall, trim = style.trim, W = w - .5;
    const lit = () => r.chance(.55) ? r.pick(['#ffb765', '#ffa04a', '#ffd9a0', '#ff8f3f']) : '#050608';
    c.matte.box(x - dep / 2 - .6, y0 + H / 2, z, dep, H, W, wall);
    // low garden wall and planting in front
    c.matte.box(x + 1.5, y0 + .45, z, .22, .9, W, r.chance(.5) ? wall : '#b9b0a2');
    for (let i = 0; i < 4; i++) if (r.chance(.6)) { const q = r.range(.35, .7); c.matte.put('sph', x + .9, y0 + .5, z + r.range(-W / 2 + .6, W / 2 - .6), q, q * r.range(.8, 1.4), q, r.pick(['#4b6a35', '#5f7d3f', '#3c5a3a', '#7b8a4a'])); }
    for (let f = 0; f < fl; f++) {
      const y = y0 + f * fh, open = r.chance(.65), pw = open ? W * .92 : W * .38, n = open ? Math.max(3, Math.round(pw / 1.7)) : 2, set = f === fl - 1 && r.chance(.4) ? 1.2 : 0;
      const wins = open ? [[z, pw, n]] : [[z - W * .24, pw, n], [z + W * .24, pw, n]];
      for (const [wz, ww, m] of wins) {
        c.matte.box(x - .55, y + 1.42, wz, .16, 2.52, ww + .22, trim);
        for (let i = 0; i < m; i++) { const pwid = ww / m; c.glass.box(x - .46, y + 1.42, wz - ww / 2 + (i + .5) * pwid, .06, 2.32, pwid - .09, lit()); }
      }
      if (f > 0) {
        const bd = r.range(1.3, 2.1); c.matte.box(x - .5 + bd / 2, y - .09, z, bd, .2, W - .1, trim);
        if (style.rail === 'glass') { c.rail.box(x - .5 + bd - .06, y + .55, z, .03, .95, W - .3); c.metal.box(x - .5 + bd - .06, y + 1.04, z, .06, .05, W - .2, '#cfd3d2'); }
        else { c.matte.box(x - .5 + bd - .06, y + 1.0, z, .07, .07, W - .2, trim); for (let i = 0; i <= W / .32; i++) c.matte.box(x - .5 + bd - .06, y + .5, z - W / 2 + .1 + i * .32, .035, .95, .035, trim); }
        for (const e of [-1, 1]) c.matte.box(x - .5 + bd / 2, y + .5, z + e * (W / 2 - .1), bd, 1.0, .1, style.rail === 'glass' ? wall : trim);
        if (r.chance(.6)) { const cz = z + r.range(-W / 3, W / 3); c.matte.box(x + bd * .3 - .4, y + .3, cz, .55, .12, .6, r.pick(['#e9e2d2', '#33566b', '#d8743f'])); c.matte.box(x + bd * .3 - .68, y + .6, cz, .1, .6, .6, '#e9e2d2'); }
        if (r.chance(.22)) this.umbrella(x + .2, y, z + r.range(-W / 4, W / 4), 1.1, c);
      }
    }
    const top = y0 + H;
    if (style.roof === 'gable') {
      const rise = W * .3, hw = W / 2 + .35, a = Math.atan2(rise, hw), len = Math.hypot(rise, hw); for (const e of [-1, 1]) c.matte.box(x - dep / 2 - .2, top + rise / 2, z + e * hw / 2, dep + 1.4, .22, len + .1, style.roofC, 0, e * a);
      const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, hw - .3, 0, 0, -hw + .3, 0, rise - .1, 0], 3)); tri.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3)); c.matte.add(tri, new THREE.Matrix4().makeTranslation(x - .62, top, z), wall); c.glass.box(x - .6, top + rise * .32, z, .08, rise * .34, 1.5, lit());
    } else if (style.roof === 'tile') { c.matte.box(x - dep / 2 - .3, top + .16, z, dep + 1.6, .32, W + .5, style.roofC); c.matte.box(x - dep / 2 - .6, top + .55, z, dep - 1, .6, W - 1.6, style.roofC); }
    else { c.matte.box(x - dep / 2 - .1, top + .14, z, dep + 1.2, .28, W + .2, trim); if (r.chance(.6)) { c.rail.box(x + .3, top + .75, z, .03, .95, W - .3); c.metal.box(x + .3, top + 1.24, z, .06, .05, W - .2, '#cfd3d2'); if (r.chance(.6)) this.umbrella(x - 2, top + .2, z + r.range(-2, 2), 1.4, c); } }
    if (r.chance(.4)) c.matte.box(x - dep * .7, top + .9, z + W * .28, 1.0, 1.9, .8, wall);
  }
  umbrella(x, y, z, q = 1.2, c = this.at(-z), col = r.pick(['#f4efe2', '#e4572e', '#2f7f9a', '#f2b632', '#f4efe2'])) {
    c.matte.bar(x, y, z, x, y + 2.15, z, .025, '#e8e2d4'); c.matte.put('cone', x, y + 2.1, z, q, .55, q, col);
  }
  houses() {
    const S = [
      { wall: '#e9e5db', trim: '#fbfaf6', roof: 'flat', rail: 'glass' }, { wall: '#d9d3c6', trim: '#3a3a38', roof: 'flat', rail: 'glass' }, { wall: '#8f6a48', trim: '#ece7dc', roof: 'flat', rail: 'glass' }, { wall: '#5e6b70', trim: '#f1efe9', roof: 'gable', roofC: '#4b4a49', rail: 'bar' },
      { wall: '#e6d3b3', trim: '#6d4630', roof: 'tile', roofC: '#b2593a', rail: 'bar' }, { wall: '#f1ece1', trim: '#54402f', roof: 'tile', roofC: '#a9512f', rail: 'bar' }, { wall: '#9fb4b8', trim: '#fbfaf6', roof: 'gable', roofC: '#6a6f72', rail: 'bar' }, { wall: '#c4c2bb', trim: '#22282b', roof: 'flat', rail: 'glass' },
    ], HBx = [{ wall: '#e7b96a', trim: '#fff7e6', roof: 'flat', rail: 'bar' }, { wall: '#7fb0b0', trim: '#fff', roof: 'gable', roofC: '#5a5f60', rail: 'bar' }, { wall: '#d98a6a', trim: '#fdf3e4', roof: 'tile', roofC: '#9d4a30', rail: 'bar' }, { wall: '#c9d6c0', trim: '#fff', roof: 'flat', rail: 'bar' }];
    let n = 0;
    for (let s = -180; s < 2960;) {
      const w = inHB(s) > .5 ? r.range(7.5, 10.5) : r.range(9, 13.5); const gap = (Math.abs(s - COAST.mbPier) < 22) || Math.abs(s - COAST.hbPier) < 62;
      if (!gap && !(s > 1480 && s < 1512) && ++n % 7) this.house(s + w / 2, w, r.pick(inHB(s) > .5 && r.chance(.55) ? HBx : S)); else if (!gap) { const c = this.at(s); for (let i = 0; i < 9; i++) c.matte.box(frontX(s) - i * 1.4, frontY(s) + .1 + i * .24, -s - w / 2, 1.5, .5 + i * .02, 3, '#a9a59b'); }
      s += w;
    }
    // railing along the raised walk, benches, bins, lamps
    for (let s = -180; s < 1480; s += 2.4) { const c = this.at(s); if (Math.abs(s - COAST.mbPier) < 7) continue; c.metal.box(-15.4, 5.02, -s, .05, 1.05, .05, '#7f8a8c'); for (const y of [4.8, 5.15, 5.53]) c.metal.box(-15.4, y, -s - 1.2, .04, .04, 2.4, '#8d989a'); }
    for (let s = 1545; s < 2955; s += 3) { if (Math.abs(s - COAST.hbPier) < 9) continue; const c = this.at(s); c.matte.box(5.35, 2.38, -s - 1.5, .34, .8, 3.02, '#cfc7b6'); c.matte.box(5.35, 2.82, -s - 1.5, .46, .1, 3.02, '#e2dccd'); }
    for (let s = -100; s < 2960; s += 38) {
      const c = this.at(s), hb = inHB(s) > .5, x = hb ? 6.1 : pathX(s) + pathHalf(s) + 1.7, y = 2;
      if (Math.abs(s - COAST.mbPier) < 14 || Math.abs(s - COAST.hbPier) < 12) continue;
      if (Math.round(s / 38) % 2) { c.metal.bar(x, y, -s, x, y + 4.4, -s, .06, '#44545a'); c.metal.bar(x, y + 4.35, -s, x - 1.1, y + 4.6, -s, .04, '#44545a'); c.matte.box(x - 1.2, y + 4.56, -s, .5, .1, .2, '#33424a'); this.bulbs.push([x - 1.2, y + 4.47, -s, .11]); }
      else { c.matte.put('cyl', x, y + .5, -s, .32, 1, .32, '#2f6f86'); c.matte.put('cyl', x, y + 1.03, -s, .35, .08, .35, '#24505f'); c.matte.put('cyl', x, y + .5, -s - .9, .32, 1, .32, '#8b9a44'); }
    }
  }
  pier({ s, x0, x1, y, half, bent, first, color, lamp = 24 }) {
    const z = -s, deck = '#a39d92';
    for (let x = x0; x < x1; x += 12) { const c = this.at(s), w = Math.min(12, x1 - x); c.matte.box(x + w / 2, y - .3, z, w, .6, half * 2, deck); for (const e of [-1, 1]) { c.matte.box(x + w / 2, y - .45, z + e * (half - .1), w, .75, .3, color); for (const h of [.55, 1.1]) c.metal.box(x + w / 2, y + h, z + e * (half - .15), w, .06, .06, '#8fa3a8'); for (let i = 0; i < 5; i++) c.metal.box(x + i * w / 5, y + .55, z + e * (half - .15), .06, 1.1, .06, '#8fa3a8'); } }
    for (let x = first; x < x1; x += bent) {
      const c = this.at(s), lo = sandY(x, s) - 2.5; c.matte.box(x, y - 1.0, z, 1.0, .9, half * 2 - .3, color);
      for (const e of [-1, 0, 1]) { const pz = z + e * (half - 1.1); c.matte.put('cyl', x, (y - 1 + lo) / 2, pz, .5, y - 1 - lo, .5, color); c.matte.put('cyl', x, .55, pz, .56, 1.7, .56, '#4a4f3c'); if (x > 60) this.piles.push([x, pz, .56]); }
    }
    for (let x = x0 + 14; x < x1 - 8; x += lamp) for (const e of [-1, 1]) { const c = this.at(s), zz = z + e * (half - .2); c.metal.bar(x, y, zz, x, y + 3.9, zz, .06, '#3f5257'); this.bulbs.push([x, y + 4.05, zz, .2]); }
  }
  manhattanPier() {
    const s = COAST.mbPier, z = -s, y = 7.4, c = this.at(s); this.bent = { first: 8.5, step: 13, y };
    this.pier({ s, x0: -24, x1: 262, y, half: 4.6, bent: 13, first: 8.5, color: '#c9c1b1' });
    for (const x of [-17, -11]) c.matte.box(x, 4.6, z, 1, 5, 8, '#c9c1b1');
    // plaza on the hill behind it
    c.matte.box(-44, 5.0, z, 42, 4.7, 24, '#b3ab9d');
    // round end platform and the Roundhouse: octagon, cream walls, clay tile roof, cupola
    const X = 270; c.matte.add(new THREE.CylinderGeometry(15, 15, .75, 24), new THREE.Matrix4().makeTranslation(X, y - .37, z), '#a39d92'); c.matte.add(new THREE.CylinderGeometry(15.1, 15.1, .7, 24, 1), new THREE.Matrix4().makeTranslation(X, y - .5, z), '#c9c1b1');
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, px = X + Math.cos(a) * 12.6, pz = z + Math.sin(a) * 12.6; c.matte.put('cyl', px, -.8, pz, .55, 15, .55, '#c9c1b1'); this.piles.push([px, pz, .6]); }
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; if (Math.abs(Math.sin(a)) < .32 && Math.cos(a) < 0) continue; const px = X + Math.cos(a) * 14.7, pz = z + Math.sin(a) * 14.7; c.metal.box(px, y + .55, pz, .07, 1.1, .07, '#8fa3a8'); c.metal.box(px, y + 1.1, pz, .07, .07, 2.4, '#8fa3a8', -a); }
    const oct = (rad, h, yy, col, top = rad) => c.matte.add(new THREE.CylinderGeometry(top, rad, h, 8, 1).toNonIndexed(), new THREE.Matrix4().makeRotationY(Math.PI / 8).setPosition(X, yy, z), col);
    oct(8.2, 6.4, y + 3.2, '#efe6d2'); oct(8.35, .35, y + 3.3, '#d8cbb0'); oct(9.5, .3, y + 6.45, '#7b4a33'); oct(9.4, 2.6, y + 7.9, '#b4532f', 3.0); oct(2.7, 1.7, y + 9.9, '#efe6d2'); oct(3.3, 1.5, y + 11.4, '#b4532f', .15); c.metal.bar(X, y + 12, z, X, y + 14.2, z, .05, '#58666b');
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, R = 7.62; for (const o of [-1.6, 1.6]) for (const [yy, hh] of [[1.7, 2.1], [4.9, 1.5]]) { const px = X + Math.cos(a) * R - Math.sin(a) * o, pz = z + Math.sin(a) * R + Math.cos(a) * o; c.glass.box(px, y + yy, pz, .14, hh, 1.5, '#ffb765', -a); c.matte.box(px - Math.cos(a) * .03, y + yy, pz - Math.sin(a) * .03, .13, hh + .3, 1.8, '#7b8f8c', -a); } }
    for (let i = 0; i < 24; i++) { const a = (i + .5) / 24 * TAU; if (i % 3 === 1) this.bulbs.push([X + Math.cos(a) * 8.6, y + 5.7, z + Math.sin(a) * 8.6, .13]); }
    this.sign(textTexture('MANHATTAN BEACH PIER', { bg: '#2c5a6b', fg: '#f7efdc', h: 160, font: '700 104px "Barlow Condensed", "Arial Narrow", sans-serif' }), 6.4, 1.0, 0, y - .85, z + 4.72);
  }
  hermosa() {
    const s = COAST.hbPier, z = -s, c = this.at(s), y = 2.75;
    this.pier({ s, x0: 6.6, x1: 250, y: 5.2, half: 3.6, bent: 14, first: 16, color: '#beb6a7', lamp: 20 });
    for (let i = 0; i < 9; i++) c.matte.box(5.6 + i * .55, 2.1 + i * .17, z, .6, .36 + i * .34, 7, '#beb6a7');
    // plaza, bars and awnings either side of Pier Avenue
    c.matte.box(-30, 2.04, z, 48, .1, 34, '#b79f86');
    const bars = [['THE SALTY GULL', '#c6533a', '#fff2dd'], ['TACO TIDE', '#e8b23c', '#3a1f14'], ['LOW TIDE LOUNGE', '#2d6f80', '#fff2dd'], ['STRAND COFFEE', '#efe4cc', '#4b2c1c']];
    bars.forEach(([name, col, fg], i) => {
      const sg = i < 2 ? -1 : 1, zz = z + sg * (25 + (i % 2) * 20), W = 18.5, k = this.at(-zz); k.matte.box(-17.5, 5.2, zz, 14, 6.4, W, ['#e9dcc3', '#d98f6b', '#f0ece2', '#a9b9b4'][i]);
      for (let j = 0; j < 6; j++) { k.glass.box(-10.45, 3.5, zz - W / 2 + 1.8 + j * 3, .1, 2.3, 2.6, '#ffa552'); k.glass.box(-10.45, 6.9, zz - W / 2 + 1.8 + j * 3, .1, 1.7, 1.8, r.chance(.6) ? '#ffc27a' : '#08090a'); }
      for (let j = 0; j < 12; j++) k.matte.box(-9.5, 5.05, zz - W / 2 + (j + .5) * W / 12, 2.1, .07, W / 12, j % 2 ? '#f6efdf' : col, 0, 0, -.32);
      this.sign(textTexture(name, { bg: col, fg, h: 150, font: '700 112px "Barlow Condensed", "Arial Narrow", sans-serif' }), 8, 1.15, -10.36, 6.0 - .1, zz, Math.PI / 2, 0, { glow: .25 });
      for (let j = 0; j < 4; j++) { const tz = zz - 6.5 + j * 4.3; k.matte.put('cyl', -8.1, 2.75, tz, .42, .06, .42, '#e9e2d2'); k.matte.bar(-8.1, 2.05, tz, -8.1, 2.75, tz, .04, '#444'); for (const e of [-.7, .7]) k.matte.box(-8.1, 2.45, tz + e, .4, .06, .4, '#3b6d7c'); if (j % 2) this.umbrella(-8.1, 2.05, tz, 1.25, k, col); }
      for (let j = 0; j < 22; j++) { const t = j / 21; this.bulbs.push([-7 + Math.sin(t * Math.PI * 4) * .1, 5.4 - .45 * Math.abs(Math.sin(t * Math.PI * 3)), zz - W / 2 + t * W, .055]); }
    });
    for (const [px, pz] of [[-7.6, 11], [-7.6, -11], [-18, 11], [-18, -11], [-30, 11], [-30, -11]]) this.palms.push([px, 2, z + pz, r.range(.72, .9)]);
    this.sign(textTexture('HERMOSA BEACH', { bg: '#1f4f63', fg: '#ffd98a', h: 170, font: '700 118px "Barlow Condensed", "Arial Narrow", sans-serif' }), 6.2, 1.05, 6.8, 7.7, z, -Math.PI / 2); for (const e of [-3.2, 3.2]) c.metal.bar(6.9, 2, z + e, 6.9, 8.2, z + e, .1, '#d7d2c5');
  }
  redondo() {
    const c0 = (s) => this.at(s);
    // seawall, railing and moored boats
    for (let s = 3004; s < 3400; s += 3) { const c = c0(s); c.matte.box(9.9, .9, -s - 1.5, .7, 2.6, 3.02, '#a59f94'); c.metal.box(9.6, 2.6, -s, .06, 1.1, .06, '#d8dcda'); for (const y of [2.7, 3.12]) c.metal.box(9.6, y, -s - 1.5, .045, .045, 3, '#d8dcda'); }
    for (let s = 3030; s < 3390; s += 26) {
      const c = c0(s); c.matte.box(45, .55, -s, 64, .28, 1.7, '#8f7a61'); for (let x = 17; x < 78; x += 12) c.matte.put('cyl', x, .6, -s + 1, .16, 3.4, .16, '#5d5142');
      for (let x = 18; x < 76; x += 6.2) for (const e of [-1, 1]) if (r.chance(.82)) this.boat(c, x + r.range(-.4, .4), -s + e * 6.4, e, r.range(.75, 1.2));
    }
    for (let s = 3010; s < 3760; s += 3.2) { const c = c0(s); for (let k = 0; k < 2; k++) { const q = r.range(1.3, 2.5); c.matte.put('sph', 136 + r.range(-4, 4), r.range(-.5, 1.3), -s + r.range(-1, 1), q, q * .75, q * 1.1, r.pick(['#6f6a62', '#858078', '#57534d']), r() * 3, r() * 3, 0); } }
    // harbour shops
    const col = ['#d8694a', '#3f8c98', '#efc65a', '#f1ead9', '#8fb7a5', '#c94f5d']; let i = 0;
    for (let s = 3010; s < 3640; i++) {
      const w = r.range(9, 15), c = c0(s), z = -s - w / 2, h = r.range(4.2, 7.5), x = frontX(s), k = col[i % col.length]; c.matte.box(x - 5, 2 + h / 2, z, 10, h, w - .4, k); c.matte.box(x - 5, 2 + h + .15, z, 10.6, .3, w, '#f3ece0');
      for (let j = 0; j < Math.floor(w / 2.6); j++) { const zz = z - w / 2 + 1.5 + j * 2.6; c.glass.box(x + .04, 3.45, zz, .1, 2.1, 2.1, '#ffb25e'); if (h > 5.6) c.glass.box(x + .04, 6.8, zz, .1, 1.3, 1.5, r.chance(.5) ? '#ffc27a' : '#08090a'); }
      for (let j = 0; j < 8; j++) c.matte.box(x + .95, 4.85, z - w / 2 + (j + .5) * w / 8, 1.9, .07, w / 8, j % 2 ? '#fbf4e6' : col[(i + 3) % 6], 0, 0, -.35);
      if (r.chance(.5)) this.palms.push([x + 1.9, 2, z + w / 2, r.range(.55, .8)]); s += w;
    }
    // the boardwalk to the finish: planks on piles, bulbs overhead
    for (let s = 3400; s < 3640; s += 6) {
      const c = c0(s), x = pathX(s); for (const e of [-1, 1]) { const px = x + e * 4.1; c.matte.put('cyl', px, .6, -s, .24, 4.2, .24, '#5a4a3a'); c.matte.box(px, 2.6, -s, .16, 1.25, .16, '#6b5846'); for (const y of [2.55, 2.95, 3.25]) c.matte.box(px, y, -s - 3, .1, .1, 6, '#7a6551'); c.matte.bar(px, 2, -s, px, 6.2, -s, .06, '#4a3d31'); }
      c.matte.box(x, 1.75, -s - 3, 8.6, .4, 6.02, '#4f4134');
      for (let j = 0; j < 9; j++) { const t = j / 8; this.bulbs.push([x - 4.1 + 8.2 * t, 6.1 - .8 * Math.sin(t * Math.PI), -s, .06]); }
    }
    const f = COAST.finish, c = c0(f), z = -f; for (const e of [-1, 1]) { c.matte.box(e * 4.6, 4.6, z, .7, 5.2, .7, '#2d6f80'); c.matte.put('sph', e * 4.6, 7.5, z, .5, .5, .5, '#f2b632'); }
    this.sign(textTexture('REDONDO BEACH', { bg: '#d8583a', fg: '#fff2dd', h: 190, font: '700 140px "Barlow Condensed", "Arial Narrow", sans-serif' }), 9.6, 1.8, 0, 6.4, z + .36, 0, 0, { glow: .35 }); c.matte.box(0, 6.4, z, 9.8, 2, .5, '#8c2f1c');
    for (let j = 0; j < 17; j++) for (const y of [5.42, 7.38]) this.bulbs.push([-4.7 + j * .5875, y, z + .42, .07]);
    c.matte.box(0, 5.2, z - 88, 34, 6.4, 16, '#efe6d2'); c.matte.add(new THREE.CylinderGeometry(1, 14, 5, 4, 1).toNonIndexed(), new THREE.Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 11, z - 88), '#3a7f86'); for (let j = 0; j < 10; j++) c.glass.box(-14 + j * 3.1, 4.4, z - 79.9, 2.5, 3, .1, '#ffb25e');
  }
  boat(c, x, z, e, q) {
    this.hull ??= (() => { const g = loft([[-3.6, .75, .42, -.05], [-2, 1.1, .6, 0], [0, 1.2, .66, 0], [2, .95, .62, .02], [3.4, .45, .5, .08], [4.3, .05, .3, .16]], 12); g.rotateX(-Math.PI / 2); return g; })();
    const col = r.pick(['#f6f4ee', '#f6f4ee', '#233a52', '#b83b2c', '#2f7f86']); c.matte.add(this.hull, new THREE.Matrix4().compose(V(x, .45, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, e > 0 ? Math.PI : 0, 0)), V(q, q, q)), col);
    c.matte.box(x, 1.05, z, 2.0 * q, .12, 6 * q, '#e9dfc8'); c.matte.box(x, 1.4, z - e * .4, 1.2 * q, .6, 2.3 * q, '#f6f4ee');
    if (r.chance(.78)) { const h = r.range(8, 13) * q; c.metal.bar(x, 1, z, x, 1 + h, z, .06, '#dfe3e2'); c.metal.bar(x, 2.1, z, x, 2.2, z - e * 3 * q, .07, '#dfe3e2'); c.matte.bar(x, 2.28, z, x, 2.34, z - e * 2.9 * q, .14, r.pick(['#24507a', '#e9e2d2', '#a23b2e'])); c.metal.bar(x, 1 + h, z, x, 1.1, z + e * 3.6 * q, .012, '#aab'); c.metal.bar(x, 1 + h, z, x, 1.1, z - e * 3.6 * q, .012, '#aab'); }
  }
  porto() {
    // power station stacks and refinery tanks north of the break
    for (const [s, x, h, rad] of [[-330, -72, 78, 3.6], [-368, -78, 78, 3.6], [-406, -84, 78, 3.6], [-300, -120, 52, 2.6]]) {
      const c = this.at(s); for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, R = (t) => rad * (1 - .32 * t); c.matte.add(new THREE.CylinderGeometry(R(b), R(a), h / 6, 18, 1), new THREE.Matrix4().makeTranslation(x, 10 + h * (a + b) / 2, -s), i === 5 || i === 3 ? '#b7402c' : '#d6cfc2'); }
      this.blink.push([x, 10 + h + .8, -s]);
    }
    const c = this.at(-340); c.matte.box(-88, 20, 360, 34, 24, 130, '#a9a79f'); c.matte.box(-66, 15, 330, 14, 14, 60, '#8f9793');
    for (let i = 0; i < 14; i++) c.metal.box(-70.8, 14 + (i % 4) * 5, 300 + i * 9, .4, .5, 8, '#6c7577');
    for (let i = 0; i < 6; i++) c.matte.add(new THREE.CylinderGeometry(10, 10, 9, 22), new THREE.Matrix4().makeTranslation(-60 - (i % 2) * 26, 12, 225 + Math.floor(i / 2) * 24), '#dcd8cc');
    // the car park at 45th Street
    for (let s = -150; s < 110; s += 3.1) { const k = this.at(s); if (s > -150 && r.chance(.74)) { const col = r.pick(['#e9e9e6', '#22282c', '#8fa1a6', '#a63d2e', '#2f5673', '#c9b48c', '#f0ede4']), z = -s; k.matte.box(-12.4, 5.0, z, 4.3, .7, 1.8, col); k.glass.box(-12.7, 5.6, z, 2.3, .55, 1.6, '#000000'); k.matte.box(-12.7, 5.9, z, 2.1, .08, 1.55, col); if (r.chance(.3)) k.matte.box(-12.6, 6.05, z, 2.8, .09, .5, r.pick(['#f6f1e2', '#e4572e', '#f2b632'])); for (const a of [-1.4, 1.4]) k.matte.put('cyl', -12.4 + a, 4.72, z, .33, 1.84, .33, '#17191a', Math.PI / 2); } }
  }
  beachLife() {
    // lifeguard towers: pale blue county huts on stilts, ramp to the sand
    for (let n = 0, s = -140; s < 2900; s += 215, n++) {
      if (Math.abs(s - COAST.mbPier) < 40 || Math.abs(s - COAST.hbPier) < 40) s += 60; const c = this.at(s), x = 56, z = -s, g = sandY(x, s), y = g + 2.1, b = '#7fb9cb', w = '#eef1ec';
      for (const a of [-1.3, 1.3]) for (const e of [-1.2, 1.2]) c.matte.box(x + a, g + 1, z + e, .18, 2.4, .18, w); c.matte.box(x, y, z, 4.6, .16, 4.0, w); c.matte.box(x - .3, y + 1.35, z, 2.7, 2.6, 2.7, b); c.matte.box(x - .1, y + 2.78, z, 3.7, .16, 3.5, w);
      c.glass.box(x + 1.06, y + 1.7, z, .06, 1.1, 2.3, '#000000'); for (const e of [-1, 1]) c.glass.box(x - .1, y + 1.7, z + e * 1.36, 1.8, 1.1, .06, '#000000'); c.matte.box(x + 1.08, y + .55, z, .05, .12, 2.7, '#d8583a');
      c.matte.box(x - 4.3, g + 1.05, z, 4.9, .12, 1.3, w, 0, 0, .43); for (const e of [-1.95, 1.95]) c.matte.box(x, y + .95, z + e, 4.6, .06, .06, w); c.matte.box(x + 2.25, y + .95, z, .06, .06, 3.9, w);
      c.matte.box(x + .3, g + .9, z + 2.6, .12, 3.0, .55, '#e4572e', 0, .25); this.sign(textTexture(String(n * 4 + 12), { w: 256, h: 256, fg: '#17343d', font: '700 190px "Barlow Condensed", "Arial Narrow", sans-serif' }), 1, 1, x - 1.67, y + 1.6, z, -Math.PI / 2, 0, { alpha: 1 });
    }
    // volleyball courts, thick near the two piers
    this.nets = []; const court = (x, s) => { const c = this.at(s), y = sandY(x, s); for (const e of [-4.6, 4.6]) { c.matte.bar(x + e, y - .3, -s, x + e, y + 2.65, -s, .06, '#c6402d'); } this.nets.push([x, y + 2.0, -s]); for (const q of [-8, 8]) c.matte.box(x, y + .08, -s + q, 8, .02, .06, '#2a63a8'); for (const q of [-4, 4]) c.matte.box(x + q, y + .08, -s, .06, .02, 16, '#2a63a8'); };
    for (let i = 0; i < 7; i++) { court(22, 700 + i * 24); court(36, 706 + i * 24); court(22, 940 + i * 24); court(36, 946 + i * 24); } for (let i = 0; i < 6; i++) { court(24, 2050 + i * 26); court(26, 2300 + i * 26); } for (let s = 1050; s < 2900; s += 120) court(30, s);
    const nt = (() => { const k = document.createElement('canvas'); k.width = 512; k.height = 64; const g = k.getContext('2d'); g.strokeStyle = '#1c1f20'; g.lineWidth = 1.6; for (let i = 0; i < 513; i += 7) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.stroke(); } for (let i = 0; i < 65; i += 7) { g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); } g.fillStyle = '#f0c93a'; g.fillRect(0, 0, 512, 8); g.fillRect(0, 56, 512, 8); return new THREE.CanvasTexture(k); })();
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(9.2, 1), new THREE.MeshStandardMaterial({ map: nt, alphaTest: .35, side: THREE.DoubleSide }), this.nets.length); this.nets.forEach(([x, y, z], i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, y, z))); im.frustumCulled = false; this.group.add(im);
    // umbrellas, towels, cool boxes, boards stuck in the sand
    for (let i = 0; i < 520; i++) {
      const s = r.chance(.45) ? r.pick([COAST.mbPier, COAST.hbPier]) + r.range(-190, 190) : r.range(-150, 2900), x = r.range(34, 84), y = sandY(x, s), c = this.at(s); if (Math.abs(s - COAST.mbPier) < 8 || Math.abs(s - COAST.hbPier) < 7) continue;
      if (r.chance(.5)) this.umbrella(x, y - .1, -s, 1.15, c); const a = r() * 3; c.matte.box(x + r.range(-1.2, 1.2), y + .05, -s + r.range(-1.2, 1.2), 1.9, .035, .85, r.pick(['#e4572e', '#2f7f9a', '#f2b632', '#f4efe2', '#7fae8a', '#d86f84']), a);
      if (r.chance(.4)) c.matte.box(x + .9, y + .22, -s + .9, .55, .4, .38, r.pick(['#c6402d', '#f4efe2', '#2f7f9a'])); if (r.chance(.16)) c.matte.put('sph', x - 1.3, y + .75, -s, .27, 1.05, .035, r.pick(['#fbf3df', '#f2b632', '#6fc0c9', '#e98062']), .1, a);
    }
    for (let i = 0; i < 26; i++) this.palms.push([r.range(-46, -30), 6, -r.range(-150, 1450), r.range(.9, 1.35)]); for (let i = 0; i < 30; i++) this.palms.push([r.range(-40, -26), 3, -r.range(1550, 2940), r.range(.9, 1.35)]);
    for (let s = 1600; s < 2900; s += 96) if (Math.abs(s - COAST.hbPier) > 70) this.palms.push([7.4, 1.95, -s, r.range(.55, .7)]);
  }
  palmTrees() {
    const t = new Batch(), h = 13; for (let i = 0; i < 9; i++) { const a = i / 9, b = (i + 1) / 9, X = (k) => .5 * k * k; t.bar(X(a), a * h, 0, X(b), b * h, 0, lerp(.24, .15, a), i % 2 ? '#8a7356' : '#7a654b'); }
    for (let i = 0; i < 40; i++) { const a = r() * TAU, y = h - .4 - r() * 1.5; t.put('box', .5 + Math.cos(a) * .32, y, Math.sin(a) * .32, .07, 1.0, .22, r.pick(['#9a7b4c', '#86683e', '#a88a58']), 0, -a, .28); }
    const P = [], N = [], C = [], col = new THREE.Color();
    for (let f = 0; f < 34; f++) {       // fan palm: each frond is a stem ending in a split fan of blades
      const a = f * 2.399, up = 1.25 - f / 34 * 1.9, L = r.range(1.3, 1.8), dir = V(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)), side = V(-Math.sin(a), 0, Math.cos(a)), nrm = V().crossVectors(side, dir), base = V(.5, h, 0), hub = base.clone().addScaledVector(dir, L); col.set(r.pick(['#54713a', '#6a8443', '#46632f', '#7d8f4a'])); if (up < -.35) col.set('#97834d');
      for (let b = -7; b <= 7; b++) { const q = b / 7 * 1.45, len = r.range(.95, 1.25) * (1 - .18 * Math.abs(b / 7)), tip = hub.clone().addScaledVector(dir, Math.cos(q) * len).addScaledVector(side, Math.sin(q) * len).add(V(0, -.24 * len - .1 * Math.abs(q), 0)), w = q + .13, w2 = q - .13; const e1 = hub.clone().addScaledVector(dir, Math.cos(w) * len * .5).addScaledVector(side, Math.sin(w) * len * .5), e2 = hub.clone().addScaledVector(dir, Math.cos(w2) * len * .5).addScaledVector(side, Math.sin(w2) * len * .5); for (const [i, j, k] of [[hub, e2, e1], [e2, tip, e1]]) for (const p of [i, j, k]) { P.push(p.x, p.y, p.z); N.push(nrm.x * .5, nrm.y * .5 + .6, nrm.z * .5); const sh = p === tip ? 1.2 : .85; C.push(col.r * sh, col.g * sh, col.b * sh); } }
      const e = side.clone().multiplyScalar(.025); for (const p of [base.clone().add(e), base.clone().sub(e), hub, hub, base.clone().sub(e), base.clone().add(e)]) { P.push(p.x, p.y, p.z); N.push(0, 1, 0); C.push(.2, .22, .1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(P.map((_, i) => i).slice(0, P.length / 3)); t.add(g, new THREE.Matrix4());
    const m = STD({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }); m.userData.vBegin = 'float bend = pow(max(transformed.y, 0.0) / 13.0, 2.0); float pz = instanceMatrix[3].z; transformed.x -= bend * (0.12 + 0.10 * sin(uTime * 1.1 + pz)); transformed.y += 0.05 * step(12.0, transformed.y) * sin(uTime * 3.1 + position.x * 3.0 + pz) * length(position.xz - vec2(0.5, 0.0));'; grain(m, '');
    const im = this.palmMesh = new THREE.InstancedMesh(t.geometry(), m, this.palms.length), q = new THREE.Quaternion(); this.palmM = this.palms.map(([x, y, z, k]) => new THREE.Matrix4().compose(V(x, y, z), q.setFromAxisAngle(V(0, 1, 0), r() * TAU), V(k, k, k))); im.castShadow = true; im.frustumCulled = false; this.group.add(im);
  }
  farRows() {
    const L = [], cols = ['#e6e0d3', '#d3c9b8', '#b9a98f', '#e9d9bd', '#9aa7a8', '#f0ebe0', '#c79f7a', '#8d8f8a']; const hill = (x, s) => { const a = inHB(s) + inRB(s), xs = [-23, -40, -80, -140, -260], A = [4.5, 6.5, 12, 21, 33], B = [2.1, 4, 8, 14, 25]; let i = 0; while (i < 3 && x < xs[i + 1]) i++; const t = clamp((x - xs[i]) / (xs[i + 1] - xs[i])); return lerp(lerp(A[i], A[i + 1], t), lerp(B[i], B[i + 1], t), a); };
    for (const [x, gap] of [[-48, 11], [-70, 12], [-98, 13], [-134, 15], [-180, 18], [-240, 22]]) for (let s = -230; s < 3740; s += gap) { if (Math.abs(s - COAST.mbPier) < 14 || r.chance(.08)) continue; const w = gap - r.range(.6, 3), h = r.pick([6.2, 9.3, 9.3, 9.3, 12.4]), xx = x + r.range(-4, 4); L.push([xx, hill(xx, s) + h / 2 - .8, -s, r.range(11, 15), h, w, r.pick(cols)]); }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), farMat, L.length), c = new THREE.Color(); L.forEach(([x, y, z, a, b, d, k], i) => { im.setMatrixAt(i, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion(), V(a, b, d))); im.setColorAt(i, c.set(k)); }); im.frustumCulled = false; im.receiveShadow = true; this.group.add(im);
  }
  ridges() {
    // Palos Verdes ahead to the south, the Santa Monica Mountains behind to the north
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, uCol: { value: new THREE.Color('#2f4238') } }, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: SKY_GLSL + `uniform vec3 uCol; varying vec3 vW; void main(){ vec3 d = vW - cameraPosition; float n = texture2D(uNoise, vW.xy * vec2(0.0007, 0.0016)).b; vec3 land = uCol * (0.45 + 0.9 * n) * (0.35 + uHorizon); float tw = step(0.86, texture2D(uNoise, floor(vW.xy / 14.0) * 0.137).a) * step(0.62, n) * uLights; float k = smoothstep(260.0, 0.0, vW.y) * 0.22 + 0.58; gl_FragColor = vec4(mix(land, hazeAt(d), k) + vec3(1.0, 0.6, 0.3) * tw * 0.25, 1.0); }` });
    const ridge = (pts, z) => { const P = [], I = [], n = 240; for (let i = 0; i <= n; i++) { const x = lerp(pts[0][0], pts.at(-1)[0], i / n); let k = 0; while (k < pts.length - 2 && x > pts[k + 1][0]) k++; const t = smooth(0, 1, (x - pts[k][0]) / (pts[k + 1][0] - pts[k][0])), h = lerp(pts[k][1], pts[k + 1][1], t); P.push(x, -12, z, x, Math.max(-12, h * (1 + .06 * Math.sin(x * .011) + .035 * Math.sin(x * .031 + 1) + .02 * Math.sin(x * .09))), z); if (i < n) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.group.add(m); return m; };
    this.pv = ridge([[-3600, 60], [-2400, 90], [-1500, 190], [-700, 330], [-100, 400], [500, 360], [1100, 250], [1600, 150], [1900, 60], [2050, -12], [2100, -12]], -8200);
    this.sm = ridge([[-2600, 60], [-1200, 210], [200, 330], [1500, 430], [3000, 520], [4600, 380], [6000, 240], [7200, 90], [7800, -12]], 11500);
  }
  finish() {
    for (const [, c] of this.chunks) for (const k in c) { if (c[k].empty) continue; const m = new THREE.Mesh(c[k].geometry(), M[k]); m.castShadow = k !== 'rail'; m.receiveShadow = k !== 'rail'; this.group.add(m); }
    this.chunks.clear();
    const b = this.bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), M.bulb, this.bulbs.length); this.bulbs.forEach(([x, y, z, k], i) => b.setMatrixAt(i, new THREE.Matrix4().makeScale(k, k, k).setPosition(x, y, z))); b.frustumCulled = false; this.group.add(b);
    this.beacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, .4, .2) }); for (const p of this.blink) { const m = new THREE.Mesh(new THREE.SphereGeometry(.9, 8, 6), this.beacon); m.position.set(...p); this.group.add(m); }
  }
  update(t, z = 0) {
    if (Math.abs(z - (this.pz ?? 1e9)) > 15) { this.pz = z; let n = 0; for (const m of this.palmM) { const d = z - m.elements[14]; if (d > -60 && d < 1000) this.palmMesh.setMatrixAt(n++, m); } this.palmMesh.count = n; this.palmMesh.instanceMatrix.needsUpdate = true; }   // only the palms ahead
    const l = .18 + U.uLights.value; M.bulb.color.setRGB(5 * l, 3.4 * l, 1.7 * l); const k = Math.sin(t * 2.4) > .2 ? 1 : .06; this.beacon.color.setRGB(7 * k, .5 * k, .25 * k); }
}
