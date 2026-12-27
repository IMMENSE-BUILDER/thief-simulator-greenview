import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import type { GameContext } from '../src/core/context';
import { freshState, load, resetRun, save } from '../src/core/state';
import type { GearId, HeldItem, HouseId, ItemId } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES } from '../src/data/compile';
import { ITEMS } from '../src/data/items';
import { completion, createEconomy, houseProgress, nextHour } from '../src/economy';
import { conditions, CONTRACTS, contractById, dailyOrders, matchContract, SCORES, wantedBy } from '../src/economy/contracts';
import { assignSlot, GEAR, gearById } from '../src/economy/gear';
import { fineFor, pawnPrice, restock, wantedCategory } from '../src/economy/market';

const mem = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) } });
const world = new WorldModel(HOUSES);
function setup() {
  const state = freshState(), bus = new EventBus();
  const ctx = { state, bus, world, houses: HOUSES, audio: { play() {} }, ai: { reset() {} }, heist: { reset() {} } } as unknown as GameContext;
  const eco = createEconomy(ctx);
  eco.newGame();
  return { state, bus, eco };
}
let uid = 0;
const steal = (g: ReturnType<typeof setup>, house: HouseId, item: ItemId, where: 'pack' | 'trunk' = 'pack'): HeldItem => {
  const l = HOUSES.find((h) => h.id === house)!.loot.find((q) => q.item === item && !q.taken)!;
  l.taken = true; g.state.houses[house].lootTaken.push(l.id);
  const held = { uid: `t${uid++}`, item, lootId: l.id, houseId: house };
  (where === 'pack' ? g.state.backpack : g.state.vehicles.van.trunk).push(held);
  g.bus.emit('lootTaken', { loot: l });
  return held;
};
/** Everything still in the house, as if carried out over several visits. */
const stealRest = (g: ReturnType<typeof setup>, house: HouseId) => { for (const l of HOUSES.find((h) => h.id === house)!.loot) if (!l.taken) steal(g, house, l.item); };
beforeEach(() => { mem.clear(); });

describe('catalogues', () => {
  it('prices every gear id and only requires gear that exists', () => {
    const ids: Record<GearId, true> = { lockpick_basic: true, lockpick_pro: true, crowbar: true, glasscutter: true, binoculars: true, sneakers: true, jammer: true, stethoscope: true, nightvision: true, flashlight: true, hackdevice: true, backpack_2: true, backpack_3: true, trunk_2: true, trunk_3: true };
    expect(GEAR.map((g) => g.id).sort()).toEqual(Object.keys(ids).sort());
    for (const g of GEAR) { expect(g.price).toBeGreaterThan(0); if (g.requires) expect(gearById[g.requires].price).toBeLessThan(g.price); }
  });
  it('asks only for loot that is in the house, across all six houses', () => {
    expect(CONTRACTS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CONTRACTS.map((c) => c.houseId)).size).toBe(6);
    for (const c of CONTRACTS) for (const item of new Set(c.wants)) {
      if (item === 'sports_car') continue;
      expect([c.id, item, HOUSES.find((h) => h.id === c.houseId)!.loot.filter((l) => l.item === item).length >= c.wants.filter((w) => w === item).length]).toEqual([c.id, item, true]);
    }
    for (const h of HOUSES) for (const item of SCORES[h.id]) expect([h.id, item, h.loot.some((l) => l.item === item)]).toEqual([h.id, item, true]);
  });
  it('can always unlock the next contract from those already open', () => {
    let done = 0; const left = [...CONTRACTS];
    while (left.length) { const k = left.findIndex((c) => (c.requiresCompleted ?? 0) <= done); expect(k).toBeGreaterThanOrEqual(0); left.splice(k, 1); done++; }
  });
  it('pays more through a contract than at the pawn shop on any day', () => {
    for (const c of CONTRACTS) for (let d = 0; d < 30; d++) expect(c.payout).toBeGreaterThan(c.wants.reduce((n, item) => n + pawnPrice({ item }, d * 1440), 0) * 1.25);
  });
});

