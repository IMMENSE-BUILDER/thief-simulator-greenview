import type { BreakerDef, Furniture, GuardDef, HouseId, NpcView, Pose, Spot } from '../core/types';
import { createRig, type Rig } from '../characters';
import { Npc, REMARK } from './npc';
import { onDuty } from './schedule';
import { dist, type Sim } from './sim';

/** Shared by private guards and police: run the player down, search where they were last seen. */
export abstract class Hunter extends Npc {
  protected runPace = 4.25;
  private replan = 0;
  private lost = 0;
  private stopped = 0;
  constructor(sim: Sim, rig: Rig, id: string, name: string, houseId: HouseId | null) { super(sim, rig, id, name, houseId); this.range = 15.5; this.fov = 1.65; this.searchPace = 2; }

  protected onSpot() {
    if (this.mode === 'chase' || this.mode === 'seize') return;
    this.halt(); this.lost = 0; this.replan = 0;
    this.mode = this.knowsHide ? 'seize' : 'chase';
    this.sim.spotted(this, this.houseId ?? this.sim.ctx.world.houseIdOf(this.sim.player.x, this.sim.player.z));
    this.sound('shout', 1); this.sim.noise('shout', this.x, this.z, this.level, 15, this);
    this.raise();
  }
  /** Tell colleagues. */
  protected abstract raise(): void;
  protected abstract giveUp(at: Spot): void;
  /** How far from their post this person will run. */
  protected withinLeash(_p: { x: number; z: number }) { return true; }

  protected think(dt: number) {
    super.think(dt);
    if (this.combing) { if (this.sim.dimIndoors) this.keepLit(this.roomHere, null, true); } else if (this.lamps.size && this.state !== 'alert') this.keepLit(null);
    if (this.mode === 'chase') this.chase(dt); else if (this.mode === 'seize') this.seize(dt);
  }
  private chase(dt: number) {
    const { sim } = this, p = sim.player, car = p.vehicle ? sim.ctx.state.vehicles[p.vehicle] : null;
    if (p.hiddenIn && p.hiddenIn === this.knowsHide) { this.mode = 'seize'; this.goal = null; return; }
    if (this.sees) this.lost = 0; else this.lost += dt;
    const target = this.lastKnown ?? this.spot, d = dist(this, target);
    this.replan -= dt;
    if (this.replan <= 0) { this.replan = this.sees ? 0.35 : 1; const w = sim.ctx.world.nearestWalkable(target.x, target.z, target.level); if (w) this.go(w, this.runPace); }
    const arrived = this.goal ? this.travel(dt) : true, gap = dist(this, p);
    if (this.sees && !p.hiddenIn && p.level === this.level) {
      if (!car && gap < 0.95) { sim.catchPlayer(this.name); return; }
      if (car && gap < 2.6 && Math.abs(car.speed) < 0.6) { if ((this.stopped += dt) > 1.1) sim.catchPlayer(this.name); } else this.stopped = 0;
      if (!car && gap < 2 && arrived) this.closeIn(p, dt);
    }
    if ((!this.sees && arrived && this.lost > 0.6) || this.lost > 7 || !this.withinLeash(target)) { this.halt(); this.giveUp(target); }
    void d;
  }
  /** Last step off the grid, straight at the player. */
  private closeIn(p: { x: number; z: number }, dt: number) {
    const m = this.mover, d = dist(m, p), k = Math.min(1, (this.runPace * 0.7 * dt) / Math.max(0.01, d)), n = this.sim.ctx.world.move(m.x, m.z, m.level, (p.x - m.x) * k, (p.z - m.z) * k, 0.24);
    if (n.level === m.level) { m.x = n.x; m.z = n.z; m.y = n.y; m.speed = this.runPace * 0.7; } this.face(p, dt, 9);
  }
  /** Drag the player out of a hiding place they were seen entering. */
  private seize(dt: number) {
    const p = this.sim.player, f: Furniture | undefined = p.hiddenIn ? this.sim.ctx.world.furniture.get(p.hiddenIn) : undefined;
    if (!f || p.hiddenIn !== this.knowsHide) { this.knowsHide = null; this.mode = 'chase'; this.lastKnown = { x: p.x, z: p.z, level: p.level }; this.goal = null; return; }
    if (!this.goal) { const s = this.sim.besideFurniture(f); if (s) this.go(s, this.runPace); else { this.giveUp(this.spot); return; } this.timer = 0.6; }
    if (!this.travel(dt)) return;
    this.face(f, dt, 8); this.timer -= dt;
    if (this.timer <= 0) { if (dist(this, f) < 3) this.sim.catchPlayer(this.name); else this.giveUp(this.spot); }
  }
  protected restPose(): Pose { return this.torch ? 'aim_light' : 'idle'; }
  protected chooseTorch() { this.torch = this.present && this.sim.ctx.lights.at(this.x, this.z, this.level) < 0.6 && this.sim.dark; }
  protected glance() { return (this.mover.speed > 0.2 ? 0.5 : 0.75) * Math.sin(this.sim.now * 1.15 + this.scanPhase * 0.2); }
}

