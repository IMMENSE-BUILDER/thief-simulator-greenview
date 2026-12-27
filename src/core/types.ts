import type * as THREE from 'three';

/** Units are metres. +x is east, +z is south, y is up. Yaw 0 faces +z and grows toward +x (THREE rotation.y). */
export const STORY_H = 3;
export const WALL_T = 0.2;
export const SILL_Y = 0.9;
export const HEAD_Y = 2.1;

export type Level = 0 | 1;
export type Quarter = 0 | 1 | 2 | 3;
export type HouseId = 'h101' | 'h102' | 'h103' | 'h104' | 'h105' | 'h106';
export type Surface = 'grass' | 'asphalt' | 'concrete' | 'gravel' | 'hardwood' | 'carpet' | 'tile' | 'dirt';

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Spot { x: number; z: number; level: Level }

export type RoomKind =
  | 'living' | 'kitchen' | 'bedroom' | 'bath' | 'study' | 'garage' | 'hall' | 'dining'
  | 'gameroom' | 'gallery' | 'security' | 'vault' | 'closet' | 'library' | 'balcony' | 'theater';

export interface Room extends Rect {
  id: string;
  houseId: HouseId;
  name: string;
  kind: RoomKind;
  level: Level;
  floor: Surface;
  /** Wall paint, 0xrrggbb. */
  tint: number;
}

// ---------------------------------------------------------------- openings

export type OpeningKind = 'door' | 'window' | 'arch' | 'garage' | 'vault' | 'gate' | 'glassdoor';
export type LockType = 'none' | 'pins' | 'keypad' | 'dial';
export interface Lock { type: LockType; /** 1-3; pins = tier + 2. */ tier: number }

export interface Opening {
  id: string;
  houseId: HouseId;
  kind: OpeningKind;
  level: Level;
  /** Centre of the opening. */
  x: number; z: number;
  /** Direction the wall runs in. */
  axis: 'x' | 'z';
  width: number;
  exterior: boolean;
  lock: Lock;
  rooms: (string | null)[];
  // ---- runtime state
  locked: boolean;
  open: boolean;
  /** Pane removed or lock smashed. Broken doors cannot be closed. */
  broken: boolean;
  /** 0 closed .. 1 open; eased by the world renderer for the swing. */
  swing: number;
}

// ---------------------------------------------------------------- walls

export interface WallPiece {
  houseId: HouseId;
  level: Level;
  kind: 'exterior' | 'interior' | 'rail';
  axis: 'x' | 'z';
  /** Constant coordinate: z when axis is x, x when axis is z. */
  c: number;
  a0: number; a1: number;
  /** Room on the lower-coordinate and higher-coordinate side. */
  roomNeg: string | null;
  roomPos: string | null;
  openings: Opening[];
}

export interface Stair extends Rect {
  houseId: HouseId;
  /** World direction of travel going up. */
  dir: '+x' | '-x' | '+z' | '-z';
}

export interface Climb { id: string; houseId: HouseId; bottom: Spot; top: Spot }

// ---------------------------------------------------------------- items

export type ItemCategory =
  | 'cash' | 'jewelry' | 'watch' | 'electronics' | 'art' | 'antique' | 'document' | 'key' | 'appliance' | 'instrument' | 'vehicle';

export type ItemId =
  | 'cash_small' | 'cash_stack' | 'cash_brick' | 'coin_jar' | 'cash_box'
  | 'ring' | 'necklace' | 'earrings' | 'pearl_set' | 'diamond' | 'tiara' | 'gold_bar'
  | 'watch' | 'watch_vintage' | 'watch_luxury'
  | 'phone' | 'laptop' | 'tablet' | 'console' | 'camera_dslr' | 'headphones' | 'smart_speaker' | 'gpu' | 'crypto_wallet'
  | 'toaster' | 'microwave' | 'coffee_machine' | 'stereo' | 'tv32' | 'tv65' | 'gaming_rig'
  | 'painting_small' | 'painting_large' | 'painting_master' | 'guitar' | 'violin'
  | 'vase' | 'statuette' | 'clock_antique' | 'bronze_bust' | 'faberge_egg' | 'stamp_album' | 'coin_collection'
  | 'silverware' | 'wine' | 'documents' | 'bearer_bonds' | 'usb_drive' | 'blueprints'
  | 'keycard' | 'car_keys' | 'small_safe' | 'sports_car';

