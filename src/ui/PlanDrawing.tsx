import type { ReactNode } from 'react';
import { BALCONY, OBSTACLES, ROOMS, solids, WALLS, type Rect } from '../three/interior/plan.ts';

/** Plan of the apartment in metres. Upright: street side at the bottom. Turned: street side on the left. */
export type PlanPosition = 'upright' | 'turned';

const BOUNDS = { x0: -0.35, x1: BALCONY.east + 0.2, z0: -14, z1: BALCONY.south + 0.25 };
const WIDTH = BOUNDS.x1 - BOUNDS.x0;
const LENGTH = BOUNDS.z1 - BOUNDS.z0;

/** Position on the drawing as a share of its width and height. */
export function planPoint(x: number, z: number, position: PlanPosition): [number, number] {
  return position === 'upright' ? [(x - BOUNDS.x0) / WIDTH, (z - BOUNDS.z0) / LENGTH] : [(BOUNDS.z1 - z) / LENGTH, (x - BOUNDS.x0) / WIDTH];
}

export const roomCentre = (id: string): [number, number] => {
  const [x0, z0, x1, z1] = ROOMS.find((r) => r.id === id)!.rect;
  return [(x0 + x1) / 2, (z0 + z1) / 2];
};

const box = ([x0, z0, x1, z1]: Rect) => ({ x: x0, y: z0, width: x1 - x0, height: z1 - z0 });
/** Things that are built in or stand on the floor; the rest would only clutter the drawing. */
const SKIP = new Set(['bathDoor', 'column', 'planter', 'diningChairs', 'floorLamp', 'fig', 'loggiaPlant', 'loggiaTree', 'lanterns']);
const furniture = Object.entries(OBSTACLES).filter(([name]) => !SKIP.has(name));

function Doors() {
  return WALLS.flatMap((wall) =>
    wall.gaps.map((gap, i) => {
      const [x0, z0, x1, z1] = wall.rect;
      const key = `${wall.id}-${i}`;
      if (gap.kind === 'door') {
        const r = gap.to - gap.from;
        const d = wall.along === 'x' ? `M${gap.to} ${z0}v${-r}A${r} ${r} 0 0 0 ${gap.from} ${z0}` : `M${x1} ${gap.from}h${r}A${r} ${r} 0 0 1 ${x1} ${gap.to}`;
        return <path key={key} className="plan__door" d={d} />;
      }
      const glass: Rect = wall.along === 'x' ? [gap.from, (z0 + z1) / 2 - 0.04, gap.to, (z0 + z1) / 2 + 0.04] : [(x0 + x1) / 2 - 0.04, gap.from, (x0 + x1) / 2 + 0.04, gap.to];
      return <rect key={key} className="plan__glass" {...box(glass)} />;
    }),
  );
}

export function PlanDrawing({ position, room, className, children, label }: { position: PlanPosition; room?: string | null; className?: string; children?: ReactNode; label?: string }) {
  const turned = position === 'turned';
  return (
    <svg
      className={`plan ${className ?? ''}`}
      viewBox={turned ? `0 0 ${LENGTH} ${WIDTH}` : `0 0 ${WIDTH} ${LENGTH}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <g transform={turned ? `matrix(0 1 -1 0 ${BOUNDS.z1} ${-BOUNDS.x0})` : `translate(${-BOUNDS.x0} ${-BOUNDS.z0})`}>
        <rect className="plan__balcony" {...box([0, 0, BALCONY.east, BALCONY.south])} />
        <rect className="plan__balcony" {...box([5.85, -13.85, BALCONY.east, 0])} />
        {ROOMS.map(({ id, rect }) => (
          <rect key={id} className="plan__room" data-current={room === id || undefined} {...box(rect)} />
        ))}
        {furniture.map(([name, rect]) => (
          <rect key={name} className="plan__thing" {...box(rect)} rx="0.06" />
        ))}
        {WALLS.flatMap((wall) => solids(wall).map((rect, i) => <rect key={`${wall.id}${i}`} className="plan__wall" {...box(rect)} />))}
        <Doors />
        {children}
      </g>
    </svg>
  );
}
