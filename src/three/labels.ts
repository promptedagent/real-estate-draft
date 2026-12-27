import { Vector3 } from 'three';

/** HTML labels pinned to points of the scene. The canvas moves them after every frame. */
export const labels = new Map<string, { element: HTMLElement; point: Vector3 }>();
