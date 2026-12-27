import type { Pose } from '../core/types';

/** Indices into a pose vector. Hands are offsets from the shoulder in the chest frame, feet are ankle positions in the character frame. */
export const I = {
  rootY: 0, rootZ: 1, rootPitch: 2, hip: 3, hipRot: 6, spine: 9, chest: 12, head: 15,
  handL: 18, outL: 21, rotL: 22, handR: 25, outR: 28, rotR: 29, footL: 32, pitchL: 35, splayL: 36, footR: 37, pitchR: 40, splayR: 41,
  torch: 42, phone: 43, SIZE: 44,
} as const;
export type PoseVec = Float32Array;

const HIP = 0.93, ANKLE = 0.085;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const set = (o: PoseVec, i: number, ...v: number[]) => { for (let k = 0; k < v.length; k++) o[i + k] = v[k]; };

/** Metres travelled per full gait cycle (two steps). The rig advances its phase by distance over this, so planted feet do not slide. */
export function cycleLength(pose: Pose, v: number): number {
  if (pose === 'run') return 1.15 + 0.3 * v;
  if (pose === 'crouchwalk') return 0.62 + 0.24 * v;
  if (pose === 'carry') return 0.6 + 0.3 * v;
  return 0.82 + 0.28 * v;
}
export const dutyOf = (pose: Pose) => (pose === 'run' ? 0.36 : pose === 'crouchwalk' ? 0.62 : pose === 'carry' ? 0.63 : 0.58);

/** Ankle path for a foot at phase p. During stance it moves back at exactly walking speed. */
function foot(o: PoseVec, at: number, pitchAt: number, p: number, x: number, stance: number, duty: number, lift: number, amp: number, z0: number) {
  p -= Math.floor(p);
  let z: number, y = ANKLE, pitch: number;
  if (p < duty) {
    const s = p / duty;
    z = stance * (0.5 - s);
    pitch = s < 0.18 ? -0.38 * amp * (1 - s / 0.18) : s > 0.62 ? 0.95 * amp * smooth((s - 0.62) / 0.38) : 0;
  } else {
    const s = (p - duty) / (1 - duty), e = s + Math.sin(2 * Math.PI * s) * -0.09;
    z = stance * (-0.5 + e);
    y += lift * Math.sin(Math.PI * Math.min(1, s * 1.12)) ** 1.2 * (1 - 0.35 * s);
    pitch = s < 0.55 ? 0.95 * amp * (1 - smooth(s / 0.55)) + 0.25 * amp * Math.sin(Math.PI * s) : -0.38 * amp * smooth((s - 0.55) / 0.45);
  }
  if (pitch > 0) { y += 0.135 * Math.sin(pitch); z += 0.135 * (1 - Math.cos(pitch)); } else y += 0.05 * Math.sin(-pitch);
  set(o, at, x, y, z + z0); o[pitchAt] = pitch;
}

const armsDown = (o: PoseVec) => { set(o, I.handL, 0.045, -0.515, 0.03, 0.4, 0.05, 0.15, 0); set(o, I.handR, -0.045, -0.515, 0.03, 0.4, 0.05, -0.15, 0); };
const stand = (o: PoseVec) => { set(o, I.hip, 0, HIP - 0.012, 0); set(o, I.footL, 0.105, ANKLE, 0.02, 0, 0.14); set(o, I.footR, -0.105, ANKLE, -0.015, 0, 0.14); };

/** Seat height for `sit` and `type`; set by the rig before evaluation. */
export interface PoseInput { phase: number; speed: number; time: number; seat: number; seed: number }

