import type { GameContext } from './context';
import { makeNoise } from './noise';
import type { Character, Pose, SfxId, Surface, System } from './types';
import { ITEMS } from '../data/items';

/** Footstep carry distance in metres at walking pace. */
const STEP_NOISE: Record<Surface, number> = { grass: 1.6, carpet: 1.2, dirt: 2, concrete: 3, asphalt: 3, tile: 4.2, hardwood: 4.6, gravel: 7.5 };
const SPEED = { crouch: 1.35, walk: 2.6, sprint: 4.9 };

export function createPlayer(ctx: GameContext): System & { character: Character } {
  const { state, input, world, bus } = ctx;
  const character = ctx.createCharacter('thief');
  ctx.view.add(character.group, 0, null);
  let stride = 0, vx = 0, vz = 0, placed = '', lastY = 0;

  /** Slides a player who is pressing against a door jamb toward the middle of the open doorway. */
  const throughDoor = (wantX: number, wantZ: number, step: number) => {
    const p = state.player;
    for (const h of ctx.houses) {
      if (Math.abs(p.x - h.center.x) > 32 || Math.abs(p.z - h.center.z) > 32) continue;
      for (const o of h.openings) {
        if (o.level !== p.level || !(o.open || o.broken || o.kind === 'arch') || o.kind === 'window') continue;
        const alongX = o.axis === 'x', along = alongX ? p.x - o.x : p.z - o.z, across = alongX ? p.z - o.z : p.x - o.x, push = alongX ? wantZ : wantX;
        const slack = Math.max(0.05, o.width / 2 - 0.34);
        if (Math.abs(across) > 0.62 || Math.abs(along) > o.width / 2 + 0.2 || Math.abs(along) <= slack || Math.abs(push) < 0.3 || (across * push > 0 && Math.abs(across) > 0.4)) continue;
        const d = -Math.sign(along) * Math.min(step, Math.abs(along) - slack), m = world.move(p.x, p.z, p.level, alongX ? d : 0, alongX ? 0 : d);
        p.x = m.x; p.z = m.z; p.y = m.y; p.level = m.level; return;
      }
    }
  };

  const update = (dt: number) => {
    const p = state.player;
    p.noiseDb = Math.max(18, p.noiseDb - dt * 45);
    character.group.visible = state.mode === 'playing' && !p.vehicle && (!p.hiddenIn || world.furniture.get(p.hiddenIn)?.type === 'bush');
    if (state.mode !== 'playing') return;
    const free = !p.busy && !p.hiddenIn && !p.vehicle;
    if (free && input.pressed('crouch')) p.crouch = !p.crouch;
    if (!p.busy && !p.vehicle && input.pressed('flashlight') && ctx.economy.has('flashlight')) { p.flashlight = !p.flashlight; ctx.audio.play('flashlight'); }
    if (!p.busy && input.pressed('nightvision') && ctx.economy.has('nightvision')) { p.nightvision = !p.nightvision; ctx.audio.play('nightvision'); }

    let ix = 0, iz = 0;
    if (free) { ix = +input.down('right') - +input.down('left'); iz = +input.down('down') - +input.down('up'); }
    const len = Math.hypot(ix, iz), heavy = state.carry ? ITEMS[state.carry.item] : null;
    p.sprint = len > 0 && input.down('sprint') && !heavy && p.stamina > 0.02;
    if (p.sprint) p.crouch = false;
    p.stamina = Math.min(1, Math.max(0, p.stamina + (p.sprint ? -dt / 7 : dt / 9)));
    const pack = ctx.heist.pack, over = Math.max(0, pack.weight / pack.maxWeight - 0.75);
    let speed = p.crouch ? SPEED.crouch : p.sprint ? SPEED.sprint : SPEED.walk;
    if (heavy) speed *= Math.max(0.42, 0.8 - heavy.weight * 0.012);
    speed *= 1 - over * 0.5;
    const az = ctx.view.azimuth, k = len ? speed / len : 0;
    // Screen-up is away from the camera, which sits at the azimuth direction from the player.
    const tx = (ix * Math.cos(az) + iz * Math.sin(az)) * k, tz = (-ix * Math.sin(az) + iz * Math.cos(az)) * k;
    const ease = 1 - Math.exp(-dt * 14);
    vx += (tx - vx) * ease; vz += (tz - vz) * ease;
    if (!free) { vx = 0; vz = 0; }
    if (free) {
      const x0 = p.x, z0 = p.z, step = Math.hypot(vx, vz) * dt, m = world.move(x0, z0, p.level, vx * dt, vz * dt);
      p.x = m.x; p.z = m.z; p.y = m.y; p.level = m.level;
      if (len && Math.hypot(p.x - x0, p.z - z0) < step * 0.8) throughDoor(tx, tz, step * 0.8);
      const moved = Math.hypot(p.x - x0, p.z - z0);
      p.speed = dt > 0 ? moved / dt : 0;
      if (len) { let d = Math.atan2(tx, tz) - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * (1 - Math.exp(-dt * 12)); }
      stride += moved;
      if (stride > (p.sprint ? 1.25 : p.crouch ? 0.6 : 0.8)) {
        stride = 0;
        const surf = world.surfaceAt(p.x, p.z, p.level);
        let r = STEP_NOISE[surf] * (p.crouch ? 0.4 : p.sprint ? 2.1 : 1) * (heavy ? 1.35 : 1) * (1 + over);
        if (ctx.economy.has('sneakers')) r *= 0.6;
        makeNoise(ctx, 'footstep', p.x, p.z, p.level, r);
        ctx.audio.play(`step_${surf}` as SfxId, { x: p.x, z: p.z, level: p.level, volume: p.crouch ? 0.25 : p.sprint ? 0.9 : 0.5, rate: 0.92 + Math.random() * 0.16 });
      }
    } else if (!p.vehicle) p.speed = 0;

    const climbing = p.busy && Math.abs(p.y - lastY) > dt * 0.4;
    lastY = p.y;
    const pose: Pose = climbing ? 'climb' : p.busy ? (p.crouch ? 'crouch' : 'pick') : heavy ? 'carry' : p.crouch ? (p.speed > 0.2 ? 'crouchwalk' : 'crouch') : p.sprint && p.speed > 1 ? 'run' : p.speed > 0.2 ? 'walk' : p.flashlight ? 'aim_light' : 'idle';
    if (!p.busy || climbing) character.setPose(pose, p.speed);
    character.setTorch?.(p.flashlight && !p.hiddenIn);
    character.setGround?.(p.level === 0 && !p.busy && world.stairT(p.x + Math.sin(p.yaw) * 0.4, p.z + Math.cos(p.yaw) * 0.4) || (p.y > 0.02 && p.y < 2.98) ? world.tread : null);
    character.group.position.set(p.x, p.y, p.z);
    character.group.rotation.y = p.yaw;
    character.update(dt);
    const house = world.houseAt(p.x, p.z, p.level)?.id ?? null, key = `${house}/${p.level}`;
    if (key !== placed) { placed = key; ctx.view.setLevel(character.group, p.level, house); }
  };
  bus.on('playerCaught', () => { vx = 0; vz = 0; });
  return { update, character };
}
