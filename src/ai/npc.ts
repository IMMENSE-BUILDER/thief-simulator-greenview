import type { Furniture, HouseId, Level, NoiseEvent, NpcState, NpcView, Opening, Pose, SfxId, Spot } from '../core/types';
import type { Rig } from '../characters';
import { Mover, type Route } from './nav';
import { angleDiff, detectionRate } from './perception';
import { dist, type Evidence, type SearchPoint, type Sim } from './sim';

/** A place to sit or lie, with the standing point it is entered from. */
export interface Seat { x: number; z: number; /** Height the body rests at. */ y: number; yaw: number; pose: Pose; seatH: number; bed: boolean; edge: { x: number; z: number } }
export type Mode =
  | 'routine' | 'react' | 'investigate' | 'look' | 'search' | 'power' | 'report'   // shared
  | 'alert' | 'cower'                                                             // residents
  | 'check'                                                                       // residents looking in on each other
  | 'cover'                                                                       // guards backing up a colleague
  | 'chase' | 'seize'                                                             // guards and police
  | 'return' | 'board';                                                           // police

const STATE: Record<Mode, NpcState> = { routine: 'routine', react: 'suspicious', investigate: 'suspicious', look: 'suspicious', search: 'search', power: 'suspicious', check: 'suspicious', cover: 'suspicious', report: 'alert', alert: 'alert', cower: 'alert', chase: 'alert', seize: 'alert', return: 'routine', board: 'routine' };
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Overhead comments: what someone just heard, saw, or ruled out. */
export const REMARK = { clear: 5, radio: 6, ear: 7, eye: 8, talk: 9 } as const;

export abstract class Npc implements NpcView {
  abstract readonly kind: NpcView['kind'];
  activity = '';
  mode: Mode = 'routine';
  present = true;
  asleep = false;
  /** 0-1 certainty that the player is an intruder. */
  detect = 0;
  sees = false;
  lastSeen = -99;
  alarmHeard = -99;
  lastKnown: Spot | null = null;
  knowsHide: string | null = null;
  headYaw = 0;
  torch = false;
  fov = 1.8;
  range = 13;
  eye = 1.6;
  /** Grows with every scare; makes people quicker to notice. */
  nerves = 0;
  /** Room lamps this person is keeping on. */
  readonly lamps = new Set<string>();
  /** Icon shown briefly over the head, or -1. */
  get remarkIcon() { return this.sim.now < this.remarkUntil ? this.remarkId : -1; }
  private remarkId = -1; private remarkUntil = -1;
  remark(id: number, seconds = 1.6) { this.remarkId = id; this.remarkUntil = this.sim.now + seconds; }
  /** Seconds of phone or radio call done, 0-1, for the overhead indicator. */
  calling = 0;
  readonly mover: Mover;

  protected goal: Spot | null = null;
  protected pace = 1.3;
  private exact = false;
  private pending = false;
  protected unreachable = false;
  protected timer = 0;
  protected heard = 0;
  protected focus: Spot | null = null;
  protected inspecting: Evidence | null = null;
  protected plan: SearchPoint[] = [];
  protected seat: Seat | null = null;
  private seatFrom: { x: number; z: number; yaw: number } | null = null;
  protected seatT = 0;
  private scan = Math.random() * 0.3;
  private noticing = 0;
  protected scanPhase = Math.random() * 6;
  /** Small sidestep so two people do not stand inside each other. */
  ox = 0; oz = 0;

  constructor(readonly sim: Sim, readonly rig: Rig, readonly id: string, readonly name: string, public houseId: HouseId | null) {
    this.mover = new Mover(sim.ctx.world, { open: (o) => { if (!this.canPass(o)) { this.pending = true; return false; } this.openDoor(o); return true; }, shut: (o) => this.shouldShut(o), close: (o) => this.closeDoor(o) });
    rig.onStep = () => this.footstep();
  }
  get x() { return this.mover.x; } get z() { return this.mover.z; } get level(): Level { return this.mover.level; } get y() { return this.mover.y; }
  get yaw() { return this.mover.yaw + this.headYaw; }
  get state(): NpcState { return this.present ? STATE[this.mode] : 'away'; }
  get spot(): Spot { return { x: this.x, z: this.z, level: this.level }; }
  bearing(p: { x: number; z: number }) { return angleDiff(Math.atan2(p.x - this.x, p.z - this.z), this.yaw); }