export interface ItemDef {
  id: ItemId;
  name: string;
  category: ItemCategory;
  value: number;
  /** Kilograms. */
  weight: number;
  /** Carried in both hands and stored in vehicle trunks, never in the backpack. */
  heavy: boolean;
  /** Trunk slots when heavy. */
  slots: number;
  rarity: 'common' | 'uncommon' | 'rare' | 'legendary';
  /** Approximate prop size: w, h, d. */
  size: [number, number, number];
}

export interface Loot {
  id: string;
  item: ItemId;
  houseId: HouseId;
  roomId: string;
  level: Level;
  x: number; y: number; z: number;
  yaw: number;
  /** Furniture id when hidden inside a container that must be opened first. */
  container: string | null;
  taken: boolean;
}

/** An item owned by the player. */
export interface HeldItem { uid: string; item: ItemId; lootId: string | null; houseId: HouseId | null; /** How the job went; stamped by economy when the item reaches the hideout. */ run?: RunStamp }
export interface RunStamp { id: number; /** Hour of day it was taken. */ hour: number; alarm: boolean; seen: boolean; forced: boolean; hot: boolean }

// ---------------------------------------------------------------- furniture

export type FurnitureType =
  | 'bed_double' | 'bed_single' | 'nightstand' | 'dresser' | 'wardrobe' | 'closet' | 'desk' | 'office_chair'
  | 'bookshelf' | 'filing_cabinet' | 'sofa' | 'armchair' | 'coffee_table' | 'tv_stand' | 'side_table' | 'rug'
  | 'dining_table' | 'dining_chair' | 'counter' | 'counter_sink' | 'stove' | 'fridge' | 'island' | 'bar_stool'
  | 'toilet' | 'sink' | 'bathtub' | 'shower' | 'washer' | 'floor_lamp' | 'plant' | 'piano' | 'pool_table'
  | 'wall_frame' | 'wall_safe' | 'floor_safe' | 'display_case' | 'pedestal' | 'server_rack' | 'gaming_desk'
  | 'workbench' | 'shelf_metal' | 'crate' | 'car_sedan' | 'car_sports' | 'fireplace' | 'wine_rack' | 'security_desk'
  | 'patio_table' | 'patio_chair' | 'bbq' | 'dumpster' | 'trash_bins' | 'bush' | 'hedge' | 'tree' | 'tree_pine' | 'shed'
  | 'ac_unit' | 'mailbox' | 'doghouse' | 'fountain' | 'pool' | 'statue' | 'grand_clock' | 'theater_seat' | 'projector_screen';

export interface FurnitureSpec {
  /** Footprint along local x, local z, and height. Front faces local +z at yaw 0. */
  w: number; d: number; h: number;
  /** Bottom edge height for wall-mounted pieces. */
  y?: number;
  /** False for rugs and wall-mounted pieces. */
  solid?: boolean;
  /** Player can hide in/under/behind it. */
  hide?: 'inside' | 'under' | 'behind';
  /** Height at which props on top rest. */
  top?: number;
  /** How its contents are opened. */
  container?: 'search' | 'dial' | 'glass' | 'crate';
}

export interface Furniture {
  id: string;
  type: FurnitureType;
  houseId: HouseId | null;
  roomId: string | null;
  level: Level;
  x: number; z: number;
  yaw: number;
  quarter: Quarter;
  spec: FurnitureSpec;
  /** Container lock tier (safes and display cases). */
  tier: number;
  /** For a painting that conceals a wall safe: the safe's furniture id. The safe is unusable until `moved`. */
  conceals: string | null;
  // ---- runtime state
  opened: boolean;
  moved: boolean;
}

// ---------------------------------------------------------------- lights

export type LightKind = 'room' | 'street' | 'porch' | 'motion' | 'garden' | 'vehicle' | 'flashlight';
export interface LightSource {
  id: string;
  kind: LightKind;
  houseId: HouseId | null;
  roomId: string | null;
  level: Level;
  x: number; y: number; z: number;
  radius: number;
  intensity: number;
  color: number;
  on: boolean;
  /** Breaker group; unpowered lights emit nothing even when `on`. */
  power: string | null;
}

