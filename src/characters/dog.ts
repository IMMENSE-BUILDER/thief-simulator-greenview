import * as THREE from 'three';
import type { Pose } from '../core/types';
import { BODY_MATERIAL, SKIN_DEPTH, SkinBuilder, shade, type Ring } from './mesh';
import { solveLimb, type Rig } from './rig';

const D = { pelvis: 0, chest: 1, neck: 2, head: 3, jaw: 4, tail1: 5, tail2: 6, fl: 7, fr: 10, hl: 13, hr: 16 } as const;
const leg = (x: number, y: number, z: number, parent: number, base: number, b = 0.2): { parent: number; p: number[] }[] => [{ parent, p: [x, y, z] }, { parent: base, p: [x, y - 0.2, z] }, { parent: base + 1, p: [x, y - 0.2 - b, z] }];
const JOINTS: { parent: number; p: number[] }[] = [
  { parent: -1, p: [0, 0.53, -0.28] }, { parent: 0, p: [0, 0.54, 0.05] }, { parent: 1, p: [0, 0.6, 0.31] }, { parent: 2, p: [0, 0.76, 0.43] }, { parent: 3, p: [0, 0.735, 0.47] },
  { parent: 0, p: [0, 0.56, -0.4] }, { parent: 5, p: [0, 0.5, -0.58] },
  ...leg(0.085, 0.48, 0.24, 1, 7, 0.19), ...leg(-0.085, 0.48, 0.24, 1, 10, 0.19), ...leg(0.085, 0.5, -0.3, 0, 13), ...leg(-0.085, 0.5, -0.3, 0, 16),
];
const TAN = 0xa87848, BLACK = 0x1c1815, CREAM = 0xc9a477;

