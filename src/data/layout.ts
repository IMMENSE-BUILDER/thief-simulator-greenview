import type {
  Activity, FencePiece, FurnitureType, GuardDef, House, HouseId, ItemId, Level, Lock, Look, OpeningKind, Quarter, RoomKind, Surface, SurfacePatch,
} from '../core/types';

/**
 * Authoring format for houses. All coordinates are house-local: x to the right, +z toward the street,
 * origin at the lot centre. `compile.ts` turns this into world-space data.
 */
export type Side = 'n' | 's' | 'e' | 'w';
export interface PieceOpts {
  /** Props standing on top, visible. */
  on?: ItemId[];
  /** Props inside; needs opening. */
  in?: ItemId[];
  tier?: number;
  /** For wall_frame: a wall safe is hidden behind it. */
  safe?: { tier: number; in: ItemId[] };
}
/** Against a wall: [side, metres along the wall to the piece's centre, type, opts]. Free: ['c', x, z, quarter, type, opts] in local coordinates. */
export type Piece = [Side, number, FurnitureType, PieceOpts?] | ['c', number, number, Quarter, FurnitureType, PieceOpts?];

export interface RoomSrc {
  id: string; kind: RoomKind; name: string; level?: Level;
  r: [x0: number, z0: number, x1: number, z1: number];
  floor?: Surface; tint?: number;
  f?: Piece[];
}
/** [kind, x, z, wall axis, width, lock, level]. Width defaults by kind. */
export interface OpeningSrc { k: OpeningKind; x: number; z: number; a: 'x' | 'z'; w?: number; lock?: Lock; lv?: Level }
export interface ResidentSrc { name: string; look: Look; bed: string; day: [from: number, Activity, room: string | 'patio' | null, label: string][] }

export interface HouseSrc {
  id: HouseId; number: string; name: string; blurb: string; difficulty: number;
  at: [x: number, z: number, Quarter];
  /** Half width and half depth of the lot. */
  lot: [number, number];
  style: House['style'];
  rooms: RoomSrc[];
  openings: OpeningSrc[];
  stairs?: { r: [number, number, number, number]; dir: '+x' | '-x' | '+z' | '-z' }[];
  climbs?: { bottom: [number, number]; top: [number, number] }[];
  yard?: Exclude<Piece, [Side, ...unknown[]]>[];
  surfaces: { r: [number, number, number, number]; s: Surface; use: SurfacePatch['use'] }[];
  fences?: { k: FencePiece['kind']; a: 'x' | 'z'; c: number; from: number; to: number; h?: number }[];
  cctv?: { x: number; z: number; y?: number; lv?: Level; yaw: number; sweep?: number; range?: number; fov?: number; power?: string }[];
  lasers?: { r: [number, number, number, number]; lv?: Level; power?: string }[];
  breakers?: { x: number; z: number; yaw: number; power?: string; label?: string }[];
  alarm?: { x: number; z: number; yaw: number; lv?: Level; tier: number; armed: 'away' | 'night' | 'always' };
  motion?: [x: number, z: number][];
  residents: ResidentSrc[];
  guards?: (Pick<GuardDef, 'kind' | 'name' | 'from' | 'to' | 'sight' | 'pace'> & { route: [number, number, Level?][] })[];
  patio?: [number, number];
}

export const pins = (tier: number): Lock => ({ type: 'pins', tier });
export const keypad = (tier: number): Lock => ({ type: 'keypad', tier });
export const DEG = Math.PI / 180;