// ---------------------------------------------------------------- security and people

export interface CctvDef {
  id: string; houseId: HouseId; level: Level;
  x: number; y: number; z: number;
  /** Centre yaw and half sweep, radians. */
  yaw: number; sweep: number;
  period: number;
  fov: number; range: number;
  power: string;
}
export interface LaserDef { id: string; houseId: HouseId; level: Level; x0: number; z0: number; x1: number; z1: number; power: string }
export interface BreakerDef { id: string; houseId: HouseId; x: number; z: number; yaw: number; power: string; label: string }
export interface AlarmDef { id: string; houseId: HouseId; level: Level; x: number; z: number; yaw: number; tier: number; armed: 'away' | 'night' | 'always' }

export type Activity =
  | 'sleep' | 'breakfast' | 'cook' | 'eat' | 'tv' | 'work_home' | 'shower' | 'read' | 'patio' | 'away' | 'game' | 'guard' | 'exercise' | 'chores';
export interface ScheduleBlock {
  /** Hour of day, 0-24, at which the block starts. It runs until the next block. */
  from: number;
  activity: Activity;
  label: string;
  spot: Spot | null;
  roomId: string | null;
  /** Furniture the resident uses (bed, sofa, desk). */
  anchor: string | null;
}
export interface Look { skin: number; hair: number; top: number; bottom: number; shoes: number; female?: boolean; hairStyle?: 'short' | 'long' | 'bun' | 'bald' | 'cap' }
export interface ResidentDef { id: string; houseId: HouseId; name: string; look: Look; schedule: ScheduleBlock[] }
export interface GuardDef {
  id: string; houseId: HouseId; kind: 'guard' | 'dog'; name: string;
  route: Spot[];
  /** Active hours; may wrap midnight. */
  from: number; to: number;
  /** How far they can make someone out, m, and the pace of the round, m/s, when not the usual. */
  sight?: number; pace?: number;
}

// ---------------------------------------------------------------- house

export interface House {
  id: HouseId;
  number: string;
  name: string;
  blurb: string;
  /** 1-5. */
  difficulty: number;
  stories: 1 | 2;
  center: { x: number; z: number };
  quarter: Quarter;
  lot: Rect;
  /** Bounding rect of indoor rooms. */
  footprint: Rect;
  style: { wall: 'brick' | 'siding' | 'stone' | 'stucco'; color: number; trim: number; roof: number; door: number };
  rooms: Room[];
  walls: WallPiece[];
  openings: Opening[];
  stairs: Stair[];
  climbs: Climb[];
  furniture: Furniture[];
  loot: Loot[];
  lights: LightSource[];
  cctv: CctvDef[];
  lasers: LaserDef[];
  breakers: BreakerDef[];
  alarm: AlarmDef | null;
  residents: ResidentDef[];
  guards: GuardDef[];
  fences: FencePiece[];
  surfaces: SurfacePatch[];
}
export interface FencePiece { houseId: HouseId; kind: 'wood' | 'iron' | 'stone' | 'hedge'; axis: 'x' | 'z'; c: number; a0: number; a1: number; h: number }
export interface SurfacePatch extends Rect { surface: Surface; use: 'driveway' | 'path' | 'patio' | 'planting' }

// ---------------------------------------------------------------- gear and contracts

export type ToolId = 'lockpick' | 'crowbar' | 'glasscutter' | 'binoculars' | 'jammer' | 'stethoscope' | 'nightvision' | 'flashlight' | 'hackdevice';
export type GearId =
  | 'lockpick_basic' | 'lockpick_pro' | 'crowbar' | 'glasscutter' | 'binoculars' | 'sneakers' | 'jammer' | 'stethoscope'
  | 'nightvision' | 'flashlight' | 'hackdevice' | 'backpack_2' | 'backpack_3' | 'trunk_2' | 'trunk_3';
export interface GearDef { id: GearId; name: string; blurb: string; price: number; requires?: GearId; tool?: ToolId; starter?: boolean }

