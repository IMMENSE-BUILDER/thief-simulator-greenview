import * as THREE from 'three';
import type { GameContext } from '../core/context';
import { makeNoise } from '../core/noise';
import type { AlarmDef, BreakerDef, Climb, Furniture, HeldItem, HouseId, Level, Loot, Opening, SfxId, ToolId } from '../core/types';
import { houseById } from '../data/compile';
import { ITEMS } from '../data/items';
import { windowPath, type ClimbPath } from './climb';
import type { LootView } from './loot';
import { GlassCutGame } from './minigames/glasscut';
import { HackGame } from './minigames/hack';
import { LockpickGame, type Fx } from './minigames/lockpick';
import { SafeGame } from './minigames/safe';
import type { Runner } from './minigames/shell';
import { variantOf } from './props/items';
import { BREAKER_SECONDS, containerVerdict, dropNoise, METHODS, NOISE, openingVerdict, packBlocked, trunkSlots, trunkUse, type Kit } from './rules';
import type { Vehicles } from './vehicles';

export interface Action { label: string; blocked?: string; /** Seconds of holding E. */ hold?: number; /** Called while holding, for sounds. */ tick?: (dt: number) => void; run(): void; /** Second action on a longer press. */ alt?: { label: string; hold: number; tick?: (dt: number) => void; run(): void } }
export interface Runtime { climb(path: ClimbPath, how: 'window' | 'trellis'): void }
const LOCKOUT = { pick: 4, hack: 10, safe: 25 } as const;
const HOLE_IN = { bed_double: 'Hide under the bed', bed_single: 'Hide under the bed', wardrobe: 'Hide in the wardrobe', closet: 'Hide in the closet', dumpster: 'Hide behind the dumpster', trash_bins: 'Hide behind the bins', bush: 'Hide in the bush' } as Partial<Record<Furniture['type'], string>>;
const NAMES: Partial<Record<Furniture['type'], string>> = { tv_stand: 'TV stand', filing_cabinet: 'filing cabinet', gaming_desk: 'desk', security_desk: 'desk', shelf_metal: 'shelves', server_rack: 'server rack', workbench: 'workbench', counter: 'kitchen drawers', sink: 'vanity', bookshelf: 'bookshelf' };
const nameOf = (f: Furniture) => NAMES[f.type] ?? f.type.replace(/_/g, ' ');

