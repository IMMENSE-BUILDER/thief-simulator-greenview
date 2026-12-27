import { hourOf } from '../core/clock';
import type { BreakerDef, Furniture, Pose, ResidentDef, Room, ScheduleBlock, Spot } from '../core/types';
import { createRig } from '../characters';
import { STREET } from '../data/compile';
import { Npc, REMARK, type Seat } from './npc';
import { angleDiff } from './perception';
import { blockIndexAt, hoursLeft, isAsleep } from './schedule';
import { dist, type Evidence, type Sim } from './sim';

const CHAIRS = new Set(['sofa', 'armchair', 'office_chair', 'theater_seat']);
const CALL_TIME = 7.5;
type Phase = 'travel' | 'settle' | 'use' | 'errand' | 'leaving' | 'arriving';

export class Resident extends Npc {
  readonly kind = 'resident' as const;
  blanket: { visible: boolean; scale: { z: number }; position: { z: number } } | null = null;
  /** Index of the schedule block being lived right now. */
  block = 0;
  private phase: Phase = 'travel';
  private use: { seat: Seat | null; yaw: number | null; pose: Pose } = { seat: null, yaw: null, pose: 'idle' };
  private errandIn = 60;
  private errandLeft = 0;
  private lost = 0;
  private breaker: BreakerDef | null = null;
  private pyjamas = false;
  /** Side of the sofa or bed this person prefers, so couples do not overlap. */
  private readonly side: number;
  private readonly room = new Map<string, Room>();

  constructor(sim: Sim, readonly def: ResidentDef, index: number) {
    super(sim, createRig('resident', def.look), def.id, def.name, def.houseId);
    this.side = index % 2 ? 1 : -1;
    for (const r of sim.house(def.houseId).rooms) this.room.set(r.id, r);
  }
  private get current(): ScheduleBlock { return this.def.schedule[this.block]; }
  private get now() { return blockIndexAt(this.def.schedule, hourOf(this.sim.ctx.state.time)); }
  get home() { return this.sim.house(this.def.houseId); }
  /** Safely out of the picture: gone from the property. */
  get away() { return !this.present; }
  /** Walking out or coming home, for the recon log. */
  get commuting() { return this.phase === 'leaving' || this.phase === 'arriving'; }

  // ------------------------------------------------------------ daily life

