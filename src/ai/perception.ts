import type { NoiseKind } from '../core/types';

/** Stealth arithmetic, kept free of world state so it can be tuned and tested on its own. */
export interface Exposure {
  /** Light falling on the player, 0-1. */
  light: number;
  crouch: boolean;
  /** Metres per second. */
  speed: number;
  /** Player's own flashlight is lit. */
  torch: boolean;
  /** 0 in the open, 1 pressed against a bush or hedge. */
  cover: number;
  heavy: boolean;
  hidden: boolean;
  inVehicle: boolean;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** How visible the player is, 0-1. Standing still in full light is 1; crouched in the dark by a bush is about 0.02. */
export function visibilityOf(e: Exposure): number {
  if (e.hidden) return 0;
  if (e.inVehicle) return clamp(0.08 + e.light * 0.25 + (e.speed > 0.5 ? 0.3 : 0));
  let v = 0.05 + 0.95 * clamp(e.light) ** 0.85;
  v *= e.crouch ? 0.52 : 1;
  v *= e.speed < 0.15 ? 0.78 : e.speed > 3.2 ? 1.35 : 1;
  if (e.heavy) v *= 1.15;
  v *= 1 - 0.65 * clamp(e.cover) * (e.crouch ? 1 : 0.35);
  if (e.torch) v = Math.max(v + 0.2, 0.5);
  return clamp(v);
}

/** Distance at which someone with the given eyesight can start to notice the player. Drawn vision cones use the same number. */
export const sightReach = (range: number, visibility: number) => range * (0.3 + 0.7 * Math.sqrt(clamp(visibility)));

export interface SightInput {
  distance: number;
  /** Angle between where the watcher faces and the player, radians. */
  angle: number;
  fov: number;
  range: number;
  visibility: number;
  /** Line of sight is clear. */
  clear: boolean;
}
/** Detection gained per second, 0 when the player is not perceivable. */
export function detectionRate(s: SightInput): number {
  if (!s.clear || s.visibility <= 0) return 0;
  const off = Math.abs(s.angle), reach = sightReach(s.range, s.visibility), close = s.distance < 1.7;
  if (off > s.fov / 2) return s.distance < 1 ? 0.45 : 0;
  if (s.distance > reach) return 0;
  if (s.visibility < 0.05 && !close) return 0;
  const centre = 1 - 0.45 * clamp((off / (s.fov / 2) - 0.45) / 0.55);
  return (0.08 + 1.9 * s.visibility) * (1 - 0.72 * (s.distance / reach)) * centre + (close ? 1 - s.distance / 2.6 : 0);
}

/** How much a sound at full loudness raises suspicion; 1 or more is acted on immediately. */
export const NOISE_WEIGHT: Record<NoiseKind, number> = {
  footstep: 0.3, pick_fail: 0.45, crowbar: 1.6, glass: 1.7, door: 0.32, drop: 1, engine: 0, horn: 0.45, alarm: 1.5, bark: 0.4, shout: 1.8, breaker: 0.6, search: 0.35,
};
/** Suspicion from a sound: `distance` is the propagated distance, `radius` its open-air carry. */
export function hearing(kind: NoiseKind, distance: number, radius: number, asleep: boolean): number {
  // Sleep hides small sounds; something breaking or an alarm carries through it.
  const reach = radius * (asleep ? (NOISE_WEIGHT[kind] >= 1.5 ? 0.85 : 0.55) : 1);
  if (distance >= reach) return 0;
  const loud = 1 - distance / reach;
  return NOISE_WEIGHT[kind] * (0.35 + 0.65 * loud) * (asleep && kind === 'footstep' ? 0.4 : 1);
}
