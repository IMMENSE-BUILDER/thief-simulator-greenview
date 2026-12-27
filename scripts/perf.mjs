// Frame-time measurements on a real GPU, in real time.
// Usage: npm run build && npx vite preview & node scripts/perf.mjs out.json [scene,scene] ; UNCAPPED=1 lifts vsync, URL and CHROME override the defaults.
import { existsSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [out = '', only = ''] = process.argv.slice(2), uncapped = !!process.env.UNCAPPED;
const executablePath = process.env.CHROME ?? ['/usr/bin/google-chrome', `${process.env.HOME}/.local/bin/google-chrome`, '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({
  executablePath, headless: false,
  args: ['--ignore-gpu-blocklist', '--use-angle=gl', '--force-device-scale-factor=1', '--window-size=1920,1200', '--enable-precise-memory-info', '--disable-gpu-shader-disk-cache', '--autoplay-policy=no-user-gesture-required', ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.addInitScript(() => {
  const P = (window.__perf = { frames: [], gpu: [], on: false, gl: null, spans: {} });
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) { const c = get.call(this, kind, ...a); if (kind === 'webgl2' && !P.gl) { P.gl = c; P.ext = c.getExtension('EXT_disjoint_timer_query_webgl2'); } return c; };
  const raf = window.requestAnimationFrame.bind(window), pending = [];
  let last = 0;
  window.requestAnimationFrame = (fn) => raf((t) => {
    if (fn.name !== 'frame' && !/step\(|\.render\(\)/.test(fn.toString())) return fn(t);
    const g = P.gl, q = P.on && P.ext && pending.length < 12 ? g.createQuery() : null;
    if (q) g.beginQuery(P.ext.TIME_ELAPSED_EXT, q);
    const mark = {}; for (const k in P.spans) { mark[k] = P.spans[k]; }
    const a = performance.now(); fn(t); const cpu = performance.now() - a;
    if (q) { g.endQuery(P.ext.TIME_ELAPSED_EXT); pending.push(q); }
    while (pending.length && g.getQueryParameter(pending[0], g.QUERY_RESULT_AVAILABLE)) { P.gpu.push(g.getQueryParameter(pending[0], g.QUERY_RESULT) / 1e6); g.deleteQuery(pending.shift()); }
    if (P.on && last) { const s = {}; for (const k in P.spans) s[k] = P.spans[k] - (mark[k] ?? 0); P.frames.push({ dt: a - last, cpu, s, heap: performance.memory.usedJSHeapSize, programs: window.__game?.ctx.renderer.info.programs.length }); }
    last = a; P.first ??= a;
  });
});

const url = process.env.URL ?? 'http://localhost:5191/?debug', t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
const ready = Date.now() - t0;
await page.waitForFunction(() => window.__perf.first, null, { timeout: 60000 });
const firstFrame = Date.now() - t0;
const gpu = await page.evaluate(() => { const g = window.__perf.gl, e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
if (!/nvidia|amd|intel|apple/i.test(gpu) || /swiftshader|llvmpipe/i.test(gpu)) throw new Error(`No real GPU: ${gpu}`);
console.log(gpu, `ready ${ready} ms, first frame ${firstFrame} ms`);
await page.waitForTimeout(1500);

await page.evaluate(() => {
  const G = window.__game, P = window.__perf, { ctx } = G;
  for (const k of ['heist', 'ai', 'economy', 'view', 'audio', 'ui']) { const o = ctx[k], f = o.update; P.spans[k] = 0; o.update = (dt) => { const a = performance.now(); f.call(o, dt); P.spans[k] += performance.now() - a; }; }
  const r = ctx.view.render; P.spans.render = 0; ctx.view.render = () => { const a = performance.now(); r.call(ctx.view); P.spans.render += performance.now() - a; };
  P.infinite = setInterval(() => { G.state.player.stamina = 1; }, 200);
  // Being arrested would end the scene half-way.
  const emit = ctx.bus.emit.bind(ctx.bus); ctx.bus.emit = (e, d) => { if (e !== 'playerCaught') emit(e, d); };
  P.zoom = (dir) => { ctx.input.mouse.wheel += dir * 4000; };
  P.key = (a, on) => ctx.input.simulate(a, on);
  P.start = () => { P.frames = []; P.gpu = []; P.on = true; };
  P.stop = () => { P.on = false; return { frames: P.frames, gpu: P.gpu, calls: ctx.renderer.info.render.calls, tris: ctx.renderer.info.render.triangles }; };
  G.state.gear.push('flashlight', 'nightvision'); G.play();
});

const run = (js) => page.evaluate(`(async () => { const G = window.__game, P = window.__perf, S = G.state, wait = (s) => new Promise((r) => setTimeout(r, s * 1000)); ${js} })()`);
const wander = 'const walk = async (s) => { const keys = ["up", "right", "down", "left"]; for (let i = 0; i < 4; i++) { P.key(keys[i], true); await wait(s / 4); P.key(keys[i], false); } };';
const house = (id, level) => ({ setup: `const h = G.ctx.houses.find((q) => q.id === '${id}'); const r = h.rooms.filter((q) => q.level === ${level} && q.kind !== 'balcony').sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0))[0]; const at = G.ctx.world.nearestWalkable((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, ${level}, 4); G.setHour(20.5); G.teleport(at.x, at.z, ${level}); S.player.flashlight = true; P.zoom(0); await wait(1.5);`, play: `${wander} await walk(6);` });
const scenes = {
  street_out: { setup: 'G.setHour(1); G.teleport(8, 3); S.player.flashlight = true; P.zoom(1); await wait(2);', play: `${wander} await walk(6);` },
  street_in: { setup: 'G.setHour(1); G.teleport(8, 3); P.zoom(-1); await wait(2);', play: `${wander} await walk(6); P.zoom(1);` },
  h101: house('h101', 0), h102: house('h102', 0), h103: house('h103', 0), h103_up: house('h103', 1), h104: house('h104', 0), h104_up: house('h104', 1), h105: house('h105', 0), h105_up: house('h105', 1), h106: house('h106', 0), h106_up: house('h106', 1),
  nightvision: { setup: 'G.setHour(1); G.teleport(8, 3); S.player.flashlight = false; S.player.nightvision = true; await wait(2);', play: `${wander} await walk(6); S.player.nightvision = false;` },
  van: { setup: "G.setHour(1); const v = S.vehicles.van; await wait(0.3); G.teleport(-20, 5.5); await wait(0.5); Object.assign(v, { x: -36, z: 1.9, yaw: Math.PI / 2, speed: 0 }); G.ctx.heist.reset(); await wait(0.5); G.teleport(v.x, v.z - 3); S.player.vehicle = 'van'; await wait(1.5);", play: 'P.key("up", true); for (let i = 0; i < 90 && S.vehicles.van.x < 74; i++) await wait(0.1); P.key("up", false); P.vanX = S.vehicles.van.x; S.player.vehicle = null;' },
  police: { setup: "G.setHour(1); G.teleport(10, 5); S.player.flashlight = false; await wait(1);", play: "G.ctx.ai.callPolice('h103', 'test'); S.police.timer = 1; for (let i = 0; i < 400 && S.police.phase !== 'searching'; i++) await wait(0.1); await wait(6); P.stop(); P.arrival = P.frames; P.start(); await wait(8); P.phase = S.police.phase + ' ' + G.ctx.ai.npcs.filter((n) => n.kind === 'police').length;" },
  hideout: { setup: "G.ctx.ai.reset(); G.teleport(40, 5); await wait(0.5); P.stop(); P.start(); G.ctx.economy.enterHideout(false); await wait(2.5); P.arrival = P.frames;", play: 'await wait(5);' },
};
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; }, mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), r2 = (v) => Math.round(v * 100) / 100;
const report = {};
for (const [name, s] of Object.entries(scenes)) {
  if (only && !only.split(',').includes(name)) continue;
  await run(s.setup); await run('P.start()'); await run(s.play);
  const d = await run('return P.stop()'), dts = d.frames.map((f) => f.dt), worst = [...dts].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(dts.length / 100)));
  let alloc = 0; for (let i = 1; i < d.frames.length; i++) alloc += Math.max(0, d.frames[i].heap - d.frames[i - 1].heap);
  const spans = {}; for (const k in d.frames[0].s) spans[k] = r2(mean(d.frames.map((f) => f.s[k])));
  const arrival = await run('const a = P.arrival; P.arrival = null; return a ? a.map((f) => f.dt) : null');
  report[name] = { fps: r2(1000 / mean(dts)), low1: r2(1000 / mean(worst)), p99: r2(pct(dts, 0.99)), max: r2(Math.max(...dts)), over20: dts.filter((v) => v > 20).length, frames: dts.length, cpu: r2(mean(d.frames.map((f) => f.cpu))), cpu99: r2(pct(d.frames.map((f) => f.cpu), 0.99)), gpu: r2(mean(d.gpu)), gpu99: r2(pct(d.gpu, 0.99)), mbPerS: r2(alloc / 1e6 / (dts.reduce((a, b) => a + b, 0) / 1000)), calls: d.calls, tris: d.tris, programs: d.frames.at(-1).programs, spans, ...(arrival ? { arrivalMax: r2(Math.max(...arrival)), arrivalOver20: arrival.filter((v) => v > 20).length } : {}) };
  console.log(name.padEnd(12), JSON.stringify(report[name]));
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
}
console.log(await run('return [P.vanX, P.phase]'));
if (out) writeFileSync(out, JSON.stringify({ gpu, ready, firstFrame, uncapped, scenes: report }, null, 1));
await browser.close();
