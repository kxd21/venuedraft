/**
 * Match a site photo to the plan.
 *
 * Rebuilding a show from photos went wrong where positions were judged by eye:
 * the steps, subs and floor lights at the stage corners were moved five times
 * (Bentley Cesium, Dec 2026). Here the AI marks a few things it can find both
 * in the photo and on the plan (stage corners, a screen's corners, a column's
 * foot); from those this works out where the photographer stood, and then any
 * other point in the photo can be read back as feet on the plan.
 *
 * The frame is the AI's own: feet, x right and y DOWN from the room's top-left
 * corner, height up from the floor. Turns are clockwise with 0 facing the top
 * of the plan, as everywhere else. Photo points are pixels from the photo's
 * top-left corner. No Electron or renderer imports, so tests can run it alone.
 */

/** Every photo is measured as if its long side were this many pixels. */
export const PHOTO_LONG_SIDE = 1600;

/** A thing found both in the photo and on the plan. */
export interface PhotoMark {
  name?: string;
  /** Pixels from the photo's top-left. */
  px: number;
  py: number;
  xFt: number;
  yFt: number;
  heightFt: number;
}

export interface PhotoSolve {
  xFt: number;
  yFt: number;
  heightFt: number;
  turnDeg: number;
  tiltDeg: number;
  /** Clockwise lean of the phone. */
  rollDeg: number;
  /** Focal length in photo pixels. */
  focalPx: number;
}

export interface PhotoFit {
  camera: PhotoSolve;
  /** How far each mark lands from where it was marked, photo pixels. */
  errorsPx: number[];
  /** Root mean square of those, leaving out a suspect mark. */
  rmsPx: number;
  /**
   * A mark the others disagree with: leaving it out makes the rest fit far
   * better. Either it was misread, or the plan has that thing in the wrong place.
   */
  suspect: number | null;
}

type V3 = [number, number, number];

/** 35 mm-equivalent focal lengths are measured against this diagonal. */
const FULL_FRAME_DIAGONAL_MM = Math.hypot(36, 24);

export const lensToFocalPx = (lensMm: number, width: number, height: number): number =>
  (lensMm / FULL_FRAME_DIAGONAL_MM) * Math.hypot(width, height);

export const focalPxToLens = (focalPx: number, width: number, height: number): number =>
  (focalPx * FULL_FRAME_DIAGONAL_MM) / Math.hypot(width, height);

