import type {
  BuildingConfig,
  FeatureKey,
  FloorConfig,
  LayoutType,
  Opening,
  OpeningSpec,
  UnitConfig,
  UnitSide,
  UnitStatus,
} from '../types.ts';

// Facade rhythm, steps, loggias and floor count follow the supplied street photograph of
// Block A. Bay 0 (cropped in the photo), the rear, the sides, every unit and every status
// below are illustrative.

type StatusCode = 'A' | 'R' | 'S';
const STATUS: Record<StatusCode, UnitStatus> = { A: 'available', R: 'reserved', S: 'sold' };

interface Slot {
  bays: readonly [number, number];
  side: UnitSide;
  layout: LayoutType;
  area: number;
  features: readonly FeatureKey[];
  tour?: string;
}

const BEDROOMS: Record<LayoutType, number> = { '1+1': 1, '2+1': 2, '3+1': 3 };
const BATHROOMS: Record<LayoutType, number> = { '1+1': 1, '2+1': 1, '3+1': 2 };

/** Numbers the slots 01, 02, ... and reads one status letter per slot. */
function units(level: number, slots: readonly Slot[], statuses: string): UnitConfig[] {
  return slots.map((slot, index) => ({
    id: `A-${level * 100 + index + 1}`,
    bays: slot.bays,
    side: slot.side,
    layout: slot.layout,
    bedrooms: BEDROOMS[slot.layout],
    bathrooms: BATHROOMS[slot.layout],
    area: slot.area,
    status: STATUS[statuses[index] as StatusCode],
    features: slot.features,
    ...(slot.tour ? { tour: slot.tour } : {}),
  }));
}

const corner = (tour?: string): Slot => ({
  bays: [12, 12],
  side: 'through',
  layout: '2+1',
  area: 100,
  features: ['cornerLoggia', 'dualAspect', 'openKitchen', 'wardrobes', 'laundry'],
  tour,
});

const FRONT_WIDE: Slot[] = [
  { bays: [9, 11], side: 'front', layout: '2+1', area: 74, features: ['frontBalcony', 'openKitchen', 'wardrobes'] },
  { bays: [6, 8], side: 'front', layout: '2+1', area: 74, features: ['frontBalcony', 'openKitchen', 'wardrobes'] },
];
const FRONT_LEFT: Slot[] = [
  { bays: [4, 5], side: 'front', layout: '1+1', area: 54, features: ['loggia', 'openKitchen'] },
  { bays: [2, 3], side: 'front', layout: '1+1', area: 55, features: ['frontBalcony', 'openKitchen'] },
  { bays: [0, 1], side: 'front', layout: '1+1', area: 50, features: ['frontBalcony', 'openKitchen'] },
];
const REAR_LEFT: Slot[] = [
  { bays: [0, 2], side: 'rear', layout: '2+1', area: 86, features: ['rearBalcony', 'openKitchen', 'wardrobes'] },
  { bays: [3, 4], side: 'rear', layout: '1+1', area: 66, features: ['rearBalcony', 'openKitchen'] },
];
const REAR_RIGHT: Slot[] = [
  { bays: [7, 8], side: 'rear', layout: '1+1', area: 59, features: ['rearBalcony', 'openKitchen'] },
  { bays: [9, 11], side: 'rear', layout: '2+1', area: 86, features: ['rearBalcony', 'openKitchen', 'wardrobes'] },
];

const TYPICAL_SLOTS = (tour?: string): Slot[] => [corner(tour), ...FRONT_WIDE, ...FRONT_LEFT, ...REAR_LEFT, ...REAR_RIGHT];

/** Lower floors have a plain front behind the running balcony. */
const withoutLoggia = (slot: Slot): Slot => ({
  ...slot,
  features: slot.features.map((key) => (key === 'loggia' || key === 'cornerLoggia' ? 'frontBalcony' : key)),
});

