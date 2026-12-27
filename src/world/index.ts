import * as THREE from 'three';
import type { BatchPart } from '../heist/loot';
import type { GameContext } from '../core/context';
import { STORY_H, type Furniture, type HouseId, type Level, type System, type ViewService } from '../core/types';
import { STREET_LIGHTS } from '../data/compile';
import { Blobs } from './blobs';
import { Builder, type Chunk } from './builder';
import { Cutaway, LOW_WALL, approach, houseHides } from './cutaway';
import { Foliage } from './foliage';
import { FOLIAGE_TYPES, buildFurniture, buildOverhead, type FurnitureParts } from './furniture';
import { buildHouse, type BuiltHouse } from './house';
import { LightRig } from './lighting';
import { createMaterials, makeUniforms } from './materials';
import { Post } from './post';
import { QUALITY } from './quality';
import { CameraRig } from './rig';
import { ShadowCache } from './shadows';
import { Sky } from './sky';
import { NO_CLIP, RoomTable, Slots } from './slots';
import { buildStreet } from './street';
import { Torch } from './torch';

interface Dynamic { holder: THREE.Group; level: Level; houseId: HouseId | null; /** Wall it hangs on, -1 for none, null until measured. */ wall: number | null }
const OPEN_RATE: Record<string, number> = { door: 2.6, window: 2.2, garage: 0.62, vault: 0.55, gate: 1.3, glassdoor: 1.9 };

