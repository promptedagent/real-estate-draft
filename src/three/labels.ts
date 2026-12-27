// HTML labels pinned to points of the scene. The canvas moves them after every frame.
// No three.js here, so the page can use this file without loading the 3D code.

export interface Spot {
  x: number;
  y: number;
  z: number;
}

export interface Pin {
  element: HTMLElement;
  point: Spot;
  /** Place that a line leads to from the label. Such a label stays inside the picture, others leave it whole. */
  target?: Spot;
  /** Pixels by which the label stands above its point. */
  rise?: number;
  /** Hides the label while its point faces away from the camera. */
  visible?: (eye: Spot) => boolean;
}

export const labels = new Map<string, Pin>();
