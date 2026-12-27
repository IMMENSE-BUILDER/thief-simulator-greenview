import type { SfxId } from '../core/types';
import { mulberry, type Mode, Synth } from './dsp';

export interface SfxDef {
  dur: number;
  /** How many different takes to render. */
  takes?: number;
  /** Playback level before position and volume. */
  gain: number;
  /** Metres at which it has lost half its level. */
  reach?: number;
  /** Interface sounds bypass position, room and muffling. */
  ui?: boolean;
  make(s: Synth): void;
  peak?: number;
}

const thud = (s: Synth, t: number, f: number, amp: number, decay = 0.05) => s.tone({ t, dur: decay * 6, f: [f * 1.7, f], amp, decay, attack: 0.001 });
const tick = (s: Synth, t: number, f: number, amp: number) => s.noise({ t, dur: 0.012, type: 'bp', f, q: 2.5, decay: 0.002, amp }).modal(t, [[f, 0.006, 0.5], [f * 1.62, 0.004, 0.3]], amp);
/** Heel then toe, each with its own body and texture. */
const step = (s: Synth, heel: (t: number, k: number) => void) => { heel(0.002, 1); heel(0.06 + s.rnd() * 0.035, 0.45 + s.rnd() * 0.2); };
const metal = (s: Synth, base: number, d: number): Mode[] => [1, 1.51, 2.32, 2.93, 4.17, 5.43].map((r, i) => [s.vary(base * r, 0.02), d / (1 + i * 0.55), 1 / (1 + i * 0.5)]);
const wood = (s: Synth, base: number): Mode[] => [[s.vary(base), 0.05, 1], [s.vary(base * 2.3), 0.03, 0.5], [s.vary(base * 3.9), 0.016, 0.3]];
const beep = (s: Synth, t: number, f: number, dur: number, amp = 1) => s.tone({ t, dur, f, amp, wave: 'square', attack: 0.002 }).tone({ t, dur, f: f * 2, amp: amp * 0.3 });

