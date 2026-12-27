// A small geometric alphabet drawn as strokes. The same outlines make the metal letters
// on the entrance gate and the wordmark in the interface.

export type Point = readonly [number, number];
export type Stroke = readonly Point[];

interface Glyph {
  width: number;
  strokes: readonly Stroke[];
}

/** Points on an ellipse, angles in degrees, counter-clockwise from the right. */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, steps = 14): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as const;
  });

// Cap height is 1, the baseline is 0.
const GLYPHS: Record<string, Glyph> = {
  A: { width: 0.86, strokes: [[[0, 0], [0.43, 1], [0.86, 0]]] },
  B: { width: 0.6, strokes: [[[0, 0], [0, 1], ...arc(0.3, 0.76, 0.26, 0.24, 90, -90), [0, 0.52]], [[0.3, 0.52], ...arc(0.32, 0.26, 0.28, 0.26, 90, -90), [0, 0]]] },
  C: { width: 0.86, strokes: [arc(0.5, 0.5, 0.5, 0.5, 46, 314, 24)] },
  D: { width: 0.8, strokes: [[[0, 0], [0, 1], ...arc(0.3, 0.5, 0.5, 0.5, 90, -90, 20), [0, 0]]] },
  E: { width: 0.54, strokes: [[[0.54, 1], [0, 1], [0, 0], [0.54, 0]], [[0, 0.51], [0.48, 0.51]]] },
  F: { width: 0.52, strokes: [[[0.52, 1], [0, 1], [0, 0]], [[0, 0.5], [0.46, 0.5]]] },
  G: { width: 0.94, strokes: [[...arc(0.5, 0.5, 0.5, 0.5, 46, 360, 26), [0.56, 0.5]]] },
  H: { width: 0.72, strokes: [[[0, 0], [0, 1]], [[0.72, 0], [0.72, 1]], [[0, 0.51], [0.72, 0.51]]] },
  I: { width: 0, strokes: [[[0, 0], [0, 1]]] },
  J: { width: 0.4, strokes: [[[0.4, 1], ...arc(0.18, 0.22, 0.22, 0.22, 0, -150, 10)]] },
  K: { width: 0.66, strokes: [[[0, 0], [0, 1]], [[0.62, 1], [0.02, 0.42]], [[0.2, 0.59], [0.66, 0]]] },
  L: { width: 0.5, strokes: [[[0, 1], [0, 0], [0.5, 0]]] },
  M: { width: 0.88, strokes: [[[0, 0], [0.08, 1], [0.44, 0.22], [0.8, 1], [0.88, 0]]] },
  N: { width: 0.72, strokes: [[[0, 0], [0, 1], [0.72, 0], [0.72, 1]]] },
  O: { width: 1, strokes: [arc(0.5, 0.5, 0.5, 0.5, 0, 360, 32)] },
  P: { width: 0.58, strokes: [[[0, 0], [0, 1], ...arc(0.3, 0.73, 0.28, 0.27, 90, -90), [0, 0.46]]] },
  Q: { width: 1, strokes: [arc(0.5, 0.5, 0.5, 0.5, 0, 360, 32), [[0.62, 0.3], [0.96, -0.04]]] },
  R: { width: 0.6, strokes: [[[0, 0], [0, 1], ...arc(0.3, 0.73, 0.28, 0.27, 90, -90), [0, 0.46]], [[0.28, 0.46], [0.6, 0]]] },
  S: { width: 0.56, strokes: [[...arc(0.28, 0.75, 0.26, 0.25, 40, 270, 14), ...arc(0.28, 0.25, 0.28, 0.25, 90, -140, 14)]] },
  T: { width: 0.7, strokes: [[[0, 1], [0.7, 1]], [[0.35, 1], [0.35, 0]]] },
  U: { width: 0.7, strokes: [[[0, 1], ...arc(0.35, 0.35, 0.35, 0.35, 180, 360, 16), [0.7, 1]]] },
  V: { width: 0.8, strokes: [[[0, 1], [0.4, 0], [0.8, 1]]] },
  W: { width: 1.16, strokes: [[[0, 1], [0.3, 0], [0.58, 0.8], [0.86, 0], [1.16, 1]]] },
  X: { width: 0.74, strokes: [[[0, 0], [0.74, 1]], [[0, 1], [0.74, 0]]] },
  Y: { width: 0.76, strokes: [[[0, 1], [0.38, 0.46], [0.76, 1]], [[0.38, 0.46], [0.38, 0]]] },
  Z: { width: 0.66, strokes: [[[0, 1], [0.66, 1], [0, 0], [0.66, 0]]] },
};

