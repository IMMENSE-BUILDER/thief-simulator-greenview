import { clockText, daylight, hourOf } from '../../core/clock';
import { nextHour } from '../../economy';
import { esc } from '../dom';
import { icon } from '../icons';
import { timeline, waitBlocked } from '../logic';
import type { Panel, PanelCtx } from './panel';

const pol = (r: number, h: number) => { const a = (h / 24) * Math.PI * 2 - Math.PI / 2; return [100 + Math.cos(a) * r, 100 + Math.sin(a) * r] as const; };
const arc = (r: number, a: number, b: number) => { const [x0, y0] = pol(r, a), [x1, y1] = pol(r, b); return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${b - a > 12 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`; };
const mix = (k: number) => { const a = [24, 36, 58], b = [196, 214, 226]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join()})`; };
/** Day and night ring of the clock. */
const RING = Array.from({ length: 96 }, (_, i) => `<path d="${arc(84, i / 4, i / 4 + 0.27)}" stroke="${mix(daylight((i / 4) * 60 + 7))}"/>`).join('');

/** 24-hour dial; shared by the wait panel and the departure screen. */
export function dial(now: number, target: number, rings: { name: string; blocks: { from: number; to: number; known: boolean; activity: string }[] }[], label: string, sub: string): string {
  const span = (target - now + 24) % 24 || 24, [hx, hy] = pol(84, target), [nx, ny] = pol(84, now);
  return `<svg class="dial" viewBox="0 0 200 200"><g class="ring" fill="none" stroke-width="13">${RING}</g><path class="span" d="${span >= 23.99 ? arc(74, now, now + 23.98) : arc(74, now, now + span)}"/>
    ${rings.map((r, i) => r.blocks.filter((b) => b.known).map((b) => `<path class="res ${b.activity}" d="${arc(66 - i * 6, b.from + 0.05, b.to - 0.05)}"/>`).join('')).join('')}
    ${Array.from({ length: 24 }, (_, h) => { const [a, b] = pol(92.5, h), [c, d] = pol(h % 6 ? 94.500 : 96.500, h); return `<path class="tk" d="M${a} ${b}L${c} ${d}"/>`; }).join('')}${[0, 6, 12, 18].map((h) => { const [x, y] = pol(84, h); return `<text class="hr ${daylight(h * 60 + 1) > 0.5 ? 'dk' : ''}" x="${x}" y="${y}">${String(h).padStart(2, '0')}</text>`; }).join('')}
    <circle class="nowdot" cx="${nx}" cy="${ny}" r="4"/><circle class="hand" cx="${hx}" cy="${hy}" r="8.5"/><text class="big" x="100" y="99">${label}</text><text class="sub" x="100" y="114">${sub}</text></svg>`;
}
/** Turn pointer drags on a dial into hours, in quarter-hour steps. */
export function dialDrag(host: HTMLElement, set: (h: number) => void, nudge: (dir: number) => void) {
  const read = (e: PointerEvent) => { const r = host.querySelector('.dial')!.getBoundingClientRect(), a = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) + Math.PI / 2; return (Math.round(((a / (Math.PI * 2)) * 24 + 24) * 4) / 4) % 24; };
  let on = false;
  host.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('.dial')) return; on = true; host.setPointerCapture(e.pointerId); set(read(e)); });
  host.addEventListener('pointermove', (e) => { if (on) set(read(e)); });
  host.addEventListener('pointerup', () => { on = false; });
  host.addEventListener('wheel', (e) => { if ((e.target as Element).closest('.dial')) { e.preventDefault(); nudge(Math.sign(e.deltaY)); } }, { passive: false });
}
export const spanText = (min: number) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return `${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''}` || '0 min'; };

export function createWait({ ctx, close }: PanelCtx, start: (target: number) => void): Panel {
  const s = ctx.state;
  let target = 0, last = '';
  const draw = (host: HTMLElement) => {
    const p = s.player, near = ctx.world.lotAt(p.x, p.z) ?? ctx.houses.reduce((a, b) => (Math.hypot(a.center.x - p.x, a.center.z - p.z) < Math.hypot(b.center.x - p.x, b.center.z - p.z) ? a : b)), why = waitBlocked(ctx), t = nextHour(s.time, target);
    const rings = near.residents.map((r) => ({ name: r.name, blocks: timeline(r, s.houses[near.id].recon) }));
    const html = `${dial(hourOf(s.time), target, rings, clockText(t), `in ${spanText(t - s.time)}`)}<div class="waitside"><h2>Wait</h2><p>Time runs fast until then. It stops if anyone gets suspicious.</p><div class="presets">${([['Midnight', 0], ['02:00', 2], ['Dawn', 6], ['Midday', 12], ['Dusk', 20]] as const).map(([n, h]) => `<button class="btn ${target === h ? 'on' : ''}" data-act="to:${h}">${n}</button>`).join('')}</div>
      ${rings.some((r) => r.blocks.some((b) => b.known)) ? `<p class="who2">Inner rings: ${near.number}, ${rings.map((r) => esc(r.name.split(' ')[0])).join(' then ')}. <span class="k away">Away</span> <span class="k sleep">Asleep</span> <span class="k up">Up</span></p>` : `<p class="who2">Watch ${near.number} to see its routine on this dial.</p>`}
      <button class="btn primary wide" data-act="start" ${why ? 'disabled' : ''}>${icon('fast')} Wait until ${clockText(t)}</button>${why ? `<p class="bad">${esc(why)}</p>` : ''}</div>`;
    if (html !== last) { last = html; host.querySelector('.waitp')!.innerHTML = html; }
  };
  return {
    render(host) { target = Math.ceil(hourOf(s.time) + 0.5) % 24; last = ''; host.innerHTML = '<div class="waitp"></div>'; const box = host.querySelector<HTMLElement>('.waitp')!; dialDrag(box, (h) => { target = h; draw(host); }, (d) => { target = (target + d * 0.25 + 24) % 24; draw(host); }); draw(host); },
    update(host) { draw(host); },
    act(act, arg, host) { if (act === 'to') { target = +arg; draw(host); } else if (act === 'start') { close(); start(nextHour(s.time, target)); } },
  };
}
