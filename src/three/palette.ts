import type { UnitStatus } from '../config/types.ts';

/** Apartment colours in the model: homes still available are lit. The interface uses matching tokens. */
export const STATUS_COLOUR: Record<UnitStatus, string> = {
  available: '#dcae62',
  reserved: '#8ba08f',
  sold: '#b9b4ab',
};
