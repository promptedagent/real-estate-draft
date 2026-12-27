import { FACE, type V2, type V3 } from '../geometry/MeshBuilder.ts';
import { bottle, vessel } from './decor.ts';
import { F, type Kit } from './kit.ts';
import { CEILING } from './shell.ts';

// Bathroom: brown-grey stone around the shower, veined white marble opposite.

const X1 = 2.05;
const Z0 = -13.6;
const Z1 = -10.97;
const H = CEILING.bath;

function tiles(k: Kit): void {
  const e = 0.012;
  const UP: V3 = [0, 1, 0];
  const dark = k.use('stoneDark', { ...F.plain, rough: 0.28 });
  dark.rect([e, 0, Z1], [0, 0, Z0 - Z1], [0, H, 0]);
  dark.rect([0, 0, Z0 + e], [0.97, 0, 0], [0, H, 0]);
  const white = k.use('stoneWhite', { ...F.plain, rough: 0.14 });
  white.rect([0.97, 0, Z0 + e], [X1 - 0.97, 0, 0], [0, H, 0]);
  white.rect([X1 - e, 0, Z0], [0, 0, Z1 - Z0], [0, H, 0]);
  // Wall with the door, seen from inside: x runs from right to left.
  const outline: V2[] = [[-X1, 0], [-1.82, 0], [-1.82, 2.1], [-1.02, 2.1], [-1.02, 0], [0, 0], [0, H], [-X1, H]];
  white.polygon(outline, [], [0, 0, Z1 - e], [-1, 0, 0], UP);
  // White cornice.
  const c = k.use('solid', F.trim);
  const s = 0.07;
  const y = H - s;
  c.rect([e, y, Z1], [0, 0, Z0 - Z1], [s, s, 0]);
  c.rect([X1 - e, y, Z0], [0, 0, Z1 - Z0], [-s, s, 0]);
  c.rect([0, y, Z0 + e], [X1, 0, 0], [0, s, s]);
  c.rect([X1, y, Z1 - e], [-X1, 0, 0], [0, s, -s]);
}

function shower(k: Kit): void {
  const f = k.use('solid', F.black);
  const [x1, z1] = [0.95, -12.65];
  const a = Z0 + 0.012;
  const h = 2.02;
  const t = 0.022;
  // Two glazed sides; the door is the one that faces the room.
  f.box(x1 - t, 0, a, x1, h, a + t);
  f.box(x1 - t, 0, z1 - t, x1, h, z1);
  f.box(x1 - t, 0, a + t, x1, t, z1 - t);
  f.box(x1 - t, h - t, a + t, x1, h, z1 - t);
  k.use('glass', F.glass).rect([x1 - t / 2, t, z1 - t], [0, 0, a - z1 + 2 * t], [0, h - 2 * t, 0]);
  f.box(0.012, 0, z1 - t, 0.012 + t, h, z1);
  f.box(0.034, 0, z1 - t, x1 - t, t, z1);
  f.box(0.034, h - t, z1 - t, x1 - t, h, z1);
  f.box(0.47, t, z1 - t, 0.47 + t, h - t, z1);
  k.use('glass', F.glass).rect([0.034, t, z1 - t / 2], [0.436, 0, 0], [0, h - 2 * t, 0]);
  k.use('glass', F.glass).rect([0.492, t, z1 - t / 2], [x1 - t - 0.492, 0, 0], [0, h - 2 * t, 0]);
  f.box(0.52, 0.95, z1, 0.535, 1.25, z1 + 0.035);
  // Linear drain.
  k.use('solid', F.steel).box(0.2, 0.001, -13.56, 0.75, 0.004, -13.5, { skip: FACE.ny });
  // Chrome set on the party wall.
  const c = k.use('solid', F.chrome);
  c.tube([[0.07, 1, -13.12], [0.07, 2.12, -13.12], [0.1, 2.17, -13.12], [0.36, 2.17, -13.12]], 0.0105, 12);
  c.cylinder(0.36, -13.12, 2.135, 2.15, 0.115, 0.115, 32, { bottom: true });
  c.box(0.012, 1.02, -13.27, 0.085, 1.075, -12.97);
  for (const z of [-13.28, -12.96]) k.tilt(0.06, 1.047, z, 90, () => c.cylinder(0, 0, -0.015, 0.015, 0.024, 0.024, 20, { bottom: true }));
  k.use('solid', F.greyPanel).tube([[0.07, 1.02, -13.05], [0.1, 0.72, -13], [0.12, 0.82, -12.96], [0.1, 1.45, -12.97]], 0.0065, 8);
  k.use('solid', F.chrome);
  k.tilt(0.1, 1.45, -12.97, 25, () => c.roundedBox(0, 0.08, 0.012, 0.075, 0.17, 0.024, 0.012, { corner: 3 }));
  c.box(0.012, 1.44, -12.985, 0.09, 1.47, -12.955);
  // Shelf in the corner.
  k.use('solid', F.black).box(0.012, 1.16, Z0 + 0.012, 0.3, 1.172, Z0 + 0.13);
  for (const [x, r, h, look] of [[0.07, 0.03, 0.2, F.amber], [0.145, 0.028, 0.18, F.ceramic], [0.225, 0.033, 0.13, F.charcoal]] as const) {
    k.frame.at(x, 1.172, Z0 + 0.07, 0, () => bottle(k, look, r, h));
  }
}