describe('progression', () => {
  it('lets each house pay for what the next one needs', () => {
    const need: [HouseId, GearId[]][] = [['h102', ['binoculars', 'glasscutter']], ['h103', ['backpack_2', 'sneakers']], ['h104', ['stethoscope', 'trunk_2']], ['h105', ['lockpick_pro', 'hackdevice', 'jammer']], ['h106', ['backpack_3', 'nightvision']]];
    let cash = 150;
    need.forEach(([, gear], i) => {
      const h = HOUSES[i];
      // A decent but not perfect night: a bit over half of what is there, at average pawn rates.
      cash += h.loot.reduce((n, l) => n + ITEMS[l.item].value * (ITEMS[l.item].category === 'cash' ? 1 : 0.5), 0) * 0.55;
      cash -= gear.reduce((n, g) => n + gearById[g].price, 0);
      expect([h.id, cash > 0]).toEqual([h.id, true]);
    });
  });
});

describe('run flow', () => {
  it('moves pack and trunk to the stash, banks cash and records the haul', () => {
    const g = setup();
    steal(g, 'h101', 'laptop'); steal(g, 'h101', 'cash_stack'); steal(g, 'h101', 'tv32', 'trunk');
    g.eco.enterHideout(false);
    expect(g.state.mode).toBe('hideout');
    expect(g.state.stash.map((i) => i.item).sort()).toEqual(['laptop', 'tv32']);
    expect(g.state.cash).toBe(150 + 350);
    expect(g.state.backpack).toEqual([]);
    expect(g.eco.summary).toMatchObject({ outcome: 'clean', cashFound: 350, houses: ['h101'], seen: false });
    expect(g.state.stats).toMatchObject({ heists: 1, itemsStolen: 3 });
    const before = g.state.cash, total = g.eco.sell(g.state.stash.map((i) => i.uid));
    expect(g.state.cash).toBe(before + total);
    expect(g.state.stash).toEqual([]);
  });
  it('completes a house once its score and most of its value are home', () => {
    const g = setup();
    steal(g, 'h101', 'stamp_album'); g.eco.enterHideout(false);
    expect(g.state.houses.h101.completed).toBe(false);
    g.eco.leaveHideout(); steal(g, 'h101', 'laptop'); g.eco.enterHideout(false);
    expect(g.state.houses.h101.completed).toBe(false);
    expect(completion(HOUSES[0], g.state.houses.h101.secured)).toBeGreaterThan(0.6);
    g.eco.leaveHideout(); stealRest(g, 'h101'); g.eco.enterHideout(false);
    expect(g.eco.summary!.completed).toEqual(['h101']);
    expect(houseProgress(HOUSES[0], g.state.houses.h101.secured)).toBeGreaterThan(0.1);
  });
  it('brings the sports car home once and raises the ending with the mansion score', () => {
    const g = setup();
    g.state.player.vehicle = 'sports';
    for (const i of ['painting_master', 'gold_bar', 'faberge_egg'] as const) steal(g, 'h106', i);
    stealRest(g, 'h106');
    g.eco.enterHideout(false);
    expect(g.state.stash.filter((i) => i.item === 'sports_car')).toHaveLength(1);
    expect(g.eco.endingDue).toBe(true);
    g.eco.finishEnding(); g.eco.leaveHideout();
    expect(g.state.vehicles.sports.available).toBe(false);
    expect(g.eco.endingDue).toBe(false);
  });
  it('owns completion and run stats even when heist has already written them on the way out', () => {
    const g = setup(), before = g.state.stats.heists;
    steal(g, 'h106', 'gold_bar');
    g.state.houses.h106.completed = true; g.state.stats.heists++;
    g.state.vehicles.sports.trunk.push({ uid: 'car', item: 'sports_car', lootId: null, houseId: 'h106' });
    g.eco.enterHideout(false);
    expect(g.eco.endingDue).toBe(false);
    expect(g.state.houses.h106.completed).toBe(false);
    expect(g.state.stats.heists).toBe(before + 1);
    expect(g.state.houses.h106.secured).toContain('sports_car');
    expect(g.state.stash.filter((i) => i.item === 'sports_car')).toHaveLength(1);
  });
  it('confiscates on arrest, returns goods to the house and leaves the player able to work', () => {
    const g = setup();
    const l = steal(g, 'h101', 'laptop');
    g.state.cash = 1000; g.state.police.wanted = 2;
    g.bus.emit('playerCaught', { by: 'Officer' });
    expect(g.state.mode).toBe('busted');
    expect(g.state.stash).toEqual([]); expect(g.state.backpack).toEqual([]);
    expect(g.state.houses.h101.lootTaken).not.toContain(l.lootId);
    expect(HOUSES[0].loot.find((q) => q.id === l.lootId)!.taken).toBe(false);
    expect(g.state.cash).toBe(1000 - 280);
    expect(g.state.gear).toContain('lockpick_basic');
    g.eco.release(); expect(g.state.mode).toBe('hideout');
    for (const cash of [0, 5, 80, 1e6]) { expect(fineFor(cash, 5)).toBeLessThanOrEqual(cash); expect(fineFor(cash, 5)).toBeLessThanOrEqual(5000); }
  });
  it('leaves at the next occurrence of the chosen hour', () => {
    expect(nextHour(22 * 60, 2)).toBe(26 * 60); expect(nextHour(60, 2)).toBe(120); expect(nextHour(120, 2)).toBe(120 + 1440);
    const g = setup(); g.eco.enterHideout(false); g.eco.departAt(3);
    expect((g.state.time / 60) % 24).toBe(3); expect(g.state.mode).toBe('playing');
  });
});