let geometry: THREE.BufferGeometry | null = null;
function build(): THREE.BufferGeometry {
  if (geometry) return geometry;
  const b = new SkinBuilder(), fur = { rough: 0.95, segs: 18 };
  const saddle = (a: number, _i: number, p: THREE.Vector3) => (-Math.cos(a) > 0.15 + 0.12 * Math.sin(p.z * 34) ? BLACK : Math.cos(a) > 0.75 ? CREAM : TAN);
  const shag = (a: number, i: number, p: THREE.Vector3) => { const w = 0.004 * Math.sin(a * 9 + i * 2.3); p.x += w * Math.sin(a); p.y -= w * Math.cos(a); };
  b.loft(([[-0.43, 0.54, 0.05, 0.06, 0], [-0.4, 0.545, 0.085, 0.09, 0], [-0.32, 0.545, 0.115, 0.115, 0], [-0.2, 0.545, 0.112, 0.108, 0.2], [-0.08, 0.545, 0.115, 0.112, 0.5], [0.04, 0.54, 0.13, 0.135, 0.85], [0.15, 0.532, 0.14, 0.158, 1], [0.25, 0.54, 0.132, 0.155, 1], [0.33, 0.56, 0.105, 0.125, 1], [0.38, 0.585, 0.07, 0.085, 1]] as const).map(([z, y, rx, rz, w]): Ring => ({ z, y, rx, rz, bone: [D.pelvis, D.chest, w] })), { axis: 'z', ...fur, segs: 22, paint: saddle, warp: shag });
  // neck with a ruff, running up and forward
  b.loft(([[0.52, 0.24, 0.12, 0.125, 0], [0.6, 0.29, 0.115, 0.12, 0.3], [0.67, 0.345, 0.095, 0.1, 0.8], [0.735, 0.39, 0.08, 0.085, 1], [0.78, 0.42, 0.07, 0.07, 1]] as const).map(([y, z, rx, rz, w], i): Ring => ({ y, z, rx, rz, bone: i < 4 ? [D.chest, D.neck, w] : [D.neck, D.head, 0.7] })), { ...fur, paint: (a) => (Math.cos(a) < 0.1 ? BLACK : Math.cos(a) > 0.7 ? CREAM : TAN), warp: (a, i, p) => { const w = 1 + 0.05 * Math.sin(a * 8 + i * 2); p.x *= w; } });
  // skull, muzzle, jaw
  b.loft(([[0.36, 0.785, 0.035, 0.035], [0.38, 0.79, 0.062, 0.058], [0.425, 0.795, 0.074, 0.066], [0.47, 0.79, 0.068, 0.058], [0.505, 0.775, 0.047, 0.044], [0.55, 0.765, 0.037, 0.034], [0.6, 0.758, 0.032, 0.028], [0.625, 0.756, 0.022, 0.02]] as const).map(([z, y, rx, rz]) => ({ z, y, rx, rz })), { axis: 'z', bone: D.head, ...fur, paint: (a, i) => (i >= 4 ? (i >= 5 || Math.cos(a) < 0.3 ? BLACK : TAN) : Math.cos(a) < -0.75 ? shade(TAN, 0.6) : TAN) });
  b.loft(([[0.45, 0.738, 0.035, 0.016], [0.52, 0.732, 0.029, 0.014], [0.585, 0.731, 0.022, 0.011], [0.605, 0.733, 0.012, 0.007]] as const).map(([z, y, rx, rz]) => ({ z, y, rx, rz })), { axis: 'z', bone: D.jaw, ...fur, color: 0x2a211b, segs: 12 });
  b.ball(0, 0.744, 0.54, 0.016, 0.006, 0.045, { color: 0xb5545a, rough: 0.35 }, D.jaw, 8);
  b.ball(0, 0.766, 0.629, 0.015, 0.012, 0.01, { color: 0x080808, rough: 0.18 }, D.head, 9);
  for (const x of [-1, 1]) {
    b.ball(x * 0.043, 0.808, 0.487, 0.0095, 0.0095, 0.008, { color: 0x20130a, rough: 0.08 }, D.head, 8); b.box(x * 0.041, 0.824, 0.482, 0.022, 0.007, 0.012, { color: CREAM, rough: 0.9 }, D.head, [0.3, x * 0.4, 0]);
    b.loft([{ y: 0.835, rx: 0.03, rz: 0.017 }, { y: 0.87, rx: 0.026, rz: 0.012 }, { y: 0.905, rx: 0.014, rz: 0.007 }, { y: 0.925, rx: 0.003, rz: 0.003 }].map((r, i) => ({ ...r, x: x * (0.047 + i * 0.004), z: 0.405 + i * 0.002 })), { bone: D.head, ...fur, segs: 10, paint: (a, i) => (Math.cos(a) > 0.35 && i < 3 ? 0x8a5f4a : BLACK) });
    for (const t of [0.6, 0.575]) b.box(x * 0.018, 0.741, t, 0.004, 0.01, 0.004, { color: 0xeee8da, rough: 0.3 }, D.head);
  }
  // tail
  b.loft(([[-0.71, 0.42, 0.012, 0.012, 1], [-0.66, 0.44, 0.032, 0.036, 1], [-0.56, 0.49, 0.042, 0.05, 0.6], [-0.47, 0.54, 0.036, 0.042, 0.1], [-0.4, 0.565, 0.03, 0.034, 0]] as const).map(([z, y, rx, rz, w]): Ring => ({ z, y, rx, rz, bone: [D.tail1, D.tail2, w] })), { axis: 'z', ...fur, segs: 12, paint: (a, i) => (Math.cos(a) < 0.2 || i < 2 ? BLACK : TAN), warp: shag });
  // legs
  for (const [base, hind] of [[D.fl, false], [D.fr, false], [D.hl, true], [D.hr, true]] as const) {
    const [x, y0, z] = JOINTS[base].p, y1 = JOINTS[base + 1].p[1], y2 = JOINTS[base + 2].p[1], k = hind ? 1.25 : 1, parent = JOINTS[base].parent, tone = (_a: number, i: number) => (i > 7 ? shade(TAN, 0.8) : i < 3 ? CREAM : TAN);
    b.loft([
      { y: y2 - 0.075, rx: 0.026, rz: 0.028, bone: base + 2 }, { y: y2 - 0.04, rx: 0.024, rz: 0.026, bone: base + 2 }, { y: y2, rx: 0.026, rz: 0.03, bone: [base + 1, base + 2, 0.5] }, { y: y2 + 0.05, rx: 0.026, rz: 0.03, bone: base + 1 }, { y: y1 - 0.04, rx: 0.031 * k, rz: 0.038 * k, bone: [base, base + 1, 0.85] },
      { y: y1, rx: 0.036 * k, rz: 0.045 * k, bone: [base, base + 1, 0.5] }, { y: y1 + 0.06, rx: 0.043 * k, rz: 0.057 * k, bone: base }, { y: y0 - 0.05, rx: 0.052 * k, rz: 0.078 * k, bone: base }, { y: y0 + 0.02, rx: 0.052 * k, rz: 0.085 * k, bone: [base, parent, 0.3] }, { y: y0 + 0.07, rx: 0.036 * k, rz: 0.06 * k, bone: parent },
    ].map((r) => ({ ...r, x, z }) as Ring), { ...fur, segs: 14, paint: tone });
    b.loft(([[-0.03, 0.026, 0.02], [0.0, 0.032, 0.026], [0.035, 0.034, 0.022], [0.062, 0.024, 0.013]] as const).map(([dz, rx, rz]) => ({ x, y: y2 - 0.076 + (0.022 - rz) * -0.6, z: z + dz + 0.008, rx, rz })), { axis: 'z', bone: base + 2, ...fur, color: shade(TAN, 0.85), segs: 12 });
    for (const t of [-1, 0, 1]) b.box(x + t * 0.014, y2 - 0.086, z + 0.071, 0.005, 0.008, 0.01, { color: 0x17120f, rough: 0.4 }, base + 2);
  }
  // collar with tag
  b.loft([{ y: 0.672, z: 0.35, rx: 0.103, rz: 0.108 }, { y: 0.698, z: 0.366, rx: 0.097, rz: 0.101 }], { bone: [D.neck, D.chest, 0.2], color: 0x8a1f1f, rough: 0.5, segs: 20, capStart: false, capEnd: false });
  b.ball(0, 0.655, 0.468, 0.013, 0.015, 0.005, { color: 0xd9b757, rough: 0.2, metal: 1 }, [D.neck, D.chest, 0.2], 9);
  return (geometry = b.build(1, 0.45));
}

