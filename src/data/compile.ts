import {
  STORY_H, WALL_T,
  type Activity, type FencePiece, type Furniture, type FurnitureType, type House, type HouseId, type ItemId, type Level, type LightSource, type Lock,
  type Loot, type Opening, type OpeningKind, type Quarter, type Rect, type Room, type ScheduleBlock, type Spot, type Stair, type SurfacePatch, type WallPiece,
} from '../core/types';
import { FURNITURE } from './furniture';
import { HOUSE_SOURCES } from './houses';
import { ITEMS } from './items';
import { pins, type HouseSrc, type Piece, type PieceOpts, type Side } from './layout';

const WIDTH: Record<OpeningKind, number> = { door: 1, window: 1.2, arch: 1.6, garage: 3, vault: 1.2, gate: 1.1, glassdoor: 1.8 };
const NO_LOCK: Lock = { type: 'none', tier: 0 };
const EPS = 0.001;
const SIDE_QUARTER: Record<Side, Quarter> = { n: 0, w: 1, s: 2, e: 3 };
const ANCHORS: Partial<Record<Activity, FurnitureType[]>> = {
  sleep: ['bed_double', 'bed_single'], tv: ['sofa', 'theater_seat', 'armchair'], read: ['armchair', 'sofa', 'office_chair'], work_home: ['office_chair', 'desk', 'gaming_desk'],
  game: ['office_chair', 'gaming_desk'], cook: ['stove', 'counter'], breakfast: ['dining_table', 'island', 'counter'], eat: ['dining_table', 'island', 'counter'], shower: ['shower', 'bathtub', 'sink'],
};

export function frame(src: Pick<HouseSrc, 'at'>) {
  const [cx, cz, q] = src.at;
  const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q];
  const pt = (x: number, z: number) => ({ x: cx + x * c + z * s, z: cz - x * s + z * c });
  return {
    pt,
    quarter: (k: number) => ((k + q) % 4) as Quarter,
    yaw: (y: number) => y + (q * Math.PI) / 2,
    axis: (a: 'x' | 'z'): 'x' | 'z' => (q % 2 ? (a === 'x' ? 'z' : 'x') : a),
    rect: ([x0, z0, x1, z1]: readonly number[]): Rect => {
      const a = pt(x0, z0), b = pt(x1, z1);
      return { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z) };
    },
    dir: (d: Stair['dir']): Stair['dir'] => {
      const v = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[d];
      const wx = Math.round(v[0] * c + v[1] * s), wz = Math.round(-v[0] * s + v[1] * c);
      return wx ? (wx > 0 ? '+x' : '-x') : wz > 0 ? '+z' : '-z';
    },
  };
}

function buildWalls(houseId: HouseId, rooms: Room[], openings: Opening[]): WallPiece[] {
  const out: WallPiece[] = [];
  for (const level of [0, 1] as Level[]) for (const axis of ['x', 'z'] as const) {
    const lv = rooms.filter((r) => r.level === level);
    const lo = axis === 'x' ? 'z0' : 'x0', hi = axis === 'x' ? 'z1' : 'x1', s0 = axis === 'x' ? 'x0' : 'z0', s1 = axis === 'x' ? 'x1' : 'z1';
    for (const c of new Set(lv.flatMap((r) => [r[lo], r[hi]]))) {
      const neg = lv.filter((r) => Math.abs(r[hi] - c) < EPS), pos = lv.filter((r) => Math.abs(r[lo] - c) < EPS);
      const cuts = [...new Set([...neg, ...pos].flatMap((r) => [r[s0], r[s1]]))].sort((a, b) => a - b);
      let last: WallPiece | null = null;
      for (let i = 0; i + 1 < cuts.length; i++) {
        const mid = (cuts[i] + cuts[i + 1]) / 2;
        const n = neg.find((r) => r[s0] < mid && r[s1] > mid), p = pos.find((r) => r[s0] < mid && r[s1] > mid);
        if (!n && !p) { last = null; continue; }
        const nIn = n && n.kind !== 'balcony', pIn = p && p.kind !== 'balcony';
        const kind = nIn && pIn ? 'interior' : nIn || pIn ? 'exterior' : 'rail';
        if (last && last.roomNeg === (n?.id ?? null) && last.roomPos === (p?.id ?? null)) { last.a1 = cuts[i + 1]; continue; }
        last = { houseId, level, kind, axis, c, a0: cuts[i], a1: cuts[i + 1], roomNeg: n?.id ?? null, roomPos: p?.id ?? null, openings: [] };
        out.push(last);
      }
    }
  }
  for (const o of openings) {
    if (o.kind === 'gate') continue;
    const along = o.axis === 'x' ? o.x : o.z, c = o.axis === 'x' ? o.z : o.x;
    const w = out.find((p) => p.level === o.level && p.axis === o.axis && Math.abs(p.c - c) < EPS && p.a0 <= along - o.width / 2 && p.a1 >= along + o.width / 2);
    if (!w) throw new Error(`${houseId}: opening ${o.id} (${o.kind}) does not lie on a single wall`);
    w.openings.push(o);
    w.openings.sort((a, b) => (o.axis === 'x' ? a.x - b.x : a.z - b.z));
    o.rooms = [w.roomNeg, w.roomPos];
    o.exterior = w.kind === 'exterior';
  }
  return out;
}

