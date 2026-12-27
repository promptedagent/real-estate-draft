import { tour } from '../../config/index.ts';
import { useApp } from '../../state/store.ts';
import { angleBetween, approach, clamp } from '../camera/orbit.ts';
import { reducedMotion, rig } from '../camera/rig.ts';
import { stage } from '../stage.ts';
import { route, walk } from './collide.ts';
import { APARTMENT, standAt } from './place.ts';
import { roomAt } from './plan.ts';

// First-person movement: keyboard, mouse look, touch stick and walks to a chosen room.

const SPEED = 1.75;
const PITCH = 1.25;

const KEYS: Record<string, 'ahead' | 'back' | 'left' | 'right' | 'turnLeft' | 'turnRight'> = {
  KeyW: 'ahead',
  KeyS: 'back',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'ahead',
  ArrowDown: 'back',
  ArrowLeft: 'turnLeft',
  ArrowRight: 'turnRight',
};

const held = new Set<string>();
const velocity = { x: 0, z: 0, turn: 0 };
let trip: { points: [number, number][]; yaw: number; pitch: number } | null = null;

/** Touch stick, each axis from -1 to 1; y is forwards. */
export const stick = { x: 0, y: 0 };

/** Called after every step with the position in apartment metres. */
export const followers = new Set<(x: number, z: number, yaw: number) => void>();

const active = (): boolean => useApp.getState().view === 'tour' && rig.mode === 'walk';
const noteMove = (): void => {
  if (!useApp.getState().walked) useApp.getState().set({ walked: true });
};

function look(dx: number, dy: number, rate: number): void {
  const w = rig.walker;
  w.yaw -= dx * rate;
  w.pitch = clamp(w.pitch - dy * rate, -PITCH, PITCH);
  if (trip) trip = null;
  stage.invalidate();
}

/** Walks to a room along a free path and turns to its best view. */
export function goToRoom(id: string): void {
  const room = tour.rooms.find((r) => r.id === id);
  if (!room || !active()) return;
  const w = rig.walker;
  const { x, z, yaw, pitch } = standAt(room, rig.size.width / rig.size.height);
  const points = route([w.x - APARTMENT.x, w.z - APARTMENT.z], room.position);
  if (!points || reducedMotion()) {
    Object.assign(w, { x, z, yaw, pitch });
    trip = null;
  } else trip = { points, yaw, pitch };
  stage.invalidate();
}

/** Lets go of all keys, for example when the tour ends or the window loses focus. */
export function rest(): void {
  held.clear();
  stick.x = stick.y = 0;
  velocity.x = velocity.z = velocity.turn = 0;
  trip = null;
}

function followTrip(dt: number): boolean {
  if (!trip) return false;
  const w = rig.walker;
  const [x, z] = [w.x - APARTMENT.x, w.z - APARTMENT.z];
  const target = trip.points[0];
  w.pitch = approach(w.pitch, target ? -0.04 : trip.pitch, 3, dt);
  if (!target) {
    // Rolls to a stop while turning, otherwise the rest of the speed comes out afterwards.
    velocity.x = approach(velocity.x, 0, 9, dt);
    velocity.z = approach(velocity.z, 0, 9, dt);
    const [nx, nz] = walk(x, z, velocity.x * dt, velocity.z * dt);
    w.x = APARTMENT.x + nx;
    w.z = APARTMENT.z + nz;
    const left = angleBetween(w.yaw, trip.yaw);
    w.yaw += left * (1 - Math.exp(-4.5 * dt));
    if (Math.abs(left) < 0.01 && Math.abs(w.pitch - trip.pitch) < 0.005) trip = null;
    return true;
  }
  const [dx, dz] = [target[0] - x, target[1] - z];
  const distance = Math.hypot(dx, dz);
  if (distance < 0.12) {
    trip.points.shift();
    return true;
  }
  // Look where the path leads, one corner ahead when the next one is close.
  const ahead = distance < 0.7 && trip.points[1] ? trip.points[1] : target;
  const last = trip.points.length === 1 && distance < 0.9;
  const yaw = last ? trip.yaw : Math.atan2(-(ahead[0] - x), -(ahead[1] - z));
  const off = angleBetween(w.yaw, yaw);
  w.yaw += off * (1 - Math.exp(-5 * dt));
  const pace = 2.3 * (last ? clamp(distance / 0.7, 0.35, 1) : 1) * clamp(1.25 - Math.abs(off) * 0.55, 0.25, 1);
  velocity.x = approach(velocity.x, (dx / distance) * pace, 9, dt);
  velocity.z = approach(velocity.z, (dz / distance) * pace, 9, dt);
  const [nx, nz] = walk(x, z, velocity.x * dt, velocity.z * dt);
  w.x = APARTMENT.x + nx;
  w.z = APARTMENT.z + nz;
  return true;
}

