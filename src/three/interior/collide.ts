import { BALCONY, BALCONY_DOOR, LOGGIA_DOOR, OBSTACLES, solids, WALLS, type Rect } from './plan.ts';

// Walking without passing through anything. Works on plan rectangles only, so it runs in tests.

/** Half the width of a visitor in metres. */
export const RADIUS = 0.23;

function blockers(): Rect[] {
  const list: Rect[] = Object.values(OBSTACLES).slice();
  for (const wall of WALLS) {
    const [x0, z0, x1, z1] = wall.rect;
    list.push(...solids(wall));
    for (const gap of wall.gaps) {
      if (gap.kind === 'door' && wall.id !== 'west') continue;
      const open = wall.id === 'south' ? LOGGIA_DOOR : wall.id === 'east' && gap.from === BALCONY_DOOR.from ? BALCONY_DOOR : null;
      const parts = open ? [[gap.from, open.from], [open.to, gap.to]] : [[gap.from, gap.to]];
      for (const [a, b] of parts) if (b - a > 0.01) list.push(wall.along === 'x' ? [a, z0, b, z1] : [x0, a, x1, b]);
    }
  }
  // Balustrades and the screen towards the neighbour.
  list.push([-0.6, BALCONY.south, 8, 3.6], [BALCONY.east, -15, 8, 3.6], [-0.6, -0.2, 0.02, 3.6]);
  return list;
}

export const BLOCKERS: readonly Rect[] = blockers();

/** Pushes a point out of every rectangle it is too close to. */
export function resolve(x: number, z: number, radius = RADIUS): [number, number] {
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const [x0, z0, x1, z1] of BLOCKERS) {
      const nx = Math.min(x1, Math.max(x0, x));
      const nz = Math.min(z1, Math.max(z0, z));
      const dx = x - nx;
      const dz = z - nz;
      const distance = Math.hypot(dx, dz);
      if (distance >= radius) continue;
      if (distance > 1e-6) {
        const push = (radius - distance) / distance;
        x += dx * push;
        z += dz * push;
      } else {
        // The centre is inside: leave by the nearest side.
        const out = [x - x0, x1 - x, z - z0, z1 - z];
        const side = out.indexOf(Math.min(...out));
        if (side === 0) x = x0 - radius;
        else if (side === 1) x = x1 + radius;
        else if (side === 2) z = z0 - radius;
        else z = z1 + radius;
      }
      moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}

/** Moves by (dx, dz) and slides along whatever is in the way. */
export function walk(x: number, z: number, dx: number, dz: number): [number, number] {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
  for (let i = 0; i < steps; i++) [x, z] = resolve(x + dx / steps, z + dz / steps);
  return [x, z];
}

export const isFree = (x: number, z: number, radius = RADIUS): boolean =>
  BLOCKERS.every(([x0, z0, x1, z1]) => Math.hypot(x - Math.min(x1, Math.max(x0, x)), z - Math.min(z1, Math.max(z0, z))) >= radius - 1e-4);

const CELL = 0.13;
const GRID = { x0: -0.2, z0: -14, nx: 58, nz: 132 } as const;
/** 0 blocked, 1 only just wide enough, 2 comfortable. */
let open: Uint8Array | null = null;

function grid(): Uint8Array {
  if (open) return open;
  open = new Uint8Array(GRID.nx * GRID.nz);
  for (let j = 0; j < GRID.nz; j++) {
    for (let i = 0; i < GRID.nx; i++) {
      const [x, z] = [GRID.x0 + i * CELL, GRID.z0 + j * CELL];
      open[j * GRID.nx + i] = isFree(x, z, RADIUS + 0.03) ? 2 : isFree(x, z, RADIUS - 0.035) ? 1 : 0;
    }
  }
  return open;
}

function clearLine(a: readonly [number, number], b: readonly [number, number]): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.06);
  for (let i = 1; i < n; i++) if (!isFree(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, RADIUS + 0.02)) return false;
  return true;
}

/** Shortest walkable way between two points, or null when they are not connected. */
export function route(from: readonly [number, number], to: readonly [number, number]): [number, number][] | null {
  const free = grid();
  const { nx, nz, x0, z0 } = GRID;
  const nearest = ([x, z]: readonly [number, number]): number => {
    let best = -1;
    let near = Infinity;
    for (let k = 0; k < free.length; k++) {
      if (!free[k]) continue;
      const d = Math.hypot(x0 + (k % nx) * CELL - x, z0 + Math.floor(k / nx) * CELL - z);
      if (d < near) [near, best] = [d, k];
    }
    return best;
  };
  const start = nearest(from);
  const goal = nearest(to);
  if (start < 0 || goal < 0) return null;
  const cost = new Float32Array(free.length).fill(Infinity);
  const previous = new Int32Array(free.length).fill(-1);
  const done = new Uint8Array(free.length);
  const queue: number[] = [start];
  cost[start] = 0;
  const guess = (k: number) => Math.hypot((k % nx) - (goal % nx), Math.floor(k / nx) - Math.floor(goal / nx));
  while (queue.length) {
    let pick = 0;
    for (let i = 1; i < queue.length; i++) if (cost[queue[i]] + guess(queue[i]) < cost[queue[pick]] + guess(queue[pick])) pick = i;
    const k = queue.splice(pick, 1)[0];
    if (k === goal) break;
    if (done[k]) continue;
    done[k] = 1;
    const [i, j] = [k % nx, Math.floor(k / nx)];
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        const [a, b] = [i + di, j + dj];
        if ((!di && !dj) || a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const m = b * nx + a;
        if (!free[m] || done[m]) continue;
        if (di && dj && (!free[j * nx + a] || !free[b * nx + i])) continue;
        // Narrow places are used when there is no other way.
        const next = cost[k] + Math.hypot(di, dj) * (free[m] === 2 ? 1 : 4);
        if (next < cost[m]) {
          cost[m] = next;
          previous[m] = k;
          queue.push(m);
        }
      }
    }
  }
  if (cost[goal] === Infinity) return null;
  const cells: [number, number][] = [];
  for (let k = goal; k >= 0; k = previous[k]) cells.unshift([x0 + (k % nx) * CELL, z0 + Math.floor(k / nx) * CELL]);
  cells[cells.length - 1] = [to[0], to[1]];
  // Straighten: keep only the corners that are needed.
  const path: [number, number][] = [];
  let at: readonly [number, number] = from;
  let i = 0;
  while (i < cells.length) {
    let far = i;
    for (let j = cells.length - 1; j > i; j--) {
      if (clearLine(at, cells[j])) {
        far = j;
        break;
      }
    }
    path.push(cells[far]);
    at = cells[far];
    i = far + 1;
  }
  return path;
}
