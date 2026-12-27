import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import { mainBuilding, project, tour } from '../config/index.ts';
import { useApp, type AppState } from '../state/store.ts';
import { approach, clamp } from './camera/orbit.ts';
import { BUILDING_BOX, floorOrbit, insetsFor, presetById, presetOrbit, through } from './camera/framing.ts';
import { reducedMotion, rig } from './camera/rig.ts';
import { NEIGHBOUR } from './exterior/buildingGeometry.ts';
import { anchorOf, rayBox, unitAreas } from './exterior/massing.ts';
import { goToRoom, rest, updateWalk } from './interior/controls.ts';
import { APARTMENT, ENTRY, standAt, walkFov } from './interior/place.ts';
import { roomAt } from './interior/plan.ts';
import { labels } from './labels.ts';
import { apartment, highlight, levelOf, massing, reveal, showApartment } from './reveal.ts';
import { heading, stage } from './stage.ts';

/** Turns changes of the application state into camera moves and building animation. */

let timer = 0;
const later = (ms: number, fn: () => void) => {
  window.clearTimeout(timer);
  timer = window.setTimeout(fn, ms);
};
const depart = () => useApp.getState().set({ moving: true });
const arrive = () => {
  useApp.getState().set({ moving: false });
  settle();
};

/** The window has changed during a flight, so its end no longer fits. */
let stale = false;
const settle = () => {
  if (stale) fit(true);
};

/** How near and how far a visitor may go from a view. */
const roam = (distance: number) => ({ distance: [Math.min(24, distance), Math.max(132, distance * 1.15)] as const });

/** Frames the current view again for the present size of the window. */
function fit(soft = false): void {
  stale = false;
  const s = useApp.getState();
  if (s.view === 'tour') rig.walker.fov = walkFov(rig.size.width / rig.size.height);
  else if (s.view === 'floor') toFloor(s, true);
  else {
    const insets = insetsFor(s.view, rig.size, { scene: s.scene });
    const orbit = presetOrbit(s.view === 'home' ? s.scene : (s.preset ?? project.cameras[0].id), rig.size, insets);
    rig.setInsets(insets, !soft);
    rig.setLimits(roam(orbit.distance));
    if (soft) rig.orbitTo(orbit, 0.7);
    else if (s.introDone) rig.refit(orbit);
  }
  stage.invalidate();
}

/** The camera stands or flies between the walls of the apartment, not in front of the loggia. */
function indoors(): boolean {
  if (rig.mode === 'walk') return true;
  const { x, y, z } = rig.camera!.position;
  return y < APARTMENT.y + 3 && roomAt(x - APARTMENT.x, z - APARTMENT.z) !== null;
}

let openingScene = '';

/** First flight: down from above the site to the view behind the headline. */
function openScene(s: AppState): void {
  openingScene = s.scene;
  const insets = insetsFor('home', rig.size, { scene: s.scene });
  const target = presetOrbit(s.scene, rig.size, insets);
  const done = () => {
    useApp.getState().set({ introDone: true });
    if (!rig.flying) settle();
  };
  rig.setInsets(insets, true);
  rig.setLimits(roam(target.distance));
  if (s.skipIntro || reducedMotion()) {
    rig.cut(target);
    done();
    return;
  }
  rig.cut({ azimuth: target.azimuth + 0.95, elevation: 0.4, distance: 178, x: 0, y: 14, z: -6, fov: 30 });
  rig.orbitTo(target, 3.8, done, 'power3.inOut');
  rig.during(2.2, () => useApp.getState().set({ landing: true }));
}

function toBuilding(s: AppState, from: AppState['view']): void {
  const view = s.view === 'home' ? 'home' : 'explore';
  const insets = insetsFor(view, rig.size, { scene: s.scene });
  const target = presetOrbit(view === 'home' ? s.scene : (s.preset ?? project.cameras[0].id), rig.size, insets);
  rig.setInsets(insets);
  rig.setLimits(roam(target.distance));
  window.clearTimeout(timer);
  highlight(s.hoverLevel);
  depart();
  if (indoors()) {
    // The ceiling opens, the camera backs out over the cut walls, the floors settle again.
    // A camera already on its way out does not have to wait for the ceiling.
    const wait = rig.mode === 'orbit' ? 0 : 520;
    rig.stop();
    reveal(tour.level, { duration: 0.7 });
    later(wait, () => {
      rig.orbitTo(target, 3, arrive, 'power2.inOut');
      later(1300, () => {
        reveal(null, { duration: 1.2 });
        later(1500, () => showApartment(false));
      });
    });
    return;
  }
  reveal(null);
  if (apartment.shown) later(1200, () => showApartment(false));
  rig.orbitTo(target, from === 'floor' ? 1.7 : 1.9, arrive);
}

