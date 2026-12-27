import * as THREE from 'three';
import { daylight } from '../../core/clock';
import type { GameContext } from '../../core/context';
import { makeNoise } from '../../core/noise';
import { STREET } from '../../data/compile';
import { ITEMS } from '../../data/items';
import type { HouseId, LightSource, VehicleState } from '../../core/types';
import type { LootView } from '../loot';
import { NOISE } from '../rules';
import { buildSports, buildVan, coachMaterial, contactShadow, heistMaterial, type VehicleModel } from './models';
import { createReflections } from '../props/reflections';
import { packBay } from './packing';
import { BODY_POINT, collide, drive, pushFromBody, restingMotion, SPECS, type DriveInput, type Motion } from './physics';

interface Rig { id: string; model: VehicleModel; motion: Motion; house: HouseId | null; doors: number; load: Map<string, { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; turn: number; t: number }>; loadKey: string; pitch: number; roll: number; vPitch: number; vRoll: number; lastSpeed: number; spin: number; throttle: number; braking: boolean; shown: boolean }
export interface Vehicles {
  update(dt: number): void;
  enter(id: string): void;
  /** Null when there is no room to get out. */
  exit(): boolean;
  toggleTrunk(id: string): void;
  rear(id: string): { x: number; z: number };
  cab(id: string, side: 1 | -1): { x: number; z: number };
  /** World position an item flies from when it is put in the back. */
  loadFrom(uid: string, from: THREE.Vector3): void;
  readonly speed: number;
  headlights: boolean;
  reset(): void;
  /** Push a walking circle out of parked vehicles. */
  pushOut(p: { x: number; z: number }, r: number): boolean;
}
const LAMP_R = 0.16;