const RAD = Math.PI / 180;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** The camera's right, up and forward in plan feet (x right, y down the page, height up). */
function axes(turn: number, tilt: number, roll: number): { right: V3; up: V3; forward: V3 } {
  const [st, ct, sp, cp, sr, cr] = [Math.sin(turn), Math.cos(turn), Math.sin(tilt), Math.cos(tilt), Math.sin(roll), Math.cos(roll)];
  const forward: V3 = [st * cp, -ct * cp, sp];
  const r0: V3 = [ct, st, 0];
  const u0: V3 = [-st * sp, ct * sp, cp];
  // Leaning the phone clockwise turns its right side down.
  const right: V3 = [r0[0] * cr - u0[0] * sr, r0[1] * cr - u0[1] * sr, r0[2] * cr - u0[2] * sr];
  const up: V3 = [r0[0] * sr + u0[0] * cr, r0[1] * sr + u0[1] * cr, r0[2] * sr + u0[2] * cr];
  return { right, up, forward };
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** [x, y, height, turn, tilt, roll, ln focal]: angles in radians. */
type Params = number[];

const toParams = (c: PhotoSolve): Params => [c.xFt, c.yFt, c.heightFt, c.turnDeg * RAD, c.tiltDeg * RAD, c.rollDeg * RAD, Math.log(c.focalPx)];

/** Where a plan point lands in the photo, or null when it is behind the camera. */
export function projectPoint(
  camera: PhotoSolve,
  point: { xFt: number; yFt: number; heightFt: number },
  width: number,
  height: number,
): { px: number; py: number } | null {
  const p = toParams(camera);
  const a = axes(p[3]!, p[4]!, p[5]!);
  const d: V3 = [point.xFt - p[0]!, point.yFt - p[1]!, point.heightFt - p[2]!];
  const depth = dot(d, a.forward);
  if (depth < 0.1) return null;
  return {
    px: width / 2 + (camera.focalPx * dot(d, a.right)) / depth,
    py: height / 2 - (camera.focalPx * dot(d, a.up)) / depth,
  };
}

/** A line of sight, in plan feet: from the camera, through a photo point. */
export interface SightLine {
  from: [number, number, number];
  /** Unit length. */
  along: [number, number, number];
}

export function sightLine(camera: PhotoSolve, point: { px: number; py: number }, width: number, height: number): SightLine {
  const p = toParams(camera);
  const a = axes(p[3]!, p[4]!, p[5]!);
  const u = (point.px - width / 2) / camera.focalPx;
  const v = (height / 2 - point.py) / camera.focalPx;
  const ray = [0, 1, 2].map((i) => a.forward[i]! + a.right[i]! * u + a.up[i]! * v) as V3;
  const size = Math.sqrt(dot(ray, ray));
  return { from: [camera.xFt, camera.yFt, camera.heightFt], along: ray.map((n) => n / size) as V3 };
}

/** The same line seen in a mirror standing along x = `xFt`: for the twin on the other side of a symmetric show. */
export const mirrorSightLine = (line: SightLine, xFt: number): SightLine => ({
  from: [2 * xFt - line.from[0], line.from[1], line.from[2]],
  along: [-line.along[0], line.along[1], line.along[2]],
});

/**
 * Where lines of sight from two or more photos meet: the spot and height of
 * something hung, that one photo cannot give. `apartFt` is the most any line
 * misses it by, `angleDeg` the widest angle between two lines (near 0, the
 * depth is a guess). Null when the lines run side by side or meet behind a camera.
 */
export function meetSightLines(lines: SightLine[]): { xFt: number; yFt: number; heightFt: number; apartFt: number; angleDeg: number } | null {
  let widest = 0;
  for (const a of lines) for (const b of lines) widest = Math.max(widest, Math.acos(Math.min(1, Math.abs(dot(a.along, b.along)))));
  if (widest < 1 * RAD) return null;
  // Least squares: the sum of (I - d dᵀ) over the lines, solved by Cramer's rule.
  const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => lines.reduce((sum, l) => sum + (i === j ? 1 : 0) - l.along[i]! * l.along[j]!, 0)) as V3);
  const right = [0, 1, 2].map((i) => lines.reduce((sum, l) => sum + l.from[i]! - l.along[i]! * dot(l.along, l.from), 0)) as V3;
  const det = (r: V3[]) =>
    r[0]![0] * (r[1]![1] * r[2]![2] - r[1]![2] * r[2]![1]) - r[0]![1] * (r[1]![0] * r[2]![2] - r[1]![2] * r[2]![0]) + r[0]![2] * (r[1]![0] * r[2]![1] - r[1]![1] * r[2]![0]);
  const whole = det(m as V3[]);
  const at = [0, 1, 2].map((k) => det(m.map((row, i) => row.map((n, j) => (j === k ? right[i]! : n)) as V3)) / whole) as V3;
  let apartFt = 0;
  for (const l of lines) {
    const d = at.map((n, i) => n - l.from[i]!) as V3;
    const t = dot(d, l.along);
    if (t <= 0) return null;
    apartFt = Math.max(apartFt, Math.sqrt(Math.max(0, dot(d, d) - t * t)));
  }
  return { xFt: at[0], yFt: at[1], heightFt: at[2], apartFt, angleDeg: widest / RAD };
}

/**
 * How high a photo point is, when the thing's plan spot is known (the underside
 * of a screen, the top of a hang). `offPx` is how far the point sits from
 * straight above that spot: large means the spot is wrong. Null when the spot
 * is behind the camera.
 */
export function photoPointHeight(
  camera: PhotoSolve,
  point: { px: number; py: number; xFt: number; yFt: number },
  width: number,
  height: number,
): { heightFt: number; offPx: number } | null {
  const p = toParams(camera);
  const a = axes(p[3]!, p[4]!, p[5]!);
  const base: V3 = [point.xFt - camera.xFt, point.yFt - camera.yFt, -camera.heightFt];
  const u = (point.px - width / 2) / camera.focalPx;
  const v = (height / 2 - point.py) / camera.focalPx;
  // right·d = u (forward·d) and up·d = v (forward·d), with d = base + h ẑ: two lines in h.
  const m1 = a.right[2] - u * a.forward[2];
  const m2 = a.up[2] - v * a.forward[2];
  const c1 = u * dot(base, a.forward) - dot(base, a.right);
  const c2 = v * dot(base, a.forward) - dot(base, a.up);
  const heightFt = (m1 * c1 + m2 * c2) / (m1 * m1 + m2 * m2);
  const lands = projectPoint(camera, { ...point, heightFt }, width, height);
  return lands ? { heightFt, offPx: Math.hypot(lands.px - point.px, lands.py - point.py) } : null;
}

/**
 * The plan spot under a photo point, when the thing marked is at a known
 * height (the floor, a 2 ft deck). Null when the line of sight never meets
 * that height in front of the camera.
 */
