import type { ContractDef, GameState, HeldItem, HouseId, ItemId } from '../core/types';
import { dayOf, inHours } from '../core/clock';
import { HOUSES, houseById } from '../data/compile';
import { ITEMS } from '../data/items';

export const CONTRACTS: readonly ContractDef[] = [
  { id: 'telly', title: 'Tea and Telly', client: 'Dot, of Dot\'s Café', brief: 'The café needs a television before the cup final. There is one in the living room of 101 that nobody will miss until morning.', houseId: 'h101', wants: ['tv32'], payout: 420 },
  { id: 'albums', title: 'Penny Blacks', client: 'A philatelist', brief: 'An album of old stamps is going to waste on a study bookshelf in Maple Cottage. The owner is a kind woman. Do not frighten her.', houseId: 'h101', wants: ['stamp_album'], payout: 1150, unseen: true },
  { id: 'bands', title: 'Battle of the Bands', client: 'Rico', brief: 'Our gear got repossessed and the gig is on Friday. Marcus has a guitar and a hi-fi, and he plays badly.', houseId: 'h102', wants: ['guitar', 'stereo'], payout: 1700 },
  { id: 'nightshift', title: 'Night Shift', client: 'Claims Department', brief: 'A laptop and an encrypted drive from the shared office in the duplex. Go in after dark, once one of them has left for the hospital.', houseId: 'h102', wants: ['usb_drive', 'laptop'], payout: 1750, hours: [21, 6], noForce: true },
  { id: 'frames', title: 'Frame Rate', client: 'Team Nemesis', brief: 'Two rigs from Oak House. They knocked us out of the regionals and we would like to know how.', houseId: 'h103', wants: ['gaming_rig', 'gaming_rig'], payout: 3700, requiresCompleted: 1 },
  { id: 'coldstore', title: 'Cold Storage', client: 'An early investor', brief: 'The founders keep a hardware wallet and the prototype drawings on site. If the keypad in the hall calls it in, the wallet is worthless to me.', houseId: 'h103', wants: ['crypto_wallet', 'blueprints'], payout: 3600, noAlarm: true, requiresCompleted: 2 },
  { id: 'fiddle', title: 'Second Fiddle', client: 'First Chair', brief: 'Pine bought my grandfather\'s violin at auction for a tenth of its worth. Bring it home, and one of his mantel clocks for my trouble.', houseId: 'h104', wants: ['violin', 'clock_antique'], payout: 3900, requiresCompleted: 2 },
  { id: 'blankwall', title: 'A Blank Space on the Wall', client: 'Gallery Nord', brief: 'Two of the large canvases from the collector\'s house. A dog is allowed to see you. A person is not.', houseId: 'h104', wants: ['painting_large', 'painting_large'], payout: 4900, unseen: true, requiresCompleted: 3 },
  { id: 'egg', title: 'The Imperial Egg', client: 'Madame Orlova', brief: 'It sits in a glass case in the collection room. If I find one splinter on it I will know that you used a crowbar.', houseId: 'h104', wants: ['faberge_egg'], payout: 8600, noForce: true, requiresCompleted: 4 },
  { id: 'vintage', title: 'Vintage Time', client: 'The Horologist', brief: 'The vintage watch from 105 Willow, without tripping an alarm. The jeweller believes his villa cannot be entered quietly.', houseId: 'h105', wants: ['watch_vintage'], payout: 2600, noAlarm: true, requiresCompleted: 5 },
  { id: 'clarity', title: 'Cut and Clarity', client: 'A dealer in Antwerp', brief: 'Two loose stones from the jewelry vault, matched, from the same night. I do not buy orphans.', houseId: 'h105', wants: ['diamond', 'diamond'], payout: 7400, sameRun: true, requiresCompleted: 6 },
  { id: 'borrowed', title: 'Something Borrowed', client: 'The bride\'s mother', brief: 'The tiara and the pearls were ours before Victor Lang\'s bank called in the loan. No bells, no faces.', houseId: 'h105', wants: ['tiara', 'pearl_set'], payout: 8800, noAlarm: true, unseen: true, requiresCompleted: 7 },
  { id: 'boardroom', title: 'Hostile Takeover', client: 'A minority shareholder', brief: 'Sebastian Crown votes on Monday. I want to read what he reads first: the file, the drawings and the drive.', houseId: 'h106', wants: ['documents', 'blueprints', 'usb_drive'], payout: 4600, unseen: true, requiresCompleted: 7 },
  { id: 'masters', title: 'Old Masters', client: 'Gallery Nord', brief: 'Both paintings from the Long Gallery at Crown Ridge, in one trip. Once the first is gone they will move the second.', houseId: 'h106', wants: ['painting_master', 'painting_master'], payout: 27000, sameRun: true, requiresCompleted: 8 },
  { id: 'rossa', title: 'Grand Tourer', client: 'The Collector, Lugano', brief: 'A Rossa GT stands in the Motor Gallery. The keys are never far from Crown\'s desk. Drive it out through the gate.', houseId: 'h106', wants: ['sports_car'], payout: 38000, requiresCompleted: 8 },
  { id: 'crownjob', title: 'The Crown Job', client: 'Yourself', brief: 'The master vault. Gold, bonds and a tiara, taken while three guards walk the grounds and the alarm sleeps. After this one you can stop.', houseId: 'h106', wants: ['gold_bar', 'gold_bar', 'bearer_bonds', 'tiara'], payout: 26000, noAlarm: true, sameRun: true, requiresCompleted: 9 },
];
const authored = new Map(CONTRACTS.map((c) => [c.id, c]));