export function createView(ctx: GameContext): ViewService & System & { render(): void } {
  const { scene, renderer, state, world, houses } = ctx;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  const slots = new Slots(), rooms = new RoomTable(), uniforms = makeUniforms(slots, rooms), lib = createMaterials(uniforms);
  for (const h of houses) for (const r of h.rooms) if (r.kind !== 'balcony') rooms.setRect(rooms.add(r.id), r.x0, r.z0, r.x1, r.z1);

  // ------------------------------------------------------------ build the neighbourhood
  const chunks = new Map<HouseId | 'street', Map<string, Chunk>>(), foliage = new Foliage(lib, slots), built: BuiltHouse[] = [], containers: FurnitureParts[] = [], upstairs: { slot: number; house: BuiltHouse }[] = [], stands: { house: BuiltHouse; level: Level; slots: number[]; nx: number; nz: number; full: number; low: number; y: number }[] = [];
  const wallBehind = (h: BuiltHouse, f: Furniture) => {
    const reach = f.spec.d / 2 + 0.12, bx = f.x - Math.sin(f.yaw) * reach, bz = f.z - Math.cos(f.yaw) * reach;
    return h.slots.walls.findIndex(({ wall: w }) => w.level === f.level && w.kind !== 'rail' && Math.abs((w.axis === 'x' ? bz : bx) - w.c) < 0.22 && (w.axis === 'x' ? bx : bz) >= w.a0 && (w.axis === 'x' ? bx : bz) <= w.a1);
  };
  for (const h of houses) {
    const b = new Builder(), bh = buildHouse(b, h, slots, rooms); built.push(bh);
    for (const f of h.furniture) {
      if (FOLIAGE_TYPES.has(f.type)) { foliage.furniture(f); continue; }
      b.chunk = f.roomId ? `in${f.level}` : 'yard';
      const tall = !!f.roomId && f.spec.y === undefined && f.spec.h >= 1.3 && f.type !== 'shower' && f.type !== 'floor_lamp', content = tall ? slots.alloc() : f.roomId ? bh.slots.level[f.level] : 0, wi = f.spec.y !== undefined || f.roomId ? wallBehind(bh, f) : -1;
      const follow = (level: Level, pivot?: [number, number, number], axis?: 0 | 1 | 2) => { const s = slots.alloc(pivot, axis); if (wi >= 0) bh.slots.followers.push({ slot: s, wall: wi, level }); return s; };
      const hung = f.spec.y !== undefined && wi >= 0; b.slot = hung ? follow(f.level) : content; b.room = rooms.of(f.roomId);
      const moving: number[] = [];
      const parts = buildFurniture(b, f, slots, (pivot, axis) => { const s = hung ? follow(f.level, pivot, axis) : slots.alloc(pivot, axis); if (!hung && f.roomId) moving.push(s); return s; }, f.level * STORY_H, f.roomId ? (p, k) => rooms.addAccent(rooms.of(f.roomId), p.x, p.y, p.z, k) : undefined);
      if (tall) stands.push({ house: bh, level: f.level, slots: [content, ...moving], nx: Math.sin(f.yaw), nz: Math.cos(f.yaw), full: f.level * STORY_H + f.spec.h + 0.35, low: f.level * STORY_H + Math.max(LOW_WALL, (f.spec.top ?? 0) + 0.02), y: f.level * STORY_H + f.spec.h + 0.35 });
      if (parts?.parts.length) containers.push(parts);
      // Drawers and doors of upstairs furniture disappear with their storey.
      if (f.level === 1 && !tall) for (const s of moving) upstairs.push({ slot: s, house: bh });
      if (wi >= 0 && (f.type === 'counter' || f.type === 'counter_sink' || f.type === 'stove') && f.spec.solid !== false) {
        const w = bh.slots.walls[wi].wall, along = w.axis === 'x' ? f.x : f.z, clear = !w.openings.some((o) => Math.abs((w.axis === 'x' ? o.x : o.z) - along) < (o.width + f.spec.w) / 2 - 0.05);
        if (clear) { b.slot = follow(f.level); buildOverhead(b, f, f.level * STORY_H); }
      }
      if (f.spec.solid !== false || f.type === 'floor_lamp' || f.type.endsWith('chair')) { b.slot = content; b.room = 0; b.use('decal-shadow', 0xffffff).at(f.x, f.level * STORY_H + 0.014, f.z, f.yaw, () => b.soft('box', 0, 0, 0, f.spec.w + 0.42, f.spec.d + 0.42)); }
    }
    foliage.mounts(bh.mounts);
    const made = b.build(lib, h.id); chunks.set(h.id, made); for (const c of made.values()) { scene.add(c.group); if (c.casters) scene.add(c.casters); }
  }
  const sb = new Builder(), street = buildStreet(sb, houses, slots, rooms, foliage);
  const sky = new Sky(scene, renderer), lights = new LightRig(scene, ctx.lights, houses, rooms, slots, uniforms), torch = new Torch(scene, world, uniforms);
  // Every outdoor lamp owns a painted pool of light that stands in for it when it has no light slot.
  const attach = (l: (typeof STREET_LIGHTS)[number], slot: number) => { const pool = slots.alloc(); sb.slot = pool; sb.room = 0; const c = new THREE.Color(l.color).multiplyScalar(l.kind === 'street' ? 0.34 : 0.26); sb.use('decal-light', c).soft('pool', l.x, 0.05, l.z, l.radius * 1.9, l.radius * 1.9); sb.slot = 0; lights.attach(l, slot, pool); };
  STREET_LIGHTS.forEach((l, i) => attach(l, street.lamps[i])); for (const h of built) for (const l of h.lamps) attach(l.light, l.slot);
  { const made = sb.build(lib, 'street'); chunks.set('street', made); for (const c of made.values()) { scene.add(c.group); if (c.casters) scene.add(c.casters); } }
  foliage.grass(world, houses, 5200); foliage.build(); scene.add(foliage.group);
  // Halos around bulbs, drawn as one batch of points facing the camera.
  const haloLights = [...STREET_LIGHTS, ...built.flatMap((h) => h.lamps.map((l) => l.light))], halo = makeHalos(haloLights, [...STREET_LIGHTS.map(() => 0), ...built.flatMap((h) => h.lamps.map((l) => l.slot))]); scene.add(halo.points);

  // ------------------------------------------------------------ runtime
  const cutaway = new Cutaway(slots, built.map((h) => h.slots), world.rooms), rig = new CameraRig(), post = new Post(renderer), dynamics = new Map<THREE.Object3D, Dynamic>(), byHouse = new Map(built.map((h) => [h.slots.house.id, h]));
  const openings = built.flatMap((h) => h.openings).map((p) => ({ ...p, seen: -1, state: '' })), how = new Map<string, 'break' | 'cut'>(), opened = containers.map((c) => ({ c, t: -1 }));
  ctx.bus.on('openingChanged', (e) => { if (e.how === 'break' || e.how === 'cut') how.set(e.opening.id, e.how); });
  const blobs = new Blobs(world), standing = () => (state.mode === 'playing' && !state.player.vehicle && !state.player.hiddenIn ? state.player : null); scene.add(blobs.mesh);
  const shadows = new ShadowCache(renderer, scene); shadows.keep(sky.sun, false); shadows.keep(lights.hero, true); let level = QUALITY[state.settings.quality], moved = 0;
  const applyQuality = () => {
    const q = (level = QUALITY[state.settings.quality]); shadows.resize(sky.sun, q.sun); shadows.resize(torch.light, q.torch); if (q.lamp) shadows.resize(lights.hero, q.lamp);
    lights.setLimits(q.lamps, q.points, q.lamp > 0); post.setQuality(q.samples, q.bloom); uniforms.uCoverage.value = q.samples ? 1 : 0; uniforms.uWet.value = q.wet;
  };
  applyQuality(); ctx.bus.on('settingsChanged', applyQuality);
  /** Skip what cannot be seen: rooms of shut houses unless someone is near enough to look in, and small parts when zoomed out. */
  const cull = (open: HouseId | null, x: number, z: number) => {
    const close = rig.zoom < level.fine; foliage.setGrass(level.grass && rig.zoom < 17);
    for (const [id, set] of chunks) {
      const h = id === 'street' ? null : byHouse.get(id)!, f = h?.slots.house.footprint, inside = !!h && (id === open || cutaway.sliceOf(h.slots.house.id) < h.slots.top || (hole > 0 && peeks(f!, x, z, 16)) || (rig.zoom < 15 && (peeks(f!, x, z, 12) || peeks(f!, centre.x, centre.z, 8))));
      for (const [name, c] of set) { const on = !name.startsWith('in') || inside; c.group.visible = on; if (c.casters) c.casters.visible = on; c.fine.visible = close; }
      if (h) h.seen = inside;
    }
  };
  let backdrop: Parameters<ViewService['setBackdrop']>[0] = null, hole = 0, nv = 0, W = 1, H = 1, lastX = NaN, lastZ = NaN, clock = 0, armT = 0;
  const resize = () => { W = innerWidth; H = innerHeight; renderer.setSize(W, H); post.resize(); if (backdrop?.camera instanceof THREE.PerspectiveCamera) { backdrop.camera.aspect = W / H; backdrop.camera.updateProjectionMatrix(); } };
  addEventListener('resize', resize); resize();
  scene.background = sky.haze;
  const centre = new THREE.Vector3(), box = new THREE.Box3(), mid = new THREE.Vector3(), subject = { x: 0, y: 0, z: 0, vx: 0, vz: 0, driving: false }, who = { x: 0, y: 0, z: 0, level: 0 as Level, room: null as string | null, flashlight: false, shown: true };

  /** Wall a dynamic object hangs on, so a painting leaves with its wall. */
  const measure = (obj: THREE.Object3D, d: Dynamic) => {
    d.wall = -1; const h = d.houseId ? byHouse.get(d.houseId) : null; if (!h) return;
    box.setFromObject(obj); if (box.isEmpty()) { d.wall = null; return; }
    if (box.min.y - d.level * STORY_H < 0.7) return; box.getCenter(mid); let best = 0.45;
    h.slots.walls.forEach(({ wall: w }, i) => { if (w.level !== d.level || w.kind === 'rail') return; const a = w.axis === 'x' ? mid.x : mid.z, q = Math.abs((w.axis === 'x' ? mid.z : mid.x) - w.c); if (a > w.a0 - 0.1 && a < w.a1 + 0.1 && q < best) { best = q; d.wall = i; } });
  };
  /** Wall a small thing at a point is fixed to, in one house or, for outside fixtures, in any. */
  const hangsOn = (x: number, y: number, z: number, level: Level, houseId: HouseId | null): { house: HouseId; wall: number } | null => {
    let best = 0.3, found: { house: HouseId; wall: number } | null = null; if (y - level * STORY_H < 0.7) return null;
    for (const h of built) if (!houseId || h.slots.house.id === houseId) h.slots.walls.forEach(({ wall: w }, i) => { if (w.level !== level || w.kind === 'rail') return; const a = w.axis === 'x' ? x : z, q = Math.abs((w.axis === 'x' ? z : x) - w.c); if (a > w.a0 - 0.1 && a < w.a1 + 0.1 && q < best) { best = q; found = { house: h.slots.house.id, wall: i }; } });
    return found;
  };
  const hangers = new WeakMap<object, { x: number; y: number; z: number; on: ReturnType<typeof hangsOn> }>(), hidden = new Set<object>();
  /** Whether a part has to change between shown and hidden with its wall: null when nothing changed. */
  const wallCut = (part: object, at: THREE.Vector3, level: Level, houseId: HouseId | null) => {
    let k = hangers.get(part); if (!k || k.x !== at.x || k.y !== at.y || k.z !== at.z) hangers.set(part, (k = { x: at.x, y: at.y, z: at.z, on: hangsOn(at.x, at.y, at.z, level, houseId) }));
    // A wall at full height, or cut only at its very top, keeps what is fixed near its upper edge.
    const off = !!k.on && Math.min(at.y + 0.1, level * STORY_H + STORY_H - 0.4) > Math.min(cutaway.wallClip(k.on.house, k.on.wall), cutaway.sliceOf(k.on.house)); if (off === hidden.has(part)) return null; if (off) hidden.add(part); else hidden.delete(part); return off;
  };
  /** Take a part off the camera's layer while its wall is cut away; owners keep using `visible` for their own purposes. */
  const hang = (part: THREE.Object3D, at: THREE.Vector3, level: Level, houseId: HouseId | null) => { const off = wallCut(part, at, level, houseId); if (off !== null) { if (off) part.layers.disable(0); else part.layers.enable(0); } };
  /** Loot that hangs on a wall; the rest stands on furniture and stays when a wall behind it is lowered. */
  const wallLoot = new Set(houses.flatMap((h) => h.loot.filter((l) => h.furniture.some((f) => f.spec.y !== undefined && f.level === l.level && Math.hypot(f.x - l.x, f.z - l.z) < 0.3)).map((l) => l.id)));
  const updateHangers = (obj: THREE.Object3D, d: Dynamic) => {
    if (obj.name.startsWith('loot ')) { if (d.holder.visible) for (const c of obj.children) for (const p of (c.userData.parts ?? []) as BatchPart[]) if (wallLoot.has(p.name)) { const off = wallCut(p, p.position, d.level, d.houseId); if (off !== null) p.cut(off); } return; }
    if (obj.position.y - d.level * STORY_H > 1.2) obj.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !m.transparent) hang(o, obj.position, d.level, d.houseId); });
  };
  const updateOpenings = (dt: number) => {
    for (const p of openings) {
      const o = p.opening; if (!p.leaves.length && p.broken === null) continue;
      const v = approach(p.seen < 0 ? +o.open : p.seen, +o.open, 0, OPEN_RATE[o.kind] ?? 2, dt), key = o.broken ? how.get(o.id) ?? 'break' : ''; if (!o.broken && how.has(o.id)) how.delete(o.id);
      o.swing = v; if (v === p.seen && key === p.state) continue; p.seen = v; p.state = key; moved++; const e = v * v * (3 - 2 * v);
      for (const l of p.leaves) { if (l.angle !== undefined) slots.setAngle(l.slot, l.angle * e); if (l.offset) slots.setOffset(l.slot, l.offset[0] * e, l.offset[1] * e, l.offset[2] * e); }
      if (p.intact !== null) slots.setAlpha(p.intact, key ? 0 : 1); if (p.cut !== null) slots.setAlpha(p.cut, key === 'cut' ? 1 : 0); if (p.broken !== null) slots.setAlpha(p.broken, key && !(key === 'cut' && p.cut !== null) ? 1 : 0);
    }
  };
  const updateContainers = (dt: number) => {
    for (const q of opened) {
      const f = q.c.item, slow = f.type === 'floor_safe' || f.type === 'wall_safe', t = approach(q.t < 0 ? +f.opened : q.t, +f.opened, 0, slow ? 0.9 : 2.4, dt); if (t === q.t) continue; q.t = t; moved++; const e = t * t * (3 - 2 * t);
      for (const p of q.c.parts) { if (p.angle !== undefined) slots.setAngle(p.slot, p.angle * e); if (p.offset) slots.setOffset(p.slot, p.offset[0] * e, p.offset[1] * e, p.offset[2] * e); if (p.show !== undefined) slots.setAlpha(p.slot, p.show ? +(t > 0.5) : +(t <= 0.5)); }
    }
    for (const u of upstairs) { const s = u.house.slots.level[1]; slots.setClip(u.slot, slots.clip(s)); slots.setAlpha(u.slot, Math.min(slots.alpha(s), 1)); }
  };
  /** Tall furniture that turns its back to the camera is cut down like the wall it stands against. */
  const updateStands = (dt: number, open: HouseId | null, level: Level, cx: number, cz: number) => {
    for (const s of stands) {
      const store = s.house.slots.level[s.level], low = s.house.slots.house.id === open && s.level === level && s.nx * cx + s.nz * cz < -0.2; s.y = approach(s.y, low ? s.low : s.full, 9, 1.5, dt);
      const clip = Math.min(slots.clip(store), s.y >= s.full ? NO_CLIP : s.y), a = slots.alpha(store); for (const q of s.slots) { slots.setClip(q, clip); slots.setAlpha(q, a); }
    }
  };
  const updateSecurity = (dt: number) => {
    for (const h of built) {
      const hs = state.houses[h.slots.house.id];
      for (const k of h.breakers) { const off = (hs.powerOff[k.def.power] ?? 0) > 0, a = approach(k.t ?? 0, off ? 1 : 0, 0, 2.2, dt); if (a !== k.t) moved++; k.t = a; slots.setAngle(k.door, -1.9 * a); slots.setGlow(k.ok, off ? 0.04 : 1.6); slots.setGlow(k.bad, off ? 1.2 + 0.8 * Math.sin(clock * 6) : 0.04); }
      if (h.alarm) { const p = ctx.lights.powered(h.slots.house.id, h.slots.house.lights[0]?.power ?? null), blink = hs.alarmTripped ? +(clock * 5 % 1 > 0.5) : hs.entryDelay !== null ? +(clock * 2.5 % 1 > 0.5) : 1; slots.setGlow(h.alarm.armed, p && hs.alarmArmed ? 2.4 * blink : p && hs.alarmTripped ? 2.4 * blink : 0.05); slots.setGlow(h.alarm.clear, p && !hs.alarmArmed && !hs.alarmTripped ? 2 : 0.05); slots.setGlow(h.alarm.screen, p ? 1 : 0.03); }
    }
    let near = false; for (const v of Object.values(state.vehicles)) if (v.available && Math.abs(v.x - 88) < 13 && Math.abs(v.z) < 5) near = true;
    const was = armT; armT = approach(armT, near && !state.police.roadblock ? 1 : 0, 0, 1.1, dt); if (armT !== was) moved++; const e = armT * armT * (3 - 2 * armT); for (const a of street.arms) slots.setAngle(a.slot, a.side * 1.42 * e); slots.setGlow(street.booth, 0.15 + 0.85 * sky.night);
  };

  return {
    camera: rig.camera, cut: cutaway.cut,
    get azimuth() { return rig.azimuth; },
    rotate(d) { rig.rotate(d); }, setLookAhead(o) { rig.setLookAhead(o); }, shake(a) { rig.shake(a); },
    pick(x, y) { return rig.pick(x, y, W, H, state.player.level); }, project(x, y, z) { return rig.project(x, y, z, W, H); },
    warm: () => post.warm(scene, rig.camera),
    setBackdrop(b) { backdrop = b; resize(); },
    add(obj, level, houseId) { const old = dynamics.get(obj); if (old) { old.level = level; old.houseId = houseId; old.wall = null; return; } const holder = new THREE.Group(); holder.add(obj); scene.add(holder); dynamics.set(obj, { holder, level, houseId, wall: null }); },
    setLevel(obj, level, houseId) { const d = dynamics.get(obj); if (d && (d.level !== level || d.houseId !== houseId)) { d.level = level; d.houseId = houseId; d.wall = null; } },
    remove(obj) { const d = dynamics.get(obj); if (d) { d.holder.removeFromParent(); dynamics.delete(obj); } obj.removeFromParent(); },
    update(dt) {
      const p = state.player, v = p.vehicle ? state.vehicles[p.vehicle] : null, { input } = ctx; clock += dt;
      if (input.pressed('rotateL')) rig.rotate(1); if (input.pressed('rotateR')) rig.rotate(-1); if (!input.captured) rig.wheel(input.mouse.wheel);
      const x = v ? v.x : p.x, z = v ? v.z : p.z, k = dt > 0 && Number.isFinite(lastX) ? 1 / dt : 0, vx = (x - lastX) * k, vz = (z - lastZ) * k, sane = Math.hypot(vx, vz) < 40; lastX = x; lastZ = z;
      subject.x = x; subject.y = v ? 0 : p.y; subject.z = z; subject.vx = sane && k ? vx : 0; subject.vz = sane && k ? vz : 0; subject.driving = !!v; rig.update(dt, subject, W / H); rig.centre(centre);
      const cx = rig.toward.x, cz = rig.toward.z, home = v ? null : world.houseAt(x, z, p.level), room = v ? null : world.roomAt(x, z, p.level), inRoom = room && room.kind !== 'balcony' ? room.id : null;
      cutaway.update(dt, home?.id ?? null, p.level, inRoom, cx, cz);

      // Buildings that stand between the camera and the player open up around the player.
      let hidden = false; for (const h of built) if (h.slots.house !== home && houseHides(h.slots.house, h.slots.top, x, subject.y + 0.4, z, cx, cz)) { hidden = true; break; }
      hole = approach(hole, hidden ? 1 : 0, 6, 0.8, dt); uniforms.uHole.value.set(v ? 2.4 + hole * 3 : 1.25 + hole * 3.9, hole); uniforms.uPlayer.value.set(x, subject.y, z); uniforms.uCamDir.value.set(cx, cz);
      cull(home?.id ?? null, x, z);
      foliage.update(dt, x, subject.y, z, cx, cz, home);

      sky.update(state.time, centre.x, centre.y, centre.z, Math.min(46, Math.max(18, rig.zoom * Math.max(1.9, (W / H) * 1.25))));
      who.x = x; who.y = subject.y; who.z = z; who.level = v ? 0 : p.level; who.room = inRoom; who.flashlight = p.flashlight; who.shown = state.mode === 'playing' && !v;
      lights.update(dt, centre.x, centre.z, rig.zoom * 1.9, who, home?.id ?? null, sky.night); torch.update(dt, p, state.mode === 'playing', rig.eye);
      updateOpenings(dt); updateContainers(dt); updateStands(dt, home?.id ?? null, p.level, cx, cz); blobs.update(standing(), ctx.ai?.npcs ?? [], state.vehicles, (h, l, y) => cutaway.shows(h, l, y, -1)); updateSecurity(dt); halo.update(ctx.lights, slots, sky.night, rig.zoom, H);

      uniforms.uTime.value = clock; uniforms.uHaze.value.copy(sky.haze); uniforms.uIndoor.value = 0.62 + 0.3 * sky.night; uniforms.uNight.value = sky.night; uniforms.uPane.value = 0.35 + 0.65 * sky.night;
      const c = 0.04 + 0.2 * (1 - sky.night); uniforms.uCapColor.value.setRGB(c * 0.98, c, c * 1.08);
      shadows.state(sky.sun, `${sky.shadowKey}/${moved}`); shadows.state(lights.hero, `${lights.heroKey}/${moved}/${home?.id}`);
      nv = approach(nv, p.nightvision && state.mode === 'playing' ? 1 : 0, 10, 2, dt);

      for (const [obj, d] of dynamics) {
        if (!d.holder.children.length) { d.holder.removeFromParent(); dynamics.delete(obj); continue; }
        if (d.wall === null) { if (obj.name.startsWith('loot ')) d.wall = -1; else measure(obj, d); }
        d.holder.visible = !(obj.name.startsWith('loot ') && d.houseId && !byHouse.get(d.houseId)!.seen) && cutaway.shows(d.houseId, d.level, d.wall !== null && d.wall >= 0 ? d.level * STORY_H + 1.5 : obj.position.y || d.level * STORY_H, d.wall ?? -1);
        updateHangers(obj, d);
      }
    },
    render() { renderer.info.reset(); post.render(backdrop?.scene ?? scene, backdrop?.camera ?? rig.camera, backdrop ? 0 : nv, clock, backdrop ? 0.5 : sky.night); },
  };
}