export class Guard extends Hunter {
  readonly kind: NpcView['kind'] = 'guard';
  private leg = 0;
  private pause = 0;
  private radioed = true;
  private leavingPost = false;
  private breaker: BreakerDef | null = null;
  constructor(sim: Sim, readonly def: GuardDef) { super(sim, createRig('guard'), def.id, def.name, def.houseId); this.range = def.sight ?? this.range; }

  reset() {
    this.clear(); this.radioed = true; this.leavingPost = false; this.breaker = null; this.pause = 1 + Math.random() * 2;
    this.present = onDuty(this.def, this.sim.ctx.state.time);
    this.leg = Math.floor(Math.random() * this.def.route.length);
    const p = this.def.route[this.leg], n = this.def.route[(this.leg + 1) % this.def.route.length];
    this.mover.place(this.sim.ctx.world.nearestWalkable(p.x, p.z, p.level) ?? p, Math.atan2(n.x - p.x, n.z - p.z));
    this.activity = this.present ? 'On patrol' : 'Off duty';
  }
  protected think(dt: number) {
    super.think(dt);
    if (this.mode === 'cover') this.hold(dt); else if (this.mode === 'routine') this.patrol(dt); else if (this.mode === 'power') this.fixPower(dt);
    if (!this.radioed && (this.mode === 'chase' || this.mode === 'seize')) {
      this.calling += dt / 3.5;
      if (this.calling >= 1) { this.radioed = true; this.calling = 0; this.sim.police.call(this.def.houseId, `${this.name} radioed for backup`, this.lastKnown); }
    }
  }
  private patrol(dt: number) {
    const duty = onDuty(this.def, this.sim.ctx.state.time), r = this.def.route;
    if (!duty && !this.leavingPost) { this.leavingPost = true; this.activity = 'Going off duty'; const h = this.sim.house(this.def.houseId); this.go(h.id === 'h106' ? { x: -40, z: -6.4, level: 0 } : { x: 112, z: Math.sign(h.center.z) * 6.4, level: 0 }, 1.35); }
    if (this.leavingPost) {
      if (duty) { this.leavingPost = false; this.goal = null; this.activity = 'On patrol'; return; }
      const p = this.sim.player;
      if (this.travel(dt) || (!this.sim.ctx.world.lotAt(this.x, this.z) && !this.sim.ctx.view.project(this.x, 1, this.z).visible && dist(this, p) > 24)) { this.halt(); this.present = false; this.leavingPost = false; this.activity = 'Off duty'; }
      return;
    }
    if (this.pause > 0) { this.pause -= dt; this.mover.speed = 0; if (this.mate && this.pause > 0.3) this.face(this.mate, dt, 4); else this.mate = null; return; }
    this.greet();
    if (!this.goal) { this.leg = (this.leg + 1) % r.length; this.go(r[this.leg], this.def.pace ?? 1.25); }
    if (this.travel(dt)) { this.goal = null; this.pause = 1.8 + Math.random() * 3; }
  }
  private mate: Guard | null = null;
  private greeted = -99;
  private colleagues() { return this.sim.housemates(this).filter((n): n is Guard => n instanceof Guard && !n.leavingPost); }
  /** Two patrols crossing stop for a word before moving on. */
  private greet() {
    const { sim } = this;
    if (sim.now - this.greeted < 45) return;
    const o = this.colleagues().find((n) => n.mode === 'routine' && n.level === this.level && dist(n, this) < 1.9 && sim.now - n.greeted >= 45 && sim.ctx.world.see(this.x, this.z, 1.6, n.x, n.z, 1.6, this.level));
    if (!o) return;
    for (const [a, b] of [[this, o], [o, this]] as const) { a.greeted = sim.now; a.mate = b; a.pause = 2.6; a.remark(REMARK.talk, 2.2); }
  }
  suspect(at: Spot, urgent = false) {
    const calm = this.mode === 'routine';
    super.suspect(at, urgent);
    if (!calm || this.mode !== 'react') return;
    const o = this.colleagues().filter((n) => n.mode === 'routine').sort((a, b) => dist(a, at) - dist(b, at))[0];
    if (o) { this.remark(REMARK.radio, 1.4); this.sound('radio', 0.6); o.cover(at); }
  }
  /** Called over the radio: take the post that closes off the disturbance, and watch it. */
  private cover(at: Spot) {
    const posts = this.def.route.filter((p) => dist(p, at) > 3.5).sort((a, b) => dist(a, at) + (a.level === at.level ? 0 : 7) - dist(b, at) - (b.level === at.level ? 0 : 7));
    this.mode = 'cover'; this.focus = at; this.halt(); this.timer = 9; this.remark(REMARK.radio, 1.4);
    if (posts[0]) this.go(posts[0], 2);
  }
  private hold(dt: number) {
    if (this.goal && !this.travel(dt)) return;
    this.goal = null; this.mover.speed = 0; this.lookAround(dt);
    const busy = this.colleagues().some((n) => n.mode === 'investigate' || n.mode === 'look' || n.mode === 'react');
    if (this.timer <= 0 && !busy) this.calm();
  }
  protected absent() {
    if (!onDuty(this.def, this.sim.ctx.state.time)) return;
    const h = this.sim.house(this.def.houseId), { world } = this.sim.ctx, start = h.id === 'h106' ? { x: -40, z: -6.4 } : { x: Math.min(112, h.center.x + 45), z: Math.sign(h.center.z) * 6.4 };
    this.clear(); this.present = true; this.radioed = true; this.activity = 'On patrol';
    this.mover.place(world.nearestWalkable(start.x, start.z, 0) ?? { ...start, level: 0 }, -Math.PI / 2); this.pause = 0; this.leg = this.def.route.length - 1;
  }
  protected resume() { this.goal = null; this.pause = 0.6; let best = 0, bd = Infinity; this.def.route.forEach((p, i) => { const d = dist(p, this) + (p.level === this.level ? 0 : 8); if (d < bd) { bd = d; best = i; } }); this.leg = (best + this.def.route.length - 1) % this.def.route.length; }
  protected reachFor(at: Spot): Spot | null { return this.withinLeash(at) ? this.sim.ctx.world.nearestWalkable(at.x, at.z, at.level) : null; }
  protected withinLeash(p: { x: number; z: number }) { const l = this.sim.house(this.def.houseId).lot; return p.x > l.x0 - 10 && p.x < l.x1 + 10 && p.z > l.z0 - 10 && p.z < l.z1 + 10; }
  protected raise() {
    this.radioed = false; this.calling = 0.001; this.sound('radio', 0.9);
    for (const n of this.sim.housemates(this)) if (n.kind === 'guard' && this.lastKnown) n.suspect(this.lastKnown, true);
  }
  protected giveUp(at: Spot) { this.calling = 0; this.radioed = true; this.sim.suspect(this.def.houseId, 0.5); if (this.withinLeash(at)) this.beginSearch(at, 6, 0.45); else this.calm(); }
  protected conclude() {
    const s = this.sim.suspicion.get(this.def.houseId) ?? 0, at = this.focus ?? this.spot;
    this.inspecting = null;
    if (s >= 1 && this.sim.ctx.state.police.phase === 'none') { this.sound('radio', 0.9); this.sim.police.call(this.def.houseId, `${this.name} found signs of a break-in`, at); }
    if (s >= 0.5 || this.detect > 0.3) this.beginSearch(at, 4, 0.35); else this.calm();
  }
  checkPower(b: BreakerDef): boolean {
    if (!this.present || this.mode !== 'routine' || this.leavingPost) return false;
    const s = this.sim.ctx.world.nearestWalkable(b.x + Math.sin(b.yaw) * 0.65, b.z + Math.cos(b.yaw) * 0.65, 0, 2);
    if (!s) return false;
    this.breaker = b; this.mode = 'power'; this.timer = 2.6; this.sound('radio', 0.6); this.go(s, 1.9);
    return true;
  }
  private fixPower(dt: number) {
    const b = this.breaker!;
    if (!this.travel(dt)) return;
    this.mover.turn(b.yaw + Math.PI, dt);
    if ((this.timer -= dt) > 0) return;
    const h = this.sim.ctx.state.houses[b.houseId];
    if ((h.powerOff[b.power] ?? 0) > 0) { delete h.powerOff[b.power]; this.sound('breaker', 0.8); this.sim.ctx.bus.emit('powerChanged', { houseId: b.houseId, power: b.power, on: true }); this.sim.suspect(b.houseId, 0.3); }
    this.beginSearch(this.spot, 3, 0.4);
  }
  animate(dt: number) { this.rig.setPointing(this.mode === 'chase' && this.mover.speed < 1); super.animate(dt); }
}