describe('contract conditions', () => {
  const setupWith = (contract: string) => { const g = setup(); g.state.contractsDone = CONTRACTS.filter((c) => !c.requiresCompleted).map((c) => c.id).filter((c) => c !== contract); while (g.state.contractsDone.length < 9) g.state.contractsDone.push(CONTRACTS.find((c) => !g.state.contractsDone.includes(c.id) && c.id !== contract)!.id); expect(g.eco.acceptContract(contract)).toBe(true); return g; };
  it('refuses goods taken after an alarm and accepts clean ones', () => {
    const g = setupWith('vintage');
    steal(g, 'h105', 'watch_vintage'); g.bus.emit('alarmTripped', { houseId: 'h105', reason: 'laser' }); g.eco.enterHideout(false);
    expect(matchContract(contractById('vintage')!, g.state.stash).wants[0]).toMatchObject({ state: 'spoiled', why: 'An alarm was tripped' });
    expect(g.eco.deliverContract('vintage')).toBe(false);
    g.eco.leaveHideout(); steal(g, 'h105', 'watch_vintage'); g.eco.enterHideout(false);
    const cash = g.state.cash;
    expect(g.eco.deliverContract('vintage')).toBe(true);
    expect(g.state.cash).toBe(cash + contractById('vintage')!.payout);
    expect(g.state.stash).toHaveLength(1);
    expect(g.eco.deliverContract('vintage')).toBe(false);
  });
  it('ignores trouble at another house', () => {
    const g = setupWith('vintage');
    steal(g, 'h105', 'watch_vintage'); g.bus.emit('alarmTripped', { houseId: 'h106', reason: 'x' }); g.eco.enterHideout(false);
    expect(g.eco.deliverContract('vintage')).toBe(true);
  });
  it('checks being seen, forced entry and hours', () => {
    let g = setupWith('albums'); steal(g, 'h101', 'stamp_album'); g.bus.emit('playerSpotted', { houseId: 'h101', by: 'Edith' }); g.eco.enterHideout(false);
    expect(g.eco.deliverContract('albums')).toBe(false);
    g = setupWith('egg'); steal(g, 'h104', 'faberge_egg'); g.bus.emit('openingChanged', { opening: HOUSES[3].openings[0], by: 'player', how: 'break' }); g.eco.enterHideout(false);
    expect(g.eco.deliverContract('egg')).toBe(false);
    g = setupWith('nightshift'); g.state.time = 14 * 60; steal(g, 'h102', 'usb_drive'); steal(g, 'h102', 'laptop'); g.eco.enterHideout(false);
    expect(matchContract(contractById('nightshift')!, g.state.stash).wants[0].why).toBe('Taken at the wrong hour');
    expect(conditions(contractById('nightshift')!)).toEqual(['No smashing', 'Taken 21:00 to 06:00']);
  });
  it('wants both items from one trip when it says so', () => {
    const g = setupWith('masters');
    steal(g, 'h106', 'painting_master', 'trunk'); g.eco.enterHideout(false); g.eco.departAt(1);
    steal(g, 'h106', 'painting_master', 'trunk'); g.eco.enterHideout(false);
    expect(g.eco.deliverContract('masters')).toBe(false);
  });
  it('limits active contracts and respects unlocks', () => {
    const g = setup();
    expect(g.eco.acceptContract('crownjob')).toBe(false);
    for (const id of ['telly', 'albums', 'bands']) expect(g.eco.acceptContract(id)).toBe(true);
    expect(g.eco.acceptContract('nightshift')).toBe(false);
  });
});

