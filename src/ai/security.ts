import * as THREE from 'three';
import type { BreakerDef, CctvDef, CctvView, HouseId, LaserDef, LightSource } from '../core/types';
import { BODY_MATERIAL, SkinBuilder } from '../characters/mesh';
import { FONT, paint } from './canvas';
import type { Guard } from './guard';
import { angleDiff } from './perception';
import type { Resident } from './resident';
import { shouldArm } from './schedule';
import { dist, type Sim } from './sim';

const RAYS = 26, STEPS = 90, ENTRY_DELAY = [22, 18, 14, 11];
const camConeMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uHeat: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'attribute vec2 aFan; varying vec2 vFan; void main() { vFan = aFan; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform float uHeat, uTime; varying vec2 vFan;
void main() {
  float edge = smoothstep(0.42, 0.5, abs(vFan.y - 0.5)), far = smoothstep(0.93, 1.0, vFan.x), scan = smoothstep(0.96, 1.0, sin(vFan.x * 26.0 - uTime * 4.0));
  float a = mix(0.2, 0.06, vFan.x) + edge * 0.16 + far * 0.2 + scan * 0.04;
  vec3 c = mix(vec3(0.85, 0.02, 0.015), vec3(1.0, 0.1, 0.02), uHeat * (0.6 + 0.4 * sin(uTime * 14.0)));
  gl_FragColor = vec4(c, a * (0.7 + uHeat * 0.4));
  #include <colorspace_fragment>
}`,
});
const jamMaterial = () => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uLeft: { value: 1 }, uText: { value: null as THREE.Texture | null } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy; gl_Position = projectionMatrix * p; }',
  fragmentShader: `uniform float uTime, uLeft; uniform sampler2D uText; varying vec2 vUv;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p), a = atan(p.x, p.y) / 6.2831853 + 0.5, n = h(floor(p * 34.0) + floor(uTime * 22.0));
  float ring = smoothstep(0.74, 0.77, r) * (1.0 - smoothstep(0.86, 0.89, r)), on = step(a, uLeft);
  float noise = (1.0 - smoothstep(0.6, 0.98, r)) * n * 0.45, spark = step(0.985, h(vec2(floor(a * 60.0), floor(uTime * 18.0)))) * step(0.6, r) * step(r, 0.99);
  vec4 t = texture2D(uText, vUv);
  vec3 c = mix(vec3(0.25, 0.75, 1.0), vec3(1.0), max(t.a, spark));
  float alpha = max(max(ring * (0.22 + 0.7 * on), noise * step(r, 0.72)), max(t.a, spark * 0.8));
  gl_FragColor = vec4(c, alpha);
  #include <colorspace_fragment>
}`,
});

let camGeo: { mount: THREE.BufferGeometry; head: THREE.BufferGeometry; led: THREE.BufferGeometry } | null = null;
function cameraGeometry() {
  if (camGeo) return camGeo;
  const m = new SkinBuilder(), h = new SkinBuilder(), white = { color: 0xcfd3d6, rough: 0.4 };
  m.box(0, 0.14, -0.2, 0.16, 0.2, 0.05, white, 0); m.box(0, 0.12, -0.1, 0.045, 0.045, 0.22, white, 0); m.ball(0, 0.1, 0, 0.045, 0.045, 0.045, { color: 0x8c9296, rough: 0.4 }, 0);
  h.loft([[-0.14, 0.045, 0.045], [-0.12, 0.065, 0.06], [0.2, 0.068, 0.062], [0.23, 0.062, 0.056]].map(([z, rx, rz]) => ({ z, y: 0, rx, rz, n: 4 })), { axis: 'z', color: 0xd6d9db, rough: 0.35, segs: 18 });
  h.box(0, 0.075, 0.05, 0.165, 0.014, 0.42, { color: 0xe2e4e5, rough: 0.35 }, 0); h.box(0, 0.045, 0.05, 0.168, 0.05, 0.4, { color: 0xb9bdc0, rough: 0.4 }, 0);
  h.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 18).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(0, -0.004, 0.235), { color: 0x0a0b0d, rough: 0.2 }, 0); h.ball(0, -0.004, 0.238, 0.034, 0.034, 0.022, { color: 0x24060a, rough: 0.05, metal: 0.3 }, 0, 12);
  h.strap([[0, -0.03, -0.12], [0, -0.09, -0.17], [0, 0.02, -0.21], [0, 0.1, -0.2]], 0.014, 0.012, { color: 0x121315 }, 0, () => new THREE.Vector3(1, 0, 0));
  return (camGeo = { mount: m.build(0.5, 0), head: h.build(0.5, 0), led: new THREE.SphereGeometry(0.014, 8, 6).translate(0.03, 0.028, 0.236) });
}

class Camera implements CctvView {
  active = true; jammedFor = 0; detecting = 0;
  private jamTotal = 1;
  /** Seconds the player must stay out of view before the camera reports a new sighting. */
  private reported = 0;
  private readonly group = new THREE.Group(); private readonly head = new THREE.Group();
  private readonly led = new THREE.MeshBasicMaterial();
  private readonly cone: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private table: Float32Array | null = null;
  private jam: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private shown = -1;
  private readonly floorY: number;
  yaw: number;
  constructor(private sim: Sim, readonly def: CctvDef) {
    this.yaw = def.yaw; this.floorY = def.y - def.level * 3;
    const g = cameraGeometry(), mount = new THREE.Mesh(g.mount, BODY_MATERIAL), head = new THREE.Mesh(g.head, BODY_MATERIAL), led = new THREE.Mesh(g.led, this.led);
    head.castShadow = true; mount.rotation.y = def.yaw; this.head.add(head, led); this.head.rotation.order = 'YXZ';
    const geo = new THREE.BufferGeometry(), n = RAYS + 1, idx: number[] = [], fan = new Float32Array((n * 2 + 1) * 2);
    // vertex 0..RAYS apex copies, then the ground arc, then the foot of the camera
    for (let i = 0; i < n; i++) { fan.set([0, i / RAYS], i * 2); fan.set([1, i / RAYS], (n + i) * 2); if (i < RAYS) idx.push(i, n + i, n + i + 1, n * 2, n + i, n + i + 1); }
    fan.set([0.05, 0.5], n * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n * 2 + 1) * 3), 3)); geo.setAttribute('aFan', new THREE.BufferAttribute(fan, 2)); geo.setIndex(idx);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1.5, 0), def.range + 1);
    this.cone = new THREE.Mesh(geo, camConeMaterial()); this.cone.renderOrder = 4;
    this.group.position.set(def.x, def.y, def.z); this.group.add(mount, this.head, this.cone);
    const inside = sim.ctx.world.houseAt(def.x + Math.sin(def.yaw) * 0.6, def.z + Math.cos(def.yaw) * 0.6, def.level);
    sim.ctx.view.add(this.group, def.level, inside?.id ?? null);
  }
  invalidate() { this.table = null; }
  private get half() { return this.def.sweep + this.def.fov / 2 + 0.5; }
  /** Clear distance at a yaw, from a table of rays that is rebuilt only when a door moves. */
  private reach(yaw: number): number {
    const d = this.def;
    if (!this.table) { this.table = new Float32Array(STEPS + 1); for (let i = 0; i <= STEPS; i++) { const a = d.yaw - this.half + (i / STEPS) * this.half * 2; this.table[i] = this.sim.ctx.world.sightRange(d.x + Math.sin(d.yaw) * 0.15, d.z + Math.cos(d.yaw) * 0.15, Math.min(this.floorY, 2.6), a, d.range, d.level, 0.5); } }
    const u = Math.min(STEPS - 0.001, Math.max(0, ((angleDiff(yaw, d.yaw) + this.half) / (this.half * 2)) * STEPS)), i = Math.floor(u);
    return this.table[i] + (this.table[i + 1] - this.table[i]) * (u - i);
  }
  reset() { this.jammedFor = 0; this.reported = 0; this.detecting = 0; this.yaw = this.def.yaw; }
  setJam(s: number) { this.jammedFor = s; this.jamTotal = s; this.detecting = 0; }
  step(dt: number) {
    const { sim, def: d } = this, { state, world, lights } = sim.ctx, p = state.player;
    this.jammedFor = Math.max(0, this.jammedFor - dt);
    this.active = lights.powered(d.houseId, d.power) && this.jammedFor <= 0;
    if (!this.active) { this.detecting = Math.max(0, this.detecting - dt); return; }
    const gap = dist(d, p), to = Math.atan2(p.x - d.x, p.z - d.z), off = angleDiff(to, this.yaw);
    let seen = false;
    if (state.mode === 'playing' && !p.hiddenIn && !sim.caught && p.level === d.level && gap < d.range && Math.abs(off) < d.fov / 2 && gap < this.reach(to) + 0.25) {
      const lot = world.lotAt(p.x, p.z);
      seen = (lot?.id === d.houseId || !!state.carry) && world.see(d.x + Math.sin(d.yaw) * 0.15, d.z + Math.cos(d.yaw) * 0.15, Math.min(this.floorY, 2.6), p.x, p.z, p.crouch ? 0.75 : 1.4, d.level) && p.visibility > 0.045;
    }
    if (!seen) this.reported = Math.max(0, this.reported - dt);
    if (seen) this.detecting = Math.min(1, this.detecting + dt * (0.34 + 0.75 * Math.sqrt(p.visibility)) * (1.25 - 0.5 * (gap / d.range))); else this.detecting = Math.max(0, this.detecting - dt * 0.4);
    // The head stops sweeping and follows once something catches its eye.
    const sweep = d.yaw + Math.sin(sim.now * ((Math.PI * 2) / d.period) + d.x) * d.sweep, want = seen && this.detecting > 0.12 ? d.yaw + Math.max(-d.sweep - 0.3, Math.min(d.sweep + 0.3, angleDiff(to, d.yaw))) : sweep;
    this.yaw += angleDiff(want, this.yaw) * (1 - Math.exp(-dt * 4));
    if (this.detecting >= 1) { this.detecting = 0.55; const at = { x: p.x, z: p.z, level: p.level };
      if (this.reported > 0 && state.police.phase !== 'none') state.police.lastKnown = at; else { sim.spotted({ name: 'CCTV' }, d.houseId); sim.police.call(d.houseId, 'CCTV picked up an intruder', at); }
      this.reported = 8;
    }
  }
  animate(near: boolean) {
    this.head.rotation.y = this.yaw; this.head.rotation.x = this.active ? 0.34 : 0.75;
    const t = this.sim.now, blink = this.active ? (this.detecting > 0.1 ? Math.sin(t * 22) > 0 : Math.sin(t * 3 + this.def.x) > -0.3) : this.jammedFor > 0 && Math.random() > 0.6;
    this.led.color.setRGB(blink ? 5 : 0.15, blink ? 0.25 : 0.01, blink ? 0.2 : 0.01);
    this.cone.visible = this.active && near;
    if (this.cone.visible) {
      const pos = this.cone.geometry.getAttribute('position') as THREE.BufferAttribute, a = pos.array as Float32Array, n = RAYS + 1, down = -this.floorY + 0.07;
      for (let i = 0; i < n; i++) {
        const yaw = this.yaw + (i / RAYS - 0.5) * this.def.fov, r = this.reach(yaw), sx = Math.sin(this.yaw) * 0.24, sz = Math.cos(this.yaw) * 0.24;
        a[i * 3] = sx; a[i * 3 + 1] = -0.08; a[i * 3 + 2] = sz; a[(n + i) * 3] = Math.sin(yaw) * r; a[(n + i) * 3 + 1] = down; a[(n + i) * 3 + 2] = Math.cos(yaw) * r;
      }
      a[n * 6] = 0; a[n * 6 + 1] = down; a[n * 6 + 2] = 0;
      pos.needsUpdate = true; this.cone.material.uniforms.uHeat.value = this.detecting; this.cone.material.uniforms.uTime.value = t;
    }
    if (this.jammedFor > 0) {
      if (!this.jam) { this.jam = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), jamMaterial()); this.jam.renderOrder = 20; this.group.add(this.jam); }
      const s = Math.ceil(this.jammedFor), u = this.jam.material.uniforms; this.jam.visible = true; u.uTime.value = t; u.uLeft.value = this.jammedFor / this.jamTotal;
      if (s !== this.shown) { this.shown = s; (u.uText.value as THREE.Texture | null)?.dispose(); u.uText.value = paint(128, 128, (g) => { g.fillStyle = '#fff'; g.font = `700 46px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(s), 64, 67); }); }
    } else if (this.jam) this.jam.visible = false;
  }
}

