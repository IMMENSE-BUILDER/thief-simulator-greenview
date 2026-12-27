import type { GameContext } from '../core/context';
import type { EconomyService, HeldItem, HouseId, RunStamp, System } from '../core/types';
import { hourOf } from '../core/clock';
import { resetGame, resetRun, save } from '../core/state';
import { ITEMS } from '../data/items';
import { lootValue } from '../data/compile';
import { CONTRACTS, contractById, dailyOrders, matchContract, SCORES, SHARE, unlocked } from './contracts';
import { assignSlot, GEAR, gearById } from './gear';
import { fineFor, pawnCap, pawnPrice, restock, returnToOwner } from './market';

export const MAX_ACTIVE = 3;
export interface RunSummary {
  outcome: 'clean' | 'hot' | 'busted' | 'empty';
  items: HeldItem[];
  cashFound: number;
  /** Pawn value of the goods at today's rates. */
  worth: number;
  fine: number;
  minutes: number;
  houses: HouseId[]; seen: boolean; alarm: boolean; forced: boolean;
  completed: HouseId[];
  caughtBy: string;
}
/** What the hideout and the panels need on top of the shared service. */
export interface Economy extends EconomyService, System {
  readonly summary: RunSummary | null;
  /** True between completing the mansion and closing the ending screen. */
  readonly endingDue: boolean;
  price(i: HeldItem): number;
  newGame(): void;
  continueGame(): void;
  /** From the arrest screen back to the hideout. */
  release(): void;
  finishEnding(): void;
  dropContract(id: string): void;
  /** Leave at the next time the clock reads `hour`. */
  departAt(hour: number): void;
  sleepDay(): void;
}
/** Share of a house's total loot value that ever reached the hideout, 0-1. */
export const houseProgress = (h: GameContext['houses'][number], secured: readonly string[]) => h.loot.reduce((s, l) => s + (secured.includes(l.id) ? ITEMS[l.item].value : 0), 0) / lootValue(h);
export const scoreDone = (h: GameContext['houses'][number], secured: readonly string[]) => SCORES[h.id].map((item) => ({ item, done: h.loot.some((l) => l.item === item && secured.includes(l.id)) }));
export const houseDone = (h: GameContext['houses'][number], secured: readonly string[]) => scoreDone(h, secured).every((x) => x.done) && houseProgress(h, secured) >= SHARE[h.id];
/** How far a house is from completed, 0-1: half for the score items, half for the share of its value. */
export const completion = (h: GameContext['houses'][number], secured: readonly string[]) => { const k = scoreDone(h, secured); return (k.filter((x) => x.done).length / k.length + Math.min(1, houseProgress(h, secured) / SHARE[h.id])) / 2; };
/** Absolute minute at which the clock next reads `hour`. */
export const nextHour = (time: number, hour: number) => { const t = Math.floor(time / 1440) * 1440 + hour * 60; return t <= time ? t + 1440 : t; };