/** Everything the player can do to the world, built as prompts on demand. */
export function createActions(ctx: GameContext, loot: LootView, runner: Runner, vehicles: Vehicles, rt: Runtime) {
  const { state, world, bus, audio } = ctx, p = () => state.player, tmp = new THREE.Vector3();
  const lockouts = new Map<string, number>(), hackFails = new Map<HouseId, number>();
  let serial = 0, back: { x: number; z: number; yaw: number } | null = null, clock = 0, shuffle = 0;

  const activeTool = (): ToolId | null => (state.carry ? null : state.hotbar[state.activeSlot] ?? null);
  const hasKey = (item: 'keycard' | 'car_keys', house: HouseId) => state.backpack.some((i) => i.item === item && (item === 'car_keys' || i.houseId === house)) || houseById[house].loot.some((l) => l.item === item && state.houses[house].lootTaken.includes(l.id));
  const kit = (house: HouseId | null): Kit => ({ gear: state.gear, active: activeTool(), keycard: house !== null && hasKey('keycard', house), handsFull: state.carry !== null });
  const say = (text: string, tone: 'info' | 'good' | 'warn' | 'bad' = 'info') => ctx.ui.toast(text, tone);
  const soft = () => (p().crouch ? 0.5 : 1);
  const noise = (kind: Parameters<typeof makeNoise>[1], x: number, z: number, level: Level, r: number) => makeNoise(ctx, kind, x, z, level, r);
  const sfx = (id: SfxId, at?: { x: number; z: number; level?: Level }, volume?: number) => audio.play(id, { ...at, volume });
  const locked = (id: string) => { const t = lockouts.get(id); return t !== undefined && t > clock ? Math.ceil(t - clock) : 0; };
  const face = (x: number, z: number) => { p().yaw = Math.atan2(x - p().x, z - p().z); };
  const fx = (kind: 'pick_fail' | 'glass', x: number, z: number): Fx => ({ sound: (id, rate, volume) => audio.play(id, { rate, volume }), ping: (r) => noise(kind, x, z, p().level, r) });
  /** Same lock, same pins: failing does not reshuffle it within a run. */
  const seedOf = (id: string) => variantOf(id) + runSeed;
  let runSeed = 1;

  // ---------------------------------------------------------------- openings

  const label = (o: Opening) => ({ door: 'door', window: 'window', garage: 'garage door', vault: 'vault', gate: 'gate', glassdoor: 'glass door', arch: '' })[o.kind];
  const changed = (o: Opening, how: 'open' | 'close' | 'unlock' | 'break' | 'cut') => bus.emit('openingChanged', { opening: o, by: 'player', how });
  const openNoise = (o: Opening) => (o.kind === 'garage' ? NOISE.garage : (o.kind === 'vault' ? 4 : o.kind === 'gate' ? 4.5 : METHODS.free.noise) * soft());
  const setOpen = (o: Opening, open: boolean) => { o.open = open; sfx(o.kind === 'garage' ? 'garage_door' : open ? 'door_open' : 'door_close', o, soft()); noise('door', o.x, o.z, o.level, openNoise(o)); changed(o, open ? 'open' : 'close'); };
  const unlock = (o: Opening) => { o.locked = false; changed(o, 'unlock'); };
  const breakGlass = (o: Opening) => { o.broken = true; o.locked = false; sfx('glass_shatter', o); noise('glass', o.x, o.z, o.level, METHODS.smash.noise); ctx.view.shake(0.12); changed(o, 'break'); };
  const force = (o: Opening) => { o.broken = true; o.locked = false; o.open = true; sfx('crowbar', o); sfx('wood_crack', o); noise('crowbar', o.x, o.z, o.level, METHODS.force.noise); ctx.view.shake(0.18); changed(o, 'break'); };
  const roomSide = (o: Opening) => { const c = o.axis === 'x' ? p().z - o.z : p().x - o.x; return o.rooms[c < 0 ? 0 : 1]; };
  const isInside = (o: Opening) => {
    if (o.kind === 'gate') { const h = houseById[o.houseId], a = o.axis === 'x' ? h.center.z - o.z : h.center.x - o.x, b = o.axis === 'x' ? p().z - o.z : p().x - o.x; return a * b > 0; }
    const r = roomSide(o); return r !== null && world.rooms.get(r)?.kind !== 'balcony';
  };

  const pick = (o: Opening) => runner.start(new LockpickGame(o.lock.tier, state.gear.includes('lockpick_pro'), seedOf(o.id), fx('pick_fail', o.x, o.z), state.gear.includes('lockpick_pro') ? NOISE.pickFailPro : NOISE.pickFail), o.lock.tier, (r) => {
    if (r === 'success') { state.stats.locksPicked++; unlock(o); }
    if (r === 'fail') { lockouts.set(o.id, clock + LOCKOUT.pick); }
  });
  const cutOpening = (o: Opening) => runner.start(new GlassCutGame(o.lock.tier || 1, o.kind === 'window' ? 'Window' : 'Glass door', seedOf(o.id), fx('glass', o.x, o.z)), o.lock.tier || 1, (r) => {
    if (r === 'success') { o.broken = true; o.locked = false; noise('glass', o.x, o.z, o.level, METHODS.cut.noise); changed(o, 'cut'); }
    if (r === 'fail') breakGlass(o);
  });
  const hackOpening = (o: Opening) => { const tier = o.lock.tier, card = hasKey('keycard', o.houseId); runner.start(new HackGame(card ? Math.max(1, tier - 1) : tier, card ? 'Keypad, keycard inserted' : 'Keypad', seedOf(o.id), fx('pick_fail', o.x, o.z), NOISE.hackFail), card ? Math.max(1, tier - 1) : tier, (r) => { if (r === 'success') { state.stats.locksPicked++; unlock(o); } if (r === 'fail') hackFailed(o.id, o.houseId); }); };
  const hackFailed = (id: string, house: HouseId) => { lockouts.set(id, clock + LOCKOUT.hack); const n = (hackFails.get(house) ?? 0) + 1; hackFails.set(house, n); if (n >= 2 && houseById[house].alarm && !state.houses[house].alarmTripped) { hackFails.set(house, 0); ctx.ai.tripAlarm(house, 'Keypad tampering'); } };

  const opening = (o: Opening): Action | null => {
    const what = label(o), inside = isInside(o);
    if (o.kind === 'window') {
      if (o.open || o.broken) {
        const path = windowPath(world, o, p()), act: Action = { label: path?.drop ? 'Drop from the window' : 'Climb through', run: () => { if (path) rt.climb(path, 'window'); } };
        if (state.carry) act.blocked = 'Hands full'; else if (!path) act.blocked = 'No way through on the other side';
        if (o.open && !o.broken) act.alt = { label: 'close window', hold: 0.45, run: () => setOpen(o, false) };
        return act;
      }
    } else if (o.open) return o.broken ? null : { label: `Close ${what}`, run: () => setOpen(o, false) };
    else if (o.broken && o.kind === 'glassdoor') return null;
    const v = openingVerdict(o, inside, kit(o.houseId));
    if ('blocked' in v) return { label: `Open ${what}`, blocked: v.blocked, run() {} };
    const wait = locked(o.id); if (wait && (v.method === 'pick' || v.method === 'hack')) return { label: v.method === 'pick' ? `Pick ${what} lock` : 'Hack keypad', blocked: v.method === 'pick' ? `Clearing the jammed pick: ${wait} s` : `Keypad locked: ${wait} s`, run() {} };
    switch (v.method) {
      case 'free': return { label: `Open ${what}`, run: () => setOpen(o, true) };
      case 'latch': return { label: `Unlatch and open ${what}`, run: () => { sfx('door_locked', o, 0.6); unlock(o); setOpen(o, true); } };
      case 'keycard': return { label: 'Swipe keycard', run: () => { sfx('hack_done', o); unlock(o); setOpen(o, true); } };
      case 'pick': return { label: `Pick ${what} lock`, run: () => { face(o.x, o.z); pick(o); } };
      case 'hack': return { label: 'Hack keypad', run: () => { face(o.x, o.z); hackOpening(o); } };
      case 'cut': return { label: 'Cut the glass', run: () => { face(o.x, o.z); cutOpening(o); } };
      case 'smash': return { label: `Smash ${what} (very loud)`, run: () => { face(o.x, o.z); breakGlass(o); } };
      case 'force': return { label: `Force ${what} open (loud)`, hold: METHODS.force.hold, run: () => force(o) };
    }
  };

  // ---------------------------------------------------------------- containers and hiding

  const opened = (f: Furniture) => { f.opened = true; bus.emit('containerOpened', { furniture: f }); loot.sync(); };
  const contents = (f: Furniture) => houseById[f.houseId!].loot.filter((l) => l.container === f.id && !l.taken);
  const search = (f: Furniture) => { opened(f); sfx('drawer', f); const n = contents(f).length; if (!n) say('Nothing worth taking'); };
  const rummage = (f: Furniture) => (dt: number) => { shuffle -= dt; if (shuffle <= 0) { shuffle = 0.5; sfx('drawer', f, 0.5); noise('search', f.x, f.z, f.level, NOISE.search * soft()); } };
  const searchSeconds = (f: Furniture) => 0.9 + f.spec.w * 0.35;

  const container = (f: Furniture): Action | null => {
    if (!f.spec.container || f.opened) return null;
    const v = containerVerdict(f, kit(f.houseId)), title = f.type === 'wall_safe' ? 'Crack wall safe' : f.type === 'floor_safe' ? 'Crack safe' : f.spec.container === 'glass' ? 'Open display case' : f.spec.container === 'crate' ? 'Pry crate open' : `Search ${nameOf(f)}`;
    if ('blocked' in v) return { label: title, blocked: v.blocked, run() {} };
    switch (v.method) {
      case 'search': return { label: title, hold: searchSeconds(f), tick: rummage(f), run: () => search(f) };
      case 'pry': return { label: `${title} (loud)`, hold: 0.8, run: () => { sfx('crowbar', f); sfx('wood_crack', f); noise('crowbar', f.x, f.z, f.level, NOISE.crate); opened(f); } };
      case 'smash': return { label: 'Smash the glass (very loud)', run: () => { face(f.x, f.z); sfx('glass_shatter', f); noise('glass', f.x, f.z, f.level, METHODS.smash.noise * 0.85); opened(f); } };
      case 'cut': return { label: 'Cut the glass', run: () => { face(f.x, f.z); runner.start(new GlassCutGame(f.tier || 1, 'Display case', seedOf(f.id), fx('glass', f.x, f.z)), f.tier || 1, (r) => { if (r === 'cancel') return; if (r === 'fail') { sfx('glass_shatter', f); noise('glass', f.x, f.z, f.level, METHODS.smash.noise * 0.85); } opened(f); }); } };
      case 'dial': { const wait = locked(f.id); if (wait) return { label: title, blocked: `Relocker resetting: ${wait} s`, run() {} };
        return { label: title, run: () => { face(f.x, f.z); runner.start(new SafeGame(f.tier || 1, state.gear.includes('stethoscope'), seedOf(f.id), fx('pick_fail', f.x, f.z), NOISE.safeFail), f.tier || 1, (r) => { if (r === 'success') { state.stats.safesCracked++; noise('door', f.x, f.z, f.level, NOISE.safeOpen); opened(f); } if (r === 'fail') lockouts.set(f.id, clock + LOCKOUT.safe); }); } }; }
    }
  };
  const hide = (f: Furniture): Action => ({ label: HOLE_IN[f.type] ?? 'Hide', blocked: state.carry ? 'Hands full' : undefined, run: () => {
    const q = p(); back = { x: q.x, z: q.z, yaw: q.yaw }; q.hiddenIn = f.id; q.flashlight = false; q.speed = 0; q.crouch = true;
    if (f.spec.hide === 'behind' && f.type !== 'bush') { const dx = f.x - q.x, dz = f.z - q.z, d = Math.hypot(dx, dz) || 1; q.yaw = Math.atan2(dx / d, dz / d); } else { q.x = f.x; q.z = f.z; }
    sfx('hide', f); noise('door', f.x, f.z, f.level, 1.4);
  } });
  const leaveHiding = (): Action => { const f = world.furniture.get(p().hiddenIn!); return { label: 'Leave hiding place', run: () => { const q = p(); q.hiddenIn = null; if (back && f && Math.hypot(back.x - f.x, back.z - f.z) < 3) { q.x = back.x; q.z = back.z; q.yaw = back.yaw + Math.PI; } back = null; sfx('hide', q); } }; };
  const furniture = (f: Furniture): Action | null => {
    const c = container(f), h = f.spec.hide ? hide(f) : null;
    if (c && h) return { ...h, alt: { label: c.label.toLowerCase(), hold: c.hold ?? 0.6, tick: c.tick, run: () => { if (c.blocked) say(c.blocked, 'warn'); else c.run(); } } };
    return c ?? h;
  };

  // ---------------------------------------------------------------- loot

  const held = (l: Loot): HeldItem => ({ uid: `${l.id}@${Math.round(state.time)}#${++serial}`, item: l.item, lootId: l.id, houseId: l.houseId });
  const take = (l: Loot) => {
    loot.lift(l);
    const it = held(l), d = ITEMS[l.item], frame = loot.frameOf(l);
    l.taken = true; if (!state.houses[l.houseId].lootTaken.includes(l.id)) state.houses[l.houseId].lootTaken.push(l.id);
    if (d.heavy) { state.carry = it; p().sprint = false; p().flashlight = false; } else state.backpack.push(it);
    if (frame && !frame.moved) frame.moved = true;
    sfx(d.heavy ? 'pickup_heavy' : 'pickup', l); if (d.heavy) noise('search', l.x, l.z, l.level, 2.6 * soft());
    loot.sync(); bus.emit('lootTaken', { loot: l });
  };
  const item = (l: Loot): Action => {
    const d = ITEMS[l.item], frame = loot.frameOf(l);
    if (frame && !frame.moved) return { label: `Swing ${d.name} aside`, run: () => { frame.moved = true; sfx('drawer', l, 0.6); noise('search', l.x, l.z, l.level, 1.6); } };
    const why = state.carry ? 'Hands full' : d.heavy ? null : packBlocked(state.backpack, l.item, state.gear);
    return { label: `Take ${d.name}${d.heavy ? ' (two hands)' : ''}`, blocked: why ?? undefined, run: () => take(l) };
  };
  const pickUp = (i: number): Action => { const d = state.dropped[i]; return { label: `Pick up ${ITEMS[d.item.item].name}`, blocked: state.carry ? 'Hands full' : undefined, run: () => { const k = state.dropped.indexOf(d); if (k < 0) return; state.dropped.splice(k, 1); state.carry = d.item; p().flashlight = false; sfx('pickup_heavy', d); noise('search', d.x, d.z, d.level, 2.6 * soft()); loot.sync(); } }; };
  const drop = () => {
    const c = state.carry, q = p(); if (!c || q.busy || q.vehicle) return;
    const r = Math.min(0.55, Math.max(0.3, ITEMS[c.item].size[0] / 2)), sin = Math.sin(q.yaw), cos = Math.cos(q.yaw); let x = q.x, z = q.z;
    for (const d of [0.95, 0.75, 0.55, 0.35]) { const a = q.x + sin * d, b = q.z + cos * d; if (!world.hits(a, b, q.level, r * 0.7) && world.see(q.x, q.z, 0.4, a, b, 0.4, q.level) && !world.stairT(a, b)) { x = a; z = b; break; } }
    state.carry = null; state.dropped.push({ item: c, x, z, level: q.level, yaw: q.yaw });
    const surf = world.surfaceAt(x, z, q.level), cushioned = surf === 'grass' || surf === 'carpet' || surf === 'dirt';
    sfx('drop_heavy', { x, z, level: q.level }, cushioned ? 0.6 : 1); noise('drop', x, z, q.level, dropNoise(ITEMS[c.item].weight, cushioned) * (q.crouch ? 0.6 : 1)); loot.sync();
  };

  // ---------------------------------------------------------------- security, trellis, vehicles

  const breaker = (b: BreakerDef): Action => {
    const left = state.houses[b.houseId].powerOff[b.power] ?? 0;
    if (left > 0) return { label: b.label, blocked: `Power is out for ${Math.ceil(left)} s`, run() {} };
    return { label: `Cut power: ${b.label}`, hold: 1.1, blocked: state.carry ? 'Hands full' : undefined, run: () => { state.houses[b.houseId].powerOff[b.power] = BREAKER_SECONDS; sfx('breaker', b); noise('breaker', b.x, b.z, 0, NOISE.breaker); bus.emit('powerChanged', { houseId: b.houseId, power: b.power, on: false }); } };
  };
  const alarm = (a: AlarmDef): Action | null => {
    const h = state.houses[a.houseId]; if (h.alarmTripped || (!h.alarmArmed && h.entryDelay === null)) return null;
    const title = h.entryDelay !== null ? `Disarm alarm (${Math.ceil(h.entryDelay)} s)` : 'Disarm alarm', disarm = () => { h.alarmArmed = false; h.entryDelay = null; hackFails.set(a.houseId, 0); bus.emit('alarmDisarmed', { houseId: a.houseId }); };
    if (state.carry) return { label: title, blocked: 'Hands full', run() {} };
    if (a.tier <= 2 && hasKey('keycard', a.houseId)) return { label: `${title} with keycard`, hold: 0.5, run: () => { sfx('hack_done', a); disarm(); } };
    if (!state.gear.includes('hackdevice')) return { label: title, blocked: a.tier <= 2 ? 'Needs a hacking device or this house’s keycard' : 'Needs hacking device', run() {} };
    const wait = locked(a.id); if (wait) return { label: title, blocked: `Keypad locked: ${wait} s`, run() {} };
    return { label: title, run: () => { face(a.x, a.z); runner.start(new HackGame(a.tier, 'Alarm panel', seedOf(a.id), fx('pick_fail', a.x, a.z), NOISE.hackFail), a.tier, (r) => { if (r === 'success') disarm(); if (r === 'fail') hackFailed(a.id, a.houseId); }); } };
  };
  const trellis = (c: Climb, up: boolean): Action => ({ label: up ? 'Climb the trellis' : 'Climb down the trellis', blocked: state.carry ? 'Hands full' : undefined, run: () => {
    const q = p(), a = up ? c.bottom : c.top, b = up ? c.top : c.bottom, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1, lo = up ? a : b, hi = up ? b : a, sx = (up ? dx : -dx) / d, sz = (up ? dz : -dz) / d, foot = { x: lo.x + sx * 0.18, z: lo.z + sz * 0.18 };
    const rail = { x: hi.x - sx * 0.45, y: 4.1, z: hi.z - sz * 0.45 }, pts = [{ x: q.x, y: q.y, z: q.z }, { ...foot, y: 0 }, { ...foot, y: 1.4 }, { ...foot, y: 2.8 }, { ...foot, y: 3.7 }, rail, { x: hi.x, y: 3, z: hi.z }];
    if (!up) { pts.reverse(); pts[0] = { x: q.x, y: q.y, z: q.z }; pts[pts.length - 1] = { x: lo.x, y: 0, z: lo.z }; }
    rt.climb({ points: pts, level: b.level, seconds: 2.4, yaw: Math.atan2(sx, sz), drop: false }, 'trellis');
  } });
  const cab = (id: string): Action => {
    const v = state.vehicles[id];
    if (v.kind === 'sports' && !hasKey('car_keys', 'h106')) return { label: 'Drive Rossa GT', blocked: 'Locked: find the car keys', run() {} };
    return { label: v.kind === 'van' ? 'Drive van' : 'Drive Rossa GT', blocked: state.carry ? (v.kind === 'van' ? 'Load what you carry first' : 'Hands full') : undefined, run: () => vehicles.enter(id) };
  };
  const trunk = (id: string): Action | null => {
    const v = state.vehicles[id]; if (v.kind !== 'van') return null;
    const cap = trunkSlots(state.gear), used = trunkUse(v.trunk), c = state.carry;
    if (!v.trunkOpen) return { label: 'Open van doors', run: () => vehicles.toggleTrunk(id) };
    const shut = { label: 'close doors', hold: 0.4, run: () => vehicles.toggleTrunk(id) };
    if (c) { const d = ITEMS[c.item]; return { label: `Load ${d.name}${d.slots > 1 ? ` (${d.slots} slots)` : ''}`, blocked: used + d.slots > cap ? `Van full (${used}/${cap} slots)` : undefined, alt: shut, run: () => { vehicles.loadFrom(c.uid, loot.carryPoint(tmp)); state.carry = null; v.trunk.push(c); const r = vehicles.rear(id); sfx('store', r); noise('drop', r.x, r.z, 0, 3 * soft()); bus.emit('itemStored', { item: c, vehicle: id }); } }; }
    if (state.backpack.some((i) => ITEMS[i.item].category !== 'key')) return { label: 'Empty backpack into the van', hold: 0.7, run: () => { const keep = state.backpack.filter((i) => ITEMS[i.item].category === 'key'), move = state.backpack.filter((i) => ITEMS[i.item].category !== 'key'); state.backpack = keep; v.trunk.push(...move); sfx('store', vehicles.rear(id)); for (const m of move) bus.emit('itemStored', { item: m, vehicle: id }); } };
    let last = -1; v.trunk.forEach((i, k) => { if (ITEMS[i.item].heavy) last = k; });
    if (last >= 0) return { label: `Take back ${ITEMS[v.trunk[last].item].name}`, alt: shut, run: () => { state.carry = v.trunk.splice(last, 1)[0]; p().flashlight = false; sfx('pickup_heavy', vehicles.rear(id)); } };
    return { label: 'Close van doors', run: () => vehicles.toggleTrunk(id) };
  };

  return {
    opening, furniture, item, pickUp, drop, breaker, alarm, trellis, cab, trunk, leaveHiding, hasKey, activeTool, say,
    exitVehicle: (): Action => ({ label: 'Get out', blocked: vehicles.speed > 1.6 ? 'Stop first' : undefined, run: () => { if (!vehicles.exit()) say('No room to open the door', 'warn'); } }),
    tick(dt: number) { clock += dt; },
    reset() { lockouts.clear(); hackFails.clear(); back = null; runSeed = Math.floor(Math.random() * 1e6); },
  };
}
export type Actions = ReturnType<typeof createActions>;
