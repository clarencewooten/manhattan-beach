// Sky, sun and time of day. One set of uniforms feeds the sky, the water and the haze, so they always agree.
import * as THREE from 'three';
import { lerp, clamp, NOISE } from './util.js';

const C = (h) => new THREE.Color(h);
// az = degrees from south towards west (the sea side), el = height of the sun
const PRESETS = {
  morning: { az: -152, el: 27, sun: C('#ffe9c9'), sunI: 3.6, zenith: C('#1f63b0'), mid: C('#7fb4dc'), horizon: C('#b9d9ea'), glow: C('#ffe6bd'), glowI: .35, hemi: .62, deep: C('#04394f'), shallow: C('#1c9a94'), exposure: .92, lights: 0, cloud: C('#ffffff') },
  golden: { az: 36, el: 13.5, sun: C('#ffbd78'), sunI: 5.2, zenith: C('#1a5a9e'), mid: C('#8fb6bd'), horizon: C('#eebf8c'), glow: C('#ffa850'), glowI: .7, hemi: .85, deep: C('#04303f'), shallow: C('#159a8c'), exposure: .8, lights: .03, cloud: C('#ffd2a0') },
  sunset: { az: 36, el: 3.6, sun: C('#ff8038'), sunI: 3.6, zenith: C('#234f86'), mid: C('#a9a7a0'), horizon: C('#f0975e'), glow: C('#ff6a28'), glowI: .9, hemi: 1.0, deep: C('#08293a'), shallow: C('#24807c'), exposure: .86, lights: .5, cloud: C('#ffab78') },
  cover: { az: 57, el: 7.5, sun: C('#ff9f55'), sunI: 5, zenith: C('#1d4f92'), mid: C('#a3b2ab'), horizon: C('#f4ac6c'), glow: C('#ff8a3a'), glowI: .85, hemi: 1.0, deep: C('#052e3e'), shallow: C('#1b948a'), exposure: .84, lights: .4, cloud: C('#ffbd88') },
  dusk: { az: 36, el: -3.5, sun: C('#ff6a40'), sunI: .5, zenith: C('#10274f'), mid: C('#4c6488'), horizon: C('#d49070'), glow: C('#ff7a3c'), glowI: .6, hemi: 1.7, deep: C('#0a1f33'), shallow: C('#22586a'), exposure: 1.05, lights: 1, cloud: C('#8f6f80') },
};

export const U = {
  uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: C('#fff') }, uZenith: { value: C('#fff') }, uHorizon: { value: C('#fff') }, uMid: { value: C('#fff') },
  uGlow: { value: C('#fff') }, uCloud: { value: C('#fff') }, uDeep: { value: C('#fff') }, uShallow: { value: C('#fff') }, uLights: { value: 0 }, uFog: { value: .00042 }, uNoise: { value: NOISE },
};

export const SKY_GLSL = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZenith, uMid, uHorizon, uGlow, uCloud; uniform float uTime, uFog, uLights; uniform sampler2D uNoise;
vec3 skyColor(vec3 d){
  float h = max(d.y, 0.0);
  vec3 c = mix(mix(uHorizon, uMid, 1.0 - exp(-h * 11.0)), uZenith, 1.0 - exp(-h * h * 5.0 - h * 0.6));
  float s = clamp(dot(d, uSunDir), 0.0, 1.0);
  c += uGlow * (pow(s, 6.0) * 0.20 + pow(s, 28.0) * 0.55) * (0.35 + 0.65 * exp(-h * 3.0));
  // the band opposite the sun goes slightly violet near the ground
  c = mix(c, c * vec3(0.86, 0.84, 1.04), exp(-h * 7.0) * smoothstep(0.2, -0.8, dot(normalize(d.xz + 1e-4), normalize(uSunDir.xz))) * 0.6);
  return c;
}
vec3 hazeAt(vec3 toPoint){ vec3 d = normalize(vec3(toPoint.x, abs(toPoint.y) * 0.3, toPoint.z)); return skyColor(d); }
`;

export function makeSky(scene) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...U },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: SKY_GLSL + /* glsl */`
    varying vec3 vDir;
    float fbm(vec2 p){ return texture2D(uNoise, p).b * 0.6 + texture2D(uNoise, p * 2.7 + 0.31).b * 0.28 + texture2D(uNoise, p * 7.1 + 0.7).b * 0.12; }
    void main(){
      vec3 d = normalize(vDir); vec3 c = skyColor(d);
      float s = clamp(dot(d, uSunDir), 0.0, 1.0);
      if (d.y > 0.004) {
        // high cirrus, stretched by wind, plus a low broken bank near the horizon
        vec2 p = d.xz / (d.y + 0.16);
        float a = fbm(p * vec2(0.055, 0.17) + vec2(uTime * 0.0006, 0.2));
        float wisps = smoothstep(0.50, 0.80, a) * smoothstep(0.02, 0.22, d.y);
        float bank = smoothstep(0.52, 0.66, fbm(vec2(atan(d.x, d.z) * 0.55, d.y * 3.2) + 0.15)) * smoothstep(0.0, 0.035, d.y) * smoothstep(0.17, 0.05, d.y);
        vec3 lit = uCloud * (0.55 + 0.75 * pow(s, 3.0)) + uGlow * pow(s, 12.0) * 0.9;
        c = mix(c, lit, wisps * 0.62); c = mix(c, mix(lit, uZenith, 0.35), bank * 0.6);
      }
      float disk = smoothstep(0.99965, 0.99985, s) * smoothstep(-0.004, 0.004, d.y);
      c += uSunCol * (disk * 9.0 + pow(s, 900.0) * 1.2);
      if (d.y < 0.0) c = mix(c, uHorizon * 0.7, clamp(-d.y * 6.0, 0.0, 1.0));
      gl_FragColor = vec4(c, 1.0);
    }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), mat);
  m.frustumCulled = false; m.renderOrder = -10; scene.add(m);
  return m;
}