export function createEconomy(ctx: GameContext): Economy {
  const { state: s, bus } = ctx;
  const finished = () => new Set(ctx.houses.filter((h) => s.houses[h.id].completed).map((h) => h.id));
  let summary: RunSummary | null = null, heistsBefore = s.stats.heists, doneBefore = finished(), endingDue = false, startedAt = s.time, stolenBefore = s.stats.itemsStolen, sinceSave = 0, seq = 0;
  const seen = new Set<HouseId>(), alarm = new Set<HouseId>(), forced = new Set<HouseId>(), takenHour = new Map<string, number>();

  bus.on('alarmTripped', (e) => { alarm.add(e.houseId); });
  bus.on('playerSpotted', (e) => { const h = e.houseId ?? ctx.world.houseIdOf(s.player.x, s.player.z); if (h) seen.add(h); });
  bus.on('openingChanged', (e) => { if (e.by === 'player' && e.how === 'break') forced.add(e.opening.houseId); });
  bus.on('noise', (e) => { if (e.byPlayer && (e.kind === 'crowbar' || e.kind === 'glass')) { const h = ctx.world.houseIdOf(e.x, e.z); if (h) forced.add(h); } });
  bus.on('lootTaken', (e) => { takenHour.set(e.loot.id, hourOf(s.time)); });
  bus.on('playerCaught', (e) => bust(e.by));

  const commit = () => { save(s); bus.emit('saved', {}); };
  const setMode = (mode: typeof s.mode) => { s.mode = mode; bus.emit('modeChanged', { mode }); };
  const beginRun = () => {
    seen.clear(); alarm.clear(); forced.clear(); takenHour.clear();
    restock(s); resetRun(s);
    startedAt = s.time; stolenBefore = s.stats.itemsStolen; heistsBefore = s.stats.heists; doneBefore = finished();
    ctx.ai.reset(); ctx.heist.reset();
    setMode('playing');
  };
  const carried = () => [...s.backpack, ...(s.carry ? [s.carry] : []), ...Object.values(s.vehicles).flatMap((v) => v.trunk)];
  /** Everything on the player or in a vehicle, and the sports car itself when it is being driven. */
  const haul = () => {
    const all = carried();
    if (s.player.vehicle === 'sports' && !all.some((i) => i.item === 'sports_car')) all.push({ uid: `sports-${s.time.toFixed(0)}`, item: 'sports_car', lootId: 'sports_car', houseId: 'h106' });
    // Driven out rather than carried, so it has no loot spot; give it one id everywhere.
    for (const i of all) if (i.item === 'sports_car') i.lootId ??= 'sports_car';
    return all;
  };
  const clearHands = () => { s.backpack = []; s.carry = null; s.dropped = []; for (const v of Object.values(s.vehicles)) v.trunk = []; };
  const report = (items: HeldItem[], outcome: RunSummary['outcome']): RunSummary => ({
    outcome, items, cashFound: 0, worth: 0, fine: 0, minutes: Math.max(0, s.time - startedAt), houses: [...new Set(items.flatMap((i) => (i.houseId ? [i.houseId] : [])))],
    seen: seen.size > 0, alarm: alarm.size > 0, forced: forced.size > 0, completed: [], caughtBy: '',
  });

  function bust(by: string) {
    if (s.mode !== 'playing') return;
    const items = haul();
    summary = { ...report(items, 'busted'), fine: fineFor(s.cash, s.police.wanted), caughtBy: by };
    summary.worth = items.reduce((n, i) => n + ITEMS[i.item].value, 0);
    s.cash -= summary.fine;
    s.stats.arrests++;
    s.stats.itemsStolen = stolenBefore;
    returnToOwner(s, [...items, ...s.dropped.map((d) => d.item)]);
    clearHands();
    s.timeScale = 1;
    s.time = nextHour(s.time + 240, 9);
    setMode('busted');
    commit();
  }

  const economy: Economy = {
    gear: GEAR,
    get contracts() { const live = [...s.contractsActive.map(contractById).filter((c) => c?.order), ...dailyOrders(s)] as (typeof CONTRACTS)[number][]; return [...CONTRACTS, ...live.filter((c, i) => live.findIndex((o) => o.id === c.id) === i && !s.contractsDone.includes(c.id))]; },
    get stash() { return s.stash; },
    get summary() { return summary; },
    get endingDue() { return endingDue; },
    has: (g) => s.gear.includes(g),
    price: (i) => pawnPrice(i, s.time, pawnCap(s)),

    buy(id) {
      const g = gearById[id];
      if (!g || s.gear.includes(id) || s.cash < g.price || (g.requires && !s.gear.includes(g.requires))) { ctx.audio.play('deny'); return false; }
      s.cash -= g.price; s.gear.push(id);
      if (g.tool && !s.hotbar.includes(g.tool)) { const free = s.hotbar.indexOf(null); if (free >= 0) assignSlot(s.hotbar, free, g.tool); }
      ctx.audio.play('cash');
      bus.emit('gearBought', { gear: g });
      return true;
    },
    sell(uids) {
      const items = s.stash.filter((i) => uids.includes(i.uid));
      if (!items.length) return 0;
      const total = items.reduce((n, i) => n + pawnPrice(i, s.time, pawnCap(s)), 0);
      s.stash = s.stash.filter((i) => !uids.includes(i.uid));
      s.cash += total; s.totalEarned += total;
      ctx.audio.play('cash');
      bus.emit('sold', { items, total });
      return total;
    },
    acceptContract(id) {
      const c = contractById(id);
      if (!c || !unlocked(s, c) || s.contractsActive.includes(id) || s.contractsDone.includes(id) || s.contractsActive.length >= MAX_ACTIVE) { ctx.audio.play('deny'); return false; }
      s.contractsActive.push(id);
      ctx.audio.play('contract');
      commit();
      return true;
    },
    dropContract(id) { s.contractsActive = s.contractsActive.filter((c) => c !== id); commit(); },
    deliverContract(id) {
      const c = contractById(id);
      if (!c || !s.contractsActive.includes(id)) return false;
      const m = matchContract(c, s.stash);
      if (!m.ready) { ctx.audio.play('deny'); return false; }
      const used = new Set(m.wants.map((w) => w.held!.uid));
      s.stash = s.stash.filter((i) => !used.has(i.uid));
      s.cash += c.payout; s.totalEarned += c.payout;
      s.contractsActive = s.contractsActive.filter((a) => a !== id);
      s.contractsDone.push(id);
      ctx.audio.play('cash'); ctx.audio.play('contract');
      bus.emit('contractDone', { contract: c });
      return true;
    },

    enterHideout(hot) {
      if (s.mode !== 'playing') return;
      const items = haul(), sum = report(items, hot ? 'hot' : items.length ? 'clean' : 'empty'), run = Math.floor(s.time) * 8 + (++seq % 8);
      returnToOwner(s, s.dropped.map((d) => d.item));
      for (const i of items) {
        const h = i.houseId, def = ITEMS[i.item];
        i.run = { id: run, hour: takenHour.get(i.lootId ?? '') ?? hourOf(s.time), hot, alarm: !!h && (alarm.has(h) || s.houses[h].alarmTripped), seen: !!h && (seen.has(h) || s.houses[h].seenThisRun), forced: !!h && forced.has(h) } satisfies RunStamp;
        if (h && i.lootId) {
          const st = s.houses[h];
          if (!st.lootTaken.includes(i.lootId)) st.lootTaken.push(i.lootId);
          if (!st.secured.includes(i.lootId)) st.secured.push(i.lootId);
          st.takenAt[i.lootId] = s.time;
        }
        if (def.category === 'cash') sum.cashFound += def.value; else { s.stash.push(i); sum.worth += pawnPrice(i, s.time, pawnCap(s)); }
      }
      s.cash += sum.cashFound; s.totalEarned += sum.cashFound;
      clearHands();
      for (const h of ctx.houses) {
        // Decided here alone: a house is complete once its score items and enough of the rest have reached the hideout.
        const st = s.houses[h.id], before = doneBefore.has(h.id);
        st.completed = before || houseDone(h, st.secured);
        if (st.completed && !before) { sum.completed.push(h.id); if (s.target === h.id) s.target = null; }
      }
      if (s.houses.h106.completed && !s.ending) endingDue = true;
      s.stats.heists = heistsBefore + (items.length ? 1 : 0);
      s.stats.itemsStolen = stolenBefore + items.length;
      s.stats.bestHaul = Math.max(s.stats.bestHaul, sum.cashFound + items.reduce((n, i) => n + (ITEMS[i.item].category === 'cash' ? 0 : ITEMS[i.item].value), 0));
      summary = sum;
      s.timeScale = 1; s.time += 35;
      s.police = { phase: 'none', timer: 0, wanted: 0, houseId: null, reason: '', lastKnown: null, roadblock: false };
      bus.emit('escaped', { hot });
      setMode('hideout');
      commit();
    },
    leaveHideout() { if (s.mode === 'hideout') { summary = null; beginRun(); commit(); } },
    departAt(hour) { if (s.mode !== 'hideout') return; s.time = nextHour(s.time, hour); economy.leaveHideout(); },
    sleepDay() { s.time += 1440; restock(s); commit(); },
    release() { if (s.mode === 'busted') { setMode('hideout'); commit(); } },
    finishEnding() { endingDue = false; s.ending = true; commit(); },

    newGame() { resetGame(s); summary = null; endingDue = false; beginRun(); commit(); },
    continueGame() {
      summary = null;
      // Quitting to the title mid-run leaves the goods in hand; the save already counts them as still in the house.
      returnToOwner(s, [...carried(), ...s.dropped.map((d) => d.item)]);
      clearHands();
      if (s.houses.h106.completed && !s.ending) endingDue = true;
      setMode('hideout');
    },
    update(dt) {
      if (s.mode !== 'playing') return;
      if ((sinceSave += dt) > 45) { sinceSave = 0; commit(); }
    },
  };
  return economy;
}
