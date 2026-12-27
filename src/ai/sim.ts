import { daylight } from '../core/clock';
import type { GameContext } from '../core/context';
import { makeNoise } from '../core/noise';
import type { Furniture, House, HouseId, Level, NoiseEvent, NoiseKind, Opening, Spot } from '../core/types';
import { ITEMS } from '../data/items';
import { outwardYaw } from '../world/house';
import { buildRoute, type Route } from './nav';
import type { Npc } from './npc';
import { NOISE_WEIGHT, hearing, visibilityOf } from './perception';
import type { PoliceForce } from './police';

export type EvidenceKind = 'door' | 'break' | 'cut' | 'loot' | 'container';
/** Something out of place that people can notice when they look at it. */
export interface Evidence { kind: EvidenceKind; houseId: HouseId; id: string; x: number; z: number; level: Level; weight: number; /** Furniture-sized: its absence shows from across a room. */ big?: boolean; opening?: Opening; noticed: boolean }
export interface SearchPoint { spot: Spot; hide: Furniture | null }

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** State and helpers shared by everyone the AI controls. */
export class Sim {
  /** Simulated seconds; runs faster than real time while fast-forwarding. */
  now = 0;
  readonly npcs: Npc[] = [];
  readonly evidence: Evidence[] = [];
  /** 0 calm .. 1 convinced of a burglary, per house. */
  readonly suspicion = new Map<HouseId, number>();
  police!: PoliceForce;
  routesLeft = 0;
  /** Flashlights other than the player's, for lighting the player up. */
  private caughtAt = -99;
  private quiet: Npc | null = null;
  private wasHidden: string | null = null;
  cover = 0;

  constructor(readonly ctx: GameContext) {
    const { bus } = ctx;
    bus.on('noise', (e) => this.onNoise(e));
    bus.on('openingChanged', ({ opening: o, by, how }) => {
      if (by === 'npc') return;
      const drop = (kinds: EvidenceKind[]) => { for (let i = this.evidence.length - 1; i >= 0; i--) if (this.evidence[i].id === o.id && kinds.includes(this.evidence[i].kind)) this.evidence.splice(i, 1); };
      const add = (kind: EvidenceKind, weight: number) => { drop([kind]); this.evidence.push({ kind, houseId: o.houseId, id: o.id, x: o.x, z: o.z, level: o.level, weight, opening: o, noticed: false }); };
      if (how === 'break') add('break', o.exterior ? 1 : 0.7);
      else if (how === 'cut') add('cut', 0.8);
      else if (how === 'open' && o.kind !== 'gate') add('door', o.exterior ? 0.45 : 0.2);
      else if (how === 'close') drop(['door']);
    });
    bus.on('lootTaken', ({ loot: l }) => { if (l.container === null) this.evidence.push({ kind: 'loot', houseId: l.houseId, id: l.id, x: l.x, z: l.z, level: l.level, weight: ITEMS[l.item].heavy ? 0.6 : 0.15 + Math.min(0.55, ITEMS[l.item].value / 3000), big: ITEMS[l.item].heavy, noticed: false }); });
    bus.on('containerOpened', ({ furniture: f }) => { if (f.houseId) this.evidence.push({ kind: 'container', houseId: f.houseId, id: f.id, x: f.x, z: f.z, level: f.level, weight: f.spec.container === 'search' ? 0.12 : 0.65, noticed: false }); });
  }

  get player() { return this.ctx.state.player; }
  get dark() { return daylight(this.ctx.state.time) < 0.45; }
  /** Rooms get gloomy well before the street does, so indoor lamps go on earlier. */
  get dimIndoors() { return daylight(this.ctx.state.time) < 0.75; }
  /** Hall lamps that burn from dusk to dawn whoever is up. */
  readonly nightLamps = new Set(['h103.landing', 'h104.corridor', 'h106.landing']);
  tendNightLamps() { const on = this.dimIndoors; for (const id of this.nightLamps) { const l = this.ctx.lights.room(id); if (l && l.on !== on && (on || !this.npcs.some((n) => n.lamps.has(id)))) l.on = on; } }
  house(id: HouseId): House { return this.ctx.houses.find((h) => h.id === id)!; }

  private readonly handles = new Map<string, { x: number; z: number }>();
  /** Where a door's handle is: opposite its hinge, or the middle of a double door. */
  handle(o: Opening) {
    let p = this.handles.get(o.id);
    if (!p) { const yaw = outwardYaw(this.house(o.houseId), o), w = o.width >= 1.4 ? 0.1 : o.width / 2 - 0.1; this.handles.set(o.id, (p = { x: o.x + Math.cos(yaw) * w, z: o.z - Math.sin(yaw) * w })); }
    return p;
  }

  reset() {
    this.evidence.length = 0; this.suspicion.clear(); this.caughtAt = -99; this.wasHidden = null;
  }

