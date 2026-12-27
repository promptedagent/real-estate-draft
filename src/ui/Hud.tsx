import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { floorByLevel, project, tour, unitById } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { rig } from '../three/camera/rig.ts';
import { anchorOf, unitAreas } from '../three/exterior/massing.ts';
import { mainBuilding } from '../config/index.ts';
import { followers, goToRoom, stick } from '../three/interior/controls.ts';
import { APARTMENT } from '../three/interior/place.ts';
import { labels, type Pin } from '../three/labels.ts';
import { stage } from '../three/stage.ts';
import { freeOn, isTourLevel, massing } from './facts.ts';
import { FloorPicker } from './FloorPicker.tsx';
import { useCompact, useTouch } from './hooks.ts';
import { IconMinus, IconPlus, IconReset } from './icons.tsx';
import { PlanDrawing } from './PlanDrawing.tsx';

// Everything that lies on top of the model. Loaded together with the 3D code.

/** Keeps an element on a point of the scene for as long as it is mounted. */
function usePin(key: string, point: Pin['point'], visible?: Pin['visible']) {
  const element = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    labels.set(key, { element: element.current!, point, visible });
    stage.invalidate();
    return () => void labels.delete(key);
    // Points never move while a label is mounted; a new key makes a new label.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return element;
}

const TOUR_POINT = { x: APARTMENT.x + 5.9, y: APARTMENT.y + 1.7, z: APARTMENT.z + 2.7 };
const seesTourCorner = (eye: Pin['point']): boolean => eye.x > TOUR_POINT.x || eye.z > TOUR_POINT.z;

function TourPin() {
  const { t } = useTexts();
  const pin = usePin('tour', TOUR_POINT, seesTourCorner);
  return (
    <button ref={pin} type="button" className="pin pin--tour" onClick={() => useApp.getState().selectUnit(tour.unit)}>
      {t.explorer.tourPin(tour.unit)}
    </button>
  );
}

function UnitPin({ id, x, y, z }: { id: string; x: number; y: number; z: number }) {
  const { t } = useTexts();
  const unit = unitById(id)!;
  const active = useApp((s) => s.unit === id || s.hoverUnit === id);
  const { selectUnit, set } = useApp.getState();
  const pin = usePin(id, { x, y, z });
  const withTour = id === tour.unit;
  return (
    <button ref={pin} type="button" className={withTour ? 'pin pin--tour' : 'pin'} data-active={active || undefined} aria-label={`${t.floor.unit(id)}, ${t.status[unit.status]}`} onClick={() => selectUnit(id)} onPointerEnter={(e) => e.pointerType !== 'touch' && set({ hoverUnit: id })} onPointerLeave={() => set({ hoverUnit: null })}>
      {!withTour && <i className="window" data-status={unit.status} />}
      {id.replace(/^.*-/, '')}
      {withTour && <span>{t.floors.tour}</span>}
    </button>
  );
}

function UnitPins({ level, compact }: { level: number; compact: boolean }) {
  const chosen = useApp((s) => s.unit);
  const floor = floorByLevel(level)!;
  const l = massing.levels.find((m) => m.level === level)!;
  // Above the card of a home a phone has no room for the labels of all the others.
  const shown = unitAreas(mainBuilding, massing, floor).filter(({ id }) => !compact || !chosen || id === chosen);
  return shown.map(({ id, rects }) => {
    const [x, z] = anchorOf(rects);
    return <UnitPin key={id} id={id} x={x} y={l.y + 1.3} z={z} />;
  });
}