  // ------------------------------------------------------------ doors

  canPass = (o: Opening) => o.kind !== 'vault' && o.kind !== 'garage' && (o.kind !== 'gate' || !o.locked || o.houseId === this.houseId) && (o.houseId === this.houseId || o.open || o.broken || !o.locked);
  protected openDoor(o: Opening) {
    if (o.open) return;
    o.open = true; o.locked = false;
    this.sound('door_open', 0.5, o);
    this.sim.ctx.bus.emit('openingChanged', { opening: o, by: 'npc', how: 'open' });
  }
  protected shouldShut(o: Opening) { return o.open && !o.broken && STATE[this.mode] !== 'alert'; }
  protected closeDoor(o: Opening) {
    const p = this.sim.player;
    if (Math.hypot(p.x - o.x, p.z - o.z) < 0.75 && p.level === o.level) return;
    for (const n of this.sim.npcs) if (n !== this && n.present && n.level === o.level && Math.hypot(n.x - o.x, n.z - o.z) < 0.9) return;
    o.open = false; o.locked = o.lock.type !== 'none' && !o.broken;
    this.sound('door_close', 0.4, o);
    this.sim.ctx.bus.emit('openingChanged', { opening: o, by: 'npc', how: 'close' });
  }
  protected sound(id: SfxId, volume: number, at: { x: number; z: number; level?: Level } = this) { this.sim.ctx.audio.play(id, { x: at.x, z: at.z, level: at.level ?? this.level, volume }); }
  private footstep() {
    const p = this.sim.player;
    if (this.kind === 'dog' || !this.present || Math.hypot(p.x - this.x, p.z - this.z) > 14) return;
    this.sound(`step_${this.sim.ctx.world.surfaceAt(this.x, this.z, this.level)}` as SfxId, this.mover.speed > 2.5 ? 0.6 : 0.28);
  }

  // ------------------------------------------------------------ moving

  /** Switch on the lamps of up to two rooms and let go of the others, unless `hold` keeps every room visited lit. */
  protected keepLit(a: string | null, b: string | null = null, hold = false) {
    const { lights } = this.sim.ctx;
    if (!hold) for (const id of this.lamps) if (id !== a && id !== b) {
      this.lamps.delete(id);
      if (this.sim.nightLamps.has(id) && this.sim.dimIndoors) continue;
      if (!this.sim.npcs.some((n) => n.lamps.has(id))) { lights.setRoom(id, false); this.sound('switch', 0.25); }
    }
    for (const id of [a, b]) if (id) {
      const l = lights.room(id); if (!l) continue;
      this.lamps.add(id);
      if (!l.on) { l.on = true; this.sound('switch', 0.3); }
    }
  }
  /** Looking for someone: every room gone through is left lit until the search is over. */
  protected get combing() { return this.mode === 'search' || this.mode === 'investigate' || this.mode === 'look'; }
  protected get roomHere(): string | null { const r = this.sim.ctx.world.roomAt(this.x, this.z, this.level); return r && r.kind !== 'balcony' ? r.id : null; }

  /** Head for a place. Repeated calls with the same place only update the pace. */
  go(to: Spot, pace: number, exact = false) {
    this.pace = pace;
    if (this.goal && this.goal.level === to.level && Math.hypot(this.goal.x - to.x, this.goal.z - to.z) < 0.12 && (this.pending || this.mover.route)) return;
    this.goal = { x: to.x, z: to.z, level: to.level }; this.exact = exact; this.pending = true; this.unreachable = false;
  }
  halt() { this.goal = null; this.pending = false; if (!this.mover.climbing) this.mover.stop(); }
  /** Walk toward the goal, getting up first if seated. True once there, or when it cannot be reached. */
  protected travel(dt: number): boolean {
    if (this.seat) { if (!this.rise(dt)) return false; }
    if (this.pending && !this.mover.climbing) {
      const r: Route | null | undefined = this.sim.route(this.spot, this.goal!, this.canPass, this.exact);
      if (r === undefined) { if (!this.mover.route) { this.mover.speed *= Math.exp(-dt * 6); return false; } } else {
        this.pending = false;
        if (r) this.mover.follow(r); else { this.unreachable = true; this.mover.stop(); return true; }
      }
    }
    return this.mover.advance(dt, this.pace) && !this.pending;
  }
  face(p: { x: number; z: number }, dt: number, rate = 5) { return this.mover.turn(Math.atan2(p.x - this.x, p.z - this.z), dt, rate); }