export interface ContractDef {
  id: string; title: string; client: string; brief: string;
  houseId: HouseId;
  wants: ItemId[];
  payout: number;
  /** Extra conditions checked on delivery. */
  noAlarm?: boolean; unseen?: boolean;
  /** No door, window or case smashed in that house. */
  noForce?: boolean;
  /** Must be taken between these hours; may wrap midnight. */
  hours?: [from: number, to: number];
  /** Every wanted item has to come from one trip. */
  sameRun?: boolean;
  /** Generated daily order rather than an authored contract. */
  order?: boolean;
  requiresCompleted?: number;
}

// ---------------------------------------------------------------- runtime state

export type GameMode = 'title' | 'playing' | 'hideout' | 'busted';
export type PolicePhase = 'none' | 'countdown' | 'responding' | 'searching' | 'leaving';

export interface PlayerState {
  x: number; y: number; z: number; level: Level; yaw: number;
  speed: number;
  crouch: boolean; sprint: boolean; flashlight: boolean; nightvision: boolean;
  stamina: number;
  /** Furniture id the player is hidden in, else null. */
  hiddenIn: string | null;
  vehicle: string | null;
  /** Written by the stealth system every frame. */
  visibility: number;
  light: number;
  /** Instantaneous loudness in dB, decays; written through `NoiseService`. */
  noiseDb: number;
  /** Movement locked by a minigame, climb animation or similar. */
  busy: boolean;
  /** Looking through binoculars. */
  scoping: boolean;
}

export interface VehicleState {
  id: string; kind: 'van' | 'sports';
  x: number; z: number; yaw: number; speed: number;
  trunk: HeldItem[]; trunkOpen: boolean; available: boolean;
}

export interface HouseState {
  alarmArmed: boolean;
  alarmTripped: boolean;
  /** Seconds left before an entry alarm trips; null when idle. */
  entryDelay: number | null;
  /** Breaker groups off, value = seconds until restored. */
  powerOff: Record<string, number>;
  /** Schedule blocks logged in the notebook, as `${residentId}:${blockIndex}`. */
  recon: string[];
  securityKnown: string[];
  lootTaken: string[];
  alertedThisRun: boolean;
  seenThisRun: boolean;
  completed: boolean;
  /** Loot ids that ever reached the hideout; survives restocking. */
  secured: string[];
  /** Absolute minute each missing item reached the hideout, for restocking. */
  takenAt: Record<string, number>;
}

export type Quality = 'low' | 'medium' | 'high';
/** Player preferences. Stored apart from the save, so a new game keeps them. */
export interface Settings { volume: number; quality: Quality }

export interface PoliceState {
  phase: PolicePhase;
  /** Seconds left in the current phase. */
  timer: number;
  /** 0-5 stars. */
  wanted: number;
  houseId: HouseId | null;
  reason: string;
  lastKnown: Spot | null;
  roadblock: boolean;
}

export interface GameState {
  mode: GameMode;
  /** Minutes since midnight of day 1; fractional. */
  time: number;
  /** 1 normally (1 game minute per second); larger when fast-forwarding. */
  timeScale: number;
  paused: boolean;
  cash: number;
  totalEarned: number;
  gear: GearId[];
  hotbar: (ToolId | null)[];
  activeSlot: number;
  backpack: HeldItem[];
  /** Stolen goods stored at the hideout. */
  stash: HeldItem[];
  carry: HeldItem | null;
  /** Heavy items dropped in the world. */
  dropped: { item: HeldItem; x: number; z: number; level: Level; yaw: number }[];
  player: PlayerState;
  vehicles: Record<string, VehicleState>;
  houses: Record<HouseId, HouseState>;
  police: PoliceState;
  contractsActive: string[];
  contractsDone: string[];
  /** Next first-run hint, or -1 once finished or skipped. */
  tutorial: number;
  /** The closing scene has been shown. */
  ending: boolean;
  /** House the player marked on the map; null follows contracts and progress. */
  target: HouseId | null;
  settings: Settings;
  stats: { heists: number; arrests: number; itemsStolen: number; locksPicked: number; safesCracked: number; bestHaul: number };
}

// ---------------------------------------------------------------- events

export type NoiseKind =
  | 'footstep' | 'pick_fail' | 'crowbar' | 'glass' | 'door' | 'drop' | 'engine' | 'horn' | 'alarm' | 'bark' | 'shout' | 'breaker' | 'search';
