import { rawApartment } from './raw.ts';

// Building the rooms takes a fifth of a second. Here it does not interrupt the camera flight.
const raw = rawApartment();
const buffers = Object.values(raw.parts).flatMap((p) => [p.index.buffer, ...p.attributes.map((a) => a.data.buffer)]);
(self as unknown as Worker).postMessage(raw, buffers);
