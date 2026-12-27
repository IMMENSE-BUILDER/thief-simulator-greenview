import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/events';
import type { GameContext } from '../src/core/context';
import { freshState } from '../src/core/state';
import type { GearId, HouseId, ItemId, Loot } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES, houseById } from '../src/data/compile';
import { ITEMS } from '../src/data/items';
import { createEconomy } from '../src/economy';
import { CONTRACTS, contractById, matchContract, SCORES } from '../src/economy/contracts';
import { gearById } from '../src/economy/gear';
import { seeded } from '../src/heist/minigames/models';
import { containerVerdict, packBlocked, trunkSlots, trunkUse } from '../src/heist/rules';

Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
const world = new WorldModel(HOUSES), ORDER: HouseId[] = ['h101', 'h102', 'h103', 'h104', 'h105', 'h106'];

/** What a careful player wants to own before working a house, and what one visit costs them in minutes and risk. */
const PLAN: Record<HouseId, { gear: GearId[]; enter: number; arrest: number; nerve: number }> = {
  h101: { gear: [], enter: 1.5, arrest: 0.04, nerve: 4 },
  h102: { gear: ['binoculars'], enter: 2, arrest: 0.07, nerve: 5 },
  h103: { gear: ['glasscutter', 'backpack_2'], enter: 3, arrest: 0.1, nerve: 6 },
  h104: { gear: ['glasscutter', 'sneakers', 'stethoscope'], enter: 3.5, arrest: 0.13, nerve: 6.5 },
  h105: { gear: ['lockpick_pro', 'hackdevice', 'stethoscope', 'jammer'], enter: 4.5, arrest: 0.17, nerve: 7 },
  h106: { gear: ['lockpick_pro', 'hackdevice', 'stethoscope', 'jammer', 'backpack_3', 'trunk_2'], enter: 6, arrest: 0.2, nerve: 8 },
};
/** Real minutes: a pocketed item with its search, a two-handed one with the walk to the van, a dial, and the rest of a trip (casing the house, driving, hideout). */
const COST = { small: 0.35, heavy: 1.1, dial: 1.2, unload: 1, around: 3.2 };

