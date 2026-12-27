import { LinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { useApp } from '../state/store.ts';
import type { RawApartment } from './interior/raw.ts';

const loader = new TextureLoader();
const cache = new Map<string, Promise<unknown>>();

let started = 0;
let finished = 0;

/** Counts a piece of real loading work towards the progress shown in the intro. */
export function track<T>(work: Promise<T>): Promise<T> {
  started++;
  const done = () => {
    finished++;
    const state = useApp.getState();
    if (!state.ready) state.set({ progress: Math.max(state.progress, finished / started) });
  };
  work.then(done, done);
  return work;
}

export const asset = (path: string): string => `${import.meta.env.BASE_URL}${path}`;

/** A dropped connection gets a second chance before the page gives up on the model. */
const twice = <T>(load: () => Promise<T>): Promise<T> => load().catch(() => new Promise((r) => setTimeout(r, 900)).then(load));

const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  let entry = cache.get(key) as Promise<T> | undefined;
  if (!entry) {
    entry = load();
    cache.set(key, entry);
  }
  return entry;
};

export const texture = (name: string, options: { repeat?: boolean; data?: boolean } = {}): Promise<Texture> =>
  once(`texture:${name}`, async () => {
    const map = await twice(() => loader.loadAsync(asset(`textures/${name}.webp`)));
    map.colorSpace = options.data ? NoColorSpace : SRGBColorSpace;
    map.anisotropy = 8;
    if (options.repeat ?? true) map.wrapS = map.wrapT = RepeatWrapping;
    return map;
  });

/** Raw bytes, or null when the file is missing so that the scene can still be shown. */
export const bytes = (path: string): Promise<Uint8Array | null> =>
  once(`bytes:${path}`, async () => {
    const response = await twice(() => fetch(asset(path)));
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return null;
    return new Uint8Array(await response.arrayBuffer());
  });

export interface ExteriorAssets {
  pavers: Texture;
  stone: Texture;
  asphalt: Texture;
  lawn: Texture;
  foliage: Texture;
  /** Baked openness to the sky, one byte per vertex. */
  shade: Uint8Array | null;
}

export const exteriorAssets = (): Promise<ExteriorAssets> =>
  once('exterior', async () => {
    const [pavers, stone, asphalt, lawn, foliage, shade] = await Promise.all([
      track(texture('pavers')),
      track(texture('travertine')),
      track(texture('asphalt')),
      track(texture('lawn')),
      track(texture('foliage', { repeat: false })),
      track(bytes('baked/exterior.bin')),
    ]);
    return { pavers, stone, asphalt, lawn, foliage, shade };
  });

export interface InteriorAssets {
  marble: Texture;
  stone: Texture;
  stoneDark: Texture;
  stoneWhite: Texture;
  stoneBlack: Texture;
  tile: Texture;
  linen: Texture;
  wood: Texture;
  prints: Texture;
  rug: Texture;
  /** Fine relief for every surface. */
  grain: Texture;
  /** Baked light: two atlases and two colours per vertex. */
  day: Texture | null;
  night: Texture | null;
  vertices: Uint8Array | null;
  rooms: RawApartment;
}

const lightmap = (name: string): Promise<Texture | null> =>
  once(`light:${name}`, async () => {
    try {
      const map = await twice(() => loader.loadAsync(asset(`baked/${name}.webp`)));
      map.colorSpace = NoColorSpace;
      map.flipY = false;
      map.generateMipmaps = false;
      map.minFilter = LinearFilter;
      return map;
    } catch {
      return null;
    }
  });

/** Builds the rooms on another thread, or on this one where that is not possible. */
const rooms = (): Promise<RawApartment> =>
  new Promise((resolve, reject) => {
    const here = () => void import('./interior/raw.ts').then((m) => resolve(m.rawApartment())).catch(reject);
    try {
      const worker = new Worker(new URL('./interior/apartment.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<RawApartment>) => {
        resolve(event.data);
        worker.terminate();
      };
      worker.onerror = () => {
        worker.terminate();
        here();
      };
    } catch {
      here();
    }
  });

export const interiorAssets = (): Promise<InteriorAssets> =>
  once('interior', async () => {
    const [marble, stone, stoneDark, stoneWhite, stoneBlack, tile, linen, wood, prints, rug, grain, day, night, vertices, built] = await Promise.all([
      texture('marble-floor'),
      texture('travertine'),
      texture('stone-dark'),
      texture('stone-white'),
      texture('stone-black'),
      texture('tile-grey'),
      texture('linen'),
      texture('wood'),
      texture('prints', { repeat: false }),
      texture('rug', { repeat: false }),
      texture('grain', { data: true }),
      lightmap('interior-day'),
      lightmap('interior-night'),
      bytes('baked/interior.bin'),
      rooms(),
    ]);
    return { marble, stone, stoneDark, stoneWhite, stoneBlack, tile, linen, wood, prints, rug, grain, day, night, vertices, rooms: built };
  });
