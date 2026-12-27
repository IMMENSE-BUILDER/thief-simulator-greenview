/** Low-speed driving: a bicycle model with separate grip along and across the car, so the handbrake lets the rear step out. */

export interface DriveSpec {
  accel: number; brake: number; maxFwd: number; maxRev: number; wheelbase: number; /** Radians at a standstill. */ steer: number;
  /** Cornering grip, 1/s; how fast sideways motion dies. */ grip: number;
  /** Collision circles: offset along the body, radius. */ circles: readonly (readonly [number, number])[];
  halfW: number; halfL: number;
}
export const SPECS: Record<'van' | 'sports', DriveSpec> = {
  van: { accel: 4.2, brake: 9, maxFwd: 11.5, maxRev: 4, wheelbase: 3.35, steer: 0.62, grip: 9, circles: [[1.72, 0.98], [0.57, 1], [-0.57, 1], [-1.72, 1]], halfW: 1.02, halfL: 2.78 },
  sports: { accel: 7.5, brake: 13, maxFwd: 18, maxRev: 5, wheelbase: 2.64, steer: 0.58, grip: 8, circles: [[1.25, 0.94], [0, 0.97], [-1.25, 0.95]], halfW: 0.98, halfL: 2.2 },
};
export interface DriveInput { throttle: number; steer: number; handbrake: boolean }
/** `speed` is along the body, `slip` is sideways (positive to the driver's left), `wheel` is the current steering angle. */
export interface Motion { x: number; z: number; yaw: number; speed: number; slip: number; wheel: number; yawRate: number }
export const restingMotion = (x: number, z: number, yaw: number): Motion => ({ x, z, yaw, speed: 0, slip: 0, wheel: 0, yawRate: 0 });

const toward = (v: number, t: number, step: number) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));

/** Advance one step in place. `drag` is extra rolling resistance (grass, gravel), 0 on tarmac. */
export function drive(m: Motion, s: DriveSpec, i: DriveInput, dt: number, drag = 0): void {
  const sign = Math.sign(m.speed), braking = i.throttle !== 0 && sign !== 0 && Math.sign(i.throttle) !== sign && Math.abs(m.speed) > 0.25;
  if (braking) m.speed = toward(m.speed, 0, s.brake * dt);
  else if (i.throttle > 0) m.speed += s.accel * i.throttle * Math.max(0, 1 - Math.max(0, m.speed) / s.maxFwd) ** 0.6 * dt;
  else if (i.throttle < 0) m.speed += s.accel * 0.75 * i.throttle * Math.max(0, 1 + Math.min(0, m.speed) / s.maxRev) ** 0.6 * dt;
  const roll = (i.throttle === 0 ? 1.15 : 0.12) + Math.abs(m.speed) * (0.05 + drag * 0.22) + drag * 0.8;
  m.speed = toward(m.speed, 0, roll * dt);
  if (i.handbrake) m.speed = toward(m.speed, 0, s.brake * 0.62 * dt);

  // Steering lightens up when parked and tightens with speed.
  const lock = s.steer / (1 + Math.max(0, Math.abs(m.speed) - 3) * 0.13);
  m.wheel = toward(m.wheel, i.steer * lock, (i.steer ? 2.1 : 3.2) * dt);
  const want = (m.speed / s.wheelbase) * Math.tan(m.wheel) * (i.handbrake && Math.abs(m.speed) > 3 ? 1.45 : 1);
  m.yawRate += (want - m.yawRate) * (1 - Math.exp(-dt * 14));
  const turn = m.yawRate * dt;
  m.yaw += turn;
  // Momentum keeps its old direction: turning the body moves part of the forward speed into slip.
  const c = Math.cos(turn), n = Math.sin(turn), fwd = m.speed * c + m.slip * n, side = m.slip * c - m.speed * n;
  m.speed = fwd; m.slip = side * Math.exp(-dt * (i.handbrake ? s.grip * 0.22 : s.grip));
  const sy = Math.sin(m.yaw), cy = Math.cos(m.yaw);
  // Left of the heading (sin, cos) is (cos, -sin).
  m.x += (sy * m.speed + cy * m.slip) * dt; m.z += (cy * m.speed - sy * m.slip) * dt;
}

/**
 * Push the body out of whatever `resolve` says its circles overlap. Contacts off the centre line turn the car.
 * Returns the impact speed, 0 when free.
 */
export function collide(m: Motion, s: DriveSpec, resolve: (x: number, z: number, r: number, out: { x: number; z: number }) => void): number {
  let impact = 0;
  const out = scratch;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < s.circles.length; i++) {
    const off = s.circles[i][0], r = s.circles[i][1];
    const sy = Math.sin(m.yaw), cy = Math.cos(m.yaw), px = m.x + sy * off, pz = m.z + cy * off;
    resolve(px, pz, r, out);
    const dx = out.x - px, dz = out.z - pz, d = Math.hypot(dx, dz);
    if (d < 1e-4) continue;
    m.x += dx; m.z += dz;
    // Torque: cross product of the lever arm with the push, softened so walls guide instead of spin.
    m.yaw += ((off * (cy * dx - sy * dz)) / (s.halfL * s.halfL)) * 0.8;
    const nx = dx / d, nz = dz / d, vx = sy * m.speed + cy * m.slip, vz = cy * m.speed - sy * m.slip, into = -(vx * nx + vz * nz);
    if (into > 0) { impact = Math.max(impact, into); const ux = vx + nx * into * 1.12, uz = vz + nz * into * 1.12; m.speed = (sy * ux + cy * uz) * 0.985; m.slip = cy * ux - sy * uz; }
  }
  return impact;
}
const scratch = { x: 0, z: 0 };

/** Push a circle out of the body rectangle; returns false when it was clear. */
export function pushFromBody(b: { x: number; z: number; yaw: number }, s: DriveSpec, x: number, z: number, r: number, out: { x: number; z: number }): boolean {
  const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw), dx = x - b.x, dz = z - b.z, fwd = dx * sy + dz * cy, side = dx * cy - dz * sy;
  out.x = x; out.z = z;
  const qf = Math.max(-s.halfL, Math.min(s.halfL, fwd)), qs = Math.max(-s.halfW, Math.min(s.halfW, side)), ef = fwd - qf, es = side - qs, d2 = ef * ef + es * es;
  if (d2 >= r * r) return false;
  let nf = fwd, ns = side;
  if (d2 > 1e-9) { const k = r / Math.sqrt(d2); nf = qf + ef * k; ns = qs + es * k; }
  else if (s.halfL - Math.abs(fwd) < s.halfW - Math.abs(side)) nf = (fwd < 0 ? -1 : 1) * (s.halfL + r); else ns = (side < 0 ? -1 : 1) * (s.halfW + r);
  out.x = b.x + nf * sy + ns * cy; out.z = b.z + nf * cy - ns * sy;
  return true;
}

export const BODY_POINT = (b: { x: number; z: number; yaw: number }, side: number, fwd: number) => ({ x: b.x + Math.sin(b.yaw) * fwd + Math.cos(b.yaw) * side, z: b.z + Math.cos(b.yaw) * fwd - Math.sin(b.yaw) * side });