export interface NoiseEvent { x: number; z: number; level: Level; /** Audible radius in metres in open air. */ radius: number; kind: NoiseKind; byPlayer: boolean }

export interface GameEvents {
  noise: NoiseEvent;
  openingChanged: { opening: Opening; by: 'player' | 'npc'; how: 'open' | 'close' | 'unlock' | 'break' | 'cut' };
  lootTaken: { loot: Loot };
  containerOpened: { furniture: Furniture };
  itemStored: { item: HeldItem; vehicle: string };
  powerChanged: { houseId: HouseId; power: string; on: boolean };
  alarmTripped: { houseId: HouseId; reason: string };
  alarmDisarmed: { houseId: HouseId };
  playerSpotted: { houseId: HouseId | null; by: string };
  policeCalled: { houseId: HouseId | null; reason: string };
  policePhase: { phase: PolicePhase };
  playerCaught: { by: string };
  reconLogged: { houseId: HouseId; label: string };
  laserTripped: { laser: LaserDef };
  cameraJammed: { id: string; seconds: number };
  escaped: { hot: boolean };
  modeChanged: { mode: GameMode };
  sold: { items: HeldItem[]; total: number };
  contractDone: { contract: ContractDef };
  gearBought: { gear: GearDef };
  saved: Record<string, never>;
  settingsChanged: Settings;
  toast: { text: string; tone?: 'info' | 'good' | 'warn' | 'bad' };
}

// ---------------------------------------------------------------- services (one implementation per subsystem)

export interface ViewService {
  camera: THREE.OrthographicCamera;
  /** Camera azimuth in radians; movement input is relative to it. */
  readonly azimuth: number;
  rotate(dir: 1 | -1): void;
  /** Binocular look-ahead offset in metres; pass null to recentre. */
  setLookAhead(offset: { x: number; z: number } | null): void;
  /** World point under a client-space pointer on the player's floor. */
  pick(clientX: number, clientY: number): Spot;
  /** Client-space position of a world point. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
  /**
   * Add a dynamic object (NPC, prop, effect). The cutaway hides it with its floor:
   * call `setLevel` whenever it changes storey or goes in or out of a house.
   */
  add(obj: THREE.Object3D, level: Level, houseId: HouseId | null): void;
  setLevel(obj: THREE.Object3D, level: Level, houseId: HouseId | null): void;
  remove(obj: THREE.Object3D): void;
  /** House and level currently cut away, for effects that need to match. */
  readonly cut: { houseId: HouseId | null; level: Level };
  shake(amount: number): void;
  /** Compile every shader and upload every mesh and texture of the street, so nothing hitches the first time it is seen. */
  warm(): Promise<void>;
  /** Render another scene instead of the street (title and hideout backdrops); null returns to the game. */
  setBackdrop(b: { scene: THREE.Scene; camera: THREE.Camera } | null): void;
}

export type NpcState = 'routine' | 'suspicious' | 'alert' | 'search' | 'away' | 'stunned';
export interface NpcView { id: string; kind: 'resident' | 'guard' | 'dog' | 'police'; name: string; houseId: HouseId | null; x: number; z: number; level: Level; yaw: number; state: NpcState; activity: string }
export interface CctvView { def: CctvDef; yaw: number; active: boolean; jammedFor: number; detecting: number }

export interface AiService {
  readonly npcs: readonly NpcView[];
  readonly cctv: readonly CctvView[];
  readonly policeCars: readonly { x: number; z: number; yaw: number }[];
  jamCamera(id: string, seconds: number): void;
  /** Start a police response (no-op if one is running, except to raise the wanted level). */
  callPolice(houseId: HouseId | null, reason: string): void;
  tripAlarm(houseId: HouseId, reason: string): void;
  /** Reset people, police and alarms to the current clock, for example after the hideout or an arrest. */
  reset(): void;
}