export function evalPose(pose: Pose, q: PoseInput, o: PoseVec): void {
  o.fill(0);
  const { phase: ph, speed: v, time: t, seed } = q, w = Math.PI * 2 * ph, breath = Math.sin(t * 1.5 + seed), idle = Math.sin(t * 0.43 + seed * 2);
  armsDown(o); stand(o);
  switch (pose) {
    case 'walk': case 'run': case 'crouchwalk': case 'carry': {
      const run = pose === 'run', cr = pose === 'crouchwalk', carry = pose === 'carry', duty = dutyOf(pose), k = clamp(v / (run ? 4.6 : cr ? 1.3 : 1.9), 0, 1.25), L = cycleLength(pose, v) * duty * (v > 0.05 ? 1 : 0);
      const lift = (run ? 0.26 : cr ? 0.1 : carry ? 0.07 : 0.1) * k, amp = clamp(L / 0.75, 0, 1) * (cr ? 0.75 : 1), z0 = run ? -0.05 : cr ? 0.03 : 0;
      const wide = cr ? 0.115 : run ? 0.055 : carry ? 0.11 : 0.075;
      foot(o, I.footL, I.pitchL, ph, wide, L, duty, lift, amp, z0); foot(o, I.footR, I.pitchR, ph + 0.5, -wide, L, duty, lift, amp, z0);
      o[I.splayL] = o[I.splayR] = cr ? 0.24 : 0.08;
      const s = Math.sin(w), c = Math.cos(w), c2 = Math.cos(2 * w + (run ? 1.9 : 0.7));
      // Hips drop at double support, sway over the planted foot, and counter-rotate against the shoulders.
      const drop = (run ? 0.075 : 0.022 + 0.03 * k) + (cr ? 0.36 : carry ? 0.07 : 0);
      set(o, I.hip, 0.018 * s * (run ? 0.6 : 1), HIP - drop - c2 * (run ? 0.034 : 0.016) * k, cr ? -0.09 : run ? 0 : 0.01);
      set(o, I.hipRot, run ? 0.16 : cr ? 0.42 : 0.03 * k, -0.12 * c * k, 0.035 * s * k);
      set(o, I.spine, run ? 0.1 : cr ? 0.3 : 0.02, 0.08 * c * k, -0.03 * s * k); set(o, I.chest, run ? 0.06 : cr ? 0.16 : 0, 0.15 * c * k, -0.015 * s * k);
      set(o, I.head, run ? -0.24 : cr ? -0.72 : -0.03, -0.11 * c * k, 0);
      const a = (run ? 0.85 : cr ? 0.3 : 0.48) * k, bend = run ? 0.36 : cr ? 0.41 : 0.5, off = run ? 0.06 : cr ? 0.5 : 0.04;
      for (const sd of [1, -1]) {
        const th = off - sd * a * c, at = sd > 0 ? I.handL : I.handR;
        const r = run ? bend + 0.06 * -sd * c : bend, fwd = Math.max(0, th);
        set(o, at, sd * (0.05 - (run ? 0.09 : 0.02) * fwd), -Math.cos(th) * r - (run ? 0 : 0) + fwd * 0.03, Math.sin(th) * r + (run ? 0.1 : 0.02));
        o[at + 3] = run ? 0.28 : 0.4; o[at + 4] = run ? 0.1 : 0.06; o[at + 5] = sd * 0.15;
      }
      if (carry) {
        o[I.spine] = -0.1; o[I.chest] = -0.07; o[I.head] = 0.1;
        set(o, I.handL, 0.09, -0.36, 0.3, 0.75, -0.2, 0.7, 0.1); set(o, I.handR, -0.09, -0.36, 0.3, 0.75, -0.2, -0.7, -0.1);
      }
      break;
    }
    case 'idle': case 'phone': case 'aim_light': {
      o[I.hip] = 0.016 * idle; o[I.hip + 1] += -0.004 + 0.0025 * breath; o[I.hipRot + 2] = 0.022 * idle; o[I.spine + 2] = -0.02 * idle; o[I.chest] = -0.015 * breath; o[I.chest + 2] = -0.01 * idle;
      o[I.head] = 0.03 + 0.03 * Math.sin(t * 0.31 + seed); o[I.head + 1] = 0.25 * Math.sin(t * 0.27 + seed * 3) * Math.max(0, Math.sin(t * 0.11 + seed));
      o[I.handL + 1] += 0.006 * breath; o[I.handR + 1] += 0.006 * breath;
      if (pose === 'phone') { o[I.phone] = 1; o[I.head] = 0.06; o[I.head + 1] = 0.12 * idle; o[I.head + 2] = -0.1; set(o, I.handL, 0.0, -0.3 + 0.03 * Math.sin(t * 2.2), 0.24 + 0.04 * Math.sin(t * 1.7), 0.5, -0.1, 0.5, 0); }
      if (pose === 'aim_light') { o[I.torch] = 1; o[I.hipRot + 1] = 0.12; }
      break;
    }
    case 'crouch': case 'pick': {
      const pick = pose === 'pick';
      set(o, I.hip, 0, 0.5 + 0.004 * breath, -0.13); set(o, I.hipRot, 0.42, 0.1, 0); set(o, I.spine, 0.32, 0, 0); set(o, I.chest, 0.2 + 0.012 * breath, 0, 0); set(o, I.head, -0.78, 0.18 * Math.sin(t * 0.5 + seed), 0);
      set(o, I.footL, 0.13, ANKLE, 0.17, 0, 0.3); set(o, I.footR, -0.125, ANKLE + 0.1, -0.2, 0.75, 0.24);
      set(o, I.handL, 0.0, -0.36, 0.26, 0.7, -0.2, 0.5, 0); set(o, I.handR, 0.0, -0.4, 0.22, 0.7, -0.2, -0.4, 0);
      if (pick) {
        set(o, I.hip, 0, 0.56, -0.12); o[I.spine] = 0.18; o[I.chest] = 0.08; o[I.head] = -0.36; o[I.head + 2] = 0.12;
        const j = Math.sin(t * 9) * Math.max(0, Math.sin(t * 1.3)) * 0.008;
        set(o, I.handL, -0.12, -0.13, 0.4, 0.8, -0.5, 0.5, 0.4); set(o, I.handR, 0.11 + j, -0.11 + j, 0.4, 0.8, -0.5 + j * 14, -0.5, -0.4 + j * 20);
      }
      break;
    }
    case 'sit': case 'type': {
      const seat = q.seat, type = pose === 'type';
      set(o, I.hip, 0, seat + 0.075, -0.06); set(o, I.hipRot, -0.14, 0, 0); set(o, I.spine, -0.06, 0.03 * idle, 0); set(o, I.chest, 0.04 - 0.012 * breath, 0, 0.01 * idle); set(o, I.head, 0.14, 0.12 * idle, 0.02 * idle);
      const reach = Math.min(0.44, 0.34 + Math.max(0, 0.5 - seat) * 0.6), fy = Math.max(ANKLE, seat - 0.4);
      set(o, I.footL, 0.13, fy, reach, 0, 0.12); set(o, I.footR, -0.13, fy, reach - 0.05, 0, 0.12);
      set(o, I.handL, -0.03, -0.38, 0.26, 0.55, 0.1, 0.5, 0.2); set(o, I.handR, 0.03, -0.38, 0.25, 0.55, 0.1, -0.5, -0.2);
      if (type) { set(o, I.hipRot, 0.02, 0, 0); o[I.spine] = 0.08; o[I.chest] = 0.1; o[I.head] = 0.02; const a = Math.sin(t * 11 + seed) * 0.012, b = Math.sin(t * 13.7) * 0.012; set(o, I.handL, -0.06 + a * 0.5, -0.27 + a, 0.4, 0.6, 0.15 + a * 8, 0.9, 0.1); set(o, I.handR, 0.06 + b * 0.5, -0.27 + b, 0.4, 0.6, 0.15 + b * 8, -0.9, -0.1); }
      break;
    }
    case 'lie': {
      const b = Math.sin(t * 1.05 + seed);
      set(o, I.rootPitch, -Math.PI / 2); o[I.rootY] = 0.13; o[I.rootZ] = 0.86;
      set(o, I.hip, 0, HIP, 0.0); set(o, I.chest, -0.02 * b, 0, 0); set(o, I.spine, 0.02, 0.05, 0); set(o, I.head, 0.2, 0.42 * Math.sign(Math.sin(t * 0.05 + seed)), 0);
      set(o, I.footL, 0.12, ANKLE + 0.02, 0.03, 0.55, 0.4); set(o, I.footR, -0.1, ANKLE + 0.09, 0.05, 0.5, 0.35);
      set(o, I.handL, -0.1, -0.3, 0.16 + 0.004 * b, 0.9, 0, 1.1, 0.2); set(o, I.handR, -0.09, -0.46, 0.05, 0.4, 0.05, -0.2, 0);
      break;
    }
    case 'cook': {
      const a = t * 3.1 + seed;
      o[I.hip] = 0.014 * idle; o[I.hipRot] = 0.05; o[I.spine] = 0.09; o[I.chest] = 0.09; o[I.head] = 0.32; o[I.head + 1] = 0.15 * idle; o[I.chest + 1] = 0.06 * Math.sin(a * 0.5);
      set(o, I.handL, -0.02, -0.33, 0.33, 0.6, -0.1, 0.8, 0.2); set(o, I.handR, 0.05 + 0.05 * Math.cos(a), -0.29 + 0.012 * Math.sin(a * 2), 0.36 + 0.05 * Math.sin(a), 0.65, 0, -0.7, -0.1);
      break;
    }
    case 'climb': {
      const s = Math.sin(t * 6.2), c = Math.cos(t * 6.2);
      set(o, I.hip, 0.02 * s, HIP - 0.13 + 0.02 * c, -0.12); set(o, I.hipRot, 0.12, 0.1 * s, 0.08 * s); set(o, I.spine, 0.1, 0, -0.06 * s); set(o, I.head, -0.4, 0, 0);
      set(o, I.footL, 0.13, 0.26 + 0.17 * s, 0.17, 0.35, 0.3); set(o, I.footR, -0.13, 0.26 - 0.17 * s, 0.17, 0.35, 0.3);
      set(o, I.handL, -0.02, 0.22 - 0.2 * s, 0.33, 0.6, -0.9, 0, 0); set(o, I.handR, 0.02, 0.22 + 0.2 * s, 0.33, 0.6, -0.9, 0, 0);
      break;
    }
    case 'cuffed': {
      set(o, I.hipRot, 0.1, 0, 0); set(o, I.spine, 0.12, 0, 0); set(o, I.chest, 0.1, 0.03 * idle, 0); set(o, I.head, 0.42, 0.1 * idle, 0);
      set(o, I.handL, -0.15, -0.42, -0.2, 0.9, 0, -1.2, 0); set(o, I.handR, 0.15, -0.42, -0.2, 0.9, 0, 1.2, 0);
      break;
    }
  }
  if (o[I.phone]) set(o, I.handR, 0.045, 0.1, 0.105, 1.7, 0, 0.5, 0);
}

