import { mainBuilding, tour, type FloorConfig } from '../config/index.ts';
import { computeMassing } from '../three/exterior/massing.ts';

/** Measurements of the building, shared by the picker and the labels. Free of three.js. */
export const massing = computeMassing(mainBuilding);

export const freeOn = (floor: FloorConfig): number => floor.units.filter((u) => u.status === 'available').length;

/** Top floor first, the way a building stands. */
export const floorsDown = [...mainBuilding.floors].reverse();
export const topLevel = floorsDown[0].level;
export const bottomLevel = mainBuilding.floors[0].level;
export const isTourLevel = (level: number): boolean => level === tour.level;
