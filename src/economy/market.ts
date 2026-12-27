import type { GameState, HeldItem, House, ItemCategory, ItemId } from '../core/types';
import { dayOf } from '../core/clock';
import { HOUSES } from '../data/compile';
import { ITEMS } from '../data/items';
import { CONTRACTS, contractById, hash } from './contracts';

const TRADED: ItemCategory[] = ['jewelry', 'watch', 'electronics', 'art', 'antique', 'document', 'appliance', 'instrument'];
/** The category the pawn shop is short of today. */
export const wantedCategory = (time: number): ItemCategory => TRADED[Math.floor(hash(dayOf(time) * 97 + 11) * TRADED.length)];

/** Share of the real value the pawn shop pays today. */
export function pawnRate(category: ItemCategory, time: number): number {
  if (category === 'cash') return 1;
  if (category === wantedCategory(time)) return 0.68;
  return 0.46 + hash(dayOf(time) * 13 + category.length * 101 + category.charCodeAt(0)) * 0.1;
}
const CAPS = [250, 500, 1000, 2000, 4000, Infinity];
/** Most the pawnbroker risks on one piece. It rises with every house completed, so a lucky break-in at a rich house does not skip the career. */
export const pawnCap = (s: GameState) => CAPS[Math.min(CAPS.length - 1, Object.values(s.houses).filter((h) => h.completed).length)];
/** Pawn offer for one item. Goods that left with the police behind them sell for less. */
export const pawnPrice = (i: Pick<HeldItem, 'item' | 'run'>, time: number, cap = Infinity) => {
  const d = ITEMS[i.item];
  return Math.max(1, Math.min(cap, Math.round(d.value * pawnRate(d.category, time) * (i.run?.hot && d.category !== 'cash' ? 0.85 : 1))));
};

// ---------------------------------------------------------------- restocking

const DAYS = { common: 2, uncommon: 3, rare: 6, legendary: Infinity } as const;
/** An open contract can always be finished: what it wants is replaced quickly even when it is one of a kind. */
const CONTRACT_DAYS = 2;

export function restockDays(s: GameState, house: House, item: ItemId): number {
  if (item === 'sports_car') return Infinity;
  const open = [...CONTRACTS.filter((c) => !s.contractsDone.includes(c.id)), ...s.contractsActive.map(contractById)];
  const wanted = open.some((c) => c && c.houseId === house.id && c.wants.includes(item));
  return wanted ? Math.min(CONTRACT_DAYS, DAYS[ITEMS[item].rarity]) : DAYS[ITEMS[item].rarity];
}
/** Put replaced goods back in the houses. Returns how many came back. */
export function restock(s: GameState): number {
  let n = 0;
  for (const h of HOUSES) {
    const st = s.houses[h.id], stashed = new Set(s.stash.map((i) => i.lootId));
    for (const l of h.loot) {
      if (!st.lootTaken.includes(l.id)) { l.taken = false; continue; }
      l.taken = true;
      const at = st.takenAt[l.id] ?? (st.takenAt[l.id] = s.time);
      if (stashed.has(l.id) && ITEMS[l.item].rarity === 'legendary' || s.time - at < restockDays(s, h, l.item) * 1440) continue;
      l.taken = false; delete st.takenAt[l.id];
      st.lootTaken.splice(st.lootTaken.indexOf(l.id), 1);
      n++;
    }
  }
  return n;
}
/** Return goods that never made it to the hideout to where they were taken from. */
export function returnToOwner(s: GameState, items: readonly HeldItem[]): void {
  for (const i of items) {
    if (!i.lootId || !i.houseId) continue;
    const st = s.houses[i.houseId], k = st.lootTaken.indexOf(i.lootId), l = HOUSES.find((h) => h.id === i.houseId)!.loot.find((q) => q.id === i.lootId);
    if (k >= 0) st.lootTaken.splice(k, 1);
    delete st.takenAt[i.lootId];
    if (l) l.taken = false;
  }
}

// ---------------------------------------------------------------- arrests

/** Bail and fines. Never more than the player has, and never enough to end a career. */
export const fineFor = (cash: number, wanted: number) => Math.min(cash, 5000, Math.round((60 + cash * 0.12 + wanted * 50) / 10) * 10);
