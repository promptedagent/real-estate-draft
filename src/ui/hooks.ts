import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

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

/** A row that can be longer than the screen is wide. It fades out on the side where more waits. */
export function useStrip<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const onScroll = useCallback(() => {
    const strip = ref.current;
    if (!strip) return;
    strip.toggleAttribute('data-before', strip.scrollLeft > 4);
    strip.toggleAttribute('data-after', strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4);
  }, []);
  useLayoutEffect(() => {
    onScroll();
    const observer = new ResizeObserver(onScroll);
    for (const el of [ref.current!, ...ref.current!.children]) observer.observe(el);
    return () => observer.disconnect();
  }, [onScroll]);
  /** Brings one item to the middle of the row, as far as the row allows. */
  const show = useCallback((item: HTMLElement | null | undefined) => {
    const strip = ref.current;
    if (!strip || !item) return;
    const [a, b] = [strip.getBoundingClientRect(), item.getBoundingClientRect()];
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({ left: (b.left + b.right - a.left - a.right) / 2, behavior: still ? 'auto' : 'smooth' });
  }, []);
  return { ref, onScroll, show };
}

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
