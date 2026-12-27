/** Stacks heavy loot into the cargo bay the way a person would: tall flat things on edge along the wall, boxes on the floor and on each other. */

export interface Placement { x: number; y: number; z: number; /** Quarter turn about y. */ turn: boolean }
export interface Bay { w: number; h: number; d: number }
export const VAN_BAY: Bay = { w: 1.66, h: 1.3, d: 3 };
const CELL = 0.05, GAP = 0.02;

/**
 * Positions for items of size [w, h, d], in order, inside a bay whose floor corner is the origin. x runs across the van, z from
 * the doors (0) to the bulkhead, so the load stays in view. Earlier items never move when later ones are added. An item that no longer fits goes on top of the pile.
 */
export function packBay(sizes: readonly (readonly [number, number, number])[], bay: Bay = VAN_BAY): Placement[] {
  const nx = Math.round(bay.w / CELL), nz = Math.round(bay.d / CELL), top = new Float32Array(nx * nz), out: Placement[] = [];
  for (const [w, h, d] of sizes) {
    const flat = d < 0.16, turns = flat ? [true] : [false, true];
    let best = Infinity, bi = 0, bj = 0, by = 0, bt = false, bcx = 1, bcz = 1;
    for (const turn of turns) {
      const cx = Math.min(nx, Math.ceil(((turn ? d : w) + GAP) / CELL)), cz = Math.min(nz, Math.ceil(((turn ? w : d) + GAP) / CELL));
      for (let i = 0; i + cx <= nx; i++) for (let j = 0; j + cz <= nz; j++) {
        let y = 0, sum = 0;
        for (let a = i; a < i + cx; a++) for (let b = j; b < j + cz; b++) { const t = top[a * nz + b]; sum += t; if (t > y) y = t; }
        const over = Math.max(0, y + h - bay.h), hollow = y - sum / (cx * cz);
        // Flat pieces keep to one wall, boxes to the other; low, well supported and near the doors comes first.
        const score = over * 1000 + y * (flat ? 60 : 9) + hollow * 40 + (flat ? i * 0.9 : (nx - i - cx) * 0.05) + j * 0.06;
        if (score < best) { best = score; bi = i; bj = j; by = y; bt = turn; bcx = cx; bcz = cz; }
      }
    }
    for (let a = bi; a < bi + bcx; a++) for (let b = bj; b < bj + bcz; b++) top[a * nz + b] = by + h;
    out.push({ x: (bi + bcx / 2) * CELL, y: by, z: (bj + bcz / 2) * CELL, turn: bt });
  }
  return out;
}