interface Career { minutes: number; trips: number; arrests: number; log: { at: number; what: string; kind: 'house' | 'gear' | 'contract' }[]; cashAt: number[]; done: boolean; contracts: number }
/** `slow` scales every minute; a cautious player also cases each house once without taking anything. */
interface Style { risk: number; slow: number; nerve: number; cases: boolean }
const EXPERT: Style = { risk: 0.6, slow: 1, nerve: 1, cases: false }, CAREFUL: Style = { risk: 1, slow: 1.5, nerve: 0.8, cases: true };
function play(seed: number, style: Style, maxTrips = 200): Career {
  const state = freshState(), bus = new EventBus(), rng = seeded(seed);
  const ctx = { state, bus, world, houses: HOUSES, audio: { play() {} }, ai: { reset() {} }, heist: { reset() {} } } as unknown as GameContext, eco = createEconomy(ctx);
  eco.newGame();
  const c: Career = { minutes: 0, trips: 0, arrests: 0, log: [], cashAt: [], done: false, contracts: 0 }, mark = (kind: Career['log'][number]['kind'], what: string) => c.log.push({ at: c.minutes, what, kind });
  const cased = new Set<HouseId>();
  const ready = (h: HouseId) => PLAN[h].gear.every((g) => state.gear.includes(g));
  const wants = (): Map<string, number> => {
    const w = new Map<string, number>();
    for (const id of state.contractsActive) { const k = contractById(id)!; for (const i of k.wants) if (k.sameRun || !state.stash.some((q) => q.item === i && q.houseId === k.houseId)) w.set(`${k.houseId}:${i}`, (w.get(`${k.houseId}:${i}`) ?? 0) + 1); }
    return w;
  };
  while (!c.done && c.trips < maxTrips) {
    // Work the hardest unfinished house the kit is good for; otherwise the richest one, by what is there today.
    const open = ORDER.filter(ready), goal = open.filter((h) => !state.houses[h].completed)[0];
    const need = wants(), worth = (h: HouseId) => houseById[h].loot.filter((l) => !l.taken).reduce((n, l) => n + Math.min(900, ITEMS[l.item].value), 0) * (1 - PLAN[h].arrest * 2) + [...need].filter(([k]) => k.startsWith(h)).length * 4000;
    const target = goal ?? [...open].sort((a, b) => worth(b) - worth(a))[0], plan = PLAN[target], house = houseById[target];
    const gain = (l: Loot) => { const d = ITEMS[l.item]; return (need.has(`${target}:${l.item}`) ? 1e5 : 0) + (!state.houses[target].secured.includes(l.id) && SCORES[target].includes(l.item) ? 5e4 : 0) + d.value / (d.heavy ? COST.heavy : COST.small); };
    if (style.cases && !cased.has(target)) { cased.add(target); c.minutes += 5 * style.slow; }
    let inside = 0; const opened = new Set<string>();
    c.minutes += (COST.around + plan.enter) * style.slow; c.trips++;
    for (const l of [...house.loot].sort((a, b) => gain(b) - gain(a))) {
      if (l.taken || ITEMS[l.item].category === 'key') continue;
      const d = ITEMS[l.item], f = l.container ? world.furniture.get(l.container)! : null, v = f ? containerVerdict(f, { gear: state.gear, active: null, keycard: false, handsFull: false }) : null;
      if (v && 'blocked' in v) continue;
      const cost = (d.heavy ? COST.heavy : COST.small) + (f && !opened.has(f.id) && f.spec.container === 'dial' ? COST.dial : 0);
      if (inside + cost > plan.nerve * style.nerve) continue;
      if (d.heavy && trunkUse(state.vehicles.van.trunk) + d.slots > trunkSlots(state.gear)) continue;
      // A full pack can be emptied into the van, which costs a walk out and back in.
      if (!d.heavy && packBlocked(state.backpack, l.item, state.gear)) { if (inside + cost + COST.unload > plan.nerve * style.nerve) continue; inside += COST.unload; state.vehicles.van.trunk.push(...state.backpack.splice(0)); }
      inside += cost; if (f) opened.add(f.id); l.taken = true; state.houses[target].lootTaken.push(l.id); bus.emit('lootTaken', { loot: l });
      (d.heavy ? state.vehicles.van.trunk : state.backpack).push({ uid: `${c.trips}.${l.id}`, item: l.item, lootId: l.id, houseId: target });
    }
    c.minutes += inside * style.slow;
    if (rng() < plan.arrest * style.risk) { state.police.wanted = 2; bus.emit('playerCaught', { by: 'Officer' }); eco.release(); c.arrests++; }
    else { const done = ORDER.filter((h) => state.houses[h].completed); eco.enterHideout(false); for (const h of ORDER) if (state.houses[h].completed && !done.includes(h)) mark('house', h); }
    if (eco.endingDue) { c.done = true; break; }
    for (const id of [...state.contractsActive]) if (matchContract(contractById(id)!, state.stash).ready && eco.deliverContract(id)) { c.contracts++; mark('contract', id); }
    for (const k of CONTRACTS) if (ready(k.houseId)) eco.acceptContract(k.id);
    const keep = new Set<ItemId>(CONTRACTS.filter((k) => !state.contractsDone.includes(k.id) && !k.sameRun).flatMap((k) => k.wants));
    eco.sell(state.stash.filter((i) => !keep.has(i.item)).map((i) => i.uid));
    for (const h of ORDER) for (const g of PLAN[h].gear) if (!state.gear.includes(g)) { const r = gearById[g].requires; if (r && !state.gear.includes(r)) eco.buy(r); if (eco.buy(g)) mark('gear', g); }
    c.cashAt.push(state.cash);
    // Lie low when the next house was picked clean.
    if (houseById[target].loot.every((l) => l.taken || ITEMS[l.item].rarity === 'legendary')) eco.sleepDay();
    eco.departAt(1); if (state.mode !== 'playing') eco.leaveHideout();
  }
  return c;
}
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const report = (name: string, runs: Career[]) => { if (process.env.CAREER) console.log(name, 'minutes', mean(runs.map((c) => c.minutes)).toFixed(0), Math.min(...runs.map((c) => c.minutes)).toFixed(0), Math.max(...runs.map((c) => c.minutes)).toFixed(0), 'trips', mean(runs.map((c) => c.trips)), 'arrests', mean(runs.map((c) => c.arrests)), 'contracts', mean(runs.map((c) => c.contracts)), '\n', runs[0].log.map((l) => `${l.at.toFixed(0)}:${l.what}`).join(' '), '\n', runs[0].cashAt.join(' ')); };
/** Longest wait between two things worth having: a house, a piece of gear or a contract. */
const drought = (c: Career) => Math.max(...c.log.map((l, i) => l.at - (c.log[i - 1]?.at ?? 0)));

