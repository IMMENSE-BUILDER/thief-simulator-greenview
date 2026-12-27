import type { GameContext } from '../core/context';
import { makeNoise } from '../core/noise';
import type { Action as Key } from '../core/input';
import type { HeistService, HeldItem, System } from '../core/types';
import { createActions, type Action } from './actions';
import { along, type ClimbPath } from './climb';
import { findTargets, type Found, type Target } from './finder';
import { createLoot } from './loot';
import { createRunner } from './minigames/shell';
import { COMPLETE_SHARE, haulValue, lootShare, NOISE, packLimits, packUse, trunkSlots } from './rules';
import { createTools, Glyph } from './tools';
import { createVehicles } from './vehicles';

const TAP = 0.24, SLOTS: Key[] = ['slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'slot6'];

/** Interactions, tools, minigames, loot, inventory and vehicles. */
export function createHeist(ctx: GameContext): HeistService & System {
  const { state, input, world, bus } = ctx;
  const loot = createLoot(ctx), runner = createRunner(ctx), vehicles = createVehicles(ctx, loot, leaveTown);
  let climb: { path: ClimbPath; t: number; how: 'window' | 'trellis'; step: number } | null = null;
  const actions = createActions(ctx, loot, runner, vehicles, {
    climb(path, how) { climb = { path, t: 0, how, step: 0 }; state.player.busy = true; state.player.flashlight = false; ctx.thief?.setPose('climb', 1); ctx.audio.play('climb', { x: state.player.x, z: state.player.z, level: state.player.level }); },
  });
  const tools = createTools(ctx, actions.activeTool), marker = new Glyph(ctx.scene, 0, 0xe9eef2), spot = { x: 0, y: 0, z: 0 };

  let found: Found | null = null, action: Action | null = null, prompt: HeistService['prompt'] = null, scan = 0, clock = 0;
  let press: { id: string; t: number; alt: boolean; tap: boolean; key: Key } | null = null, progress = 0;

  const build = (t: Target): Action | null => {
    switch (t.kind) {
      case 'loot': return actions.item(t.ref); case 'dropped': return actions.pickUp(t.ref); case 'opening': return actions.opening(t.ref); case 'furniture': return actions.furniture(t.ref);
      case 'breaker': return actions.breaker(t.ref); case 'alarm': return actions.alarm(t.ref); case 'climb': return actions.trellis(t.ref, t.up); case 'cab': return actions.cab(t.ref); case 'trunk': return actions.trunk(t.ref);
    }
  };
  const usable = (t: Target) => build(t) !== null;
  const setPrompt = () => {
    if (!action) { prompt = null; return; }
    const label = action.alt && !action.blocked ? `${action.label}, hold to ${action.alt.label}` : action.label;
    if (!prompt || prompt.label !== label || prompt.blocked !== action.blocked || prompt.hold !== action.hold) prompt = { label, hold: action.hold, blocked: action.blocked };
  };
  const look = () => {
    const p = state.player; scan = 0.05;
    if (p.vehicle) { found = null; action = actions.exitVehicle(); }
    else if (p.hiddenIn) { found = null; action = actions.leaveHiding(); }
    else { found = findTargets(ctx, loot, usable); action = found ? build(found.target) : null; }
    loot.setFocus(found?.target.kind === 'loot' || found?.target.kind === 'dropped' ? found.target.kind : null, found?.id ?? null); setPrompt();
  };
  const idle = () => { found = null; action = null; prompt = null; loot.setFocus(null, null); marker.hide(); };
  const endHold = () => { if (press && !press.tap) state.player.busy = false; press = null; progress = 0; };
  const startHold = (key: Key) => { press = { id: found?.id ?? 'self', t: 0, alt: false, tap: false, key }; state.player.busy = true; ctx.thief?.setPose('pick', 0); };
  const refuse = (why: string) => { ctx.audio.play(why.startsWith('Locked') || why.startsWith('High') ? 'door_locked' : 'deny'); ctx.ui.toast(why, 'warn'); };

  const interact = (dt: number) => {
    const key = found?.id ?? 'self';
    if (press) {
      const a = action; if (!a || press.id !== key) { endHold(); return; }
      if (!input.down(press.key)) { const tap = press.tap; endHold(); if (tap) a.run(); look(); return; }
      press.t += dt;
      if (press.tap && press.t > TAP) { if (a.blocked && !a.alt) { endHold(); return; } press.tap = false; press.t = 0; press.alt = true; state.player.busy = true; ctx.thief?.setPose('pick', 0); }
      if (!press.tap) { const job = press.alt ? a.alt! : { hold: a.hold!, tick: a.tick, run: a.run }; if (!job) { endHold(); return; } job.tick?.(dt); progress = Math.min(1, press.t / job.hold); if (progress >= 1) { endHold(); job.run(); look(); } }
      return;
    }
    if (!action || !input.pressed('interact')) return;
    look(); if (!action) return;
    const a: Action = action;
    if (a.blocked && !a.alt) { refuse(a.blocked); return; }
    if (a.alt) { press = { id: found?.id ?? 'self', t: 0, alt: false, tap: true, key: 'interact' }; return; }
    if (a.hold) { startHold('interact'); return; }
    a.run(); if (!runner.kind && !climb) look();
  };
  // A blocked tap action with a hold alternative still explains itself.
  const runTapSafely = (a: Action): Action => (a.blocked && a.alt ? { ...a, blocked: a.blocked, run: () => refuse(a.blocked!) } : a);

  const stepClimb = (dt: number) => {
    const c = climb!, p = state.player; c.t = Math.min(1, c.t + dt / c.path.seconds); along(c.path, c.t, spot); p.x = spot.x; p.y = spot.y; p.z = spot.z; p.yaw = c.path.yaw; p.speed = 0;
    if (c.t > 0.5 && p.level !== c.path.level) p.level = c.path.level;
    ctx.thief?.setPose('climb', 1);
    const stage = c.how === 'trellis' ? Math.floor(c.t * 4) : 0; if (stage > c.step) { c.step = stage; ctx.audio.play('climb', { x: p.x, z: p.z, level: p.level, volume: 0.5 }); makeNoise(ctx, 'footstep', p.x, p.z, p.level, NOISE.climb * 0.6); }
    if (c.t >= 1) { climb = null; p.busy = false; p.level = c.path.level; p.y = p.level * 3; makeNoise(ctx, c.path.drop ? 'drop' : 'footstep', p.x, p.z, p.level, c.path.drop ? NOISE.dropDown : NOISE.climb * (p.crouch ? 0.7 : 1)); ctx.audio.play(c.path.drop ? 'drop_heavy' : 'climb', { x: p.x, z: p.z, level: p.level, volume: c.path.drop ? 0.6 : 0.35 }); }
  };

  function leaveTown(id: string) {
    const hot = state.police.phase === 'countdown' || state.police.phase === 'responding' || state.police.phase === 'searching', v = state.vehicles[id], haul: HeldItem[] = [...state.backpack, ...Object.values(state.vehicles).flatMap((q) => q.trunk)];
    let car: HeldItem | null = null;
    if (v.kind === 'sports') { car = { uid: `sports_car#${Math.round(state.time)}`, item: 'sports_car', lootId: null, houseId: 'h106' }; v.trunk.push(car); haul.push(car); if (!state.houses.h106.lootTaken.includes('sports_car')) state.houses.h106.lootTaken.push('sports_car'); state.stats.itemsStolen++; v.available = false; bus.emit('itemStored', { item: car, vehicle: id }); }
    if (haul.length) state.stats.heists++;
    state.stats.bestHaul = Math.max(state.stats.bestHaul, haulValue(haul));
    for (const h of ctx.houses) if (!state.houses[h.id].completed && lootShare(h.loot, state.houses[h.id].lootTaken) >= COMPLETE_SHARE) state.houses[h.id].completed = true;
    ctx.audio.loop('engine', 0, { key: id }); idle();
    ctx.economy.enterHideout(hot);
    // The car leaves on its own wheels rather than in a trunk, so make sure it reached the stash.
    if (car && state.mode !== 'playing' && !state.stash.some((i) => i.item === 'sports_car')) state.stash.push(car);
  }

  const cancelAll = () => { runner.abort(); if (climb) { climb = null; state.player.busy = false; } endHold(); tools.stopScope(); idle(); };
  bus.on('playerCaught', cancelAll);
  bus.on('modeChanged', ({ mode }) => { if (mode !== 'playing') cancelAll(); else loot.sync(); });

  const pack = { weight: 0, maxWeight: 12, slots: 0, maxSlots: 8 };
  return {
    get prompt() { return runner.kind || climb ? null : prompt; },
    get holdProgress() { return progress; },
    get minigame() { return runner.kind; },
    get pack() { const u = packUse(state.backpack), l = packLimits(state.gear); pack.weight = u.weight; pack.slots = u.slots; pack.maxWeight = l.maxWeight; pack.maxSlots = l.maxSlots; return pack; },
    trunkCapacity: (id) => (state.vehicles[id]?.kind === 'van' ? trunkSlots(state.gear) : 0),
    useTool: (slot) => { if (!runner.kind && !climb && !state.player.vehicle) tools.select(slot); },
    dropCarry: actions.drop,
    reset() { cancelAll(); actions.reset(); tools.reset(); vehicles.reset(); loot.sync(); climb = null; state.player.busy = false; input.captured = false; },
    update(dt) {
      const p = state.player; clock += dt; actions.tick(dt); vehicles.update(dt); if (state.mode !== 'playing') return;
      if (runner.kind) { runner.update(dt); marker.hide(); if (!runner.kind) { look(); } else ctx.thief?.setPose(p.crouch ? 'crouch' : 'pick', 0); }
      else if (climb) { idle(); stepClimb(dt); }
      else if (p.scoping) { idle(); if (input.pressed('use') || input.mouse.clicked) tools.stopScope(); else SLOTS.forEach((k, i) => { if (input.pressed(k)) tools.select(i); }); }
      else {
        if (!p.vehicle && !p.hiddenIn && vehicles.pushOut(p, 0.3)) { const m = world.move(p.x, p.z, p.level, 0, 0); p.x = m.x; p.z = m.z; ctx.thief?.group.position.set(p.x, p.y, p.z); }
        scan -= dt; if (scan <= 0) look();
        if (action) action = runTapSafely(action);
        interact(dt);
        if (!runner.kind && !climb && !p.busy) {
          if (input.pressed('drop')) actions.drop();
          if (!p.vehicle) { SLOTS.forEach((k, i) => { if (input.pressed(k)) tools.select(i); });
            // Hand tools act on whatever is in reach; gadgets act on their own.
            if ((input.pressed('use') || input.mouse.clicked) && !tools.use() && action && !press) { const a: Action = action; if (a.blocked) refuse(a.blocked); else if (a.hold && !a.alt && input.down('use')) startHold('use'); else if (!a.hold && !a.alt) { a.run(); if (!runner.kind && !climb) look(); } } }
        }
        if (found && action && !runner.kind && !climb) marker.show(ctx.view.camera, found.x, found.y, found.z, 26, clock, progress, action.blocked ? 0xf0c45c : 0xe9eef2); else marker.hide();
      }
      tools.update(dt); loot.update(dt);
    },
  };
}