function toilet(k: Kit): void {
  k.at(0.012, 0, -11.99, 90, () => {
    // The bowl narrows towards the wall below the seat.
    const e = 2.6;
    k.loft(
      k.use('solid', F.ceramic),
      [
        { y: 0.12, rx: 0.1, rz: 0.13, z: 0.17, e },
        { y: 0.16, rx: 0.13, rz: 0.17, z: 0.2, e },
        { y: 0.27, rx: 0.165, rz: 0.24, z: 0.255, e },
        { y: 0.37, rx: 0.178, rz: 0.262, z: 0.268, e },
        { y: 0.385, rx: 0.178, rz: 0.262, z: 0.268, e },
      ],
      { seg: 36, rows: 3 },
    );
    k.loft(
      k.use('solid', F.plastic),
      [
        { y: 0.388, rx: 0.176, rz: 0.258, z: 0.27, e },
        { y: 0.395, rx: 0.182, rz: 0.264, z: 0.27, e },
        { y: 0.418, rx: 0.182, rz: 0.264, z: 0.27, e },
        { y: 0.428, rx: 0.168, rz: 0.25, z: 0.27, e },
      ],
      { seg: 36, rows: 2 },
    );
    k.use('solid', F.black).box(-0.125, 0.92, 0, 0.125, 1.09, 0.012, { skip: FACE.nz });
    for (const [x, r] of [[-0.045, 0.045], [0.06, 0.03]]) k.tilt(x, 1.005, 0.012, 90, () => k.use('solid', F.chrome).cylinder(0, 0, 0, 0.005, r, r, 28));
    // Paper holder.
    k.frame.at(0.36, 0.68, 0, 0, () => {
      k.use('solid', F.chrome).tube([[0, 0, 0], [0, 0, 0.065], [0.13, 0, 0.065]], 0.006, 8);
      k.roll(0.065, 0, 0.065, 90, () => k.use('solid', F.trim).cylinder(0, 0, -0.05, 0.05, 0.05, 0.05, 24, { bottom: true }));
    });
  });
}

