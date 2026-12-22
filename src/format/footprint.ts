/**
 * Footprint math shared by the 3D view, the Front/Side views and show health,
 * kept free of three.js so the main window's bundle can use it.
 */

type P = [number, number];

export function convexHull(points: P[]): P[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

export interface Rect {
  cx: number;
  cy: number;
  angle: number;
  len: number;
  wid: number;
}

/** Smallest-area rectangle around the points: centre, size along `angle` and across it. */
export function minAreaRect(points: P[]): Rect {
  const hull = convexHull(points);
  if (hull.length < 3) {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, angle: 0, len: x1 - x0, wid: y1 - y0 };
  }
  let best = { area: Infinity, cx: 0, cy: 0, angle: 0, len: 0, wid: 0 };
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const p of hull) {
      const u = p[0] * c + p[1] * s;
      const v = -p[0] * s + p[1] * c;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    // Prefer square-to-the-plan rectangles when areas tie (most gear is).
    const tie = Math.abs(area - best.area) < best.area * 1e-6;
    const squarer = Math.abs(Math.sin(angle * 2)) < Math.abs(Math.sin(best.angle * 2));
    if (best.area === Infinity || area < best.area - best.area * 1e-6 || (tie && squarer)) {
      const um = (u0 + u1) / 2;
      const vm = (v0 + v1) / 2;
      best = { area, cx: um * c - vm * s, cy: um * s + vm * c, angle, len: u1 - u0, wid: v1 - v0 };
    }
  }
  return { cx: best.cx, cy: best.cy, angle: best.angle, len: best.len, wid: best.wid };
}

/**
 * A chair symbol's front, unturned, points up the plan (+y). Room Viewer's
 * own chairs (Levine, BofA) and VenueDraft's both follow it, so a chair's
 * front is its saved turn plus a quarter turn.
 */
export const CHAIR_FRONT_UNTURNED = Math.PI / 2;

/**
 * Where a chair faces, from its saved turn (plan radians), or null when there
 * is no turn or it disagrees with the outline: its rectangle has to have a
 * side within 8 degrees of that front.
 */
export function chairFrontFromTurn(turn: number | undefined, rectAngle: number): number | null {
  return frontFromTurn(turn, rectAngle, CHAIR_FRONT_UNTURNED);
}

/** The same for any item, given where its drawing faces unturned (drawn-front.ts). */
export function frontFromTurn(turn: number | undefined, rectAngle: number, unturned: number): number | null {
  if (turn == null || !Number.isFinite(turn)) return null;
  const front = turn + unturned;
  // Sides repeat every quarter turn; how far is the front from the nearest one?
  const q = Math.PI / 2;
  const off = (((front - rectAngle) % q) + q) % q;
  if (Math.min(off, q - off) > (8 * Math.PI) / 180) return null;
  return Math.atan2(Math.sin(front), Math.cos(front));
}


/** chairFrontFromTurn for a flat [x0, y0, x1, y1, …] outline. */
export function chairFrontFromOutline(turn: number | undefined, pts: number[]): number | null {
  if (turn == null || pts.length < 6) return null;
  const ps: P[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) ps.push([pts[i]!, pts[i + 1]!]);
  return chairFrontFromTurn(turn, minAreaRect(ps).angle);
}
