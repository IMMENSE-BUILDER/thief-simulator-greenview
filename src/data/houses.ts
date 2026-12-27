import type { Look } from '../core/types';
import { DEG, keypad, pins, type HouseSrc } from './layout';

const look = (skin: number, hair: number, top: number, bottom: number, shoes: number, hairStyle: Look['hairStyle'] = 'short', female = false): Look =>
  ({ skin, hair, top, bottom, shoes, hairStyle, female });

const CREAM = 0xd9cfbd, SAGE = 0xaab39e, GREY = 0xb9bcbd, SLATE = 0x8f9ba8, SAND = 0xcdbb9d, BLUSH = 0xcfb4a8, WHITE = 0xdedcd4, NAVY = 0x5e6d82, OLIVE = 0x8f8b6b, WINE = 0x7d5553;

const maple: HouseSrc = {
  id: 'h101', number: '101', name: 'Maple Cottage', difficulty: 1,
  blurb: 'A retired teacher living alone. The rear bedroom window never latches.',
  at: [62, -24.5, 0], lot: [16, 17],
  style: { wall: 'siding', color: 0xb9b3a2, trim: 0xe8e4da, roof: 0x3c4148, door: 0x7a3b2e },
  rooms: [
    { id: 'living', kind: 'living', name: 'Living Room', r: [-7, -1, 1, 5], tint: CREAM, f: [
      ['w', 4.1, 'tv_stand', { on: ['tv32'], in: ['console'] }], ['c', -4.1, 3.1, 3, 'sofa'], ['c', -5.4, 3.1, 1, 'coffee_table', { on: ['phone'] }],
      ['c', -4.9, 3.1, 1, 'rug'], ['n', 5.2, 'bookshelf', { on: ['coin_jar'], in: ['cash_small'] }], ['w', 1.4, 'armchair'], ['w', 0.5, 'floor_lamp'],
      ['s', 7.4, 'plant'], ['w', 2.4, 'side_table', { on: ['clock_antique'] }],
    ] },
    { id: 'kitchen', kind: 'kitchen', name: 'Kitchen', r: [1, -1, 7, 5], floor: 'tile', tint: SAGE, f: [
      ['s', 1.2, 'counter', { on: ['toaster'] }], ['s', 2.4, 'counter_sink'], ['s', 3.6, 'counter', { on: ['microwave'], in: ['silverware'] }], ['s', 4.6, 'stove'],
      ['s', 5.45, 'fridge'], ['c', 3.6, 1.6, 0, 'dining_table', { on: ['cash_small'] }],
    ] },
    { id: 'bedroom', kind: 'bedroom', name: 'Bedroom', r: [-7, -7, -1, -1], floor: 'carpet', tint: BLUSH, f: [
      ['w', 3.4, 'bed_double'], ['w', 1.9, 'nightstand', { on: ['watch'], in: ['ring'] }], ['w', 4.9, 'nightstand'], ['e', 1.6, 'dresser', { on: ['necklace'], in: ['cash_stack'] }],
      ['e', 4.6, 'wardrobe', { in: ['earrings'] }], ['c', -3.6, -3.6, 1, 'rug'],
    ] },
    { id: 'bath', kind: 'bath', name: 'Bathroom', r: [-1, -7, 2, -1], floor: 'tile', tint: WHITE, f: [
      ['n', 1.5, 'bathtub'], ['w', 2.6, 'toilet'], ['e', 3, 'sink', { in: ['ring'] }],
    ] },
    { id: 'study', kind: 'study', name: 'Study', r: [2, -7, 7, -1], tint: SAND, f: [
      ['e', 2.4, 'desk', { on: ['laptop'], in: ['cash_small'] }], ['c', 5.4, -4.6, 1, 'office_chair'], ['w', 3.4, 'bookshelf', { in: ['stamp_album'] }], ['e', 4.6, 'filing_cabinet', { in: ['documents'] }],
      ['w', 1.4, 'closet'],
    ] },
    { id: 'garage', kind: 'garage', name: 'Garage', r: [7, -2, 12, 5], floor: 'concrete', tint: GREY, f: [
      ['n', 1.4, 'workbench', { on: ['stereo'] }], ['n', 3.6, 'shelf_metal', { in: ['cash_small'] }], ['e', 3, 'washer'], ['e', 4.6, 'crate', { in: ['camera_dslr'] }],
    ] },
  ],
  openings: [
    { k: 'door', x: -1.2, z: 5, a: 'x', lock: pins(1) }, { k: 'arch', x: 1, z: 1.5, a: 'z', w: 1.8 }, { k: 'door', x: -4.4, z: -1, a: 'x' },
    { k: 'door', x: 0.2, z: -1, a: 'x' }, { k: 'door', x: 4.6, z: -1, a: 'x' }, { k: 'door', x: 7, z: 0.6, a: 'z' },
    { k: 'garage', x: 9.5, z: 5, a: 'x', w: 3, lock: pins(1) }, { k: 'door', x: 4.6, z: -7, a: 'x', lock: pins(1) },
    { k: 'window', x: -3.6, z: -7, a: 'x' }, { k: 'window', x: -4.5, z: 5, a: 'x', w: 1.8, lock: pins(1) }, { k: 'window', x: 4, z: 5, a: 'x', lock: pins(1) },
    { k: 'window', x: -7, z: -5.8, a: 'z', w: 1, lock: pins(1) }, { k: 'window', x: 7, z: -5.9, a: 'z', w: 1, lock: pins(1) },
  ],
  surfaces: [
    { r: [7.6, 5, 11.4, 17], s: 'concrete', use: 'driveway' }, { r: [-1.9, 5, -0.5, 17], s: 'concrete', use: 'path' }, { r: [2.6, -10.5, 7.6, -7], s: 'concrete', use: 'patio' },
    { r: [-7, 5, -2.4, 6.4], s: 'dirt', use: 'planting' }, { r: [1, 5, 7, 6.2], s: 'dirt', use: 'planting' },
  ],
  yard: [
    ['c', -5.8, 5.9, 0, 'bush'], ['c', -3.6, 5.9, 0, 'bush'], ['c', 2, 5.8, 0, 'bush'], ['c', 5.4, 5.8, 0, 'bush'], ['c', -6.2, -8.2, 0, 'bush'], ['c', -1.4, -8.2, 0, 'bush'],
    ['c', -11.5, 9, 0, 'tree'], ['c', 13.6, -10, 0, 'tree'], ['c', -12, -12, 0, 'tree_pine'], ['c', 5, -9.2, 0, 'patio_table'], ['c', 13, -4.5, 3, 'trash_bins'], ['c', 6.7, 16.1, 0, 'mailbox'], ['c', -9, -2, 3, 'ac_unit'], ['c', -9.6, -14, 1, 'shed'],
  ],
  fences: [{ k: 'wood', a: 'x', c: -16.8, from: -15.8, to: 15.8 }, { k: 'wood', a: 'z', c: -15.8, from: -16.8, to: -3 }, { k: 'wood', a: 'z', c: 15.8, from: -16.8, to: -3 }],
  patio: [5, -8],
  residents: [
    { name: 'Edith Hale', look: look(0xe4b998, 0xc9c5bd, 0x8c6f86, 0x4b4a55, 0x3a2f2a, 'bun', true), bed: 'bedroom', day: [
      [0, 'sleep', 'bedroom', 'Asleep'], [7, 'breakfast', 'kitchen', 'Breakfast'], [8.5, 'read', 'living', 'Reading'], [10, 'away', null, 'Volunteering in town'],
      [15, 'patio', 'patio', 'Tea on the patio'], [16.5, 'work_home', 'study', 'Writing letters'], [18, 'cook', 'kitchen', 'Cooking dinner'], [19.5, 'tv', 'living', 'Watching TV'], [22, 'sleep', 'bedroom', 'Asleep'],
    ] },
  ],
};

