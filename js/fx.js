// Spray, sand and dust: one pool of soft points with simple ballistics.
import * as THREE from 'three';
import { U } from './env.js';
const N = 3200;
export class Fx {
  constructor(scene) {
    this.i = 0; this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.dat = new Float32Array(N * 4); this.age = new Float32Array(N).fill(9); this.life = new Float32Array(N).fill(1); this.grav = new Float32Array(N);
    this.size = new Float32Array(N); this.seed = 1;
    const g = this.g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aDat', new THREE.BufferAttribute(this.dat, 4)); // rgb tint, a = alpha
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.sz = new Float32Array(N); this.al = new Float32Array(N);
    const m = this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...U, uPx: { value: 900 } },
      vertexShader: `attribute vec4 aDat; attribute float aSize; uniform float uPx; varying vec4 vD; varying float vS; void main(){ vD = aDat; vS = fract(position.x * 7.3 + position.z * 3.1); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = aDat.a <= 0.0 ? 0.0 : min(aSize * uPx / max(-p.z, 0.4), uPx * 0.5); vD.a *= smoothstep(0.3, 1.6, -p.z); }`,
      fragmentShader: `uniform vec3 uSunCol, uZenith, uHorizon; uniform sampler2D uNoise; varying vec4 vD; varying float vS; void main(){ vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float n = texture2D(uNoise, gl_PointCoord * 0.35 + vS).b; float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * vD.a; if (a < 0.01) discard; vec3 lit = mix(uZenith, uHorizon, 0.6) * 0.75 + uSunCol * 0.42 * (0.7 - q.y * 0.7); gl_FragColor = vec4(vD.rgb * lit, a); }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 5; scene.add(this.points);
  }
  r() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** Emit n points around p with velocity v, each with its own scatter. */
  emit(n, p, v, o = {}) {
    const { spread = 1, size = .3, life = .8, grav = 9.8, tint = [1, 1, 1], alpha = .7, box = .15 } = o;
    for (let k = 0; k < n; k++) {
      const i = this.i = (this.i + 1) % N, a = i * 3, r = () => this.r() * 2 - 1;
      this.pos[a] = p.x + r() * box; this.pos[a + 1] = p.y + r() * box; this.pos[a + 2] = p.z + r() * box;
      this.vel[a] = v.x + r() * spread; this.vel[a + 1] = v.y + r() * spread; this.vel[a + 2] = v.z + r() * spread;
      this.age[i] = 0; this.life[i] = life * (.6 + this.r() * .8); this.sz[i] = size * (.5 + this.r()); this.grav[i] = grav; this.dat.set(tint, i * 4); this.dat[i * 4 + 3] = alpha;
      this.al[i] = alpha;
    }
  }
  update(dt) {
    
    for (let i = 0; i < N; i++) {
      if (this.age[i] >= this.life[i]) { this.dat[i * 4 + 3] = 0; continue; }
      const a = i * 3, t = (this.age[i] += dt) / this.life[i], dr = Math.exp(-dt * 1.1);
      this.vel[a + 1] -= this.grav[i] * dt; this.vel[a] *= dr; this.vel[a + 2] *= dr;
      for (let k = 0; k < 3; k++) this.pos[a + k] += this.vel[a + k] * dt;
      this.size[i] = this.sz[i] * (.6 + t * .9); this.dat[i * 4 + 3] = this.al[i] * Math.max(0, 1 - t) ** 1.2;
    }
    for (const k of ['position', 'aDat', 'aSize']) this.g.attributes[k].needsUpdate = true;
  }
  clear() { this.age.fill(99); this.dat.fill(0); }
}
