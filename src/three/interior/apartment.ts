import { bath } from './bath.ts';
import { bedrooms } from './bedrooms.ts';
import { Kit } from './kit.ts';
import { hall, kitchen } from './kitchen.ts';
import { living } from './living.ts';
import { shell } from './shell.ts';

/** The complete furnished apartment, in apartment metres. */
export function buildApartment(): Kit {
  const k = new Kit();
  shell(k);
  living(k);
  kitchen(k);
  hall(k);
  bath(k);
  bedrooms(k);
  return k;
}