const cedar: HouseSrc = {
  id: 'h102', number: '102', name: 'Cedar Duplex', difficulty: 2,
  blurb: 'Two housemates on opposite shifts. Loud gravel out front and a motion light over the drive.',
  at: [27, -24.5, 0], lot: [17, 17],
  style: { wall: 'brick', color: 0x8a5344, trim: 0xd8d2c4, roof: 0x34383e, door: 0x2f4a57 },
  rooms: [
    { id: 'living', kind: 'living', name: 'Living Room', r: [-9, 0, -1, 6], tint: SAND, f: [
      ['w', 2.6, 'tv_stand', { on: ['tv65'], in: ['console'] }], ['c', -5.6, 2.6, 3, 'sofa'], ['c', -7.1, 2.6, 1, 'coffee_table', { on: ['tablet'] }], ['c', -6.8, 2.6, 1, 'rug'],
      ['s', 1.2, 'armchair'], ['s', 3.2, 'bookshelf', { on: ['smart_speaker'], in: ['cash_small'] }], ['w', 4.6, 'floor_lamp'],
    ] },
    { id: 'dining', kind: 'dining', name: 'Media Room', r: [-1, 0, 5, 6], tint: OLIVE, f: [
      ['s', 1.2, 'shelf_metal', { on: ['stereo'], in: ['headphones'] }], ['c', 2.6, 2.6, 0, 'dining_table', { on: ['laptop'] }], ['n', 0.9, 'side_table', { on: ['guitar'] }], ['s', 5.2, 'plant'],
      ['n', 5.0, 'wall_frame', { on: ['painting_small'] }],
    ] },
    { id: 'bed1', kind: 'bedroom', name: "Marcus's Room", r: [-9, -7, -4, 0], floor: 'carpet', tint: SLATE, f: [
      ['w', 3, 'bed_double'], ['w', 1.5, 'nightstand', { on: ['phone'], in: ['watch'] }], ['e', 2, 'desk', { on: ['laptop'], in: ['cash_stack'] }], ['c', -5.6, -5, 1, 'office_chair'], ['e', 4.4, 'wardrobe', { in: ['cash_small'] }],
    ] },
    { id: 'kitchen', kind: 'kitchen', name: 'Kitchen', r: [-4, -7, 1, 0], floor: 'tile', tint: WHITE, f: [
      ['w', 1.4, 'fridge'], ['w', 2.5, 'counter', { on: ['coffee_machine'] }], ['w', 3.7, 'counter_sink'], ['w', 4.7, 'stove'], ['e', 2, 'counter', { on: ['microwave'], in: ['silverware'] }], ['e', 3.2, 'counter', { on: ['toaster'] }],
    ] },
    { id: 'bath', kind: 'bath', name: 'Bathroom', r: [1, -7, 4, 0], floor: 'tile', tint: WHITE, f: [['n', 1.5, 'bathtub'], ['w', 3, 'toilet'], ['e', 4, 'sink', { in: ['earrings'] }]] },
    { id: 'bed2', kind: 'bedroom', name: "Priya's Room", r: [4, -7, 9, 0], floor: 'carpet', tint: BLUSH, f: [
      ['e', 2.6, 'bed_double'], ['e', 1.1, 'nightstand', { on: ['tablet'], in: ['ring'] }], ['w', 2.2, 'dresser', { on: ['necklace'], in: ['cash_small'] }], ['w', 4.4, 'wardrobe'], ['c', 6.4, -4.4, 1, 'rug'],
    ] },
    { id: 'study', kind: 'study', name: 'Shared Office', r: [5, 0, 9, 6], tint: CREAM, f: [
      ['s', 1.4, 'desk', { on: ['laptop'], in: ['usb_drive'] }], ['c', 6.4, 4.6, 2, 'office_chair'], ['e', 1.2, 'filing_cabinet', { in: ['cash_box'] }], ['w', 1.4, 'bookshelf', { in: ['documents'] }],
    ] },
    { id: 'garage', kind: 'garage', name: 'Garage', r: [9, -1, 14, 6], floor: 'concrete', tint: GREY, f: [['n', 1.4, 'workbench', { on: ['camera_dslr'] }], ['n', 3.6, 'shelf_metal', { in: ['cash_small'] }], ['e', 3.4, 'crate', { in: ['guitar'] }]] },
  ],
  openings: [
    { k: 'door', x: -3, z: 6, a: 'x', lock: pins(1) }, { k: 'door', x: 2, z: 6, a: 'x', lock: pins(2) }, { k: 'arch', x: -2.4, z: 0, a: 'x', w: 1.8 }, { k: 'door', x: -5, z: 0, a: 'x' },
    { k: 'arch', x: -1, z: 3.2, a: 'z', w: 1.8 }, { k: 'door', x: 2.4, z: 0, a: 'x' }, { k: 'door', x: 5, z: 3.4, a: 'z' }, { k: 'door', x: 7, z: 0, a: 'x' }, { k: 'door', x: 9, z: 3, a: 'z' },
    { k: 'garage', x: 11.5, z: 6, a: 'x', w: 3, lock: pins(2) }, { k: 'door', x: -1.4, z: -7, a: 'x', lock: pins(1) },
    { k: 'window', x: -7.4, z: 6, a: 'x', w: 1.6, lock: pins(1) }, { k: 'window', x: -6.6, z: -7, a: 'x', lock: pins(1) }, { k: 'window', x: 7.4, z: -7, a: 'x' }, { k: 'window', x: 7.6, z: 6, a: 'x', w: 1, lock: pins(1) }, { k: 'window', x: -9, z: -1, a: 'z', w: 1, lock: pins(1) },
  ],
  surfaces: [
    { r: [8.6, 6, 14.4, 17], s: 'gravel', use: 'driveway' }, { r: [-4.2, 6, 8.6, 9], s: 'gravel', use: 'path' }, { r: [-3.8, 9, -2.2, 17], s: 'gravel', use: 'path' }, { r: [-4, -10.5, 1.5, -7], s: 'concrete', use: 'patio' },
  ],
  yard: [
    ['c', -7.6, 7.2, 0, 'bush'], ['c', -5.6, 7.2, 0, 'bush'], ['c', 6.6, -8.4, 0, 'bush'], ['c', -8, -8.4, 0, 'bush'], ['c', -13, 8, 0, 'tree'], ['c', 4, 12.5, 0, 'tree'], ['c', 13, -12, 0, 'tree_pine'],
    ['c', -2.4, -9.2, 0, 'patio_table'], ['c', 1, -9.8, 0, 'bbq'], ['c', 15, -4, 3, 'dumpster'], ['c', 7.8, 16.1, 0, 'mailbox'], ['c', -10.2, 2, 3, 'ac_unit'],
  ],
  fences: [
    { k: 'wood', a: 'x', c: -16.8, from: -16.7, to: 16.7 }, { k: 'wood', a: 'z', c: -16.7, from: -16.8, to: 4 }, { k: 'wood', a: 'z', c: 16.7, from: -16.8, to: 2 },
    { k: 'wood', a: 'x', c: 4, from: -16.7, to: -9.1 }, { k: 'wood', a: 'x', c: 2, from: 14.1, to: 16.7 },
  ],
  motion: [[11.5, 6.2], [-3, 6.2]],
  patio: [-3.6, -9.2],
  residents: [
    { name: 'Marcus Reed', look: look(0x8d5a3c, 0x1c1714, 0x3f5d7a, 0x2c3038, 0xd8d8d8), bed: 'bed1', day: [
      [0, 'sleep', 'bed1', 'Asleep'], [6.5, 'breakfast', 'dining', 'Breakfast'], [7.5, 'away', null, 'Day shift'], [17, 'exercise', 'living', 'Working out'], [18.5, 'cook', 'kitchen', 'Cooking'],
      [19.5, 'tv', 'living', 'Watching the game'], [22.5, 'sleep', 'bed1', 'Asleep'],
    ] },
    { name: 'Priya Nair', look: look(0xa9714b, 0x17110f, 0x2f7f7a, 0x343b4a, 0xe5e1da, 'long', true), bed: 'bed2', day: [
      [0, 'away', null, 'Night shift at the hospital'], [8, 'breakfast', 'dining', 'Late supper'], [9, 'sleep', 'bed2', 'Asleep'], [15.5, 'shower', 'bath', 'Showering'], [16.5, 'work_home', 'study', 'On the laptop'],
      [18.5, 'eat', 'dining', 'Dinner'], [20, 'patio', 'patio', 'Phone call on the patio'], [21, 'away', null, 'Night shift at the hospital'],
    ] },
  ],
};

