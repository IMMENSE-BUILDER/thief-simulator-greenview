import * as THREE from 'three';
import type { Evidence, Sim } from './sim';
import type { Furniture, HouseId, Opening, PolicePhase, Pose, Spot } from '../core/types';
import { createRig } from '../characters';
import { STREET } from '../data/compile';
import { Cruiser, barricade, type Blocker, type Waypoint } from './cruiser';
import { Hunter } from './guard';
import { REMARK } from './npc';
import { dist, type SearchPoint } from './sim';

const LANE = 1.85, NAMES = ['Officer Ramirez', 'Officer Chen', 'Officer Boyd', 'Officer Novak', 'Officer Hayes', 'Officer Ruiz', 'Officer Lind', 'Officer Park'];
/** Seconds of searching before two more units close the gate. */
const ROADBLOCK_DELAY = 28;

class Officer extends Hunter {
  readonly kind = 'police' as const;
  car: Cruiser | null = null;
  /** Side of the car this officer rides on. */
  side = 1;
  posted: Spot | null = null;
  /** Which sweep this officer works through: rooms, yard, or sidewalks. */
  beat = 0;
  private wait = 0;
  constructor(sim: Sim, private force: PoliceForce, i: number) { super(sim, createRig('police'), `police${i}`, NAMES[i % NAMES.length], null); this.range = 17; this.runPace = 4.45; this.fov = 1.45; this.searchPace = 1.9; this.present = false; }
  canPass = (o: Opening) => o.kind !== 'vault' && o.kind !== 'garage';
  protected shouldShut() { return false; }
  protected notice(_e: Evidence) { this.remark(REMARK.eye); }
  reset() { this.clear(); this.present = false; this.posted = null; }
  protected absent() {}

  deploy(car: Cruiser, side: number, houseId: HouseId | null) {
    this.clear(); this.car = car; this.side = side; this.houseId = houseId; this.present = true; this.posted = null;
    this.mover.place(this.doorSpot(), car.yaw + (side * Math.PI) / 2); this.mode = 'search'; this.plan = []; this.activity = 'Searching'; this.wait = 0.5 + Math.random() * 0.9; this.torch = true;
  }
  /** Stand guard at a fixed spot (roadblock). */
  post(car: Cruiser, side: number, at: Spot) { this.deploy(car, side, null); this.posted = at; this.activity = 'Roadblock'; }
  doorSpot(): Spot { const c = this.car!, p = c.at(this.side * 1.75, 0.45); return { ...p, level: 0 }; }
  protected resume() { this.mode = 'search'; this.plan = []; this.goal = null; }
  protected calm() { super.calm(); this.lastKnown = null; }
  protected reachFor(at: Spot) { return this.sim.ctx.world.nearestWalkable(at.x, at.z, at.level); }
  protected think(dt: number) {
    if (this.mode === 'board') { this.board(dt); return; }
    if (this.wait > 0) { this.wait -= dt; return; }
    if (this.mode === 'search' && !this.goal && !this.plan.length && !this.posted) this.plan.push(this.force.nextPoint(this));
    super.think(dt);
  }
  protected search(dt: number) {
    if (!this.posted) { super.search(dt); return; }
    if (dist(this, this.posted) > 0.5) { this.go(this.posted, 1.6); this.travel(dt); } else { this.halt(); this.mover.speed = 0; this.mover.turn(-Math.PI / 2 + Math.sin(this.sim.now * 0.5 + this.side) * 0.9, dt, 1.5); }
  }
  protected searchDone() { this.goal = null; }
  protected raise() { this.remark(REMARK.radio); this.force.sighted(this.lastKnown ?? this.spot, this); }
  protected giveUp(at: Spot) { if (this.posted) { this.mode = 'search'; this.goal = null; } else this.beginSearch(at, 6, 0.5); }
  assist(at: Spot) { if (this.present && this.mode === 'search' && !this.posted) { this.remark(REMARK.radio, 1.4); this.plan = this.sim.searchPlan(at, this.houseId, 4, 0.4, 11); this.goal = null; } }
  recall() { if (this.present) { this.keepLit(null); this.halt(); this.mode = 'board'; this.activity = 'Leaving'; this.go(this.doorSpot(), 2.6, true); } }
  private board(dt: number) {
    if (this.travel(dt)) { this.present = false; this.halt(); }
  }
  protected found(f: Furniture) { this.knowsHide = f.id; this.lastSeen = this.sim.now; this.detect = 1; this.lastKnown = this.spot; this.onSpot(); }
  protected restPose(): Pose { return this.torch ? 'aim_light' : 'idle'; }
}