const beamMaterial = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 } },
  vertexShader: 'varying vec3 vN, vV; varying float vX; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); vX = (modelMatrix * vec4(position, 1.0)).x + (modelMatrix * vec4(position, 1.0)).z; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform float uTime; varying vec3 vN, vV; varying float vX; void main() { float f = pow(abs(dot(vN, vV)), 5.0), d = 0.8 + 0.2 * sin(vX * 9.0 + uTime * 3.0); gl_FragColor = vec4(vec3(1.0, 0.05, 0.03) * f * d * 1.5 + vec3(1.0, 0.55, 0.5) * pow(f, 6.0), 1.0); }',
});
/** A tripwire that glides up and down its rails: crouch under it while it is high, or cut its power. */
class Laser {
  height = 1; on = true;
  private readonly group = new THREE.Group(); private readonly bar = new THREE.Group(); private readonly beam: THREE.Mesh;
  private cool = 0;
  constructor(private sim: Sim, readonly def: LaserDef, private phase: number) {
    const len = Math.hypot(def.x1 - def.x0, def.z1 - def.z0), yaw = Math.atan2(def.x1 - def.x0, def.z1 - def.z0), b = new SkinBuilder(), n = new SkinBuilder();
    for (const s of [-1, 1]) { b.box(0, 0.88, (s * len) / 2, 0.07, 1.76, 0.05, { color: 0x24282d, rough: 0.35, metal: 0.7 }, 0); b.box(0, 0.02, (s * len) / 2, 0.16, 0.04, 0.14, { color: 0x1a1d21, rough: 0.4 }, 0); n.box(0, 0, (s * (len - 0.05)) / 2, 0.11, 0.09, 0.08, { color: 0x50575f, rough: 0.3, metal: 0.8 }, 0); }
    const rails = new THREE.Mesh(b.build(len, 0.9), BODY_MATERIAL);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len - 0.1, 10, 1, true).rotateX(Math.PI / 2), beamMaterial); this.beam.renderOrder = 5;
    this.bar.add(new THREE.Mesh(n.build(len, 0), BODY_MATERIAL), this.beam);
    this.group.add(rails, this.bar); this.group.position.set((def.x0 + def.x1) / 2, def.level * 3, (def.z0 + def.z1) / 2); this.group.rotation.y = yaw;
    sim.ctx.view.add(this.group, def.level, def.houseId);
  }
  step(dt: number, prev: { x: number; z: number }) {
    const { sim, def: d } = this, { state, lights } = sim.ctx, p = state.player;
    this.on = lights.powered(d.houseId, d.power); this.cool = Math.max(0, this.cool - dt);
    this.height = 0.92 + 0.56 * Math.sin(sim.now * 1.05 + this.phase);
    if (!this.on || this.cool > 0 || state.mode !== 'playing' || p.level !== d.level || p.hiddenIn) return;
    const vx = d.x1 - d.x0, vz = d.z1 - d.z0, l = Math.hypot(vx, vz), side = (x: number, z: number) => ((x - d.x0) * vz - (z - d.z0) * vx) / l, along = ((p.x - d.x0) * vx + (p.z - d.z0) * vz) / l, s = side(p.x, p.z), crossed = s * side(prev.x, prev.z) < 0 && Math.hypot(p.x - prev.x, p.z - prev.z) < 2;
    if (along < 0 || along > l || (Math.abs(s) > 0.24 && !crossed) || this.height > (p.crouch ? 1.08 : 1.8)) return;
    this.cool = 6; sim.ctx.bus.emit('laserTripped', { laser: d });
  }
  animate() { this.bar.position.y = this.height; this.beam.visible = this.on; }
}

