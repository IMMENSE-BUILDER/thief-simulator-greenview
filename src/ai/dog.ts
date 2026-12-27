import type { Furniture, GuardDef, NoiseEvent, Opening, Pose, Spot } from '../core/types';
import { createDog, type DogRig } from '../characters';
import { Npc } from './npc';
import { dist, type Sim } from './sim';

const PIN_TIME = 2.4;

/** Loose in the yard: sharp nose and ears, cannot open doors, wakes the house by barking. */
export class Dog extends Npc {
  readonly kind = 'dog' as const;
  private leg = 0;
  private rest = 0;
  private lying = false;
  private bark = 0;
  private lost = 0;
  private pinned = 0;
  private replan = 0;
  private readonly dog: DogRig;
  constructor(sim: Sim, readonly def: GuardDef) {
    const rig = createDog();
    super(sim, rig, def.id, def.name, def.houseId);
    this.dog = rig; this.range = 9.5; this.fov = 2.1; this.eye = 0.75; this.searchPace = 2.3;
  }
  canPass = (o: Opening) => o.open || (o.broken && o.kind === 'glassdoor');

  reset() {
    this.clear(); this.present = true; this.lost = this.pinned = this.bark = 0; this.leg = Math.floor(Math.random() * this.def.route.length);
    const p = this.def.route[this.leg];
    this.mover.place(this.sim.ctx.world.nearestWalkable(p.x, p.z, p.level) ?? p, Math.random() * 6); this.rest = 4 + Math.random() * 14; this.lying = Math.random() < 0.5; this.activity = 'Guarding the yard';
  }
  protected absent() {}
  protected resume() { this.goal = null; this.rest = 1.5; this.lying = false; }
  protected reachFor(at: Spot) { const l = this.sim.house(this.def.houseId).lot; return at.level === 0 && at.x > l.x0 && at.x < l.x1 && at.z > l.z0 && at.z < l.z1 ? this.sim.ctx.world.nearestWalkable(at.x, at.z, 0) : null; }
  hear(e: NoiseEvent, amount: number) { super.hear(e, amount * (e.byPlayer ? 1.35 : 0.3)); }
  /** Scent: a dog notices company at close range whatever the light. */
  protected sense(dt: number) {
    super.sense(dt);
    const p = this.sim.player, d = dist(this, p);
    if (!this.exposed() || p.vehicle || d > 4.2 || p.hiddenIn) return;
    if (!this.sim.ctx.world.see(this.x, this.z, 0.6, p.x, p.z, 0.6, this.level)) return;
    this.detect = Math.min(1, this.detect + dt * (this.lying ? 0.18 : 0.34) * (1.25 - d / 4.2) * (p.crouch && p.speed < 0.2 ? 0.6 : 1));
    if (this.detect > 0.2) { this.lastSeen = this.sim.now; this.sees = true; this.lastKnown = { x: p.x, z: p.z, level: p.level }; }
  }
  protected onSpot() {
    if (this.mode === 'chase') return;
    this.mode = 'chase'; this.halt(); this.lost = this.pinned = this.replan = this.bark = 0;
    this.sim.normalTime(); this.sim.ctx.audio.play('detected'); this.sim.ctx.state.houses[this.def.houseId].alertedThisRun = true;
  }
  protected found(f: Furniture) { super.found(f); }
  protected think(dt: number) {
    super.think(dt);
    if (this.mode === 'routine') this.patrol(dt); else if (this.mode === 'chase') this.chase(dt);
  }
  private patrol(dt: number) {
    if (this.rest > 0) { this.rest -= dt; this.mover.speed = 0; if (this.rest <= 0) this.lying = false; return; }
    if (!this.goal) { this.leg = (this.leg + 1) % this.def.route.length; this.go(this.def.route[this.leg], 1.15); }
    if (this.travel(dt)) { this.goal = null; this.rest = Math.random() < 0.45 ? 10 + Math.random() * 14 : 1 + Math.random() * 3; this.lying = this.rest > 9; }
  }
  private chase(dt: number) {
    const p = this.sim.player, gap = dist(this, p), reachable = p.level === this.level && !p.hiddenIn && !p.vehicle;
    if (this.sees || (reachable && gap < 6)) { this.lost = 0; this.lastKnown = { x: p.x, z: p.z, level: p.level }; } else this.lost += dt;
    this.bark -= dt;
    if (this.bark <= 0) { this.bark = 0.5 + Math.random() * 0.5; this.dog.bark(); this.sound('bark', 1); this.sim.noise('bark', this.x, this.z, this.level, 21, this); }
    this.replan -= dt;
    if (this.replan <= 0) { this.replan = 0.3; const w = this.lastKnown && this.sim.ctx.world.nearestWalkable(this.lastKnown.x, this.lastKnown.z, this.level); if (w && dist(w, this) > 0.8) this.go(w, 5.3); }
    if (this.goal ? this.travel(dt) : true) { this.goal = null; this.mover.speed = 0; if (this.lastKnown) this.face(this.lastKnown, dt, 9); }
    if (reachable && gap < 1.35 && this.sim.ctx.world.see(this.x, this.z, 0.6, p.x, p.z, 0.6, this.level)) { this.pinned += dt; if (this.pinned > PIN_TIME) this.sim.catchPlayer(this.name); } else this.pinned = Math.max(0, this.pinned - dt * 0.6);
    if (this.lost > 5) { this.halt(); const at = this.lastKnown && this.reachFor(this.lastKnown); if (at) this.beginSearch(at, 3, 0.2); else this.calm(); }
  }
  protected notice() {}
  protected chooseTorch() { this.torch = false; }
  protected restPose(): Pose { return this.mode === 'routine' && this.rest > 0 ? (this.lying ? 'lie' : this.rest > 1.5 ? 'sit' : 'idle') : 'idle'; }
  protected glance() { return 0.7 * Math.sin(this.sim.now * 0.8) * Math.max(0, Math.sin(this.sim.now * 0.23)); }
}
