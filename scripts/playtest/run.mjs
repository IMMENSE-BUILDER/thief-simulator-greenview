// Scripted playthrough with real key events: import { open } from here. Needs the dev server; OUT and URL override the defaults, SWIFTSHADER=1 without a GPU.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const out = process.env.OUT ?? '.shots', url = process.env.URL ?? 'http://localhost:5190/?debug'; mkdirSync(out, { recursive: true });
export async function open(w = 1600, h = 900) {
  const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/home/ubuntu/.local/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...(process.env.SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl-egl', '--ignore-gpu-blocklist'])] });
  const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(`[${m.type()}]`, m.text().slice(0, 200)); }); p.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 500)));
  await p.goto(url); await p.waitForFunction(() => window.__game, null, { timeout: 60000 });
  await p.evaluate(async (src) => { __game.manual(true); const v = __game.ctx.view, draw = v.render.bind(v); v.render = () => { if (window.drawing) draw(); }; const u = URL.createObjectURL(new Blob([src.replace("import('/src", `import('${location.origin}/src`)], { type: 'text/javascript' })); const { ITEMS } = await import('/src/data/items.ts'); __game.ctx.itemNames = Object.fromEntries(Object.entries(ITEMS).map(([k, v]) => [k, v.name])); window.bot = await (await import(u)).createBot(); }, readFileSync(new URL('./bot.js', import.meta.url), 'utf8'));
  let bad = 0;
  return { b, p, failures: () => bad,
    ok(n, c, x = '') { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, typeof x === 'string' ? x : JSON.stringify(x)); },
    st: (f, a) => p.evaluate(f, a), run: (s) => p.evaluate((s) => __game.run(s, 1 / 60), s),
    async key(k) { await p.keyboard.press(k); await p.evaluate(() => __game.run(0.05, 1 / 60)); },
    async click(sel) { await p.click(sel, { force: true }); await p.evaluate(() => __game.run(0.05, 1 / 60)); },
    async shot(n) { await p.evaluate(() => { window.drawing = true; __game.run(0.05, 1 / 60); window.drawing = false; }); await p.waitForTimeout(350); await p.screenshot({ timeout: 120000, path: `${out}/${n}.png` }); } };
}
