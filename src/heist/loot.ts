import * as THREE from 'three';
import type { GameContext } from '../core/context';
import { ITEMS } from '../data/items';
import type { Furniture, HeldItem, HouseId, ItemId, Level, Loot } from '../core/types';
import { seatAll, type Seat } from './layout';
import { itemGeometry, propScale, variantOf } from './props/items';
import { heistMaterial } from './vehicles/models';

/** One item of a batch, listed in `userData.parts` so the view can hide it with the wall it hangs on. */
export interface BatchPart { name: string; /** Where it hangs, unmoved when a picture swings aside. */ position: THREE.Vector3; cut(off: boolean): void }
interface Entry { loot: Loot; seat: Seat; mesh: THREE.Mesh; holder: Furniture | null; /** Painting that hides a safe: swings on its left edge. */ frame: Furniture | null; swing: number; small: boolean; shown: boolean; batch: THREE.BatchedMesh; slot: number; /** Its wall is lowered by the cutaway. */ cut: boolean }
export interface LootView {
  /** Current reach point; follows a painting that has been swung aside. */
  at(l: Loot, out: THREE.Vector3): THREE.Vector3;
  frameOf(l: Loot): Furniture | null;
  visible(l: Loot): boolean;
  /** Prop under the player's hand, or null. */
  setFocus(kind: 'loot' | 'dropped' | null, id: string | null): void;
  makeProp(item: ItemId, seed: string): THREE.Mesh;
  /** Where the carried item is right now, in world space. */
  carryPoint(out: THREE.Vector3): THREE.Vector3;
  /** Plays the short lift from where the item stood into the pack or the hands. Call before it is marked taken. */
  lift(l: Loot): void;
  update(dt: number): void;
  sync(): void;
}

const RIM = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(0xa9dcf0) }, uA: { value: 0 } },
  vertexShader: 'varying float vF; void main(){ vec3 n = normalize(normalMatrix * normal); vF = 1.0 - abs(n.z); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normal * 0.004, 1.0); }',
  fragmentShader: 'uniform vec3 uColor; uniform float uA; varying float vF; void main(){ gl_FragColor = vec4(uColor * (0.16 + 0.95 * vF * vF) * uA, 1.0); }',
});
const SPARKS = 24;