function vanity(k: Kit): void {
  const [x0, x1] = [1.12, 2.036];
  const back = Z0 + 0.012;
  const b = k.use('solid', F.black);
  b.box(x0, 0.5, back, x1, 0.82, back + 0.45, { skip: FACE.nz });
  const mid = (x0 + x1) / 2;
  for (const [a, c] of [[x0, mid], [mid, x1]]) b.box(a + 0.003, 0.503, back + 0.45, c - 0.003, 0.806, back + 0.468, { skip: FACE.nz });
  k.use('stoneBlack', { ...F.plain, rough: 0.2 }).box(x0 - 0.006, 0.82, back, x1, 0.845, back + 0.48, { skip: FACE.nz | FACE.px });

  // Vessel basin: outer shell, inner shell and the rim between them.
  k.frame.at(mid, 0.845, back + 0.25, 0, () => {
    const c = k.use('solid', F.ceramic);
    k.loft(
      c,
      [
        { y: 0, rx: 0.13, rz: 0.09, e: 2.4 },
        { y: 0.02, rx: 0.165, rz: 0.12, e: 2.5 },
        { y: 0.08, rx: 0.205, rz: 0.155, e: 2.6 },
        { y: 0.125, rx: 0.215, rz: 0.165, e: 2.6 },
      ],
      { seg: 40, rows: 3, top: false },
    );
    k.loft(
      c,
      [
        { y: 0.025, rx: 0.11, rz: 0.075, e: 2.4 },
        { y: 0.04, rx: 0.15, rz: 0.11, e: 2.5 },
        { y: 0.09, rx: 0.195, rz: 0.146, e: 2.6 },
        { y: 0.125, rx: 0.207, rz: 0.157, e: 2.6 },
      ],
      { seg: 40, rows: 3, top: false, inside: true },
    );
    k.loft(c, [{ y: 0.125, rx: 0.215, rz: 0.165, e: 2.6 }, { y: 0.1255, rx: 0.207, rz: 0.157, e: 2.6 }], { seg: 40, rows: 1, top: false, bottom: false });
    k.use('solid', F.chrome).disc(0, 0.0275, 0, 0.022, 18);
  });
  const tap = k.use('solid', F.chrome);
  tap.cylinder(mid - 0.29, back + 0.12, 0.845, 1.09, 0.02, 0.019, 20);
  tap.tube([[mid - 0.29, 1.075, back + 0.12], [mid - 0.17, 1.085, back + 0.18], [mid - 0.13, 1.06, back + 0.2]], 0.0105, 10);
  tap.tube([[mid - 0.29, 1.09, back + 0.12], [mid - 0.29, 1.115, back + 0.12], [mid - 0.33, 1.13, back + 0.1]], 0.007, 8);

  k.frame.at(x0 + 0.085, 0.845, back + 0.33, 0, () => bottle(k, F.amber, 0.031, 0.17));
  k.frame.at(x0 + 0.085, 0.845, back + 0.2, 0, () => {
    vessel(k, F.ceramic, 0.034, 0.095, 0.9);
    for (const [x, z, look] of [[0.018, 0.006, F.sage], [-0.016, -0.01, F.trim]] as const) k.use('solid', look).tube([[x * 0.4, 0.012, z * 0.4], [x, 0.18, z]], 0.0035, 6);
  });

  // Folded towels.
  k.at(x1 - 0.14, 0.845, back + 0.2, -8, () => {
    for (let i = 0; i < 2; i++) k.use('fabric', F.cushionGrey).roundedBox(0, 0.026 + i * 0.05, 0, 0.17, 0.048, 0.26, 0.02, { corner: 2, puff: [0, 0.004, 0] });
  });

  // Backlit mirror.
  const [y0, y1] = [1.14, 1.98];
  const z = back + 0.04;
  k.use('solid', F.black).box(x0, y0, back + 0.022, x1, y1, z - 0.002, { skip: FACE.nz | FACE.pz });
  k.mirror(4, F.mirrorClear, [x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0]);
  const g = 0.02;
  const w = 0.014;
  const day = { day: 0.25, look: F.neutral };
  k.strip([x0 - g, y0, back + 0.004], [0, 0, w], [0, y1 - y0, 0], 0.5, day);
  k.strip([x0, y1 + g, back + 0.004 + w], [x1 - x0, 0, 0], [0, 0, -w], 0.5, day);
  k.strip([x0, y0 - g, back + 0.004], [x1 - x0, 0, 0], [0, 0, w], 0.5, day);
}

/** Black ladder with a towel on the marble side. */
function towelRail(k: Kit): void {
  k.at(X1 - 0.012, 0, -12.3, -90, () => {
    const b = k.use('solid', F.black);
    const w = 0.24;
    for (const x of [-w, w]) b.tube([[x, 0.72, 0.055], [x, 1.62, 0.055]], 0.012, 10);
    for (let i = 0; i < 8; i++) b.tube([[-w, 0.78 + i * 0.112, 0.055], [w, 0.78 + i * 0.112, 0.055]], 0.0075, 8);
    for (const x of [-w, w]) for (const y of [0.8, 1.54]) b.tube([[x, y, 0], [x, y, 0.055]], 0.008, 8);
    const t = k.use('fabric', F.cream);
    t.roundedBox(0, 1.25, 0.085, 0.36, 0.56, 0.024, 0.01, { corner: 2, mid: 4, puff: [0, 0, 0.004] });
    t.roundedBox(0, 1.545, 0.062, 0.36, 0.03, 0.07, 0.014, { corner: 3 });
  });
}

export function bath(k: Kit): void {
  tiles(k);
  shower(k);
  toilet(k);
  vanity(k);
  towelRail(k);
  k.use('fabric', F.cream).roundedBox(0.62, 0.012, -12.3, 0.72, 0.022, 0.46, 0.01, { corner: 2, mid: 6, puff: [0, 0.003, 0], skip: FACE.ny });
}