const oak: HouseSrc = {
  id: 'h103', number: '103', name: 'Oak Tech House', difficulty: 3,
  blurb: 'Start-up founders with a camera over the door and a keypad alarm in the hall.',
  at: [-10, -24.5, 0], lot: [17, 17],
  style: { wall: 'siding', color: 0x59646e, trim: 0xdfe2e3, roof: 0x2d3138, door: 0xb5652b },
  rooms: [
    { id: 'hall', kind: 'hall', name: 'Entry Hall', r: [-1, -7, 3, 7], tint: WHITE, f: [['e', 9.2, 'side_table', { on: ['keycard'] }], ['w', 13.3, 'plant']] },
    { id: 'living', kind: 'living', name: 'Living Room', r: [-9, 0, -1, 7], tint: GREY, f: [
      ['w', 3.5, 'tv_stand', { on: ['tv65'], in: ['console'] }], ['c', -5.2, 3.5, 3, 'sofa'], ['c', -6.7, 3.5, 1, 'coffee_table', { on: ['tablet'] }], ['c', -6.4, 3.5, 1, 'rug'], ['s', 1.1, 'armchair'],
      ['w', 1.6, 'shelf_metal', { on: ['smart_speaker'], in: ['headphones'] }], ['s', 7, 'floor_lamp'],
    ] },
    { id: 'kitchen', kind: 'kitchen', name: 'Kitchen', r: [-9, -7, -1, 0], floor: 'tile', tint: WHITE, f: [
      ['w', 1.2, 'fridge'], ['w', 2.3, 'counter', { on: ['coffee_machine'] }], ['w', 3.5, 'counter_sink'], ['w', 4.7, 'counter', { on: ['microwave'] }], ['w', 5.7, 'stove'], ['c', -5.6, -3.2, 1, 'island', { on: ['tablet'] }], ['c', -3, -2.6, 1, 'dining_table'],
    ] },
    { id: 'study', kind: 'study', name: 'Study', r: [3, 1, 9, 7], tint: NAVY, f: [
      ['n', 2.6, 'desk', { on: ['laptop'], in: ['usb_drive'] }], ['c', 5.6, 2.6, 0, 'office_chair'], ['s', 1.2, 'bookshelf', { in: ['blueprints'] }], ['n', 5, 'wall_safe', { tier: 1, in: ['cash_stack', 'crypto_wallet', 'documents'] }], ['s', 5.4, 'filing_cabinet', { in: ['cash_small'] }],
    ] },
    { id: 'lab', kind: 'gameroom', name: 'Hardware Lab', r: [3, -7, 9, 1], tint: SLATE, f: [
      ['e', 2, 'gaming_desk', { on: ['gaming_rig'], in: ['gpu'] }], ['e', 4.2, 'gaming_desk', { on: ['laptop'] }], ['e', 6.4, 'server_rack', { in: ['usb_drive'] }], ['n', 1.4, 'shelf_metal', { on: ['camera_dslr'], in: ['gpu'] }], ['w', 6.6, 'crate', { in: ['tablet'] }],
    ] },
    { id: 'garage', kind: 'garage', name: 'Garage', r: [9, -1, 14.5, 7], floor: 'concrete', tint: GREY, f: [['c', 12.6, 3.4, 0, 'car_sedan'], ['n', 2, 'workbench', { on: ['stereo'] }]] },
    { id: 'landing', kind: 'hall', name: 'Landing', level: 1, r: [-1, -7, 3, 7], tint: WHITE, floor: 'carpet', f: [['e', 13.6, 'plant'], ['s', 2, 'side_table', { on: ['vase'] }]] },
    { id: 'master', kind: 'bedroom', name: 'Master Bedroom', level: 1, r: [-9, 0, -1, 7], tint: SLATE, floor: 'carpet', f: [
      ['w', 3.5, 'bed_double'], ['w', 1.9, 'nightstand', { on: ['phone'], in: ['watch_luxury'] }], ['w', 5.1, 'nightstand', { on: ['phone'] }], ['n', 3, 'dresser', { on: ['earrings'], in: ['cash_stack'] }], ['n', 6, 'wardrobe', { in: ['necklace'] }], ['s', 6, 'tv_stand', { on: ['tv32'] }],
    ] },
    { id: 'bed2', kind: 'bedroom', name: "Kenji's Bedroom", level: 1, r: [-9, -7, -1, 0], tint: GREY, floor: 'carpet', f: [
      ['w', 3.5, 'bed_double'], ['w', 1.9, 'nightstand', { on: ['watch'], in: ['cash_small'] }], ['s', 5, 'desk', { on: ['laptop'] }], ['c', -4, -1.4, 2, 'office_chair'], ['s', 1.4, 'closet'],
    ] },
    { id: 'gaming', kind: 'gameroom', name: 'Game Room', level: 1, r: [3, -7, 9, 1], tint: NAVY, floor: 'carpet', f: [
      ['e', 1.8, 'gaming_desk', { on: ['gaming_rig'], in: ['headphones'] }], ['e', 4, 'gaming_desk', { on: ['gaming_rig'] }], ['c', 7.2, -5.2, 1, 'office_chair'], ['c', 7.2, -3, 1, 'office_chair'], ['s', 3, 'sofa'], ['w', 1.6, 'shelf_metal', { on: ['console'] }],
    ] },
    { id: 'bath', kind: 'bath', name: 'Bathroom', level: 1, r: [3, 1, 9, 4], floor: 'tile', tint: WHITE, f: [['e', 1.5, 'shower'], ['n', 3, 'toilet'], ['s', 4, 'sink', { in: ['earrings'] }]] },
    { id: 'store', kind: 'closet', name: 'Server Closet', level: 1, r: [3, 4, 9, 7], tint: GREY, f: [['e', 1.5, 'server_rack', { in: ['crypto_wallet'] }], ['s', 2, 'closet'], ['n', 3.4, 'shelf_metal', { on: ['tablet'] }]] },
  ],
  stairs: [{ r: [-0.9, -4.5, 0.3, 0], dir: '-z' }],
  openings: [
    { k: 'door', x: 1, z: 7, a: 'x', lock: pins(2) }, { k: 'arch', x: -1, z: 3.6, a: 'z', w: 1.8 }, { k: 'arch', x: -3.4, z: 0, a: 'x', w: 1.8 }, { k: 'door', x: -1, z: -5.8, a: 'z' }, { k: 'door', x: 3, z: 4.4, a: 'z' }, { k: 'door', x: 3, z: -3, a: 'z' },
    { k: 'door', x: 9, z: 5.4, a: 'z' }, { k: 'garage', x: 12, z: 7, a: 'x', w: 3, lock: pins(2) }, { k: 'glassdoor', x: -4, z: -7, a: 'x', w: 1.8, lock: pins(2) },
    { k: 'window', x: -5, z: 7, a: 'x', w: 2, lock: pins(2) }, { k: 'window', x: 6, z: 7, a: 'x', lock: pins(2) }, { k: 'window', x: 6.4, z: -7, a: 'x', lock: pins(1) }, { k: 'window', x: -9, z: 5.6, a: 'z', w: 1, lock: pins(2) },
    { k: 'door', x: -1, z: 3.6, a: 'z', lv: 1 }, { k: 'door', x: -1, z: -5.8, a: 'z', lv: 1 }, { k: 'door', x: 3, z: -3, a: 'z', lv: 1 }, { k: 'door', x: 3, z: 2.5, a: 'z', lv: 1 }, { k: 'door', x: 3, z: 5.4, a: 'z', lv: 1 },
    { k: 'window', x: -4.6, z: 7, a: 'x', w: 1.6, lv: 1, lock: pins(1) }, { k: 'window', x: -5, z: -7, a: 'x', w: 1.6, lv: 1, lock: pins(1) }, { k: 'window', x: 5.4, z: -7, a: 'x', w: 1.6, lv: 1, lock: pins(1) }, { k: 'window', x: 1, z: 7, a: 'x', lv: 1, lock: pins(1) },
  ],
  surfaces: [
    { r: [10, 7, 14.2, 17], s: 'concrete', use: 'driveway' }, { r: [0.2, 7, 1.8, 17], s: 'concrete', use: 'path' }, { r: [-8, -11, -1, -7], s: 'concrete', use: 'patio' }, { r: [-9, 7, -0.6, 8.4], s: 'dirt', use: 'planting' }, { r: [3, 7, 9, 8.4], s: 'dirt', use: 'planting' },
  ],
  yard: [
    ['c', -7.6, 7.8, 0, 'bush'], ['c', -2, 7.8, 0, 'bush'], ['c', 4.4, 7.8, 0, 'bush'], ['c', 7.6, 7.8, 0, 'bush'], ['c', 5, -8.4, 0, 'bush'], ['c', 8, -8.4, 0, 'bush'], ['c', -12.6, 10, 0, 'tree'], ['c', 6, 12.5, 0, 'tree'], ['c', -13, -12.5, 0, 'tree_pine'], ['c', 12, -11, 0, 'tree'],
    ['c', -6, -9.2, 0, 'patio_table'], ['c', 15.6, -5, 3, 'dumpster'], ['c', 9.2, 16.1, 0, 'mailbox'], ['c', -10.6, -2, 3, 'ac_unit'],
  ],
  fences: [
    { k: 'wood', a: 'x', c: -16.8, from: -16.7, to: 16.7 }, { k: 'wood', a: 'z', c: -16.7, from: -16.8, to: 3 }, { k: 'wood', a: 'z', c: 16.7, from: -16.8, to: 1 }, { k: 'wood', a: 'x', c: 3, from: -16.7, to: -9.1 },
  ],
  cctv: [{ x: 2.6, z: 7.3, y: 3.2, yaw: 0, sweep: 50 * DEG, range: 10 }],
  breakers: [{ x: 14.75, z: 1.6, yaw: Math.PI / 2 }],
  alarm: { x: 2.85, z: 6.1, yaw: -Math.PI / 2, tier: 1, armed: 'night' },
  patio: [-4.4, -9.2],
  residents: [
    { name: 'Alex Whitman', look: look(0xe8b893, 0x6b4a2f, 0x2b2f38, 0x474d58, 0xf0f0f0), bed: 'master', day: [
      [0, 'sleep', 'master', 'Asleep'], [7, 'shower', 'bath', 'Showering'], [7.75, 'breakfast', 'kitchen', 'Coffee'], [9, 'away', null, 'At the office'], [18.5, 'cook', 'kitchen', 'Cooking'], [20, 'tv', 'living', 'Streaming a series'], [23, 'sleep', 'master', 'Asleep'],
    ] },
    { name: 'Kenji Mori', look: look(0xe2b68c, 0x141210, 0x6a3f8a, 0x25272d, 0x8a8a8a), bed: 'bed2', day: [
      [0, 'game', 'gaming', 'Gaming late'], [2, 'sleep', 'bed2', 'Asleep'], [10, 'breakfast', 'kitchen', 'Breakfast'], [11, 'work_home', 'lab', 'Building hardware'], [14, 'away', null, 'Meetings downtown'], [18.5, 'eat', 'kitchen', 'Dinner'], [20, 'game', 'gaming', 'Gaming'],
    ] },
  ],
};

