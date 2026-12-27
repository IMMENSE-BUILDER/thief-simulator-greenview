import { daylight } from './clock';
import type { GameState, House, HouseId, Level, LightSource } from './types';
import { STREET_LIGHTS } from '../data/compile';
import type { WorldModel } from './world';

/** Logical lights: what is on, and how lit any point is. The renderer mirrors these; stealth reads them. */
export class Lights {
  readonly all: LightSource[];
  constructor(private world: WorldModel, houses: House[], private state: GameState) { this.all = [...STREET_LIGHTS, ...houses.flatMap((h) => h.lights)]; }
  add(l: LightSource) { this.all.push(l); return l; }
  remove(l: LightSource) { const i = this.all.indexOf(l); if (i >= 0) this.all.splice(i, 1); }
  powered(houseId: HouseId | null, power: string | null) { return !houseId || !power || !((this.state.houses[houseId].powerOff[power] ?? 0) > 0); }
  lit(l: LightSource) { return l.on && this.powered(l.houseId, l.power); }
  room(roomId: string) { return this.all.find((l) => l.kind === 'room' && l.roomId === roomId) ?? null; }
  setRoom(roomId: string, on: boolean) { const l = this.room(roomId); if (l) l.on = on; }
  /** 0 (pitch dark) .. 1 (full light). */
  at(x: number, z: number, level: Level): number {
    const day = daylight(this.state.time), room = this.world.roomAt(x, z, level), indoor = room !== null && room.kind !== 'balcony';
    let v = indoor ? 0.04 + day * 0.45 : 0.07 + day * 0.93;
    for (const l of this.all) {
      if (l.level !== level || !this.lit(l)) continue;
      const d = Math.hypot(l.x - x, l.z - z);
      if (d > l.radius) continue;
      if (l.kind === 'room' ? l.roomId !== room?.id : !this.world.see(l.x, l.z, Math.min(2, l.y - l.level * 3), x, z, 0.8, level)) continue;
      const k = 1 - d / l.radius;
      v += l.intensity * (l.kind === 'room' ? 0.55 + 0.45 * k : k * (2 - k)) * 0.85;
    }
    return Math.min(1, v);
  }
}