describe('restocking', () => {
  it('replaces common goods after days and unique ones only while a contract needs them', () => {
    const g = setup();
    steal(g, 'h101', 'toaster'); const egg = steal(g, 'h106', 'faberge_egg'), tiara = steal(g, 'h106', 'tiara');
    g.eco.enterHideout(false); g.eco.sell(g.state.stash.map((i) => i.uid));
    expect(restock(g.state)).toBe(0);
    g.state.time += 1440 * 2.1; restock(g.state);
    expect(g.state.houses.h101.lootTaken).toEqual([]);
    expect(g.state.houses.h106.lootTaken).toContain(egg.lootId);
    expect(g.state.houses.h106.lootTaken).not.toContain(tiara.lootId);
    g.state.contractsDone = CONTRACTS.map((c) => c.id); g.state.time += 1440 * 100; restock(g.state);
    expect(g.state.houses.h106.lootTaken).toContain(egg.lootId);
  });
  it('keeps every house worth visiting forever', () => {
    const g = setup();
    for (const h of HOUSES) for (const l of h.loot) { l.taken = true; g.state.houses[h.id].lootTaken.push(l.id); }
    g.state.contractsDone = CONTRACTS.map((c) => c.id);
    restock(g.state); g.state.time += 1440 * 6.5; restock(g.state);
    for (const h of HOUSES) expect(h.loot.filter((l) => !l.taken).length).toBeGreaterThan(h.loot.length * 0.7);
  });
});

describe('orders and hotbar', () => {
  it('offers valid daily orders that survive by id', () => {
    const g = setup(); g.state.contractsDone = ['telly', 'albums']; g.state.houses.h102.secured = ['x']; g.state.houses.h101.secured = ['x'];
    for (let d = 0; d < 40; d++) { g.state.time = d * 1440 + 60; for (const o of dailyOrders(g.state)) { expect(contractById(o.id)).toEqual(o); expect(HOUSES.find((h) => h.id === o.houseId)!.loot.some((l) => l.item === o.wants[0])).toBe(true); expect(o.payout).toBeGreaterThan(pawnPrice({ item: o.wants[0] }, g.state.time)); } }
  });
  it('swaps slots and fills a free one on purchase', () => {
    const bar = ['lockpick', 'crowbar', null] as Parameters<typeof assignSlot>[0]; assignSlot(bar, 0, 'crowbar'); expect(bar).toEqual(['crowbar', 'lockpick', null]);
    const g = setup(); expect(g.eco.buy('binoculars')).toBe(true); expect(g.state.hotbar[3]).toBe('binoculars'); expect(g.eco.buy('binoculars')).toBe(false); expect(g.eco.buy('lockpick_pro')).toBe(false);
    expect(typeof wantedCategory(0)).toBe('string');
  });
});

describe('saving', () => {
  it('does not record goods still on the street as gone', () => {
    const g = setup(); const l = steal(g, 'h101', 'laptop'); save(g.state);
    const s = freshState(); expect(load(s)).toBe(true); expect(s.houses.h101.lootTaken).not.toContain(l.lootId);
    resetRun(g.state);
  });
});

describe('goods that must not be lost', () => {
  it('puts unbanked loot back when a run is abandoned from the title screen', () => {
    const g = setup(), egg = steal(g, 'h106', 'faberge_egg' as ItemId);
    save(g.state); g.state.mode = 'title';
    g.eco.continueGame(); g.eco.leaveHideout();
    expect(g.state.houses.h106.lootTaken).not.toContain(egg.lootId);
    expect(HOUSES.find((h) => h.id === 'h106')!.loot.find((l) => l.id === egg.lootId)!.taken).toBe(false);
    expect(g.state.backpack).toEqual([]);
  });
  it('does not bring back a banked sports car when continuing from the title screen', () => {
    const g = setup();
    g.state.player.vehicle = 'sports'; g.eco.enterHideout(false);
    expect(g.state.stash.some((i) => i.item === 'sports_car')).toBe(true);
    g.state.mode = 'title'; g.eco.continueGame();
    g.state.stash = []; g.eco.leaveHideout();
    expect(g.state.houses.h106.lootTaken).toContain('sports_car');
    expect(g.state.vehicles.sports.available).toBe(false);
  });
  it('keeps the sports car for its contract before that contract opens', () => {
    const g = setup(), car: HeldItem = { uid: 'car', item: 'sports_car', lootId: 'sports_car', houseId: 'h106' };
    expect(wantedBy(g.state, car)?.id).toBe('rossa');
    g.state.contractsDone.push('rossa');
    expect(wantedBy(g.state, car)).toBeNull();
  });
});
