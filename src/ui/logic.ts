import type { GameContext } from '../core/context';
import type { ContractDef, GameState, House, HouseId, NpcView, Opening, ResidentDef } from '../core/types';
import { hourOf } from '../core/clock';
import { houseById } from '../data/compile';
import { ITEMS } from '../data/items';
import { contractById, SCORES } from '../economy/contracts';
import type { UiIcon } from './icons';

// ---------------------------------------------------------------- recon

export interface TimelineBlock { from: number; to: number; known: boolean; label: string; activity: string; index: number }
/** A resident's day with only the observed blocks named. */
export function timeline(r: ResidentDef, recon: readonly string[]): TimelineBlock[] {
  return r.schedule.map((b, i) => ({ from: b.from, to: r.schedule[i + 1]?.from ?? 24, known: recon.includes(`${r.id}:${i}`), label: b.label, activity: b.activity, index: i }));
}
export const blockIndex = (r: ResidentDef, h: number) => { let k = 0; r.schedule.forEach((b, i) => { if (h >= b.from) k = i; }); return k; };
/** Known blocks over all residents, 0-1. */
export const reconShare = (h: House, recon: readonly string[]) => {
  const all = h.residents.flatMap((r) => r.schedule.map((_, i) => `${r.id}:${i}`));
  return all.length ? all.filter((k) => recon.includes(k)).length / all.length : 1;
};

export interface SecurityItem { icon: UiIcon; name: string; note: string; known: boolean }
/** Whether something has been logged. The stealth system may log an id or a readable label. */
export const isKnown = (known: readonly string[], id: string, name = '') => known.some((k) => k === id || k.endsWith(`:${id}`) || (name !== '' && k.toLowerCase() === name.toLowerCase()));
export function security(h: House, known: readonly string[]): SecurityItem[] {
  const list: (SecurityItem & { id: string })[] = [];
  const add = (id: string, icon: UiIcon, name: string, note: string) => list.push({ id, icon, name, note, known: isKnown(known, id, name) });
  h.cctv.forEach((c, i) => add(c.id, 'camera', `Camera ${i + 1}`, `${c.level ? 'Upstairs' : sideOf(h, c.x, c.z)}, ${Math.round(c.range)} m reach`));
  if (h.alarm) add(h.alarm.id, 'keypad', 'Keypad alarm', { away: 'Armed when nobody is home', night: 'Armed at night', always: 'Always armed' }[h.alarm.armed]);
  if (h.lasers.length) add(h.lasers[0].id, 'laser', 'Laser tripwires', `${h.lasers.length} beams`);
  h.guards.forEach((g) => add(g.id, g.kind === 'dog' ? 'dog' : 'guard', g.name, g.kind === 'dog' ? 'Loose in the back yard' : g.to - g.from >= 24 ? 'On patrol around the clock' : `On patrol ${pad(g.from)}:00 to ${pad(g.to % 24)}:00`));
  h.lights.filter((l) => l.kind === 'motion').forEach((l) => add(l.id, 'light', 'Motion light', sideOf(h, l.x, l.z)));
  h.breakers.forEach((b) => add(b.id, 'breaker', b.label, `${sideOf(h, b.x, b.z)}, cuts cameras and lights`));
  return list.map(({ id: _id, ...s }) => s);
}
const pad = (n: number) => String(n).padStart(2, '0');