export function photoPointToPlan(
  camera: PhotoSolve,
  point: { px: number; py: number; heightFt: number },
  width: number,
  height: number,
): { xFt: number; yFt: number; distanceFt: number; feetPerPixel: number } | null {
  const hit = (px: number, py: number) => {
    const p = toParams(camera);
    const a = axes(p[3]!, p[4]!, p[5]!);
    const u = (px - width / 2) / camera.focalPx;
    const v = (height / 2 - py) / camera.focalPx;
    const ray: V3 = [0, 1, 2].map((i) => a.forward[i]! + a.right[i]! * u + a.up[i]! * v) as V3;
    if (Math.abs(ray[2]) < 1e-6) return null;
    const t = (point.heightFt - camera.heightFt) / ray[2];
    if (t <= 0 || !Number.isFinite(t)) return null;
    return { xFt: camera.xFt + ray[0] * t, yFt: camera.yFt + ray[1] * t };
  };
  const at = hit(point.px, point.py);
  if (!at) return null;
  // How much a pixel is worth there, the worse of the two directions: far
  // points near the horizon move many feet per pixel and should not be trusted.
  let feetPerPixel = 0;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const next = hit(point.px + dx, point.py + dy);
    feetPerPixel = Math.max(feetPerPixel, next ? Math.hypot(next.xFt - at.xFt, next.yFt - at.yFt) : Infinity);
  }
  return { ...at, distanceFt: Math.hypot(at.xFt - camera.xFt, at.yFt - camera.yFt, point.heightFt - camera.heightFt), feetPerPixel };
}

interface Prior {
  /** ln focal length and how tightly it is held (in ln units). */
  focal: number;
  focalSigma: number;
  /** Photo pixels a mark is typically off by. */
  pixelSigma: number;
}

function residuals(p: Params, marks: PhotoMark[], width: number, height: number, prior: Prior): number[] {
  const a = axes(p[3]!, p[4]!, p[5]!);
  const f = Math.exp(p[6]!);
  const out: number[] = [];
  for (const m of marks) {
    const d: V3 = [m.xFt - p[0]!, m.yFt - p[1]!, m.heightFt - p[2]!];
    // A point behind the camera is held just in front, so the solver is pushed back.
    const depth = Math.max(0.2, dot(d, a.forward));
    out.push((width / 2 + (f * dot(d, a.right)) / depth - m.px) / prior.pixelSigma);
    out.push((height / 2 - (f * dot(d, a.up)) / depth - m.py) / prior.pixelSigma);
  }
  out.push((p[6]! - prior.focal) / prior.focalSigma);
  // People hold phones close to level, and stand (or ride a lift) above the floor.
  out.push(wrap(p[5]!) / (12 * RAD));
  out.push(Math.min(0, p[2]! - 0.5) * 20);
  return out;
}

const cost = (r: number[]): number => r.reduce((n, v) => n + v * v, 0);

/** Solves A x = b for a small symmetric system; null when it is singular. */
function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[best]![c]!)) best = r;
    if (Math.abs(m[best]![c]!) < 1e-14) return null;
    [m[c], m[best]] = [m[best]!, m[c]!];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = m[r]![c]! / m[c]![c]!;
      for (let j = c; j <= n; j++) m[r]![j]! -= k * m[c]![j]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Levenberg–Marquardt with a numeric Jacobian: seven unknowns, a handful of marks. */
function refine(start: Params, marks: PhotoMark[], width: number, height: number, prior: Prior, steps: number): { p: Params; cost: number } {
  let p = [...start];
  let r = residuals(p, marks, width, height, prior);
  let c = cost(r);
  let damp = 1e-2;
  const h = [1e-3, 1e-3, 1e-3, 1e-5, 1e-5, 1e-5, 1e-5];
  for (let k = 0; k < steps; k++) {
    const J = h.map((step, i) => {
      const q = [...p];
      q[i]! += step;
      return residuals(q, marks, width, height, prior).map((v, j) => (v - r[j]!) / step);
    });
    const JTJ = J.map((a) => J.map((b) => a.reduce((n, v, i) => n + v * b[i]!, 0)));
    const g = J.map((a) => -a.reduce((n, v, i) => n + v * r[i]!, 0));
    let moved = false;
    for (let tries = 0; tries < 8; tries++) {
      const A = JTJ.map((row, i) => row.map((v, j) => (i === j ? v * (1 + damp) + 1e-9 : v)));
      const dx = solveLinear(A, g);
      if (!dx) {
        damp *= 10;
        continue;
      }
      const q = p.map((v, i) => v + dx[i]!);
      const rq = residuals(q, marks, width, height, prior);
      const cq = cost(rq);
      if (cq < c) {
        const gain = (c - cq) / Math.max(c, 1e-12);
        p = q;
        r = rq;
        c = cq;
        damp = Math.max(1e-9, damp / 5);
        moved = gain > 1e-9;
        break;
      }
      damp *= 5;
    }
    if (!moved) break;
  }
  return { p, cost: c };
}