export class PoliceForce {
  readonly cars: Cruiser[] = [];
  private readonly officers: Officer[] = [];
  private blockIn = 0;
  private blockCars: Cruiser[] = [];
  private readonly barriers: ReturnType<typeof barricade>[] = [];
  /** Ordered sweeps: rooms from the front door up, a lap of the yard, then the sidewalks. */
  private sweeps: SearchPoint[][] = [];
  private deployT = new Map<Cruiser, number>();
  private queue: { car: Cruiser; delay: number; from: Waypoint[]; to: Waypoint[]; yaw: number | null }[] = [];
  private sightings = 0;
  private lastSight = -99;
  private readonly glow = new THREE.PointLight(0xff2030, 0, 24, 1.6);

  constructor(private sim: Sim) { this.glow.position.set(0, -20, 0); sim.ctx.scene.add(this.glow); }
  /** Build the first response at load, so its meshes and shaders do not arrive in the middle of a chase. */
  prepare() {
    while (this.cars.length < 2) { const c = this.car(); c.active = true; }
    for (const c of this.cars) c.retire();
    while (this.officers.length < 4) this.recruit();
    this.buildBarriers();
    for (const b of this.barriers) b.group.visible = false;
  }
  private get state() { return this.sim.ctx.state.police; }
  get active() { return this.state.phase !== 'none'; }

  private setPhase(phase: PolicePhase, timer: number) { this.state.phase = phase; this.state.timer = timer; this.sim.ctx.bus.emit('policePhase', { phase }); }

  reset() {
    for (const c of this.cars) c.retire();
    for (const o of this.officers) { o.reset(); this.unlist(o); }
    for (const b of this.barriers) b.group.visible = false;
    this.blockCars = []; this.queue = []; this.deployT.clear(); this.sweeps = []; this.sightings = 0; this.lastSight = -99; this.glow.intensity = 0;
    Object.assign(this.state, { phase: 'none', timer: 0, wanted: 0, houseId: null, reason: '', lastKnown: null, roadblock: false });
    for (let i = 0; i < 6; i++) this.sim.ctx.audio.loop('siren', 0, { key: `siren${i}` });
  }

  /** Report a crime. The first call starts the countdown; later ones raise the wanted level and refresh the search. */
  call(houseId: HouseId | null, reason: string, at: Spot | null = null) {
    const { ctx } = this.sim, p = this.state;
    if (ctx.state.mode !== 'playing') return;
    houseId ??= ctx.world.houseIdOf(ctx.state.player.x, ctx.state.player.z) ?? [...ctx.houses].sort((a, b) => dist(a.center, ctx.state.player) - dist(b.center, ctx.state.player))[0].id;
    this.sim.normalTime(); ctx.state.houses[houseId].alertedThisRun = true;
    if (at) p.lastKnown = at;
    if (p.phase === 'none') {
      const h = this.sim.house(houseId);
      p.houseId = houseId; p.reason = reason; p.wanted = Math.min(3, 1 + Math.ceil(h.difficulty / 2.5)); p.roadblock = false; this.sightings = 0;
      this.setPhase('countdown', 46 - h.difficulty * 3);
    } else {
      p.wanted = Math.min(5, p.wanted + 1);
      if (p.phase === 'leaving') { p.houseId = houseId; p.reason = reason; this.redeploy(); } else if (p.phase === 'searching') { p.timer = Math.max(p.timer, 45); if (at) for (const o of this.officers) o.assist(at); }
    }
    ctx.bus.emit('policeCalled', { houseId, reason });
  }
  /** An officer has eyes on the player. */
  sighted(at: Spot, by: Officer) {
    const p = this.state; p.lastKnown = at;
    if (this.sim.now - this.lastSight > 8) { p.wanted = Math.min(5, p.wanted + 1); this.sightings++; by.rig.setPointing(false); }
    this.lastSight = this.sim.now; if (p.phase === 'searching') p.timer = Math.max(p.timer, 45);
    this.sim.ctx.audio.play('radio', { x: by.x, z: by.z, level: by.level, volume: 0.8 });
    for (const o of this.officers) if (o !== by) o.assist(at);
  }

  // ------------------------------------------------------------ units

