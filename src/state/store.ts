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
  /** The opening flight is low enough for the headline to stand on the sky. */
  landing: boolean;
  introDone: boolean;
  /** The visitor does not want to wait for the opening flight. */
  skipIntro: boolean;
  webgl: boolean;
  /** WebGL is there, but the model or a part of it did not arrive. */
  broken: boolean;
  /** The graphics card has dropped the model; only a reload brings it back. */
  lost: boolean;
  quality: Quality;
  /** Upper limit for drawn pixels per CSS pixel. */
  sharpness: number;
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
  /** Room in which the next tour starts. */
  startRoom: string | null;
  /** The visitor has turned the building, so the hint can go. */
  turned: boolean;
  /** The building no longer stands the way the chosen view shows it. */
  astray: boolean;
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
  enterTour: (room?: string) => void;
  askAbout: (unit: string | null) => void;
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
  landing: false,
  introDone: false,
  skipIntro: false,
  webgl: true,
  broken: false,
  lost: false,
  quality: 'high',
  sharpness: 1.75,
  level: null,
  hoverLevel: null,
  unit: null,
  hoverUnit: null,
  preset: project.cameras[0].id,
  scene: project.scenes.hero,
  presetRun: 0,
  room: null,
  startRoom: null,
  turned: false,
  astray: false,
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
  explore: (preset) => {
    // Without the model there is nothing to explore; the page itself lists the floors.
    if (!get().webgl) return get().goHome();
    set({ view: 'explore', level: null, unit: null, hoverUnit: null, room: null, astray: false, preset: preset ?? project.cameras[0].id });
  },
  openFloor: (level, unit = null) => {
    if (!floorByLevel(level)) return;
    set({ view: 'floor', level, unit, hoverLevel: null, hoverUnit: null });
  },
  closeFloor: () => (get().webgl ? set({ view: 'explore', level: null, unit: null, hoverUnit: null, astray: false }) : get().goHome()),
  selectUnit: (id) => {
    if (id === null) return set({ unit: null });
    const level = levelOfUnit(id);
    if (level !== undefined) set({ view: 'floor', level, unit: id, hoverUnit: null });
  },
  enterTour: (room) => {
    if (!get().webgl) return get().selectUnit(tour.unit);
    set({ view: 'tour', level: tour.level, unit: tour.unit, hoverLevel: null, hoverUnit: null, room: null, startRoom: room ?? null });
  },
  askAbout: (unit) => {
    get().goHome();
    set({ contactUnit: unit });
  },
  leaveTour: () => set({ view: 'explore', level: null, unit: null, room: null, astray: false, preset: project.cameras[0].id }),
  flyTo: (preset) => set({ preset, astray: false, presetRun: get().presetRun + 1 }),
  set: (patch) => set(patch),
}));
