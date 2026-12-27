import { describe, expect, it } from 'vitest';
import type { GameContext } from '../src/core/context';
import { EventBus } from '../src/core/events';
import { freshState } from '../src/core/state';
import type { HouseId } from '../src/core/types';
import { WorldModel } from '../src/core/world';
import { HOUSES, houseById } from '../src/data/compile';
import { createEconomy } from '../src/economy';
import { guide, hotText, objective, targetHouse } from '../src/ui/logic';

Object.assign(globalThis, { localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
const ORDER: HouseId[] = ['h101', 'h102', 'h103', 'h104', 'h105', 'h106'];

function setup() {
  const state = freshState(), world = new WorldModel(HOUSES);
  const pack = { slots: 0, maxSlots: 8, weight: 0, maxWeight: 12 };
  const ctx = { state, bus: new EventBus(), world, houses: HOUSES, audio: { play() {} }, ai: { reset() {} }, heist: { reset() {}, pack, trunkCapacity: () => 6 } } as unknown as GameContext;
  const eco = createEconomy(ctx); eco.newGame();
  const street = () => { state.mode = 'playing'; state.player.x = 80; state.player.z = 0; state.player.vehicle = null; };
  const empty = (id: HouseId) => {
    for (const l of houseById[id].loot) { l.taken = true; state.houses[id].lootTaken.push(l.id); state.backpack.push({ uid: l.id, item: l.item, lootId: l.id, houseId: id }); }
    eco.enterHideout(false); street();
  };
  street();
  return { ctx, state, pack, empty };
}

describe('guidance', () => {
  it('leads from 101 to 106 in order, with a text and a direction for each house', () => {
    const { ctx, state, empty } = setup();
    for (const id of ORDER) {
      expect(targetHouse(state)).toBe(id);
      expect(objective(ctx).text).toContain(houseById[id].number);
      expect(guide(ctx)?.label).toContain(houseById[id].number);
      empty(id);
      expect(state.houses[id].completed, id).toBe(true);
    }
    expect(targetHouse(state)).toBeNull();
  });
  it('moves on from a marked house once it is completed', () => {
    const { state, empty } = setup();
    state.target = 'h101'; empty('h101');
    expect(targetHouse(state)).toBe('h102');
  });
  it('talks about the same house in the text and the arrow', () => {
    const { ctx, state, empty } = setup(), at = (id: HouseId) => { state.player.x = houseById[id].center.x; state.player.z = houseById[id].center.z; };
    at('h101'); state.target = 'h103';
    expect(objective(ctx).text).toContain('103');
    expect(guide(ctx)?.label).toContain('103');
    state.target = null; at('h102');
    expect(objective(ctx).text).toContain('102');
    expect(guide(ctx)).toBeNull();
    empty('h101'); at('h101');
    expect(objective(ctx).text).toContain('102');
    expect(guide(ctx)?.label).toContain('102');
  });
  it('keeps pointing at a contract house while the stashed goods would be refused', () => {
    const { state } = setup(), run = { id: 1, alarm: false, seen: false, hot: false, forced: true, hour: 23 };
    state.contractsActive = ['nightshift'];
    state.stash = (['usb_drive', 'laptop'] as const).map((item) => ({ uid: item, item, lootId: null, houseId: 'h102', run }));
    expect(targetHouse(state)).toBe('h102');
    for (const i of state.stash) i.run = { ...run, forced: false };
    expect(targetHouse(state)).toBe('h101');
  });
  it('goes home to deliver only when the haul holds something a contract needs', () => {
    const { ctx, state } = setup(), run = { id: 1, alarm: false, seen: false, hot: false, forced: false, hour: 23 };
    const goods = (['usb_drive', 'laptop'] as const).map((item) => ({ uid: item, item, lootId: null, houseId: 'h102' as const }));
    state.contractsActive = ['nightshift'];
    state.backpack = goods;
    expect(objective(ctx).text).toContain('to deliver');
    expect(guide(ctx)?.label).toBe('Van');
    state.stash = goods.map((i) => ({ ...i, run }));
    state.backpack = [{ uid: 'x', item: 'watch_vintage', lootId: null, houseId: 'h101' }];
    expect(objective(ctx).text).not.toContain('to deliver');
    state.player.x = state.vehicles.van.x - 20;
    expect(guide(ctx)?.label).toContain('101');
  });
  it('sends a full load to the van, then to the gate', () => {
    const { ctx, state, pack } = setup();
    pack.slots = 8;
    expect(objective(ctx).text).toContain('east gate');
    expect(guide(ctx)?.label).toBe('Van');
    state.player.vehicle = 'van';
    expect(guide(ctx)?.label).toBe('Exit gate');
  });
});

describe('run summary', () => {
  it('only calls goods hot when there are goods to sell', () => {
    const cash = { uid: 'a', item: 'cash_stack', lootId: null, houseId: 'h101' } as const;
    expect(hotText([])).not.toContain('hot');
    expect(hotText([cash])).not.toContain('hot');
    expect(hotText([cash, { ...cash, uid: 'b', item: 'laptop' }])).toContain('hot');
  });
  it('sends a thief with loot at the van home, unless another marked house or a contract still needs work', () => {
    const { ctx, state } = setup(), v = state.vehicles.van, p = state.player;
    p.x = v.x + 1.5; p.z = v.z;
    expect(objective(ctx).text).toContain('101');
    state.backpack = [{ uid: 'x', item: 'watch_vintage', lootId: null, houseId: 'h101' }];
    expect(objective(ctx).text).toContain('Get in the van');
    expect(guide(ctx)?.label).toBe('Van');
    p.vehicle = 'van';
    expect(objective(ctx).text).toBe('Drive home through the east gate');
    expect(guide(ctx)?.label).toBe('Exit gate');
    state.target = 'h101';
    expect(guide(ctx)?.label).toBe('Exit gate');
    state.target = 'h103';
    expect(guide(ctx)?.label).toContain('103');
    state.target = null; state.contractsActive = ['nightshift'];
    expect(guide(ctx)?.label).toContain('102');
    state.contractsActive = []; p.vehicle = null; p.x = v.x + 20;
    expect(objective(ctx).text).toContain('101');
    const c = houseById.h101.center;
    p.x = c.x; p.z = c.z; v.x = c.x + 3; v.z = c.z;
    expect(objective(ctx).text).toContain('Steal');
  });
});