  reset() {
    this.clear();
    this.keepLit(null, null);
    this.block = this.now; this.errandIn = 25 + Math.random() * 60; this.lost = 0; this.breaker = null;
    const b = this.current;
    this.dressFor(b, true);
    if (!b.spot) { this.present = false; this.phase = 'travel'; this.activity = b.label; return; }
    this.present = true;
    this.prepare(b);
    const p = this.approach(b);
    this.mover.place(p, this.use.yaw ?? Math.random() * 6);
    if (this.use.seat) this.useSeat(this.use.seat, true);
    this.phase = 'use'; this.asleep = isAsleep(b); this.activity = b.label;
    this.updateRoomLight();
  }
  private dressFor(b: ScheduleBlock, force = false) {
    const want = isAsleep(b) ? true : b.activity === 'breakfast' && hourOf(this.sim.ctx.state.time) < 12 && (this.pyjamas || force) ? true : false;
    if (want !== this.pyjamas || force) { this.pyjamas = want; this.rig.dress(want ? 'night' : 'day'); }
  }
  private front(f: Furniture, along: number, side = 0) { return { x: f.x + Math.sin(f.yaw) * along + Math.cos(f.yaw) * side, z: f.z + Math.cos(f.yaw) * along - Math.sin(f.yaw) * side }; }
  /** Decide how the block's furniture is used. */
  private prepare(b: ScheduleBlock) {
    const { world } = this.sim.ctx, f = b.anchor ? world.furniture.get(b.anchor)! : null;
    this.use = { seat: null, yaw: f ? f.yaw + Math.PI : null, pose: b.activity === 'cook' || b.activity === 'chores' || b.activity === 'shower' || b.activity === 'breakfast' || b.activity === 'eat' || b.activity === 'game' || b.activity === 'work_home' ? 'cook' : 'idle' };
    const chair = (c: Furniture, pose: Pose, back = 0): Seat => {
      const wide = c.spec.w > 1.6 ? c.spec.w * 0.24 * this.side : 0, p = this.front(c, back, wide);
      return { ...p, y: 0, yaw: c.yaw, pose, seatH: 0.44, bed: false, edge: p };
    };
    if (f && isAsleep(b)) {
      const side = f.spec.w > 1.5 ? 0.42 * this.side : 0, p = this.front(f, 0.02, side);
      this.use.seat = { ...p, y: (f.spec.top ?? 0.6) - 0.06, yaw: f.yaw, pose: 'lie', seatH: 0.52, bed: true, edge: this.front(f, f.spec.d / 2 - 0.12, side) };
    } else if (f && CHAIRS.has(f.type)) this.use.seat = chair(f, (b.activity === 'work_home' || b.activity === 'game') && f.type === 'office_chair' ? 'type' : 'sit', f.type === 'office_chair' ? 0 : 0.06);
    else if (f?.type === 'dining_table' || b.activity === 'patio') {
      const type = f ? 'dining_chair' : 'patio_chair', near = this.home.furniture.filter((c) => c.type === type && c.roomId === (f?.roomId ?? null)).sort((p, q) => dist(p, f ?? b.spot!) - dist(q, f ?? b.spot!));
      const c = near[near.length > 1 && this.side > 0 ? 1 : 0];
      if (c) this.use.seat = chair(c, f ? 'type' : 'sit');
    }
    // What the hands rest on: the desk or table in front of a seat, or the worktop someone stands at.
    const seat = this.use.seat, ahead = seat && { x: seat.x + Math.sin(seat.yaw) * 0.6, z: seat.z + Math.cos(seat.yaw) * 0.6 };
    const table = seat ? this.home.furniture.filter((q) => (q.spec.top ?? 0) > 0.6 && q.spec.top! < 0.85 && q.level === b.spot!.level && dist(q, ahead!) < 1.3).sort((p, q) => dist(p, ahead!) - dist(q, ahead!))[0] : f;
    this.top = table?.spec.top ?? (f?.type === 'stove' ? 0.96 : 0);
  }
  /** Standing point from which the furniture is entered. */
  private approach(b: ScheduleBlock): Spot {
    const { world } = this.sim.ctx, s = this.use.seat;
    if (!s) return world.nearestWalkable(b.spot!.x, b.spot!.z, b.spot!.level) ?? b.spot!;
    if (s.bed) { const f = world.furniture.get(b.anchor!)!, p = this.front(f, f.spec.d / 2 + 0.42, 0.42 * this.side * (f.spec.w > 1.5 ? 1 : 0)); return this.stand(p.x, p.z, b.spot!); }
    const ahead = this.stand(s.x + Math.sin(s.yaw) * 0.6, s.z + Math.cos(s.yaw) * 0.6, b.spot!), beside = this.stand(s.x + Math.cos(s.yaw) * 0.55, s.z - Math.sin(s.yaw) * 0.55, b.spot!), behind = this.stand(s.x - Math.sin(s.yaw) * 0.5, s.z - Math.cos(s.yaw) * 0.5, b.spot!);
    return [ahead, beside, behind].sort((p, q) => dist(p, s) - dist(q, s))[0];
  }
  private stand(x: number, z: number, b: Spot): Spot {
    const { world } = this.sim.ctx;
    if (!world.hits(x, z, b.level, 0.26) && world.walkable(x, z, b.level)) return { x, z, level: b.level };
    return world.nearestWalkable(x, z, b.level, 1.6) ?? b;
  }

  protected resume() { this.beginBlock(this.now); }
  private beginBlock(i: number) {
    this.block = i;
    const b = this.current;
    this.activity = b.label; this.errandIn = 45 + Math.random() * 60; this.asleep = false;
    if (!b.spot) { this.phase = 'leaving'; this.dressFor(b); this.go(this.kerb(), 1.35); return; }
    if (!isAsleep(b)) this.dressFor(b);
    this.prepare(b); this.phase = 'travel'; this.go(this.approach(b), 1.2, true);
  }
  /** Where people walk off to: along the sidewalk toward the exit gate. */
  private kerb(): Spot { const side = Math.sign(this.home.center.z) || -1; return { x: 112, z: side * (STREET.halfWidth + STREET.verge + 1), level: 0 }; }