  /** Grid searches are the one expensive thing people do, so they share a per-frame allowance. `undefined` means try again next frame. */
  route(from: Spot, to: Spot, canPass: (o: Opening) => boolean, exact: boolean): Route | null | undefined {
    if (this.routesLeft <= 0) return undefined;
    this.routesLeft--;
    return buildRoute(this.ctx.world, from, to, canPass, exact);
  }

  // ------------------------------------------------------------ player exposure

  updateExposure(dt: number) {
    const { state, lights, world, heist } = this.ctx, p = state.player;
    void heist;
    let light = p.vehicle ? lights.at(p.x, p.z, 0) * 0.6 : lights.at(p.x, p.z, p.level);
    for (const n of this.npcs) if (n.torch && n.present && n.level === p.level) {
      const d = dist(n, p);
      if (d < 11 && Math.abs(n.bearing(p)) < 0.3 && world.see(n.x, n.z, 1.2, p.x, p.z, p.crouch ? 0.7 : 1.2, p.level)) light = Math.max(light, 0.25 + 0.65 * (1 - d / 11));
    }
    p.light = light;
    this.cover = p.hiddenIn || p.level !== 0 ? 0 : this.coverAt(p.x, p.z);
    const vehicle = p.vehicle ? state.vehicles[p.vehicle] : null;
    const v = visibilityOf({ light, crouch: p.crouch, speed: vehicle ? Math.abs(vehicle.speed) : p.speed, torch: p.flashlight, cover: this.cover, heavy: !!state.carry, hidden: !!p.hiddenIn, inVehicle: !!vehicle });
    p.visibility += (v - p.visibility) * (1 - Math.exp(-dt * 9));
    if (v === 0 && p.visibility < 0.01) p.visibility = 0;

    if (p.hiddenIn !== this.wasHidden) {
      this.wasHidden = p.hiddenIn;
      // Whoever watched the player climb in knows exactly where to look.
      for (const n of this.npcs) n.knowsHide = p.hiddenIn && this.now - n.lastSeen < 0.9 && (n.detect > 0.4 || n.state === 'alert') ? p.hiddenIn : null;
    }
  }
  private coverSpots: { x: number; z: number; r: number }[] | null = null;
  private coverRects: { x0: number; x1: number; z0: number; z1: number }[] = [];
  /** 0-1 concealment from nearby bushes, hedges and other low greenery. */
  private coverAt(x: number, z: number): number {
    if (!this.coverSpots) {
      this.coverSpots = this.ctx.houses.flatMap((h) => h.furniture.filter((f) => f.type === 'bush').map((f) => ({ x: f.x, z: f.z, r: 0.65 })));
      for (const h of this.ctx.houses) {
        for (const f of h.furniture) if (f.type === 'hedge' || f.type === 'dumpster' || f.type === 'trash_bins') { const w = (f.quarter % 2 ? f.spec.d : f.spec.w) / 2, d = (f.quarter % 2 ? f.spec.w : f.spec.d) / 2; this.coverRects.push({ x0: f.x - w, x1: f.x + w, z0: f.z - d, z1: f.z + d }); }
        for (const f of h.fences) if (f.kind === 'hedge') this.coverRects.push(f.axis === 'x' ? { x0: f.a0, x1: f.a1, z0: f.c - 0.4, z1: f.c + 0.4 } : { x0: f.c - 0.4, x1: f.c + 0.4, z0: f.a0, z1: f.a1 });
      }
    }
    let gap = 9;
    for (const b of this.coverSpots) { const dx = b.x - x, dz = b.z - z; if (dx * dx + dz * dz < 9) gap = Math.min(gap, Math.max(0, Math.sqrt(dx * dx + dz * dz) - b.r)); }
    for (const b of this.coverRects) gap = Math.min(gap, Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)));
    return Math.min(1, Math.max(0, 1 - (gap - 0.45) / 0.75));
  }

  /** How out of place the player looks to someone: 0 on a public street, 1 inside their home. */
  trespass(houseId: HouseId | null, isPolice: boolean): number {
    const { world, state } = this.ctx, p = state.player;
    if (isPolice) return 1;
    const inside = world.houseAt(p.x, p.z, p.level);
    if (inside) return inside.id === houseId ? 1 : 0.4;
    const lot = p.vehicle ? null : world.lotAt(p.x, p.z);
    if (lot) return lot.id === houseId ? 0.9 : 0.35;
    return state.carry ? 0.4 : 0;
  }

  // ------------------------------------------------------------ sound

  noise(kind: NoiseKind, x: number, z: number, level: Level, radius: number, from: Npc | null = null) { this.quiet = from; makeNoise(this.ctx, kind, x, z, level, radius, false); this.quiet = null; }
  private onNoise(e: NoiseEvent) {
    if (e.kind === 'engine') return;
    for (const n of this.npcs) {
      if (n === this.quiet || !n.present || Math.hypot(n.x - e.x, n.z - e.z) >= e.radius) continue;
      if (!e.byPlayer && e.kind !== 'alarm' && e.kind !== 'shout' && e.kind !== 'bark' && e.kind !== 'glass') continue;
      if ((e.kind === 'shout' || e.kind === 'bark') && this.quiet && this.quiet.houseId !== n.houseId) continue;
      // An alarm rings on: it fetches people once, and officers already know why they came.
      if (e.kind === 'alarm' && (n.kind === 'police' || n.kind === 'dog' || n.state !== 'routine' || this.now - n.alarmHeard < 45)) continue;
      // Blows and breaking glass also carry through the structure, whatever doors are shut.
      const air = this.ctx.world.soundDistance(e, n), d = NOISE_WEIGHT[e.kind] >= 1.5 ? Math.min(air, (Math.hypot(n.x - e.x, n.z - e.z) + Math.abs(n.level - e.level) * 3) * 1.5) : air;
      const v = hearing(e.kind, d, e.radius, n.asleep);
      if (v > 0) { n.hear(e, v); if (e.kind === 'alarm' && n.state !== 'routine') n.alarmHeard = this.now; }
    }
  }

  // ------------------------------------------------------------ consequences

  /** Someone recognised the player as a burglar. */
  spotted(n: { name: string }, houseId: HouseId | null) {
    this.normalTime();
    this.ctx.audio.play('detected');
    if (houseId) { const h = this.ctx.state.houses[houseId]; h.seenThisRun = true; h.alertedThisRun = true; }
    this.ctx.bus.emit('playerSpotted', { houseId, by: n.name });
  }
  catchPlayer(by: string) {
    const { state, bus } = this.ctx;
    if (state.mode !== 'playing' || this.now - this.caughtAt < 5) return;
    this.caughtAt = this.now; this.normalTime();
    bus.emit('playerCaught', { by });
  }
  get caught() { return this.now - this.caughtAt < 5; }
  /** Trouble ends fast-forwarding, so the player is never ambushed at 60x. */
  normalTime() { if (this.ctx.state.timeScale > 1) this.ctx.state.timeScale = 1; }
  suspect(houseId: HouseId, by: number) { const v = Math.min(2, (this.suspicion.get(houseId) ?? 0) + by); this.suspicion.set(houseId, v); return v; }
  housemates(n: Npc) { return this.npcs.filter((o) => o !== n && o.houseId === n.houseId && o.present); }

  /** Places worth looking around `at`: the point itself, hiding places near it, then neighbouring rooms or yard corners. */
  searchPlan(at: Spot, houseId: HouseId | null, count: number, checkChance: number, reach = 9): SearchPoint[] {
    const { world } = this.ctx, out: SearchPoint[] = [], h = houseId ? this.house(houseId) : world.lotAt(at.x, at.z);
    const first = world.nearestWalkable(at.x, at.z, at.level);
    if (first) out.push({ spot: first, hide: null });
    if (!h) return out;
    const near: { d: number; p: SearchPoint }[] = [];
    for (const f of h.furniture) if (f.spec.hide && f.level === at.level) {
      const d = dist(f, at);
      if (d > reach || Math.random() > checkChance) continue;
      const s = this.besideFurniture(f);
      if (s) near.push({ d: d + Math.random() * 3, p: { spot: s, hide: f } });
    }
    for (const r of h.rooms) if (r.level === at.level && r.kind !== 'balcony' && r.kind !== 'vault') {
      const s = world.nearestWalkable((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, r.level), d = s ? dist(s, at) : 99;
      if (s && d < reach * 1.4) near.push({ d: d + Math.random() * 5 + 1, p: { spot: s, hide: null } });
    }
    if (!world.houseAt(at.x, at.z, at.level)) for (let k = 0; k < 3; k++) {
      const a = Math.random() * 6.28, r = 3 + Math.random() * 6, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r;
      if (x < h.lot.x0 + 1 || x > h.lot.x1 - 1 || z < h.lot.z0 + 1 || z > h.lot.z1 - 1 || world.houseAt(x, z, 0)) continue;
      const s = world.nearestWalkable(x, z, 0); if (s) near.push({ d: r + 2, p: { spot: s, hide: null } });
    }
    near.sort((a, b) => a.d - b.d);
    for (const n of near.slice(0, Math.max(0, count - 1))) out.push(n.p);
    return out;
  }
  besideFurniture(f: Furniture): Spot | null { const r = f.spec.d / 2 + 0.5; return this.ctx.world.nearestWalkable(f.x + Math.sin(f.yaw) * r, f.z + Math.cos(f.yaw) * r, f.level, 1.8); }
}
export { dist };
