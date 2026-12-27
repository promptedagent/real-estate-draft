import { useEffect, useState, useSyncExternalStore } from 'react';

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Side panels turn into bottom sheets below this width, like in the camera framing. */
const COMPACT = '(max-width: 859px)';
export const isCompact = (): boolean => window.matchMedia(COMPACT).matches;
export const useCompact = (): boolean => useMedia(COMPACT);
export const useTouch = (): boolean => useMedia('(pointer: coarse)');

const root = () => document.documentElement;

export function useFullscreen(): { supported: boolean; on: boolean; toggle: () => void } {
  const [on, setOn] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const change = () => setOn(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  return {
    supported: document.fullscreenEnabled ?? false,
    on,
    toggle: () => void (on ? document.exitFullscreen() : root().requestFullscreen()).catch(() => undefined),
  };
}
