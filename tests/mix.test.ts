import { beforeAll, describe, expect, it } from 'vitest';
import { type AnyLoop, LOOPS } from '../src/audio/loops';
import { renderSfx, SFX } from '../src/audio/sfx';
import type { SfxId } from '../src/core/types';
import { db, type Measure, measure, overlap, seam } from './measure';

// Measurements only: levels are A-weighted, at the source, with each sound's own gain. AUDIO_REPORT=1 prints the table.
const SR = 44100, S = {} as Record<SfxId, Measure>, L = {} as Record<AnyLoop, Measure>, SEAM = {} as Record<AnyLoop, ReturnType<typeof seam>>;
const STEPS = (Object.keys(SFX) as SfxId[]).filter((id) => id.startsWith('step_')), WALK = db(0.5 ** 2), SPRINT = db(0.9 ** 2);

beforeAll(() => {
  for (const id of Object.keys(SFX) as SfxId[]) {
    const all = Array.from({ length: SFX[id].takes ?? 1 }, (_, k) => measure(renderSfx(id, k, SR), SR, SFX[id].gain));
    S[id] = { ...all[0], loud: Math.max(...all.map((m) => m.loud)) };
  }
  for (const id of Object.keys(LOOPS) as AnyLoop[]) { const d = LOOPS[id].make(SR); L[id] = measure(d, SR, LOOPS[id].gain); SEAM[id] = seam(d); }
  if (process.env.AUDIO_REPORT) {
    const row = (id: string, m: Measure, x = '') => `${id.padEnd(16)}${m.loud.toFixed(1).padStart(7)} dBA  peak ${m.peak.toFixed(2)}  peak at ${(m.attack * 1000).toFixed(0).padStart(5)} ms  length ${m.length.toFixed(2).padStart(5)} s  centroid ${m.centroid.toFixed(0).padStart(5)} Hz ${x}`;
    console.log([...STEPS, ...(Object.keys(SFX) as SfxId[]).filter((i) => !STEPS.includes(i))].map((i) => row(i, S[i])).join('\n'));
    console.log((Object.keys(LOOPS) as AnyLoop[]).map((i) => row(i, L[i], ` seam ${SEAM[i].step.toFixed(2)} / ${SEAM[i].bend.toFixed(2)}`)).join('\n'));
  }
}, 60000);

describe('loop points', () => {
  it.each(Object.keys(LOOPS) as AnyLoop[])('%s has no jump or kink larger than its own signal', (id) => {
    expect(SEAM[id].step).toBeLessThan(1.5); expect(SEAM[id].bend).toBeLessThan(1.5);
  });
});

describe('envelopes', () => {
  it('hits land at once and swells take their time', () => {
    for (const id of ['step_tile', 'step_hardwood', 'glass_shatter', 'wood_crack', 'pick_set', 'dial_notch', 'switch', 'drop_heavy'] as SfxId[]) expect(S[id].attack, id).toBeLessThan(0.04);
    expect(S.suspicious.attack).toBeGreaterThan(0.08);
  });
  it('keeps repeated clicks short', () => { for (const id of ['dial_tick', 'pick_tick', 'ui_click', 'switch', 'flashlight', 'hack_beep'] as SfxId[]) expect(S[id].length, id).toBeLessThan(0.1); });
});

describe('footsteps over a long session', () => {
  it('sit well below events that matter', () => {
    const matter = (['bark', 'shout', 'whistle', 'glass_shatter', 'crowbar', 'huh', 'detected'] as SfxId[]).map((i) => S[i].loud);
    for (const id of STEPS) expect(S[id].loud + WALK, id).toBeLessThan(Math.min(...matter) - 6);
  });
  it('stay soft when walking and are ranked like the noise they make', () => {
    for (const id of STEPS) expect(S[id].loud + WALK, id).toBeLessThan(-28);
    for (const quiet of ['step_carpet', 'step_grass'] as SfxId[]) for (const loud of ['step_tile', 'step_gravel'] as SfxId[]) expect(S[quiet].loud).toBeLessThan(S[loud].loud - 3);
    expect(Math.max(...STEPS.map((i) => S[i].loud))).toBe(S.step_gravel.loud);
    expect(S.step_gravel.loud + SPRINT).toBeLessThan(-22);
  });
  it('vary by at least a decibel or a tenth in tone between takes', () => {
    for (const id of STEPS) { const t = Array.from({ length: SFX[id].takes! }, (_, k) => measure(renderSfx(id, k, SR), SR)), sp = (f: (m: Measure) => number) => Math.max(...t.map(f)) - Math.min(...t.map(f)); expect(sp((m) => m.loud) > 1 || sp((m) => m.centroid) / t[0].centroid > 0.1, id).toBe(true); }
  });
});

describe('danger sounds', () => {
  it('siren, alarm and dog are told apart by pitch and rhythm', () => {
    expect(L.alarm.centroid).toBeGreaterThan(L.siren.centroid * 1.7); expect(L.siren.centroid).toBeGreaterThan(S.bark.centroid * 1.5);
    expect(overlap(L.siren, L.alarm)).toBeLessThan(0.5); expect(overlap(L.siren, S.bark)).toBeLessThan(0.7); expect(overlap(L.alarm, S.bark)).toBeLessThan(0.35);
    expect(L.alarm.am).toBeGreaterThan(L.siren.am * 2); expect(S.bark.length).toBeLessThan(0.35);
  });
  it('stand out from the ambience and stay within a few decibels of each other', () => {
    const d = [L.siren.loud, L.alarm.loud, S.bark.loud, S.shout.loud];
    expect(Math.max(...d) - Math.min(...d)).toBeLessThan(5);
    for (const a of ['crickets', 'birds', 'wind', 'fridge', 'tv'] as AnyLoop[]) expect(L[a].loud, a).toBeLessThan(Math.min(...d) - 8);
  });
});

describe('balance', () => {
  it('keeps tool feedback below the loud break-in sounds', () => {
    for (const id of ['pick_tick', 'pick_set', 'dial_tick', 'dial_notch', 'hack_beep', 'hack_lock', 'hack_done', 'hack_fail', 'nightvision'] as SfxId[]) expect(S[id].loud, id).toBeLessThan(S.crowbar.loud);
    expect(S.dial_notch.loud).toBeGreaterThan(S.dial_tick.loud + 3); expect(S.pick_set.loud).toBeGreaterThan(S.pick_tick.loud + 3);
  });
  it('makes being detected louder than being suspected', () => { expect(S.detected.loud).toBeGreaterThan(S.suspicious.loud + 3); });
  it('leaves nothing inaudible', () => { for (const id of Object.keys(SFX) as SfxId[]) expect(S[id].loud, id).toBeGreaterThan(-45); });
  it('keeps the engine audible on small speakers', () => { expect(L.engine.loud).toBeGreaterThan(-28); });
});
