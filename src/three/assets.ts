import { RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { useApp } from '../state/store.ts';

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

const once = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  let entry = cache.get(key) as Promise<T> | undefined;
  if (!entry) {
    entry = load();
    cache.set(key, entry);
  }
  return entry;
};

export const texture = (name: string, options: { repeat?: boolean } = {}): Promise<Texture> =>
  once(`texture:${name}`, async () => {
    const map = await loader.loadAsync(asset(`textures/${name}.webp`));
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    if (options.repeat ?? true) map.wrapS = map.wrapT = RepeatWrapping;
    return map;
  });

/** Raw bytes, or null when the file is missing so that the scene can still be shown. */
export const bytes = (path: string): Promise<Uint8Array | null> =>
  once(`bytes:${path}`, async () => {
    const response = await fetch(asset(path));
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