/** What a house is really about. Bringing all of it home completes the house. */
export const SCORES: Record<HouseId, ItemId[]> = {
  h101: ['stamp_album', 'laptop'],
  h102: ['cash_box', 'guitar'],
  h103: ['gaming_rig', 'crypto_wallet'],
  h104: ['faberge_egg', 'bearer_bonds'],
  h105: ['tiara', 'diamond', 'gold_bar'],
  h106: ['painting_master', 'gold_bar', 'faberge_egg'],
};

/** Share of a house's total value that also has to come home before it counts as completed. */
export const SHARE: Record<HouseId, number> = { h101: 0.55, h102: 0.6, h103: 0.6, h104: 0.55, h105: 0.6, h106: 0.45 };

// ---------------------------------------------------------------- daily orders

const BUYERS = ['Walk-in buyer', 'Rosa at the market', 'The night bartender', 'A cash buyer', 'Uncle Pavel', 'The back-room dealer'];
export const hash = (n: number) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Orders are fully described by their id, so an accepted one survives a reload. */
export function orderFromId(id: string): ContractDef | null {
  const [tag, day, houseId, item] = id.split(':') as [string, string, HouseId, ItemId];
  const house = houseById[houseId], def = ITEMS[item];
  if (tag !== 'order' || !house || !def) return null;
  const n = Number(day) * 7 + def.value, extra = Math.floor(hash(n) * 3);
  return {
    id, order: true, title: `Order: ${def.name}`, client: BUYERS[Math.floor(hash(n + 1) * BUYERS.length)], houseId, wants: [item],
    brief: `Someone asked for a ${def.name.toLowerCase()} by name, and ${house.number} ${house.name} has one.`,
    payout: Math.round((def.value * (extra === 1 ? 1.2 : extra === 2 ? 1.1 : 0.9)) / 5) * 5, noAlarm: extra === 1, unseen: extra === 2,
  };
}
/** Two orders a day for ordinary goods, from houses the player already works. */
export function dailyOrders(s: GameState): ContractDef[] {
  if (authoredDone(s) < 2) return [];
  const day = dayOf(s.time), reach = HOUSES.filter((h) => s.houses[h.id].secured.length > 0);
  if (!reach.length) return [];
  const out: ContractDef[] = [];
  for (let n = 0; n < 2; n++) {
    const h = reach[Math.floor(hash(day * 31 + n) * reach.length)];
    const goods = h.loot.filter((l) => !['cash', 'key', 'vehicle'].includes(ITEMS[l.item].category) && ITEMS[l.item].rarity !== 'legendary' && ITEMS[l.item].value >= 120);
    const c = orderFromId(`order:${day}:${h.id}:${goods[Math.floor(hash(day * 57 + n * 13 + 5) * goods.length)].item}`);
    if (c && !out.some((o) => o.id === c.id)) out.push(c);
  }
  return out;
}
export const contractById = (id: string): ContractDef | null => authored.get(id) ?? orderFromId(id);
export const authoredDone = (s: GameState) => s.contractsDone.filter((id) => authored.has(id)).length;
export const unlocked = (s: GameState, c: ContractDef) => authoredDone(s) >= (c.requiresCompleted ?? 0);

