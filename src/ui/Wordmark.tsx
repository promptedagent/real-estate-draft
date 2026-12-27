import { lettering, MARK, toPath } from '../brand/lettering.ts';
import { project } from '../config/index.ts';

const word = lettering(project.brand.wordmark, 0.3);
const SIZE = 100;
const PAD = 5;
/** One path per letter, so the intro can bring them in one after another. */
const letters = word.strokes.map((stroke) => toPath([stroke], SIZE, [PAD, PAD]));

export function Wordmark({ className, weight = 7 }: { className?: string; weight?: number }) {
  return (
    <svg className={className} viewBox={`0 0 ${(word.width * SIZE + PAD * 2).toFixed(1)} ${SIZE + PAD * 2}`} fill="none" stroke="currentColor" strokeWidth={weight} strokeLinejoin="miter" strokeLinecap="butt" aria-hidden="true">
      {letters.map((d, i) => (
        <path key={i} d={d} style={{ '--i': i } as React.CSSProperties} />
      ))}
    </svg>
  );
}

const mark = toPath(MARK.map((stroke) => stroke.map(([x, y]) => [x, 1 - y] as const)), 44, [50, 50]);

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="6" aria-hidden="true">
      <path d={mark} />
    </svg>
  );
}