/** Centre of the chosen home. The drawn plan can still be the one of another storey. */
const anchorFor = (level: number, unit: string | null) => {
  const area = unitAreas(mainBuilding, massing, levelOf(level).config).find((u) => u.id === unit);
  return area && anchorOf(area.rects);
};

function toFloor(s: AppState, instant = false): void {
  const level = s.level!;
  const insets = insetsFor('floor', rig.size, { unit: s.unit !== null });
  const anchor = anchorFor(level, s.unit);
  rig.setInsets(insets);
  rig.setLimits({ elevation: [0.3, 1.35], distance: [14, 150] });
  window.clearTimeout(timer);
  showApartment(level === tour.level);
  highlight(null);
  // From inside the apartment the ceiling has to open before the camera can rise.
  const inside = !instant && level === tour.level && rig.mode !== 'orbit' && indoors();
  reveal(level, { instant, duration: inside ? 0.7 : undefined });
  depart();
  const fly = () => rig.orbitTo(floorOrbit(level, rig.size, insets, anchor), instant ? 0.01 : 1.7, arrive);
  if (inside) {
    rig.stop();
    later(520, fly);
  } else fly();
}

function toTour(s: AppState): void {
  window.clearTimeout(timer);
  depart();
  highlight(null);
  const aspect = rig.size.width / rig.size.height;
  rig.setInsets(insetsFor('tour', rig.size));
  // From behind, the straight way in would lead through the building: swing round to the street first.
  const eye = rig.camera!.position;
  const wall = rayBox(eye, ENTRY.points[0].clone().sub(eye), BUILDING_BOX.min, BUILDING_BOX.max);
  if (!s.apartmentReady || (wall > 0 && wall < 1)) {
    // The same place in front of the loggia serves for waiting until the rooms are loaded.
    reveal(null);
    rig.orbitTo({ azimuth: 0.55, elevation: 0.16, distance: 42, x: 21, y: 11.5, z: -2, fov: 38 }, 2.4, () => {
      rig.update(0); // The flight ends before the next frame moves the camera.
      const now = useApp.getState();
      if (now.view === 'tour' && now.apartmentReady) toTour(now);
    });
    return;
  }
  showApartment(true);
  reveal(null, { duration: 1.1 });
  const { position, heading } = tour.spawn;
  const camera = rig.camera!;
  const near = camera.position.distanceTo(ENTRY.points[0]) < 24;
  rig.glideTo(ENTRY.points, ENTRY.looks, standAt(position, heading, aspect), near ? 4.2 : 5.4, () => {
    const { startRoom } = useApp.getState();
    useApp.getState().set({ room: 'living', startRoom: null });
    arrive();
    if (startRoom) goToRoom(startRoom);
  });
}

function enter(s: AppState, from: AppState['view']): void {
  if (s.view === 'tour') toTour(s);
  else if (s.view === 'floor') toFloor(s);
  else toBuilding(s, from);
}

function react(s: AppState, p: AppState): void {
  if (s.ready && !p.ready) return openScene(s);
  if (!s.introDone) {
    if (s.skipIntro && !p.skipIntro && s.ready) rig.finish();
    return;
  }
  if (!p.introDone) {
    // Whatever was chosen during the opening flight happens now.
    if (s.view !== 'home' || s.scene !== openingScene) enter(s, 'home');
    return;
  }
  if (s.night !== p.night || s.hoverUnit !== p.hoverUnit) stage.invalidate();
  if (s.view !== p.view) {
    if (p.view === 'tour') {
      rest();
      if (document.pointerLockElement) document.exitPointerLock();
    }
    enter(s, p.view);
    return;
  }
  if (s.view === 'tour' && s.apartmentReady && !p.apartmentReady) return toTour(s);
  if (s.view === 'floor') {
    if (s.level !== p.level) toFloor(s);
    else if (s.apartmentReady !== p.apartmentReady) showApartment(s.level === tour.level);
    else if (s.unit !== p.unit) {
      const insets = insetsFor('floor', rig.size, { unit: s.unit !== null });
      const anchor = anchorFor(s.level!, s.unit);
      rig.setInsets(insets);
      rig.orbitTo(floorOrbit(s.level!, rig.size, insets, anchor), 1.1, arrive);
    }
    return;
  }
  if (s.view === 'explore' && s.presetRun !== p.presetRun) toBuilding(s, 'explore');
  if (s.view === 'home' && s.scene !== p.scene) toBuilding(s, 'home');
  if (s.view !== 'tour' && s.hoverLevel !== p.hoverLevel) highlight(s.hoverLevel);
}

