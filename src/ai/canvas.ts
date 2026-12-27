import * as THREE from 'three';

/** Texture painted with Canvas2D; a blank texel where no DOM exists, so the simulation also runs headless in tests. */
export function paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture {
  if (typeof document === 'undefined') { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1); t.needsUpdate = true; return t; }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
export const FONT = '"Roboto Condensed", "Arial Narrow", sans-serif';
