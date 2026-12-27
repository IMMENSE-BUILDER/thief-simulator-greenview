import * as THREE from 'three';
import { STREET } from '../data/compile';
import { PROP_MATERIAL, SkinBuilder } from '../characters/mesh';
import { FONT, paint } from './canvas';

const BLACK = 0x0b0c0f, WHITE = 0xd9dbdc, GLASS = 0x0a0f14, TRIM = 0x15171a, CHROME = 0x9ba1a8;
const paintwork = { rough: 0.22, metal: 0.25 };

let parts: { body: THREE.BufferGeometry; wheel: THREE.BufferGeometry; door: THREE.BufferGeometry; lamp: THREE.BufferGeometry; tail: THREE.BufferGeometry; pod: THREE.BufferGeometry; glow: THREE.PlaneGeometry; beam: THREE.PlaneGeometry; side: THREE.PlaneGeometry; roof: THREE.PlaneGeometry } | null = null;
let decals: { side: THREE.Material; roof: THREE.Material; glow: THREE.Texture; beam: THREE.MeshBasicMaterial } | null = null;

/** Front faces +z; 5.1 m long, 1.92 m wide. */
function buildParts() {
  if (parts) return parts;
  const b = new SkinBuilder();
  // lower body: stations along z with a boxy section; hood and trunk sit lower than the belt line
  const st: [z: number, top: number, bot: number, half: number][] = [
    [-2.54, 0.86, 0.42, 0.78], [-2.5, 0.93, 0.34, 0.86], [-2.3, 0.97, 0.3, 0.92], [-1.5, 0.985, 0.28, 0.955], [-1.02, 0.99, 0.27, 0.96], [-1.0, 0.99, 0.27, 0.96], [0, 0.98, 0.27, 0.965], [0.98, 0.965, 0.27, 0.96], [1.0, 0.965, 0.27, 0.96], [1.35, 0.93, 0.28, 0.955], [2.1, 0.86, 0.3, 0.92], [2.42, 0.8, 0.34, 0.86], [2.54, 0.72, 0.42, 0.76],
  ];
  b.loft(st.map(([z, top, bot, half]) => ({ z, y: (top + bot) / 2, rx: half, rz: (top - bot) / 2, n: 5.5 })), { axis: 'z', segs: 40, ...paintwork, paint: (a, i) => (i >= 5 && i <= 7 && Math.abs(Math.sin(a)) > 0.72 ? WHITE : BLACK) });
  // greenhouse: dark glass, white roof skin, black pillars
  b.loft([{ y: 0.95, rx: 0.86, rz: 1.5, z: -0.35 }, { y: 1.05, rx: 0.83, rz: 1.38, z: -0.36 }, { y: 1.38, rx: 0.68, rz: 0.9, z: -0.42 }].map((r) => ({ ...r, n: 6 })), { segs: 36, color: GLASS, rough: 0.06, metal: 0.5, capStart: false });
  b.loft([{ y: 1.375, rx: 0.69, rz: 0.92, z: -0.42 }, { y: 1.41, rx: 0.68, rz: 0.88, z: -0.42 }, { y: 1.435, rx: 0.6, rz: 0.76, z: -0.42 }].map((r) => ({ ...r, n: 6 })), { segs: 36, color: WHITE, ...paintwork, capStart: false });
  for (const x of [-1, 1]) {
    for (const [z0, z1, w] of [[1.02, 0.42, 0.07], [-0.36, -0.4, 0.1], [-1.66, -1.24, 0.13]]) b.strap([[x * 0.865, 0.97, z0], [x * 0.79, 1.17, (z0 + z1) / 2], [x * 0.695, 1.385, z1]], w, 0.012, { color: BLACK, ...paintwork }, 0, () => new THREE.Vector3(x, 0.35, 0));
    b.box(x * 1.02, 1.02, 0.78, 0.17, 0.12, 0.1, { color: BLACK, ...paintwork }, 0); b.box(x * 0.97, 0.66, 0, 0.02, 0.035, 3.3, { color: TRIM, rough: 0.5 }, 0);
    for (const z of [0.02, -0.92]) b.box(x * 0.975, 0.83, z, 0.03, 0.03, 0.16, { color: CHROME, rough: 0.25, metal: 0.9 }, 0);
    for (const z of [1.55, -1.5]) b.geo(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 26).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(x * 0.945, 0.36, z), { color: 0x020203, rough: 1 }, 0);
  }
  // grille, bumpers, push bar, plates, spotlight, antennas
  b.box(0, 0.62, 2.53, 0.86, 0.17, 0.06, { color: TRIM, rough: 0.4 }, 0);
  for (let i = 0; i < 4; i++) b.box(0, 0.56 + i * 0.04, 2.565, 0.82, 0.012, 0.02, { color: CHROME, rough: 0.2, metal: 0.95 }, 0);
  b.box(0, 0.42, 2.5, 1.76, 0.17, 0.2, { color: BLACK, rough: 0.4 }, 0); b.box(0, 0.44, -2.5, 1.76, 0.2, 0.2, { color: BLACK, rough: 0.4 }, 0);
  for (const x of [-0.42, 0.42]) b.box(x, 0.56, 2.68, 0.06, 0.52, 0.08, { color: TRIM, rough: 0.45 }, 0);
  for (const y of [0.44, 0.72]) b.box(0, y, 2.7, 1.1, 0.06, 0.06, { color: TRIM, rough: 0.45 }, 0);
  b.box(0, 0.62, -2.56, 0.42, 0.13, 0.02, { color: 0xc9cdd0, rough: 0.4 }, 0); b.box(0, 0.975, 1.62, 1.1, 0.01, 0.02, { color: TRIM }, 0);
  b.ball(0.95, 1.1, 0.78, 0.07, 0.07, 0.09, { color: CHROME, rough: 0.2, metal: 0.95 }, 0);
  for (const [x, z] of [[0.35, -1.95], [-0.4, -2.05]]) b.box(x, 1.32, z, 0.012, 0.74, 0.012, { color: 0x050505 }, 0, [0.12, 0, 0]);
  // light bar base
  b.box(0, 1.468, -0.42, 1.2, 0.05, 0.26, { color: TRIM, rough: 0.4 }, 0); b.box(0, 1.52, -0.42, 0.16, 0.09, 0.24, { color: 0xb9c2ca, rough: 0.2 }, 0);
  const body = b.build(3.2, 0.8);

  const w = new SkinBuilder();
  w.geo(new THREE.CylinderGeometry(0.335, 0.335, 0.23, 30).rotateZ(Math.PI / 2), new THREE.Matrix4(), { color: 0x0a0a0b, rough: 0.95 }, 0);
  for (const s of [-1, 1]) {
    w.geo(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 22).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(s * 0.112, 0, 0), { color: 0x2a2c30, rough: 0.4, metal: 0.8 }, 0);
    w.geo(new THREE.CylinderGeometry(0.075, 0.09, 0.03, 16).rotateZ(Math.PI / 2), new THREE.Matrix4().makeTranslation(s * 0.124, 0, 0), { color: CHROME, rough: 0.2, metal: 1 }, 0);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; w.box(s * 0.123, Math.cos(a) * 0.145, Math.sin(a) * 0.145, 0.012, 0.045, 0.045, { color: 0x0b0b0c }, 0, [a, 0, 0]); }
  }
  const door = new SkinBuilder();
  door.box(0, 0.63, -0.52, 0.07, 0.66, 1.0, { color: WHITE, ...paintwork }, 0); door.box(-0.04, 0.62, -0.52, 0.03, 0.56, 0.9, { color: 0x191b1f, rough: 0.8 }, 0);
  door.box(-0.07, 1.2, -0.52, 0.03, 0.42, 0.84, { color: GLASS, rough: 0.06, metal: 0.4 }, 0, [0, 0, 0.3]); door.box(0.04, 0.83, -0.86, 0.03, 0.03, 0.15, { color: CHROME, rough: 0.25, metal: 0.9 }, 0);
  const two = (g: THREE.BufferGeometry, x: number, y: number, z: number) => { const p = new SkinBuilder(); for (const s of [-1, 1]) p.geo(g, new THREE.Matrix4().makeTranslation(s * x, y, z), { color: 0xffffff }, 0); return p.build(3, 0.7); };
  parts = {
    body, wheel: w.build(0.4, 0), door: door.build(1.2, 0.8), lamp: two(new THREE.BoxGeometry(0.34, 0.13, 0.06), 0.65, 0.66, 2.49), tail: two(new THREE.BoxGeometry(0.4, 0.14, 0.05), 0.6, 0.76, -2.525), pod: new THREE.BoxGeometry(0.5, 0.1, 0.22),
    glow: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) as THREE.PlaneGeometry, beam: new THREE.PlaneGeometry(4.6, 9).rotateX(-Math.PI / 2).translate(0, 0, 6.6) as THREE.PlaneGeometry, side: new THREE.PlaneGeometry(0.86, 0.24), roof: new THREE.PlaneGeometry(0.62, 0.5).rotateX(-Math.PI / 2) as THREE.PlaneGeometry,
  };
  return parts;
}
function buildDecals() {
  if (decals) return decals;
  const text = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => new THREE.MeshStandardMaterial({ map: paint(w, h, draw), transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
  const glow = paint(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 63); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(0.35, 'rgba(255,255,255,.4)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  const beam = paint(128, 256, (g) => {
    for (const x of [44, 84]) { const r = g.createRadialGradient(x, 236, 4, x + (x - 64) * 0.3, 120, 150); r.addColorStop(0, 'rgba(255,240,205,.75)'); r.addColorStop(0.4, 'rgba(255,240,205,.24)'); r.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(x - 6, 250); g.lineTo(x + 6, 250); g.lineTo(x + 62, 0); g.lineTo(x - 62, 0); g.fill(); }
  });
  decals = {
    side: text(256, 72, (g) => { g.fillStyle = '#10141c'; g.font = `700 64px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '8px'; g.fillText('POLICE', 132, 38); }),
    roof: text(128, 104, (g) => { g.fillStyle = '#10141c'; g.font = `700 88px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('42', 64, 56); }),
    glow, beam: new THREE.MeshBasicMaterial({ map: beam, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }),
  };
  return decals;
}

export interface Waypoint { x: number; z: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** `yaw` marks a vehicle, which has a length; people have none. */
export interface Blocker { x: number; z: number; r: number; stop: boolean; yaw?: number }
const ALONG = [-1.25, 0, 1.25], KERB_LINE = 3;

export class Cruiser {
  readonly group = new THREE.Group();
  x = 0; z = 0; yaw = 0; speed = 0;
  active = false;
  doorsOpen = false;
  /** Lights still flash with the siren off once parked. */
  siren = false;
  private path: Waypoint[] = [];
  private door = 0;
  private time = Math.random() * 3;
  private finalYaw: number | null = null;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly doors: THREE.Mesh[] = [];
  private readonly red = new THREE.MeshBasicMaterial(); private readonly blue = new THREE.MeshBasicMaterial();
  private readonly lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.3) }); private readonly tail = new THREE.MeshBasicMaterial();
  private readonly glowR: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; private readonly glowB: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Flash state for the shared street light: -1 blue, 1 red, 0 dark. */
  flash = 0;

  constructor() {
    const p = buildParts(), d = buildDecals(), g = this.group, add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    const body = add(p.body, PROP_MATERIAL); body.castShadow = true; body.receiveShadow = true;
    for (const [x, z] of [[0.84, 1.55], [-0.84, 1.55], [0.84, -1.5], [-0.84, -1.5]]) { const w = add(p.wheel, PROP_MATERIAL, x, 0.335, z); w.castShadow = true; this.wheels.push(w); }
    for (const s of [1, -1]) { const h = add(p.door, PROP_MATERIAL, s * 0.945, 0, 0.98); h.scale.x = s; h.castShadow = true; h.visible = false; this.doors.push(h); }
    add(p.lamp, this.lamp); add(p.tail, this.tail); add(p.pod, this.red, 0.36, 1.525, -0.42); add(p.pod, this.blue, -0.36, 1.525, -0.42);
    for (const s of [1, -1]) { const t = add(p.side, d.side, s * 0.972, 0.62, -0.5); t.rotation.y = (s * Math.PI) / 2; }
    add(p.roof, d.roof, 0, 1.442, -0.92).rotation.y = Math.PI;
    const glow = (c: number, x: number) => { const m = new THREE.Mesh(p.glow, new THREE.MeshBasicMaterial({ map: d.glow, color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.position.set(x, 0.045, -0.2); m.scale.set(11, 1, 11); m.renderOrder = 2; g.add(m); return m; };
    this.glowR = glow(0xff1420, 3.2); this.glowB = glow(0x1c48ff, -3.2);
    const beam = add(p.beam, d.beam, 0, 0.05, 0); beam.renderOrder = 2;
    g.visible = false;
  }

  place(x: number, z: number, yaw: number) { this.x = x; this.z = z; this.yaw = yaw; this.speed = 0; this.active = true; this.path = []; this.finalYaw = null; this.doorsOpen = false; this.door = 0; this.group.visible = true; }
  retire() { this.active = false; this.siren = false; this.group.visible = false; this.flash = 0; this.path = []; }
  private backing = false;
  /** Seconds spent nose to nose with a stopped vehicle. */
  private held = 0;
  /** Giving way: reverse to the kerb on `side`, then go past along it. */
  private yielding: { side: number; dir: number; back: boolean; t: number; still: number; failed: number } | null = null;
  /** The vehicle that refused the last move. */
  private against: Blocker | null = null;
  /** Best distance to the goal so far, and seconds since it last improved; not counted while giving way, which leads away from it first. */
  private best = Infinity; private idle = 0;
  /** Times it has backed out of a van's range without getting past. */
  private retreats = 0;
  /** May park short of, or beyond, the last waypoint when the way there is blocked. */
  private stopShort = false;
  drive(path: Waypoint[], finalYaw: number | null = null, stopShort = false) { this.stopShort = stopShort; this.best = Infinity; this.idle = this.retreats = 0; this.against = null; this.path = path; this.finalYaw = finalYaw; this.doorsOpen = false; this.backing = false; this.held = 0; this.yielding = null; }
  get arrived() { return !this.path.length && Math.abs(this.speed) < 0.1; }
  /** Car-local point in world space. */
  at(x: number, z: number) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { x: this.x + x * c + z * s, z: this.z - x * s + z * c }; }

  /** How deep this car, at the given pose, would sit inside a body. */
  private depth(x: number, z: number, yaw: number, b: Blocker) {
    let deep = 0;
    const s = Math.sin(yaw), c = Math.cos(yaw), bs = Math.sin(b.yaw ?? 0), bc = Math.cos(b.yaw ?? 0);
    for (const i of ALONG) for (const j of ALONG) deep = Math.max(deep, 2.12 - Math.hypot(x + s * i - b.x - bs * j * 1.2, z + c * i - b.z - bc * j * 1.2));
    return deep;
  }
  private park() { this.path = []; this.finalYaw = this.yaw; this.yielding = null; }
  /** Move, unless that would push further into a vehicle. */
  private advance(dt: number, yaw: number, blockers: readonly Blocker[]) {
    const x = this.x + Math.sin(yaw) * this.speed * dt, z = this.z + Math.cos(yaw) * this.speed * dt;
    this.against = null;
    for (const b of blockers) if (b.yaw !== undefined && (b.stop || this.yielding)) { const d = this.depth(x, z, yaw, b); if (d > 0 && d > this.depth(this.x, this.z, this.yaw, b) + 1e-6) { this.speed = 0; this.against = b; return false; } }
    this.x = x; this.z = z; this.yaw = yaw; return true;
  }
  /** Reverse to the kerb so the road opens up, then creep past. */
  private giveWay(dt: number, blockers: readonly Blocker[]) {
    const y = this.yielding!, dir = y.dir, line = y.side * KERB_LINE, van = blockers.find((b) => b.stop && b.yaw !== undefined && (b.x - this.x) * dir > -5.5 && (b.x - this.x) * dir < 16);
    y.t += dt;
    while (this.path.length > 1 && (this.path[0].x - this.x) * dir < 3) this.path.shift();
    if (!van) {
      const past = !blockers.some((b) => b.stop && b.yaw !== undefined && (b.x - this.x) * dir > 0);
      this.yielding = null; this.held = this.idle = 0; this.best = Infinity; this.retreats = past ? 0 : this.retreats + 1;
      if (this.stopShort && (this.retreats >= 3 || (this.path[0].x - this.x) * dir < 0.5)) this.park();
      return;
    }
    const gap = (van.x - this.x) * dir, tucked = Math.abs(this.z - line) < 0.3;
    if (y.back && ((tucked && gap > 6) || y.t > 6)) { y.back = false; y.t = 0; }
    const sign = y.back ? -1 : 1, tx = this.x + dir * sign * 5, d = wrap(Math.atan2((tx - this.x) * sign, (line - this.z) * sign) - this.yaw);
    // On foot in the way, or not yet clear of the bumper: hold still.
    const person = !y.back && blockers.some((b) => b.stop && b.yaw === undefined && (b.x - this.x) * dir > 0 && (b.x - this.x) * dir < 6 && Math.abs(b.z - line) < 2);
    this.speed += Math.max(-9 * dt, Math.min(5.5 * dt, (person ? 0 : sign * 3.2) - this.speed));
    const moved = this.advance(dt, this.yaw + Math.max(-1, Math.min(1, d * 2.6)) * Math.min(1.1, Math.abs(this.speed) * 0.34) * dt, blockers);
    y.still = moved ? 0 : y.still + dt;
    if (y.still > 0.8) { if (!y.back && ++y.failed >= 3 && this.stopShort) { this.park(); return; } y.back = !y.back; y.t = y.still = 0; }
  }

  /** Follow the waypoints. `blockers` are things to steer around or stop for. */
  step(dt: number, blockers: readonly Blocker[], top = 14) {
    if (!this.active) return;
    const goal = this.path[0];
    if (goal && this.stopShort && !this.yielding) {
      const end = this.path[this.path.length - 1], d = Math.hypot(end.x - this.x, end.z - this.z);
      if (d < this.best - 1) { this.best = d; this.idle = 0; } else if ((this.idle += dt) > 18) { this.park(); return; }
    }
    if (goal && this.yielding) this.giveWay(dt, blockers);
    else if (goal) {
      let tx = goal.x, tz = goal.z, left = Math.hypot(tx - this.x, tz - this.z);
      for (let i = 1; i < this.path.length; i++) left += Math.hypot(this.path[i].x - this.path[i - 1].x, this.path[i].z - this.path[i - 1].z);
      let want = Math.min(top, Math.sqrt(2 * 5.5 * Math.max(0, left - 0.4)) + 0.4);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      let nose2nose: Blocker | null = null;
      for (const b of blockers) {
        const rx = b.x - this.x, rz = b.z - this.z, ahead = rx * fx + rz * fz, side = rx * fz - rz * fx;
        if (ahead < 0 || ahead > 15 || Math.abs(side) > b.r + 1.35) continue;
        if (b.stop) { want = Math.min(want, Math.max(0, (ahead - 4.6 - b.r) * 1.6)); if (b.yaw !== undefined && ahead < 8) nose2nose = b; continue; }
        // steer past parked vehicles on whichever side has more road
        const z = b.z > 0 ? b.z - b.r - 1.35 : b.z + b.r + 1.35;
        if (Math.abs(goal.x - this.x) > 5) { tx = this.x + Math.sign(goal.x - this.x) * 7; tz = z; } want = Math.min(want, 7);
      }
      nose2nose ??= this.against;
      this.held = nose2nose && Math.abs(this.speed) < 0.6 ? this.held + dt : Math.max(0, this.held - dt);
      if (nose2nose && this.held > 1.2 && this.x > STREET.x0 + 6) { const on = Math.abs(goal.x - this.x) < 3 && this.path[1] || goal; this.yielding = { dir: Math.sign(on.x - this.x) || 1, side: nose2nose.z > 0.3 ? -1 : nose2nose.z < -0.3 ? 1 : Math.sign(this.z) || -1, back: true, t: 0, still: 0, failed: 0 }; return; }
      const d = wrap(Math.atan2(tx - this.x, tz - this.z) - this.yaw);
      want = Math.min(want, 13 / (1 + Math.abs(d) * 3.2));
      // Too tight for the street: shuttle between the kerbs like any three-point turn.
      const nose = this.z + fz * 3.4, tail = this.z - fz * 3.4;
      if (Math.abs(d) < 0.75 || this.x < STREET.x0 + 4) this.backing = false;
      else if (!this.backing && Math.abs(nose) > 4.3 && nose * fz > 0) this.backing = true;
      else if (this.backing && Math.abs(tail) > 4.3 && tail * fz < 0) this.backing = false;
      if (this.backing) want = -2.6;
      this.speed += Math.max(-9 * dt, Math.min(5.5 * dt, want - this.speed));
      this.advance(dt, this.yaw + Math.max(-1, Math.min(1, d * 2.6)) * Math.min(1.3, Math.abs(this.speed) * 0.3) * dt, blockers);
      const near = Math.hypot(goal.x - this.x, goal.z - this.z), passed = (goal.x - this.x) * Math.sin(this.yaw) + (goal.z - this.z) * Math.cos(this.yaw) < 0;
      if (this.path.length > 1 ? near < 3.2 || (passed && near < 6) : near < 0.6 || (passed && near < 4)) this.path.shift();
      if (!this.path.length && this.finalYaw === null) this.finalYaw = this.yaw;
    } else {
      this.speed = Math.max(0, this.speed - 10 * dt); this.x += Math.sin(this.yaw) * this.speed * dt; this.z += Math.cos(this.yaw) * this.speed * dt;
      if (this.finalYaw !== null && this.speed > 0.2) this.yaw += wrap(this.finalYaw - this.yaw) * Math.min(1, dt * 3);
    }
  }

  animate(dt: number) {
    if (!this.active) return;
    this.time += dt;
    const g = this.group; g.position.set(this.x, 0, this.z); g.rotation.y = this.yaw;
    for (const w of this.wheels) w.rotation.x += (this.speed * dt) / 0.335;
    this.door += (+this.doorsOpen - this.door) * (1 - Math.exp(-dt * 6));
    this.doors.forEach((h, i) => { h.visible = this.door > 0.02; h.rotation.y = (i ? 1 : -1) * this.door * 1.05; });
    // double-strobe on alternating sides
    const t = (this.time * 1.9) % 1, burst = (u: number) => (u >= 0 && u < 0.36 && (u * 14) % 1.7 < 1 ? 1 : 0), r = burst(t), b = burst(t - 0.5);
    this.flash = r ? 1 : b ? -1 : 0;
    this.red.color.setRGB(0.35 + r * 7, 0.02 + r * 0.35, 0.02 + r * 0.3); this.blue.color.setRGB(0.02 + b * 0.35, 0.05 + b * 0.9, 0.4 + b * 8);
    this.glowR.material.opacity = 0.05 + r * 0.5; this.glowB.material.opacity = 0.05 + b * 0.6;
    this.tail.color.setRGB(this.speed < 0.3 ? 1.6 : 0.6, 0.02, 0.02);
  }
}

/** Striped sawhorse barrier with a blinking amber lamp. */
export function barricade(): { group: THREE.Group; lamp: THREE.MeshBasicMaterial } {
  const b = new SkinBuilder(), g = new THREE.Group(), lamp = new THREE.MeshBasicMaterial({ color: 0xffa020 });
  for (const y of [0.55, 0.88]) for (let i = 0; i < 8; i++) b.box(0, y, -0.98 + i * 0.28, 0.035, 0.2, 0.285, { color: i % 2 ? 0xe9e6de : 0xd85a1c, rough: 0.5 }, 0);
  for (const z of [-0.85, 0.85]) for (const s of [-1, 1]) b.box(s * 0.17, 0.48, z, 0.05, 1.0, 0.06, { color: 0xb9b4a8, rough: 0.7 }, 0, [0, 0, s * 0.32]);
  const m = new THREE.Mesh(b.build(1.5, 0.5), PROP_MATERIAL); m.castShadow = true; g.add(m);
  for (const z of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), lamp); l.position.set(0, 1.07, z); g.add(l); }
  return { group: g, lamp };
}
