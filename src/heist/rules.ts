import { ITEMS } from '../data/items';
import type { Furniture, GearId, HeldItem, Loot, Lock, Opening, ToolId } from '../core/types';

/** Pure burglary rules: what opens what, how loud, how long, and how much the player can haul. */

export type OpenMethod = 'free' | 'latch' | 'pick' | 'hack' | 'keycard' | 'cut' | 'smash' | 'force';
export interface MethodSpec { /** Audible radius in metres. */ noise: number; /** Seconds of holding E; 0 for instant or minigame methods. */ hold: number }
export const METHODS: Record<OpenMethod, MethodSpec> = {
  free: { noise: 3, hold: 0 },
  latch: { noise: 1.5, hold: 0.35 },
  pick: { noise: 1.2, hold: 0 },
  hack: { noise: 1.5, hold: 0 },
  keycard: { noise: 1.5, hold: 0 },
  cut: { noise: 1.8, hold: 0 },
  smash: { noise: 22, hold: 0 },
  force: { noise: 18, hold: 0.55 },
};
export const NOISE = { garage: 9, search: 2.4, breaker: 5, pickFail: 4, pickFailPro: 2.4, hackFail: 7, safeFail: 3.5, safeOpen: 3, crate: 12, climb: 3.2, dropDown: 7, trunk: 4.5, vehicleDoor: 3.5, horn: 30 } as const;
export const BREAKER_SECONDS = 120;
export const JAM = { seconds: 20, cooldown: 12, range: 15 } as const;

export type Verdict = { method: OpenMethod } | { blocked: string };
export interface Kit { gear: readonly GearId[]; active: ToolId | null; keycard: boolean; handsFull: boolean }

const active = (k: Kit, t: ToolId) => k.active === t;
const owns = (k: Kit, g: GearId) => k.gear.includes(g);

/** How `E` deals with a closed opening. `inside` is true on the side that has the thumb-turn. */
export function openingVerdict(o: Pick<Opening, 'kind' | 'locked' | 'lock' | 'exterior'>, inside: boolean, k: Kit): Verdict {
  if (!o.locked) return { method: 'free' };
  if (inside && o.exterior && o.lock.type === 'pins') return { method: 'latch' };
  if (k.handsFull) return { blocked: 'Hands full' };
  if (o.lock.type === 'keypad') {
    if (k.keycard && o.lock.tier <= 2) return { method: 'keycard' };
    return owns(k, 'hackdevice') ? { method: 'hack' } : { blocked: k.keycard ? 'Keycard alone is not enough: needs hacking device' : o.lock.tier <= 2 ? 'Needs a keycard or hacking device' : 'Needs hacking device' };
  }
  if (o.kind === 'window') {
    if (active(k, 'crowbar')) return { method: 'smash' };
    return owns(k, 'glasscutter') ? { method: 'cut' } : { blocked: 'Locked: needs glass cutter, or select the crowbar to smash it' };
  }
  if (active(k, 'crowbar')) return { method: o.kind === 'glassdoor' ? 'smash' : 'force' };
  if (o.kind === 'glassdoor' && active(k, 'glasscutter')) return { method: 'cut' };
  return pickVerdict(o.lock, k);
}
export function pickVerdict(lock: Lock, k: Kit): Verdict {
  if (!owns(k, 'lockpick_basic') && !owns(k, 'lockpick_pro')) return { blocked: 'Needs lockpicks' };
  if (lock.tier >= 3 && !owns(k, 'lockpick_pro')) return { blocked: 'High-security lock: needs pro lockpicks' };
  return { method: 'pick' };
}

export type ContainerMethod = 'search' | 'dial' | 'cut' | 'smash' | 'pry';
/** How `E` deals with a closed container. */
export function containerVerdict(f: Pick<Furniture, 'spec' | 'tier'>, k: Kit): { method: ContainerMethod } | { blocked: string } {
  switch (f.spec.container) {
    case 'dial':
      if (k.handsFull) return { blocked: 'Hands full' };
      return f.tier >= 3 && !owns(k, 'stethoscope') ? { blocked: 'Silent wheels: needs a safe stethoscope' } : { method: 'dial' };
    case 'glass':
      if (k.handsFull) return { blocked: 'Hands full' };
      if (active(k, 'crowbar')) return { method: 'smash' };
      return owns(k, 'glasscutter') ? { method: 'cut' } : { blocked: 'Needs glass cutter, or select the crowbar to smash it' };
    case 'crate':
      if (k.handsFull) return { blocked: 'Hands full' };
      return owns(k, 'crowbar') ? { method: 'pry' } : { blocked: 'Nailed shut: needs crowbar' };
    default: return k.handsFull ? { blocked: 'Hands full' } : { method: 'search' };
  }
}

// ---------------------------------------------------------------- pack and trunk

export function packLimits(gear: readonly GearId[]) {
  return gear.includes('backpack_3') ? { maxWeight: 25, maxSlots: 20 } : gear.includes('backpack_2') ? { maxWeight: 18, maxSlots: 14 } : { maxWeight: 12, maxSlots: 8 };
}
const BILLS = new Set(['cash_small', 'cash_stack']);
/** Keys hang on the belt and loose bills bundle five to a pocket; everything else takes one slot. */
export function packUse(items: readonly HeldItem[]) {
  let weight = 0, slots = 0, bills = 0;
  for (const i of items) {
    const d = ITEMS[i.item];
    weight += d.weight;
    if (BILLS.has(i.item)) bills++; else if (d.category !== 'key') slots++;
  }
  return { weight, slots: slots + Math.ceil(bills / 5) };
}
/** Null when the item fits, else the reason it does not. */
export function packBlocked(items: readonly HeldItem[], item: HeldItem['item'], gear: readonly GearId[]): string | null {
  const lim = packLimits(gear), u = packUse([...items, { uid: '', item, lootId: null, houseId: null }]);
  if (u.slots > lim.maxSlots) return `Pack full (${lim.maxSlots}/${lim.maxSlots})`;
  if (u.weight > lim.maxWeight + 1e-6) return `Too heavy for the pack (${u.weight.toFixed(1)}/${lim.maxWeight} kg)`;
  return null;
}
export function trunkSlots(gear: readonly GearId[]) { return gear.includes('trunk_3') ? 12 : gear.includes('trunk_2') ? 9 : 6; }
export const trunkUse = (trunk: readonly HeldItem[]) => trunk.reduce((s, i) => s + ITEMS[i.item].slots, 0);

/** Share of a house's movable value that counts as cleaning it out. */
export const COMPLETE_SHARE = 0.5;
export function lootShare(loot: readonly Pick<Loot, 'id' | 'item'>[], taken: readonly string[]) {
  let all = 0, got = 0;
  for (const l of loot) { const v = ITEMS[l.item].value; all += v; if (taken.includes(l.id)) got += v; }
  return all ? got / all : 0;
}
export const haulValue = (items: readonly HeldItem[]) => items.reduce((s, i) => s + ITEMS[i.item].value, 0);

/** How far dropping an item carries. */
export const dropNoise = (weight: number, soft: boolean) => (3.5 + Math.min(8, weight * 0.28)) * (soft ? 0.6 : 1);
