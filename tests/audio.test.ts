import { describe, expect, it } from 'vitest';
import type { SfxId, Surface } from '../src/core/types';
import { type AnyLoop, LOOPS } from '../src/audio/loops';
import { ceilingCurve } from '../src/audio/mix';
import { renderSfx, SFX } from '../src/audio/sfx';
import { doppler, hear } from '../src/audio/space';

const SR = 44100;
const stats = (d: Float32Array) => { let peak = 0, sum = 0, dc = 0, zc = 0; for (let i = 0; i < d.length; i++) { peak = Math.max(peak, Math.abs(d[i])); sum += d[i] * d[i]; dc += d[i]; if (i && d[i] * d[i - 1] < 0) zc++; } return { peak, rms: Math.sqrt(sum / d.length), dc: dc / d.length, pitch: (zc * SR) / d.length / 2 }; };

describe('one-shots', () => {
  it.each(Object.keys(SFX) as SfxId[])('%s renders clean audio that ends in silence', (id) => {
    for (let t = 0; t < (SFX[id].takes ?? 1); t++) {
      const d = renderSfx(id, t, SR), s = stats(d);
      expect(d.every(Number.isFinite)).toBe(true);
      expect(s.peak).toBeGreaterThan(0.5); expect(s.peak).toBeLessThanOrEqual(0.901);
      expect(s.rms).toBeGreaterThan(0.004); expect(Math.abs(s.dc)).toBeLessThan(0.01);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(0.01);
    }
  });
  it('gives each surface its own colour, from dull carpet to bright gravel', () => {
    const bright = (s: Surface) => { let v = 0; for (let t = 0; t < 5; t++) v += stats(renderSfx(`step_${s}`, t, SR)).pitch / 5; return v; };
    const all = (['carpet', 'hardwood', 'dirt', 'concrete', 'asphalt', 'grass', 'tile', 'gravel'] as Surface[]).map((s) => [s, bright(s)] as const);
    const of = Object.fromEntries(all) as Record<Surface, number>;
    expect(of.carpet).toBeLessThan(of.hardwood); expect(of.hardwood).toBeLessThan(of.tile); expect(of.carpet * 3).toBeLessThan(of.gravel);
    expect(new Set(all.map(([, v]) => Math.round(v / 40))).size).toBeGreaterThanOrEqual(6);
  });
  it('varies between takes', () => { expect(renderSfx('step_gravel', 0, SR)).not.toEqual(renderSfx('step_gravel', 1, SR)); });
});

describe('loops', () => {
  it.each(Object.keys(LOOPS) as AnyLoop[])('%s repeats without a click', (id) => {
    const d = LOOPS[id].make(SR), s = stats(d);
    expect(d.every(Number.isFinite)).toBe(true);
    expect(s.peak).toBeLessThanOrEqual(0.86);
    // The jump across the seam may not stand out from the largest step inside the sound.
    let step = 0;
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
    expect(Math.abs(d[0] - d[d.length - 1])).toBeLessThanOrEqual(Math.max(0.03, step));
  });
});

describe('space', () => {
  it('falls off with distance, pans with the camera and dulls through walls', () => {
    expect(hear(20, 0, 0, 0, 6, 0).gain).toBeLessThan(hear(5, 0, 0, 0, 6, 0).gain);
    expect(hear(8, 0, 0, 0, 6, 0).pan).toBeGreaterThan(0.4); expect(hear(8, 0, 0, Math.PI, 6, 0).pan).toBeLessThan(-0.4);
    expect(hear(5, 0, 0, 0, 6, 8).cutoff).toBeLessThan(hear(5, 0, 0, 0, 6, 0).cutoff / 4);
    expect(hear(500, 0, 0, 0, 6, 0).gain).toBe(0);
  });
  it('raises an approaching siren and lowers a leaving one', () => { expect(doppler(-15)).toBeGreaterThan(1.05); expect(doppler(15)).toBeLessThan(0.95); expect(doppler(0)).toBe(1); });
  it('never lets the master pass full scale', () => { for (const v of ceilingCurve()) expect(Math.abs(v)).toBeLessThanOrEqual(0.98); });
});