/** Holding a lit flashlight in the right hand, layered over any pose. */
export function layerTorch(o: PoseVec, k: number, crouched: boolean): void {
  const t = crouched ? [0.03, -0.2, 0.36, 0.7] : [0.02, -0.24, 0.35, 0.6];
  for (let i = 0; i < 4; i++) o[I.handR + i] += (t[i] - o[I.handR + i]) * k;
  o[I.torch] = Math.max(o[I.torch], k);
}
/** Phone held to the ear while the legs do something else. */
export function layerPhone(o: PoseVec, k: number): void {
  const t = [0.045, 0.1, 0.105, 1.7, 0, 0.5, 0];
  for (let i = 0; i < 7; i++) o[I.handR + i] += (t[i] - o[I.handR + i]) * k;
  o[I.head + 2] -= 0.1 * k; o[I.phone] = Math.max(o[I.phone], k);
}
/** Arm thrown out, pointing and shouting. */
export function layerPoint(o: PoseVec, k: number, time: number): void {
  const t = [0.12, 0.02 + 0.03 * Math.sin(time * 9), 0.48, 0.5, 0, 0, 0];
  for (let i = 0; i < 7; i++) o[I.handL + i] += (t[i] - o[I.handL + i]) * k;
  o[I.chest + 1] -= 0.25 * k; o[I.spine] += 0.08 * k;
}