/** Street-relative side of a point on the lot. */
export function sideOf(h: House, x: number, z: number): string {
  const c = [1, 0, -1, 0][h.quarter], s = [0, 1, 0, -1][h.quarter], f = h.footprint, dx = x - (f.x0 + f.x1) / 2, dz = z - (f.z0 + f.z1) / 2;
  const lx = dx * c - dz * s, lz = dx * s + dz * c, w = (h.quarter % 2 ? f.z1 - f.z0 : f.x1 - f.x0) / 2, d = (h.quarter % 2 ? f.x1 - f.x0 : f.z1 - f.z0) / 2;
  return Math.abs(lx) / w > Math.abs(lz) / d ? (lx > 0 ? 'Right side' : 'Left side') : lz > 0 ? 'Front' : 'Rear';
}
export interface Entry { icon: UiIcon; name: string; side: string; room: string; lock: string; level: number; easy: boolean; opening: Opening }
export function entryPoints(h: House): Entry[] {
  const names = { door: 'Door', window: 'Window', garage: 'Garage door', glassdoor: 'Glass door', gate: 'Gate', arch: 'Opening', vault: 'Vault' } as const;
  return h.openings.filter((o) => o.exterior && (o.rooms[0] || o.rooms[1]) && o.kind !== 'arch').map((o) => {
    const room = h.rooms.find((r) => r.id === (o.rooms[0] ?? o.rooms[1]));
    return {
      opening: o, icon: (o.kind === 'window' ? 'window' : o.kind === 'garage' ? 'garage' : 'door') as UiIcon, name: names[o.kind], side: openingSide(h, o), room: room?.name ?? '', level: o.level,
      lock: o.lock.type === 'none' ? 'Unlocked' : o.lock.type === 'pins' ? `${o.lock.tier + 2} pins` : 'Keypad', easy: o.lock.type === 'none',
    };
  }).sort((a, b) => +b.easy - +a.easy || a.level - b.level || a.opening.lock.tier - b.opening.lock.tier);
}
function openingSide(h: House, o: Opening): string {
  const room = h.rooms.find((r) => r.id === (o.rooms[0] ?? o.rooms[1]));
  if (!room) return sideOf(h, o.x, o.z);
  const nx = o.axis === 'z' ? Math.sign(o.x - (room.x0 + room.x1) / 2) : 0, nz = o.axis === 'x' ? Math.sign(o.z - (room.z0 + room.z1) / 2) : 0;
  const c = [1, 0, -1, 0][h.quarter], s = [0, 1, 0, -1][h.quarter], lx = nx * c - nz * s, lz = nx * s + nz * c;
  return Math.abs(lx) > 0.5 ? (lx > 0 ? 'Right side' : 'Left side') : lz > 0 ? 'Front' : 'Rear';
}

// ---------------------------------------------------------------- goals

/** Everything the player has with them outside the hideout. */
export const inHand = (s: GameState) => [...s.backpack, ...(s.carry ? [s.carry] : []), ...Object.values(s.vehicles).flatMap((v) => v.trunk)];

/** The first item a contract still needs, counting what is in the pack, trunk and stash. */
export function nextWant(c: ContractDef, s: GameState) {
  const pool = [...inHand(s), ...(c.sameRun ? [] : s.stash)].filter((i) => i.houseId === c.houseId).map((i) => i.item);
  for (const w of c.wants) { const k = pool.indexOf(w); if (k < 0) return w; pool.splice(k, 1); }
  return null;
}
export interface Objective { text: string; tone: 'normal' | 'warn' | 'danger' }
export function objective(ctx: Pick<GameContext, 'state' | 'world'>): Objective {
  const s = ctx.state, p = s.player, pol = s.police;
  if (pol.phase === 'countdown') return { text: 'Get out before the police arrive', tone: 'danger' };
  if (pol.phase === 'responding' || pol.phase === 'searching') return { text: pol.roadblock ? 'Road closed. Stay hidden until they leave' : p.vehicle ? 'Drive out through the east gate' : 'Reach the van, or stay hidden until they leave', tone: 'danger' };
  if (s.carry) return { text: `Load the ${ITEMS[s.carry.item].name} into the van`, tone: 'warn' };
  const lot = ctx.world.lotAt(p.x, p.z), list = s.contractsActive.map(contractById).filter((c): c is ContractDef => !!c);
  list.sort((a, b) => +(b.houseId === lot?.id) - +(a.houseId === lot?.id));
  for (const c of list) { const w = nextWant(c, s); if (w) return w === 'sports_car' ? { text: 'Drive the Rossa GT out through the east gate', tone: 'normal' } : { text: `Steal the ${ITEMS[w].name} from ${houseById[c.houseId].number}`, tone: 'normal' }; }
  if (list.length && inHand(s).length) return { text: 'Drive out through the east gate to deliver', tone: 'normal' };
  if (lot) {
    const left = SCORES[lot.id].find((item) => !lot.loot.some((l) => l.item === item && (s.houses[lot.id].secured.includes(l.id) || s.houses[lot.id].lootTaken.includes(l.id))));
    if (left) return { text: `The score here: ${ITEMS[left].name}`, tone: 'normal' };
  }
  return { text: inHand(s).length ? 'Take more, or drive out through the east gate' : 'Case a house on Greenview Terrace', tone: 'normal' };
}