  protected think(dt: number) {
    super.think(dt);
    switch (this.mode) {
      case 'routine': this.live(dt); break;
      case 'alert': this.panic(dt); break;
      case 'report': this.report(dt); break;
      case 'power': this.fixPower(dt); break;
      case 'check': this.lookIn(dt); break;
      case 'cower': this.timer -= dt; if (this.goal) { if (this.travel(dt)) this.goal = null; } else this.mover.speed = 0; if (this.timer <= 0 && this.sim.ctx.state.police.phase === 'none') { this.nerves += 1; this.calm(); } break;
    }
    if (this.present) this.updateRoomLight();
  }
  private live(dt: number) {
    const i = this.now;
    if (i !== this.block && this.phase !== 'arriving') { this.beginBlock(i); return; }
    switch (this.phase) {
      case 'travel': if (this.travel(dt)) { this.phase = 'settle'; if (this.use.seat) { if (isAsleep(this.current)) this.dressFor(this.current); this.useSeat(this.use.seat); } } break;
      case 'settle':
        if (this.use.seat ? this.settle(dt) : this.use.yaw === null || this.mover.turn(this.use.yaw, dt, 4) < 0.05) { this.phase = 'use'; this.asleep = isAsleep(this.current); if (this.asleep) this.keepLit(null, null); }
        break;
      case 'use': {
        this.mover.speed = 0;
        const b = this.current;
        if (this.asleep) break;
        if (b.activity === 'chores') { this.scanPhase -= dt; if (this.scanPhase < 0) { this.scanPhase = 7 + Math.random() * 6; const r = this.room.get(b.roomId!)!, p = this.sim.ctx.world.nearestWalkable(r.x0 + Math.random() * (r.x1 - r.x0), r.z0 + Math.random() * (r.z1 - r.z0), r.level); if (p) { this.use.yaw = Math.random() * 6.28; this.phase = 'travel'; this.go(p, 1); } } }
        this.errandIn -= dt;
        if (this.errandIn <= 0) { this.errandIn = 45 + Math.random() * 60; if (hoursLeft(this.def.schedule, this.block, hourOf(this.sim.ctx.state.time)) > 0.5 && b.activity !== 'shower' && b.activity !== 'patio') this.runErrand(); }
        break;
      }
      case 'errand':
        if (!this.travel(dt)) break;
        if (this.errandYaw !== null) this.mover.turn(this.errandYaw, dt, 4);
        if ((this.errandLeft -= dt) <= 0) { this.phase = 'travel'; this.errandYaw = null; this.go(this.approach(this.current), 1.2, true); }
        break;
      case 'leaving':
        if (this.travel(dt) || (Math.abs(this.z) < 9 && this.unwatched(this.x, this.z) && !this.sim.ctx.world.lotAt(this.x, this.z))) { this.halt(); this.present = false; this.keepLit(null, null); this.phase = 'travel'; }
        break;
      case 'arriving': if (this.travel(dt)) { this.beginBlock(this.now); this.takeStock(); } break;
    }
  }
  private errandYaw: number | null = null;
  private errandTop = 0;
  private top = 0;
  /** A glass of water, a trip to the bathroom: the unscheduled movement that keeps a house alive. */
  private runErrand() {
    const { world } = this.sim.ctx, picks = this.home.furniture.filter((f) => f.roomId && (f.type === 'fridge' || f.type === 'counter_sink' || f.type === 'sink' || f.type === 'bookshelf') && f.roomId !== this.current.roomId);
    const f = picks[Math.floor(Math.random() * picks.length)], s = f && this.sim.besideFurniture(f);
    if (!f || !s || !world.walkable(s.x, s.z, s.level)) return;
    this.phase = 'errand'; this.errandLeft = 5 + Math.random() * 5; this.errandYaw = f.yaw + Math.PI; this.errandTop = f.spec.top ?? 1.05; this.go(s, 1.15);
  }
  private unwatched(x: number, z: number) { const p = this.sim.player; return !this.sim.ctx.view.project(x, 1, z).visible && Math.hypot(p.x - x, p.z - z) > 24; }

