import { create } from 'zustand';
import { floorByLevel, levelOfUnit, project, tour, type Lang } from '../config/index.ts';

/**
 * home: the page with the building behind it
 * explore: the building alone, full window
 * floor: one storey opened
 * tour: walking through the apartment
 */
export type View = 'home' | 'explore' | 'floor' | 'tour';
export type Quality = 'low' | 'medium' | 'high';

export interface AppState {
  lang: Lang;
  night: boolean;
  view: View;
  /** Set while the camera is flying; input is ignored. */
  moving: boolean;
  /** Loading progress from 0 to 1. */
  progress: number;
  ready: boolean;
  introDone: boolean;
  webgl: boolean;
  quality: Quality;
  level: number | null;
  hoverLevel: number | null;
  unit: string | null;
  hoverUnit: string | null;
  preset: string | null;
  /** Camera preset behind the page, changed by the section in view. */
  scene: string;
  /** Bumped to replay a preset that is already active. */
  presetRun: number;
  room: string | null;
  contactUnit: string | null;
  /** The detailed apartment is built and on screen when needed. */
  apartmentReady: boolean;
  /** The mouse is captured for looking around. */
  mouseLook: boolean;
  /** The visitor has taken a first step, so the instructions can go. */
  walked: boolean;

  setLang: (lang: Lang) => void;
  toggleNight: () => void;
  goHome: () => void;
  explore: (preset?: string) => void;
  openFloor: (level: number, unit?: string | null) => void;
  closeFloor: () => void;
  selectUnit: (id: string | null) => void;
  enterTour: () => void;
  leaveTour: () => void;
  flyTo: (preset: string) => void;
  set: (patch: Partial<AppState>) => void;
}

const LANG_KEY = 'residence.lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY) as Lang | null;
    if (saved && project.languages.includes(saved)) return saved;
  } catch {
    // Storage can be blocked; the default language still works.
  }
  const browser = typeof navigator === 'undefined' ? '' : navigator.language.slice(0, 2);
  return project.languages.find((l) => l === browser) ?? project.defaultLanguage;
}

export const useApp = create<AppState>((set, get) => ({
  lang: initialLang(),
  night: false,
  view: 'home',
  moving: false,
  progress: 0,
  ready: false,
  introDone: false,
  webgl: true,
  quality: 'high',
  level: null,
  hoverLevel: null,
  unit: null,
  hoverUnit: null,
  preset: project.cameras[0].id,
  scene: project.cameras[0].id,
  presetRun: 0,
  room: null,
  contactUnit: null,
  apartmentReady: false,
  mouseLook: false,
  walked: false,

  setLang: (lang) => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      // Not persisted, still applied.
    }
    set({ lang });
  },
  toggleNight: () => set({ night: !get().night }),
  goHome: () => set({ view: 'home', level: null, unit: null, hoverLevel: null, hoverUnit: null, room: null }),
  explore: (preset) => set({ view: 'explore', level: null, unit: null, hoverUnit: null, room: null, preset: preset ?? project.cameras[0].id }),
  openFloor: (level, unit = null) => {
    if (!floorByLevel(level)) return;
    set({ view: 'floor', level, unit, hoverLevel: null, hoverUnit: null });
  },
  closeFloor: () => set({ view: 'explore', level: null, unit: null, hoverUnit: null }),
  selectUnit: (id) => {
    if (id === null) return set({ unit: null });
    const level = levelOfUnit(id);
    if (level !== undefined) set({ view: 'floor', level, unit: id, hoverUnit: null });
  },
  enterTour: () => set({ view: 'tour', level: tour.level, unit: tour.unit, hoverLevel: null, hoverUnit: null, room: null }),
  leaveTour: () => set({ view: 'explore', level: null, unit: null, room: null, preset: project.cameras[0].id }),
  flyTo: (preset) => set({ preset, presetRun: get().presetRun + 1 }),
  set: (patch) => set(patch),
}));
