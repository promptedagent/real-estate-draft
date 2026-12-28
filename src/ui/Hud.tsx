import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { floorByLevel, mainBuilding, project, tour, unitById } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { rig } from '../three/camera/rig.ts';
import { anchorOf, unitAreas } from '../three/exterior/massing.ts';
import { followers, goToRoom, stick } from '../three/interior/controls.ts';
import { APARTMENT } from '../three/interior/place.ts';
import { labels, type Pin, type Spot } from '../three/labels.ts';
import { stage } from '../three/stage.ts';
import { freeOn, isTourLevel, massing } from './facts.ts';
import { FloorPicker, StatusLegend, StoreyFace } from './FloorPicker.tsx';
import { useCompact, useStrip, useTouch } from './hooks.ts';
import { IconMinus, IconPlus, IconReset } from './icons.tsx';
import { PlanDrawing } from './PlanDrawing.tsx';

// Everything that lies on top of the model. Loaded together with the 3D code.

/** Keeps an element on a point of the scene for as long as it is mounted. */
function usePin(key: string, pin: Omit<Pin, 'element'>) {
  const element = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    labels.set(key, { element: element.current!, ...pin });
    stage.invalidate();
    return () => void labels.delete(key);
    // Points never move while a label is mounted; a new key makes a new label.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return element;
}

const TOUR_POINT = { x: APARTMENT.x + 5.9, y: APARTMENT.y + 1.7, z: APARTMENT.z + 2.7 };
/** On the whole building the label stands clear of the home and points at its lit window. */
const TOUR_PIN = { point: TOUR_POINT, target: TOUR_POINT, rise: 56, visible: (eye: Spot) => eye.x > TOUR_POINT.x || eye.z > TOUR_POINT.z };

function TourPin() {
  const { t } = useTexts();
  const pin = usePin('tour', TOUR_PIN);
  return (
    <button ref={pin} type="button" className="pin pin--tour" onClick={() => useApp.getState().selectUnit(tour.unit)}>
      {t.explorer.tourPin(tour.unit)}
    </button>
  );
}

function UnitPin({ id, compact, ...place }: { id: string; compact: boolean; point: Spot; target?: Spot }) {
  const { t } = useTexts();
  const unit = unitById(id)!;
  const active = useApp((s) => s.unit === id || s.hoverUnit === id);
  const { selectUnit, set } = useApp.getState();
  const pin = usePin(id, place);
  const withTour = id === tour.unit;
  return (
    <button ref={pin} type="button" className={withTour ? 'pin pin--tour' : 'pin'} data-active={active || undefined} aria-label={`${t.floor.unit(id)}, ${t.status[unit.status]}`} onClick={() => selectUnit(id)} onPointerEnter={(e) => e.pointerType !== 'touch' && set({ hoverUnit: id })} onPointerLeave={() => set({ hoverUnit: null })}>
      {!withTour && !compact && <i className="window" data-status={unit.status} />}
      {withTour ? id : id.replace(/^.*-/, '')}
      {withTour && <span>{t.floors.tour}</span>}
    </button>
  );
}

/** Metres between the rear facade and the label of the home with the tour. */
const BEHIND = 6.5;

function UnitPins({ level, compact }: { level: number; compact: boolean }) {
  const chosen = useApp((s) => s.unit);
  const floor = floorByLevel(level)!;
  const l = massing.levels.find((m) => m.level === level)!;
  // Above the card of a home a phone has no room for the labels of all the others.
  const shown = unitAreas(mainBuilding, massing, floor).filter(({ id }) => (id === chosen ? id !== tour.unit : !compact || !chosen));
  return shown.map(({ id, rects }) => {
    const [x, z] = anchorOf(rects);
    if (id !== tour.unit) return <UnitPin key={id} id={id} compact={compact} point={{ x, y: l.y + 1.3, z }} />;
    // The furnished home stays uncovered: its label stands behind the building.
    const rear = Math.min(...rects.map((r) => r[1]));
    return <UnitPin key={id} id={id} compact={compact} point={{ x, y: l.y, z: rear - BEHIND }} target={{ x, y: l.y + 1.2, z: rear + 0.6 }} />;
  });
}