function solveOnce(marks: PhotoMark[], width: number, height: number, prior: Prior, from?: PhotoSolve): { p: Params; cost: number } {
  if (from) return refine(toParams(from), marks, width, height, prior, 60);
  const n = marks.length;
  const mid = [marks.reduce((s, m) => s + m.xFt, 0) / n, marks.reduce((s, m) => s + m.yFt, 0) / n, marks.reduce((s, m) => s + m.heightFt, 0) / n];
  const starts: Array<{ p: Params; cost: number }> = [];
  // Start all round the marks, near and far, standing and on a lift.
  for (let k = 0; k < 16; k++) {
    for (const reach of [15, 40, 90]) {
      for (const eye of [5.5, 22]) {
        const turn = (k * Math.PI) / 8;
        const p: Params = [mid[0]! - Math.sin(turn) * reach, mid[1]! + Math.cos(turn) * reach, eye, turn, Math.atan2(mid[2]! - eye, reach), 0, prior.focal];
        starts.push(refine(p, marks, width, height, prior, 12));
      }
    }
  }
  starts.sort((a, b) => a.cost - b.cost);
  return starts
    .slice(0, 6)
    .map((s) => refine(s.p, marks, width, height, prior, 120))
    .sort((a, b) => a.cost - b.cost)[0]!;
}

function toSolve(p: Params): PhotoSolve {
  // Tilt past straight up is the same view turned round; keep the plain reading.
  let [turn, tilt, roll] = [p[3]!, wrap(p[4]!), p[5]!];
  if (Math.abs(tilt) > Math.PI / 2) {
    turn += Math.PI;
    tilt = Math.sign(tilt) * Math.PI - tilt;
    roll += Math.PI;
  }
  return {
    xFt: p[0]!,
    yFt: p[1]!,
    heightFt: p[2]!,
    turnDeg: ((turn / RAD) % 360 + 360) % 360,
    tiltDeg: tilt / RAD,
    rollDeg: wrap(roll) / RAD,
    focalPx: Math.exp(p[6]!),
  };
}

function errorsOf(camera: PhotoSolve, marks: PhotoMark[], width: number, height: number): number[] {
  return marks.map((m) => {
    const q = projectPoint(camera, m, width, height);
    return q ? Math.hypot(q.px - m.px, q.py - m.py) : Infinity;
  });
}

const rms = (list: number[]): number => Math.sqrt(list.reduce((n, v) => n + v * v, 0) / Math.max(1, list.length));

/** Fewest marks that pin down a camera; six or more can also expose a bad one. */
export const MIN_MARKS = 4;

/**
 * Where the photographer stood. `lensMm` is the 35 mm-equivalent lens; when
 * it is known (from the photo itself) it is held close, otherwise a phone's
 * main lens is only a starting point.
 */
export function solvePhoto(marks: PhotoMark[], width: number, height: number, lens: { lensMm: number; known: boolean }): PhotoFit {
  if (marks.length < MIN_MARKS) throw new Error(`give at least ${MIN_MARKS} marks`);
  const spread = (key: 'px' | 'py') => Math.max(...marks.map((m) => m[key])) - Math.min(...marks.map((m) => m[key]));
  if (Math.hypot(spread('px'), spread('py')) < Math.hypot(width, height) * 0.08) {
    throw new Error('the marks are bunched together; pick things spread across the photo');
  }
  const prior: Prior = {
    focal: Math.log(lensToFocalPx(lens.lensMm, width, height)),
    focalSigma: lens.known ? 0.04 : 0.5,
    pixelSigma: Math.hypot(width, height) * 0.003,
  };
  const best = solveOnce(marks, width, height, prior);
  let camera = toSolve(best.p);
  let errorsPx = errorsOf(camera, marks, width, height);
  let rmsPx = rms(errorsPx);

  // Leave each mark out in turn. With enough marks, one wrong one stands out.
  let suspect: number | null = null;
  if (marks.length >= 6 && rmsPx > prior.pixelSigma * 1.5) {
    const left = marks.map((_, i) => {
      const rest = marks.filter((__, j) => j !== i);
      const fit = toSolve(solveOnce(rest, width, height, prior, camera).p);
      return { fit, e: rms(errorsOf(fit, rest, width, height)) };
    });
    const order = left.map(({ e, fit }, i) => ({ e, fit, i })).sort((a, b) => a.e - b.e);
    if (order[0]!.e < rmsPx * 0.5 && order[0]!.e < order[1]!.e * 0.6) {
      // Measure from the marks that agree; the odd one's error then says how far off it is.
      suspect = order[0]!.i;
      camera = order[0]!.fit;
      errorsPx = errorsOf(camera, marks, width, height);
      rmsPx = order[0]!.e;
    }
  }
  return { camera, errorsPx, rmsPx, suspect };
}
