import { gsap } from 'gsap';
import { CatmullRomCurve3, PerspectiveCamera, Vector3 } from 'three';
import { rayBox } from '../exterior/massing.ts';
import { stage } from '../stage.ts';
import {
  angleBetween,
  approach,
  limitOrbit,
  nearestTurn,
  NO_INSETS,
  ORBIT_KEYS,
  orbitPosition,
  type Insets,
  type Orbit,
  type OrbitLimits,
} from './orbit.ts';

export const RAD = Math.PI / 180;

/** Where the visitor stands during the tour. Yaw 0 looks along -z, positive turns left. */
export interface Walker {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
}

const ORBIT_LIMITS: OrbitLimits = { elevation: [-20 * RAD, 72 * RAD], distance: [24, 132], floor: 1.7 };

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Owns the camera. While orbiting, input moves `goal` and the camera follows it softly.
 * Flights animate the same numbers with GSAP, so they can start and end anywhere.
 */
class Rig {
  camera: PerspectiveCamera | null = null;
  mode: 'orbit' | 'path' | 'walk' = 'orbit';
  pose: Orbit = { azimuth: 33 * RAD, elevation: 7 * RAD, distance: 112, x: 0, y: 16, z: -6, fov: 30 };
  goal: Orbit = { ...this.pose };
  limits: OrbitLimits = ORBIT_LIMITS;
  walker: Walker = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 62 };
  insets: Insets = { ...NO_INSETS };
  insetsGoal: Insets = { ...NO_INSETS };
  size = { width: 1, height: 1 };
  private flight: gsap.core.Timeline | null = null;
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  /** Where the last move ended, before the visitor turned the view. */
  private base: Orbit = { ...this.pose };
  /** What is left of a visitor's own line of sight after the camera has left their place. */
  private glance = { yaw: 0, pitch: 0, share: 0 };

  get flying(): boolean {
    return this.flight !== null;
  }

  setLimits(limits: Partial<OrbitLimits> | null): void {
    this.limits = { ...ORBIT_LIMITS, ...limits };
  }

  /** Room taken up by the interface; the picture is centred in what is left. */
  setInsets(insets: Insets, instant = false): void {
    this.insetsGoal = { ...insets };
    if (instant) this.insets = { ...insets };
    stage.invalidate();
  }

  /** Applies user input to the orbit. */
  nudge(change: Partial<Orbit>): void {
    if (this.mode !== 'orbit' || this.flight) return;
    const next = { ...this.goal };
    for (const key of ORBIT_KEYS) next[key] += change[key] ?? 0;
    this.head(next);
  }

  zoom(factor: number): void {
    if (this.mode !== 'orbit' || this.flight) return;
    this.head({ ...this.goal, distance: this.goal.distance * factor });
  }

  /** Takes over a new goal. Around a place beside the building the turn ends before the walls hide it. */
  private head(next: Orbit): void {
    const goal = limitOrbit(next, this.limits);
    const [x, y, z] = orbitPosition(goal);
    const hidden = rayBox({ x, y, z }, { x: goal.x - x, y: goal.y - y, z: goal.z - z }, this.solid.slice(0, 3), this.solid.slice(3)) < 1;
    if (hidden && !this.around(goal)) return;
    this.goal = goal;
    stage.invalidate();
  }

  cut(to: Orbit): void {
    this.stop();
    this.glance.share = 0;
    this.mode = 'orbit';
    this.pose = limitOrbit(to, { ...this.limits, distance: [2, 400], elevation: [-1.4, 1.5] });
    this.goal = { ...this.pose };
    this.base = { ...this.pose };
    stage.invalidate();
  }

  /** Frames the same view for another window and keeps what the visitor has turned and zoomed. */
  refit(to: Orbit): void {
    const { goal, base } = this;
    this.cut(to);
    const plain = this.base;
    this.cut({
      ...to,
      azimuth: to.azimuth + goal.azimuth - base.azimuth,
      elevation: to.elevation + goal.elevation - base.elevation,
      distance: (to.distance * goal.distance) / base.distance,
    });
    this.base = plain;
  }

  stop(): void {
    this.flight?.kill();
    this.flight = null;
  }

  private begin(done?: () => void): gsap.core.Timeline {
    this.stop();
    const timeline = gsap.timeline({
      onUpdate: () => stage.invalidate(),
      onComplete: () => {
        this.flight = null;
        done?.();
        stage.invalidate();
      },
    });
    this.flight = timeline;
    return timeline;
  }

  /** Swings around the building to another orbit. Long turns pull back a little. */
  orbitTo(to: Orbit, duration: number, done?: () => void, ease = 'power3.inOut'): void {
    if (this.mode !== 'orbit') this.adoptOrbit(to);
    const from = { ...this.pose };
    const target = nearestTurn(from, to);
    const swing = Math.abs(angleBetween(from.azimuth, to.azimuth)) / Math.PI;
    const progress = { t: 0 };
    this.mode = 'orbit';
    this.begin(() => {
      this.goal = { ...this.pose };
      this.base = { ...this.pose };
      done?.();
    }).to(progress, {
      t: 1,
      duration: reducedMotion() ? 0.01 : duration,
      ease,
      onUpdate: () => {
        for (const key of ORBIT_KEYS) this.pose[key] = from[key] + (target[key] - from[key]) * progress.t;
        this.pose.distance *= 1 + 0.16 * swing * Math.sin(Math.PI * progress.t);
        this.pose = limitOrbit(this.pose, { ...this.limits, distance: [2, 400], elevation: [-1.4, 1.5] });
      },
    }).to(this.glance, { share: 0, duration: reducedMotion() ? 0.01 : duration * 0.6, ease: 'sine.inOut' }, 0);
  }

  /** Describes the present camera position as an orbit around the target of `to`. */
  private adoptOrbit(to: Orbit): void {
    if (!this.camera) return;
    const eye = this.camera.position;
    const dx = eye.x - to.x;
    const dy = eye.y - to.y;
    const dz = eye.z - to.z;
    const distance = Math.max(0.5, Math.hypot(dx, dy, dz));
    this.pose = { x: to.x, y: to.y, z: to.z, distance, azimuth: Math.atan2(dx, dz), elevation: Math.asin(dy / distance), fov: this.camera.fov };
    const ahead = this.camera.getWorldDirection(new Vector3());
    this.glance = { yaw: angleBetween(this.pose.azimuth, Math.atan2(-ahead.x, -ahead.z)), pitch: Math.asin(ahead.y) + this.pose.elevation, share: 1 };
  }

  /**
   * Flies along points and ends at a standing visitor. `looks` are the points the camera
   * faces on the way; both lists start from where the camera is now.
   */
  glideTo(points: readonly Vector3[], looks: readonly Vector3[], end: Walker, duration: number, done?: () => void, from = 0): void {
    if (!this.camera) return;
    const start = this.camera.position.clone();
    const ahead = this.camera.getWorldDirection(new Vector3());
    const startLook = start.clone().addScaledVector(ahead, Math.max(6, start.distanceTo(looks[0] ?? start)));
    const finish = new Vector3(end.x, end.y, end.z);
    const facing = new Vector3(-Math.sin(end.yaw) * Math.cos(end.pitch), Math.sin(end.pitch), -Math.cos(end.yaw) * Math.cos(end.pitch));
    const path = new CatmullRomCurve3([start, ...points, finish], false, 'centripetal');
    const gaze = new CatmullRomCurve3([startLook, ...looks, finish.clone().addScaledVector(facing, 4)], false, 'centripetal');
    const fov = this.camera.fov;
    // The next frame can be drawn before the flight has taken its first step.
    this.eye.copy(start);
    this.look.copy(startLook);
    this.walker.fov = fov;
    const progress = { t: from };
    this.mode = 'path';
    this.begin(() => {
      this.walker = { ...end };
      this.mode = 'walk';
      done?.();
    }).to(progress, {
      t: 1,
      duration: reducedMotion() ? 0.01 : duration,
      ease: 'power2.inOut',
      onUpdate: () => {
        path.getPoint(progress.t, this.eye);
        gaze.getPoint(progress.t, this.look);
        this.walker.fov = fov + (end.fov - fov) * progress.t;
      },
    });
  }

  /** Calls `fn` when the current flight has lasted this many seconds. */
  during(seconds: number, fn: () => void): void {
    this.flight?.call(fn, undefined, seconds);
  }

  /** Jumps to the end of the current flight. */
  finish(): void {
    this.flight?.progress(1);
  }

  /** Moves the camera. Returns true while something is still settling. */
  update(dt: number): boolean {
    const camera = this.camera;
    if (!camera) return false;
    let busy = this.flight !== null;
    const step = Math.min(dt, 0.05);

    if (this.mode === 'orbit') {
      if (!this.flight) {
        const goal = this.clear(this.goal);
        for (const key of ORBIT_KEYS) {
          const next = approach(this.pose[key], goal[key], 7.5, step);
          if (Math.abs(next - goal[key]) > (key === 'azimuth' || key === 'elevation' ? 2e-5 : 2e-3)) busy = true;
          this.pose[key] = next;
        }
        this.pose = this.clear(this.pose);
      }
      const [x, y, z] = orbitPosition(this.pose);
      camera.position.set(x, y, z);
      const { yaw, pitch, share } = this.glance;
      camera.rotation.set(pitch * share - this.pose.elevation, this.pose.azimuth + yaw * share, 0, 'YXZ');
      this.lens(camera, this.pose.fov, this.nearPlane(x, y, z));
    } else if (this.mode === 'path') {
      camera.position.copy(this.eye);
      camera.lookAt(this.look);
      this.lens(camera, this.walker.fov, Math.min(0.5, this.nearPlane(this.eye.x, this.eye.y, this.eye.z)));
    } else {
      const w = this.walker;
      camera.position.set(w.x, w.y, w.z);
      camera.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
      this.lens(camera, w.fov, 0.05);
    }

    for (const key of ['left', 'right', 'top', 'bottom'] as const) {
      const next = approach(this.insets[key], this.insetsGoal[key], 4.5, step);
      if (Math.abs(next - this.insetsGoal[key]) > 0.4) busy = true;
      this.insets[key] = Math.abs(next - this.insetsGoal[key]) > 0.4 ? next : this.insetsGoal[key];
    }
    const { width, height } = this.size;
    const shiftX = (this.insets.left - this.insets.right) / 2;
    const shiftY = (this.insets.top - this.insets.bottom) / 2;
    if (shiftX || shiftY) camera.setViewOffset(width, height, -shiftX, -shiftY, width, height);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateMatrixWorld();
    return busy;
  }

  /** The block that the camera must never clip into, as [x0, y0, z0, x1, y1, z1]. */
  solid: readonly [number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0];

  /** The view turns around the building itself, not around a place beside it. */
  private around({ x, z }: Orbit): boolean {
    const [x0, , z0, x1, , z1] = this.solid;
    return x > x0 && x < x1 && z > z0 && z < z1;
  }

  /** Steps back where a close view around the building would end up inside it. */
  private clear(o: Orbit): Orbit {
    // An opened floor is only seen from above, and the storeys in the way are gone.
    if (this.limits.elevation[0] > 0 || !this.around(o)) return o;
    const [x0, , z0, x1, y1, z1] = this.solid;
    const sa = Math.sin(o.azimuth);
    const ca = Math.cos(o.azimuth);
    const beside = (sa * ((sa > 0 ? x1 : x0) - o.x) + ca * ((ca > 0 ? z1 : z0) - o.z)) / Math.cos(o.elevation);
    const above = o.elevation > 0 ? (y1 - o.y) / Math.sin(o.elevation) : Infinity;
    const least = Math.min(beside, above) + 2;
    return least > o.distance ? limitOrbit({ ...o, distance: least }, this.limits) : o;
  }

  /** Close to the building the near plane moves in, far away depth precision matters more. */
  private nearPlane(x: number, y: number, z: number): number {
    const [x0, y0, z0, x1, y1, z1] = this.solid;
    const gap = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1), Math.max(z0 - z, 0, z - z1));
    return Math.min(1, Math.max(0.06, gap * 0.25));
  }

  private lens(camera: PerspectiveCamera, fov: number, near: number): void {
    if (camera.fov === fov && camera.near === near) return;
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
}

export const rig = new Rig();