  private car(): Cruiser {
    let c = this.cars.find((k) => !k.active && !this.queue.some((q) => q.car === k));
    if (!c) { c = new Cruiser(); this.cars.push(c); this.sim.ctx.view.add(c.group, 0, null); }
    return c;
  }
  private buildBarriers() {
    if (this.barriers.length) return;
    for (const z of [-3.1, 0, 3.1]) { const b = barricade(); b.group.position.set(STREET.gateX - 8.6, 0, z); this.barriers.push(b); this.sim.ctx.view.add(b.group, 0, null); }
  }
  private recruit(): Officer { const o = new Officer(this.sim, this, this.officers.length); this.officers.push(o); return o; }
  private officer(): Officer {
    const o = this.officers.find((k) => !k.present && !this.sim.npcs.includes(k)) ?? this.recruit();
    this.sim.npcs.push(o); this.sim.ctx.view.add(o.rig.group, 0, null);
    return o;
  }
  private unlist(o: Officer) { const i = this.sim.npcs.indexOf(o); if (i >= 0) { this.sim.npcs.splice(i, 1); this.sim.ctx.view.remove(o.rig.group); } }

  /** Parking places on the street in front of a house, coming from the east. */
  private stops(houseId: HouseId, n: number): { path: Waypoint[]; yaw: number }[] {
    const h = this.sim.house(houseId), out: { path: Waypoint[]; yaw: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (h.id === 'h106') { const spots: [number, number, number][] = [[-61, -2.5, -1.9], [-53, 3.4, -1.2], [-50, -5.5, -2.2]], [x, z, yaw] = spots[i % 3]; out.push({ path: [{ x: -40, z: -LANE }, { x, z }], yaw }); } else {
        const x = h.center.x + [-2, 7.5, 16][i % 3]; out.push({ path: [{ x: x + 9, z: -LANE }, { x, z: -LANE + (i % 2 ? 0.35 : -0.35) }], yaw: -Math.PI / 2 + (i % 2 ? -0.16 : 0.2) });
      }
    }
    return out;
  }
  private respond() {
    const p = this.state, n = p.wanted >= 4 ? 3 : 2, stops = this.stops(p.houseId!, n);
    stops.forEach((s, i) => this.queue.push({ car: this.reserve(), delay: i * 1.6, from: [{ x: STREET.policeSpawn.x, z: STREET.policeSpawn.z }], to: s.path, yaw: s.yaw }));
    this.setPhase('responding', Math.abs(STREET.policeSpawn.x - stops[0].path[1].x) / 11.5);
    this.blockIn = ROADBLOCK_DELAY;
  }
  private reserve() { const c = this.car(); c.active = true; c.group.visible = false; return c; }
  private redeploy() {
    const p = this.state; this.sweeps = [];
    for (const o of this.officers) if (o.present) { o.mode = 'search'; o.houseId = p.houseId; o.halt(); }
    this.setPhase(this.officers.some((o) => o.present) ? 'searching' : 'countdown', this.officers.some((o) => o.present) ? 60 : 20);
  }

