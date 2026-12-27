// Floor plan of the corner apartment, shared by the 3D model, the walls it collides with,
// the opened storey, the mini map and the drawing on the page. Apartment metres: x runs from
// the party wall to the side facade, z is 0 at the loggia glazing, negative towards the rear.

export type Rect = readonly [x0: number, z0: number, x1: number, z1: number];

export const CLEAR_HEIGHT = 2.6;
export const DOOR_HEAD = 2.1;
export const WINDOW_HEAD = 2.3;

/** Party wall face and loggia glazing, measured from the corner bay of the block. */
export const ORIGIN = { bay: 12, z: -1.6 } as const;

export interface Room {
  id: string;
  rect: Rect;
}

export const ROOMS: readonly Room[] = [
  { id: 'living', rect: [0, -4.2, 5.6, -0.25] },
  { id: 'kitchen', rect: [2.2, -6, 5.6, -4.2] },
  { id: 'hall', rect: [0, -10.85, 2.05, -4.2] },
  { id: 'bath', rect: [0, -13.6, 2.05, -10.97] },
  { id: 'bed1', rect: [2.2, -9.72, 5.6, -6.12] },
  { id: 'bed2', rect: [2.2, -13.6, 5.6, -9.84] },
  { id: 'loggia', rect: [0, 0, 5.85, 2.73] },
];

/** Gap in a wall. `head` is the height of the opening. */
export interface Gap {
  from: number;
  to: number;
  sill?: number;
  head: number;
  kind: 'door' | 'slider' | 'window' | 'open';
}

export interface Wall {
  id: string;
  rect: Rect;
  /** Axis the wall runs along. */
  along: 'x' | 'z';
  gaps: readonly Gap[];
  facade?: boolean;
}

export const WALLS: readonly Wall[] = [
  {
    id: 'south',
    rect: [0, -0.25, 5.85, 0],
    along: 'x',
    facade: true,
    gaps: [{ from: 0.12, to: 5.44, head: WINDOW_HEAD, kind: 'slider' }],
  },
  {
    id: 'east',
    rect: [5.6, -13.85, 5.85, 0],
    along: 'z',
    facade: true,
    gaps: [
      { from: -9.15, to: -6.75, head: WINDOW_HEAD, kind: 'slider' },
      { from: -2.8, to: -0.4, head: WINDOW_HEAD, kind: 'slider' },
    ],
  },
  { id: 'north', rect: [-0.2, -13.85, 5.6, -13.6], along: 'x', facade: true, gaps: [{ from: 2.5, to: 4.9, head: WINDOW_HEAD, kind: 'slider' }] },
  { id: 'west', rect: [-0.2, -13.6, 0, 0], along: 'z', gaps: [{ from: -5.95, to: -5, head: DOOR_HEAD, kind: 'door' }] },
  {
    id: 'spine',
    rect: [2.05, -13.6, 2.2, -4.2],
    along: 'z',
    gaps: [
      { from: -10.75, to: -9.92, head: DOOR_HEAD, kind: 'door' },
      { from: -9.64, to: -8.81, head: DOOR_HEAD, kind: 'door' },
    ],
  },
  { id: 'kitchen-bed1', rect: [2.2, -6.12, 5.6, -6], along: 'x', gaps: [] },
  { id: 'bed1-bed2', rect: [2.2, -9.84, 5.6, -9.72], along: 'x', gaps: [] },
  { id: 'hall-bath', rect: [0, -10.97, 2.05, -10.85], along: 'x', gaps: [{ from: 1.02, to: 1.82, head: DOOR_HEAD, kind: 'door' }] },
];

/** Panels of the loggia glazing; the open gap is where visitors walk through. */
export const LOGGIA_DOOR = { from: 2.78, to: 4.11 } as const;

/** Solid stretches of a wall between its gaps. */
export function solids(wall: Wall): Rect[] {
  const [x0, z0, x1, z1] = wall.rect;
  const list: Rect[] = [];
  let cursor = wall.along === 'x' ? x0 : z0;
  const end = wall.along === 'x' ? x1 : z1;
  for (const gap of [...wall.gaps].sort((a, b) => a.from - b.from)) {
    if (gap.from > cursor) list.push(wall.along === 'x' ? [cursor, z0, gap.from, z1] : [x0, cursor, x1, gap.from]);
    cursor = gap.to;
  }
  if (end > cursor) list.push(wall.along === 'x' ? [cursor, z0, end, z1] : [x0, cursor, x1, end]);
  return list;
}

export const roomAt = (x: number, z: number): string | null =>
  ROOMS.find(({ rect }) => x >= rect[0] - 0.1 && x <= rect[2] + 0.1 && z >= rect[1] - 0.1 && z <= rect[3] + 0.1)?.id ?? null;