const point = new Vector3();
const MOON_INDOORS = heading(14, 11);
let moonGoal = stage.moon.value.clone();

/** Every view has its own place for the moon, beside the building instead of behind it. */
function placeMoon(s: AppState): void {
  if (s.view === 'floor') return;
  const id = s.view === 'home' ? s.scene : (s.preset ?? project.cameras[0].id);
  const { moon } = presetById(id);
  if (s.view === 'tour') moonGoal = MOON_INDOORS;
  else if (moon) {
    const insets = insetsFor(s.view, rig.size, { scene: s.scene });
    moonGoal = through(presetOrbit(id, rig.size, insets), rig.size, insets, moon);
    moonGoal.setY(Math.max(moonGoal.y, 0.05)).normalize();
  }
}

export function Director() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    if (camera instanceof PerspectiveCamera) rig.camera = camera;
    stage.invalidate = invalidate;
    rig.solid = [...BUILDING_BOX.min, ...BUILDING_BOX.max];
  }, [camera, invalidate]);

  // Keep the framing when the window changes.
  useLayoutEffect(() => {
    rig.size = { width: size.width, height: size.height };
    if (rig.flying) stale = true;
    else fit();
    placeMoon(useApp.getState());
  }, [size]);

  useEffect(
    () =>
      useApp.subscribe((s, p) => {
        react(s, p);
        if (s.view !== p.view || s.scene !== p.scene || s.presetRun !== p.presetRun) placeMoon(s);
      }),
    [],
  );

  useFrame((_, dt) => {
    const step = Math.min(dt, 0.05);
    let busy = updateWalk(dt);
    busy = rig.update(dt) || busy;

    // Day and night.
    const goal = useApp.getState().night ? 1 : 0;
    const night = stage.night.value;
    if (night !== goal) {
      const next = clamp(night + Math.sign(goal - night) * step * 0.85, 0, 1);
      stage.night.value = Math.abs(next - goal) < 0.001 ? goal : next;
      busy = true;
    }

    const moon = stage.moon.value;
    if (moon.distanceToSquared(moonGoal) > 1e-7) {
      // Nobody sees it by day; at night it glides along with the camera.
      if (stage.night.value < 0.02) moon.copy(moonGoal);
      else {
        moon.lerp(moonGoal, 1 - Math.exp(-2.4 * step)).normalize();
        busy = true;
      }
    }

    // Trees step aside for the view from outside, but belong to the view from the rooms.
    const clearing = rig.mode === 'orbit' ? 1 : 0;
    if (stage.clearing.value !== clearing) {
      const next = approach(stage.clearing.value, clearing, 3, step);
      stage.clearing.value = Math.abs(next - clearing) < 0.004 ? clearing : next;
      busy = true;
    }

    // The second block dissolves while it stands between the camera and the main one.
    const eye = rig.camera!.position;
    const dx = NEIGHBOUR.x - eye.x;
    const dz = NEIGHBOUR.z - eye.z;
    const toMain = Math.hypot(eye.x, eye.z + 8) || 1;
    const along = -(dx * eye.x + dz * (eye.z + 8)) / toMain;
    const aside = Math.abs(dx * (eye.z + 8) - dz * eye.x) / toMain;
    const blocks = rig.mode === 'orbit' && along > -26 && along < toMain - 30 && aside < 46;
    const { fade } = stage.neighbour;
    const target = blocks ? 0 : 1;
    if (fade.value[0] !== target) {
      const next = approach(fade.value[0], target, 5, step);
      fade.value.fill(Math.abs(next - target) < 0.01 ? target : next);
      stage.shadowsDirty = true;
      busy = true;
    }

    for (const { element, point: at, visible } of labels.values()) {
      point.set(at.x, at.y, at.z).project(rig.camera!);
      const hidden = (visible && !visible(eye)) || point.z > 1 || Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1;
      element.style.transform = `translate(-50%, -50%) translate(${(((point.x + 1) / 2) * rig.size.width).toFixed(1)}px, ${(((1 - point.y) / 2) * rig.size.height).toFixed(1)}px)`;
      element.style.visibility = hidden ? 'hidden' : 'visible';
    }

    stage.running = busy;
    if (busy) {
      stage.time.value += step;
      stage.invalidate();
    }
  }, -3);

  return null;
}
