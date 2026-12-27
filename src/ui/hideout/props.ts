import * as THREE from 'three';
import type { ItemId } from '../../core/types';
import { ITEMS } from '../../data/items';

const std = (color: number, roughness = 0.6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
export const M = {
  steel: std(0x9aa3aa, 0.35, 0.9), darkSteel: std(0x3a4148, 0.45, 0.8), black: std(0x14171a, 0.45, 0.2), rubber: std(0x101112, 0.9), paint: std(0x1d242c, 0.32, 0.55), glass: std(0x0a1016, 0.08, 0.4),
  gold: std(0xd6a545, 0.28, 1), cash: std(0x6f8d6a, 0.85), paper: std(0xd8d2c0, 0.9), card: std(0x9b7a52, 0.92), wood: std(0x6b4a30, 0.7), red: std(0x8d2b24, 0.45), blue: std(0x2f4a66, 0.5), porcelain: std(0xd5dde0, 0.18), jade: std(0x5e9a7c, 0.25), leather: std(0x4a2f20, 0.65), bulb: new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), screen: std(0x05070a, 0.12, 0.5), tail: std(0x5c0f0c, 0.3, 0, { emissive: 0x2c0504 }),
};
const unit = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 24), ball = new THREE.SphereGeometry(0.5, 20, 14);
export const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true; return m; };
export const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(unit, mat, x, y, z, w, h, d);
export const tube = (r: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(cyl, mat, x, y, z, r * 2, h, r * 2);
export const orb = (r: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(ball, mat, x, y, z, r * 2, r * 2, r * 2);

/** Loot as it sits on the hideout shelves: standing on y = 0, facing +z. */
export function lootProp(id: ItemId): THREE.Object3D {
  const d = ITEMS[id], [w, h, dp] = d.size, g = new THREE.Group();
  switch (d.category) {
    case 'art': { const tone = [0x6b5a3e, 0x3f5a62, 0x6a3d34][id === 'painting_small' ? 1 : id === 'painting_large' ? 0 : 2]; g.add(box(w, h, dp, M.gold, 0, h / 2), box(w * 0.86, h * 0.82, dp, std(tone, 0.8), 0, h / 2, 0.012), box(w * 0.5, h * 0.18, dp, std(0xc9b184, 0.85), w * 0.08, h * 0.62, 0.014), box(w * 0.86, h * 0.26, dp, std(0x2d3527, 0.85), 0, h * 0.24, 0.016)); g.rotation.x = -0.12; break; }
    case 'jewelry': if (id === 'gold_bar') { g.add(box(w, h, dp, M.gold, 0, h / 2)); break; } g.add(box(0.17, 0.05, 0.14, std(0x3a1a2c, 0.8), 0, 0.025), orb(0.026, M.gold, 0, 0.065), box(0.17, 0.12, 0.012, std(0x3a1a2c, 0.8), 0, 0.09, -0.066)); break;
    case 'watch': g.add(box(0.1, 0.07, 0.1, M.leather, 0, 0.035), tube(0.032, 0.02, M.gold, 0, 0.08)); break;
    case 'instrument': g.add(mesh(ball, M.wood, 0, h * 0.2, 0, w, h * 0.38, dp), mesh(ball, M.wood, 0, h * 0.42, 0, w * 0.74, h * 0.3, dp), box(w * 0.13, h * 0.58, dp * 0.3, M.black, 0, h * 0.7), tube(w * 0.13, dp * 0.1, M.black, 0, h * 0.34)); g.rotation.x = -0.14; break;
    case 'document': g.add(box(Math.max(w, 0.2), 0.03, 0.28, M.paper, 0, 0.015), box(0.2, 0.012, 0.26, M.blue, 0.02, 0.036, 0.01)); break;
    case 'antique': if (id === 'small_safe') g.add(box(w, h, dp, M.darkSteel, 0, h / 2), tube(0.06, 0.03, M.steel, 0, h / 2, dp / 2)); else if (/vase|egg|statu|bust|wine/.test(id)) { const mat = id === 'vase' ? M.porcelain : id === 'statuette' ? M.jade : id === 'bronze_bust' ? std(0x6b4a2a, 0.4, 0.8) : id === 'wine' ? std(0x16281c, 0.15) : std(0x9a2540, 0.2, 0.3); g.add(tube(w * 0.42, h * 0.12, M.darkSteel, 0, h * 0.06), mesh(ball, mat, 0, h * 0.45, 0, w, h * 0.68, dp), tube(w * 0.2, h * 0.34, mat, 0, h * 0.83)); } else g.add(box(w, Math.max(0.05, h), dp, M.leather, 0, Math.max(0.05, h) / 2), box(w * 0.9, 0.006, dp * 0.9, M.gold, 0, Math.max(0.05, h) + 0.003)); break;
    case 'appliance': g.add(box(w, h, dp, M.steel, 0, h / 2), box(w * 0.62, h * 0.6, 0.012, M.black, -w * 0.1, h * 0.52, dp / 2)); break;
    default: {
      if (id === 'tv32' || id === 'tv65') { g.add(box(w, h, dp * 0.6, M.black, 0, h / 2 + 0.05), box(w * 0.96, h * 0.92, 0.01, M.screen, 0, h / 2 + 0.05, dp * 0.31), box(w * 0.4, 0.05, 0.2, M.black, 0, 0.025)); break; }
      if (id === 'gaming_rig') { g.add(box(w, h, dp, M.black, 0, h / 2), box(0.006, h * 0.8, dp * 0.8, M.glass, w / 2, h / 2)); for (const y of [0.3, 0.68]) g.add(mesh(cyl, std(0x1b3b48, 0.4, 0, { emissive: 0x1d6f8a }), 0, h * y, dp / 2, w * 0.7, 0.01, w * 0.7)); g.children.slice(2).forEach((c) => { c.rotation.x = Math.PI / 2; }); break; }
      if (id === 'stereo') { g.add(box(w, h, dp, M.wood, 0, h / 2)); for (const x of [-0.3, 0.3]) { const s = tube(h * 0.3, 0.02, M.black, w * x, h / 2, dp / 2); s.rotation.x = Math.PI / 2; g.add(s); } break; }
      if (id === 'laptop') { g.add(box(w, 0.02, 0.26, M.steel, 0, 0.01), box(w, 0.24, 0.012, M.darkSteel, 0, 0.13, -0.13), box(w * 0.94, 0.21, 0.006, M.screen, 0, 0.13, -0.121)); break; }
      g.add(box(w, Math.max(0.03, h), dp, d.category === 'key' ? M.blue : M.black, 0, Math.max(0.03, h) / 2), box(w * 0.7, 0.004, dp * 0.7, M.screen, 0, Math.max(0.03, h) + 0.002));
    }
  }
  return g;
}

export function van(): THREE.Group {
  const g = new THREE.Group();
  // Side profile, nose toward +x.
  const p = new THREE.Shape(); p.moveTo(-2.45, 0.42); p.lineTo(-2.5, 1.95); p.quadraticCurveTo(-2.5, 2.16, -2.3, 2.18); p.lineTo(0.95, 2.18); p.quadraticCurveTo(1.25, 2.16, 1.4, 1.95); p.lineTo(1.92, 1.22); p.lineTo(2.55, 1.06); p.quadraticCurveTo(2.72, 1, 2.72, 0.8); p.lineTo(2.72, 0.42); p.closePath();
  const body = new THREE.ExtrudeGeometry(p, { depth: 1.76, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 4, curveSegments: 8 }); body.translate(0, 0, -0.88);
  g.add(mesh(body, M.paint, 0, 0, 0));
  for (const s of [-1, 1]) {
    const w = new THREE.Shape(); w.moveTo(0.55, 1.28); w.lineTo(0.55, 1.88); w.lineTo(1.2, 1.88); w.lineTo(1.68, 1.28); w.closePath();
    const pane = mesh(new THREE.ShapeGeometry(w), M.glass, 0, 0, s * 0.957); if (s < 0) (pane.material as THREE.Material).side = THREE.DoubleSide; g.add(pane);
    g.add(box(4.6, 0.05, 0.02, M.darkSteel, -0.1, 0.98, s * 0.955), box(0.012, 1.4, 0.012, M.black, 0.42, 1.2, s * 0.955), box(0.012, 1.4, 0.012, M.black, -0.85, 1.2, s * 0.955), box(0.16, 0.035, 0.03, M.steel, 0.58, 1.12, s * 0.965), box(0.09, 0.2, 0.22, M.black, 1.5, 1.36, s * 1.07));
    for (const x of [-1.6, 1.72]) { const tyre = tube(0.36, 0.24, M.rubber, x, 0.36, s * 0.86), rim = tube(0.2, 0.25, M.steel, x, 0.36, s * 0.865), arch = tube(0.44, 0.06, M.black, x, 0.4, s * 0.94); for (const q of [tyre, rim, arch]) { q.rotation.x = Math.PI / 2; g.add(q); } }
    // Rear doors swung open.
    const door = new THREE.Group(); door.position.set(-2.55, 1.24, s * 0.9); door.rotation.y = s * 1.95;
    door.add(box(0.06, 1.5, 0.84, M.paint, 0, 0, -s * 0.42), box(0.07, 0.42, 0.6, M.glass, 0, 0.38, -s * 0.42), box(0.07, 0.5, 0.62, M.darkSteel, 0.005, -0.34, -s * 0.42)); g.add(door);
    g.add(box(0.05, 0.34, 0.12, M.tail, -2.56, 1.05, s * 0.92), box(0.05, 0.16, 0.26, new THREE.MeshStandardMaterial({ color: 0xcdd6da, roughness: 0.15, metalness: 0.3 }), 2.79, 0.82, s * 0.68));
  }
  g.add(box(0.02, 1.44, 1.6, new THREE.MeshBasicMaterial({ color: 0x07090b }), -2.575, 1.24, 0), box(0.14, 0.18, 1.9, M.black, -2.62, 0.46, 0), box(0.14, 0.2, 1.9, M.black, 2.82, 0.5, 0), box(0.04, 0.2, 1, M.black, 2.8, 0.82, 0));
  const shield = box(0.03, 0.9, 1.6, M.glass, 1.7, 1.6, 0); shield.rotation.z = 0.62; g.add(shield);
  for (let i = 0; i < 6; i++) g.add(box(2.9, 0.025, 0.03, M.paint, -0.75, 2.26, -0.62 + i * 0.25));
  // Cargo just inside the doors.
  const cargo = new THREE.Group(); cargo.position.set(-2.62, 0.56, 0); cargo.rotation.y = -Math.PI / 2;
  const art = lootProp('painting_small'), crate = box(0.42, 0.36, 0.1, M.card, 0.42, 0.18, 0), crate2 = box(0.34, 0.28, 0.1, M.card, 0.45, 0.5, 0); art.position.set(-0.3, 0, 0); cargo.add(art, crate, crate2); g.add(cargo);
  return g;
}
