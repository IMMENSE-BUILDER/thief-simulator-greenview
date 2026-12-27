import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { HouseId } from '../src/core/types';
import { PLAYERS, heist } from './burglar';

const RUNS = 24;
/** Share of fixed-seed burglaries that end with loot in hand, nobody caught and no police call. */
async function rate(id: HouseId, who: keyof typeof PLAYERS) {
  let clean = 0;
  for (let s = 0; s < RUNS; s++) { if (heist(id, PLAYERS[who], s * 977 + 13).outcome === 'clean') clean++; await new Promise((ok) => setTimeout(ok)); }
  return clean / RUNS;
}
// Cruisers are built the first time the police come; get that out of the way.
beforeAll(() => { heist('h105', PLAYERS.reckless, 1); });
afterEach(() => { vi.restoreAllMocks(); });

describe('fairness over many heists', () => {
  it('lets careful play succeed at the first four houses', async () => {
    expect(await rate('h101', 'careful')).toBeGreaterThanOrEqual(0.95);
    for (const id of ['h102', 'h103', 'h104'] as const) expect([id, await rate(id, 'careful')]).toEqual([id, expect.toSatisfy((v: number) => v >= 0.85)]);
  }, 60000);
  it('punishes recklessness with a crowbar', async () => { for (const id of ['h101', 'h102', 'h105'] as const) expect([id, await rate(id, 'reckless')]).toEqual([id, expect.toSatisfy((v: number) => v <= 0.35)]); }, 60000);
  it('rewards recon and tools at the villa', async () => { expect(await rate('h105', 'careful')).toBeGreaterThanOrEqual(0.85); expect(await rate('h105', 'unprepared')).toBeLessThanOrEqual(0.25); }, 60000);
  it('is repeatable for a given seed', () => {
    for (const id of ['h104', 'h106'] as const) expect(heist(id, PLAYERS.average, 5)).toEqual(heist(id, PLAYERS.average, 5));
  }, 60000);
});