  // ------------------------------------------------------------ furniture

  protected useSeat(s: Seat, instantly = false) {
    this.seat = s; this.seatFrom = { x: this.x, z: this.z, yaw: this.mover.yaw }; this.seatT = instantly ? 1 : 0; this.mover.stop();
    this.poseSeat();
  }
  get seated() { return !!this.seat && this.seatT > 0.3; }
  /** Drop of the head below standing height while seated or lying. */
  get seatedHeight() { return this.seat && this.seatT > 0.6 ? (this.seat.bed && this.seatT > 0.8 ? -1.35 : -0.42) : 0; }
  protected get settled() { return !!this.seat && this.seatT >= 1; }
  protected settle(dt: number) { if (this.seat && this.seatT < 1) { this.seatT = Math.min(1, this.seatT + dt / (this.seat.bed ? 3 : 1.3)); this.poseSeat(); } return this.settled; }
  protected rise(dt: number): boolean {
    if (!this.seat) return true;
    this.asleep = false;
    this.seatT = Math.max(0, this.seatT - dt / (this.seat.bed ? 2.1 : 1));
    this.poseSeat();
    if (this.seatT > 0) return false;
    this.seat = null; this.mover.speed = 0;
    return true;
  }
  private poseSeat() {
    const s = this.seat!, f = this.seatFrom!, m = this.mover, t = this.seatT, floor = this.level * 3, turned = s.bed ? 0.22 : 0.35, sat = s.bed ? 0.5 : 1;
    const k = smooth(Math.min(1, Math.max(0, (t - turned) / (sat - turned)))), yawT = smooth(Math.min(1, t / turned));
    m.yaw = f.yaw + angleDiff(s.yaw, f.yaw) * yawT;
    m.x = f.x + (s.edge.x - f.x) * k; m.z = f.z + (s.edge.z - f.z) * k; m.y = floor;
    this.rig.seat = s.seatH;
    if (s.bed && t > sat) { const e = smooth((t - sat) / (1 - sat)); m.x += (s.x - s.edge.x) * e; m.z += (s.z - s.edge.z) * e; m.y = floor + s.y * e; }
    this.seatPose = t < turned + (sat - turned) * 0.3 ? 'idle' : s.bed && t <= sat + 0.05 ? 'sit' : s.pose;
  }
  protected seatPose: Pose = 'idle';

  // ------------------------------------------------------------ senses

