import { Vector3 } from 'three';
import { tour } from '../../config/index.ts';
import type { StandConfig } from '../../config/types.ts';
import type { Walker } from '../camera/rig.ts';
import { levelOf, massing } from '../reveal.ts';
import { ORIGIN } from './plan.ts';

/** World position of the apartment's own origin. */
export const APARTMENT = {
  x: massing.edges[ORIGIN.bay],
  y: levelOf(tour.level).y + 0.015,
  z: ORIGIN.z,
} as const;

const world = (x: number, y: number, z: number): Vector3 => new Vector3(APARTMENT.x + x, APARTMENT.y + y, APARTMENT.z + z);

/** Visitors on narrow screens get a wider lens, otherwise rooms feel like corridors. */
export const walkFov = (aspect: number): number => (aspect < 0.8 ? 74 : aspect < 1.3 ? 66 : 60);

export function standAt(stand: StandConfig, aspect: number): Walker {
  const { heading, pitch = -2 } = (aspect < 0.8 && stand.upright) || stand;
  return {
    x: APARTMENT.x + stand.position[0],
    y: APARTMENT.y + tour.eyeHeight,
    z: APARTMENT.z + stand.position[1],
    yaw: (heading * Math.PI) / 180,
    pitch: (pitch * Math.PI) / 180,
    fov: walkFov(aspect),
  };
}

/** The way in: down in front of the loggia, over the balustrade and through the open door. */
export const ENTRY = {
  points: [world(7.6, 5.4, 17), world(4.0, 2.15, 5.2), world(3.45, 1.68, 1.2)],
  looks: [world(3.4, 1.5, -1), world(2.9, 1.4, -5), world(2.6, 1.42, -6)],
} as const;