export type MinigameKind = 'lockpick' | 'glasscut' | 'hack' | 'safe';
export interface HeistService {
  /** Prompt for what `E` will do right now. */
  readonly prompt: { label: string; hold?: number; blocked?: string } | null;
  /** 0-1 while a hold interaction is running. */
  readonly holdProgress: number;
  readonly minigame: MinigameKind | null;
  useTool(slot: number): void;
  dropCarry(): void;
  /** Backpack totals and limits. */
  readonly pack: { weight: number; maxWeight: number; slots: number; maxSlots: number };
  trunkCapacity(vehicleId: string): number;
  /** Clear dropped items, put vehicles at their start and restore non-persistent heist state. */
  reset(): void;
}

export type SfxId =
  | 'step_grass' | 'step_asphalt' | 'step_concrete' | 'step_gravel' | 'step_hardwood' | 'step_carpet' | 'step_tile' | 'step_dirt'
  | 'pick_tick' | 'pick_set' | 'pick_fail' | 'pick_open' | 'tension'
  | 'glass_scratch' | 'glass_pop' | 'glass_shatter' | 'crowbar' | 'wood_crack'
  | 'dial_tick' | 'dial_notch' | 'safe_open' | 'hack_beep' | 'hack_lock' | 'hack_done' | 'hack_fail'
  | 'door_open' | 'door_close' | 'door_locked' | 'garage_door' | 'drawer' | 'pickup' | 'pickup_heavy' | 'drop_heavy' | 'store'
  | 'breaker' | 'jammer' | 'switch' | 'flashlight' | 'nightvision' | 'hide' | 'climb'
  | 'bark' | 'growl' | 'huh' | 'shout' | 'phone_dial' | 'radio' | 'whistle'
  | 'car_door' | 'car_start' | 'horn' | 'ui_click' | 'ui_open' | 'ui_close' | 'cash' | 'deny' | 'contract' | 'busted' | 'detected' | 'suspicious';
export type LoopId = 'crickets' | 'birds' | 'wind' | 'engine' | 'siren' | 'alarm' | 'heartbeat' | 'tv' | 'fridge';
export interface AudioService {
  unlock(): void;
  play(id: SfxId, opts?: { x?: number; z?: number; level?: Level; volume?: number; rate?: number }): void;
  /** Start or update a named loop; volume 0 fades it out. `key` separates several instances. */
  loop(id: LoopId, volume: number, opts?: { key?: string; x?: number; z?: number; rate?: number }): void;
  setMaster(v: number): void;
}

export type PanelId = 'notebook' | 'contracts' | 'map' | 'pack' | 'settings' | 'wait';
export interface UiService {
  readonly panel: PanelId | null;
  open(panel: PanelId): void;
  close(): void;
  toast(text: string, tone?: GameEvents['toast']['tone']): void;
  /** Host element for minigame overlays. Interactive, above the HUD. */
  readonly overlay: HTMLElement;
}

export interface EconomyService {
  readonly gear: readonly GearDef[];
  readonly contracts: readonly ContractDef[];
  has(gear: GearId): boolean;
  buy(gear: GearId): boolean;
  sell(uids: string[]): number;
  acceptContract(id: string): boolean;
  deliverContract(id: string): boolean;
  /** Everything stolen and stored at the hideout. */
  readonly stash: readonly HeldItem[];
  /** Called when the van leaves through the gate: moves pack and trunk to the stash and opens the hideout. */
  enterHideout(hot: boolean): void;
  leaveHideout(): void;
}

// ---------------------------------------------------------------- characters

export type Pose = 'idle' | 'walk' | 'run' | 'crouch' | 'crouchwalk' | 'carry' | 'sit' | 'lie' | 'pick' | 'phone' | 'aim_light' | 'cook' | 'type' | 'climb' | 'cuffed';
export interface Character {
  group: THREE.Group;
  /** Blend toward a pose; `speed` in m/s drives the gait. */
  setPose(pose: Pose, speed?: number): void;
  update(dt: number): void;
  /** Attach a prop between the hands, or null to clear. */
  hold(obj: THREE.Object3D | null): void;
  /** Hold a lit flashlight in the right hand, on top of any pose. */
  setTorch?(on: boolean): void;
  /** Height under each foot while on a stair, or null on level ground. */
  setGround?(at: ((x: number, z: number, y: number) => number) | null): void;
  dispose(): void;
}
export type CharacterRole = 'thief' | 'resident' | 'guard' | 'police' | 'dog';

export interface System { update(dt: number): void }