  step(dt: number) {
    const p = this.state, { state, world } = this.sim.ctx;
    if (p.phase === 'none') return;
    const watching = this.officers.some((o) => o.present && o.state === 'alert');
    if (!(p.phase === 'searching' && watching)) p.timer = Math.max(0, p.timer - dt); else p.timer = Math.max(p.timer, 20);
    if (watching) { const q = this.officers.find((o) => o.sees); if (q?.lastKnown) p.lastKnown = q.lastKnown; }

    for (let i = this.queue.length - 1; i >= 0; i--) {
      const q = this.queue[i];
      if ((q.delay -= dt) > 0) continue;
      q.car.place(q.from[0].x, q.from[0].z, -Math.PI / 2); q.car.speed = 12; q.car.siren = true; q.car.drive(q.to, q.yaw, !this.blockCars.includes(q.car)); this.queue.splice(i, 1);
    }
    const blockers: Blocker[] = [];
    for (const v of Object.values(state.vehicles)) if (v.available && world.onRoad(v.x, v.z, 1)) blockers.push({ x: v.x, z: v.z, yaw: v.yaw, r: 1.15, stop: Math.abs(v.speed) > 1 || state.player.vehicle === v.id && Math.abs(v.z) < 2 });
    if (!state.player.vehicle && !state.player.hiddenIn && world.onRoad(state.player.x, state.player.z)) blockers.push({ x: state.player.x, z: state.player.z, r: 0.5, stop: true });
    for (const c of this.cars) if (c.active && !this.queue.some((q) => q.car === c)) {
      const others = blockers.concat(this.cars.filter((o) => o !== c && o.active && Math.abs(o.speed) < 0.5 && !this.blockCars.includes(o)).map((o) => ({ x: o.x, z: o.z, yaw: o.yaw, r: 1.1, stop: false })));
      c.step(dt, others);
    }

    switch (p.phase) {
      case 'countdown': if (p.timer <= 0) this.respond(); break;
      case 'responding': if (this.cars.some((c) => c.active && c.arrived && !this.queue.some((q) => q.car === c))) { this.setPhase('searching', 62 + p.wanted * 9); this.sweeps = []; } break;
      case 'searching':
        this.unload(dt);
        this.blockIn -= dt;
        if (this.blockIn <= 0 && !p.roadblock && !this.blockCars.length) this.closeGate();
        if (this.blockCars.length && !p.roadblock && this.blockCars.every((c) => c.arrived && !this.queue.some((q) => q.car === c))) this.sealGate();
        if (p.timer <= 0) { this.setPhase('leaving', 20); for (const o of this.officers) o.recall(); }
        break;
      case 'leaving': this.depart(); break;
    }
  }
  /** Officers step out of each cruiser a moment after it stops. */
  private unload(dt: number) {
    for (const c of this.cars) {
      if (!c.active || !c.arrived || this.blockCars.includes(c) || this.queue.some((q) => q.car === c)) continue;
      const t = (this.deployT.get(c) ?? 0) + dt; const before = t - dt; this.deployT.set(c, t);
      if (before < 0.5 && t >= 0.5) { c.doorsOpen = true; c.siren = false; this.sim.ctx.audio.play('car_door', { x: c.x, z: c.z, level: 0, volume: 0.8 }); }
      if (before < 1.1 && t >= 1.1) for (const s of [1, -1]) { const o = this.officer(); o.deploy(c, s, this.state.houseId); o.beat = this.officers.filter((q) => q.present && !q.posted).length - 1; }
    }
  }
  private closeGate() {
    const { state } = this.sim.ctx, x = STREET.gateX - 4;
    // Never drop a barrier on top of a van that is already slipping through.
    if (Object.values(state.vehicles).some((v) => v.available && v.x > x - 9 && v.x < x + 26 && Math.abs(v.z) < 5 && (Math.abs(v.speed) > 0.5 || v.x > x - 4))) return;
    for (const s of [-1, 1]) { const c = this.reserve(); this.blockCars.push(c); this.queue.push({ car: c, delay: s < 0 ? 0 : 1.1, from: [{ x: STREET.policeSpawn.x, z: s * 1.7 }], to: [{ x: x + 7, z: s * 1.5 }, { x: x + (s < 0 ? 0.4 : 3), z: s * 2.2 }], yaw: s < 0 ? -Math.PI + 0.35 : -0.35 }); }
  }
  private sealGate() {
    const x = STREET.gateX - 4;
    this.blockCars.forEach((c, i) => { c.siren = false; c.doorsOpen = true; const s = i ? 1 : -1; this.officer().post(c, i ? 1 : -1, { x: x - 3.2, z: s * 1.7, level: 0 }); });
    this.buildBarriers();
    for (const b of this.barriers) b.group.visible = true;
    this.state.roadblock = true;
    this.sim.ctx.bus.emit('toast', { text: 'Police have sealed the neighborhood gate', tone: 'bad' });
  }
  private depart() {
    if (this.state.roadblock) { this.state.roadblock = false; for (const b of this.barriers) b.group.visible = false; }
    for (const o of [...this.officers]) if (!o.present) this.unlist(o);
    let left = 0;
    for (const c of this.cars) {
      if (!c.active) continue;
      left++;
      if (c.arrived && c.x > 107 && Math.abs(c.z) < 6 && this.deployT.get(c) === -1) { c.retire(); this.deployT.delete(c); continue; }
      if (this.officers.some((o) => o.present && o.car === c) || this.deployT.get(c) === -1) continue;
      this.deployT.set(c, -1); c.siren = false;
      if (this.blockCars.includes(c)) c.drive([{ x: STREET.gateX + 3, z: LANE }, { x: 116, z: LANE }]);
      else {
        // Everyone turns round in the bulb, joining the circle at whatever point lies ahead of the car.
        const round = [{ x: -47, z: -5 }, { x: -57, z: -7.6 }, { x: -64.5, z: -2 }, { x: -63, z: 5.5 }, { x: -54, z: 7.6 }, { x: -45, z: LANE + 0.6 }];
        const skip = c.x > -46 ? 0 : c.z > 0 ? 3 : c.x > -56 ? 1 : 2;
        c.drive([...(c.x > -40 ? [{ x: Math.min(c.x - 8, -38), z: -LANE }] : []), ...round.slice(skip), { x: -36, z: LANE }, { x: 60, z: LANE }, { x: 116, z: LANE }]);
      }
    }
    if (!left) { this.reset(); this.setPhase('none', 0); }
  }

  // ------------------------------------------------------------ search pattern