const pine: HouseSrc = {
  id: 'h104', number: '104', name: "Pine Collector's Residence", difficulty: 3,
  blurb: 'An antiques dealer. Glass cases, a wall of paintings and a dog loose in the back yard.',
  at: [50, 24.5, 2], lot: [17, 17],
  style: { wall: 'stone', color: 0x857c6e, trim: 0x4a3a2c, roof: 0x3a332d, door: 0x3a2417 },
  rooms: [
    { id: 'gallery', kind: 'gallery', name: 'Collection Room', r: [-8, -1, 4, 6], tint: WINE, f: [
      ['s', 2, 'wall_frame', { on: ['painting_large'] }], ['s', 7.2, 'wall_frame', { on: ['painting_small'] }], ['n', 1.2, 'display_case', { tier: 1, in: ['coin_collection'] }], ['n', 5.6, 'display_case', { tier: 1, in: ['statuette', 'watch_vintage'] }],
      ['c', -4, 2.4, 0, 'display_case', { tier: 2, in: ['faberge_egg'] }], ['c', -0.4, 2.4, 0, 'pedestal', { on: ['bronze_bust'] }], ['c', -2.2, 2.4, 0, 'rug'], ['e', 6, 'pedestal', { on: ['vase'] }],
    ] },
    { id: 'library', kind: 'library', name: 'Library', r: [-8, -8, -2, -1], tint: OLIVE, f: [
      ['w', 1.4, 'bookshelf', { in: ['stamp_album'] }], ['w', 2.8, 'bookshelf'], ['w', 4.2, 'bookshelf', { in: ['cash_small'] }], ['e', 3.4, 'fireplace', { on: ['clock_antique'] }], ['c', -5, -4.6, 1, 'armchair'], ['c', -5, -4.6, 0, 'rug'], ['e', 1.2, 'floor_lamp'], ['e', 5.4, 'grand_clock'],
    ] },
    { id: 'kitchen', kind: 'kitchen', name: 'Kitchen', r: [-2, -8, 4, -1], floor: 'tile', tint: CREAM, f: [
      ['w', 1.4, 'counter', { on: ['coffee_machine'] }], ['w', 2.6, 'counter_sink'], ['w', 3.6, 'stove'], ['w', 4.6, 'fridge'], ['c', 1.4, -4.6, 1, 'dining_table', { on: ['silverware'] }], ['e', 1.2, 'wine_rack', { on: ['wine'] }], ['e', 5, 'counter', { on: ['toaster'], in: ['silverware'] }],
    ] },
    { id: 'hall', kind: 'hall', name: 'Entry Hall', r: [4, -8, 8, 6], tint: SAND, f: [['s', 3.3, 'side_table', { on: ['vase'] }], ['w', 7.2, 'grand_clock'], ['n', 1.4, 'closet']] },
    { id: 'study', kind: 'study', name: 'Private Study', r: [-12, -4, -8, 3], tint: WINE, f: [
      ['w', 3.6, 'desk', { on: ['documents'], in: ['cash_stack'] }], ['c', -10.4, -0.4, 3, 'office_chair'], ['n', 2, 'wall_frame', { on: ['painting_small'], safe: { tier: 2, in: ['cash_brick', 'ring', 'bearer_bonds'] } }], ['s', 1.2, 'filing_cabinet', { in: ['documents'] }], ['s', 3.1, 'bookshelf'],
    ] },
    { id: 'garage', kind: 'garage', name: 'Workshop', r: [8, -1, 13, 6], floor: 'concrete', tint: GREY, f: [['n', 1.4, 'workbench', { on: ['clock_antique'] }], ['n', 3.6, 'shelf_metal', { in: ['cash_small'] }], ['e', 3, 'crate', { in: ['painting_small'] }], ['e', 4.4, 'crate', { in: ['bronze_bust'] }]] },
    { id: 'landing', kind: 'hall', name: 'Landing', level: 1, r: [4, -8, 8, 6], tint: SAND, floor: 'carpet', f: [['n', 1.2, 'side_table', { on: ['statuette'] }], ['s', 3, 'plant']] },
    { id: 'corridor', kind: 'hall', name: 'Upper Corridor', level: 1, r: [-8, -2, 4, 0], tint: SAND, floor: 'carpet', f: [['w', 1, 'side_table', { on: ['clock_antique'] }]] },
    { id: 'master', kind: 'bedroom', name: 'Master Bedroom', level: 1, r: [-1, 0, 4, 6], tint: WINE, floor: 'carpet', f: [
      ['e', 3, 'bed_double'], ['e', 1.5, 'nightstand', { on: ['watch'], in: ['ring'] }], ['e', 4.5, 'nightstand'], ['w', 2, 'dresser', { on: ['pearl_set'], in: ['cash_stack'] }], ['w', 4.4, 'wardrobe', { in: ['necklace'] }],
    ] },
    { id: 'bath', kind: 'bath', name: 'Bathroom', level: 1, r: [-4, 0, -1, 6], floor: 'tile', tint: WHITE, f: [['s', 1.5, 'bathtub'], ['w', 2.6, 'toilet'], ['e', 2.6, 'sink', { in: ['earrings'] }]] },
    { id: 'guest', kind: 'bedroom', name: 'Guest Room', level: 1, r: [-8, 0, -4, 6], floor: 'carpet', tint: SAGE, f: [['w', 3.4, 'bed_single'], ['w', 2.3, 'nightstand', { on: ['cash_small'] }], ['e', 4, 'wardrobe'], ['s', 2.4, 'side_table', { on: ['violin'] }]] },
    { id: 'studio', kind: 'gallery', name: 'Art Store', level: 1, r: [-8, -8, -1, -2], tint: GREY, f: [
      ['n', 1.4, 'wall_frame', { on: ['painting_large'] }], ['n', 5.4, 'wall_frame', { on: ['painting_large'] }], ['w', 2.6, 'display_case', { tier: 2, in: ['pearl_set', 'coin_collection'] }], ['c', -4, -4.8, 0, 'crate', { in: ['painting_small'] }], ['e', 3, 'shelf_metal', { on: ['vase'] }],
    ] },
    { id: 'sewing', kind: 'study', name: 'Restoration Room', level: 1, r: [-1, -8, 4, -2], tint: OLIVE, f: [['n', 2.6, 'workbench', { on: ['violin'], in: ['cash_small'] }], ['w', 3, 'bookshelf', { in: ['stamp_album'] }], ['e', 1.4, 'filing_cabinet', { in: ['documents'] }]] },
    { id: 'balcony', kind: 'balcony', name: 'Balcony', level: 1, r: [-1, 6, 4, 8], floor: 'concrete', f: [] },
  ],
  stairs: [{ r: [6.7, -3.5, 7.9, 1], dir: '-z' }],
  climbs: [{ bottom: [-1.7, 7], top: [-0.4, 7] }],
  openings: [
    { k: 'door', x: 5.6, z: 6, a: 'x', w: 1.2, lock: pins(2) }, { k: 'arch', x: 4, z: 3, a: 'z', w: 1.8 }, { k: 'door', x: 4, z: -5, a: 'z' }, { k: 'door', x: -5, z: -1, a: 'x' }, { k: 'arch', x: 0.6, z: -1, a: 'x', w: 1.6 }, { k: 'door', x: -8, z: 0.8, a: 'z', lock: pins(2) },
    { k: 'door', x: 8, z: 3.4, a: 'z' }, { k: 'garage', x: 10.5, z: 6, a: 'x', w: 3, lock: pins(2) }, { k: 'door', x: 1.4, z: -8, a: 'x', lock: pins(2) },
    { k: 'window', x: -3.2, z: 6, a: 'x', w: 1.4, lock: pins(2) }, { k: 'window', x: 2.6, z: 6, a: 'x', lock: pins(2) }, { k: 'window', x: -5, z: -8, a: 'x', w: 1.6, lock: pins(1) }, { k: 'window', x: -12, z: 1.4, a: 'z', w: 1, lock: pins(2) },
    { k: 'arch', x: 4, z: -1, a: 'z', w: 1.4, lv: 1 }, { k: 'door', x: 1.4, z: 0, a: 'x', lv: 1 }, { k: 'door', x: -2.4, z: 0, a: 'x', lv: 1 }, { k: 'door', x: -5.4, z: 0, a: 'x', lv: 1 }, { k: 'door', x: -4, z: -2, a: 'x', lv: 1, lock: pins(2) }, { k: 'door', x: 1.4, z: -2, a: 'x', lv: 1 },
    { k: 'glassdoor', x: 1.5, z: 6, a: 'x', w: 1.8, lv: 1, lock: pins(1) }, { k: 'window', x: -6, z: 6, a: 'x', lv: 1, lock: pins(1) }, { k: 'window', x: -4.6, z: -8, a: 'x', lv: 1, lock: pins(1) }, { k: 'window', x: 5.6, z: 6, a: 'x', w: 1, lv: 1, lock: pins(1) },
  ],
  surfaces: [
    { r: [8.6, 6, 12.6, 17], s: 'asphalt', use: 'driveway' }, { r: [4.8, 6, 6.4, 17], s: 'concrete', use: 'path' }, { r: [-1.2, -11.5, 6, -8], s: 'concrete', use: 'patio' }, { r: [-8, 6, 4, 7.6], s: 'dirt', use: 'planting' },
  ],
  yard: [
    ['c', -6.6, 6.9, 0, 'bush'], ['c', -4.6, 6.9, 0, 'bush'], ['c', -9.6, 4.2, 0, 'bush'], ['c', -7, -9, 0, 'bush'], ['c', -13.4, 11, 0, 'tree'], ['c', 0, 12.6, 0, 'tree'], ['c', -13, -11.5, 0, 'tree_pine'], ['c', 13, -12.4, 0, 'tree'],
    ['c', 3, -10, 0, 'patio_table'], ['c', 10.5, -7, 0, 'doghouse'], ['c', 14.6, 2.6, 3, 'trash_bins'], ['c', 7.6, 16.1, 0, 'mailbox'], ['c', -10, -14.4, 1, 'shed'], ['c', 8.9, -3, 1, 'ac_unit'],
  ],
  fences: [
    { k: 'wood', a: 'x', c: -16.8, from: -16.7, to: 16.7 }, { k: 'wood', a: 'z', c: -16.7, from: -16.8, to: 2.5 }, { k: 'wood', a: 'z', c: 16.7, from: -16.8, to: 0.5 }, { k: 'wood', a: 'x', c: 2.5, from: -16.7, to: -12.1 }, { k: 'wood', a: 'x', c: 0.5, from: 13.1, to: 16.7 },
  ],
  patio: [1.6, -10],
  residents: [
    { name: 'Arthur Pine', look: look(0xe0b090, 0xb8b4ac, 0x5a4632, 0x39332d, 0x2a1d14, 'bald'), bed: 'master', day: [
      [0, 'sleep', 'master', 'Asleep'], [6.5, 'breakfast', 'kitchen', 'Breakfast'], [8, 'chores', 'gallery', 'Dusting the collection'], [10, 'away', null, 'At the auction house'], [17, 'work_home', 'study', 'Accounts'], [19, 'eat', 'kitchen', 'Dinner'], [20.5, 'read', 'library', 'Reading by the fire'], [23, 'sleep', 'master', 'Asleep'],
    ] },
  ],
  guards: [{ kind: 'dog', name: 'Bruno', from: 0, to: 24, route: [[8, -10], [-6, -11.5], [-12, -8], [-4, -14], [12, -14]] }],
};