/** Accented capitals share the plain outline. */
const plain = (char: string): string => char.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace('ı', 'I').toUpperCase();

export interface Lettering {
  width: number;
  strokes: Stroke[];
}

/** Sets a line of capitals, height 1, starting at x = 0. */
export function lettering(text: string, spacing = 0.26, wordSpace = 0.62): Lettering {
  const strokes: Stroke[] = [];
  let x = 0;
  let first = true;
  for (const char of text) {
    if (char === ' ') {
      x += wordSpace;
      continue;
    }
    const glyph = GLYPHS[plain(char)];
    if (!glyph) continue;
    if (!first) x += spacing;
    first = false;
    for (const stroke of glyph.strokes) strokes.push(stroke.map(([px, py]) => [px + x, py] as const));
    x += glyph.width;
  }
  return { width: x, strokes };
}

/** Four chevrons folded into a diamond, centred on the origin with radius 1. */
export const MARK: readonly Stroke[] = [0, 90, 180, 270].flatMap((turn) => {
  const a = (turn * Math.PI) / 180;
  const spin = ([x, y]: Point): Point => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  return [
    [[-0.36, 0.64], [0, 1], [0.36, 0.64]].map((p) => spin(p as unknown as Point)),
    [[-0.27, 0.27], [0, 0.54], [0.27, 0.27]].map((p) => spin(p as unknown as Point)),
  ];
});

/** SVG path data with y pointing down and a cap height of `size`. */
export function toPath(strokes: readonly Stroke[], size = 1, offset: Point = [0, 0]): string {
  const f = (n: number) => Number(n.toFixed(2));
  return strokes
    .map((stroke) => {
      const [first, ...rest] = stroke;
      const last = stroke[stroke.length - 1];
      const closed = stroke.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6;
      const point = ([x, y]: Point) => `${f(x * size + offset[0])} ${f((1 - y) * size + offset[1])}`;
      return `M${point(first)}${rest.map((p) => `L${point(p)}`).join('')}${closed ? 'Z' : ''}`;
    })
    .join('');
}

/**
 * Outline of a stroke, for extrusion. Corners are mitred; sharp ones, and ends that stand on
 * the base line or reach the cap line, are cut level, so that all letters are equally tall.
 */
export function outline(stroke: Stroke, weight: number): Point[] {
  const half = weight / 2;
  const left: Point[] = [];
  const right: Point[] = [];
  // Two arcs that meet share a point.
  const points = stroke.filter(([x, y], i) => i === 0 || Math.hypot(x - stroke[i - 1][0], y - stroke[i - 1][1]) > 1e-6);
  const normal = (a: Point, b: Point): Point => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const end = points.length - 1;
  const closed = Math.hypot(points[0][0] - points[end][0], points[0][1] - points[end][1]) < 1e-6;
  points.forEach((p, i) => {
    const before = points[i - 1] ?? (closed ? points[end - 1] : null);
    const after = points[i + 1] ?? (closed ? points[1] : null);
    const n0 = before ? normal(before, p) : normal(p, after!);
    const n1 = after ? normal(p, after) : n0;
    const m: Point = [n0[0] + n1[0], n0[1] + n1[1]];
    const l = Math.hypot(...m) || 1;
    const unit: Point = [m[0] / l, m[1] / l];
    const share = unit[0] * n0[0] + unit[1] * n0[1];
    const mitre = (side: number): Point => [p[0] + (unit[0] * half * side) / share, p[1] + (unit[1] * half * side) / share];
    /** Where one edge of the stroke crosses the level line above or below this point. */
    const level = p[1] > 0.5 ? p[1] + half : p[1] - half;
    const cut = (n: Point, side: number): Point => {
      const [x, y] = [p[0] + n[0] * half * side, p[1] + n[1] * half * side];
      return [x - ((level - y) * n[1]) / n[0], level];
    };
    if (!(before && after) && Math.abs(n0[0]) > 0.3 && (Math.abs(p[1]) < 1e-6 || Math.abs(p[1] - 1) < 1e-6)) {
      left.push(cut(n0, 1));
      right.push(cut(n0, -1));
    } else if (share < 0.46) {
      const outer = n0[0] * n1[1] - n0[1] * n1[0] > 0 ? -1 : 1;
      (outer > 0 ? left : right).push(cut(n0, outer), cut(n1, outer));
      (outer > 0 ? right : left).push(mitre(-outer));
    } else {
      left.push(mitre(1));
      right.push(mitre(-1));
    }
  });
  return [...left, ...right.reverse()];
}
