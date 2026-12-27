import * as THREE from 'three';
import type { Character, CharacterRole, Look, Pose } from '../core/types';
import { B, JOINTS, humanGeometry, type Outfit } from './human';
import { BODY_MATERIAL, SKIN_DEPTH, THIEF_MATERIAL, bevelBox } from './mesh';
import { I, cycleLength, evalPose, layerPhone, layerPoint, layerTorch, type PoseVec } from './poses';

/** Everything the AI uses beyond the shared `Character` contract. */
export interface Rig extends Character {
  readonly pose: Pose;
  /** Height of the seat under the character for `sit` and `type`. */
  seat: number;
  /** Turn the head (radians, clamped) independent of the body. */
  look(yaw: number, pitch?: number): void;
  setTorch(on: boolean): void;
  setPhone(on: boolean): void;
  setPointing(on: boolean): void;
  /** Height of the surface the hands work on in `type` and `cook`; 0 for none. */
  work: number;
  /** Put the right hand on a point in the world, such as a door handle. */
  setReach(x: number | null, y?: number, z?: number): void;
  setGround(at: ((x: number, z: number, y: number) => number) | null): void;
  /** Swap clothes: `night` is pyjamas. */
  dress(outfit: 'day' | 'night'): void;
  /** World position and direction of the torch lens; returns false when the torch is away. */
  torchAt(pos: THREE.Vector3, dir: THREE.Vector3): boolean;
  /** Called at each foot contact while moving. */
  onStep: (() => void) | null;
}

const UP = 0.28, FORE = 0.25, THIGH = 0.42, SHIN = 0.395;
const SHOULDER_L = new THREE.Vector3(0.185, 1.415 - 1.22, 0), SHOULDER_R = new THREE.Vector3(-0.185, 1.415 - 1.22, 0);
const HIP_L = new THREE.Vector3(0.092, -0.03, 0), HIP_R = new THREE.Vector3(-0.092, -0.03, 0);
const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), vX = new THREE.Vector3(), vY = new THREE.Vector3(), vZ = new THREE.Vector3();
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), eul = new THREE.Euler(), mat = new THREE.Matrix4();

/** Orientation whose -Y runs along `dir` with the hinge axis X perpendicular to the bend plane. */
function limbQuat(dir: THREE.Vector3, hinge: THREE.Vector3, out: THREE.Quaternion) {
  vY.copy(dir).negate(); vX.copy(hinge).addScaledVector(vY, -hinge.dot(vY)).normalize(); vZ.crossVectors(vX, vY);
  return out.setFromRotationMatrix(mat.makeBasis(vX, vY, vZ));
}
/**
 * Two-bone IK. `origin`, `target` and `pole` share the parent's frame; writes parent-local rotation of the upper bone and
 * upper-local rotation of the lower bone.
 */
export function solveLimb(origin: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3, a: number, b: number, sign: number, upper: THREE.Quaternion, lower: THREE.Quaternion) {
  vA.subVectors(target, origin);
  const d = Math.min(a + b - 0.0015, Math.max(Math.abs(a - b) + 0.01, vA.length()));
  vA.normalize();
  vB.copy(pole).addScaledVector(vA, -pole.dot(vA));
  if (vB.lengthSq() < 1e-6) vB.set(0, 0, -sign);
  vB.normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  vC.copy(vA).multiplyScalar(cos * a).addScaledVector(vB, sin * a);       // joint
  vD.copy(vA).multiplyScalar(d).sub(vC).normalize();                       // lower direction
  vC.normalize();
  const hinge = vB.cross(vA).multiplyScalar(-sign);
  const hx = hinge.x, hy = hinge.y, hz = hinge.z;
  limbQuat(vC, hinge, upper);
  hinge.set(hx, hy, hz);
  limbQuat(vD, hinge, lower);
  lower.premultiply(qA.copy(upper).invert());
}

