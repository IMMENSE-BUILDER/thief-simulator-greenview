/** Hour of day 0-24 from absolute minutes. */
export const hourOf = (time: number) => (time / 60) % 24;
export const dayOf = (time: number) => Math.floor(time / 1440) + 1;
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Daylight 0 (night) .. 1 (noon-like). Dawn 5:00-7:30, dusk 18:30-21:00. */
export const daylight = (time: number) => { const h = hourOf(time); return smooth(5, 7.5, h) * (1 - smooth(18.5, 21, h)); };
export const clockText = (time: number) => { const m = Math.floor(time) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
/** True when hour h lies in [from, to), wrapping midnight. */
export const inHours = (h: number, from: number, to: number) => (from === to % 24 && to - from >= 24) || (from <= to ? h >= from && h < to : h >= from || h < to);
