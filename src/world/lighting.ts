import * as THREE from 'three';
import type { Lights } from '../core/lights';
import type { House, HouseId, Level, LightSource, Room } from '../core/types';
import { approach } from './cutaway';
import { EXT_LIGHTS, POOL_DECAY, type WorldUniforms } from './materials';
import type { RoomTable, Slots } from './slots';

/**
 * Keeps the most relevant of many sources in a few slots. A source holds its slot until it is clearly beaten, then fades
 * out before the newcomer fades in, so nothing pops when the view moves.
 */
export class SlotPicker<T> {
  readonly items: (T | null)[]; readonly weight: number[];
  private score: number[] = [];
  /** Seat fewer sources than there are slots; the most relevant ones keep theirs. */
  setLimit(limit: number) { this.limit = Math.min(limit, this.items.length); this.items.fill(null, this.limit); this.weight.fill(0, this.limit); }
  private limit: number;
  constructor(n: number, private rate = 5) { this.limit = n; this.items = Array(n).fill(null); this.weight = Array(n).fill(0); }
  /** `rank` is lower for more relevant sources; Infinity means the source is off. */
  update(sources: readonly T[], rank: (s: T) => number, dt: number) {
    const { items, weight, score, limit: n } = this;
    for (let i = 0; i < n; i++) score[i] = items[i] === null ? Infinity : rank(items[i]!);
    for (let i = 0; i < n; i++) {
      const cur = items[i]; if (cur !== null && !(weight[i] <= 0 && score[i] === Infinity)) continue;
      items[i] = null;
    }
    // Best waiting source against the worst seated one.
    let best: T | null = null, bs = Infinity; for (const s of sources) { const r = rank(s); if (r < bs && !items.includes(s)) { bs = r; best = s; } }
    let worst = -1, ws = -1; for (let i = 0; i < n; i++) { const s = items[i] === null ? Infinity : score[i]; if (s > ws) { ws = s; worst = i; } }
    let leaving = -1;
    if (best !== null) { if (items[worst] === null) { items[worst] = best; weight[worst] = 0; score[worst] = bs; } else if (bs < ws - 2) { leaving = worst; if (weight[worst] <= 0) { items[worst] = best; score[worst] = bs; leaving = -1; } } }
    for (let i = 0; i < n; i++) weight[i] = approach(weight[i], items[i] !== null && i !== leaving && score[i] !== Infinity ? 1 : 0, this.rate, 0.6, dt);
  }
  weightOf(s: T): number { const i = this.items.indexOf(s); return i < 0 ? 0 : this.weight[i]; }
}

/** The shadowed lamp takes over from daylight gradually; room lamps have it at any hour. */
export const heroShare = (l: LightSource | null, night: number) => (l?.kind === 'room' ? 1 : THREE.MathUtils.smoothstep(night, 0.1, 0.5));

const POOL = 4;
const GAIN: Record<LightSource['kind'], number> = { room: 1, street: 7.5, porch: 6, motion: 9, garden: 5, vehicle: 8, flashlight: 6 };

/** Mirrors the logical lights: per-room table, nearby exterior lights for the shader, a pool of real lights and one shadowed lamp. */
export class LightRig {
  readonly hero = new THREE.SpotLight(0xffffff, 0, 18, 1.1, 0.7, 1);
  private pool: THREE.PointLight[] = [];
  private near = new THREE.PointLight(0xa9c0e8, 0, 9, POOL_DECAY);
  private ext = new SlotPicker<LightSource>(EXT_LIGHTS);
  private dyn = new SlotPicker<LightSource>(POOL, 7);
  private heroPick = new SlotPicker<LightSource>(1, 9);
  private roomLevel = new Map<string, number>();
  private roomLamp = new Map<string, LightSource>();
  private outdoor: LightSource[] = [];
  private neighbours = new Map<string, { room: string; open: () => boolean }[]>();
  private c = new THREE.Color();
  private lampSlots: { light: LightSource; slot: number; pool: number }[] = [];
  realLights = POOL + 1;

