// HTML labels pinned to points of the scene. The canvas moves them after every frame.
// No three.js here, so the page can use this file without loading the 3D code.

export interface Pin {
  element: HTMLElement;
  point: { x: number; y: number; z: number };
  /** Hides the label while its point faces away from the camera. */
  visible?: (eye: { x: number; y: number; z: number }) => boolean;
}

export const labels = new Map<string, Pin>();