  /** Next place on this officer's own sweep; a finished one goes and helps from the far end of the longest left. */
  nextPoint(o: Officer): SearchPoint {
    if (!this.sweeps.some((s) => s.length)) this.sweeps = this.buildSweeps();
    const own = this.sweeps[o.beat % this.sweeps.length];
    const p = own.length ? own.shift() : [...this.sweeps].sort((a, b) => b.length - a.length)[0].pop();
    return p ?? { spot: o.doorSpot(), hide: null };
  }
  private buildSweeps(): SearchPoint[][] {
    const { world } = this.sim.ctx, h = this.sim.house(this.state.houseId!), f = h.footprint, l = h.lot, near = this.state.lastKnown;
    const at = (x: number, z: number, level: 0 | 1 = 0): SearchPoint[] => { const s = world.nearestWalkable(x, z, level, 2); return s && world.walkable(s.x, s.z, s.level) ? [{ spot: s, hide: null }] : []; };
    // Hiding places are opened as their room or corner comes up, mostly those near the last sighting.
    const hides = h.furniture.filter((q) => q.spec.hide && Math.random() < (near && dist(near, q) < 8 ? 0.45 : 0.16)).flatMap((q) => { const s = this.sim.besideFurniture(q); return s && world.walkable(s.x, s.z, s.level) ? [{ spot: s, hide: q }] : []; });
    const side = h.id === 'h106' ? 0 : Math.sign(h.center.z), door = { x: h.center.x, z: side ? f[side < 0 ? 'z1' : 'z0'] : h.center.z };
    const rooms = (level: 0 | 1) => {
      const left = h.rooms.filter((r) => r.level === level && r.kind !== 'vault' && r.kind !== 'balcony').map((r) => ({ id: r.id, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })), out: SearchPoint[] = [];
      let from: { x: number; z: number } = door;
      while (left.length) { left.sort((a, b) => dist(a, from) - dist(b, from)); const r = left.shift()!; from = r; out.push(...at(r.x, r.z, level), ...hides.filter((q) => q.hide.roomId === r.id)); }
      return out;
    };
    const mx = (f.x0 + f.x1) / 2, mz = (f.z0 + f.z1) / 2, m = 2, turn = (p: SearchPoint) => Math.atan2(p.spot.x - mx, p.spot.z - mz);
    const yard = [[f.x0 - m, f.z0 - m], [mx, f.z0 - m], [f.x1 + m, f.z0 - m], [f.x1 + m, mz], [f.x1 + m, f.z1 + m], [mx, f.z1 + m], [f.x0 - m, f.z1 + m], [f.x0 - m, mz], [l.x0 + 1.6, l.z0 + 1.6], [l.x1 - 1.6, l.z0 + 1.6], [l.x1 - 1.6, l.z1 - 1.6], [l.x0 + 1.6, l.z1 - 1.6]].flatMap(([x, z]) => at(x, z)).concat(hides.filter((q) => !q.hide.roomId)).sort((a, b) => turn(a) - turn(b));
    const walks = [-24, -12, 0, 12, 24].flatMap((dx) => (side ? at(h.center.x + dx, side * 6.4) : at(-56 + Math.cos(dx) * 15.4, Math.sin(dx) * 15.4)));
    if (side) walks.push(...[24, 0, -24].flatMap((dx) => at(h.center.x + dx, -side * 6.4)));
    return h.stories > 1 ? [rooms(0), yard, rooms(1), walks] : [rooms(0), yard, walks];
  }

  // ------------------------------------------------------------ frame

  animate(dt: number) {
    const { ctx } = this.sim, pl = ctx.state.player;
    let near: Cruiser | null = null, nd = Infinity;
    this.cars.forEach((c, i) => {
      if (c.active) { c.animate(dt); const d = Math.hypot(c.x - pl.x, c.z - pl.z); if (d < nd && c.group.visible) { nd = d; near = c; } }
      if (this.active) ctx.audio.loop('siren', c.active && c.siren && c.group.visible ? 0.9 : 0, { key: `siren${i}`, x: c.x, z: c.z });
    });
    const n = near as Cruiser | null;
    if (n) { this.glow.position.set(n.x, 2.6, n.z); this.glow.color.setHex(n.flash > 0 ? 0xff1a28 : 0x2450ff); this.glow.intensity = n.flash ? 70 : 6; } else this.glow.intensity = 0;
    const blink = Math.sin(this.sim.now * 7) > 0;
    for (const b of this.barriers) if (b.group.visible) b.lamp.color.setRGB(blink ? 4 : 0.5, blink ? 1.9 : 0.22, 0.05);
  }
}
