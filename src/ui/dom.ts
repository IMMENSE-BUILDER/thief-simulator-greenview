export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
export const kg = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1));
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const key = (k: string) => `<kbd>${k}</kbd>`;
export const hour = (h: number) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

/** Writes to the DOM only when a value differs from the last one written. */
export class Cell {
  private values = new Map<string, string | number | boolean>();
  constructor(readonly node: HTMLElement) {}
  private changed(k: string, v: string | number | boolean) { if (this.values.get(k) === v) return false; this.values.set(k, v); return true; }
  text(v: string) { if (this.changed('t', v)) this.node.textContent = v; return this; }
  html(v: string) { if (this.changed('h', v)) this.node.innerHTML = v; return this; }
  on(cls: string, v: boolean) { if (this.changed(`c.${cls}`, v)) this.node.classList.toggle(cls, v); return this; }
  css(name: string, v: string | number) { if (this.changed(`s.${name}`, v)) this.node.style.setProperty(name, String(v)); return this; }
  attr(name: string, v: string) { if (this.changed(`a.${name}`, v)) this.node.setAttribute(name, v); return this; }
  show(v: boolean) { return this.on('off', !v); }
}
/** Collects elements marked `data-c="name"` under a root. */
export function cells<T extends string>(root: HTMLElement, ..._names: T[]): Record<T, Cell> {
  const out = {} as Record<string, Cell>;
  root.querySelectorAll<HTMLElement>('[data-c]').forEach((n) => { out[n.dataset.c!] = new Cell(n); });
  return out as Record<T, Cell>;
}
/** One click listener per host; `data-act="name:arg"` picks the handler. */
export function actions(root: HTMLElement, fn: (act: string, arg: string, e: MouseEvent) => void) {
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!t || t.hasAttribute('disabled') || t.classList.contains('disabled')) return;
    const [act, ...arg] = t.dataset.act!.split(':');
    // Keep the space bar from pressing the last clicked button during play.
    if (t instanceof HTMLButtonElement) t.blur();
    fn(act, arg.join(':'), e);
  });
}

let remPx = 0;
/** Current size of 1rem in pixels, read again only after a resize. */
export function rem(): number { return remPx || (remPx = parseFloat(getComputedStyle(document.documentElement).fontSize)); }
if (typeof addEventListener === 'function') addEventListener('resize', () => { remPx = 0; });