/** Everything electronic: cameras, tripwires, motion lights, breakers and alarm panels. */
export class Security {
  readonly cameras: Camera[]; readonly lasers: Laser[];
  private readonly motion: { light: LightSource; left: number }[];
  /** Panels the player has hacked stay quiet until the household next arms them. */
  private readonly hacked = new Map<HouseId, boolean>();
  private readonly ringing = new Map<HouseId, { left: number; beat: number }>();
  private readonly outage: { houseId: HouseId; power: string; wait: number; sent: boolean }[] = [];
  private prev = { x: 0, z: 0 };

  constructor(private sim: Sim) {
    const { ctx } = sim;
    this.cameras = ctx.houses.flatMap((h) => h.cctv.map((c) => new Camera(sim, c)));
    this.lasers = ctx.houses.flatMap((h) => h.lasers.map((l, i) => new Laser(sim, l, i * 2.1)));
    this.motion = ctx.houses.flatMap((h) => h.lights.filter((l) => l.kind === 'motion').map((light) => ({ light, left: 0 })));
    ctx.bus.on('openingChanged', ({ opening: o, by, how }) => {
      for (const c of this.cameras) if (c.def.houseId === o.houseId) c.invalidate();
      const h = ctx.state.houses[o.houseId];
      if (by === 'player' && o.exterior && o.kind !== 'gate' && how !== 'close' && how !== 'unlock' && h.alarmArmed && !h.alarmTripped && h.entryDelay === null) {
        h.entryDelay = ENTRY_DELAY[sim.house(o.houseId).alarm!.tier] ?? 14; sim.normalTime();
      }
    });
    ctx.bus.on('alarmDisarmed', ({ houseId }) => { this.hacked.set(houseId, true); this.ringing.delete(houseId); const h = ctx.state.houses[houseId]; h.alarmTripped = false; h.alarmArmed = false; h.entryDelay = null; });
    ctx.bus.on('laserTripped', ({ laser }) => { this.trip(laser.houseId, 'Laser tripwire'); });
    ctx.bus.on('powerChanged', ({ houseId, power, on }) => {
      for (let i = this.outage.length - 1; i >= 0; i--) if (this.outage[i].houseId === houseId && this.outage[i].power === power) this.outage.splice(i, 1);
      if (!on) this.outage.push({ houseId, power, wait: 5 + Math.random() * 4, sent: false });
    });
  }
  jam(id: string, s: number) { const c = this.cameras.find((k) => k.def.id === id); if (c) { c.setJam(s); this.sim.ctx.bus.emit('cameraJammed', { id, seconds: s }); } }
  trip(houseId: HouseId, reason: string) {
    const { ctx } = this.sim, h = ctx.state.houses[houseId];
    if (h.alarmTripped || ctx.state.mode !== 'playing') return;
    h.alarmTripped = true; h.entryDelay = null; h.alertedThisRun = true; this.ringing.set(houseId, { left: 70, beat: 0 });
    this.sim.normalTime(); ctx.bus.emit('alarmTripped', { houseId, reason });
    const p = ctx.state.player, inLot = ctx.world.houseIdOf(p.x, p.z) === houseId;
    this.sim.police.call(houseId, reason, inLot ? { x: p.x, z: p.z, level: p.level } : null);
  }
  reset() {
    this.hacked.clear(); this.outage.length = 0;
    for (const id of this.ringing.keys()) this.sim.ctx.audio.loop('alarm', 0, { key: `alarm:${id}` });
    this.ringing.clear();
    for (const c of this.cameras) { c.reset(); c.invalidate(); } for (const m of this.motion) { m.left = 0; m.light.on = false; }
    for (const h of this.sim.ctx.houses) { const s = this.sim.ctx.state.houses[h.id]; s.powerOff = {}; s.alarmTripped = false; s.entryDelay = null; s.alarmArmed = !!h.alarm && shouldArm(h.alarm.armed, h.residents, this.sim.ctx.state.time); }
    this.prev = { x: this.sim.player.x, z: this.sim.player.z };
  }

