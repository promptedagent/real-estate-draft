import type { UnitStatus } from '../config/types.ts';

/** Apartment colours in the model. The interface uses matching tokens and always adds the word. */
export const STATUS_COLOUR: Record<UnitStatus, string> = {
  available: '#7f9f86',
  reserved: '#cda063',
  sold: '#b3aea6',
};