  protected absent(_dt: number) {
    const i = this.now;
    if (i === this.block) return;
    this.block = i;
    const b = this.current;
    if (!b.spot) { this.activity = b.label; return; }
    // Walk home from out of sight, up the street.
    const k = this.kerb(), base = Math.max(-66, this.home.center.x);
    let x = Math.min(k.x, base + 42);
    while (x < k.x && !this.unwatched(x, k.z)) x += 6;
    const p = this.sim.ctx.world.nearestWalkable(Math.min(k.x, x), k.z, 0) ?? k;
    this.clear(); this.present = true; this.mover.place(p, -Math.PI / 2); this.dressFor(b);
    this.prepare(b); this.phase = 'arriving'; this.activity = 'Coming home'; this.go(this.approach(b), 1.4);
  }

  // ------------------------------------------------------------ room lights

  /** Awake at home after dusk: the room they are using stays lit, and so does wherever they are standing. */
  /** Height of the worktop, table or keyboard under the hands. */
  private get workTop(): number {
    if (this.mode === 'power') return 1.25;
    if (this.mode !== 'routine' || (this.phase !== 'use' && this.phase !== 'errand' && this.phase !== 'settle')) return 0;
    return this.phase === 'errand' ? this.errandTop : this.top;
  }
  private updateRoomLight() {
    const { world } = this.sim.ctx, inBed = !!this.seat?.bed && this.seatT > 0.8;
    const awake = this.present && !this.asleep && !inBed && this.sim.dimIndoors;
    const r = awake ? world.roomAt(this.x, this.z, this.level) : null, b = this.current;
    const here = r && r.houseId === this.houseId && r.kind !== 'balcony' ? r.id : null;
    const base = awake && b.spot && b.roomId && !isAsleep(b) && !this.commuting && (this.phase !== 'travel' || this.lamps.has(b.roomId)) ? b.roomId : null;
    this.keepLit(here, base, this.combing);
  }

  // ------------------------------------------------------------ trouble

  /** Back home: a missing television or a broken window is the first thing anyone sees. */
  private takeStock() {
    const e = this.sim.evidence.filter((q) => q.houseId === this.houseId && !q.noticed && (q.big || q.kind === 'break' || q.kind === 'cut')).sort((p, q) => q.weight - p.weight)[0];
    if (!e) return;
    e.noticed = true; e.weight = Math.max(1, e.weight); this.notice(e);
  }