export class Env {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer; this.exposure = 1; this.key = '';
    this.sky = makeSky(scene);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sh = this.sun.shadow; sh.mapSize.set(2048, 2048); sh.camera.near = 1; sh.camera.far = 320; sh.bias = -0.0004; sh.normalBias = 0.05;
    scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1); scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0xffffff, U.uFog.value);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene(); this.envSky = makeSky(this.envScene);
    this.setSpan(34); this.dir = new THREE.Vector3();
  }
  setSpan(r) { const c = this.sun.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); }
  /** Blend between two presets. Rebuilds reflections only when the light has moved enough to notice. */
  set(a, b = a, t = 0) {
    const A = PRESETS[a], B = PRESETS[b], n = (k) => lerp(A[k], B[k], t), col = (u, k) => U[u].value.copy(A[k]).lerp(B[k], t);
    const az = n('az') * Math.PI / 180, el = n('el') * Math.PI / 180;
    U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    col('uSunCol', 'sun').multiplyScalar(n('sunI') / 3); col('uZenith', 'zenith'); col('uHorizon', 'horizon'); col('uMid', 'mid'); col('uCloud', 'cloud'); col('uDeep', 'deep'); col('uShallow', 'shallow');
    col('uGlow', 'glow').multiplyScalar(n('glowI')); U.uLights.value = n('lights');
    this.sun.color.copy(A.sun).lerp(B.sun, t); this.sun.intensity = n('sunI') * clamp((n('el') + 4) / 5);
    this.hemi.color.copy(U.uZenith.value).lerp(U.uMid.value, .5).lerp(U.uHorizon.value, .3); const g = this.hemi.color, l = (g.r + g.g + g.b) / 3; g.lerp(new THREE.Color(l, l, l), .6); this.hemi.groundColor.copy(U.uHorizon.value).multiplyScalar(.45); this.hemi.intensity = n('hemi');
    this.scene.fog.color.copy(U.uHorizon.value).lerp(U.uGlow.value, .12);
    this.exposure = n('exposure');
    const key = a + b + Math.round(t * 8);
    if (key !== this.key) {
      this.key = key; this.rt?.dispose();
      this.rt = this.pmrem.fromScene(this.envScene, 0, .1, 200); this.scene.environment = this.rt.texture; this.scene.environmentIntensity = .85;
    }
  }
  /** Keep the shadow box around the player, snapped to texels so edges do not crawl. */
  follow(x, y, z, camera) {
    const c = this.sun.shadow.camera, tx = (c.right - c.left) / 2048 * 4;
    this.dir.copy(U.uSunDir.value); this.dir.y = Math.max(this.dir.y, .1); this.dir.normalize();
    this.sun.target.position.set(Math.round(x / tx) * tx, y, Math.round(z / tx) * tx);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.dir, 160);
    this.sky.position.copy(camera.position);
  }
}
