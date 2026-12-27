import * as THREE from 'three';
import type { Level, Spot } from '../core/types';
import { STORY_H } from '../core/types';
import { approach } from './cutaway';

export const PITCH = Math.atan(Math.SQRT1_2);
const DIST = 130, MIN = 4.5, MAX = 28;
/** Shortest signed turn from a to b. */
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** True isometric camera: smooth follow, wheel zoom, quarter-turn rotation, look-ahead and shake. */
export class CameraRig {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  azimuth = Math.PI / 4;
  /** Half the visible height in metres. */
  zoom = 10.5;
  readonly focus = new THREE.Vector3();
  /** Horizontal direction from the player to the camera. */
  readonly toward = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
  /** Unit vector from the scene to the camera. */
  readonly eye = new THREE.Vector3();
  private target = Math.PI / 4;
  private wantZoom = 10.5;
  private look: { x: number; z: number } | null = null;
  private lx = 0; private lz = 0; private lead = { x: 0, z: 0 };
  private shakeAmt = 0; private started = false; private t = 0;
  private ray = new THREE.Raycaster(); private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); private v = new THREE.Vector3(); private ndc = new THREE.Vector2();

  rotate(d: 1 | -1) { this.target += (d * Math.PI) / 2; }
  setLookAhead(o: { x: number; z: number } | null) { this.look = o; }
  shake(a: number) { this.shakeAmt = Math.min(1.2, Math.max(this.shakeAmt, a)); }
  wheel(delta: number) { if (delta) this.wantZoom = Math.min(MAX, Math.max(MIN, this.wantZoom * Math.exp(delta * 0.0011))); }

  update(dt: number, s: { x: number; y: number; z: number; vx: number; vz: number; driving: boolean }, aspect: number) {
    this.t += dt; this.azimuth = approach(this.azimuth, this.target, 9, 0.25, dt); if (Math.abs(turn(this.azimuth, this.target)) < 1e-4) this.azimuth = this.target;
    const want = s.driving ? Math.max(this.wantZoom, 13.5 + Math.min(4, Math.hypot(s.vx, s.vz) * 0.36)) : this.look ? Math.max(this.wantZoom, 11.5) : this.wantZoom; this.zoom = approach(this.zoom, want, s.driving ? 2.2 : 8, 0.05, dt);
    const k = 1 - Math.exp(-dt * (this.look ? 5 : 7)); this.lx += ((this.look?.x ?? 0) - this.lx) * k; this.lz += ((this.look?.z ?? 0) - this.lz) * k;
    const lk = 1 - Math.exp(-dt * 1.8), gain = s.driving ? 0.75 : 0.28; this.lead.x += (s.vx * gain - this.lead.x) * lk; this.lead.z += (s.vz * gain - this.lead.z) * lk;
    const tx = s.x + this.lead.x, tz = s.z + this.lead.z, ty = s.y, jump = Math.hypot(tx - this.focus.x, tz - this.focus.z) > 25;
    if (!this.started || jump) { this.focus.set(tx, ty, tz); this.started = true; } else { const f = 1 - Math.exp(-dt * 9); this.focus.x += (tx - this.focus.x) * f; this.focus.z += (tz - this.focus.z) * f; this.focus.y += (ty - this.focus.y) * (1 - Math.exp(-dt * 6)); }
    this.shakeAmt *= Math.exp(-dt * 5.5); const q = this.shakeAmt * 0.16, jx = Math.sin(this.t * 71) * q, jy = Math.sin(this.t * 93 + 1.3) * q;
    this.toward.x = Math.sin(this.azimuth); this.toward.z = Math.cos(this.azimuth); const c = Math.cos(PITCH), y = Math.sin(PITCH); this.eye.set(this.toward.x * c, y, this.toward.z * c);
    const cx = this.focus.x + this.lx + this.toward.z * jx, cz = this.focus.z + this.lz - this.toward.x * jx, cy = this.focus.y + 0.7 + jy, cam = this.camera;
    cam.position.set(cx + this.eye.x * DIST, cy + this.eye.y * DIST, cz + this.eye.z * DIST); cam.lookAt(cx, cy, cz); cam.left = -this.zoom * aspect; cam.right = this.zoom * aspect; cam.top = this.zoom; cam.bottom = -this.zoom; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  /** Ground point the middle of the screen looks at. */
  centre(out: THREE.Vector3) { return out.set(this.focus.x + this.lx, this.focus.y, this.focus.z + this.lz); }
  pick(cx: number, cy: number, w: number, h: number, level: Level): Spot { this.ray.setFromCamera(this.ndc.set((cx / w) * 2 - 1, 1 - (cy / h) * 2), this.camera); this.plane.constant = -level * STORY_H; this.ray.ray.intersectPlane(this.plane, this.v); return { x: this.v.x, z: this.v.z, level }; }
  project(x: number, y: number, z: number, w: number, h: number) { const v = this.v.set(x, y, z).project(this.camera); return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, visible: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 }; }
}
