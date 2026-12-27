export interface Heard { gain: number; pan: number; cutoff: number }
/** Level, stereo position and dullness of a source relative to what the camera looks at. `detour` is the extra metres sound travels around or through walls. */
export function hear(dx: number, dz: number, levels: number, azimuth: number, reach: number, detour: number): Heard {
  const d = Math.hypot(dx, dz) + levels * 4, near = Math.max(0, d - 1.5);
  const gain = (1 / (1 + (near / reach) ** 1.7)) * Math.exp(-detour / 26) * Math.min(1, Math.max(0, (reach * 9 - d) / (reach * 2)));
  const side = dx * Math.cos(azimuth) - dz * Math.sin(azimuth);
  return { gain, pan: Math.max(-0.85, Math.min(0.85, side / 15)), cutoff: Math.max(320, 19000 * Math.exp(-detour / 4.5 - d / 90)) };
}
/** Playback rate for a source whose distance changes at `v` m/s (positive = leaving). Stronger than life, because the street is short. */
export const doppler = (v: number) => Math.max(0.8, Math.min(1.25, 130 / (130 + Math.max(-25, Math.min(25, v)))));