const peeks = (f: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number, d: number) => x > f.x0 - d && x < f.x1 + d && z > f.z0 - d && z < f.z1 + d;

/** Soft glow sprites for bulbs; one draw call for all lamps. */
function makeHalos(lights: { x: number; y: number; z: number; color: number; kind: string }[], owners: number[]) {
  const n = lights.length, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), on = new THREE.BufferAttribute(new Float32Array(n), 1), c = new THREE.Color();
  lights.forEach((l, i) => { pos.set([l.x, l.y + (l.kind === 'street' ? 0.2 : -0.15), l.z], i * 3); c.set(l.color); col.set([c.r, c.g, c.b], i * 3); });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aOn', on);
  const u = { uScale: { value: 1 } }, points = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'attribute vec3 color; attribute float aOn; uniform float uScale; varying vec3 vC; void main(){ vC = color * aOn; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = aOn > 0.0 ? uScale * (0.6 + aOn) : 0.0; }', fragmentShader: 'varying vec3 vC; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * a * a * a * 0.5, 1.0); }' }));
  points.frustumCulled = false; points.renderOrder = 5;
  return { points, update(src: GameContext['lights'], slots: Slots, night: number, zoom: number, h: number) { u.uScale.value = (h / (zoom * 2)) * 1.9; let dirty = false; for (let i = 0; i < n; i++) { const v = src.lit(lights[i] as never) && slots.clip(owners[i]) > lights[i].y - 0.2 ? night : 0; if (on.array[i] !== Math.fround(v)) { on.array[i] = v; dirty = true; } } if (dirty) on.needsUpdate = true; } };
}
