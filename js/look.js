// The "You" screen: your surfer on the sand south of the pier, turning slowly in the sun.
import * as THREE from 'three';
import { sandY, damp } from './util.js';
import { makeBoard } from './props.js';
import { newPose, standPose, wearing } from './people.js';

const S0 = 947, X0 = 74;
export class Look {
  constructor(g) { this.g = g; this.P = newPose(); this.m = new THREE.Matrix4(); this.pos = new THREE.Vector3(X0, sandY(X0, S0) + .13, -S0); this.boards = {}; for (const k of ['foam', 'short', 'long']) { const b = this.boards[k] = makeBoard(k); b.visible = false; g.view.scene.add(b); } this.yaw = .5; this.st = 'look'; }
  start() { const { look, board } = this.g.ui.save; this.t = 0; this.done = false; for (let i = 0; i < this.g.people.cap; i++) this.g.people.hide(i); this.g.env.set('golden'); this.g.env.setSpan(8); this.dress(); for (const k in this.boards) { const b = this.boards[k], L = b.userData.B.len; b.visible = k === board; b.position.set(X0 - .62, this.pos.y + L / 2 - .2, -S0 + .5); b.rotation.set(Math.PI / 2 + .08, 0, 0, 'YXZ'); b.rotateY(-.10); b.rotateZ(Math.PI + .25); } this.focus = this.pos; }
  dress() { this.g.people.dress(0, wearing(this.g.ui.save.look)); }
  update(dt) {
    this.t += dt; this.yaw = damp(this.yaw, .05 + .6 * Math.sin(this.t * .45), 3, dt); this.m.makeRotationY(Math.PI * 0 + this.yaw).setPosition(this.pos); standPose(this.P, this.t); const P = this.g.people; P.pose(0, this.m, this.P); P.flush();
    const C = this.g.view.cam, tall = C.aspect < 1; C.position.set(X0 - .35, this.pos.y + 1.25, -S0 - (tall ? 4.9 : 3.7)); C.up.set(0, 1, 0); this.g.view.fov(40); C.fov0 = 40; C.lookAt(X0 - .1, this.pos.y + (tall ? .55 : .98), -S0);
  }
  stop() { for (const k in this.boards) this.boards[k].visible = false; }
}
