import type { House, HouseState, Level } from '../../core/types';
import { isKnown } from '../logic';
import { esc } from '../dom';

/** Floor plan of one storey with the street at the bottom. */
export function floorPlan(h: House, level: Level, st: HouseState): string {
  const c = [1, 0, -1, 0][h.quarter], s = [0, 1, 0, -1][h.quarter];
  const L = (x: number, z: number) => { const dx = x - h.center.x, dz = z - h.center.z; return [dx * c - dz * s, dx * s + dz * c] as const; };
  const box = (x0: number, z0: number, x1: number, z1: number) => { const [a, b] = L(x0, z0), [d, e] = L(x1, z1); return { x: Math.min(a, d), y: Math.min(b, e), w: Math.abs(d - a), h: Math.abs(e - b) }; };
  const f = box(h.footprint.x0, h.footprint.z0, h.footprint.x1, h.footprint.z1), pad = 2.2;
  let out = `<svg class="plan" viewBox="${f.x - pad} ${f.y - pad} ${f.w + pad * 2} ${f.h + pad * 2}">`;
  for (const r of h.rooms.filter((q) => q.level === level)) {
    const b = box(r.x0, r.z0, r.x1, r.z1), size = Math.min(0.95, b.w / 5.2), words = r.name.split(' ');
    const lines = words.length > 1 && r.name.length * size * 0.46 > b.w - 0.6 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [r.name];
    out += `<rect class="room ${r.kind}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/>` + lines.map((t, i) => `<text x="${b.x + b.w / 2}" y="${b.y + b.h / 2 + (i - (lines.length - 1) / 2) * size * 1.15}" font-size="${size}">${esc(t)}</text>`).join('');
  }
  for (const q of h.stairs) { const b = box(q.x0, q.z0, q.x1, q.z1), across = b.w > b.h, n = 7; out += `<g class="stair"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/>${Array.from({ length: n }, (_, i) => { const t = (i + 1) / (n + 1); return across ? `<path d="M${b.x + b.w * t} ${b.y}v${b.h}"/>` : `<path d="M${b.x} ${b.y + b.h * t}h${b.w}"/>`; }).join('')}</g>`; }
  for (const o of h.openings) {
    if (o.level !== level || (!o.rooms[0] && !o.rooms[1])) continue;
    const half = o.width / 2, b = o.axis === 'x' ? box(o.x - half, o.z, o.x + half, o.z) : box(o.x, o.z - half, o.x, o.z + half);
    out += `<path class="open ${o.kind} ${o.exterior ? 'ext' : ''} ${o.lock.type === 'none' ? 'free' : ''}" d="M${b.x} ${b.y}L${b.x + b.w} ${b.y + b.h}"/>`;
  }
  for (const k of h.cctv) {
    if (k.level !== level || !isKnown(st.securityKnown, k.id)) continue;
    const [x, y] = L(k.x, k.z), yaw = k.yaw - (h.quarter * Math.PI) / 2, a = Math.PI / 2 - yaw, w = k.fov / 2, r = Math.min(6, k.range);
    out += `<path class="cone" d="M${x} ${y}L${x + Math.cos(a - w) * r} ${y + Math.sin(a - w) * r}A${r} ${r} 0 0 1 ${x + Math.cos(a + w) * r} ${y + Math.sin(a + w) * r}Z"/><circle class="cam" cx="${x}" cy="${y}" r=".4"/>`;
  }
  return `${out}</svg>`;
}