/** Number and availability of the storey under the pointer, or a card to open it after a tap. */
function FloorTip({ touch }: { touch: boolean }) {
  const { t } = useTexts();
  const level = useApp((s) => (s.view === 'home' || s.view === 'explore' ? s.hoverLevel : null));
  const tip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (touch) return;
    const follow = (event: PointerEvent) => {
      const el = tip.current;
      if (!el) return;
      const left = event.clientX + 250 > window.innerWidth ? event.clientX - 232 : event.clientX + 20;
      el.style.transform = `translate(${left}px, ${event.clientY + 18}px)`;
      // Rows of the floor list say the same already.
      el.style.visibility = event.target instanceof Element && event.target.closest('[data-stage]') ? 'visible' : 'hidden';
    };
    document.addEventListener('pointermove', follow);
    return () => document.removeEventListener('pointermove', follow);
  }, [touch]);
  // On the page the card belongs to the picture of the building and leaves with the next scroll.
  useEffect(() => {
    if (!touch || level === null) return;
    const close = () => useApp.getState().set({ hoverLevel: null });
    window.addEventListener('scroll', close, { passive: true, once: true });
    return () => window.removeEventListener('scroll', close);
  }, [touch, level]);
  const floor = level === null ? undefined : floorByLevel(level);
  if (level === null || !floor) return touch ? null : <div ref={tip} className="tip" hidden />;
  return (
    <div ref={tip} className={touch ? 'tip tip--card' : 'tip'} role="status">
      <strong>{t.floors.floor(level)}</strong>
      <span>{t.floors.count(freeOn(floor), floor.units.length)}</span>
      {isTourLevel(level) && <span>{t.explorer.tourPin(tour.unit)}</span>}
      <span className="note">{t.floors.note}</span>
      {touch && (
        <button type="button" className="button" onClick={() => useApp.getState().openFloor(level)}>
          {t.floors.open(level)}
        </button>
      )}
    </div>
  );
}

function Explorer({ touch, compact }: { touch: boolean; compact: boolean }) {
  const { t, say } = useTexts();
  const preset = useApp((s) => s.preset);
  const turned = useApp((s) => s.turned);
  // The card of a tapped floor takes the place of the hint.
  const tapped = useApp((s) => touch && s.hoverLevel !== null);
  const { flyTo } = useApp.getState();
  return (
    <div className="hud" role="region" aria-label={t.explorer.label}>
      <div className="rail">
        <FloorPicker compact />
      </div>
      <div className="dock">
        {!turned && !tapped && <p className="hint">{touch ? t.explorer.hintTouch : t.explorer.hintMouse}</p>}
        <div className="dock__row">
          <div className="views" role="group" aria-label={t.explorer.views}>
            {project.cameras
              .filter((c) => !c.hidden)
              .map((c) => (
                <button key={c.id} type="button" className="tool" aria-pressed={preset === c.id} onClick={() => flyTo(c.id)}>
                  {say(c.label)}
                </button>
              ))}
          </div>
          {!compact && (
            <div className="zoom">
              <button type="button" className="tool" aria-label={t.explorer.zoomOut} title={t.explorer.zoomOut} onClick={() => rig.zoom(1.18)}>
                <IconMinus />
              </button>
              <button type="button" className="tool" aria-label={t.explorer.zoomIn} title={t.explorer.zoomIn} onClick={() => rig.zoom(0.84)}>
                <IconPlus />
              </button>
            </div>
          )}
          <button type="button" className="tool" aria-label={t.explorer.reset} title={t.explorer.reset} onClick={() => flyTo(project.cameras[0].id)}>
            <IconReset />
          </button>
        </div>
      </div>
    </div>
  );
}

const REACH = 44;

function Stick() {
  const { t } = useTexts();
  const knob = useRef<HTMLElement>(null);
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = event.currentTarget.getBoundingClientRect();
    let x = (event.clientX - box.left - box.width / 2) / REACH;
    let y = (event.clientY - box.top - box.height / 2) / REACH;
    const length = Math.hypot(x, y);
    if (length > 1) [x, y] = [x / length, y / length];
    knob.current!.style.transform = `translate(${x * REACH}px, ${y * REACH}px)`;
    // A small dead zone keeps a resting thumb from drifting.
    [stick.x, stick.y] = length < 0.15 ? [0, 0] : [x, -y];
    stage.invalidate();
  };
  const release = () => {
    stick.x = stick.y = 0;
    knob.current!.style.transform = '';
    stage.invalidate();
  };
  useEffect(() => () => void (stick.x = stick.y = 0), []);
  return (
    <div
      className="stick"
      role="application"
      aria-label={t.tour.stick}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event);
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <i ref={knob} />
    </div>
  );
}