export function compileHouse(src: HouseSrc): House {
  const F = frame(src);
  const id = src.id;
  const rid = (r: string) => `${id}.${r}`;

  const rooms: Room[] = src.rooms.map((r) => ({
    id: rid(r.id), houseId: id, name: r.name, kind: r.kind, level: r.level ?? 0, floor: r.floor ?? 'hardwood', tint: r.tint ?? 0xd9cfbd, ...F.rect(r.r),
  }));
  let n = 0;
  const mkOpening = (kind: OpeningKind, x: number, z: number, a: 'x' | 'z', width: number, lock: Lock, level: Level): Opening => ({
    id: `${id}.o${n++}`, houseId: id, kind, level, ...F.pt(x, z), axis: F.axis(a), width, exterior: true, lock, rooms: [null, null],
    locked: lock.type !== 'none', open: kind === 'arch', broken: false, swing: kind === 'arch' ? 1 : 0,
  });
  const openings = src.openings.map((o) => mkOpening(o.k, o.x, o.z, o.a, o.w ?? WIDTH[o.k], o.lock ?? NO_LOCK, o.lv ?? 0));
  const walls = buildWalls(id, rooms, openings);

  // ---- furniture and loot
  const furniture: Furniture[] = [];
  const loot: Loot[] = [];
  const addLoot = (item: ItemId, f: Furniture, inside: boolean, i: number, count: number) => {
    const slide = count > 1 ? (i / (count - 1) - 0.5) * Math.max(0, f.spec.w - 0.4) : 0;
    const onWall = f.spec.y !== undefined;
    loot.push({
      id: `${id}.l${loot.length}`, item, houseId: id, roomId: f.roomId!, level: f.level,
      x: f.x + Math.cos(f.yaw) * slide, z: f.z - Math.sin(f.yaw) * slide,
      y: f.level * STORY_H + (onWall ? f.spec.y! : f.spec.top ?? f.spec.h * 0.5), yaw: f.yaw, container: inside ? f.id : null, taken: false,
    });
  };
  const addPiece = (type: FurnitureType, x: number, z: number, q: number, roomId: string | null, level: Level, o: PieceOpts = {}): Furniture => {
    const quarter = F.quarter(q);
    const f: Furniture = {
      id: `${id}.f${furniture.length}`, type, houseId: id, roomId, level, ...F.pt(x, z), yaw: (quarter * Math.PI) / 2, quarter, spec: FURNITURE[type],
      tier: o.tier ?? 0, conceals: null, opened: false, moved: false,
    };
    furniture.push(f);
    o.on?.forEach((it, i) => addLoot(it, f, false, i, o.on!.length));
    o.in?.forEach((it, i) => addLoot(it, f, true, i, o.in!.length));
    if (o.safe) f.conceals = addPiece('wall_safe', x, z, q, roomId, level, { tier: o.safe.tier, in: o.safe.in }).id;
    if (type === 'dining_table' || type === 'patio_table') {
      const chair = type === 'dining_table' ? 'dining_chair' : 'patio_chair';
      for (const [dx, dz, cq] of [[0, f.spec.d / 2 + 0.2, 2], [0, -f.spec.d / 2 - 0.2, 0]] as const) for (const off of type === 'dining_table' ? [-0.42, 0.42] : [dx]) {
        const [lx, lz] = q % 2 ? [dz, off] : [off, dz];
        addPiece(chair, x + lx, z + lz, q % 2 ? (dz > 0 ? 3 : 1) : cq, roomId, level);
      }
    }
    return f;
  };
  const place = (p: Piece, r: HouseSrc['rooms'][number] | null) => {
    const roomId = r ? rid(r.id) : null, level = r?.level ?? 0;
    if (p[0] === 'c') { const [, x, z, q, type, o] = p; addPiece(type, x, z, q, roomId, level, o); return; }
    const [side, t, type, o] = p;
    const [x0, z0, x1, z1] = r!.r, inset = WALL_T / 2 + 0.02 + FURNITURE[type].d / 2;
    const at = { n: [x0 + t, z0 + inset], s: [x0 + t, z1 - inset], w: [x0 + inset, z0 + t], e: [x1 - inset, z0 + t] }[side];
    addPiece(type, at[0], at[1], SIDE_QUARTER[side], roomId, level, o);
  };
  for (const r of src.rooms) r.f?.forEach((p) => place(p, r));
  src.yard?.forEach((p) => place(p as Piece, null));
  // Desk chairs are pulled up until whoever sits there can reach the keyboard.
  for (const c of furniture) if (c.type === 'office_chair') {
    const sx = Math.round(Math.sin(c.yaw)), sz = Math.round(Math.cos(c.yaw));
    const gap = (t: Furniture) => (t.x - c.x) * sx + (t.z - c.z) * sz - ((t.quarter + c.quarter) % 2 ? t.spec.w : t.spec.d) / 2, aside = (t: Furniture) => Math.abs((t.x - c.x) * sz) + Math.abs((t.z - c.z) * sx);
    const desk = furniture.filter((t) => t.roomId === c.roomId && t.type.endsWith('desk') && gap(t) > 0.34 && gap(t) < 1.6 && aside(t) < 0.7).sort((a, b) => gap(a) - gap(b))[0];
    if (desk) { const by = gap(desk) - 0.34; c.x += sx * by; c.z += sz * by; }
  }

  // ---- fences with gates
  const fences: FencePiece[] = [];
  for (const f of src.fences ?? []) {
    const gates: [number, number, Lock][] = [];
    if (f.k === 'iron') for (const s of src.surfaces) { if (s.r[1] < f.c && s.r[3] > f.c) gates.push([(s.r[0] + s.r[2]) / 2, s.r[2] - s.r[0], pins(2)]); }
    else if (f.a === 'x' && f.c > -10) gates.push([(f.from + f.to) / 2, WIDTH.gate, NO_LOCK]);
    let at = f.from;
    const piece = (a: number, b: number) => {
      const r = f.a === 'x' ? F.rect([a, f.c, b, f.c]) : F.rect([f.c, a, f.c, b]);
      const axis = F.axis(f.a);
      fences.push({ houseId: id, kind: f.k, axis, c: axis === 'x' ? r.z0 : r.x0, a0: axis === 'x' ? r.x0 : r.z0, a1: axis === 'x' ? r.x1 : r.z1, h: f.h ?? 1.8 });
    };
    for (const [c, w, lock] of gates.sort((a, b) => a[0] - b[0])) { piece(at, c - w / 2); openings.push(mkOpening('gate', c, f.c, 'x', w, lock, 0)); at = c + w / 2; }
    piece(at, f.to);
  }

  // ---- lights
  const light = (kind: LightSource['kind'], key: string, x: number, y: number, z: number, level: Level, radius: number, intensity: number, color: number, room: string | null, on: boolean): LightSource =>
    ({ id: `${id}.${key}`, kind, houseId: id, roomId: room, level, ...F.pt(x, z), y: y + level * STORY_H, radius, intensity, color, on, power: src.breakers?.at(-1)?.power ?? 'main' });
  const lights: LightSource[] = src.rooms.filter((r) => r.kind !== 'balcony').map((r) => light('room', `lamp.${r.id}`, (r.r[0] + r.r[2]) / 2, 2.4, (r.r[1] + r.r[3]) / 2, r.level ?? 0, Math.hypot(r.r[2] - r.r[0], r.r[3] - r.r[1]) * 0.75, 1, 0xffd9a0, rid(r.id), false));
  src.openings.forEach((o, i) => { if (o.k === 'door' && !(o.lv ?? 0) && openings[i].exterior) lights.push(light('porch', `porch${i}`, o.x + (o.a === 'x' ? 0.9 : 0), 2.2, o.z + Math.sign(o.z) * 0.35, 0, 4.5, 0.55, 0xffc98a, null, o.z > 0)); });
  src.motion?.forEach(([x, z], i) => lights.push(light('motion', `motion${i}`, x, 2.7, z + 0.3, 0, 9, 1.1, 0xeaf2ff, null, false)));

  // ---- people
  const spotIn = (room: string, act: Activity): { spot: Spot; anchor: Furniture | null } => {
    const r = rooms.find((q) => q.id === rid(room));
    if (!r) throw new Error(`${id}: schedule uses unknown room ${room}`);
    const kinds = ANCHORS[act] ?? [];
    const anchor = kinds.map((k) => furniture.find((f) => f.roomId === r.id && f.type === k)).find(Boolean) ?? null;
    const reach = anchor ? anchor.spec.d / 2 + 0.45 : 0;
    return { anchor, spot: anchor ? { x: anchor.x + Math.sin(anchor.yaw) * reach, z: anchor.z + Math.cos(anchor.yaw) * reach, level: r.level } : { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2, level: r.level } };
  };
  const residents = src.residents.map((p, i) => ({
    id: `${id}.p${i}`, houseId: id, name: p.name, look: p.look,
    schedule: p.day.map(([from, activity, room, label]): ScheduleBlock => {
      if (room === null) return { from, activity, label, spot: null, roomId: null, anchor: null };
      if (room === 'patio') return { from, activity, label, spot: { ...F.pt(...(src.patio ?? [0, -10])), level: 0 }, roomId: null, anchor: null };
      const { spot, anchor } = spotIn(room, activity);
      return { from, activity, label, spot, roomId: rid(room), anchor: anchor?.id ?? null };
    }),
  }));

  const inside = rooms.filter((r) => r.kind !== 'balcony');
  return {
    id, number: src.number, name: src.name, blurb: src.blurb, difficulty: src.difficulty, stories: rooms.some((r) => r.level === 1) ? 2 : 1,
    center: { x: src.at[0], z: src.at[1] }, quarter: src.at[2], lot: F.rect([-src.lot[0], -src.lot[1], src.lot[0], src.lot[1]]),
    footprint: { x0: Math.min(...inside.map((r) => r.x0)), z0: Math.min(...inside.map((r) => r.z0)), x1: Math.max(...inside.map((r) => r.x1)), z1: Math.max(...inside.map((r) => r.z1)) },
    style: src.style, rooms, walls, openings, furniture, loot, lights, residents, fences,
    stairs: (src.stairs ?? []).map((s) => ({ houseId: id, dir: F.dir(s.dir), ...F.rect(s.r) })),
    climbs: (src.climbs ?? []).map((c, i) => ({ id: `${id}.c${i}`, houseId: id, bottom: { ...F.pt(...c.bottom), level: 0 }, top: { ...F.pt(...c.top), level: 1 } })),
    surfaces: src.surfaces.map((s): SurfacePatch => ({ surface: s.s, use: s.use, ...F.rect(s.r) })),
    cctv: (src.cctv ?? []).map((c, i) => ({ id: `${id}.cam${i}`, houseId: id, level: c.lv ?? 0, ...F.pt(c.x, c.z), y: (c.y ?? 3) + (c.lv ?? 0) * STORY_H, yaw: F.yaw(c.yaw), sweep: c.sweep ?? 0.8, period: 9 + i, fov: c.fov ?? 0.9, range: c.range ?? 10, power: c.power ?? 'main' })),
    lasers: (src.lasers ?? []).map((l, i) => { const a = F.pt(l.r[0], l.r[1]), b = F.pt(l.r[2], l.r[3]); return { id: `${id}.laser${i}`, houseId: id, level: l.lv ?? 0, x0: a.x, z0: a.z, x1: b.x, z1: b.z, power: l.power ?? 'main' }; }),
    breakers: (src.breakers ?? []).map((b, i) => ({ id: `${id}.brk${i}`, houseId: id, ...F.pt(b.x, b.z), yaw: F.yaw(b.yaw), power: b.power ?? 'main', label: b.label ?? 'Breaker Box' })),
    alarm: src.alarm ? { id: `${id}.alarm`, houseId: id, level: src.alarm.lv ?? 0, ...F.pt(src.alarm.x, src.alarm.z), yaw: F.yaw(src.alarm.yaw), tier: src.alarm.tier, armed: src.alarm.armed } : null,
    guards: (src.guards ?? []).map((g, i) => ({ id: `${id}.g${i}`, houseId: id, kind: g.kind, name: g.name, from: g.from, to: g.to, sight: g.sight, pace: g.pace, route: g.route.map(([x, z, lv]) => ({ ...F.pt(x, z), level: lv ?? 0 })) })),
  };
}