const willow: HouseSrc = {
  id: 'h105', number: '105', name: 'Willow Security Villa', difficulty: 4,
  blurb: 'A jeweller behind an iron gate. Overlapping cameras, lasers in the office and a guard at night.',
  at: [6, 25.5, 2], lot: [21, 18],
  style: { wall: 'stucco', color: 0xc8bda8, trim: 0x2c2f33, roof: 0x6e4433, door: 0x23272b },
  rooms: [
    { id: 'hall', kind: 'hall', name: 'Atrium', r: [-4, -5, 4, 7], floor: 'tile', tint: WHITE, f: [['c', 0.6, 2, 0, 'rug'], ['c', 1.2, 2, 0, 'pedestal', { on: ['vase'] }], ['e', 11, 'plant'], ['s', 1.4, 'side_table', { on: ['cash_small'] }]] },
    { id: 'living', kind: 'living', name: 'Lounge', r: [-13, 0, -4, 7], tint: SAND, f: [
      ['w', 3.5, 'tv_stand', { on: ['tv65'] }], ['c', -9.2, 3.5, 3, 'sofa'], ['c', -10.7, 3.5, 1, 'coffee_table', { on: ['tablet'] }], ['c', -10.4, 3.5, 1, 'rug'], ['s', 1.4, 'armchair'], ['s', 7.6, 'piano'], ['s', 3.2, 'wall_frame', { on: ['painting_large'] }],
    ] },
    { id: 'kitchen', kind: 'kitchen', name: 'Kitchen', r: [-13, -8, -4, 0], floor: 'tile', tint: GREY, f: [
      ['w', 1.4, 'fridge'], ['w', 2.5, 'counter', { on: ['coffee_machine'] }], ['w', 3.7, 'counter_sink'], ['w', 4.9, 'counter', { in: ['silverware'] }], ['w', 5.9, 'stove'], ['c', -9.6, -4, 1, 'island', { on: ['laptop'] }], ['c', -6.6, -3.4, 1, 'dining_table'], ['n', 7.6, 'wine_rack', { on: ['wine'] }],
    ] },
    { id: 'office', kind: 'study', name: 'Office', r: [4, -1, 12, 7], tint: NAVY, f: [
      ['s', 4, 'desk', { on: ['laptop'], in: ['documents', 'keycard'] }], ['c', 8, 5.4, 2, 'office_chair'], ['n', 4, 'wall_frame', { on: ['painting_small'], safe: { tier: 2, in: ['watch_vintage', 'cash_brick'] } }], ['e', 4.6, 'filing_cabinet', { in: ['bearer_bonds'] }], ['n', 1.4, 'bookshelf', { in: ['cash_stack'] }], ['n', 6.6, 'display_case', { tier: 2, in: ['watch_luxury'] }],
    ] },
    { id: 'theater', kind: 'theater', name: 'Home Theater', r: [4, -8, 12, -1], floor: 'carpet', tint: WINE, f: [
      ['e', 3.5, 'projector_screen'], ['c', 7, -5.4, 1, 'theater_seat'], ['c', 7, -4.4, 1, 'theater_seat'], ['c', 7, -3.4, 1, 'theater_seat'], ['n', 5, 'shelf_metal', { on: ['stereo'], in: ['console'] }],
    ] },
    { id: 'security', kind: 'security', name: 'Security Room', r: [-4, -8, 4, -5], tint: GREY, f: [['n', 4, 'security_desk', { on: ['keycard'], in: ['cash_small'] }], ['c', 0, -6.6, 0, 'office_chair'], ['e', 1.4, 'server_rack', { in: ['usb_drive'] }], ['w', 1.4, 'closet']] },
    { id: 'garage', kind: 'garage', name: 'Garage', r: [12, -2, 18, 7], floor: 'concrete', tint: GREY, f: [['c', 15.9, 3.2, 0, 'car_sedan'], ['n', 2, 'workbench'], ['n', 4.6, 'shelf_metal', { in: ['camera_dslr'] }]] },
    { id: 'landing', kind: 'hall', name: 'Gallery Landing', level: 1, r: [-4, -5, 4, 7], floor: 'carpet', tint: WHITE, f: [['s', 2.2, 'sofa'], ['e', 10.6, 'pedestal', { on: ['statuette'] }], ['s', 6, 'wall_frame', { on: ['painting_large'] }]] },
    { id: 'master', kind: 'bedroom', name: 'Master Suite', level: 1, r: [-13, 0, -4, 7], floor: 'carpet', tint: BLUSH, f: [
      ['w', 3.5, 'bed_double'], ['w', 1.9, 'nightstand', { on: ['phone'], in: ['ring'] }], ['w', 5.1, 'nightstand', { on: ['watch_luxury'] }], ['n', 5.6, 'dresser', { on: ['pearl_set'], in: ['cash_stack'] }], ['c', -8.6, 3.5, 3, 'sofa'], ['s', 1.6, 'closet'],
    ] },
    { id: 'dressing', kind: 'closet', name: 'Dressing Room', level: 1, r: [-13, -8, -8, 0], floor: 'carpet', tint: CREAM, f: [['w', 2, 'wardrobe', { in: ['necklace'] }], ['w', 4, 'wardrobe', { in: ['earrings'] }], ['c', -10.2, -4, 1, 'display_case', { tier: 1, in: ['watch_luxury', 'watch'] }], ['n', 2.6, 'closet']] },
    { id: 'mbath', kind: 'bath', name: 'Marble Bath', level: 1, r: [-8, -8, -4, 0], floor: 'tile', tint: WHITE, f: [['n', 1.6, 'bathtub'], ['w', 4, 'sink', { in: ['earrings'] }], ['w', 5.6, 'toilet'], ['s', 2.8, 'shower']] },
    { id: 'jewel', kind: 'vault', name: 'Jewelry Vault', level: 1, r: [4, -8, 12, -1], floor: 'tile', tint: SLATE, f: [
      ['e', 3.5, 'floor_safe', { tier: 3, in: ['diamond', 'gold_bar', 'tiara'] }], ['n', 2.4, 'display_case', { tier: 2, in: ['pearl_set', 'watch_vintage'] }], ['n', 5, 'display_case', { tier: 2, in: ['diamond'] }], ['s', 5, 'display_case', { tier: 2, in: ['watch_luxury', 'ring'] }],
    ] },
    { id: 'guest', kind: 'bedroom', name: 'Guest Suite', level: 1, r: [4, -1, 12, 7], floor: 'carpet', tint: SAGE, f: [['e', 4, 'bed_double'], ['e', 2.5, 'nightstand', { on: ['cash_small'] }], ['s', 3, 'desk', { on: ['laptop'] }], ['n', 4, 'wardrobe'], ['n', 6.2, 'wall_frame', { on: ['painting_small'] }]] },
    { id: 'powder', kind: 'bath', name: 'Bathroom', level: 1, r: [-4, -8, 4, -5], floor: 'tile', tint: WHITE, f: [['w', 1.5, 'toilet'], ['n', 3, 'sink'], ['e', 1.5, 'shower']] },
    { id: 'balcony', kind: 'balcony', name: 'Balcony', level: 1, r: [-11, 7, -6, 9], floor: 'tile', f: [] },
  ],
  stairs: [{ r: [-3.9, -2, -2.5, 3], dir: '-z' }],
  climbs: [{ bottom: [-11.7, 8], top: [-10.4, 8] }],
  openings: [
    { k: 'door', x: 0, z: 7, a: 'x', w: 1.4, lock: pins(3) }, { k: 'arch', x: -4, z: 5, a: 'z', w: 2 }, { k: 'door', x: -4, z: -3.6, a: 'z' }, { k: 'door', x: 4, z: 3, a: 'z', lock: pins(3) }, { k: 'door', x: 4, z: -3, a: 'z' }, { k: 'door', x: 0, z: -5, a: 'x', lock: pins(2) },
    { k: 'arch', x: -7.6, z: 0, a: 'x', w: 2 }, { k: 'door', x: 12, z: 0.6, a: 'z', lock: pins(2) }, { k: 'garage', x: 15, z: 7, a: 'x', w: 3.4, lock: pins(3) }, { k: 'glassdoor', x: -8.6, z: -8, a: 'x', w: 2, lock: pins(2) },
    { k: 'window', x: -7.6, z: 7, a: 'x', w: 1.6, lock: pins(2) }, { k: 'window', x: 10, z: 7, a: 'x', w: 1.4, lock: pins(2) }, { k: 'window', x: 7, z: -8, a: 'x', w: 1.6, lock: pins(2) }, { k: 'window', x: -13, z: 1.4, a: 'z', w: 1.2, lock: pins(2) },
    { k: 'door', x: -4, z: 5, a: 'z', lv: 1 }, { k: 'door', x: -10.5, z: 0, a: 'x', lv: 1 }, { k: 'door', x: -4, z: -3.6, a: 'z', lv: 1 }, { k: 'vault', x: 4, z: -3, a: 'z', w: 1.2, lv: 1, lock: keypad(2) }, { k: 'door', x: 4, z: 3, a: 'z', lv: 1 }, { k: 'door', x: 0, z: -5, a: 'x', lv: 1 },
    { k: 'glassdoor', x: -8.5, z: 7, a: 'x', w: 2, lv: 1, lock: pins(2) }, { k: 'window', x: 8, z: 7, a: 'x', w: 1.6, lv: 1, lock: pins(2) }, { k: 'window', x: 1.8, z: 7, a: 'x', lv: 1, lock: pins(2) }, { k: 'window', x: -10.5, z: -8, a: 'x', w: 1, lv: 1, lock: pins(2) },
  ],
  surfaces: [
    { r: [12.6, 7, 17.4, 18], s: 'concrete', use: 'driveway' }, { r: [-1.2, 7, 1.2, 18], s: 'tile', use: 'path' }, { r: [-13, -13, 8, -8], s: 'tile', use: 'patio' }, { r: [-13, 7, -1.6, 8.6], s: 'dirt', use: 'planting' }, { r: [2, 7, 12, 8.6], s: 'dirt', use: 'planting' },
  ],
  yard: [
    ['c', -5, 8, 0, 'bush'], ['c', -3, 8, 0, 'bush'], ['c', 3, 8, 0, 'bush'], ['c', 6, 8, 0, 'bush'], ['c', 10, 8, 0, 'bush'], ['c', -14.4, 3, 0, 'bush'], ['c', 9.6, -9.2, 0, 'bush'], ['c', -17.6, 12, 0, 'tree'], ['c', 7, 13.4, 0, 'tree'], ['c', -17, -13, 0, 'tree_pine'], ['c', 17, -13, 0, 'tree_pine'],
    ['c', -3, -14.6, 0, 'pool'], ['c', -10.5, -10.4, 0, 'patio_table'], ['c', 19.4, 0, 3, 'dumpster'], ['c', 18.8, 17.2, 0, 'mailbox'], ['c', 13.4, -3.2, 0, 'ac_unit'], ['c', -6, 13, 0, 'statue'],
  ],
  fences: [
    { k: 'stone', a: 'x', c: -17.7, from: -20.7, to: 20.7, h: 2.2 }, { k: 'stone', a: 'z', c: -20.7, from: -17.7, to: 17.4, h: 2.2 }, { k: 'stone', a: 'z', c: 20.7, from: -17.7, to: 17.4, h: 2.2 }, { k: 'iron', a: 'x', c: 17.4, from: -20.7, to: 20.7, h: 2 },
  ],
  cctv: [
    { x: 1.4, z: 7.3, y: 3.3, yaw: -20 * DEG, sweep: 45 * DEG, range: 11, power: 'main' }, { x: -13.3, z: 7.2, y: 3.3, yaw: 40 * DEG, sweep: 40 * DEG, range: 11, power: 'main' }, { x: 12.2, z: 7.3, y: 3.3, yaw: 10 * DEG, sweep: 40 * DEG, range: 11, power: 'main' },
    { x: 3, z: -8.3, y: 3.3, yaw: 180 * DEG, sweep: 55 * DEG, range: 11, power: 'main' }, { x: 3.7, z: 6.7, y: 2.6, lv: 1, yaw: 215 * DEG, sweep: 30 * DEG, range: 9, power: 'main' },
  ],
  lasers: [{ r: [4.2, 1.6, 11.8, 1.6], power: 'main' }, { r: [6.4, -0.8, 6.4, 6.8], power: 'main' }, { r: [9.8, -0.8, 9.8, 6.8], power: 'main' }],
  breakers: [{ x: 18.25, z: -0.6, yaw: Math.PI / 2, power: 'main' }],
  alarm: { x: 1.4, z: 6.85, yaw: Math.PI, tier: 2, armed: 'night' },
  patio: [-9, -10.4],
  residents: [
    { name: 'Victor Lang', look: look(0xd9a583, 0x2a211b, 0x1f2430, 0x1b1d24, 0x120e0c), bed: 'master', day: [
      [0, 'sleep', 'master', 'Asleep'], [6, 'exercise', 'hall', 'Morning workout'], [7, 'shower', 'mbath', 'Showering'], [8, 'breakfast', 'kitchen', 'Breakfast'], [9, 'away', null, 'At the showroom'], [19, 'work_home', 'office', 'Private calls'], [21, 'tv', 'theater', 'Home theater'], [23.5, 'sleep', 'master', 'Asleep'],
    ] },
    { name: 'Celeste Lang', look: look(0xecc3a4, 0x8b5a2b, 0x8a2b3c, 0x2b2430, 0x2a1015, 'long', true), bed: 'guest', day: [
      [0, 'sleep', 'guest', 'Asleep'], [8.5, 'breakfast', 'kitchen', 'Breakfast'], [10, 'patio', 'patio', 'By the pool'], [12, 'away', null, 'Lunch and shopping'], [17, 'cook', 'kitchen', 'Cooking'], [19, 'read', 'living', 'Reading'], [22, 'sleep', 'guest', 'Asleep'],
    ] },
  ],
  guards: [{ kind: 'guard', name: 'Officer Doyle', from: 20, to: 6, route: [[0, 12], [-15, 12], [-18, 0], [-15, -11], [0, -10.4], [15, -9], [19, -8], [11, 11]] }],
};

