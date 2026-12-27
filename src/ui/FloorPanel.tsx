import { useEffect, useRef } from 'react';
import { floorByLevel, tour, unitById, type UnitConfig } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { bottomLevel, freeOn, topLevel } from './facts.ts';
import { StatusLegend } from './FloorPicker.tsx';
import { IconBack, IconDown, IconUp } from './icons.tsx';
import { askAbout } from './Page.tsx';
import { PlanDrawing } from './PlanDrawing.tsx';

function UnitCard({ unit, level }: { unit: UnitConfig; level: number }) {
  const { t, say, area, money } = useTexts();
  const webgl = useApp((s) => s.webgl);
  const { selectUnit, enterTour } = useApp.getState();
  const withTour = unit.id === tour.unit;
  return (
    <div className="unit">
      <button type="button" className="link link--back" onClick={() => selectUnit(null)}>
        <IconBack />
        {t.floor.all}
      </button>
      <h2 tabIndex={-1}>{t.floor.unit(unit.id)}</h2>
      <p className="unit__status">
        <i className="window" data-status={unit.status} />
        {t.status[unit.status]}, {t.floors.floor(level)}
        <span className="note">({t.floor.sample})</span>
      </p>
      {withTour && <PlanDrawing position="turned" label={t.apartment.plan(unit.id)} />}
      <p className="figures">
        <span>
          <b>{area(unit.area)}</b> {t.apartment.area}
        </span>
        <span>
          <b>{unit.bedrooms}</b> {t.apartment.bedrooms(unit.bedrooms)}
        </span>
        <span>
          <b>{unit.bathrooms}</b> {t.apartment.bathrooms(unit.bathrooms)}
        </span>
      </p>
      <div className="unit__actions">
        {withTour && webgl && (
          <button type="button" className="button" onClick={() => enterTour()}>
            {t.apartment.start}
          </button>
        )}
        {!withTour && unit.status !== 'sold' && (
          <button type="button" className="button" onClick={() => askAbout(unit.id)}>
            {t.floor.ask}
          </button>
        )}
        {withTour && (
          <button type="button" className="link" onClick={() => askAbout(unit.id)}>
            {t.floor.ask}
          </button>
        )}
        {!withTour && webgl && (
          <p className="note">
            {t.floor.only(tour.unit)}{' '}
            <button type="button" className="link" onClick={() => selectUnit(tour.unit)}>
              {t.floor.goTo(tour.unit)}
            </button>
          </p>
        )}
      </div>
      <h3>{t.floor.features}</h3>
      <ul className="features">
        {unit.features.map((key) => (
          <li key={key}>{t.features[key]}</li>
        ))}
      </ul>
      {withTour && tour.listing && (
        <p className="unit__price">
          {t.apartment.listing}: <strong>{money(tour.listing.price)}</strong>, {t.apartment.homeValue(say(tour.listing.block), tour.listing.floor)}
        </p>
      )}
    </div>
  );
}

export function FloorPanel() {
  const { t, area } = useTexts();
  const level = useApp((s) => (s.view === 'floor' ? s.level : null));
  const unitId = useApp((s) => s.unit);
  const hover = useApp((s) => s.hoverUnit);
  const webgl = useApp((s) => s.webgl);
  const { openFloor, selectUnit, set } = useApp.getState();
  const panel = useRef<HTMLElement>(null);

  // Keyboard and screen reader users land on the heading of what has just opened.
  useEffect(() => {
    if (level === null) return;
    panel.current?.scrollTo(0, 0);
    panel.current?.querySelector('h2')?.focus({ preventScroll: true });
  }, [level, unitId]);

  if (level === null) return null;
  const floor = floorByLevel(level)!;
  const unit = unitId ? unitById(unitId) : undefined;
  return (
    <aside className="panel" ref={panel} data-unit={unit ? '' : undefined} aria-label={t.floors.floor(level)}>
      {unit ? (
        <UnitCard unit={unit} level={level} />
      ) : (
        <>
          <header className="panel__head">
            <div>
              <h2 tabIndex={-1}>{t.floors.floor(level)}</h2>
              <p>{t.floors.count(freeOn(floor), floor.units.length)}</p>
            </div>
            <div className="panel__steps">
              <button type="button" className="tool" disabled={level >= topLevel} aria-label={t.floor.up} title={t.floor.up} onClick={() => openFloor(level + 1)}>
                <IconUp />
              </button>
              <button type="button" className="tool" disabled={level <= bottomLevel} aria-label={t.floor.down} title={t.floor.down} onClick={() => openFloor(level - 1)}>
                <IconDown />
              </button>
            </div>
          </header>
          <ul className="homes" aria-label={t.floor.homes} onPointerLeave={() => set({ hoverUnit: null })}>
            {floor.units.map((u) => (
              <li key={u.id}>
                <button type="button" className="home" data-hover={hover === u.id || undefined} data-status={u.status} data-tour={(webgl && u.id === tour.unit) || undefined} onPointerEnter={(e) => e.pointerType !== 'touch' && set({ hoverUnit: u.id })} onFocus={(e) => e.currentTarget.matches(':focus-visible') && set({ hoverUnit: u.id })} onBlur={() => set({ hoverUnit: null })} onClick={() => selectUnit(u.id)}>
                  <i className="window" data-status={u.status} />
                  <span className="home__id">{u.id}</span>
                  <span className="home__size">
                    {t.layout[u.layout]}, {area(u.area)}
                  </span>
                  <span className="home__status">{webgl && u.id === tour.unit ? t.floors.tour : t.status[u.status]}</span>
                </button>
              </li>
            ))}
          </ul>
          <StatusLegend />
          <p className="note">{t.floor.note}</p>
          {webgl && level !== tour.level && (
            <p className="note">
              {t.floor.only(tour.unit)}{' '}
              <button type="button" className="link" onClick={() => selectUnit(tour.unit)}>
                {t.floor.goTo(tour.unit)}
              </button>
            </p>
          )}
        </>
      )}
    </aside>
  );
}