  protected exposed() {
    const { state } = this.sim.ctx, p = state.player;
    return state.mode === 'playing' && !this.sim.caught && p.level === this.level && (!p.hiddenIn || p.hiddenIn === this.knowsHide);
  }
  /** Multiplier on how quickly this person makes up their mind. */
  protected alertness() { return (this.mode === 'routine' ? 1 : this.mode === 'search' ? 1.9 : 1.5) * (1 + 0.22 * Math.min(3, this.nerves)); }
  protected sense(dt: number) {
    const { sim } = this, p = sim.player;
    this.sees = false;
    if (!this.asleep && this.exposed()) {
      const d = dist(this, p), known = STATE[this.mode] === 'alert';
      if (d < this.range * 1.35) {
        const angle = Math.atan2(Math.sin(this.bearing(p)), Math.cos(this.bearing(p))), wide = known ? Math.max(this.fov, 2.6) : this.fov;
        if (Math.abs(angle) < wide / 2 || d < 1.1) {
          const clear = sim.ctx.world.see(this.x, this.z, this.eye, p.x, p.z, p.crouch ? 0.72 : 1.4, this.level), rude = known ? 1 : sim.trespass(this.houseId, this.kind === 'police');
          const rate = p.hiddenIn ? 0 : detectionRate({ distance: d, angle, fov: wide, range: known ? this.range * 1.3 : this.range, visibility: Math.max(p.visibility, known ? 0.12 : 0), clear }) * rude;
          if (rate > 0) {
            this.detect = Math.min(1, this.detect + rate * this.alertness() * dt);
            this.sees = known || this.detect > 0.2; this.lastSeen = sim.now;
            if (this.sees) this.lastKnown = { x: p.x, z: p.z, level: p.level };
          }
        }
      }
    }
    if (sim.now - this.lastSeen > 1) this.detect = Math.max(STATE[this.mode] === 'alert' ? 0.6 : 0, this.detect - dt * (this.mode === 'routine' ? 0.14 : 0.06));
    this.heard = Math.max(0, this.heard - dt * 0.13);
    this.watchBeam(dt);
    this.scan -= dt;
    if (this.scan <= 0 && !this.asleep && this.houseId) { this.scan = 0.3; this.lookForEvidence(); }
  }
  /** A flashlight beam sweeping past gives the player away before they are seen themselves. */
  private watchBeam(dt: number) {
    const p = this.sim.player;
    if (!p.flashlight || this.asleep || !this.exposed() || p.hiddenIn || STATE[this.mode] === 'alert' || !this.sim.trespass(this.houseId, this.kind === 'police')) return;
    const x = p.x + Math.sin(p.yaw) * 3.2, z = p.z + Math.cos(p.yaw) * 3.2, d = Math.hypot(x - this.x, z - this.z);
    if (d < 9 && Math.abs(this.bearing({ x, z })) < this.fov / 2 && this.sim.ctx.world.see(this.x, this.z, this.eye, x, z, 0.5, this.level) && this.sim.ctx.world.see(p.x, p.z, 1.1, x, z, 0.5, this.level)) {
      this.detect = Math.max(this.detect, Math.min(0.62, this.detect + dt * 0.55)); this.lastKnown = { x: p.x, z: p.z, level: p.level }; this.lastSeen = this.sim.now;
    }
  }
  private lookForEvidence() {
    const { sim } = this, { world, lights } = sim.ctx;
    let found: Evidence | null = null;
    const outdoors = !world.houseAt(this.x, this.z, this.level);
    if (STATE[this.mode] !== 'alert' && this.mode !== 'power') for (const e of sim.evidence) {
      if (e.noticed || e.houseId !== this.houseId || e.level !== this.level) continue;
      // Nobody in the garden can tell that a drawer or a trinket inside has been gone through.
      if (outdoors && (e.kind === 'container' || (e.kind === 'loot' && !e.big))) continue;
      const d = dist(this, e), reach = e.kind === 'loot' ? (e.big ? 7 : 4.6) : e.kind === 'container' ? 4.6 : 8;
      if (d > reach || Math.abs(this.bearing(e)) > this.fov / 2) continue;
      const k = Math.max(0, 1 - 0.5 / Math.max(0.5, d)), ex = this.x + (e.x - this.x) * k, ez = this.z + (e.z - this.z) * k;
      if (!world.see(this.x, this.z, this.eye, ex, ez, 1.1, this.level)) continue;
      if (!this.torch && lights.at(ex, ez, this.level) < 0.16) continue;
      found = e; break;
    }
    this.noticing = found ? this.noticing + 0.3 : 0;
    if (found && this.noticing >= 0.6) { this.noticing = 0; found.noticed = true; this.notice(found); }
  }
  protected notice(e: Evidence) { if (this.mode === 'search') { this.sim.suspect(e.houseId, e.weight); return; } this.inspecting = e; this.remark(REMARK.eye); this.suspect(this.besideEvidence(e)); }
  /** Openings are looked at from inside the house. */
  protected besideEvidence(e: Evidence): Spot {
    const o = e.opening;
    if (o) for (const s of [0.7, -0.7]) { const x = o.x + (o.axis === 'x' ? 0 : s), z = o.z + (o.axis === 'x' ? s : 0); if (this.sim.ctx.world.houseAt(x, z, o.level)?.id === o.houseId) return { x, z, level: o.level }; }
    return { x: e.x, z: e.z, level: e.level };
  }
  hear(e: NoiseEvent, amount: number) {
    if (STATE[this.mode] === 'alert') { if (e.byPlayer) { this.lastKnown = { x: e.x, z: e.z, level: e.level }; this.onHeardInAlert(); } return; }
    this.heard = Math.min(1.6, this.heard + amount * (1 + 0.15 * Math.min(3, this.nerves)));
    // It takes less to wake someone than to make them get up from the sofa: they were not expecting any sound at all.
    if (this.heard >= (this.asleep ? 0.5 : 0.85)) { const loud = this.heard; this.heard = 0.35; if (this.kind !== 'dog') this.remark(REMARK.ear, 1.3); this.suspect({ x: e.x, z: e.z, level: e.level }, loud > 1.35); }
  }
  protected onHeardInAlert() {}