const crown: HouseSrc = {
  id: 'h106', number: '106', name: 'Crown Ridge Mansion', difficulty: 5,
  blurb: 'The estate at the end of the road. Everything on this street has been practice for it.',
  at: [-93, 0, 1], lot: [28, 22],
  style: { wall: 'stone', color: 0xa39a8a, trim: 0xe2dccd, roof: 0x2b2f38, door: 0x3b2116 },
  rooms: [
    { id: 'hall', kind: 'hall', name: 'Grand Hall', r: [-5, -6, 5, 9], floor: 'tile', tint: CREAM, f: [['c', 0.8, 4, 0, 'rug'], ['e', 9.0, 'pedestal', { on: ['bronze_bust'] }], ['e', 13.6, 'statue'], ['s', 8, 'grand_clock'], ['s', 2.4, 'side_table', { on: ['vase'] }], ['w', 1.0, 'plant']] },
    { id: 'living', kind: 'living', name: 'Drawing Room', r: [-17, 0, -5, 9], tint: WINE, f: [
      ['w', 4.5, 'fireplace', { on: ['clock_antique'] }], ['c', -12.6, 4.5, 3, 'sofa'], ['c', -14.2, 4.5, 1, 'coffee_table', { on: ['statuette'] }], ['c', -13.8, 4.5, 1, 'rug'], ['s', 1.6, 'armchair'], ['w', 1.8, 'armchair'], ['s', 5, 'piano'], ['n', 3, 'wall_frame', { on: ['painting_large'] }], ['n', 10.6, 'wall_frame', { on: ['painting_small'] }], ['c', -8.6, 3, 1, 'pool_table'],
    ] },
    { id: 'kitchen', kind: 'kitchen', name: 'Kitchen and Dining', r: [-17, -11, -5, 0], floor: 'tile', tint: WHITE, f: [
      ['w', 1.6, 'fridge'], ['w', 2.7, 'counter', { on: ['coffee_machine'] }], ['w', 3.9, 'counter_sink'], ['w', 5.1, 'counter', { on: ['microwave'], in: ['silverware'] }], ['w', 6.1, 'stove'], ['c', -13.6, -6.4, 1, 'island'], ['c', -8.8, -5.8, 1, 'dining_table', { on: ['silverware'] }], ['e', 2.6, 'wine_rack', { on: ['wine'] }], ['n', 9.8, 'wine_rack', { on: ['wine'] }],
    ] },
    { id: 'library', kind: 'library', name: 'Library', r: [5, 0, 15, 9], tint: OLIVE, f: [
      ['s', 1.4, 'bookshelf', { in: ['stamp_album'] }], ['s', 2.8, 'bookshelf'], ['s', 7.6, 'bookshelf', { in: ['cash_stack'] }], ['s', 9, 'bookshelf'], ['c', 10, 4, 2, 'desk', { on: ['documents'], in: ['car_keys'] }], ['c', 10, 5, 0, 'office_chair'], ['n', 1.6, 'display_case', { tier: 2, in: ['coin_collection'] }], ['n', 7.8, 'wall_frame', { on: ['painting_small'], safe: { tier: 2, in: ['cash_brick', 'watch_vintage'] } }],
    ] },
    { id: 'gallery', kind: 'gallery', name: 'Long Gallery', r: [5, -11, 15, 0], floor: 'hardwood', tint: SLATE, f: [
      ['n', 2, 'wall_frame', { on: ['painting_large'] }], ['n', 5, 'wall_frame', { on: ['painting_master'] }], ['n', 8, 'wall_frame', { on: ['painting_large'] }], ['e', 3, 'wall_frame', { on: ['painting_large'] }], ['e', 6, 'wall_frame', { on: ['painting_master'] }], ['c', 8, -5, 0, 'display_case', { tier: 3, in: ['faberge_egg'] }], ['c', 12, -5, 0, 'display_case', { tier: 3, in: ['tiara'] }], ['c', 10, -7.6, 0, 'pedestal', { on: ['bronze_bust'] }],
    ] },
    { id: 'security', kind: 'security', name: 'Security Room', r: [-5, -11, 0, -6], tint: GREY, f: [['n', 2.6, 'security_desk', { on: ['keycard'], in: ['cash_small'] }], ['c', -2.4, -9.5, 0, 'office_chair'], ['w', 2, 'server_rack', { in: ['usb_drive'] }], ['w', 3.6, 'closet']] },
    { id: 'vault', kind: 'vault', name: 'Master Vault', r: [0, -11, 5, -6], floor: 'tile', tint: SLATE, f: [['n', 2.5, 'floor_safe', { tier: 3, in: ['gold_bar', 'gold_bar', 'bearer_bonds', 'diamond', 'cash_brick'] }], ['e', 2.4, 'shelf_metal', { on: ['small_safe'], in: ['cash_brick'] }], ['w', 2.4, 'display_case', { tier: 3, in: ['diamond', 'tiara'] }]] },
    { id: 'garage', kind: 'garage', name: 'Motor Gallery', r: [15, -3, 23, 9], floor: 'concrete', tint: GREY, f: [['c', 21, 4.4, 0, 'car_sedan'], ['n', 2, 'workbench'], ['n', 6, 'shelf_metal', { in: ['cash_small'] }]] },
    { id: 'landing', kind: 'hall', name: 'Upper Gallery', level: 1, r: [-5, -6, 5, 9], floor: 'carpet', tint: CREAM, f: [['s', 6.4, 'sofa'], ['e', 8, 'pedestal', { on: ['statuette'] }], ['e', 11.6, 'wall_frame', { on: ['painting_large'] }], ['w', 1, 'plant']] },
    { id: 'master', kind: 'bedroom', name: 'Royal Suite', level: 1, r: [-17, 0, -5, 9], floor: 'carpet', tint: WINE, f: [
      ['w', 4.5, 'bed_double'], ['w', 2.9, 'nightstand', { on: ['watch_luxury'], in: ['ring'] }], ['w', 6.1, 'nightstand', { on: ['phone'] }], ['n', 6, 'dresser', { on: ['pearl_set'], in: ['cash_stack'] }], ['n', 9.4, 'wall_frame', { on: ['painting_small'], safe: { tier: 3, in: ['diamond', 'necklace', 'cash_brick'] } }], ['c', -10.4, 4.5, 3, 'sofa'], ['s', 10.4, 'closet'],
    ] },
    { id: 'mbath', kind: 'bath', name: 'Royal Bath', level: 1, r: [-17, -11, -11, 0], floor: 'tile', tint: WHITE, f: [['w', 3, 'bathtub'], ['n', 3.4, 'sink', { in: ['earrings'] }], ['w', 6, 'toilet'], ['e', 3, 'shower']] },
    { id: 'dressing', kind: 'closet', name: 'Dressing Room', level: 1, r: [-11, -11, -5, 0], floor: 'carpet', tint: BLUSH, f: [['w', 2.4, 'wardrobe', { in: ['necklace'] }], ['w', 4.4, 'wardrobe', { in: ['pearl_set'] }], ['c', -7.8, -5.4, 0, 'display_case', { tier: 2, in: ['watch_luxury', 'watch_vintage'] }], ['n', 3, 'closet']] },
    { id: 'study', kind: 'study', name: 'Private Office', level: 1, r: [5, 0, 15, 9], tint: NAVY, f: [
      ['e', 4.5, 'desk', { on: ['laptop'], in: ['usb_drive', 'blueprints'] }], ['c', 13, 4.5, 1, 'office_chair'], ['s', 2, 'bookshelf', { in: ['cash_stack'] }], ['s', 7.4, 'filing_cabinet', { in: ['documents'] }], ['n', 5, 'display_case', { tier: 2, in: ['statuette', 'coin_collection'] }],
    ] },
    { id: 'guest', kind: 'bedroom', name: 'Heir Suite', level: 1, r: [5, -11, 15, 0], floor: 'carpet', tint: SAGE, f: [['e', 5, 'bed_double'], ['e', 3.5, 'nightstand', { on: ['watch'], in: ['cash_small'] }], ['n', 3, 'gaming_desk', { on: ['gaming_rig'] }], ['n', 6.4, 'wardrobe', { in: ['cash_stack'] }], ['s', 7, 'side_table', { on: ['violin'] }]] },
    { id: 'theater', kind: 'theater', name: 'Cinema', level: 1, r: [-5, -11, 5, -6], floor: 'carpet', tint: WINE, f: [['w', 2.5, 'projector_screen'], ['c', 0.2, -9.6, 3, 'theater_seat'], ['c', 0.2, -8.6, 3, 'theater_seat'], ['c', 2.2, -9.6, 3, 'theater_seat'], ['c', 2.2, -8.6, 3, 'theater_seat'], ['e', 1.2, 'shelf_metal', { on: ['stereo'] }]] },
    { id: 'balcony', kind: 'balcony', name: 'Royal Balcony', level: 1, r: [-14, 9, -8, 11.5], floor: 'tile', f: [] },
  ],
  stairs: [{ r: [-4.9, -2, -3.3, 3.6], dir: '-z' }],
  climbs: [{ bottom: [-14.7, 10.2], top: [-13.4, 10.2] }],
  openings: [
    { k: 'door', x: 0, z: 9, a: 'x', w: 1.8, lock: pins(3) }, { k: 'arch', x: -5, z: 6.2, a: 'z', w: 2 }, { k: 'door', x: -5, z: -3.6, a: 'z' }, { k: 'door', x: 5, z: 5, a: 'z' }, { k: 'door', x: 5, z: -3, a: 'z', lock: pins(3) }, { k: 'door', x: -2, z: -6, a: 'x', lock: pins(3) },
    { k: 'vault', x: 2.5, z: -6, a: 'x', w: 1.3, lock: keypad(3) }, { k: 'arch', x: -8.4, z: 0, a: 'x', w: 2 }, { k: 'door', x: 10, z: 0, a: 'x', lock: pins(2) }, { k: 'door', x: 15, z: 1.4, a: 'z', lock: pins(2) }, { k: 'garage', x: 19, z: 9, a: 'x', w: 6.4, lock: pins(3) },
    { k: 'glassdoor', x: -11.6, z: -11, a: 'x', w: 2, lock: pins(3) }, { k: 'window', x: -9, z: 9, a: 'x', w: 2, lock: pins(2) }, { k: 'window', x: 10.3, z: 9, a: 'x', w: 1.8, lock: pins(3) }, { k: 'window', x: -17, z: 7.4, a: 'z', w: 1.4, lock: pins(2) }, { k: 'window', x: 14, z: -11, a: 'x', w: 1.2, lock: pins(3) },
    { k: 'door', x: -5, z: 6.2, a: 'z', lv: 1 }, { k: 'door', x: -14, z: 0, a: 'x', lv: 1 }, { k: 'door', x: -5, z: -3.6, a: 'z', lv: 1 }, { k: 'door', x: 5, z: 4, a: 'z', lv: 1, lock: pins(3) }, { k: 'door', x: 5, z: -3, a: 'z', lv: 1 }, { k: 'door', x: 0, z: -6, a: 'x', lv: 1 },
    { k: 'glassdoor', x: -11, z: 9, a: 'x', w: 2, lv: 1, lock: pins(2) }, { k: 'window', x: -1.6, z: 9, a: 'x', w: 1.8, lv: 1, lock: pins(2) }, { k: 'window', x: 10, z: 9, a: 'x', w: 1.8, lv: 1, lock: pins(2) }, { k: 'window', x: 10, z: -11, a: 'x', w: 1.6, lv: 1, lock: pins(2) }, { k: 'window', x: -7, z: -11, a: 'x', w: 1, lv: 1, lock: pins(2) },
  ],
  surfaces: [
    { r: [15.6, 9, 22.4, 22], s: 'concrete', use: 'driveway' }, { r: [-1.6, 9, 1.6, 22], s: 'tile', use: 'path' }, { r: [-17, -16, 4, -11], s: 'tile', use: 'patio' }, { r: [-17, 9, -2, 10.4], s: 'dirt', use: 'planting' }, { r: [2.4, 9, 15, 10.4], s: 'dirt', use: 'planting' },
  ],
  yard: [
    ['c', -6.6, 9.8, 0, 'bush'], ['c', -4, 9.8, 0, 'bush'], ['c', 4, 9.8, 0, 'bush'], ['c', 7, 9.8, 0, 'bush'], ['c', 13, 9.8, 0, 'bush'], ['c', -18.2, 3, 0, 'bush'], ['c', -18.2, -3, 0, 'bush'], ['c', 7, -12.2, 0, 'bush'], ['c', 11.6, -12.2, 0, 'bush'], ['c', 24.4, 5, 0, 'bush'],
    ['c', -7.5, 16.4, 0, 'fountain'], ['c', -20, 15, 0, 'tree'], ['c', 9, 16.4, 0, 'tree'], ['c', -24, -6, 0, 'tree_pine'], ['c', -24, 6, 0, 'tree_pine'], ['c', 25, -12, 0, 'tree_pine'], ['c', 18, -17, 0, 'tree'], ['c', -20, -18, 0, 'tree'],
    ['c', 4.5, 13.4, 0, 'statue'], ['c', -12.4, -13.6, 0, 'patio_table'], ['c', 10, -17.4, 0, 'pool'], ['c', 24.6, -1.4, 3, 'dumpster'], ['c', 25.4, 20.6, 0, 'mailbox'], ['c', 13.8, 14, 0, 'hedge'], ['c', -14, 14, 0, 'hedge'], ['c', -22, 11, 1, 'hedge'],
  ],
  fences: [
    { k: 'stone', a: 'x', c: -21.7, from: -27.7, to: 27.7, h: 2.4 }, { k: 'stone', a: 'z', c: -27.7, from: -21.7, to: 21.4, h: 2.4 }, { k: 'stone', a: 'z', c: 27.7, from: -21.7, to: 21.4, h: 2.4 }, { k: 'iron', a: 'x', c: 21.4, from: -27.7, to: 27.7, h: 2.2 },
  ],
  cctv: [
    { x: 2, z: 9.3, y: 3.6, yaw: 15 * DEG, sweep: 50 * DEG, range: 13, power: 'A' }, { x: -17.2, z: 9.2, y: 3.6, yaw: 0, sweep: 50 * DEG, range: 12, power: 'A' }, { x: 15, z: 9.3, y: 3.6, yaw: 20 * DEG, sweep: 45 * DEG, range: 12, power: 'A' },
    { x: -4, z: -11.3, y: 3.6, yaw: 180 * DEG, sweep: 55 * DEG, range: 12, power: 'A' }, { x: 4.7, z: 8.7, y: 2.7, yaw: 215 * DEG, sweep: 30 * DEG, range: 7, power: 'B' }, { x: 14.7, z: -0.3, y: 2.7, yaw: 225 * DEG, sweep: 30 * DEG, range: 11, power: 'B' },
    { x: 4.7, z: 8.7, y: 2.7, lv: 1, yaw: 215 * DEG, sweep: 30 * DEG, range: 11, power: 'B' },
  ],
  lasers: [{ r: [5.2, -3.9, 14.8, -3.9], power: 'B' }, { r: [10, -10.8, 10, -8.2], power: 'B' }, { r: [0.2, -7.6, 4.8, -7.6], power: 'B' }],
  breakers: [{ x: 23.25, z: 2, yaw: Math.PI / 2, power: 'A', label: 'Exterior Grid' }, { x: -17.25, z: -8.4, yaw: -Math.PI / 2, power: 'B', label: 'Interior Grid' }],
  alarm: { x: 1.6, z: 8.85, yaw: Math.PI, tier: 3, armed: 'always' },
  patio: [-10.4, -13.6],
  residents: [
    { name: 'Sebastian Crown', look: look(0xe2b497, 0x8f8a82, 0x3a1420, 0x1a1a20, 0x0e0b0a), bed: 'master', day: [
      [0, 'sleep', 'master', 'Asleep'], [7, 'breakfast', 'kitchen', 'Breakfast'], [8.5, 'work_home', 'study', 'Morning calls'], [11, 'away', null, 'At the club'], [16, 'read', 'library', 'In the library'], [19, 'eat', 'kitchen', 'Formal dinner'], [20.5, 'tv', 'theater', 'Cinema'], [22.5, 'read', 'living', 'Nightcap by the fire'], [23.75, 'sleep', 'master', 'Asleep'],
    ] },
    { name: 'Julian Crown', look: look(0xe8bfa2, 0x3a2a1c, 0xd7d2c6, 0x35466a, 0xf2f2f2), bed: 'guest', day: [
      [0, 'game', 'guest', 'Up late gaming'], [0.5, 'sleep', 'guest', 'Asleep'], [11, 'breakfast', 'kitchen', 'Late breakfast'], [12.5, 'patio', 'patio', 'By the pool'], [15, 'away', null, 'Out with friends'], [21, 'game', 'guest', 'Gaming'],
    ] },
  ],
  guards: [
    // The two outside walk there and back: closing the loop would take them through the house.
    { kind: 'guard', name: 'Sergeant Voss', sight: 9.5, pace: 1.05, from: 0, to: 24, route: [[0, 14], [-12, 13], [-21, 8], [-21.5, -8], [-14, -14], [-2, -14], [-14, -14], [-21.5, -8], [-21, 8], [-12, 13]] },
    { kind: 'guard', name: 'Guard Ames', sight: 9.5, pace: 1.05, from: 18, to: 8, route: [[2, 13], [13, 12], [25, 12], [25.5, -6], [16, -13], [5.4, -13.4], [16, -13], [25.5, -6], [25, 12], [13, 12]] },
    { kind: 'guard', name: 'Guard Ortiz', sight: 9.5, pace: 1.05, from: 19, to: 7, route: [[1, 7], [1.5, -4], [-7, -3], [-11, -9.6], [-15.6, -9.6], [-10.6, -3.4], [-10, 7.6], [-15.6, 2], [-7, 6.2], [1, 2]] },
  ],
};

export const HOUSE_SOURCES: HouseSrc[] = [maple, cedar, oak, pine, willow, crown];
