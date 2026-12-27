// Plays through real key events. Runs inside the page: one step of the routine per simulation frame.
export async function createBot() {
  const G = window.__game, { ctx, state } = G, { world, input } = ctx;
  const models = await import('/src/heist/minigames/models.ts');
  const live = {};
  for (const [name, fn] of [['LockpickModel', 'step'], ['GlassCutModel', 'step'], ['HackModel', 'step'], ['SafeModel', 'turn']]) {
    const P = models[name].prototype, f = P[fn]; P[fn] = function (...a) { live[name] = this; return f.apply(this, a); };
  }
  const held = new Set(), log = [], prompts = new Map();
  const key = (code, on) => { if (on === held.has(code)) return; on ? held.add(code) : held.delete(code); window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true })); };
  const at = () => `at ${state.player.x.toFixed(1)},${state.player.z.toFixed(1)},${state.player.level}`;
  ctx.bus.on('playerSpotted', (e) => log.push(`! spotted by ${e.by} ${at()}`)); ctx.bus.on('playerCaught', (e) => log.push(`! caught by ${e.by} ${at()}`)); ctx.bus.on('alarmTripped', (e) => log.push(`! alarm ${e.houseId} ${JSON.stringify(e)} ${at()}`));
  const only = (...codes) => { for (const c of [...held]) if (!codes.includes(c)) key(c, false); for (const c of codes) key(c, true); };
  const note = (t) => { log.push(`${(state.time % 1440 / 60).toFixed(2)} ${t}`); };
  function* frames(n) { for (let i = 0; i < n; i++) yield; }
  function* tap(code) { key(code, true); yield; yield; key(code, false); yield; }
  const prompt = () => ctx.heist.prompt;

  const MOVE = [['KeyW'], ['KeyW', 'KeyD'], ['KeyD'], ['KeyD', 'KeyS'], ['KeyS'], ['KeyS', 'KeyA'], ['KeyA'], ['KeyA', 'KeyW']];
  const heading = (dx, dz) => {
    const az = ctx.view.azimuth, sx = dx * Math.cos(az) - dz * Math.sin(az), sz = dx * Math.sin(az) + dz * Math.cos(az);
    return MOVE[(Math.round(Math.atan2(sx, -sz) / (Math.PI / 4)) + 8) % 8];
  };
  const near = (x, z) => Math.hypot(state.player.x - x, state.player.z - z);
  function* step(dx, dz, extra = []) { only(...heading(dx, dz), ...extra); yield; }

  /** Work whatever overlay is open, with keys or the pointer only. */
  function* minigame() {
    only(); yield* frames(8);
    const kind = ctx.heist.minigame; note(`minigame ${kind}`);
    seen.minigames.add(kind);
    for (let i = 0; i < 60 * 90 && ctx.heist.minigame; i++) {
      if (kind === 'lockpick') {
        const m = live.LockpickModel; if (m.opened || m.broken) { only(); yield; continue; }
        key('Space', true);
        const b = m.binding; if (b < 0) { yield; continue; }
        if (m.sel !== b) { key('KeyW', false); yield* tap(b > m.sel ? 'KeyD' : 'KeyA'); continue; }
        const p = m.pins[b]; key('KeyW', p.height < p.target - m.zone * 0.35); yield;
      } else if (kind === 'safe') {
        const m = live.SafeModel;
        if (!m) { yield* tap('KeyA'); continue; } if (m.opened) { only(); yield; continue; }
        const off = ((m.pos - m.numbers[m.stage] + 150) % 100) - 50, left = m.dir < 0 ? (off + 100) % 100 : (100 - off) % 100, k = m.dir < 0 ? 'KeyD' : 'KeyA';
        if (m.engaged && Math.abs(off) < 0.7) { only(); yield* frames(16); if (Math.abs(((m.pos - m.numbers[m.stage] + 150) % 100) - 50) < 1) { yield* tap('Space'); yield* frames(8); } }
        else { only(k, ...(m.engaged && left < 7 ? ['ShiftLeft'] : [])); yield; }
      } else if (kind === 'hack') {
        const m = live.HackModel; if (!m) { yield; continue; }
        const f = m.target.freq - m.freq, q = ((m.target.phase - m.phase + 1.5) % 1) - 0.5, k = [];
        if (Math.abs(f) > 0.05) k.push(f > 0 ? 'KeyW' : 'KeyS'); if (Math.abs(q) > 0.02) k.push(q > 0 ? 'KeyD' : 'KeyA'); only(...k); yield;
      } else {
        const c = document.querySelector('.hm-canvas'), r = c.getBoundingClientRect(), a = i / 60 * 1.9; const [cx, cy, R] = [420, 215, 142];
        const o = { clientX: r.left + (cx + Math.cos(a) * R) / 760 * r.width, clientY: r.top + (cy + Math.sin(a) * R) / 430 * r.height, button: 0, bubbles: true };
        if (i === 0) c.dispatchEvent(new PointerEvent('pointerdown', o)); else window.dispatchEvent(new PointerEvent('pointermove', o)); yield;
      }
    }
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 })); only(); yield* frames(3);
  }

  /** Aim at whatever the prompt matches and hold E until `done` or it runs out of tries. */
  function* use(match, done, x, z, tries = 8) {
    for (let k = 0; k < tries && !done(); k++) {
      for (let i = 0; i < 90 && !(prompt() && match.test(prompt().label)); i++) { if (i % 12 < 3) yield* step(x - state.player.x + (k % 3 - 1) * 0.3 * (i > 30), z - state.player.z + ((k >> 1) % 3 - 1) * 0.3 * (i > 30)); else { only(); yield; } }
      only(); yield* frames(4); let q = prompt();
      // A stand or desk under the prize can answer first; search it like a player would.
      if (q?.hold && /^Search/.test(q.label) && !match.test(q.label)) { const l = q.label; seen.prompts.add(l); key('KeyE', true); for (let i = 0; i < q.hold * 60 + 20 && prompt()?.label === l; i++) yield; key('KeyE', false); yield* frames(8); q = prompt(); }
      if (q && k > 1 && !q.blocked && !q.hold && /^Take/.test(q.label) && !match.test(q.label)) { yield* tap('KeyE'); yield* frames(8); continue; }
      if (!q || !match.test(q.label)) continue;
      seen.prompts.add(q.label); if (q.blocked) { seen.blocked.add(`${q.label}: ${q.blocked}`); yield* tap('KeyE'); return false; }
      if (q.hold) { key('KeyE', true); for (let i = 0; i < q.hold * 60 + 12 && prompt()?.label === q.label; i++) { seen.hold = Math.max(seen.hold, ctx.heist.holdProgress); yield; } key('KeyE', false); } else yield* tap('KeyE');
      yield* frames(6);
      if (ctx.heist.minigame) yield* minigame();
      for (let i = 0; i < 90 && state.player.busy; i++) yield;
    }
    return done();
  }

  /** Paths ignore parked vehicles, so walk round whatever is in the way, trying alternate sides and longer detours. */
  function* skirt(dx, dz, n) { const l = Math.hypot(dx, dz) || 1, s = n % 2 ? 1 : -1, len = 25 + (n >> 1) * 45; for (let i = 0; i < len; i++) yield* step(-dz / l * s, dx / l * s); for (let i = 0; i < len * 0.7; i++) yield* step(dx / l, dz / l); only(); }

  const opt = { jam: false, speed: 10 }; let beat = 0;
  /** Keep the pointer on the nearest live camera so the jammer has a target. */
  const aim = () => { if (!opt.jam) return; const c = ctx.ai.cctv.filter((c) => c.active && c.jammedFor < 0.5 && c.def.level === state.player.level).sort((a, b) => near(a.def.x, a.def.z) - near(b.def.x, b.def.z))[0]; if (!c) return; const s = ctx.view.project(c.def.x, c.def.y, c.def.z); for (const t of ['pointermove', 'mousemove']) document.querySelector('#app canvas').dispatchEvent(new (t[0] === 'p' ? PointerEvent : MouseEvent)(t, { clientX: s.x, clientY: s.y, bubbles: true })); };
  // Tripwires sweep up and down: watch the beam, then duck under it while it is high.
  const beams = ctx.houses.flatMap((h) => h.lasers.map((l) => ({ l, mesh: null })));
  const beamY = (b) => { if (!b.mesh) ctx.scene.traverse((o) => { if (o.isMesh && o.renderOrder === 5 && o.parent?.parent && Math.hypot(o.parent.parent.position.x - (b.l.x0 + b.l.x1) / 2, o.parent.parent.position.z - (b.l.z0 + b.l.z1) / 2) < 0.05) b.mesh = o; }); return b.mesh ? b.mesh.parent.position.y : 9; };
  const beamNear = (r) => beams.find(({ l }) => { const p = state.player; if (l.level !== p.level || !ctx.lights.powered(l.houseId, l.power)) return false; const vx = l.x1 - l.x0, vz = l.z1 - l.z0, n = vx * vx + vz * vz, t = Math.max(0, Math.min(1, ((p.x - l.x0) * vx + (p.z - l.z0) * vz) / n)); return near(l.x0 + vx * t, l.z0 + vz * t) < r; });
  let ducked = null;
  function* duck() {
    const b = beamNear(0.95); if (!b) { if (ducked) { ducked = null; if (state.player.crouch) yield* tap('KeyC'); } return; }
    if (ducked === b) return; ducked = b; only(); if (!state.player.crouch) yield* tap('KeyC');
    for (let i = 0, last = beamY(b); i < 900; i++) { yield; const y = beamY(b); if (y > 1.12 && y > last) break; last = y; } note('ducked a tripwire');
  }
  /** Walk there, opening doors on the way. `through` allows locked doors the bot intends to open. */
  function* goto(x, z, level = 0, opts = {}) {
    const p = state.player, pass = (o) => o.open || o.broken || (o.kind !== 'window' && !o.locked) || (opts.through?.(o) ?? false);
    for (let tries = 0; tries < 14; tries++) {
      const path = world.findPath(p, { x, z, level }, pass) ?? world.findPath(p, { x, z, level }, (o) => o.kind !== 'window' || o.open); if (!path) { note(`no path to ${x.toFixed(1)},${z.toFixed(1)},${level}`); only(); return false; }
      const end = path.points[path.points.length - 1]; let i = 1, stuck = 0, best = 1e9, again = false;
      while (i < path.points.length) {
        const q = path.points[i], d = near(q.x, q.z);
        if (d < (i === path.points.length - 1 ? 0.18 : 0.3) && (q.level === p.level || path.points[i + 1]?.level === p.level || i < path.points.length - 1)) { i++; best = 1e9; continue; }
        const shut = path.doors.find((o) => !o.open && Math.hypot(o.x - p.x, o.z - p.z) < 1.5 + (o.width > 2 ? 0.8 : 0));
        if (shut) { only(); yield* use(/^(Open|Unlock|Pick|Force|Hack|Raise|Use)/i, () => shut.open, shut.x, shut.z, 5); if (!shut.open) { note(`could not open ${shut.id}: ${prompt()?.label} ${prompt()?.blocked ?? ''}`); return false; } again = true; break; }
        aim(); yield* duck(); yield* step(q.x - p.x, q.z - p.z, opt.jam && ++beat % 20 < 2 && !prompt() && ctx.ai.cctv.some((c) => c.active && c.jammedFor < 0.5 && c.def.level === p.level && near(c.def.x, c.def.z) < 13) ? ['Space'] : []);
        if (d < best - 0.02) { best = d; stuck = 0; } else if (++stuck > 40) { again = true; yield* skirt(q.x - p.x, q.z - p.z, tries); break; }
      }
      only(); if (!again && near(end.x, end.z) < 0.6) return true;
      yield;
    }
    note(`gave up walking to ${x.toFixed(1)},${z.toFixed(1)} from ${p.x.toFixed(1)},${p.z.toFixed(1)} mode ${state.mode} busy ${p.busy} drag ${state.carry?.item}`); return false;
  }

  const inside = (l) => l.taken;
  function* take(house, item, opts = {}) {
    const H = ctx.houses.find((h) => h.id === house), l = H.loot.filter((q) => q.item === item && !q.taken)[0]; if (!l) { note(`no ${item} left in ${house}`); return false; }
    const f = l.container ? world.furniture.get(l.container) : null, at = f ?? l;
    if (!(yield* goto(at.x, at.z, l.level, opts))) return false;
    if (f && !f.opened) yield* use(/Search|Open|Crack|Cut|Pry|Unlock|Smash|Swing/i, () => f.opened, f.x, f.z, 6);
    const name = ctx.itemNames[item], ok = yield* use(new RegExp(name.replace(/[^\w ]/g, '.')), () => inside(l), l.x, l.z, 8);
    note(`${ok ? 'took' : 'MISSED'} ${item}${ok ? '' : ` prompt=${prompt()?.label} ${prompt()?.blocked ?? ''} at ${state.player.x.toFixed(1)},${state.player.z.toFixed(1)} loot ${l.x},${l.z} c=${f?.type} opened=${f?.opened}`}`);
    return ok;
  }
  const rear = () => { const v = state.vehicles.van, d = 3.5; return { x: v.x - Math.sin(v.yaw) * d, z: v.z - Math.cos(v.yaw) * d }; };
  /** Carry whatever is in hand, and what is in the pack, to the van. */
  function* load() {
    const r = rear(), v = state.vehicles.van; if (!(yield* goto(r.x, r.z))) return false;
    yield* use(/Open van doors/, () => v.trunkOpen, v.x, v.z, 6);
    if (state.carry) yield* use(/^Load/, () => !state.carry, v.x, v.z, 6);
    if (state.backpack.length) yield* use(/Empty backpack/, () => !state.backpack.some((i) => i.item !== 'keycard' && i.item !== 'car_keys'), v.x, v.z, 6);
    note(`trunk ${v.trunk.map((i) => i.item)} pack ${state.backpack.map((i) => i.item)}`); return !state.carry;
  }
  function* board(id = 'van') {
    const v = state.vehicles[id], s = Math.sin(v.yaw), c = Math.cos(v.yaw), f = id === 'van' ? 1.1 : 0;
    for (const side of [1.95, -1.95]) { if (yield* goto(v.x + c * side + s * f, v.z - s * side + c * f, 0, { through: (o) => o.kind === 'garage' })) { yield* use(/Drive|Get in|Enter/i, () => !!state.player.vehicle, v.x + s * f, v.z + c * f, 6); if (state.player.vehicle) return true; } }
    note(`could not board ${id}: ${prompt()?.label}`); return false;
  }
  function* drive(points, hold = false) {
    for (const [x, z] of points) for (let i = 0; i < 60 * 40; i++) {
      const v = state.vehicles[state.player.vehicle]; if (!v || state.mode !== 'playing') { only(); return true; }
      const d = Math.hypot(x - v.x, z - v.z); if (d < 2) break;
      let a = Math.atan2(x - v.x, z - v.z) - v.yaw; a = Math.atan2(Math.sin(a), Math.cos(a));
      const back = Math.abs(a) > 2.2 && d < 14, k = []; const s = back ? -Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI)) : a;
      if (s > 0.06) k.push('KeyA'); else if (s < -0.06) k.push('KeyD');
      if (v.speed < (Math.abs(a) > 0.6 || d < 8 ? 3 : opt.speed)) k.push(back ? 'KeyS' : 'KeyW'); if (!back && v.speed > (d < 8 && Math.abs(x) < 90 ? 5 : opt.speed + 1)) k.push('KeyS');
      only(...k); yield; if (i === 2399) note(`drive never reached ${x},${z}, at ${v.x.toFixed(1)},${v.z.toFixed(1)}`);
    }
    only(); if (!hold) { key('Space', true); yield* frames(50); key('Space', false); }
    return true;
  }
  /** Hold still until no guard of the house is within `r` metres of a spot. */
  function* clear(house, x, z, r = 15) { for (let i = 0; i < 60 * 120; i++) { if (!ctx.ai.npcs.some((n) => n.houseId === house && n.kind !== 'resident' && Math.hypot(n.x - x, n.z - z) < r)) { note(`clear after ${(i / 60).toFixed(0)}s`); return true; } yield; } note('never clear'); return false; }
  function* when(ok, label) { for (let i = 0; i < 60 * 240; i++) { if (ok()) { note(`${label} after ${(i / 60).toFixed(0)}s`); return true; } yield; } note(`${label} never`); return false; }
  function* cut(house, i) { const h = ctx.houses.find((q) => q.id === house), b = h.breakers[i], off = () => (state.houses[house].powerOff[b.power] ?? 0) > 0; yield* goto(b.x + Math.sin(b.yaw) * 0.7, b.z + Math.cos(b.yaw) * 0.7); const ok = yield* use(/Cut power/, off, b.x, b.z); note(`${b.label} off: ${ok}`); return ok; }
  function* exit() { for (let i = 0; i < 6 && state.player.vehicle; i++) { yield* tap('KeyE'); yield* frames(20); } if (state.player.vehicle) note(`stuck in the ${state.player.vehicle}: ${prompt()?.label} ${prompt()?.blocked ?? ''}`); }
  const shown = new Set(), seen = { minigames: new Set(), prompts: new Set(), blocked: new Set(), hold: 0 };
  let co = null, result;
  const end = input.endFrame.bind(input);
  input.endFrame = () => { end(); if (co) { const r = co.next(); if (r.done) { result = r.value; co = null; only(); } } };
  return {
    log, seen, live, opt, key, only, note, tap, frames, use, goto, take, load, board, drive, exit, clear, cut, when, minigame, prompt, step, near,
    start(gen) { co = gen; result = undefined; }, get busy() { return !!co; }, get result() { return result; },
    /** Advance until the routine ends. Returns simulated seconds. */
    play(gen, max = 600) { co = gen; let t = 0; while (co && t < max) { G.run(4, 1 / 60); t += 4; } const late = !!co; co = null; only(); if (late) note('TIMEOUT'); return { result, t }; },
    dump: () => ({ log: log.splice(0), minigames: [...seen.minigames], prompts: [...seen.prompts].filter((q) => !shown.has(q) && shown.add(q)), blocked: [...seen.blocked], hold: seen.hold }),
  };
}
