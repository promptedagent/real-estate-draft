// Point this at another client folder to rebrand the whole application.
import { akacan } from './akacan/index.ts';
import type { BuildingConfig, FloorConfig, TourConfig, UnitConfig } from './types.ts';

export const project = akacan;

export const mainBuilding: BuildingConfig = project.buildings.find((b) => b.id === project.mainBuilding)!;
export const tour: TourConfig = project.tours[0];

export const floorByLevel = (level: number): FloorConfig | undefined => mainBuilding.floors.find((f) => f.level === level);

export const allUnits: readonly UnitConfig[] = mainBuilding.floors.flatMap((f) => f.units);
export const unitById = (id: string): UnitConfig | undefined => allUnits.find((u) => u.id === id);
export const levelOfUnit = (id: string): number | undefined => mainBuilding.floors.find((f) => f.units.some((u) => u.id === id))?.level;

export const tourUnit: UnitConfig = unitById(tour.unit)!;

export * from './types.ts';
