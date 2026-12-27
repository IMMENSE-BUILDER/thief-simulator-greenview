// Usage: node scripts/shot.mjs out.png "<js run in page with G = window.__game>" [width] [height]
// Needs `npm run dev`. Set CHROME to override the browser path, URL to override the address.
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from 'playwright-core';
const [out = '.shots/shot.png', js = '', w = '1600', h = '900'] = process.argv.slice(2);
const executablePath = process.env.CHROME ?? ['/usr/bin/google-chrome', `${process.env.HOME}/.local/bin/google-chrome`, '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl', ...(process.env.SWIFTSHADER ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])] });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
page.on('console', (m) => { if (m.type() !== 'debug') console.log(`[${m.type()}]`, m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(process.env.URL ?? 'http://localhost:5190/?debug');
await page.waitForFunction(() => window.__game, null, { timeout: 60000 });
const result = await page.evaluate(`(async () => { const G = window.__game; G.manual(true); G.play(); ${js}; G.run(0.2); })()`);
if (result !== undefined) console.log(result);
mkdirSync(dirname(out), { recursive: true });
await page.screenshot({ path: out, timeout: 180000 });
await browser.close();