  /** Limits set by the graphics quality. */
  setLimits(lamps: number, points: number, shadow: boolean) { this.u.uExtCount.value = lamps; this.ext.setLimit(lamps); this.dyn.setLimit(points); this.pool.forEach((p, i) => { p.visible = i < points; }); this.hero.visible = shadow; }
  /** Where the shadowed lamp hangs; names its static shadows. */
  heroKey = '';

  constructor(scene: THREE.Scene, private lights: Lights, private houses: House[], private table: RoomTable, private slots: Slots, private u: WorldUniforms) {
    for (let i = 0; i < POOL; i++) { const p = new THREE.PointLight(0xffffff, 0, 10, POOL_DECAY); this.pool.push(p); scene.add(p); }
    scene.add(this.near, this.hero, this.hero.target);
    const s = this.hero.shadow; this.hero.castShadow = true; s.mapSize.set(1024, 1024); s.bias = -0.002; s.normalBias = 0.03; s.radius = 4; s.camera.near = 0.2;
    for (const h of houses) {
      for (const r of h.rooms) if (r.kind !== 'balcony') { const l = lights.room(r.id); if (l) { this.roomLamp.set(r.id, l); table.setLamp(table.of(r.id), l.x, l.y, l.z, Math.hypot(r.x1 - r.x0, r.z1 - r.z0) * 0.5); } this.neighbours.set(r.id, []); }
      const link = (a: string | null, b: string | null, open: () => boolean) => { if (a && b && this.neighbours.has(a) && this.neighbours.has(b)) { this.neighbours.get(a)!.push({ room: b, open }); this.neighbours.get(b)!.push({ room: a, open }); } };
      for (const o of h.openings) if (o.kind !== 'gate') link(o.rooms[0], o.rooms[1], () => o.open);
      for (const st of h.stairs) { const x = (st.x0 + st.x1) / 2, z = (st.z0 + st.z1) / 2, at = (lv: Level) => h.rooms.find((r: Room) => r.level === lv && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)?.id ?? null; link(at(0), at(1), () => true); }
    }
  }
  /** Tie a lamp's glowing parts and its painted pool of light to its source. */
  attach(light: LightSource, slot: number, pool: number) { this.lampSlots.push({ light, slot, pool }); }

