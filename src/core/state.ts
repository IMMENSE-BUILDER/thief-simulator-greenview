import { HOUSES, STREET } from '../data/compile';
import type { GameState, HouseId, HouseState, PlayerState } from './types';

const KEY = 'thief-simulator-greenview.v1';

const freshHouse = (): HouseState => ({ alarmArmed: false, alarmTripped: false, entryDelay: null, powerOff: {}, recon: [], securityKnown: [], lootTaken: [], alertedThisRun: false, seenThisRun: false, completed: false });
export const freshPlayer = (): PlayerState => ({
  x: STREET.vanStart.x - 1, y: 0, z: STREET.vanStart.z - 2.4, level: 0, yaw: Math.PI, speed: 0, crouch: false, sprint: false, flashlight: false, nightvision: false,
  stamina: 1, hiddenIn: null, vehicle: null, visibility: 0, light: 0, noiseDb: 0, busy: false, scoping: false,
});
const freshVehicles = (): GameState['vehicles'] => {
  const crown = HOUSES.find((h) => h.id === 'h106')!, bay = crown.rooms.find((r) => r.id === 'h106.garage')!;
  return {
    van: { id: 'van', kind: 'van', ...STREET.vanStart, speed: 0, trunk: [], trunkOpen: false, available: true },
    // The estate faces east, so the bay left free by the sedan is the southern-most half of the garage rect.
    sports: { id: 'sports', kind: 'sports', x: (bay.x0 + bay.x1) / 2 + 1, z: bay.z1 - 1.9, yaw: Math.PI / 2, speed: 0, trunk: [], trunkOpen: false, available: true },
  };
};

export function freshState(): GameState {
  return {
    mode: 'title', time: 22 * 60, timeScale: 1, paused: false, cash: 150, totalEarned: 0,
    gear: ['lockpick_basic', 'crowbar', 'flashlight'], hotbar: ['lockpick', 'crowbar', 'flashlight', null, null, null], activeSlot: 0,
    backpack: [], stash: [], carry: null, dropped: [], player: freshPlayer(), vehicles: freshVehicles(),
    houses: Object.fromEntries(HOUSES.map((h) => [h.id, freshHouse()])) as Record<HouseId, HouseState>,
    police: { phase: 'none', timer: 0, wanted: 0, houseId: null, reason: '', lastKnown: null, roadblock: false },
    contractsActive: [], contractsDone: [], stats: { heists: 0, arrests: 0, itemsStolen: 0, locksPicked: 0, safesCracked: 0, bestHaul: 0 },
  };
}

/** Fields that survive a reload. Positions, police and carried goods do not. */
const PERSIST = ['time', 'cash', 'totalEarned', 'gear', 'hotbar', 'stash', 'contractsActive', 'contractsDone', 'stats'] as const;
const PERSIST_HOUSE = ['recon', 'securityKnown', 'lootTaken', 'completed'] as const;

export function save(s: GameState): void {
  const data: Record<string, unknown> = { houses: {} };
  for (const k of PERSIST) data[k] = s[k];
  for (const [id, h] of Object.entries(s.houses)) (data.houses as Record<string, unknown>)[id] = Object.fromEntries(PERSIST_HOUSE.map((k) => [k, h[k]]));
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage unavailable: play without saving */ }
}
export function hasSave(): boolean { try { return localStorage.getItem(KEY) !== null; } catch { return false; } }
export function clearSave(): void { try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ } }
/** Loads a save into the state; loot already stolen stays gone. */
export function load(s: GameState): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    for (const k of PERSIST) if (data[k] !== undefined) (s as unknown as Record<string, unknown>)[k] = data[k];
    for (const h of HOUSES) {
      Object.assign(s.houses[h.id], data.houses?.[h.id]);
      for (const l of h.loot) l.taken = s.houses[h.id].lootTaken.includes(l.id);
    }
    return true;
  } catch { return false; }
}

/** Reset the per-run parts of state and world when starting out from the hideout. Stolen loot stays gone. */
export function resetRun(s: GameState): void {
  s.player = freshPlayer();
  s.vehicles = freshVehicles();
  if (s.stash.some((i) => i.item === 'sports_car') || s.houses.h106.lootTaken.includes('sports_car')) s.vehicles.sports.available = false;
  s.backpack = []; s.carry = null; s.dropped = []; s.timeScale = 1;
  s.police = { phase: 'none', timer: 0, wanted: 0, houseId: null, reason: '', lastKnown: null, roadblock: false };
  for (const h of HOUSES) {
    Object.assign(s.houses[h.id], { alarmArmed: false, alarmTripped: false, entryDelay: null, powerOff: {}, alertedThisRun: false, seenThisRun: false });
    for (const o of h.openings) { o.open = o.kind === 'arch'; o.swing = o.open ? 1 : 0; o.broken = false; o.locked = o.lock.type !== 'none'; }
    for (const f of h.furniture) { f.opened = false; f.moved = false; }
  }
}