export const SFX: Record<SfxId, SfxDef> = {
  // ------------------------------------------------------------ footsteps
  step_grass: { dur: 0.24, takes: 6, gain: 0.34, reach: 5, make: (s) => step(s, (t, k) => { s.noise({ t, dur: 0.13, type: 'bp', f: [2600, 1300], q: 0.6, attack: 0.018, decay: 0.035, amp: 0.7 * k }); s.noise({ t: t + 0.01, dur: 0.1, type: 'hp', f: 4200, grain: 0.02, decay: 0.03, amp: 0.4 * k }); thud(s, t, 62, 0.35 * k, 0.03); }) },
  step_dirt: { dur: 0.24, takes: 6, gain: 0.5, reach: 5, make: (s) => step(s, (t, k) => { thud(s, t, 74, 0.8 * k, 0.03); s.noise({ t, dur: 0.12, type: 'bp', f: [900, 500], q: 0.7, attack: 0.006, decay: 0.03, amp: 0.8 * k }); s.noise({ t, dur: 0.1, type: 'bp', f: 2400, grain: 0.012, decay: 0.03, amp: 0.5 * k }); }) },
  step_gravel: { dur: 0.36, takes: 7, gain: 0.55, reach: 8, make: (s) => step(s, (t, k) => {
    for (let i = 0; i < 22; i++) { const at = t + s.rnd() ** 1.5 * 0.19, f = 1600 + s.rnd() * 4200; s.noise({ t: at, dur: 0.02, type: 'bp', f, q: 3, decay: 0.0035, amp: (0.3 + s.rnd()) * k }); }
    s.noise({ t, dur: 0.2, type: 'bp', f: [2300, 1200], q: 0.5, attack: 0.012, decay: 0.06, amp: 0.5 * k }); thud(s, t, 85, 0.5 * k, 0.03);
  }) },
  step_hardwood: { dur: 0.3, takes: 6, gain: 0.62, reach: 6.5, make: (s) => {
    step(s, (t, k) => { s.modal(t, wood(s, 128), 0.9 * k); s.modal(t, [[s.vary(310), 0.03, 0.4]], k); s.noise({ t, dur: 0.02, type: 'bp', f: 1700, q: 0.9, decay: 0.005, amp: 0.8 * k }); });
    if (s.rnd() < 0.34) s.tone({ t: 0.07, dur: 0.17, f: [s.vary(420, 0.2), s.vary(560, 0.2)], wave: 'saw', amp: 0.05, attack: 0.05, vib: [38, 0.05] });
  } },
  step_carpet: { dur: 0.2, takes: 5, gain: 0.32, reach: 4, make: (s) => step(s, (t, k) => { thud(s, t, 58, 0.9 * k, 0.03); s.noise({ t, dur: 0.1, type: 'lp', f: 700, attack: 0.012, decay: 0.025, amp: 0.6 * k }); }) },
  step_tile: { dur: 0.22, takes: 6, gain: 0.5, reach: 6.5, make: (s) => step(s, (t, k) => { s.noise({ t, dur: 0.02, type: 'hp', f: 2600, decay: 0.003, amp: 0.8 * k }); s.modal(t, [[s.vary(940), 0.014, 0.7], [s.vary(2150), 0.009, 0.5], [s.vary(3700), 0.006, 0.3]], k); thud(s, t, 120, 0.5 * k, 0.02); }) },
  step_concrete: { dur: 0.22, takes: 6, gain: 0.55, reach: 6, make: (s) => step(s, (t, k) => { thud(s, t, 96, 0.8 * k, 0.02); s.noise({ t, dur: 0.035, type: 'bp', f: 2100, q: 0.7, decay: 0.008, amp: 0.7 * k }); s.noise({ t: t + 0.015, dur: 0.07, type: 'hp', f: 3600, grain: 0.025, decay: 0.025, amp: 0.3 * k }); }) },
  step_asphalt: { dur: 0.22, takes: 6, gain: 0.6, reach: 6, make: (s) => step(s, (t, k) => { thud(s, t, 88, 0.8 * k, 0.022); s.noise({ t, dur: 0.06, type: 'bp', f: 1400, q: 0.6, decay: 0.015, amp: 0.8 * k }); s.noise({ t: t + 0.01, dur: 0.08, type: 'hp', f: 2800, grain: 0.03, decay: 0.03, amp: 0.35 * k }); }) },

  // ------------------------------------------------------------ locks, glass, safes
  pick_tick: { dur: 0.05, takes: 6, gain: 0.35, reach: 4, make: (s) => { tick(s, 0.001, s.vary(3900, 0.12), 1); } },
  pick_set: { dur: 0.16, takes: 4, gain: 0.7, reach: 4, make: (s) => { tick(s, 0.001, 2700, 1); s.modal(0.004, metal(s, 1850, 0.02), 0.4); thud(s, 0.004, 210, 0.7, 0.014); } },
  pick_fail: { dur: 0.34, takes: 3, gain: 0.8, reach: 5, make: (s) => { for (let i = 0; i < 5; i++) tick(s, 0.002 + i * (0.024 - i * 0.002), 3100 - i * 260, 1 - i * 0.12); s.modal(0.09, metal(s, 980, 0.05), 0.7); thud(s, 0.09, 150, 0.7, 0.03); } },
  pick_open: { dur: 0.62, gain: 0.9, reach: 5, make: (s) => { tick(s, 0.002, 2500, 0.8); s.noise({ t: 0.05, dur: 0.16, type: 'bp', f: [1200, 2600], q: 1.6, attack: 0.05, decay: 0.09, amp: 0.25 }); thud(s, 0.23, 130, 1, 0.045); s.modal(0.23, metal(s, 640, 0.07), 0.55); tick(s, 0.232, 1800, 1); s.modal(0.31, metal(s, 910, 0.05), 0.25); } },
  tension: { dur: 0.2, takes: 3, gain: 0.3, reach: 3, make: (s) => { s.noise({ dur: 0.17, type: 'bp', f: [700, 1500], q: 5, attack: 0.05, decay: 0.08, amp: 0.7 }); tick(s, 0.13, 2100, 0.5); } },
  glass_scratch: { dur: 0.26, takes: 4, gain: 0.35, reach: 4, make: (s) => { s.noise({ dur: 0.25, type: 'bp', f: [5200, 6800], q: 5, attack: 0.03, amp: 0.6 }); s.tone({ dur: 0.25, f: [2850, 3240], wave: 'saw', amp: 0.09, attack: 0.04, vib: [61, 0.03] }); s.noise({ dur: 0.25, type: 'hp', f: 6500, grain: 0.05, attack: 0.03, amp: 0.4 }); } },
  glass_pop: { dur: 0.5, gain: 0.7, reach: 5, make: (s) => { s.tone({ dur: 0.05, f: [240, 520], amp: 0.8, decay: 0.02 }); s.modal(0.03, [[1920, 0.12, 0.6], [3370, 0.09, 0.4], [5210, 0.05, 0.3]], 0.6); s.modal(0.19, [[2240, 0.07, 0.5], [4010, 0.04, 0.3]], 0.35); } },
  glass_shatter: { dur: 1.9, takes: 2, gain: 1, reach: 26, make: (s) => {
    s.noise({ dur: 0.12, type: 'hp', f: 1800, decay: 0.03, amp: 1.6 }); thud(s, 0, 170, 0.9, 0.03);
    for (let i = 0; i < 80; i++) { const at = 0.01 + s.rnd() ** 2.4 * 1.35, f = 1700 + s.rnd() ** 1.4 * 7500, a = (0.15 + s.rnd() * 0.5) * Math.exp(-at * 1.7); s.modal(at, [[f, 0.018 + s.rnd() * 0.06, a], [f * 1.58, 0.02, a * 0.5]]); }
    s.noise({ t: 0.05, dur: 1.2, type: 'hp', f: 5200, grain: 0.012, decay: 0.32, amp: 0.7 });
  } },
  crowbar: { dur: 0.95, takes: 2, gain: 1, reach: 24, make: (s) => { s.modal(0, metal(s, 420, 0.16), 0.55); s.noise({ dur: 0.06, type: 'bp', f: 2400, decay: 0.012, amp: 1 }); s.tone({ t: 0.05, dur: 0.24, f: [170, 260], wave: 'saw', amp: 0.18, attack: 0.09, vib: [47, 0.08] }); for (let i = 0; i < 9; i++) s.noise({ t: 0.27 + s.rnd() * 0.16, dur: 0.05, type: 'bp', f: 700 + s.rnd() * 2400, q: 1.4, decay: 0.01, amp: 1.2 }); thud(s, 0.3, 82, 1.5, 0.09); s.modal(0.44, metal(s, 760, 0.1), 0.25); } },
  wood_crack: { dur: 0.7, takes: 3, gain: 1, reach: 20, make: (s) => { for (let i = 0; i < 16; i++) { const at = s.rnd() ** 1.8 * 0.38; s.noise({ t: at, dur: 0.045, type: 'bp', f: 500 + s.rnd() * 3200, q: 1.6, decay: 0.008, amp: 1.3 - at * 2 }); s.modal(at, wood(s, 210 + s.rnd() * 260), 0.35); } thud(s, 0.01, 78, 1.3, 0.09); } },
  dial_tick: { dur: 0.04, takes: 6, gain: 0.22, reach: 3, make: (s) => { tick(s, 0.001, s.vary(2300, 0.05), 1); } },
  dial_notch: { dur: 0.14, takes: 3, gain: 0.55, reach: 3, make: (s) => { thud(s, 0.001, 190, 1, 0.022); s.modal(0.001, metal(s, 720, 0.03), 0.35); tick(s, 0.03, 1300, 0.4); } },
  safe_open: { dur: 1.5, gain: 0.95, reach: 7, make: (s) => { thud(s, 0.01, 105, 1, 0.05); s.modal(0.01, metal(s, 330, 0.14), 0.45); s.noise({ t: 0.14, dur: 0.28, type: 'bp', f: [420, 900], q: 2, attack: 0.08, amp: 0.3 }); thud(s, 0.42, 64, 1.4, 0.13); s.modal(0.42, metal(s, 210, 0.22), 0.5); s.tone({ t: 0.62, dur: 0.75, f: [118, 92], wave: 'saw', amp: 0.09, attack: 0.25, vib: [9, 0.06] }); s.noise({ t: 0.62, dur: 0.75, type: 'bp', f: [300, 210], q: 3, attack: 0.2, amp: 0.35 }); } },
  hack_beep: { dur: 0.07, takes: 3, gain: 0.16, reach: 4, make: (s) => { beep(s, 0, s.vary(1480, 0.06), 0.055); } },
  hack_lock: { dur: 0.16, gain: 0.17, reach: 4, make: (s) => { beep(s, 0, 990, 0.05); beep(s, 0.065, 1480, 0.08); } },
  hack_done: { dur: 0.52, gain: 0.14, reach: 5, make: (s) => { [880, 1175, 1760].forEach((f, i) => beep(s, i * 0.09, f, i === 2 ? 0.24 : 0.08)); } },
  hack_fail: { dur: 0.46, gain: 0.3, reach: 5, make: (s) => { beep(s, 0, 233, 0.17); beep(s, 0.21, 196, 0.22); } },

  // ------------------------------------------------------------ doors and handling
  door_open: { dur: 0.75, takes: 3, gain: 0.6, reach: 7, make: (s) => { tick(s, 0.002, 1700, 0.8); thud(s, 0.01, 160, 0.7, 0.025); s.modal(0.02, metal(s, 820, 0.03), 0.25); s.noise({ t: 0.1, dur: 0.5, type: 'bp', f: [260, 420], q: 1, attack: 0.18, amp: 0.25 }); if (s.rnd() < 0.7) s.tone({ t: 0.16, dur: 0.36, f: [s.vary(310, 0.2), s.vary(460, 0.2)], wave: 'saw', amp: 0.07, attack: 0.12, vib: [27, 0.09] }); } },
  door_close: { dur: 0.42, takes: 3, gain: 0.75, reach: 8, make: (s) => { s.noise({ dur: 0.09, type: 'bp', f: [240, 420], attack: 0.07, amp: 0.3 }); thud(s, 0.09, 84, 1.2, 0.06); s.modal(0.09, wood(s, 175), 0.6); tick(s, 0.11, 1500, 0.8); s.modal(0.115, metal(s, 890, 0.03), 0.3); } },
  door_locked: { dur: 0.4, takes: 2, gain: 0.7, reach: 6, make: (s) => { [0.002, 0.11, 0.19].forEach((t, i) => { s.modal(t, metal(s, 700, 0.028), 0.6 - i * 0.12); thud(s, t, 135, 0.8 - i * 0.15, 0.022); tick(s, t, 1900, 0.6); }); } },
  garage_door: { dur: 2.6, gain: 0.95, reach: 16, make: (s) => { s.noise({ dur: 2.45, type: 'bp', f: [190, 330], q: 1.1, attack: 0.25, amp: 0.7 }); s.tone({ dur: 2.45, f: 98, wave: 'saw', amp: 0.13, attack: 0.3, vib: [6, 0.02] }); for (let i = 0; i < 17; i++) { const t = 0.12 + i * 0.137; s.modal(t, metal(s, 240 + (i % 3) * 40, 0.05), 0.42); s.noise({ t, dur: 0.04, type: 'bp', f: 1500, decay: 0.01, amp: 0.5 }); } thud(s, 2.42, 60, 1.6, 0.05); } },
  drawer: { dur: 0.46, takes: 3, gain: 0.5, reach: 5, make: (s) => { s.noise({ dur: 0.3, type: 'bp', f: [420, 900], q: 0.9, attack: 0.07, amp: 0.6 }); s.noise({ t: 0.02, dur: 0.28, type: 'bp', f: 2300, grain: 0.02, attack: 0.05, amp: 0.4 }); thud(s, 0.29, 140, 0.9, 0.03); s.modal(0.29, wood(s, 260), 0.5); } },
  pickup: { dur: 0.26, takes: 4, gain: 0.5, reach: 5, make: (s) => { s.noise({ dur: 0.16, type: 'bp', f: [1100, 3000], q: 0.7, attack: 0.05, decay: 0.05, amp: 0.7 }); s.noise({ t: 0.12, dur: 0.1, type: 'bp', f: 1500, attack: 0.02, decay: 0.03, amp: 0.4 }); tick(s, 0.13, 2600, 0.25); } },
  pickup_heavy: { dur: 0.5, takes: 2, gain: 0.7, reach: 6, make: (s) => { s.noise({ dur: 0.3, type: 'bp', f: [320, 760], q: 0.8, attack: 0.12, amp: 0.7 }); thud(s, 0.05, 92, 0.8, 0.05); s.modal(0.24, wood(s, 150), 0.4); s.voice({ t: 0.12, dur: 0.26, f0: [98, 112, 88], formants: [[420, 5, 1], [1050, 7, 0.4]], breath: 0.5, amp: 0.25 }); } },
  drop_heavy: { dur: 0.6, takes: 2, gain: 0.95, reach: 12, make: (s) => { thud(s, 0.002, 56, 1.6, 0.09); s.noise({ dur: 0.09, type: 'bp', f: 900, q: 0.5, decay: 0.03, amp: 2.2 }); s.modal(0.002, wood(s, 170), 1.4); s.modal(0.08, metal(s, 380, 0.05), 0.22); thud(s, 0.13, 68, 0.6, 0.04); } },
  store: { dur: 0.5, takes: 2, gain: 0.7, reach: 7, make: (s) => { s.noise({ dur: 0.16, type: 'bp', f: [380, 620], attack: 0.06, amp: 0.5 }); thud(s, 0.16, 74, 1.2, 0.06); s.modal(0.16, metal(s, 168, 0.12), 0.4); } },
  breaker: { dur: 0.95, gain: 0.95, reach: 12, make: (s) => { thud(s, 0.002, 92, 1.4, 0.05); s.modal(0.002, metal(s, 520, 0.05), 0.55); s.noise({ dur: 0.02, type: 'bp', f: 2600, decay: 0.004, amp: 1.4 }); s.tone({ t: 0.03, dur: 0.85, f: [120, 38], wave: 'saw', amp: 0.28, decay: 0.3 }); s.tone({ t: 0.03, dur: 0.7, f: [240, 70], amp: 0.2, decay: 0.24 }); } },
  jammer: { dur: 1, gain: 0.6, reach: 9, make: (s) => { s.tone({ dur: 0.3, f: [320, 4200], amp: 0.5, attack: 0.1 }); s.noise({ t: 0.26, dur: 0.65, type: 'bp', f: [5200, 1400], q: 0.8, decay: 0.2, amp: 1 }); s.tone({ t: 0.26, dur: 0.6, f: [58, 41], amp: 0.8, decay: 0.2 }); s.noise({ t: 0.3, dur: 0.6, type: 'hp', f: 3000, grain: 0.01, decay: 0.25, amp: 0.8 }); } },
  switch: { dur: 0.09, takes: 2, gain: 0.5, reach: 5, make: (s) => { tick(s, 0.001, 2300, 1); thud(s, 0.002, 230, 0.6, 0.012); tick(s, 0.022, 3000, 0.4); } },
  flashlight: { dur: 0.08, takes: 2, gain: 0.4, reach: 4, make: (s) => { tick(s, 0.001, 3300, 0.8); tick(s, 0.03, 2400, 1); } },
  nightvision: { dur: 1.1, gain: 0.16, reach: 3, make: (s) => { tick(s, 0.001, 2700, 0.6); s.tone({ t: 0.03, dur: 1, f: [900, 7600], amp: 0.4, attack: 0.4, decay: 0.35 }); s.noise({ t: 0.03, dur: 0.8, type: 'hp', f: 6000, attack: 0.3, decay: 0.2, amp: 0.2 }); } },
  hide: { dur: 0.55, takes: 3, gain: 0.5, reach: 5, make: (s) => { s.noise({ dur: 0.45, type: 'bp', f: [700, 1700], q: 0.6, attack: 0.12, decay: 0.12, amp: 0.8 }); s.noise({ t: 0.2, dur: 0.3, type: 'bp', f: [1700, 600], q: 0.6, attack: 0.08, decay: 0.08, amp: 0.6 }); thud(s, 0.3, 88, 0.6, 0.035); } },
  climb: { dur: 0.7, takes: 3, gain: 0.6, reach: 7, make: (s) => { [0.01, 0.3].forEach((t) => { thud(s, t, 105, 0.9, 0.035); s.modal(t, wood(s, 190), 0.5); s.noise({ t: t + 0.03, dur: 0.2, type: 'bp', f: [900, 1900], attack: 0.06, decay: 0.05, amp: 0.5 }); }); } },

  // ------------------------------------------------------------ voices
  bark: { dur: 0.34, takes: 5, gain: 1, reach: 22, make: (s) => { const f = s.vary(260, 0.12); s.voice({ dur: 0.2, f0: [f, f * 1.7, f * 0.8], formants: [[620, 4, 1], [1450, 5, 0.9], [2700, 5, 0.4]], breath: 0.7, rough: 0.7, attack: 0.008 }); s.noise({ dur: 0.05, type: 'bp', f: 1300, decay: 0.012, amp: 0.5 }); s.drive(2.2); } },
  growl: { dur: 1.3, takes: 2, gain: 0.7, reach: 9, make: (s) => { s.voice({ dur: 1.25, f0: [68, 82, 60], formants: [[330, 4, 1], [780, 4, 0.7], [1700, 4, 0.2]], breath: 0.45, rough: 1.2, attack: 0.2 }); for (let i = 0; i < s.out.length; i++) s.out[i] *= 0.6 + 0.4 * Math.sin((i / s.sr) * 2 * Math.PI * 23); s.drive(1.8); } },
  huh: { dur: 0.42, takes: 3, gain: 0.7, reach: 9, make: (s) => { const f = s.vary(125, 0.14); s.voice({ dur: 0.38, f0: [f, f * 1.05, f * 1.55], formants: [[620, 7, 1], [1180, 9, 0.55], [2500, 9, 0.16]], breath: 0.12 }); } },
  shout: { dur: 0.75, takes: 3, gain: 1, reach: 24, make: (s) => { const f = s.vary(205, 0.12); s.noise({ dur: 0.06, type: 'bp', f: 1700, amp: 0.4, decay: 0.03 }); s.voice({ t: 0.03, dur: 0.24, f0: [f, f * 1.2, f * 1.15], formants: [[560, 6, 1], [1750, 8, 0.7], [2600, 8, 0.4]], breath: 0.16, rough: 0.2 }); s.voice({ t: 0.27, dur: 0.45, f0: [f * 1.25, f * 1.35, f * 0.95], formants: [[760, 6, 1], [1220, 7, 0.8], [2700, 8, 0.35]], breath: 0.16, rough: 0.3 }); s.drive(1.7); } },
  phone_dial: { dur: 0.72, gain: 0.4, reach: 7, make: (s) => { [[852, 1477], [697, 1209], [697, 1209]].forEach(([a, b], i) => { s.tone({ t: i * 0.21, dur: 0.13, f: a, amp: 0.5 }).tone({ t: i * 0.21, dur: 0.13, f: b, amp: 0.5 }); }); } },
  radio: { dur: 1.1, takes: 3, gain: 0.45, reach: 9, make: (s) => { s.noise({ dur: 0.07, type: 'bp', f: 2200, amp: 0.8, decay: 0.03 }); let t = 0.09; while (t < 0.85) { const d = 0.07 + s.rnd() * 0.11, f = 110 + s.rnd() * 40; s.voice({ t, dur: d, f0: [f, f * 1.1, f * 0.9], formants: [[500 + s.rnd() * 350, 6, 1], [1200 + s.rnd() * 900, 7, 1], [2500, 6, 0.5]], breath: 0.3 }); t += d + s.rnd() * 0.04; } s.noise({ dur: 0.9, type: 'bp', f: 1900, q: 0.9, amp: 0.07 }); s.noise({ t: 0.93, dur: 0.12, type: 'bp', f: 2500, amp: 0.7, decay: 0.05 }); s.drive(2.6); } },
  whistle: { dur: 0.9, gain: 0.34, reach: 14, make: (s) => { s.tone({ dur: 0.28, f: [1500, 2300], amp: 0.8, attack: 0.04, vib: [6, 0.01] }); s.tone({ t: 0.33, dur: 0.48, f: [2350, 1450], amp: 0.8, attack: 0.04, vib: [6, 0.012] }); s.noise({ dur: 0.8, type: 'bp', f: 2600, q: 3, attack: 0.05, amp: 0.12 }); } },

  // ------------------------------------------------------------ vehicles
  car_door: { dur: 0.5, takes: 2, gain: 0.85, reach: 12, make: (s) => { s.modal(0.002, metal(s, 610, 0.03), 0.3); thud(s, 0.03, 66, 1.4, 0.07); s.noise({ t: 0.03, dur: 0.07, type: 'lp', f: 1300, decay: 0.018, amp: 0.9 }); s.modal(0.05, metal(s, 230, 0.06), 0.25); } },
  car_start: { dur: 1.7, gain: 0.85, reach: 14, make: (s) => { for (let i = 0; i < 7; i++) { const t = 0.03 + i * 0.105; s.noise({ t, dur: 0.09, type: 'bp', f: [520, 900], q: 1.8, attack: 0.02, decay: 0.03, amp: 0.8 }); thud(s, t, 74, 0.5, 0.03); } s.tone({ t: 0.03, dur: 0.75, f: [210, 260], wave: 'saw', amp: 0.12 }); s.tone({ t: 0.78, dur: 0.88, f: [92, 48], wave: 'saw', amp: 0.8, attack: 0.05, decay: 0.55 }); s.noise({ t: 0.78, dur: 0.88, type: 'lp', f: [900, 240], attack: 0.04, decay: 0.4, amp: 0.9 }); } },
  horn: { dur: 0.6, gain: 0.8, reach: 26, make: (s) => { for (const f of [392, 494]) s.tone({ dur: 0.57, f, wave: 'saw', amp: 0.45, attack: 0.012 }).tone({ dur: 0.57, f: f * 2, wave: 'square', amp: 0.15, attack: 0.012 }); s.drive(1.6); } },

  // ------------------------------------------------------------ interface
  ui_click: { dur: 0.05, takes: 3, gain: 0.3, ui: true, make: (s) => { tick(s, 0.001, 2100, 0.8); thud(s, 0.001, 320, 0.5, 0.008); } },
  ui_open: { dur: 0.24, gain: 0.32, ui: true, make: (s) => { s.noise({ dur: 0.2, type: 'bp', f: [500, 2600], q: 0.8, attack: 0.07, decay: 0.06, amp: 0.8 }); tick(s, 0.13, 1500, 0.5); } },
  ui_close: { dur: 0.22, gain: 0.3, ui: true, make: (s) => { s.noise({ dur: 0.18, type: 'bp', f: [2300, 450], q: 0.8, attack: 0.04, decay: 0.05, amp: 0.8 }); thud(s, 0.1, 160, 0.5, 0.02); } },
  cash: { dur: 0.95, gain: 0.55, ui: true, make: (s) => { s.noise({ dur: 0.05, type: 'bp', f: 1700, decay: 0.012, amp: 0.8 }); for (let i = 0; i < 6; i++) s.noise({ t: 0.03 + i * 0.032, dur: 0.035, type: 'bp', f: 3300, q: 0.7, attack: 0.008, decay: 0.01, amp: 0.45 }); s.modal(0.26, [[2093, 0.17, 0.6], [4186, 0.1, 0.3], [5587, 0.07, 0.2]]); thud(s, 0.26, 130, 0.5, 0.03); } },
  deny: { dur: 0.28, gain: 0.4, ui: true, make: (s) => { s.tone({ dur: 0.1, f: 196, wave: 'tri', amp: 0.8, decay: 0.06 }); s.tone({ t: 0.12, dur: 0.14, f: 147, wave: 'tri', amp: 0.8, decay: 0.07 }); } },
  contract: { dur: 0.8, gain: 0.5, ui: true, make: (s) => { s.noise({ dur: 0.15, type: 'bp', f: [2700, 1300], attack: 0.03, decay: 0.05, amp: 0.4 }); thud(s, 0.17, 92, 1.2, 0.05); s.noise({ t: 0.17, dur: 0.06, type: 'lp', f: 1900, decay: 0.012, amp: 1 }); s.modal(0.17, wood(s, 220), 0.4); } },
  busted: { dur: 2.6, gain: 0.8, ui: true, make: (s) => { thud(s, 0, 46, 1.6, 0.35); for (const f of [73.4, 110, 116.5]) s.tone({ dur: 2.5, f: [f, f * 0.94], wave: 'saw', amp: 0.34, attack: 0.01, decay: 0.9 }); s.modal(0.3, metal(s, 1240, 0.06), 0.35); for (let i = 0; i < 7; i++) tick(s, 0.32 + i * 0.022, 3000, 0.45); s.modal(0.5, metal(s, 1100, 0.07), 0.3); } },
  detected: { dur: 1.3, gain: 0.75, ui: true, make: (s) => { for (const f of [311, 329.6, 466.2, 622]) s.tone({ dur: 1.2, f: [f, f * 1.03], wave: 'saw', amp: 0.42, attack: 0.004, decay: 0.3 }); thud(s, 0, 58, 0.8, 0.12); s.noise({ dur: 0.1, type: 'hp', f: 2400, decay: 0.03, amp: 0.4 }); } },
  suspicious: { dur: 1.1, gain: 0.5, ui: true, make: (s) => { for (const f of [185, 196, 277]) s.tone({ dur: 1.05, f, wave: 'tri', amp: 0.35, attack: 0.18, decay: 0.35, vib: [5.5, 0.006] }); thud(s, 0, 70, 0.6, 0.08); } },
};

/** Render one take. Pure, so it can be tested without a browser. */
export function renderSfx(id: SfxId, take: number, sr: number): Float32Array {
  const d = SFX[id];
  let seed = take * 7919 + 17;
  for (const c of id) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  const s = new Synth(d.dur, sr, mulberry(seed));
  d.make(s);
  return s.finish(d.peak ?? 0.9);
}