/** Named channels blended as one vector: pelvis y/z/pitch, chest pitch, neck pitch, head pitch, tail lift, tail wag, four paws (y above ground, z, wrist pitch). */
const N = 8 + 12;
const vO = new THREE.Vector3(), vT = new THREE.Vector3(), vP = new THREE.Vector3(), qU = new THREE.Quaternion(), qL = new THREE.Quaternion(), qI = new THREE.Quaternion(), qP = new THREE.Quaternion(), eul = new THREE.Euler();
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export interface DogRig extends Rig { bark(): void }
export function createDog(): DogRig {
  const group = new THREE.Group(), root = new THREE.Group(); group.add(root);
  const bones = JOINTS.map((j) => { const b = new THREE.Bone(), p = j.parent < 0 ? [0, 0, 0] : JOINTS[j.parent].p; b.position.set(j.p[0] - p[0], j.p[1] - p[1], j.p[2] - p[2]); return b; });
  JOINTS.forEach((j, i) => { if (j.parent >= 0) bones[j.parent].add(bones[i]); });
  root.add(bones[0]);
  const mesh = new THREE.SkinnedMesh(build(), BODY_MATERIAL); mesh.customDepthMaterial = SKIN_DEPTH; mesh.castShadow = true; mesh.receiveShadow = true; mesh.boundingSphere = mesh.geometry.boundingSphere!; root.add(mesh);
  root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones), root.matrixWorld.clone());

  let pose: Pose = 'idle', speed = 0, blend = 1, phase = 0, time = Math.random() * 20, barkT = 1, yaw = 0, pitch = 0, tYaw = 0, tPitch = 0, half = 0;
  const cur = new Float32Array(N), from = new Float32Array(N), tgt = new Float32Array(N);
  const evalDog = (o: Float32Array) => {
    o.fill(0);
    const br = Math.sin(time * 2.6), v = speed, run = v > 2.6;
    o[0] = 0.505; o[4] = 0; o[5] = 0; o[6] = 0.1; o[7] = 0.25 * Math.sin(time * 2.2) * Math.max(0, Math.sin(time * 0.4));
    const paw = (i: number, y: number, z: number, p: number) => { o[8 + i * 3] = y; o[9 + i * 3] = z; o[10 + i * 3] = p; };
    paw(0, 0, 0.25, 0); paw(1, 0, 0.22, 0); paw(2, 0, -0.37, 0); paw(3, 0, -0.33, 0);
    if (pose === 'lie') {
      o[0] = 0.17; o[2] = 0; o[4] = -0.05 + 0.02 * br; o[5] = 0.25; o[6] = -0.35;
      paw(0, 0.0, 0.42, 1.2); paw(1, 0.0, 0.4, 1.2); paw(2, 0.0, -0.17, 0.9); paw(3, 0.0, -0.15, 0.9);
    } else if (pose === 'sit' || pose === 'crouch') {
      o[0] = 0.26; o[1] = 0.04; o[2] = -0.72; o[3] = 0.05; o[4] = 0.42; o[5] = 0.26 + 0.01 * br; o[6] = 0.55;
      paw(0, 0, 0.17, 0); paw(1, 0, 0.15, 0); paw(2, 0, -0.17, 0.8); paw(3, 0, -0.16, 0.8);
    } else if (v > 0.05 && (pose === 'walk' || pose === 'run' || pose === 'crouchwalk')) {
      const L = cycle(v), trot = clamp((v - 1.35) / 0.8, 0, 1), duty = run ? 0.34 : 0.63 - 0.12 * trot, st = L * duty, k = clamp(v / 1.6, 0.3, 1);
      // Four-beat walk that closes up into a two-beat diagonal trot, then a gallop.
      const off = run ? [0.0, 0.12, 0.55, 0.45] : [0, 0.5, 0.77 - 0.26 * trot, 0.27 - 0.26 * trot];
      for (let i = 0; i < 4; i++) {
        let p = phase + off[i]; p -= Math.floor(p);
        const z0 = i < 2 ? 0.24 : -0.34;
        if (p < duty) paw(i, 0, z0 + st * (0.5 - p / duty), p / duty > 0.7 ? (p / duty - 0.7) * 2.2 : 0);
        else { const s = (p - duty) / (1 - duty); paw(i, (run ? 0.13 : 0.075) * k * Math.sin(Math.PI * s), z0 + st * (-0.5 + s * s * (3 - 2 * s)), 1.1 * Math.sin(Math.PI * Math.min(1, s * 1.2)) * k + 0.6 * (1 - s) ** 3); }
      }
      const w = phase * Math.PI * 2;
      if (run) { o[0] = 0.5 + 0.045 * Math.sin(w + 0.6); o[2] = 0.16 * Math.sin(w); o[3] = -0.26 * Math.sin(w + 0.3); o[4] = 0.35 + 0.1 * Math.sin(w); o[5] = -0.25; o[6] = 0.5; }
      else { o[0] = 0.5 + 0.008 * Math.cos(w * 2); o[3] = 0.02 * Math.sin(w * 2); o[4] = 0.16 + 0.03 * Math.sin(w * 2 + 1); o[5] = -0.08; o[6] = 0.2; o[7] = 0.22 * Math.sin(w); }
    } else { o[3] = 0.006 * br; o[5] = 0.02 * br; }
  };
  const cycle = (v: number) => (v > 2.6 ? 0.9 + 0.28 * v : 0.5 + 0.28 * v);
  const apply = () => {
    const pel = bones[D.pelvis], ch = bones[D.chest], bk = barkT < 1 ? Math.sin(Math.PI * barkT) : 0;
    pel.position.set(0, cur[0] + 0.025 + bk * 0.012, -0.28 + cur[1]); pel.quaternion.setFromEuler(eul.set(cur[2] - bk * 0.04, 0, 0)); ch.quaternion.setFromEuler(eul.set(cur[3] - bk * 0.06, 0, 0));
    bones[D.neck].quaternion.setFromEuler(eul.set(cur[4] - bk * 0.18, yaw * 0.5, 0, 'YXZ')); bones[D.head].quaternion.setFromEuler(eul.set(cur[5] + pitch - bk * 0.2, yaw * 0.5, 0, 'YXZ'));
    bones[D.jaw].rotation.x = 0.1 + 0.06 * Math.max(0, Math.sin(time * 9)) * +(speed > 2) + bk * 0.55;
    bones[D.tail1].rotation.set(cur[6], cur[7], 0, 'YXZ'); bones[D.tail2].rotation.set(cur[6] * 0.7, cur[7] * 1.1, 0, 'YXZ');
    qP.copy(pel.quaternion);
    for (let i = 0; i < 4; i++) {
      const front = i < 2, base = [D.fl, D.fr, D.hl, D.hr][i], j = JOINTS[base].p, par = JOINTS[JOINTS[base].parent].p, py = cur[8 + i * 3], pz = cur[9 + i * 3], pp = cur[10 + i * 3];
      // parent frame of this limb in character space
      if (front) { vP.set(0, JOINTS[1].p[1] - JOINTS[0].p[1], JOINTS[1].p[2] - JOINTS[0].p[2]).applyQuaternion(qP).add(pel.position); qI.copy(qP).multiply(ch.quaternion).invert(); } else { vP.copy(pel.position); qI.copy(qP).invert(); }
      vO.set(j[0] - par[0], j[1] - par[1], j[2] - par[2]);
      // `pp` tips the paw about its toes: raises and pulls back the wrist or hock
      const h = 0.092; vT.set(j[0], py + h * Math.cos(pp) + 0.045 * Math.sin(pp), pz - (front ? 0.004 : 0.03) - h * Math.sin(pp) * (front ? 0.9 : 1)).sub(vP).applyQuaternion(qI);
      vP.set(j[0] * 0.3, 0, front ? -1 : 1).applyQuaternion(qI);
      solveLimb(vO, vT, vP, 0.2, front ? 0.19 : 0.2, front ? 1 : -1, qU, qL);
      bones[base].quaternion.copy(qU); bones[base + 1].quaternion.copy(qL);
      qI.invert().multiply(qU).multiply(qL).invert();
      bones[base + 2].quaternion.setFromEuler(eul.set(pp, 0, 0)).premultiply(qI);
    }
  };
  const rig: DogRig = {
    group, seat: 0, work: 0, onStep: null, get pose() { return pose; },
    setPose(p, v = 0) { speed = v; if (p === pose) return; from.set(cur); pose = p; blend = 0; },
    look(y, p = 0) { tYaw = clamp(y, -1.1, 1.1); tPitch = clamp(p, -0.5, 0.5); },
    setTorch() {}, setReach() {}, setGround() {}, setPhone() {}, setPointing() {}, dress() {}, hold() {}, torchAt: () => false,
    bark() { barkT = 0; },
    update(dt) {
      time += dt; barkT = Math.min(1, barkT + dt * 4.2);
      if (speed > 0.05) { phase += (speed * dt) / cycle(speed); const h = Math.floor(phase * 2); if (h !== half) { half = h; rig.onStep?.(); } if (phase > 1024) { phase -= 1024; half -= 2048; } }
      evalDog(tgt); blend = Math.min(1, blend + dt / (pose === 'lie' || pose === 'sit' ? 0.7 : 0.22));
      const e = blend * blend * (3 - 2 * blend); for (let i = 0; i < N; i++) cur[i] = from[i] + (tgt[i] - from[i]) * e;
      const k = 1 - Math.exp(-dt * 8); yaw += (tYaw - yaw) * k; pitch += (tPitch - pitch) * k;
      apply();
    },
    dispose() { group.removeFromParent(); mesh.skeleton.dispose(); },
  };
  evalDog(cur); rig.update(0);
  return rig;
}