  step(dt: number) {
    const { sim } = this, { state, bus, audio } = sim.ctx, p = state.player;
    for (const c of this.cameras) c.step(dt);
    for (const l of this.lasers) l.step(dt, this.prev);
    this.prev.x = p.x; this.prev.z = p.z;
    for (const m of this.motion) {
      m.left = Math.max(0, m.left - dt);
      const l = m.light, moving = p.vehicle ? Math.abs(state.vehicles[p.vehicle].speed) > 0.5 : p.speed > (p.crouch ? 1.6 : 0.3), hit = (q: { x: number; z: number }, r: number) => Math.hypot(q.x - l.x, q.z - l.z) < r;
      if (sim.dark && ((moving && p.level === 0 && !sim.ctx.world.houseAt(p.x, p.z, 0) && hit(p, 6.5)) || sim.npcs.some((n) => n.present && n.level === 0 && n.mover.speed > 0.4 && hit(n, 5) && !sim.ctx.world.houseAt(n.x, n.z, 0)))) {
        if (!l.on && sim.ctx.lights.powered(l.houseId, l.power)) audio.play('switch', { x: l.x, z: l.z, level: 0, volume: 0.5 });
        m.left = 11;
      }
      l.on = m.left > 0;
    }
    for (const h of sim.ctx.houses) {
      const s = state.houses[h.id];
      for (const k in s.powerOff) if ((s.powerOff[k] -= dt) <= 0) { delete s.powerOff[k]; bus.emit('powerChanged', { houseId: h.id, power: k, on: true }); }
      if (h.alarm) {
        const arm = shouldArm(h.alarm.armed, h.residents, state.time) && (h.alarm.armed === 'always' || this.quietHouse(h.id));
        if (!arm) this.hacked.delete(h.id);
        if (!s.alarmTripped) s.alarmArmed = arm && !this.hacked.get(h.id);
        if (s.entryDelay !== null) { if (!s.alarmArmed) s.entryDelay = null; else if ((s.entryDelay -= dt) <= 0) this.trip(h.id, `Alarm at ${h.name}`); }
      }
      const r = this.ringing.get(h.id);
      if (r) {
        r.left -= dt; r.beat -= dt;
        if (r.beat <= 0) { r.beat = 1.6; const at = h.alarm ?? { ...h.center, level: 0 as const }; sim.noise('alarm', at.x, at.z, at.level, 34); }
        audio.loop('alarm', r.left > 0 ? 1 : 0, { key: `alarm:${h.id}`, x: h.center.x, z: h.center.z });
        if (r.left <= 0) this.ringing.delete(h.id);
      }
    }
    for (const o of this.outage) if (!o.sent && (o.wait -= dt) <= 0) {
      const b: BreakerDef | undefined = sim.house(o.houseId).breakers.find((k) => k.power === o.power);
      const who = sim.npcs.filter((n): n is Resident | Guard => n.houseId === o.houseId && n.present && (n.kind === 'guard' || n.kind === 'resident')).sort((x, y) => dist(x, b ?? x) - dist(y, b ?? y));
      if (b && who.some((n) => n.checkPower(b))) o.sent = true; else o.wait = 4;
    }
  }
  /** Household members have to be in bed or gone before the panel is armed for the night. */
  private quietHouse(id: HouseId) { return this.sim.npcs.every((n) => n.houseId !== id || n.kind !== 'resident' || !n.present || n.asleep || n.mode !== 'routine'); }
  animate() {
    const p = this.sim.player; beamMaterial.uniforms.uTime.value = this.sim.now;
    for (const c of this.cameras) c.animate(dist(c.def, p) < 46);
    for (const l of this.lasers) l.animate();
  }
}
