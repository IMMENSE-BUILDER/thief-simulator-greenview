import * as THREE from 'three';
import type { HouseId, Level, VehicleState } from '../core/types';
import type { WorldModel } from '../core/world';
import { makeSoft } from './textures';

const MAX = 48;
interface Stander { x: number; z: number; level: Level; yaw?: number }

/** Soft contact shadows under people, animals and vehicles, so they stand on the ground even away from any lamp. */
export class Blobs {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  private n = 0;

  constructor(private world: WorldModel) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + uv.getX(i) * 0.5, 0.5 + uv.getY(i) * 0.5);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x000000, map: makeSoft(), transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), MAX); this.mesh.name = 'contact shadows'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  private put(x: number, y: number, z: number, yaw: number, w: number, d: number) { if (this.n < MAX) this.mesh.setMatrixAt(this.n++, this.m.compose(this.p.set(x, y + 0.022, z), this.q.setFromAxisAngle(this.up, yaw), this.s.set(w, 1, d))); }
  update(player: (Stander & { y: number }) | null, npcs: readonly (Stander & { kind: string; state: string; activity: string })[], cars: Record<string, VehicleState>, shows: (h: HouseId | null, level: Level, y: number) => boolean) {
    this.n = 0; if (player) this.put(player.x, player.y, player.z, 0, 0.95, 0.95);
    for (const c of npcs) { const y = this.world.groundY(c.x, c.z, c.level); if (c.state !== 'away' && !/sleep|bed|hiding/i.test(c.activity) && shows(this.world.houseAt(c.x, c.z, c.level)?.id ?? null, c.level, y)) this.put(c.x, y, c.z, c.yaw ?? 0, c.kind === 'dog' ? 0.6 : 0.95, c.kind === 'dog' ? 1.15 : 0.95); }
    for (const v of Object.values(cars)) if (v.available) this.put(v.x, 0, v.z, v.yaw, 3, 6.4);
    this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