const D: Opening = 'door';
/** Rear door of the corner apartments, moved over to the second bedroom. */
const REAR_CORNER: OpeningSpec = { kind: 'door', shift: 0.775 };
const REAR_TYPICAL: OpeningSpec[] = [D, D, D, D, D, 'core', 'none', D, D, D, D, D, REAR_CORNER];

function typical(level: number, statuses: string, options: { loggias: boolean; tour?: string }): FloorConfig {
  return {
    level,
    bays: [0, 12],
    front: options.loggias
      ? [D, D, D, 'wide', 'loggia', D, D, D, D, D, D, D, 'corner']
      : [D, D, D, 'wide', D, D, D, D, D, D, D, D, D],
    rear: REAR_TYPICAL,
    screens: [2, 4, 6, 9, 12],
    units: units(level, options.loggias ? TYPICAL_SLOTS(options.tour) : TYPICAL_SLOTS().map(withoutLoggia), statuses),
  };
}

export const blockA: BuildingConfig = {
  id: 'a',
  name: { en: 'Block A', tr: 'A Blok' },
  sign: 'A BLOK',
  bays: [3.6, 3.6, 3.6, 4.3, 3.9, 3.9, 3.6, 3.6, 3.6, 3.6, 3.6, 3.6, 5.85],
  depth: 15.45,
  balconyDepth: 1.25,
  loggiaDepth: 1.6,
  groundHeight: 3.9,
  storeyHeight: 3.1,
  entranceBay: 6,
  corridor: { from: 6.3, width: 1.6 },
  core: [5, 6],
  sideOpenings: [
    { from: 2.05, to: 4.35 },
    { from: 8.2, to: 10.9 },
  ],
  gym: [8, 12],
  pergola: { level: 10, bays: [8, 9] },
  floors: [
    typical(1, 'SSRSASSASR', { loggias: false }),
    typical(2, 'SASSSRSSAS', { loggias: false }),
    typical(3, 'ASSASRASSS', { loggias: true, tour: 'corner-2-1' }),
    typical(4, 'RSASSASSRS', { loggias: true }),
    typical(5, 'SARSSASRSA', { loggias: true }),
    {
      level: 6,
      bays: [0, 10],
      front: [D, D, D, 'wide', 'loggia', D, D, D, D, D, D],
      rear: [D, D, D, D, D, 'core', 'none', D, D, D, D],
      screens: [2, 4, 6, 9],
      units: units(
        6,
        [
          { bays: [9, 10], side: 'front', layout: '1+1', area: 78, features: ['terrace', 'openKitchen'] },
          { bays: [6, 8], side: 'front', layout: '2+1', area: 74, features: ['frontBalcony', 'openKitchen', 'wardrobes'] },
          ...FRONT_LEFT,
          ...REAR_LEFT,
          { bays: [7, 8], side: 'rear', layout: '1+1', area: 59, features: ['rearBalcony', 'openKitchen'] },
          { bays: [9, 10], side: 'rear', layout: '1+1', area: 81, features: ['terrace', 'openKitchen'] },
        ],
        'ASSRSSASR',
      ),
    },
    {
      level: 7,
      bays: [0, 9],
      front: [D, D, D, 'wide', D, D, D, D, D, D],
      rear: [D, D, D, D, D, 'core', 'none', D, D, D],
      screens: [2, 4, 6, 8],
      units: units(
        7,
        [
          { bays: [8, 9], side: 'front', layout: '1+1', area: 62, features: ['terrace', 'openKitchen'] },
          { bays: [6, 7], side: 'front', layout: '1+1', area: 51, features: ['frontBalcony', 'openKitchen'] },
          { bays: [4, 5], side: 'front', layout: '1+1', area: 54, features: ['frontBalcony', 'openKitchen'] },
          { bays: [2, 3], side: 'front', layout: '1+1', area: 55, features: ['frontBalcony', 'openKitchen'] },
          { bays: [0, 1], side: 'front', layout: '1+1', area: 50, features: ['frontBalcony', 'openKitchen'] },
          ...REAR_LEFT,
          { bays: [7, 9], side: 'rear', layout: '2+1', area: 95, features: ['terrace', 'openKitchen', 'wardrobes'] },
        ],
        'RSASSSRA',
      ),
    },
    {
      level: 8,
      bays: [2, 9],
      front: [D, 'transom', D, D, D, D, 'narrow', D],
      rear: [D, D, D, 'core', 'none', D, D, D],
      screens: [4, 6, 8],
      units: units(
        8,
        [
          { bays: [8, 9], side: 'front', layout: '1+1', area: 51, features: ['frontBalcony', 'openKitchen'] },
          { bays: [6, 7], side: 'front', layout: '1+1', area: 51, features: ['frontBalcony', 'openKitchen'] },
          { bays: [4, 5], side: 'front', layout: '1+1', area: 54, features: ['frontBalcony', 'openKitchen'] },
          { bays: [2, 3], side: 'front', layout: '1+1', area: 102, features: ['terrace', 'openKitchen'] },
          { bays: [2, 4], side: 'rear', layout: '2+1', area: 128, features: ['terrace', 'openKitchen', 'wardrobes'] },
          { bays: [7, 9], side: 'rear', layout: '2+1', area: 86, features: ['rearBalcony', 'openKitchen', 'wardrobes'] },
        ],
        'SRSASA',
      ),
    },
    {
      level: 9,
      bays: [2, 9],
      height: 4.7,
      front: ['blank', D, D, 'narrow', D, D, 'transom', D],
      rear: [D, D, D, 'core', 'none', D, D, D],
      screens: [6],
      units: units(
        9,
        [
          { bays: [6, 9], side: 'front', layout: '3+1', area: 98, features: ['frontBalcony', 'tallCeiling', 'openKitchen', 'wardrobes'] },
          { bays: [2, 5], side: 'front', layout: '3+1', area: 107, features: ['frontBalcony', 'tallCeiling', 'openKitchen', 'wardrobes'] },
          { bays: [2, 4], side: 'rear', layout: '2+1', area: 94, features: ['rearBalcony', 'tallCeiling', 'openKitchen'] },
          { bays: [7, 9], side: 'rear', layout: '2+1', area: 86, features: ['rearBalcony', 'tallCeiling', 'openKitchen'] },
        ],
        'RASR',
      ),
    },
    {
      level: 10,
      bays: [2, 7],
      height: 3.3,
      front: [D, 'narrow', D, 'small', 'quad', 'none'],
      rear: [D, D, D, 'core', 'none', D],
      screens: [],
      units: units(
        10,
        [
          { bays: [5, 7], side: 'through', layout: '3+1', area: 176, features: ['pergola', 'openKitchen', 'wardrobes', 'laundry'] },
          { bays: [2, 4], side: 'through', layout: '3+1', area: 168, features: ['frontBalcony', 'dualAspect', 'openKitchen', 'wardrobes', 'laundry'] },
        ],
        'AS',
      ),
    },
  ],
};

/** Neighbouring block seen behind the main building. Scenery only, never selectable. */
export const blockB: BuildingConfig = {
  ...blockA,
  id: 'b',
  name: { en: 'Block B', tr: 'B Blok' },
  sign: 'B BLOK',
  bays: [3.6, 3.6, 4.3, 3.6, 3.6, 3.6, 3.6, 5.85],
  entranceBay: 3,
  core: [3, 4],
  pergola: { level: 6, bays: [5, 6] },
  floors: [1, 2, 3, 4, 5, 6].map((level): FloorConfig => {
    const last = level === 6 ? 4 : level === 5 ? 6 : 7;
    const front: Opening[] = [D, 'wide', 'loggia', D, D, D, D, 'corner'];
    const rear: OpeningSpec[] = [D, D, D, 'core', 'none', D, D, REAR_CORNER];
    return {
      level,
      bays: [0, last],
      front: front.slice(0, last + 1),
      rear: rear.slice(0, last + 1),
      screens: [2, 4],
      units: [],
    };
  }),
};