/** Plan with the visitor on it. The marker is moved directly, without rendering React. */
function MiniMap({ room }: { room: string | null }) {
  const marker = useRef<SVGGElement>(null);
  useEffect(() => {
    const follow = (x: number, z: number, yaw: number) => marker.current?.setAttribute('transform', `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${((-yaw * 180) / Math.PI).toFixed(1)})`);
    followers.add(follow);
    const { x, z, yaw } = rig.walker;
    follow(x - APARTMENT.x, z - APARTMENT.z, yaw);
    return () => void followers.delete(follow);
  }, []);
  return (
    <PlanDrawing position="upright" room={room} className="plan--map">
      <g ref={marker} className="plan__me">
        <path d="M0 0L-1.150 -2.200A2.480 2.480 0 0 1 1.150 -2.200Z" />
        <circle r="0.340" />
      </g>
    </PlanDrawing>
  );
}

function Help({ touch, onClose }: { touch: boolean; onClose: () => void }) {
  const { t } = useTexts();
  return (
    <div className="help" role="note">
      {touch ? (
        <>
          <p>{t.tour.walkTouch}</p>
          <p>{t.tour.lookTouch}</p>
        </>
      ) : (
        <>
          <p className="help__keys">
            <span className="keys" aria-label="W, A, S, D">
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd>
            </span>
            {t.tour.walk}
          </p>
          <p>
            {t.tour.look}. {t.tour.release}.
          </p>
        </>
      )}
      <button type="button" className="link" onClick={onClose}>
        {t.tour.closeHelp}
      </button>
    </div>
  );
}

function TourHud({ touch, compact }: { touch: boolean; compact: boolean }) {
  const { t, say } = useTexts();
  const moving = useApp((s) => s.moving);
  const ready = useApp((s) => s.apartmentReady);
  const room = useApp((s) => s.room);
  const walked = useApp((s) => s.walked);
  const mouseLook = useApp((s) => s.mouseLook);
  const [help, setHelp] = useState(true);
  const current = tour.rooms.find((r) => r.id === room);

  // The instructions leave a moment after the first step.
  useEffect(() => {
    if (!walked) return;
    const timer = window.setTimeout(() => setHelp(false), 2600);
    return () => window.clearTimeout(timer);
  }, [walked]);

  if (moving || !room) {
    return (
      <div className="hud hud--flight" role="status">
        {!ready ? (
          <p className="hint">{t.tour.preparing}</p>
        ) : (
          <button type="button" className="button button--quiet" onClick={() => rig.finish()}>
            {t.tour.skip}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="hud hud--tour" role="region" aria-label={t.tour.label} data-captured={mouseLook || undefined}>
      {mouseLook && <i className="sight" aria-hidden="true" />}
      {help && <Help touch={touch} onClose={() => setHelp(false)} />}
      <div className="rooms">
        {!compact && <MiniMap room={room} />}
        <ul aria-label={t.tour.rooms}>
          {tour.rooms.map((r) => (
            <li key={r.id}>
              <button type="button" aria-current={r.id === room || undefined} onClick={() => goToRoom(r.id)}>
                {say(r.label)}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {touch && <Stick />}
      {!help && (
        <button type="button" className="tool help-toggle" onClick={() => setHelp(true)}>
          {t.tour.help}
        </button>
      )}
      <p className="sr-only" role="status">
        {current ? t.tour.here(say(current.label)) : ''}
      </p>
    </div>
  );
}

export default function Hud() {
  const view = useApp((s) => s.view);
  const level = useApp((s) => s.level);
  const moving = useApp((s) => s.moving);
  const introDone = useApp((s) => s.introDone);
  const touch = useTouch();
  const compact = useCompact();
  if (!introDone) return null;
  return (
    <>
      <div className="pins">
        {view === 'explore' && !moving && <TourPin />}
        {view === 'floor' && level !== null && !moving && <UnitPins key={level} level={level} compact={compact} />}
      </div>
      {view !== 'tour' && view !== 'floor' && <FloorTip touch={touch} />}
      {view === 'explore' && <Explorer touch={touch} compact={compact} />}
      {view === 'tour' && <TourHud touch={touch} compact={compact} />}
    </>
  );
}