// ---------------------------------------------------------------- conditions

const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
export function conditions(c: ContractDef): string[] {
  const out: string[] = [];
  if (c.noAlarm) out.push('No alarm');
  if (c.unseen) out.push('Not seen');
  if (c.noForce) out.push('No smashing');
  if (c.hours) out.push(`Taken ${hh(c.hours[0])} to ${hh(c.hours[1])}`);
  if (c.sameRun) out.push('One trip');
  return out;
}
/** Why an item cannot be used for a contract, or null when it is fine. */
export function spoiled(c: ContractDef, i: HeldItem): string | null {
  const r = i.run;
  if (!r) return c.noAlarm || c.unseen || c.noForce || c.hours || c.sameRun ? 'Origin unknown' : null;
  if (c.noAlarm && r.alarm) return 'An alarm was tripped';
  if (c.unseen && r.seen) return 'You were seen';
  if (c.noForce && r.forced) return 'Something was smashed';
  if (c.hours && !inHours(r.hour, c.hours[0], c.hours[1])) return 'Taken at the wrong hour';
  return null;
}

/** Contract that would use this item, so it is not pawned by accident. The car never comes back, so it is kept even before its contract opens. */
export const wantedBy = (s: GameState, i: HeldItem): ContractDef | null =>
  [...s.contractsActive.map(contractById), ...CONTRACTS.filter((c) => (unlocked(s, c) || i.item === 'sports_car') && !s.contractsDone.includes(c.id) && !s.contractsActive.includes(c.id))].find((c) => c && c.houseId === i.houseId && c.wants.includes(i.item) && !spoiled(c, i)) ?? null;

export type WantState = { item: ItemId; state: 'ready' | 'spoiled' | 'missing'; why: string; held: HeldItem | null };
/** Match stash items to a contract's wants, using each item once. */
export function matchContract(c: ContractDef, stash: readonly HeldItem[]): { ready: boolean; wants: WantState[] } {
  const from = stash.filter((i) => i.houseId === c.houseId);
  const attempt = (pool: readonly HeldItem[]): WantState[] => {
    const used = new Set<string>();
    return c.wants.map((item) => {
      const all = pool.filter((i) => i.item === item && !used.has(i.uid)), good = all.find((i) => !spoiled(c, i)), pick = good ?? all[0] ?? null;
      if (pick) used.add(pick.uid);
      return { item, held: pick, state: good ? 'ready' : pick ? 'spoiled' : 'missing', why: good || !pick ? '' : spoiled(c, pick)! };
    });
  };
  const score = (w: WantState[]) => w.filter((x) => x.state === 'ready').length;
  let wants = attempt(from);
  if (c.sameRun && c.wants.length > 1) {
    let best: WantState[] | null = null;
    for (const id of new Set(from.map((i) => i.run?.id ?? -1))) { const w = attempt(from.filter((i) => (i.run?.id ?? -1) === id)); if (!best || score(w) > score(best)) best = w; }
    if (best) wants = best;
  }
  return { ready: score(wants) === wants.length, wants };
}