  // ------------------------------------------------------------ investigating

  /** Something is off over there. */
  suspect(at: Spot, urgent = false) {
    if (STATE[this.mode] === 'alert') return;
    const calm = this.mode === 'routine';
    this.lastKnown = at; this.focus = at;
    this.sim.normalTime();
    if (calm || this.asleep) { this.sound(this.kind === 'dog' ? 'growl' : 'huh', 0.8); this.sim.ctx.audio.play('suspicious', { x: this.x, z: this.z, level: this.level, volume: 0.5 }); this.nerves += 0.5; }
    this.asleep = false;
    if (this.mode === 'search' && !urgent) { this.plan.unshift({ spot: at, hide: null }); this.goal = null; return; }
    this.mode = 'react'; this.timer = urgent ? 0.5 : 1; this.halt();
  }
  /** Where to walk for a disturbance at `at`; null to only turn and look. */
  protected abstract reachFor(at: Spot): Spot | null;
  protected think(dt: number) {
    const { sim } = this;
    if (this.detect >= 1 && STATE[this.mode] !== 'alert') { this.onSpot(); return; }
    if (this.detect >= 0.45 && this.lastKnown && (this.mode === 'routine' || ((this.mode === 'investigate' || this.mode === 'look' || this.mode === 'power' || this.mode === 'check' || this.mode === 'cover') && sim.now - this.lastSeen < 0.2 && this.focus && dist(this.focus, this.lastKnown) > 1.5))) this.suspect(this.lastKnown);
    switch (this.mode) {
      case 'react':
        this.timer -= dt; this.mover.speed = 0;
        if (this.seat) { if (!this.rise(dt)) break; } else if (this.focus) this.face(this.focus, dt);
        if (this.timer <= 0) { const to = this.focus && this.reachFor(this.focus); if (to) { this.mode = 'investigate'; this.go(to, 1.55); } else this.beginLook(3.2); }
        break;
      case 'investigate': if (this.travel(dt)) this.beginLook(3); break;
      case 'look': this.lookAround(dt); if (this.timer <= 0) this.conclude(); break;
      case 'search': this.search(dt); break;
    }
  }
  protected beginLook(t: number) { this.mode = 'look'; this.timer = t; this.scanPhase = 0; this.halt(); if (this.inspecting) this.inspect(this.inspecting); }
  protected lookAround(dt: number) {
    this.timer -= dt; this.scanPhase += dt;
    const base = this.focus && dist(this, this.focus) > 0.8 ? Math.atan2(this.focus.x - this.x, this.focus.z - this.z) : this.mover.yaw;
    this.mover.turn(base + Math.sin(this.scanPhase * 1.5) * 0.7, dt, 2.2);
  }
  /** Deal with something out of place: shut doors, take stock of what is missing. */
  protected inspect(e: Evidence) {
    const o = e.opening;
    if (e.kind === 'door' && o && o.open && dist(this, e) < 2.4) this.closeDoor(o);
    this.sim.suspect(e.houseId, e.weight);
  }
  protected conclude() {
    this.inspecting = null; this.focus = null;
    if (this.detect > 0.3 && this.lastKnown) { this.beginSearch(this.lastKnown, 3); return; }
    this.calm();
  }
  protected calm() { this.mode = 'routine'; this.detect = Math.min(this.detect, 0.2); this.lastKnown = null; this.focus = null; this.goal = null; this.resume(); }
  protected abstract resume(): void;
  protected abstract onSpot(): void;

