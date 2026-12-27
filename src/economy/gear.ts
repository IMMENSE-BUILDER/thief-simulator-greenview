import type { GearDef, GearId, ToolId } from '../core/types';

export const GEAR: readonly GearDef[] = [
  { id: 'lockpick_basic', name: 'Basic Lockpicks', blurb: 'A worn hook and a tension wrench. Opens any pin lock if your hands are steady.', price: 60, tool: 'lockpick', starter: true },
  { id: 'crowbar', name: 'Crowbar', blurb: 'Opens anything, once. Everyone on the block will hear it.', price: 45, tool: 'crowbar', starter: true },
  { id: 'flashlight', name: 'Flashlight', blurb: 'See the room. Also be seen in the room.', price: 25, tool: 'flashlight', starter: true },
  { id: 'binoculars', name: 'Binoculars', blurb: 'Watch from the curb and fill the notebook with routines, cameras and guards.', price: 120, tool: 'binoculars' },
  { id: 'glasscutter', name: 'Glass Cutter', blurb: 'Takes a clean circle out of windows and display cases without waking anyone.', price: 520, tool: 'glasscutter' },
  { id: 'backpack_2', name: 'Courier Backpack', blurb: 'More pockets and a stiffer frame. Carries noticeably more than the school bag.', price: 780 },
  { id: 'sneakers', name: 'Silent Sneakers', blurb: 'Felt soles cut the reach of every footstep by 40%.', price: 950 },
  { id: 'stethoscope', name: 'Safe Stethoscope', blurb: 'Hear the wheels drop. Makes the notches on a dial far clearer.', price: 1800, tool: 'stethoscope' },
  { id: 'trunk_2', name: 'Trunk Racking', blurb: 'Shelves for the van. Extra slots for heavy loot.', price: 2200 },
  { id: 'lockpick_pro', name: 'Pro Lockpicks', blurb: 'Spring steel, better feedback, wider set window. Made for four and five pin locks.', price: 2900, requires: 'lockpick_basic', tool: 'lockpick' },
  { id: 'hackdevice', name: 'Signal Aligner', blurb: 'Matches the carrier wave of a keypad and tells it you live there.', price: 4800, tool: 'hackdevice' },
  { id: 'jammer', name: 'Camera EMP Jammer', blurb: 'Aim at a camera and it sees static for a while. Rechargeable.', price: 6200, tool: 'jammer' },
  { id: 'nightvision', name: 'Night-Vision Goggles', blurb: 'Read a dark house without switching anything on.', price: 5200, tool: 'nightvision' },
  { id: 'backpack_3', name: 'Expedition Pack', blurb: 'Built for a week in the mountains, or one very good night.', price: 8500, requires: 'backpack_2' },
  { id: 'trunk_3', name: 'Stretched Trunk', blurb: 'Bench seat out, floor lowered. Room for a gallery wall.', price: 12000, requires: 'trunk_2' },
];
export const gearById = Object.fromEntries(GEAR.map((g) => [g.id, g])) as Record<GearId, GearDef>;

export const TOOL_NAMES: Record<ToolId, string> = {
  lockpick: 'Lockpick', crowbar: 'Crowbar', glasscutter: 'Glass Cutter', binoculars: 'Binoculars', jammer: 'EMP Jammer', stethoscope: 'Stethoscope', nightvision: 'Night Vision', flashlight: 'Flashlight', hackdevice: 'Aligner',
};
/** Tools the owned gear provides, in catalogue order. */
export const ownedTools = (gear: readonly GearId[]): ToolId[] => [...new Set(GEAR.filter((g) => g.tool && gear.includes(g.id)).map((g) => g.tool!))];

/** Put a tool in a hotbar slot; if it already sits in another slot the two swap. */
export function assignSlot(hotbar: (ToolId | null)[], slot: number, tool: ToolId | null): void {
  const was = tool ? hotbar.indexOf(tool) : -1;
  if (was >= 0) hotbar[was] = hotbar[slot];
  hotbar[slot] = tool;
}