let phoneGeo: THREE.BufferGeometry | null = null, torchGeo: THREE.BufferGeometry | null = null, lensGeo: THREE.BufferGeometry | null = null;
const torchMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.35, metalness: 0.7 }), phoneMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.2, metalness: 0.4, emissive: 0x9fc4ff, emissiveIntensity: 0.35 }), lensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3, 2.5) });
const torchGeometry = () => (torchGeo ??= new THREE.LatheGeometry([[0, 0.1], [0.014, 0.1], [0.015, 0.02], [0.013, -0.04], [0.021, -0.07], [0.024, -0.1], [0.021, -0.102], [0, -0.095]].map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 14));

let seeds = 1;
export function createHuman(role: Exclude<CharacterRole, 'dog'>, look?: Look): Rig {
  const variant = seeds++, seed = (variant * 1.618) % 6.28, group = new THREE.Group();
  const bones = JOINTS.map((j, i) => { const b = new THREE.Bone(), p = j.parent < 0 ? [0, 0, 0] : JOINTS[j.parent].p; b.position.set(j.p[0] - p[0], j.p[1] - p[1], j.p[2] - p[2]); b.name = `b${i}`; return b; });
  JOINTS.forEach((j, i) => { if (j.parent >= 0) bones[j.parent].add(bones[i]); });
  const root = new THREE.Group(); root.add(bones[0]); group.add(root);
  const outfitOf = (o: 'day' | 'night'): Outfit => (role === 'resident' ? o : role);
  const mesh = new THREE.SkinnedMesh(humanGeometry(outfitOf('day'), look, variant), role === 'thief' ? THIEF_MATERIAL : BODY_MATERIAL);
  mesh.customDepthMaterial = SKIN_DEPTH; mesh.castShadow = true; mesh.receiveShadow = true; mesh.boundingSphere = mesh.geometry.boundingSphere!;
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones), root.matrixWorld.clone());

  const torch = new THREE.Mesh(torchGeometry(), torchMat); torch.position.set(0.012, -0.075, 0.02); torch.visible = false; bones[B.handR].add(torch);
  const lens = new THREE.Mesh(lensGeo ??= new THREE.CircleGeometry(0.02, 14).rotateX(Math.PI / 2), lensMat); lens.position.y = -0.1; torch.add(lens);
  const phone = new THREE.Mesh(phoneGeo ??= bevelBox(0.012, 0.15, 0.072), phoneMat); phone.position.set(0.028, -0.06, 0.01); phone.visible = false; bones[B.handR].add(phone);

  const cur: PoseVec = new Float32Array(I.SIZE), from: PoseVec = new Float32Array(I.SIZE), tgt: PoseVec = new Float32Array(I.SIZE);
  const input = { phase: seed / 6.28, speed: 0, time: seed * 10, seat: 0.45, seed };
  let pose: Pose = 'idle', blend = 1, blendTime = 0.25, half = 0, held: THREE.Object3D | null = null, heldHalf = 0.3, heldSide = false;
  let kTorch = 0, kPhone = 0, kPoint = 0, torchOn = false, phoneOn = false, pointing = false, lookYaw = 0, lookPitch = 0, headYaw = 0, headPitch = 0;
  let ground: ((x: number, z: number, y: number) => number) | null = null, kGround = 0, kReach = 0, kWork = 0, workY = 0, reaching = false, lastYaw = 0, turnRate = 0, turnPhase = 0, kTurn = 0;
  const footY = [0, 0], step = [0, 0], reachAt = new THREE.Vector3(), hand = new THREE.Vector3();
  evalPose('idle', input, cur); from.set(cur);
  const holder = new THREE.Group(); bones[B.chest].add(holder);
  const upper = new THREE.Quaternion(), lower = new THREE.Quaternion(), pole = new THREE.Vector3(), target = new THREE.Vector3(), chestQ = new THREE.Quaternion();
  const rot = (b: number, at: number) => bones[b].quaternion.setFromEuler(eul.set(cur[at], cur[at + 1], cur[at + 2], 'YXZ'));

  const apply = () => {
    root.position.set(0, cur[I.rootY], cur[I.rootZ]); root.rotation.x = cur[I.rootPitch];
    const h = bones[B.hips]; h.position.set(cur[I.hip], cur[I.hip + 1] + Math.min(0, step[0], step[1]) * 0.75, cur[I.hip + 2]);
    rot(B.hips, I.hipRot); rot(B.spine, I.spine); rot(B.chest, I.chest);
    bones[B.neck].quaternion.setFromEuler(eul.set(cur[I.head] * 0.4 + headPitch * 0.4, cur[I.head + 1] * 0.4 + headYaw * 0.4, cur[I.head + 2] * 0.4, 'YXZ'));
    bones[B.head].quaternion.setFromEuler(eul.set(cur[I.head] * 0.6 + headPitch * 0.6, cur[I.head + 1] * 0.6 + headYaw * 0.6, cur[I.head + 2] * 0.6, 'YXZ'));
    // legs: ankle targets are in the character frame, so bring them into the hips frame
    qB.copy(h.quaternion).invert();
    for (const L of [true, false]) {
      const f = L ? I.footL : I.footR, sd = L ? 1 : -1, splay = cur[f + 4], o = L ? HIP_L : HIP_R, th = bones[L ? B.thighL : B.thighR], sh = bones[L ? B.shinL : B.shinR], ft = bones[L ? B.footL : B.footR];
      target.set(cur[f], cur[f + 1] + step[L ? 0 : 1], cur[f + 2]).sub(h.position).applyQuaternion(qB);
      pole.set(sd * Math.sin(splay), 0.12, Math.cos(splay)).applyQuaternion(qB);
      solveLimb(o, target, pole, THIGH, SHIN, -1, upper, lower);
      th.quaternion.copy(upper); sh.quaternion.copy(lower);
      qC.copy(h.quaternion).multiply(upper).multiply(lower).invert();
      ft.quaternion.setFromEuler(eul.set(cur[f + 3], sd * splay * 0.6, 0, 'YXZ')).premultiply(qC);
    }
    chestQ.copy(h.quaternion).multiply(bones[B.spine].quaternion).multiply(bones[B.chest].quaternion);
    const placed = kWork > 0.01 || kReach > 0.01;
    if (placed) bones[B.chest].updateWorldMatrix(true, false);
    for (const L of [true, false]) {
      const at = L ? I.handL : I.handR, sd = L ? 1 : -1, o = L ? SHOULDER_L : SHOULDER_R, out = cur[at + 3], ar = bones[L ? B.armL : B.armR], fo = bones[L ? B.foreL : B.foreR], ha = bones[L ? B.handL : B.handR];
      target.set(o.x + cur[at], o.y + cur[at + 1], o.z + cur[at + 2]);
      if (placed) {
        // Hands on real things: the worktop in front, or the handle being reached for.
        if (kWork > 0.01) {
          const t = input.time, type = pose === 'type', a = type ? 0 : t * 3.1 + seed;
          hand.set(sd * (type ? 0.11 : 0.15) + (L || type ? 0 : 0.05 * Math.cos(a)), workY + 0.055 + (type ? 0.008 * Math.sin(t * (L ? 11 : 13.7) + seed) : L ? 0 : 0.012 * Math.sin(a * 2)), (type ? 0.37 : 0.42) + (L || type ? 0 : 0.045 * Math.sin(a)));
          target.lerp(bones[B.chest].worldToLocal(group.localToWorld(hand)), kWork);
        }
        if (!L && kReach > 0.01) target.lerp(bones[B.chest].worldToLocal(hand.copy(reachAt)), kReach);
      }
      pole.set(sd * Math.min(0.9, out), -0.55, -0.75 + Math.max(0, out - 0.6) * 1.2);
      solveLimb(o, target, pole, UP, FORE, 1, upper, lower);
      ar.quaternion.copy(upper); fo.quaternion.copy(lower);
      ha.quaternion.setFromEuler(eul.set(cur[at + 4], cur[at + 5], cur[at + 6], 'YXZ'));
      if (!L && cur[I.torch] > 0.01) {
        // The torch points where the character looks, whatever the arm is doing: hand -Y goes forward and slightly down.
        qC.copy(chestQ).multiply(upper).multiply(lower).invert();
        qB.setFromEuler(eul.set(-Math.PI / 2 + 0.2, headYaw * 0.8, 0, 'YXZ')); ha.quaternion.slerp(qB.premultiply(qC), cur[I.torch]);
      }
    }
  };

  /** Feet shuffle round under a body that turns without walking: each one stays put while the other is lifted. */
  const turnInPlace = (dt: number) => {
    const yaw = group.rotation.y, d = Math.atan2(Math.sin(yaw - lastYaw), Math.cos(yaw - lastYaw)); lastYaw = yaw;
    if (dt <= 0) return;
    turnRate += (d / dt - turnRate) * (1 - Math.exp(-dt * 12));
    const on = (pose === 'idle' || pose === 'aim_light' || pose === 'phone' || pose === 'cook') && Math.abs(turnRate) > 0.35 && Math.abs(turnRate) < 14;
    kTurn += (+on - kTurn) * (1 - Math.exp(-dt * 10));
    if (kTurn < 0.01) return;
    turnPhase += Math.abs(d) / 1.1;
    for (const [at, off] of [[I.footL, 0], [I.footR, 0.5]]) {
      const p = (turnPhase + off) % 1, s = p < 0.5 ? 0.5 - p * 2 : -0.5 + (p - 0.5) * 2, a = s * 0.55 * Math.sign(turnRate) * kTurn, x = cur[at], z = cur[at + 2];
      cur[at] = x * Math.cos(a) + z * Math.sin(a); cur[at + 2] = z * Math.cos(a) - x * Math.sin(a); if (p >= 0.5) cur[at + 1] += 0.055 * Math.sin((p - 0.5) * 2 * Math.PI) * kTurn;
    }
  };
  /** Each foot rests on the tread below it, not on the slope the body follows. */
  const standOn = (dt: number) => {
    kGround += (+!!ground - kGround) * (1 - Math.exp(-dt * 10));
    if (kGround < 0.01) { step[0] = step[1] = 0; return; }
    const { x, y, z } = group.position, s = Math.sin(group.rotation.y), c = Math.cos(group.rotation.y);
    [I.footL, I.footR].forEach((at, i) => {
      const fx = cur[at], fz = cur[at + 2] + 0.05;
      if (ground) footY[i] += (ground(x + fx * c + fz * s, z + fz * c - fx * s, y) - footY[i]) * (1 - Math.exp(-dt * 20)); else footY[i] = y;
      step[i] = Math.max(-0.3, Math.min(0.3, footY[i] - y)) * kGround;
    });
  };

  const rig: Rig = {
    group, seat: 0.45, work: 0, onStep: null,
    get pose() { return pose; },
    setPose(p, speed = 0) {
      input.speed = speed;
      if (p === pose) return;
      const gait = (x: Pose) => x === 'walk' || x === 'run' || x === 'crouchwalk' || x === 'carry';
      blendTime = p === 'lie' || pose === 'lie' ? 0.9 : p === 'sit' || pose === 'sit' || p === 'type' || pose === 'type' ? 0.5 : gait(p) && gait(pose) ? 0.18 : 0.24;
      from.set(cur); pose = p; blend = 0;
    },
    look(y, p = 0) { lookYaw = Math.max(-1.25, Math.min(1.25, y)); lookPitch = Math.max(-0.6, Math.min(0.6, p)); },
    setReach(x, y = 0, z = 0) { reaching = x !== null; if (x !== null) reachAt.set(x, y, z); },
    setGround(at) { if (at && !ground) footY[0] = footY[1] = group.position.y; ground = at; },
    setTorch(on) { torchOn = on; }, setPhone(on) { phoneOn = on; }, setPointing(on) { pointing = on; },
    dress(o) { const g = humanGeometry(outfitOf(o), look, variant); if (mesh.geometry !== g) mesh.geometry = g; },
    torchAt(pos, dir) {
      if (!torch.visible) return false;
      lens.getWorldPosition(pos); dir.set(0, -1, 0).transformDirection(torch.matrixWorld);
      return true;
    },
    update(dt) {
      input.time += dt; input.seat = rig.seat;
      const v = input.speed;
      if (v > 0.05 && (pose === 'walk' || pose === 'run' || pose === 'crouchwalk' || pose === 'carry')) {
        input.phase += (v * dt) / cycleLength(pose, v);
        const h = Math.floor(input.phase * 2);
        if (h !== half) { half = h; rig.onStep?.(); }
        if (input.phase > 1024) { input.phase -= 1024; half -= 2048; }
      }
      evalPose(pose, input, tgt);
      blend = Math.min(1, blend + dt / blendTime);
      const e = blend * blend * (3 - 2 * blend);
      for (let i = 0; i < I.SIZE; i++) cur[i] = from[i] + (tgt[i] - from[i]) * e;
      const ease = 1 - Math.exp(-dt * 9), low = pose === 'crouch' || pose === 'crouchwalk';
      kTorch += (+(torchOn && !held) - kTorch) * ease; kPhone += (+phoneOn - kPhone) * ease; kPoint += (+pointing - kPoint) * ease;
      if (kTorch > 0.01) layerTorch(cur, kTorch, low);
      if (kPhone > 0.01) layerPhone(cur, kPhone);
      if (kPoint > 0.01) layerPoint(cur, kPoint, input.time);
      if (rig.work) workY = rig.work;
      kWork += (+(rig.work > 0 && (pose === 'type' || pose === 'cook')) - kWork) * ease; kReach += (+reaching - kReach) * (1 - Math.exp(-dt * 13));
      turnInPlace(dt); standOn(dt);
      headYaw += (lookYaw - headYaw) * ease; headPitch += (lookPitch - headPitch) * ease;
      if (held) {
        const z = 0.31, x = heldHalf - 0.185 + (heldSide ? 0.012 : -0.05), y = heldSide ? -0.34 : -0.4;
        for (const [at, sd] of [[I.handL, 1], [I.handR, -1]]) { cur[at] = sd * x; cur[at + 1] = y; cur[at + 2] = z; cur[at + 3] = 0.8; cur[at + 4] = -0.5; cur[at + 5] = sd * (heldSide ? 0.15 : 1.2); cur[at + 6] = sd * (heldSide ? 0 : 0.6); }
      }
      torch.visible = cur[I.torch] > 0.5; phone.visible = cur[I.phone] > 0.5 && !torch.visible;
      apply();
    },
    hold(obj) {
      if (held) { holder.remove(held); held = null; }
      if (!obj) return;
      held = obj;
      obj.position.set(0, 0, 0); obj.rotation.set(0, 0, 0); obj.updateMatrixWorld(true);
      holder.remove(obj); obj.removeFromParent();
      const box = new THREE.Box3().setFromObject(obj), size = box.getSize(vA), c = box.getCenter(vB);
      heldSide = size.x < 0.86; heldHalf = heldSide ? Math.max(0.17, size.x / 2) : 0.36;
      // Hands sit at chest-local y = 0.195 - 0.34; grip the middle of small things and the lower edge of wide ones.
      const grip = heldSide ? 0.195 - 0.34 - c.y - Math.max(0, size.y * 0.5 - 0.2) * 0.2 : 0.195 - 0.4 - 0.08 - box.min.y;
      obj.position.set(-c.x, grip, 0.2 - box.min.z);
      holder.add(obj);
    },
    dispose() { group.removeFromParent(); mesh.skeleton.dispose(); },
  };
  rig.update(0);
  return rig;
}