  update(dt: number, fx: number, fz: number, reach: number, player: { x: number; y: number; z: number; level: Level; room: string | null; flashlight: boolean; shown: boolean }, open: HouseId | null, night: number) {
    const { lights, u, table } = this;
    this.outdoor.length = 0; for (const l of lights.all) if (l.kind !== 'room') this.outdoor.push(l);
    this.ext.update(this.outdoor, (l) => { const d = Math.hypot(l.x - fx, l.z - fz); return lights.lit(l) && d < reach + l.radius ? d : Infinity; }, dt);
    const heroLight = this.heroPick.items[0], heroOn = this.hero.visible ? this.heroPick.weight[0] * heroShare(heroLight, night) : 0;
    // Daylight drowns lamps out; adding them at full strength would paint yellow pools at noon.
    const lampShare = 0.08 + 0.92 * night;
    for (let i = 0; i < EXT_LIGHTS; i++) {
      const l = this.ext.items[i], w = this.ext.weight[i], c = u.uExtCol.value[i];
      if (!l || w <= 0) { c.set(0, 0, 0); u.uExtPos.value[i].w = 0.001; continue; }
      this.c.set(l.color); const g = GAIN[l.kind] * l.intensity * w * lampShare * (1 - 0.35 * (l === heroLight ? heroOn : 0)); c.set(this.c.r * g, this.c.g * g, this.c.b * g); u.uExtPos.value[i].set(l.x, l.y, l.z, l.radius * 1.35);
    }
    for (const s of this.lampSlots) { const on = lights.lit(s.light) ? s.light.intensity : 0; this.slots.setGlow(s.slot, on * (0.35 + 0.65 * night)); this.slots.setGlow(s.pool, on * night * (0.3 + 0.7 * (1 - this.ext.weightOf(s.light)))); }

    // Rooms: own lamp, plus light spilling in through open doors, plus the bounce of the player's torch.
    for (const [id, l] of this.roomLamp) this.roomLevel.set(id, approach(this.roomLevel.get(id) ?? 0, lights.lit(l) ? l.intensity : 0, 9, 1.5, dt));
    for (const [id, l] of this.roomLamp) {
      let spill = 0; for (const n of this.neighbours.get(id)!) if (n.open()) spill += (this.roomLevel.get(n.room) ?? 0) * 0.1;
      if (id === player.room && player.flashlight) spill += 0.07; const v = this.roomLevel.get(id)!; this.c.set(l.color); table.setLight(table.of(id), this.c.r * v, this.c.g * v, this.c.b * v, Math.min(0.3, spill));
    }
    // Real lights only serve things that move: people, loot, vehicles.
    this.dyn.update(lights.all, (l) => { if (!lights.lit(l)) return Infinity; const d = Math.hypot(l.x - player.x, l.z - player.z, (l.level - player.level) * 5); if (d > reach + l.radius) return Infinity; return l.kind === 'room' ? (l.houseId === open ? d : Infinity) : player.room ? d + 6 : d; }, dt);
    this.pool.forEach((p, i) => { const l = this.dyn.items[i]; if (!l) { p.intensity = 0; return; } p.color.set(l.color); p.position.set(l.x, l.y, l.z); p.distance = l.radius * 1.5; p.intensity = this.dyn.weight[i] * l.intensity * (l.kind === 'room' ? 13 : 26 * lampShare) * (l === heroLight ? 1 - 0.5 * heroOn : 1); });
    // A faint cool light from the camera side keeps the thief readable in the dark.
    this.near.position.set(player.x + u.uCamDir.value.x * 1.6 + u.uCamDir.value.y * 0.9, player.y + 2.6, player.z + u.uCamDir.value.y * 1.6 - u.uCamDir.value.x * 0.9); this.near.intensity = player.shown ? 5.5 * night + 0.5 : 0;

    const room = player.room, lamp = room ? this.roomLamp.get(room) : undefined;
    this.heroPick.update(lamp ? [lamp] : this.outdoor, (l) => { if (!lights.lit(l) || (l.kind !== 'room' && (room !== null || l.level !== player.level))) return Infinity; if (l.kind === 'room' && l !== lamp) return Infinity; const d = Math.hypot(l.x - player.x, l.z - player.z); return l === lamp || d < l.radius * 1.15 ? d : Infinity; }, dt);
    const hl = this.heroPick.items[0], isRoom = hl?.kind === 'room', hw = this.heroPick.weight[0] * heroShare(hl, night);
    if (hl && hw > 0) {
      const r = isRoom ? this.houses.find((h) => h.id === hl.houseId)!.rooms.find((q) => q.id === hl.roomId)! : null, y = isRoom ? hl.level * 3 + 2.72 : hl.y + 0.1, span = r ? Math.hypot(r.x1 - r.x0, r.z1 - r.z0) / 2 : 6;
      this.hero.color.set(hl.color); this.hero.position.set(hl.x, y, hl.z); this.hero.target.position.set(hl.x + 0.001, y - 3, hl.z); this.hero.target.updateMatrixWorld(); const a = Math.min(1.24, Math.max(0.8, Math.atan(span / 2.2))); if (Math.abs(this.hero.angle - a) > 0.001) this.hero.angle = a;
      this.hero.intensity = hw * hl.intensity * (isRoom ? 7.5 : 11 * lampShare); this.hero.distance = isRoom ? 14 : 16;
      u.uHero.value.set(isRoom && this.hero.visible ? table.of(hl.roomId) : -1, hw);
    } else { this.hero.intensity = 0; u.uHero.value.set(-1, 0); }
    this.hero.shadow.autoUpdate = this.hero.visible && this.hero.intensity > 0; this.heroKey = `${this.hero.position.x.toFixed(2)}/${this.hero.position.y.toFixed(2)}/${this.hero.position.z.toFixed(2)}/${this.hero.angle.toFixed(3)}`;
  }
}
