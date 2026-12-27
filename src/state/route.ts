import { floorByLevel, levelOfUnit, tour } from '../config/index.ts';
import { useApp, type AppState } from './store.ts';

// Keeps the address in step with the view, so the back button leads out of the apartment
// instead of off the page, and a floor or an apartment can be sent as a link.

type Place = Pick<AppState, 'view' | 'level' | 'unit'>;

export function toHash({ view, level, unit }: Place): string {
  if (view === 'tour') return '#tour';
  if (view === 'floor') return unit ? `#${unit.toLowerCase()}` : `#floor-${level}`;
  return view === 'explore' ? '#building' : '';
}

export function fromHash(hash: string): Place | null {
  const key = hash.replace(/^#/, '');
  if (key === 'tour') return { view: 'tour', level: tour.level, unit: tour.unit };
  if (key === 'building') return { view: 'explore', level: null, unit: null };
  const floor = /^floor-(\d+)$/.exec(key);
  if (floor && floorByLevel(Number(floor[1]))) return { view: 'floor', level: Number(floor[1]), unit: null };
  const unit = key.toUpperCase();
  const level = levelOfUnit(unit);
  return level === undefined ? null : { view: 'floor', level, unit };
}

function go(place: Place | null): void {
  const s = useApp.getState();
  if (!place) {
    if (s.view !== 'home') s.goHome();
  } else if (place.view === 'tour') s.enterTour();
  else if (place.view === 'floor') s.openFloor(place.level!, place.unit);
  else s.explore();
}

export function attachRoute(): () => void {
  let following = false;
  const first = fromHash(location.hash);
  if (first) {
    useApp.getState().set({ skipIntro: true });
    go(first);
  } else if (location.hash) {
    // A link to a part of the page: it did not exist yet when the browser looked for it.
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
  }
  const back = () => {
    following = true;
    go(fromHash(location.hash));
    following = false;
  };
  const stop = useApp.subscribe((s, p) => {
    if (following || (s.view === p.view && s.level === p.level && s.unit === p.unit)) return;
    const hash = toHash(s);
    if (hash === location.hash) return;
    const url = hash || location.pathname + location.search;
    // Moving around inside one floor does not pile up history entries.
    if (s.view === p.view) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  });
  window.addEventListener('popstate', back);
  return () => {
    stop();
    window.removeEventListener('popstate', back);
  };
}