export function createLoot(ctx: GameContext): LootView {
  const { state, world, houses } = ctx, seats = seatAll(houses), entries = new Map<string, Entry>(), groups = new Map<string, THREE.Group>(), mat = heistMaterial();
  const groupFor = (h: HouseId, level: Level) => { const k = `${h}/${level}`; let g = groups.get(k); if (!g) { g = new THREE.Group(); g.name = `loot ${k}`; groups.set(k, g); ctx.view.add(g, level, h); } return g; };
  const makeProp = (item: ItemId, seed: string) => { const m = new THREE.Mesh(itemGeometry(item, variantOf(seed)), mat); m.castShadow = Math.max(...ITEMS[item].size) * propScale(item) > 0.2; m.receiveShadow = true; return m; };

  for (const h of houses) for (const loot of h.loot) {
    const seat = seats.get(loot.id)!, mesh = makeProp(loot.item, loot.id), holder = loot.container ? world.furniture.get(loot.container)! : null;
    const frame = holder ? null : h.furniture.find((f) => f.type === 'wall_frame' && f.conceals && f.level === loot.level && Math.hypot(f.x - loot.x, f.z - loot.z) < 0.3) ?? null;
    mesh.position.set(seat.x, seat.y, seat.z); mesh.rotation.y = seat.yaw; mesh.scale.setScalar(seat.scale); mesh.visible = false; mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.name = loot.id;
    entries.set(loot.id, { loot, seat, mesh, holder, frame, swing: 0, small: Math.max(...ITEMS[loot.item].size) < 0.42, shown: false, batch: null!, slot: 0, cut: false });
  }
  // Everything on one floor of one house draws in two calls: things that cast shadows, and things too small to. The meshes above stay out of the scene and only carry geometry and pose.
  const floors = new Map<string, Entry[]>(), left = new Map<THREE.BatchedMesh, number>();
  for (const e of entries.values()) { const k = `${e.loot.houseId}/${e.loot.level}/${e.mesh.castShadow}`, l = floors.get(k); if (l) l.push(e); else floors.set(k, [e]); }
  for (const list of floors.values()) {
    const shapes = new Set(list.map((e) => e.mesh.geometry)), ids = new Map<THREE.BufferGeometry, number>(); let verts = 0, idx = 0;
    for (const g of shapes) { verts += g.attributes.position.count; idx += g.index!.count; }
    const b = new THREE.BatchedMesh(list.length, verts, idx, mat); b.sortObjects = false; b.castShadow = list[0].mesh.castShadow; b.receiveShadow = true;
    for (const g of shapes) ids.set(g, b.addGeometry(g));
    for (const e of list) { e.batch = b; e.slot = b.addInstance(ids.get(e.mesh.geometry)!); b.setMatrixAt(e.slot, e.mesh.matrix); }
    // Bounds cover every item, shown or not, plus the reach of a picture swinging on its hinge.
    b.computeBoundingBox(); b.computeBoundingSphere(); b.boundingSphere!.radius += 1;
    for (const e of list) b.setVisibleAt(e.slot, false);
    b.userData.parts = list.map((e): BatchPart => ({ name: e.loot.id, position: e.mesh.position.clone(), cut: (off) => { e.cut = off; e.batch.setVisibleAt(e.slot, e.shown && !off); } }));
    b.visible = false; left.set(b, 0); groupFor(list[0].loot.houseId, list[0].loot.level).add(b);
  }

  const dropped = new Map<string, THREE.Mesh>();
  let carryId: string | null = null, carryMesh: THREE.Mesh | null = null, carryRig: THREE.Group | null = null, clock = 0, sinceSync = 1, pulse = 0;
  let focus: { kind: 'loot' | 'dropped'; id: string } | null = null;
  const rim = new THREE.Mesh(new THREE.BufferGeometry(), RIM); rim.visible = false; rim.frustumCulled = false; rim.renderOrder = 3; ctx.scene.add(rim);

  // Tiny glints on pocketable things nearby, so a ring on a nightstand can be noticed from the isometric camera.
  const sparkPos = new Float32Array(SPARKS * 3), sparkPhase = new Float32Array(SPARKS), sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage)); sparkGeo.setAttribute('aPhase', new THREE.BufferAttribute(sparkPhase, 1).setUsage(THREE.DynamicDrawUsage)); sparkGeo.setDrawRange(0, 0);
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uPx: { value: 1 } },
    vertexShader: 'attribute float aPhase; uniform float uT; uniform float uPx; varying float vA; void main(){ float t = fract(uT * 0.42 + aPhase); vA = smoothstep(0.0, 0.1, t) * (1.0 - smoothstep(0.1, 0.34, t)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = (9.0 + 13.0 * vA) * uPx; }',
    fragmentShader: 'varying float vA; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float r = length(p), s = max(0.0, 1.0 - abs(p.x) * 7.0) * max(0.0, 1.0 - abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 7.0) * max(0.0, 1.0 - abs(p.x)); float a = (s * 0.8 + exp(-r * r * 14.0)) * vA; if (a < 0.004) discard; gl_FragColor = vec4(vec3(1.0, 0.96, 0.84) * a, 1.0); }',
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat); sparks.frustumCulled = false; sparks.renderOrder = 4; ctx.scene.add(sparks);

  // Items on their way into the pack: a few reusable meshes that borrow the taken prop's geometry.
  const flights = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.visible = false; m.frustumCulled = false; ctx.scene.add(m); return { m, t: 1, heavy: false, turn: 0, from: new THREE.Vector3() }; });
  let nextFlight = 0; const aim = new THREE.Vector3();
  const fly = (dt: number) => {
    const p = state.player;
    for (const f of flights) {
      if (f.t >= 1) continue;
      f.t = Math.min(1, f.t + dt / (f.heavy ? 0.24 : 0.34)); if (f.t >= 1) { f.m.visible = false; continue; }
      const e = f.t * f.t * (3 - 2 * f.t), reach = f.heavy ? 0.4 : -0.14; aim.set(p.x + Math.sin(p.yaw) * reach, p.y + (f.heavy ? 0.75 : p.crouch ? 0.8 : 1.2), p.z + Math.cos(p.yaw) * reach);
      f.m.position.lerpVectors(f.from, aim, e); f.m.position.y += Math.sin(f.t * Math.PI) * (f.heavy ? 0.12 : 0.34); f.m.rotation.y = f.turn + e * (f.heavy ? 0.5 : 2.2);
      f.m.scale.setScalar(f.heavy ? 1 : 1 + Math.sin(f.t * Math.PI) * 0.25 - Math.max(0, e - 0.7) * 2.6);
    }
  };

  const all = [...entries.values()], framed = all.filter((e) => e.frame);
  const isOut = (e: Entry) => !e.loot.taken && (!e.holder || e.holder.opened || e.holder.spec.container === 'glass');
  const place = (e: Entry) => {
    const a = e.swing * 1.92, w = ITEMS[e.loot.item].size[0] / 2, s = e.seat, yaw = s.yaw - a;
    // Hinge on the picture's left edge, seen from the room.
    const hx = s.x - Math.cos(s.yaw) * w, hz = s.z + Math.sin(s.yaw) * w;
    e.mesh.position.set(hx + Math.cos(yaw) * w, s.y, hz - Math.sin(yaw) * w); e.mesh.rotation.y = yaw; e.mesh.updateMatrix(); e.batch.setMatrixAt(e.slot, e.mesh.matrix);
  };
  const sync = () => {
    sinceSync = 0;
    const p = state.player; let n = 0;
    for (const e of all) {
      const near = Math.abs(e.loot.x - p.x) < 24 && Math.abs(e.loot.z - p.z) < 24, show = isOut(e) && (!e.small || near);
      if (show !== e.shown) { e.shown = show; e.mesh.visible = show; e.batch.setVisibleAt(e.slot, show && !e.cut); const c = left.get(e.batch)! + (show ? 1 : -1); left.set(e.batch, c); e.batch.visible = c > 0; }
      if (show && e.small && n < SPARKS && e.loot.level === p.level && Math.abs(e.loot.x - p.x) < 6 && Math.abs(e.loot.z - p.z) < 6 && world.roomAt(p.x, p.z, p.level)?.id === e.loot.roomId) { const b = e.mesh.geometry.boundingBox!; sparkPos[n * 3] = e.seat.x; sparkPos[n * 3 + 1] = e.seat.y + b.max.y * 0.9; sparkPos[n * 3 + 2] = e.seat.z; sparkPhase[n] = (variantOf(e.loot.id) % 97) / 97; n++; }
    }
    if (n || sparkGeo.drawRange.count) { sparkGeo.setDrawRange(0, n); sparkGeo.attributes.position.needsUpdate = true; sparkGeo.attributes.aPhase.needsUpdate = true; }
    // Dropped goods.
    for (const d of state.dropped) if (!dropped.has(d.item.uid)) {
      const m = makeProp(d.item.item, d.item.lootId ?? d.item.uid), flat = ITEMS[d.item.item].category === 'art';
      m.position.set(d.x, world.groundY(d.x, d.z, d.level) + (flat ? 0.05 : 0), d.z); m.rotation.set(flat ? -Math.PI / 2 : 0, d.yaw, 0, 'YXZ'); if (flat) { const h = ITEMS[d.item.item].size[1] / 2; m.position.x += Math.sin(d.yaw) * h; m.position.z += Math.cos(d.yaw) * h; }
      dropped.set(d.item.uid, m); ctx.view.add(m, d.level, world.houseAt(d.x, d.z, d.level)?.id ?? null);
    }
    for (const [id, m] of dropped) if (!state.dropped.some((d) => d.item.uid === id)) { ctx.view.remove(m); dropped.delete(id); }
  };
  const syncCarry = () => {
    const c: HeldItem | null = state.carry;
    if ((c?.uid ?? null) === carryId || !ctx.thief) return;
    carryId = c?.uid ?? null; carryMesh = null; carryRig = null;
    if (!c) { ctx.thief.hold(null); return; }
    // The rig's origin sits between the hands: wide things are held at mid height and close to the chest.
    const [, h, d] = ITEMS[c.item].size; carryMesh = makeProp(c.item, c.lootId ?? c.uid); carryMesh.position.set(0, -h * 0.5, d * 0.3); carryRig = new THREE.Group(); carryRig.add(carryMesh); ctx.thief.hold(carryRig);
  };

  return {
    at(l, out) { const e = entries.get(l.id)!; return out.copy(e.mesh.position); },
    frameOf: (l) => entries.get(l.id)?.frame ?? null,
    visible: (l) => { const e = entries.get(l.id); return !!e && isOut(e); },
    setFocus(kind, id) { if (kind === null || id === null) { focus = null; return; } if (focus?.id !== id) { focus = { kind, id }; pulse = 0; } },
    lift(l) { const e = entries.get(l.id); if (!e) return; const f = flights[nextFlight++ % flights.length]; f.m.geometry = e.mesh.geometry; f.from.copy(e.mesh.position); f.turn = e.mesh.rotation.y; f.heavy = ITEMS[l.item].heavy; f.t = 0; f.m.position.copy(f.from); f.m.scale.setScalar(1); f.m.visible = true; },
    makeProp, sync,
    carryPoint(out) { if (carryMesh) { carryMesh.updateWorldMatrix(true, false); return out.setFromMatrixPosition(carryMesh.matrixWorld); } const p = state.player; return out.set(p.x + Math.sin(p.yaw) * 0.5, p.y + 0.9, p.z + Math.cos(p.yaw) * 0.5); },
    update(dt) {
      clock += dt; sinceSync += dt; if (sinceSync > 0.12) sync();
      syncCarry(); fly(dt);
      for (const e of framed) { const want = e.frame!.moved ? 1 : 0; if (Math.abs(want - e.swing) > 0.001) { e.swing += (want - e.swing) * (1 - Math.exp(-dt * 7)); if (Math.abs(want - e.swing) < 0.002) e.swing = want; place(e); } }
      const m = focus ? (focus.kind === 'loot' ? entries.get(focus.id)?.mesh : dropped.get(focus.id)) : null;
      rim.visible = !!m && m.visible;
      if (m && rim.visible) { pulse += dt; m.updateWorldMatrix(true, false); rim.geometry = m.geometry; rim.matrixAutoUpdate = false; rim.matrix.copy(m.matrixWorld); rim.matrixWorldNeedsUpdate = true; RIM.uniforms.uA.value = Math.min(1, pulse * 6) * (0.72 + Math.sin(pulse * 4.5) * 0.18); }
      sparkMat.uniforms.uT.value = clock; sparkMat.uniforms.uPx.value = ctx.renderer.getPixelRatio();
    },
  };
}
