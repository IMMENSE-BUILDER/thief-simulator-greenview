import type { SfxId } from '../core/types';
import { type AnyLoop, LOOPS } from './loops';
import { renderSfx, SFX } from './sfx';

export type Rendered = { kind: 'loop'; id: AnyLoop; takes: Float32Array[] } | { kind: 'sfx'; id: SfxId; takes: Float32Array[] };

/** Synthesises every sound away from the main thread; together they take seconds of CPU time. */
self.onmessage = (e: MessageEvent<number>) => {
  const send = (m: Rendered) => self.postMessage(m, { transfer: m.takes.map((t) => t.buffer as ArrayBuffer) });
  for (const id of Object.keys(LOOPS) as AnyLoop[]) send({ kind: 'loop', id, takes: [LOOPS[id].make(e.data)] });
  for (const id of Object.keys(SFX) as SfxId[]) send({ kind: 'sfx', id, takes: Array.from({ length: SFX[id].takes ?? 1 }, (_, i) => renderSfx(id, i, e.data)) });
};