/** Advances the visitor by one frame. Returns true while something moves. */
export function updateWalk(frame: number): boolean {
  if (!active()) return false;
  const dt = Math.min(frame, 0.05);
  const w = rig.walker;
  const on = (action: string) => (([...held].some((code) => KEYS[code] === action) ? 1 : 0));
  const side = clamp(on('right') - on('left') + stick.x, -1, 1);
  const ahead = clamp(on('ahead') - on('back') + stick.y, -1, 1);
  const turn = on('turnLeft') - on('turnRight');
  if (side || ahead || turn) {
    trip = null;
    noteMove();
  }
  let busy = followTrip(dt);
  if (!busy) {
    const length = Math.max(1, Math.hypot(side, ahead));
    const sin = Math.sin(w.yaw);
    const cos = Math.cos(w.yaw);
    const goalX = ((side * cos - ahead * sin) / length) * SPEED;
    const goalZ = ((-side * sin - ahead * cos) / length) * SPEED;
    velocity.x = approach(velocity.x, goalX, 11, dt);
    velocity.z = approach(velocity.z, goalZ, 11, dt);
    velocity.turn = approach(velocity.turn, turn * 1.7, 11, dt);
    w.yaw += velocity.turn * dt;
    const pace = Math.hypot(velocity.x, velocity.z);
    if (pace > 0.004) {
      const [x, z] = walk(w.x - APARTMENT.x, w.z - APARTMENT.z, velocity.x * dt, velocity.z * dt);
      w.x = APARTMENT.x + x;
      w.z = APARTMENT.z + z;
    }
    busy = pace > 0.004 || Math.abs(velocity.turn) > 0.002 || side !== 0 || ahead !== 0 || turn !== 0;
    if (!busy) velocity.x = velocity.z = velocity.turn = 0;
  }
  const [x, z] = [w.x - APARTMENT.x, w.z - APARTMENT.z];
  const room = roomAt(x, z) ?? 'loggia';
  if (room !== useApp.getState().room) useApp.getState().set({ room });
  followers.forEach((follow) => follow(x, z, w.yaw));
  return busy;
}

const typing = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function attachWalk(): () => void {
  let finger: { id: number; x: number; y: number; moved: number } | null = null;

  const keydown = (event: KeyboardEvent) => {
    if (!active() || !KEYS[event.code] || event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
    event.preventDefault();
    held.add(event.code);
    stage.invalidate();
  };
  const keyup = (event: KeyboardEvent) => {
    held.delete(event.code);
    stage.invalidate();
  };
  // Some phones do not know the property at all.
  const locked = () => Boolean(document.pointerLockElement);
  const down = (event: PointerEvent) => {
    if (!active() || !(event.target instanceof HTMLElement) || !event.target.closest('[data-stage]')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (!finger) finger = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
  };
  const move = (event: PointerEvent) => {
    if (!active()) return;
    if (locked()) {
      // Some browsers report one wild jump right after the pointer is captured.
      if (Math.abs(event.movementX) < 260 && Math.abs(event.movementY) < 260) look(event.movementX, event.movementY, 0.0022);
      return;
    }
    if (finger?.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - finger.x, event.clientY - finger.y];
    finger.x = event.clientX;
    finger.y = event.clientY;
    finger.moved += Math.hypot(dx, dy);
    look(-dx, -dy, event.pointerType === 'touch' ? 0.0052 : 0.0036);
  };
  const up = (event: PointerEvent) => {
    if (finger?.id !== event.pointerId) return;
    const { moved } = finger;
    finger = null;
    // A plain click captures the mouse; dragging works without it.
    if (event.type === 'pointerup' && event.pointerType === 'mouse' && moved < 5 && active() && !locked()) {
      const canvas = document.querySelector<HTMLElement>('[data-stage] canvas, canvas');
      void Promise.resolve(canvas?.requestPointerLock?.()).catch(() => undefined);
    }
  };
  const lockChange = () => useApp.getState().set({ mouseLook: locked() });

  document.addEventListener('keydown', keydown);
  document.addEventListener('keyup', keyup);
  document.addEventListener('pointerdown', down);
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  document.addEventListener('pointerlockchange', lockChange);
  window.addEventListener('blur', rest);
  return () => {
    document.removeEventListener('keydown', keydown);
    document.removeEventListener('keyup', keyup);
    document.removeEventListener('pointerdown', down);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', up);
    document.removeEventListener('pointerlockchange', lockChange);
    window.removeEventListener('blur', rest);
  };
}
