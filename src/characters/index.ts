import * as THREE from 'three';
import type { Character, CharacterRole, Look } from '../core/types';

/** Placeholder capsule. Replaced by the stealth subsystem's articulated characters. */
export function createCharacter(role: CharacterRole, look?: Look): Character {
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 1.1), new THREE.MeshStandardMaterial({ color: look?.top ?? (role === 'thief' ? 0x22252b : 0x2c4a80) }));
  body.position.y = 0.85; group.add(body);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.3), body.material); nose.position.set(0, 1.4, 0.3); group.add(nose);
  let held: THREE.Object3D | null = null;
  return {
    group, setPose(p) { group.scale.y = p.startsWith('crouch') ? 0.6 : 1; }, update() {},
    hold(o) { if (held) group.remove(held); held = o; if (o) { o.position.set(0, 1, 0.5); group.add(o); } },
    dispose() { group.removeFromParent(); },
  };
}
