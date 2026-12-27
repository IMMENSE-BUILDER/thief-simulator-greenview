import * as THREE from 'three';

/**
 * Every part of the static world that can be cut, faded or moved has a slot: one row of a small float texture that the
 * vertex shader reads. This lets walls, roofs, doors and drawers live in a few merged meshes and still act on their own.
 *
 * texel 0: clip height (world y), alpha, angle, axis (0 y, 1 x, 2 z)
 * texel 1: pivot xyz, glow
 * texel 2: offset xyz, unused
 */
export const SLOT_TEXELS = 3;
export const MAX_SLOTS = 2048;
export const NO_CLIP = 1000;
export type Axis = 0 | 1 | 2;

export class Slots {
  readonly data = new Float32Array(MAX_SLOTS * SLOT_TEXELS * 4);
  readonly texture = new THREE.DataTexture(this.data, SLOT_TEXELS, MAX_SLOTS, THREE.RGBAFormat, THREE.FloatType);
  private count = 0;

  constructor() { this.alloc(); }

  alloc(pivot: [number, number, number] = [0, 0, 0], axis: Axis = 0): number {
    if (this.count >= MAX_SLOTS) throw new Error('world: slot table is full');
    const i = this.count++, o = i * SLOT_TEXELS * 4;
    this.data.set([NO_CLIP, 1, 0, axis, ...pivot, 1, 0, 0, 0, 0], o);
    this.texture.needsUpdate = true;
    return i;
  }
  get used() { return this.count; }
  private put(o: number, v: number) { if (this.data[o] !== Math.fround(v)) { this.data[o] = v; this.texture.needsUpdate = true; } }
  setClip(i: number, y: number) { this.put(i * 12, y); }
  setAlpha(i: number, a: number) { this.put(i * 12 + 1, a); }
  setAngle(i: number, a: number) { this.put(i * 12 + 2, a); }
  setGlow(i: number, g: number) { this.put(i * 12 + 7, g); }
  setOffset(i: number, x: number, y: number, z: number) { this.put(i * 12 + 8, x); this.put(i * 12 + 9, y); this.put(i * 12 + 10, z); }
  clip(i: number) { return this.data[i * 12]; }
  alpha(i: number) { return this.data[i * 12 + 1]; }
}

/** Light arriving in each room, read by the shader so lamps never leak through walls. Row 0 is outdoors. */
export const MAX_ROOMS = 128;
const ROOM_FLOATS = 20;
/** Texels per room: lamp and reach, light and fill, floor rectangle, and two standing lamps with their strength. */
export class RoomTable {
  readonly data = new Float32Array(MAX_ROOMS * ROOM_FLOATS);
  readonly texture = new THREE.DataTexture(this.data, 5, MAX_ROOMS, THREE.RGBAFormat, THREE.FloatType);
  private index = new Map<string, number>();
  add(id: string): number { const i = this.index.size + 1; if (i >= MAX_ROOMS) throw new Error('world: room table is full'); this.index.set(id, i); return i; }
  of(id: string | null | undefined): number { return (id && this.index.get(id)) || 0; }
  setLamp(i: number, x: number, y: number, z: number, radius: number) { this.data.set([x, y, z, radius], i * ROOM_FLOATS); this.texture.needsUpdate = true; }
  setRect(i: number, x0: number, z0: number, x1: number, z1: number) { this.data.set([x0, z0, x1, z1], i * ROOM_FLOATS + 8); this.texture.needsUpdate = true; }
  /** A table or floor lamp that throws its own small pool of light; a room holds two. */
  addAccent(i: number, x: number, y: number, z: number, strength: number) { for (const o of [12, 16]) if (i && !this.data[i * ROOM_FLOATS + o + 3]) { this.data.set([x, y, z, strength], i * ROOM_FLOATS + o); this.texture.needsUpdate = true; return; } }
  setLight(i: number, r: number, g: number, b: number, fill: number) {
    const o = i * ROOM_FLOATS + 4, d = this.data;
    if (Math.abs(d[o] - r) + Math.abs(d[o + 1] - g) + Math.abs(d[o + 2] - b) + Math.abs(d[o + 3] - fill) < 1e-4) return;
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = fill; this.texture.needsUpdate = true;
  }
}