  beginSearch(at: Spot, count: number, chance = 0.3) {
    this.mode = 'search'; this.plan = this.sim.searchPlan(at, this.houseId, count, chance); this.timer = 0; this.goal = null; this.detect = Math.min(this.detect, 0.6);
  }
  private searching: SearchPoint | null = null;
  protected searchPace = 1.7;
  protected search(dt: number) {
    if (!this.goal) {
      this.searching = this.plan.shift() ?? null;
      if (!this.searching) { this.searchDone(); return; }
      this.go(this.searching.spot, this.searchPace); this.timer = this.searching.hide ? 1.7 : 2; this.scanPhase = 0;
    }
    if (!this.travel(dt)) return;
    const f = this.searching?.hide ?? null;
    this.focus = f ? { x: f.x, z: f.z, level: f.level } : null;
    if (f && !this.unreachable) { this.timer -= dt; this.face(f, dt); if (this.timer < 0.5 && this.sim.player.hiddenIn === f.id && this.sim.ctx.state.mode === 'playing') { this.found(f); return; } } else this.lookAround(dt);
    if (this.timer <= 0) { this.goal = null; if (this.searching?.hide && this.kind !== 'dog') this.remark(REMARK.clear, 1.2); }
  }
  protected searchDone() { this.calm(); }
  /** Opened the very place the player is hiding in. */
  protected found(f: Furniture) { this.knowsHide = f.id; this.lastSeen = this.sim.now; this.detect = 1; this.lastKnown = { x: this.sim.player.x, z: this.sim.player.z, level: this.level }; this.onSpot(); }

  // ------------------------------------------------------------ frame

  step(dt: number) { if (!this.present) { this.absent(dt); return; } this.sense(dt); this.think(dt); }
  protected abstract absent(dt: number): void;
  abstract reset(): void;
  protected clear() {
    this.keepLit(null); this.remarkUntil = -1;
    this.mode = 'routine'; this.detect = 0; this.heard = 0; this.sees = false; this.lastSeen = this.alarmHeard = -99; this.lastKnown = null; this.knowsHide = null; this.focus = null; this.inspecting = null; this.plan = []; this.goal = null; this.pending = false;
    this.seat = null; this.seatT = 0; this.asleep = false; this.nerves = 0; this.calling = 0; this.torch = false; this.timer = 0; this.headYaw = 0; this.ox = this.oz = 0; this.mover.stop();
  }
  /** Pose for standing still, when nothing more specific applies. */
  protected restPose(): Pose { return 'idle'; }
  protected chooseTorch() {
    const outdoorsOrDark = this.sim.ctx.lights.at(this.x, this.z, this.level) < 0.3;
    this.torch = this.present && !this.seat && this.mode !== 'routine' && STATE[this.mode] !== 'alert' && outdoorsOrDark;
  }
  /** Seconds between torch decisions, to avoid flicker at the edge of a light. */
  private torchT = Math.random();
  animate(dt: number) {
    const { sim } = this, g = this.rig.group;
    if ((this.torchT -= dt) <= 0) { this.torchT = 0.5; this.chooseTorch(); }
    const p = sim.player, aware = this.detect > 0.25 && sim.now - this.lastSeen < 1.5;
    let want = 0, pitch = 0;
    if (!this.asleep) {
      if (aware && dist(this, p) > 0.4) { want = angleDiff(Math.atan2(p.x - this.x, p.z - this.z), this.mover.yaw); pitch = p.crouch ? 0.2 : 0; }
      else if (this.focus && dist(this, this.focus) > 0.8 && this.mode !== 'look') want = angleDiff(Math.atan2(this.focus.x - this.x, this.focus.z - this.z), this.mover.yaw);
      else want = this.glance(dt);
      if (Math.abs(want) > 1.9) want = 0;
      want = Math.max(-1.1, Math.min(1.1, want));
    }
    this.headYaw += (want - this.headYaw) * (1 - Math.exp(-dt * 5));
    this.rig.look(this.headYaw, pitch); this.rig.setTorch(this.torch);
    const door = this.mover.reaching;
    if (door) { const h = this.sim.handle(door); this.rig.setReach(h.x, this.y + 1, h.z); } else this.rig.setReach(null);
    const stairs = this.y > 0.02 && this.y < 2.98 || (this.level === 0 && !!sim.ctx.world.stairT(this.x + Math.sin(this.mover.yaw) * 0.4, this.z + Math.cos(this.mover.yaw) * 0.4));
    this.rig.setGround(stairs ? sim.ctx.world.tread : null);
    const v = this.mover.speed;
    this.rig.setPose(this.seat ? this.seatPose : v > 2.5 ? 'run' : v > 0.12 ? 'walk' : this.restPose(), this.seat ? 0 : v);
    g.position.set(this.x + this.ox, this.y, this.z + this.oz); g.rotation.y = this.mover.yaw;
    this.rig.update(dt);
  }
  /** Idle head movement while nothing demands attention. */
  protected glance(_dt: number): number { return 0; }
}