export function createVehicles(ctx: GameContext, loot: LootView, onGate: (id: string) => void): Vehicles {
  const { state, input, world, view, audio } = ctx;
  const mk = (id: string, model: VehicleModel): Rig => { const s = state.vehicles[id]; model.group.add(contactShadow(SPECS[s.kind].halfW * 2, SPECS[s.kind].halfL * 2)); view.add(model.group, 0, null); model.group.name = id; return { id, model, motion: restingMotion(s.x, s.z, s.yaw), house: null, doors: 0, load: new Map(), loadKey: '', pitch: 0, roll: 0, vPitch: 0, vRoll: 0, lastSpeed: 0, spin: 0, throttle: 0, braking: false, shown: true }; };
  const rigs: Record<string, Rig> = { van: mk('van', buildVan()), sports: mk('sports', buildSports()) };

  // One real headlight and one cargo light serve both vehicles; intensity, not visibility, switches them so shaders never recompile.
  const head = new THREE.SpotLight(0xffe9c8, 0, 24, 0.62, 0.75, 1.25), dome = new THREE.PointLight(0xffd9a0, 0, 5.5, 1.6); head.castShadow = false; ctx.scene.add(head, head.target, dome);
  const lit = [6.5, 12].map((_, i): LightSource => ctx.lights.add({ id: `vehicle.beam${i}`, kind: 'vehicle', houseId: null, roomId: null, level: 0, x: 0, y: 0.9, z: 0, radius: i ? 6 : 5, intensity: i ? 0.55 : 0.85, color: 0xffe9c8, on: false, power: null }));
  const out = { x: 0, z: 0 }, idle: DriveInput = { throttle: 0, steer: 0, handbrake: false }, drivePad: DriveInput = { throttle: 0, steer: 0, handbrake: false };
  const pending = new Map<string, THREE.Vector3>(), sky = createReflections(ctx.renderer), paint = coachMaterial(), goods = heistMaterial(); goods.envMap = sky.night; goods.envMapIntensity = 0.55; paint.envMap = sky.night;
  let noiseT = 0, hornT = 0, warned = 0, leaving = false, headlights = true, current: Rig | null = null;

  const resolve = (x: number, z: number, r: number, o: { x: number; z: number }) => {
    const m = world.move(x, z, 0, 0, 0, r); let px = m.x, pz = m.z;
    for (let i = 0; i < STREET.lamps.length; i++) { const lamp = STREET.lamps[i], lx = lamp[0], lz = lamp[1], dx = px - lx, dz = pz - lz; if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue; const d = Math.hypot(dx, dz); if (d < r + LAMP_R && d > 1e-4) { px = lx + (dx / d) * (r + LAMP_R); pz = lz + (dz / d) * (r + LAMP_R); } }
    for (let i = 0; i < ctx.ai.npcs.length; i++) { const n = ctx.ai.npcs[i]; if (n.level !== 0 || n.state === 'away') continue; const dx = px - n.x, dz = pz - n.z; if (Math.abs(dx) > 2 || Math.abs(dz) > 2) continue; const d = Math.hypot(dx, dz); if (d < r + 0.3 && d > 1e-4) { px = n.x + (dx / d) * (r + 0.3); pz = n.z + (dz / d) * (r + 0.3); } }
    for (const c of ctx.ai.policeCars) if (pushFromBody(c, SPECS.sports, px, pz, r, out)) { px = out.x; pz = out.z; }
    for (const id in rigs) { const q = rigs[id]; if (q !== current && q.shown && pushFromBody(q.motion, SPECS[state.vehicles[id].kind], px, pz, r, out)) { px = out.x; pz = out.z; } }
    if (state.police.roadblock && px > STREET.gateX - 3) px = STREET.gateX - 3;
    o.x = px; o.z = pz;
  };

  const syncLoad = (r: Rig, v: VehicleState) => {
    if (!r.model.bay) return;
    const heavy = v.trunk.filter((i) => ITEMS[i.item].heavy), key = heavy.map((i) => i.uid).join('|');
    if (key === r.loadKey) return;
    r.loadKey = key;
    for (const [uid, e] of r.load) if (!heavy.some((i) => i.uid === uid)) { e.mesh.removeFromParent(); r.load.delete(uid); }
    const seats = packBay(heavy.map((i) => ITEMS[i.item].size));
    heavy.forEach((it, i) => {
      const s = seats[i], to = new THREE.Vector3(s.x, s.y, s.z), e = r.load.get(it.uid);
      if (e) { if (e.to.distanceToSquared(to) > 1e-4) { e.from.copy(e.mesh.position); e.to.copy(to); e.t = 0; } e.turn = s.turn ? Math.PI / 2 : Math.PI; return; }
      const mesh = loot.makeProp(it.item, it.lootId ?? it.uid), from = pending.get(it.uid); r.model.bay!.add(mesh);
      const start = from ? r.model.bay!.worldToLocal(from.clone()) : to.clone(); pending.delete(it.uid);
      mesh.position.copy(start); r.load.set(it.uid, { mesh, from: start, to, turn: s.turn ? Math.PI / 2 : Math.PI, t: from ? 0 : 1 });
      if (!from) mesh.rotation.y = s.turn ? Math.PI / 2 : Math.PI;
    });
  };

  const driveCurrent = (r: Rig, v: VehicleState, dt: number) => {
    const p = state.player, m = r.motion, spec = SPECS[v.kind];
    drivePad.throttle = +input.down('up') - +input.down('down'); drivePad.steer = +input.down('left') - +input.down('right'); drivePad.handbrake = input.down('use');
    if (input.pressed('flashlight')) { headlights = !headlights; audio.play('switch'); }
    const surf = world.surfaceAt(m.x, m.z, 0), drag = surf === 'grass' || surf === 'dirt' ? 1 : surf === 'gravel' ? 0.45 : 0;
    r.braking = drivePad.handbrake || (drivePad.throttle !== 0 && Math.abs(m.speed) > 0.3 && Math.sign(drivePad.throttle) !== Math.sign(m.speed));
    r.throttle += ((r.braking ? 0 : Math.abs(drivePad.throttle)) - r.throttle) * (1 - Math.exp(-dt * 5));
    drive(m, spec, drivePad, dt, drag);
    const hit = collide(m, spec, resolve);
    if (hit > 1.2) { view.shake(Math.min(0.5, hit * 0.06)); audio.play(hit > 4 ? 'crowbar' : 'drop_heavy', { x: m.x, z: m.z, volume: Math.min(1, hit * 0.14), rate: 0.7 }); makeNoise(ctx, 'drop', m.x, m.z, 0, 5 + hit * 1.8); r.vPitch -= hit * 0.12; }
    v.x = m.x; v.z = m.z; v.yaw = Math.atan2(Math.sin(m.yaw), Math.cos(m.yaw)); v.speed = m.speed;
    p.x = m.x; p.z = m.z; p.y = 0; p.level = 0; p.yaw = m.yaw; p.speed = Math.abs(m.speed);
    noiseT -= dt; if (noiseT <= 0) { noiseT = 0.55; makeNoise(ctx, 'engine', m.x, m.z, 0, (v.kind === 'van' ? 4.5 : 6) + Math.abs(m.speed) * 1.05 + r.throttle * 4 + drag * 1.5); }
    hornT -= dt; if (input.pressed('horn') && hornT <= 0) { hornT = 0.5; audio.play('horn', { x: m.x, z: m.z, rate: v.kind === 'van' ? 0.85 : 1.1 }); makeNoise(ctx, 'horn', m.x, m.z, 0, NOISE.horn); }
    const rpm = 0.72 + Math.min(1, Math.abs(m.speed) / spec.maxFwd) * 0.75 + r.throttle * 0.28; audio.loop('engine', 0.32 + r.throttle * 0.3, { key: r.id, x: m.x, z: m.z, rate: rpm * (v.kind === 'van' ? 0.9 : 1.25) });
    warned -= dt;
    if (state.police.roadblock && m.x > STREET.gateX - 9 && warned <= 0) { warned = 5; ctx.ui.toast('Roadblock at the gate. Lie low until the search ends', 'bad'); }
    if (!leaving && m.x > STREET.gateX && !state.police.roadblock) { leaving = true; onGate(r.id); }
  };

  const animate = (r: Rig, v: VehicleState, dt: number) => {
    const { model: M, motion: m } = r, driven = current === r, night = daylight(state.time) < 0.55, on = driven && headlights && night;
    M.group.position.set(m.x, 0, m.z); M.group.rotation.y = m.yaw;
    const house = world.houseAt(m.x, m.z, 0)?.id ?? null; if (house !== r.house) { r.house = house; view.setLevel(M.group, 0, house); }
    const acc = dt > 0 ? (m.speed - r.lastSpeed) / dt : 0; r.lastSpeed = m.speed;
    r.vPitch += (-acc * 0.0045 - r.pitch) * dt * 90 - r.vPitch * dt * 9; r.vRoll += (m.yawRate * m.speed * 0.0075 - r.roll) * dt * 80 - r.vRoll * dt * 8; r.pitch += r.vPitch * dt; r.roll += r.vRoll * dt;
    M.body.rotation.x = Math.max(-0.05, Math.min(0.05, r.pitch)); M.body.rotation.z = Math.max(-0.06, Math.min(0.06, r.roll)); M.body.position.y = driven ? Math.sin(state.time * 160) * 0.0015 : 0;
    r.spin += (m.speed / M.wheelR) * dt;
    for (const w of M.wheels) { if (w.front) w.steer.rotation.y = m.wheel; w.spin.rotation.x = w.steer.position.x < 0 ? -r.spin : r.spin; }
    r.doors += ((v.trunkOpen ? 1 : 0) - r.doors) * (1 - Math.exp(-dt * (v.trunkOpen ? 6 : 9))); if (M.doors.length) { M.doors[0].rotation.y = -r.doors * 1.86; M.doors[1].rotation.y = r.doors * 1.8; }
    M.driver.visible = driven;
    M.lamps.head.color.setHex(on ? 0xfff4dc : 0x59636b).multiplyScalar(on ? 2.4 : 1);
    M.lamps.tail.color.setHex(0xff2414).multiplyScalar(driven && r.braking ? 2.6 : on ? 0.9 : 0.2);
    M.lamps.reverse.color.setHex(0xffffff).multiplyScalar(driven && m.speed < -0.15 ? 1.8 : 0.35);
    if (M.lamps.dome) M.lamps.dome.color.setHex(0xffe2b0).multiplyScalar(0.3 + r.doors * 2);
    M.beams.visible = on; if (on) (M.beams.material as THREE.ShaderMaterial).uniforms.uPower.value = 1 - daylight(state.time);
    for (const e of r.load.values()) if (e.t < 1) { e.t = Math.min(1, e.t + dt * 2.3); const k = e.t * e.t * (3 - 2 * e.t); e.mesh.position.lerpVectors(e.from, e.to, k); e.mesh.position.y += Math.sin(k * Math.PI) * 0.28; e.mesh.rotation.y = e.turn; }
  };

  return {
    get speed() { return current ? Math.abs(current.motion.speed) : 0; },
    get headlights() { return headlights; }, set headlights(v) { headlights = v; },
    rear: (id) => { const v = state.vehicles[id]; return BODY_POINT(v, 0, -SPECS[v.kind].halfL - 0.75); },
    cab: (id, side) => { const v = state.vehicles[id]; return BODY_POINT(v, side * (SPECS[v.kind].halfW + 0.45), v.kind === 'van' ? 1.1 : 0.05); },
    loadFrom(uid, from) { pending.set(uid, from.clone()); },
    enter(id) {
      const v = state.vehicles[id], p = state.player; current = rigs[id]; p.vehicle = id; p.crouch = false; p.flashlight = false; headlights = true; noiseT = 0.2;
      if (v.trunkOpen) { v.trunkOpen = false; audio.play('car_door', { x: v.x, z: v.z, rate: 0.8 }); }
      audio.play('car_door', { x: v.x, z: v.z }); audio.play('car_start', { x: v.x, z: v.z }); makeNoise(ctx, 'engine', v.x, v.z, 0, 8);
    },
    exit() {
      if (!current) return true;
      const v = state.vehicles[current.id], p = state.player, spec = SPECS[v.kind];
      for (const [side, fwd] of [[spec.halfW + 0.42, 0.9], [-spec.halfW - 0.42, 0.9], [spec.halfW + 0.42, -0.8], [-spec.halfW - 0.42, -0.8], [0, -spec.halfL - 0.5], [0, spec.halfL + 0.5]]) {
        const q = BODY_POINT(v, side, fwd);
        if (world.hits(q.x, q.z, 0, 0.3) || !world.see(v.x, v.z, 1, q.x, q.z, 1, 0)) continue;
        p.vehicle = null; p.x = q.x; p.z = q.z; p.y = 0; p.level = 0; p.speed = 0; p.yaw = Math.atan2(q.x - v.x, q.z - v.z);
        current.motion.speed = 0; current.motion.slip = 0; current.motion.yawRate = 0; v.speed = 0; current.braking = false; current.throttle = 0;
        audio.loop('engine', 0, { key: current.id }); audio.play('car_door', { x: v.x, z: v.z }); makeNoise(ctx, 'door', v.x, v.z, 0, NOISE.vehicleDoor); current = null; return true;
      }
      return false;
    },
    toggleTrunk(id) { const v = state.vehicles[id], r = BODY_POINT(v, 0, -2.6); v.trunkOpen = !v.trunkOpen; audio.play('car_door', { x: r.x, z: r.z, rate: v.trunkOpen ? 0.92 : 0.78 }); makeNoise(ctx, 'door', r.x, r.z, 0, NOISE.trunk); },
    pushOut(p, radius) { let moved = false; for (const id in rigs) { const v = state.vehicles[id]; if (rigs[id].shown && rigs[id] !== current && pushFromBody(v, SPECS[v.kind], p.x, p.z, radius, out)) { p.x = out.x; p.z = out.z; moved = true; } } return moved; },
    update(dt) {
      const p = state.player;
      if (current && p.vehicle !== current.id) { audio.loop('engine', 0, { key: current.id }); current = null; }
      if (!current && p.vehicle && rigs[p.vehicle]) current = rigs[p.vehicle];
      for (const id in rigs) {
        const r = rigs[id], v = state.vehicles[id];
        if (r.shown !== v.available) { r.shown = v.available; r.model.group.visible = v.available; }
        if (!v.available) continue;
        if (r === current) driveCurrent(r, v, dt);
        else { if (Math.abs(r.motion.x - v.x) + Math.abs(r.motion.z - v.z) > 0.001) { Object.assign(r.motion, restingMotion(v.x, v.z, v.yaw)); r.lastSpeed = 0; } drive(r.motion, SPECS[v.kind], idle, 0); }
        syncLoad(r, v); animate(r, v, dt);
      }
      const sun = daylight(state.time), map = sun > 0.35 ? sky.day : sky.night; if (paint.envMap !== map) paint.envMap = map; paint.envMapIntensity = sun > 0.35 ? 0.35 + sun * 0.5 : 1.1;
      const r = current, on = !!r && headlights && daylight(state.time) < 0.55;
      if (r && on) {
        const s = Math.sin(r.motion.yaw), c = Math.cos(r.motion.yaw), z = r.model.headZ - 0.1; head.position.set(r.motion.x + s * z, r.model.headY + 0.35, r.motion.z + c * z); head.target.position.set(r.motion.x + s * (z + 9), 0, r.motion.z + c * (z + 9));
        head.intensity = 95 * (1 - daylight(state.time)); for (let i = 0; i < lit.length; i++) { const l = lit[i], d = z + 4 + i * 5.5; l.x = r.motion.x + s * d; l.z = r.motion.z + c * d; l.on = true; }
      } else { head.intensity = 0; for (const l of lit) l.on = false; }
      const van = rigs.van; if (van.doors > 0.02 && van.shown) { const q = BODY_POINT(van.motion, 0, -1.9); dome.position.set(q.x, 1.85, q.z); dome.intensity = van.doors * (4.5 - daylight(state.time) * 2.5); } else dome.intensity = 0;
    },
    reset() {
      if (current) audio.loop('engine', 0, { key: current.id });
      current = null; leaving = false; headlights = true; pending.clear();
      for (const id in rigs) { const r = rigs[id], v = state.vehicles[id]; Object.assign(r.motion, restingMotion(v.x, v.z, v.yaw)); r.doors = v.trunkOpen ? 1 : 0; r.pitch = r.roll = r.vPitch = r.vRoll = r.lastSpeed = r.throttle = 0; r.braking = false; }
    },
  };
}