describe('a whole career', () => {
  const careful = SEEDS.map((s) => play(s, CAREFUL)), expert = SEEDS.map((s) => play(s, EXPERT)), unlucky = SEEDS.map((s) => play(s, { ...CAREFUL, risk: 3 }));
  report('careful', careful); report('expert', expert); report('unlucky', unlucky);
  it('takes a careful player a few hours from 101 to 106', () => {
    for (const c of careful) { expect(c.done).toBe(true); expect(c.minutes).toBeGreaterThan(150); expect(c.minutes).toBeLessThan(420); }
  });
  it('does not collapse for someone who already knows every house', () => {
    for (const c of expert) { expect(c.done).toBe(true); expect(c.minutes).toBeGreaterThan(90); expect(c.trips).toBeGreaterThanOrEqual(9); }
  });
  it('never leaves a long stretch without a house, a purchase or a contract', () => {
    // About two visits to a late house for a careful player; an arrest there adds one more.
    expect(mean(careful.map(drought))).toBeLessThan(50);
    expect(careful.map(drought).sort((a, b) => a - b)[35]).toBeLessThan(80);
  });
  it('buys something after the first good night and opens the houses in order', () => {
    for (const c of expert) { expect(c.log[0].at).toBeLessThan(25); const h = c.log.filter((l) => l.kind === 'house').map((l) => l.what); expect(h).toEqual([...h].sort()); }
  });
  it('can still be finished by a player who is arrested on every other trip', () => {
    expect(mean(unlucky.map((c) => c.arrests))).toBeGreaterThan(4);
    for (const c of unlucky) expect(c.done).toBe(true);
  });
  it('does not let one rush on a rich house pay for the whole career', () => {
    for (const id of ['h104', 'h105', 'h106'] as const) {
      const state = freshState(), bus = new EventBus(), eco = createEconomy({ state, bus, world, houses: HOUSES, audio: { play() {} }, ai: { reset() {} }, heist: { reset() {} } } as unknown as GameContext);
      eco.newGame();
      let inside = 0; const kit = { gear: state.gear, active: 'crowbar' as const, keycard: false, handsFull: false };
      for (const l of [...houseById[id].loot].sort((a, b) => ITEMS[b.item].value - ITEMS[a.item].value)) {
        const f = l.container ? world.furniture.get(l.container)! : null, d = ITEMS[l.item];
        if (f && 'blocked' in containerVerdict(f, kit)) continue;
        if (d.heavy && trunkUse(state.vehicles.van.trunk) + d.slots > trunkSlots(state.gear)) continue;
        if ((inside += d.heavy ? COST.heavy : COST.small) > 10) break;
        if (!d.heavy && packBlocked(state.backpack, l.item, state.gear)) { inside += COST.unload; state.vehicles.van.trunk.push(...state.backpack.splice(0)); }
        (d.heavy ? state.vehicles.van.trunk : state.backpack).push({ uid: l.id, item: l.item, lootId: l.id, houseId: id });
      }
      eco.enterHideout(false); eco.sell(state.stash.map((i) => i.uid));
      if (process.env.CAREER) console.log('rush', id, state.cash);
      // The best ten minutes the starting kit allows: a good leap, not the kit that 105 and 106 ask for.
      expect([id, state.cash > gearById.hackdevice.price + gearById.stethoscope.price + gearById.lockpick_pro.price]).toEqual([id, false]);
    }
  });
});