  private friend: Resident | null = null;
  private friendAt: Spot | null = null;
  private checked = -99;
  suspect(at: Spot, urgent = false) {
    const calm = this.mode === 'routine', slept = this.asleep;
    super.suspect(at, urgent);
    if (!calm || this.mode !== 'react') return;
    if (slept) this.timer += 0.9;
    const mate = this.others().filter((n) => !n.asleep).sort((p, q) => dist(p, this) - dist(q, this))[0];
    mate?.checkOn(this, 1.6 + Math.random());
  }
  private others() { return this.sim.housemates(this).filter((n): n is Resident => n instanceof Resident && !n.commuting); }
  /** Go and see whether someone in the family is all right. */
  checkOn(n: Resident, delay = 0.6) {
    if (this.mode !== 'routine' || this.asleep || this.commuting || this.sim.now - this.checked < 40) return;
    this.checked = this.sim.now; this.friend = n; this.friendAt = null; this.mode = 'check'; this.timer = delay; this.halt(); this.focus = n.spot; this.lost = 0;
  }
  private lookIn(dt: number) {
    const n = this.friend!, together = n.level === this.level && dist(n, this) < 1.7 && this.sim.ctx.world.see(this.x, this.z, this.eye, n.x, n.z, 0.9, this.level);
    this.lost += dt; this.focus = n.spot;
    if (!n.present || this.lost > 30) { this.calm(); return; }
    if (n.state === 'alert' && n.lastKnown) { this.suspect(n.lastKnown, true); return; }
    if (this.friendAt) {
      this.mover.speed = 0; this.face(n, dt); this.timer -= dt;
      if (this.timer <= 0) { this.friend = null; this.calm(); }
      return;
    }
    if (this.seat && !this.rise(dt)) return;
    if (this.timer > 0) { this.timer -= dt; this.mover.speed = 0; this.face(n, dt); return; }
    if (together || this.unreachable) { this.halt(); this.friendAt = n.spot; this.timer = n.asleep ? 1.8 : 2.8; this.remark(REMARK.talk, 1.6); if (!n.asleep && together) n.remark(REMARK.talk, 2.8); return; }
    if (!this.goal || dist(this.goal, n) > 1.8) { const s = this.sim.ctx.world.nearestWalkable(n.x, n.z, n.level, 2); if (s) this.go(s, 1.6); else { this.calm(); return; } }
    if (this.travel(dt)) { this.halt(); this.unreachable = true; }
  }
  protected reachFor(at: Spot): Spot | null {
    const { world } = this.sim.ctx, lot = this.home.lot;
    if (at.x < lot.x0 || at.x > lot.x1 || at.z < lot.z0 || at.z > lot.z1) return null;
    return world.nearestWalkable(at.x, at.z, at.level);
  }
  protected inspect(e: Evidence) { super.inspect(e); if (this.sim.suspicion.get(e.houseId)! >= 1 && e.kind !== 'door') this.beginReport(); }
  protected conclude() {
    if (this.mode === 'look' && this.sim.suspicion.get(this.def.houseId)! >= 1) { this.inspecting = null; this.beginReport(); return; }
    super.conclude();
    if (this.mode === 'routine') { const mate = this.others().find((n) => n.asleep); if (mate) this.checkOn(mate); }
  }
  protected searchDone() { if ((this.sim.suspicion.get(this.def.houseId) ?? 0) >= 1) this.beginReport(); else this.calm(); }
  /** Found proof of a burglary with nobody in sight: phone it in. */
  private beginReport() {
    if (this.sim.ctx.state.police.phase !== 'none') { this.mode = 'cower'; this.timer = 20; return; }
    this.mode = 'report'; this.calling = 0.001; this.halt(); this.sound('phone_dial', 0.7); this.sim.normalTime();
  }
  private report(dt: number) {
    this.mover.speed = 0; this.calling += dt / CALL_TIME;
    if (this.calling >= 1) { this.calling = 0; this.sim.police.call(this.def.houseId, `${this.def.name.split(' ')[0]} reported a break-in`, this.spot); this.mode = 'cower'; this.timer = 25; }
  }
  protected onSpot() {
    if (this.mode === 'alert') return;
    this.asleep = false; this.halt();
    this.mode = 'alert'; this.timer = 1.1; this.lost = 0; this.calling = 0; this.nerves += 1;
    this.sim.spotted(this, this.def.houseId);
    this.sound('shout', 1); this.sim.noise('shout', this.x, this.z, this.level, 17, this);
    for (const n of this.sim.housemates(this)) if (n.kind === 'guard' && this.lastKnown) n.suspect(this.lastKnown, true);
  }
  protected onHeardInAlert() { this.lost = Math.max(0, this.lost - 1.2); }
  /** Shout, back away, dial. Staying out of sight long enough makes them doubt what they saw and hang up. */
  private panic(dt: number) {
    const { sim } = this, p = sim.player, near = dist(this, p) < 11 && p.level === this.level && (this.exposed()) && sim.ctx.world.see(this.x, this.z, this.eye, p.x, p.z, p.crouch ? 0.7 : 1.4, this.level);
    if (near || this.knowsHide) { this.lost = 0; this.lastKnown = { x: p.x, z: p.z, level: p.level }; this.lastSeen = sim.now; } else this.lost += dt;
    if (this.timer > 0) {
      this.timer -= dt; this.mover.speed = 0;
      if (this.seat) this.rise(dt * 1.8); else this.face(p, dt, 8);
      if (this.timer <= 0) { if (this.seat) this.timer = 0.05; else { this.sound('phone_dial', 0.8); const r = this.refuge(); if (r) this.go(r, 2.3); } }
      return;
    }
    if (this.goal && this.travel(dt)) this.goal = null;
    if (!this.goal) { this.mover.speed = 0; if (near) this.face(p, dt); }
    this.calling = Math.min(1, this.calling + dt / CALL_TIME);
    if (this.calling >= 1) { this.calling = 0; sim.police.call(this.def.houseId, `${this.def.name.split(' ')[0]} called 911`, this.lastKnown); this.mode = 'cower'; this.timer = 25; return; }
    if (this.lost > 4.5) { this.calling = 0; this.sim.suspect(this.def.houseId, 0.5); this.beginSearch(this.lastKnown ?? this.spot, 4, 0.25); this.sound('huh', 0.7); }
  }
  /** A room away from the intruder whose way there does not lead past them. */
  private refuge(): Spot | null {
    const { world } = this.sim.ctx, p = this.sim.player;
    let best: Spot | null = null, bs = -Infinity;
    for (const r of this.home.rooms) {
      if (r.level !== this.level || r.kind === 'vault' || r.kind === 'garage' || r.kind === 'balcony') continue;
      const c = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }, toward = Math.cos(angleDiff(Math.atan2(c.x - this.x, c.z - this.z), Math.atan2(p.x - this.x, p.z - this.z)));
      const s = dist(c, p) * 0.8 - dist(c, this) * 0.45 - Math.max(0, toward) * 7;
      if (s > bs) { const w = world.nearestWalkable(c.x, c.z, r.level); if (w) { bs = s; best = w; } }
    }
    return best;
  }

  // ------------------------------------------------------------ power

  /** Lights went out: take a torch and reset the breaker. */
  checkPower(b: BreakerDef): boolean {
    if (!this.present || this.asleep || this.commuting || (this.mode !== 'routine' && this.mode !== 'power')) return false;
    this.breaker = b; this.mode = 'power'; this.timer = 3.2; this.nerves += 0.3; this.sound('huh', 0.7); this.focus = null;
    const s = this.sim.ctx.world.nearestWalkable(b.x + Math.sin(b.yaw) * 0.65, b.z + Math.cos(b.yaw) * 0.65, 0, 2);
    if (s) this.go(s, 1.5); else this.calm();
    return true;
  }
  private fixPower(dt: number) {
    const b = this.breaker!;
    if (!this.travel(dt)) return;
    this.mover.turn(b.yaw + Math.PI, dt); this.timer -= dt;
    if (this.timer > 0) return;
    const h = this.sim.ctx.state.houses[b.houseId];
    if ((h.powerOff[b.power] ?? 0) > 0) { delete h.powerOff[b.power]; this.sound('breaker', 0.8); this.sim.ctx.bus.emit('powerChanged', { houseId: b.houseId, power: b.power, on: true }); this.sim.suspect(b.houseId, 0.25); }
    this.calm();
  }

  protected restPose(): Pose {
    if (this.mode === 'power' && this.timer < 3.1) return 'cook';
    if (this.mode === 'cower') return 'crouch';
    if (this.mode !== 'routine') return 'idle';
    if (this.phase === 'errand') return 'cook';
    if (this.phase === 'use' && !this.seat) return this.current.activity === 'exercise' ? (Math.sin(this.sim.now * 2.4) > 0.1 ? 'crouch' : 'idle') : this.use.pose;
    return 'idle';
  }
  protected chooseTorch() { super.chooseTorch(); if (this.mode === 'power' && this.sim.dark) this.torch = this.present; if (this.mode === 'cower') this.torch = false; }
  animate(dt: number) {
    this.rig.work = this.workTop;
    const phoning = this.calling > 0 && this.mover.speed < 5;
    this.rig.setPhone(phoning); this.rig.setPointing(this.mode === 'alert' && this.timer > 0 && !this.seat);
    // Screens hold the attention: someone gaming or watching TV sees a narrower slice of the room.
    const busy = this.mode === 'routine' && this.settled && !this.asleep; this.fov = busy ? 1.35 : 1.85; this.range = busy ? 10 : 13; this.eye = this.seat ? 1.2 : 1.6;
    if (this.blanket) { const k = this.seat?.bed ? Math.max(0, (this.seatT - 0.8) / 0.2) : 0; this.blanket.visible = k > 0.02; this.blanket.scale.z = Math.max(0.05, k); this.blanket.position.z = (1 - k) * 0.95; }
    super.animate(dt);
  }
  protected glance() { return this.phase === 'use' && this.settled ? 0.12 * Math.sin(this.sim.now * 0.5 + this.side) : this.mover.speed > 0.2 ? 0.2 * Math.sin(this.sim.now * 0.9 + this.side) : 0.45 * Math.sin(this.sim.now * 0.7 + this.side * 2); }
}
