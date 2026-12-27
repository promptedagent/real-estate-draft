import { Raycaster, Vector2 } from 'three';
import { useApp } from '../state/store.ts';
import { rig } from './camera/rig.ts';
import { planState } from './exterior/FloorPlan.tsx';
import { unitAt } from './exterior/floorPlan.ts';
import { pickingVolumes, pickLevel } from './exterior/massing.ts';
import { levelOf, massing } from './reveal.ts';

// Mouse, touch and keyboard for the orbit views. Listeners sit on the document because the
// page lies above the canvas; only elements marked `data-stage` pass their input on.

const volumes = pickingVolumes(massing);
const ray = new Raycaster();
const ndc = new Vector2();

function aim(x: number, y: number): Raycaster | null {
  if (!rig.camera) return null;
  ndc.set((x / rig.size.width) * 2 - 1, 1 - (y / rig.size.height) * 2);
  ray.setFromCamera(ndc, rig.camera);
  return ray;
}

export function levelUnder(x: number, y: number): number | null {
  const r = aim(x, y);
  return r && pickLevel(volumes, r.ray.origin, r.ray.direction);
}

export function unitUnder(x: number, y: number): string | null {
  const { level, plan } = planState;
  const r = aim(x, y);
  if (!r || level === null || !plan) return null;
  const { origin, direction } = r.ray;
  const t = (levelOf(level).y + 0.1 - origin.y) / direction.y;
  return t > 0 ? (unitAt(plan.units, origin.x + direction.x * t, origin.z + direction.z * t)?.id ?? null) : null;
}

const strayed = () => {
  const s = useApp.getState();
  if (!s.turned || !s.astray) s.set({ turned: true, astray: true });
};

const onStage = (target: EventTarget | null): target is HTMLElement => target instanceof HTMLElement && target.closest('[data-stage]') !== null;

export function attachPointer(): () => void {
  const active = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  let started = 0;
  let pinch = 0;

  const hover = (event: PointerEvent) => {
    const s = useApp.getState();
    if (event.pointerType === 'touch' || s.moving || s.view === 'tour') return;
    const stageHit = onStage(event.target);
    if (s.view === 'floor') {
      const id = stageHit ? unitUnder(event.clientX, event.clientY) : null;
      if (stageHit && id !== s.hoverUnit) s.set({ hoverUnit: id });
      document.documentElement.classList.toggle('over-model', id !== null);
    } else {
      const level = stageHit && s.introDone ? levelUnder(event.clientX, event.clientY) : null;
      if (stageHit && level !== s.hoverLevel) s.set({ hoverLevel: level });
      document.documentElement.classList.toggle('over-model', level !== null);
    }
  };

  const down = (event: PointerEvent) => {
    if (!onStage(event.target) || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (useApp.getState().view === 'tour') return;
    active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (active.size === 1) {
      travelled = 0;
      started = performance.now();
    }
    if (active.size === 2) {
      const [a, b] = [...active.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };

  const move = (event: PointerEvent) => {
    const last = active.get(event.pointerId);
    if (!last) return hover(event);
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (active.size === 2) {
      const [a, b] = [...active.values()];
      const next = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0 && next > 0) rig.zoom(pinch / next);
      pinch = next;
      travelled = 99;
      return;
    }
    travelled += Math.hypot(dx, dy);
    if (travelled < 4) return;
    document.documentElement.classList.add('dragging');
    strayed();
    const turn = event.pointerType === 'touch' ? 0.0075 : 0.0052;
    const { view } = useApp.getState();
    // On the page a vertical swipe scrolls, so only sideways drags turn the building.
    rig.nudge({ azimuth: -dx * turn, elevation: view === 'home' && event.pointerType === 'touch' ? 0 : dy * turn * 0.7 });
  };

  const up = (event: PointerEvent) => {
    if (!active.delete(event.pointerId)) return;
    if (active.size) return;
    document.documentElement.classList.remove('dragging');
    const s = useApp.getState();
    if (event.type === 'pointercancel' || travelled >= 6 || performance.now() - started > 600 || s.moving || !onStage(event.target)) return;
    if (s.view === 'floor') {
      const id = unitUnder(event.clientX, event.clientY);
      if (id) s.selectUnit(id);
    } else if (s.view !== 'tour' && s.introDone) {
      const level = levelUnder(event.clientX, event.clientY);
      // A first tap on a touch screen marks the floor, a second one opens it.
      if (level === null) s.set({ hoverLevel: null });
      else if (event.pointerType === 'touch' && window.matchMedia('(pointer: coarse)').matches && s.hoverLevel !== level) s.set({ hoverLevel: level });
      else s.openFloor(level);
    }
  };

  const wheel = (event: WheelEvent) => {
    const { view } = useApp.getState();
    if ((view !== 'explore' && view !== 'floor') || !onStage(event.target)) return;
    event.preventDefault();
    // Pinching on a touchpad arrives as a wheel with Ctrl and very small steps.
    const [reach, rate] = event.ctrlKey ? [15, 0.01] : [120, 0.0012];
    rig.zoom(Math.exp(Math.max(-reach, Math.min(reach, event.deltaY)) * rate));
  };

  const key = (event: KeyboardEvent) => {
    const { view } = useApp.getState();
    if ((view !== 'explore' && view !== 'floor') || !onStage(event.target)) return;
    const step = 0.14;
    const act: Record<string, () => void> = {
      ArrowLeft: () => rig.nudge({ azimuth: -step }),
      ArrowRight: () => rig.nudge({ azimuth: step }),
      ArrowUp: () => rig.nudge({ elevation: step * 0.6 }),
      ArrowDown: () => rig.nudge({ elevation: -step * 0.6 }),
      '+': () => rig.zoom(0.88),
      '=': () => rig.zoom(0.88),
      '-': () => rig.zoom(1.14),
    };
    if (event.ctrlKey || event.metaKey || event.altKey || !act[event.key]) return;
    event.preventDefault();
    act[event.key]();
    if (event.key.startsWith('Arrow')) strayed();
  };

  const leave = (event: PointerEvent) => {
    // A lifted finger also leaves, but the floor it marked stays marked.
    if (event.pointerType === 'touch') return;
    const s = useApp.getState();
    if (s.hoverLevel !== null || s.hoverUnit !== null) s.set({ hoverLevel: null, hoverUnit: null });
  };

  document.addEventListener('pointerdown', down);
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  document.addEventListener('wheel', wheel, { passive: false });
  document.addEventListener('keydown', key);
  document.documentElement.addEventListener('pointerleave', leave);
  return () => {
    document.removeEventListener('pointerdown', down);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', up);
    document.removeEventListener('wheel', wheel);
    document.removeEventListener('keydown', key);
    document.documentElement.removeEventListener('pointerleave', leave);
  };
}
