/** Solid things are drawn from near to far, so that hidden pixels are never shaded. */
export const ORDER = {
  roomShell: -20,
  room: -19,
  plan: -18,
  main: -17,
  site: -16,
  neighbour: -15,
  plants: -14,
  country: -13,
  land: -12,
  sky: -10,
  /** See-through layers, from far to near. */
  shades: 1,
  roomGlass: 4,
  glass: 5,
} as const;
