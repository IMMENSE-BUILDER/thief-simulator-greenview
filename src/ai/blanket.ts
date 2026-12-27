import * as THREE from 'three';
import type { Resident } from './resident';

let geo: THREE.BufferGeometry | null = null;
/** A duvet draped over a sleeper: body swell, raised feet, and edges that fall to the mattress. */
function geometry() {
  if (geo) return geo;
  const W = 20, L = 26, g = new THREE.PlaneGeometry(1, 1, W, L).rotateX(-Math.PI / 2), p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2, v = p.getZ(i) + 0.5, z = -0.5 + v * 1.68, bulge = Math.max(0, 1 - Math.abs(u / 0.98) ** 7), knees = Math.exp(-(((v - 0.55) / 0.16) ** 2)) * 0.05, feet = Math.exp(-(((v - 0.88) / 0.09) ** 2)) * 0.17;
    const fold = 0.01 * Math.sin(u * 9 + v * 7) + 0.008 * Math.sin(v * 31 + u * 3), end = Math.min(1, (1 - v) / 0.06, v / 0.02 + 0.5);
    p.setXYZ(i, u * 0.52, 0.04 + (0.33 + knees + feet) * bulge * end + fold * end, z);
    const top = v < 0.13 ? 1.25 : 0.85 + 0.15 * bulge; c.fill(top, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  return (geo = g);
}
/** Pulls the covers up while the resident lies in bed. */
export function blanketFor(r: Resident): void {
  const tint = new THREE.Color(r.def.look.top).lerp(new THREE.Color(0xb8c0c8), 0.62), m = new THREE.Mesh(geometry(), new THREE.MeshStandardMaterial({ color: tint, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true; m.visible = false; r.rig.group.add(m); r.blanket = m;
}
