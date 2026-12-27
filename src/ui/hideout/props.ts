import * as THREE from 'three';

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
