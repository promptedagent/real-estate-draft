import type { CSSProperties } from 'react';
import type { FloorConfig } from '../config/index.ts';
import { useTexts } from '../i18n/index.ts';
import { useApp } from '../state/store.ts';
import { floorsDown, freeOn, isTourLevel, massing } from './facts.ts';

const left = Math.min(...massing.levels.map((l) => l.slabX0));
const right = Math.max(...massing.levels.map((l) => l.slabX1));
const share = (metres: number): string => `${((metres / (right - left)) * 100).toFixed(2)}%`;

/** Left offset and width of a storey, so the list steps back like the building does. */
function outline(floor: FloorConfig): CSSProperties {
  const l = massing.levels.find((m) => m.level === floor.level)!;
  return { '--from': share(l.slabX0 - left), '--span': share(l.slabX1 - l.slabX0) } as CSSProperties;
}

/** The front of a storey: one window per home, in the order in which they stand. */
export function StoreyFace({ floor }: { floor: FloorConfig }) {
  const webgl = useApp((s) => s.webgl);
  return (
    <span className="storey__face">
      {[...floor.units].reverse().map((unit) => (
        <i key={unit.id} className="window" data-status={unit.status} data-tour={webgl && unit.tour ? '' : undefined} />
      ))}
    </span>
  );
}

/**
 * The building drawn as a list: one row per storey, one window per apartment. Pointing at a
 * row marks the storey on the model, selecting it opens the storey.
 */
export function FloorPicker({ compact = false }: { compact?: boolean }) {
  const { t } = useTexts();
  const hover = useApp((s) => s.hoverLevel);
  const level = useApp((s) => s.level);
  const webgl = useApp((s) => s.webgl);
  const { openFloor, set } = useApp.getState();
  return (
    <ol className={compact ? 'picker picker--compact' : 'picker'} aria-label={t.floors.list} onPointerLeave={() => set({ hoverLevel: null })}>
      {floorsDown.map((floor) => {
        const free = freeOn(floor);
        const withTour = webgl && isTourLevel(floor.level);
        const mark = () => set({ hoverLevel: floor.level });
        return (
          <li key={floor.level} style={outline(floor)}>
            <button
              type="button"
              className="storey"
              data-hover={hover === floor.level || undefined}
              aria-current={level === floor.level || undefined}
              aria-label={`${t.floors.floor(floor.level)}, ${t.floors.count(free, floor.units.length)}${withTour ? `, ${t.floors.tour}` : ''}`}
              onPointerEnter={(event) => event.pointerType !== 'touch' && mark()}
              onFocus={(event) => event.currentTarget.matches(':focus-visible') && mark()}
              onBlur={() => set({ hoverLevel: null })}
              onClick={() => openFloor(floor.level)}
            >
              <span className="storey__number">{floor.level}</span>
              <StoreyFace floor={floor} />
              <span className="storey__free">{compact ? free : withTour ? t.floors.tour : t.floors.short(free)}</span>
            </button>
          </li>
        );
      })}
      <li className="picker__ground" aria-hidden="true">
        {t.floors.ground}
      </li>
    </ol>
  );
}

export function StatusLegend({ note }: { note?: string }) {
  const { t } = useTexts();
  return (
    <ul className="legend">
      {(['available', 'reserved', 'sold'] as const).map((status) => (
        <li key={status}>
          <i className="window" data-status={status} />
          {t.status[status]}
        </li>
      ))}
      {note && <li className="note">{note}</li>}
    </ul>
  );
}