/** Number and availability of the storey under the pointer, or a card to open it after a tap. */
function FloorTip({ touch }: { touch: boolean }) {
  const { t } = useTexts();
  const level = useApp((s) => (s.view === 'home' || s.view === 'explore' ? s.hoverLevel : null));
  const tip = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: 0, y: 0, onStage: false });
  const place = () => {
    const el = tip.current;
    if (!el || touch) return;
    const { x, y, onStage } = pointer.current;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const marker = document.querySelector<HTMLElement>('.pin--tour');
    const m = marker?.style.visibility === 'visible' ? marker.getBoundingClientRect() : null;
    // Below the pointer, else above it: inside the window and clear of the label of the tour.
    const free = [[x + 20, y + 18], [x - 20 - w, y + 18], [x + 20, y - 18 - h], [x - 20 - w, y - 18 - h]].filter(
      ([left, top]) => left > 0 && top > 0 && left + w < window.innerWidth && top + h < window.innerHeight,
    );
    const [left, top] = free.find(([a, b]) => !m || a > m.right + 8 || a + w < m.left - 8 || b > m.bottom + 8 || b + h < m.top - 8) ?? free[0] ?? [x + 20, y + 18];
    el.style.transform = `translate(${left}px, ${top}px)`;
    // Rows of the floor list say the same already.
    el.style.visibility = onStage ? 'visible' : 'hidden';
  };
  useLayoutEffect(place, [level, touch]);
  useEffect(() => {
    if (touch) return;
    const follow = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY, onStage: event.target instanceof Element && event.target.closest('[data-stage]') !== null };
      place();
    };
    document.addEventListener('pointermove', follow);
    // A tap on the touch screen of a laptop comes without a move.
    document.addEventListener('pointerdown', follow);
    return () => {
      document.removeEventListener('pointermove', follow);
      document.removeEventListener('pointerdown', follow);
    };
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
      <StoreyFace floor={floor} />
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

/** The camera views. The filled plate slides along to the chosen one while the camera flies there. */
function Views() {
  const { t, say, lang } = useTexts();
  const chosen = useApp((s) => (s.astray ? null : s.preset));
  const { ref: strip, onScroll, show } = useStrip<HTMLDivElement>();
  const list = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const cameras = project.cameras.filter((c) => !c.hidden);
  useLayoutEffect(() => {
    const place = () => {
      const button = list.current!.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!button) return;
      const right = list.current!.offsetWidth - button.offsetLeft - button.offsetWidth;
      plate.current!.style.clipPath = `inset(0 ${right}px 0 ${button.offsetLeft}px round 2px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(list.current!);
    return () => observer.disconnect();
  }, [chosen, lang]);
  return (
    <div className="views strip" role="group" aria-label={t.explorer.views} ref={strip} onScroll={onScroll}>
      <div className="views__list" ref={list}>
        {cameras.map((c) => (
          <button key={c.id} type="button" className="tool" aria-pressed={chosen === c.id} onClick={(event) => {
            show(event.currentTarget);
            useApp.getState().flyTo(c.id);
          }}>
            {say(c.label)}
          </button>
        ))}
        <div className="views__chosen" ref={plate} aria-hidden="true" data-on={chosen ? '' : undefined}>
          {cameras.map((c) => (
            <span key={c.id}>{say(c.label)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Explorer({ touch, compact }: { touch: boolean; compact: boolean }) {
  const { t } = useTexts();
  const turned = useApp((s) => s.turned);
  // The card of a tapped floor takes the place of the hint.
  const tapped = useApp((s) => touch && s.hoverLevel !== null);
  const { flyTo, selectUnit } = useApp.getState();
  return (
    <div className="hud" role="region" aria-label={t.explorer.label}>
      <div className="rail">
        <p className="rail__head" aria-hidden="true">
          <span>{t.nav.floors}</span>
          <span>{t.status.available}</span>
        </p>
        <FloorPicker compact />
        <StatusLegend note={t.floors.note} />
        <button type="button" className="rail__tour" onClick={() => selectUnit(tour.unit)}>
          {t.explorer.tourPin(tour.unit)}
        </button>
      </div>
      <div className="dock">
        {!turned && !tapped && <p className="hint">{touch ? t.explorer.hintTouch : t.explorer.hintMouse}</p>}
        <div className="dock__row">
          <Views />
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
      <button type="button" className="tool" onClick={onClose}>
        {t.tour.closeHelp}
      </button>
    </div>
  );
}

function RoomList({ room }: { room: string }) {
  const { t, say } = useTexts();
  const { ref, onScroll, show } = useStrip<HTMLUListElement>();
  useEffect(() => show(ref.current?.querySelector<HTMLElement>('[aria-current]')), [room, ref, show]);
  return (
    <ul className="strip" aria-label={t.tour.rooms} ref={ref} onScroll={onScroll}>
      {tour.rooms.map((r) => (
        <li key={r.id}>
          <button type="button" aria-current={r.id === room || undefined} onClick={() => goToRoom(r.id)}>
            {say(r.label)}
          </button>
        </li>
      ))}
    </ul>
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
          <p className="hint hint--busy">{t.tour.preparing}</p>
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
        <RoomList room={room} />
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
  // The card of a tapped storey stays open, and nothing covers the storey it speaks of.
  const tapped = useApp((s) => touch && s.hoverLevel !== null && s.hoverLevel !== tour.level);
  const compact = useCompact();
  if (!introDone) return <div className="tip tip--first" aria-hidden="true" />;
  return (
    <>
      <div className="pins">
        {view === 'explore' && !moving && !tapped && <TourPin />}
        {view === 'floor' && level !== null && !moving && <UnitPins key={level} level={level} compact={compact} />}
      </div>
      {view !== 'tour' && view !== 'floor' && <FloorTip touch={touch} />}
      {view === 'explore' && <Explorer touch={touch} compact={compact} />}
      {view === 'tour' && <TourHud touch={touch} compact={compact} />}
    </>
  );
}