/** What would interrupt waiting right now, or null when it is safe. */
export function danger(ctx: Pick<GameContext, 'state' | 'world' | 'ai'>): string | null {
  const s = ctx.state, p = s.player;
  if (s.police.phase !== 'none') return 'The police are involved';
  for (const id in s.houses) { const h = s.houses[id as HouseId]; if (h.entryDelay !== null) return 'An alarm is about to trip'; }
  for (const n of ctx.ai.npcs) if (n.state === 'alert' || ((n.state === 'suspicious' || n.state === 'search') && Math.hypot(n.x - p.x, n.z - p.z) < 45)) return `${n.name} ${n.state === 'alert' ? 'has raised the alarm' : 'is looking around'}`;
  return null;
}
export function waitBlocked(ctx: Pick<GameContext, 'state' | 'world' | 'ai'>): string | null {
  const s = ctx.state, p = s.player, d = danger(ctx);
  if (d) return d;
  if (s.carry) return 'Put the loot down first';
  if (!p.hiddenIn && !p.vehicle && ctx.world.houseAt(p.x, p.z, p.level)) return 'Hide first, or step outside';
  return null;
}
export const watching = (n: NpcView) => n.state === 'suspicious' || n.state === 'search' || n.state === 'alert';

/** Name of the place shown beside the clock. */
export function place(ctx: Pick<GameContext, 'state' | 'world'>): string {
  const p = ctx.state.player, lot = ctx.world.lotAt(p.x, p.z);
  if (!lot) return p.x > 70 ? 'Greenview Terrace, east gate' : 'Greenview Terrace';
  const room = ctx.world.roomAt(p.x, p.z, p.level);
  return `${lot.number} ${lot.name}${room ? `, ${room.name}` : ''}`;
}
/** Status word for the line above the hotbar. */
export function stance(s: GameState, npcs: readonly NpcView[]): { text: string; tone: 'good' | 'normal' | 'warn' | 'danger' } {
  const p = s.player;
  if (npcs.some((n) => n.state === 'alert' && Math.hypot(n.x - p.x, n.z - p.z) < 40)) return { text: 'Spotted', tone: 'danger' };
  if (p.hiddenIn) return { text: 'Hidden', tone: 'good' };
  if (p.vehicle) return { text: 'In the vehicle', tone: 'normal' };
  if (p.visibility < 0.2) return { text: p.crouch ? 'Crouched in shadow' : 'In shadow', tone: 'good' };
  return p.visibility < 0.5 ? { text: 'Partly visible', tone: 'normal' } : p.visibility < 0.75 ? { text: 'Visible', tone: 'warn' } : { text: 'Exposed', tone: 'danger' };
}
export const noiseWord = (db: number) => (db < 32 ? 'Silent' : db < 48 ? 'Quiet' : db < 62 ? 'Audible' : db < 78 ? 'Loud' : 'Very loud');
export const visWord = (v: number) => (v < 0.2 ? 'Low' : v < 0.5 ? 'Medium' : v < 0.75 ? 'High' : 'Exposed');
export const nowHour = (s: GameState) => hourOf(s.time);