export const HOUSES: House[] = HOUSE_SOURCES.map(compileHouse);
export const houseById = Object.fromEntries(HOUSES.map((h) => [h.id, h])) as Record<HouseId, House>;
export const lootValue = (h: House) => h.loot.reduce((s, l) => s + ITEMS[l.item].value, 0);

/** The street runs along x at z = 0 from the turning circle to the exit gate. */
export const STREET = {
  halfWidth: 4, verge: 1.4, sidewalk: 2, x0: -48, x1: 118,
  bulb: { x: -56, z: 0, r: 13 },
  gateX: 88,
  policeSpawn: { x: 112, z: -1.8 },
  vanStart: { x: 76, z: 2.6, yaw: -Math.PI / 2 },
  lamps: [[80, -5], [58, 5], [44, -5], [22, 5], [8, -5], [-14, 5], [-30, -5], [-42, 10.5], [-46, -11.5], [-68, 9]] as [number, number][],
  bounds: { x0: -118, z0: -46, x1: 118, z1: 46 } as Rect,
};
export const STREET_LIGHTS: LightSource[] = STREET.lamps.map(([x, z], i) => ({
  id: `street${i}`, kind: 'street', houseId: null, roomId: null, level: 0, x, z: z - Math.sign(z) * 1.4, y: 5.2, radius: 10, intensity: 0.95, color: 0xffc37a, on: true, power: null,
}));
