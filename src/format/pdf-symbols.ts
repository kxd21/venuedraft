/**
 * Repeated blocks on a CAD drawing: the chairs, tables, speakers and lights a
 * Vectorworks, AutoCAD or Spotlight plan draws as copies of one symbol.
 *
 * A PDF has no symbols left in it, only lines, but every copy of a symbol is
 * the same outline moved and turned. Each outline gets a fingerprint that
 * does not change when it is moved or turned (vertex count, perimeter, area,
 * spread of its vertices), outlines that share a fingerprint are copies, and
 * each copy's turn comes from where its first vertex sits.
 *
 * This is what lets an assistant place 444 chairs at their true spots in one
 * call instead of reading them off a picture by eye.
 */

import type { PdfPath, PdfPoint } from './pdf-vectors.js';

export interface PdfBlockInstance {
  /** Centre of the copy's box, page points, y up. */
  x: number;
  y: number;
  /** Turn from the block's most common direction, degrees counter-clockwise on the page. */
  rotation: number;
}

export interface PdfBlock {
  /** "B1", "B2"... most copies first. */
  id: string;
  /** Long and short side of one copy, unturned, page points. */
  width: number;
  depth: number;
  instances: PdfBlockInstance[];
  /**
   * Which way the block's detail leans, as a page direction in degrees counter-
   * clockwise from +x (unturned copy). A chair's back carries most of its
   * curves, so a chair faces away from where its vertices bunch up. null when
   * the outline is balanced.
   */
  heavySideDeg: number | null;
  /** Vertex count of the outline that fingerprints it (for debugging). */
  vertices: number;
}

export interface FindBlocksOptions {
  /** Fewest copies that make a block (default 4). */
  minCount?: number;
  /** Smallest box side, points: drops arrowheads, hatching and text glyphs (default 6). */
  minSize?: number;
  /** Largest box side, points (default a quarter of the page's short side). */
  maxSize?: number;
  /** Only copies inside this outline (page points). */
  within?: PdfPoint[];
}

interface Outline {
  path: PdfPath;
  cx: number;
  cy: number;
  key: string;
}

const round = (v: number, step: number) => Math.round(v / step) * step;

function centroid(points: PdfPoint[]): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p.x;
    y += p.y;
  }
  return { x: x / points.length, y: y / points.length };
}

function insidePolygon(p: { x: number; y: number }, poly: PdfPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** A fingerprint that survives moving and turning: same shape, same key. */
function fingerprint(points: PdfPoint[], closed: boolean, curved: boolean): { key: string; cx: number; cy: number } | null {
  const n = points.length;
  if (n < 3) return null;
  const c = centroid(points);
  let perimeter = 0;
  let area = 0;
  let spread = 0;
  let far = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    if (i < n - 1 || closed) perimeter += Math.hypot(b.x - a.x, b.y - a.y);
    area += a.x * b.y - b.x * a.y;
    const r = Math.hypot(a.x - c.x, a.y - c.y);
    spread += r;
    far = Math.max(far, r);
  }
  area = Math.abs(area / 2);
  // Coarse enough for float noise after a turn, fine enough to tell a chair from its table.
  const scale = Math.max(far, 1);
  const step = scale * 0.01;
  return {
    key: [n, closed ? 'c' : 'o', curved ? '~' : '-', round(perimeter, step).toFixed(1), round(Math.sqrt(area), step).toFixed(1), round(spread / n, step).toFixed(1), round(far, step).toFixed(1)].join('|'),
    cx: c.x,
    cy: c.y,
  };
}

/**
 * A turned copy measures a hair off, and a hair is enough to round to the next
 * step: groups one step apart in every measure are one symbol.
 */
function mergeNearKeys(byKey: Map<string, Outline[]>): void {
  const parsed = [...byKey.keys()].map((key) => {
    const [n, closed, curved, ...sizes] = key.split('|');
    return { key, kind: `${n}|${closed}|${curved}`, sizes: sizes.map(Number) };
  });
  const byKind = new Map<string, typeof parsed>();
  for (const p of parsed) (byKind.get(p.kind) ?? byKind.set(p.kind, []).get(p.kind)!).push(p);
  for (const list of byKind.values()) {
    // The most copied outline takes in its neighbours, never a chain of them.
    list.sort((a, b) => byKey.get(b.key)!.length - byKey.get(a.key)!.length);
    const taken = new Set<string>();
    for (const main of list) {
      if (taken.has(main.key)) continue;
      const step = Math.max(main.sizes[3]!, 1) * 0.0101;
      for (const other of list) {
        if (other === main || taken.has(other.key) || byKey.get(other.key)!.length > byKey.get(main.key)!.length) continue;
        if (!main.sizes.every((v, i) => Math.abs(v - other.sizes[i]!) <= step + 0.1)) continue;
        byKey.get(main.key)!.push(...byKey.get(other.key)!);
        byKey.delete(other.key);
        taken.add(other.key);
      }
      taken.add(main.key);
    }
  }
}

/**
 * Which way a copy points, degrees: its long spread axis, with the end where
 * its vertices bunch picked by their skew. Copies of one outline share their
 * vertices, so this turns exactly with the copy, whatever order a CAD program
 * wrote the vertices in. null for an outline with no clear direction.
 */
function heading(points: PdfPoint[], cx: number, cy: number): number | null {
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    const x = p.x - cx;
    const y = p.y - cy;
    sxx += x * x;
    syy += y * y;
    sxy += x * y;
  }
  const spread = sxx + syy;
  if (spread <= 0) return null;
  let phi = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(phi);
  const uy = Math.sin(phi);
  let s1 = 0;
  let s2 = 0;
  for (const p of points) {
    const x = p.x - cx;
    const y = p.y - cy;
    const a = x * ux + y * uy;
    const b = -x * uy + y * ux;
    s1 += a * a * a;
    s2 += b * b * b;
  }
  const r3 = Math.pow(spread / points.length, 1.5) * points.length;
  const lean1 = s1 / r3;
  const lean2 = s2 / r3;
  if (Math.abs(lean1) >= 0.02) {
    if (lean1 < 0) phi += Math.PI;
  } else if (Math.abs(lean2) >= 0.02) {
    if (lean2 < 0) phi += Math.PI;
  } else {
    return null;
  }
  return (phi * 180) / Math.PI;
}

/**
 * Turn of a balanced outline (a table, a deck) from another copy of it: its
 * long axis has no front, so the turn is between -90 and 90. 0 when turning
 * the first copy that far does not land on this one better than leaving it.
 */
function axisTurn(copy: Outline, ref: Outline): number {
  const axis = longAxis(copy.path.points, copy.cx, copy.cy);
  const from = longAxis(ref.path.points, ref.cx, ref.cy);
  if (axis === null || from === null) return 0;
  const d = squared((((axis - from) % 180) + 180) % 180);
  const turn = d > 90 ? d - 180 : d;
  return turn !== 0 && misfit(copy, ref, turn) < misfit(copy, ref, 0) * 0.5 ? turn : 0;
}

/** How far the vertices of `ref`, turned about its centre, land from those of `copy`. */
function misfit(copy: Outline, ref: Outline, deg: number): number {
  const cos = Math.cos((deg * Math.PI) / 180);
  const sin = Math.sin((deg * Math.PI) / 180);
  const every = Math.ceil(ref.path.points.length / 40);
  let sum = 0;
  for (let i = 0; i < ref.path.points.length; i += every) {
    const p = ref.path.points[i]!;
    const x = copy.cx + (p.x - ref.cx) * cos - (p.y - ref.cy) * sin;
    const y = copy.cy + (p.x - ref.cx) * sin + (p.y - ref.cy) * cos;
    let nearest = Infinity;
    for (const q of copy.path.points) nearest = Math.min(nearest, Math.hypot(q.x - x, q.y - y));
    sum += nearest;
  }
  return sum;
}

function longAxis(points: PdfPoint[], cx: number, cy: number): number | null {
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - cx) ** 2;
    syy += (p.y - cy) ** 2;
    sxy += (p.x - cx) * (p.y - cy);
  }
  if (Math.hypot(sxx - syy, 2 * sxy) < 0.05 * (sxx + syy)) return null;
  return (0.5 * Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI;
}

const norm = (deg: number) => {
  let d = deg % 360;
  if (d <= -180) d += 360;
  if (d > 180) d -= 360;
  return d;
};

/** Rounded corners pull a table's heading a little off a quarter or half turn. */
const squared = (deg: number) => [90, 180, -90, -180].find((square) => Math.abs(deg - square) < 2.5) ?? deg;

/** Finds every symbol drawn four or more times, most copies first. */
export function findPdfBlocks(paths: PdfPath[], pageSize: { width: number; height: number }, options: FindBlocksOptions = {}): PdfBlock[] {
  const minCount = options.minCount ?? 4;
  const minSize = options.minSize ?? 6;
  const maxSize = options.maxSize ?? Math.min(pageSize.width, pageSize.height) / 4;

  // 1. Fingerprint every outline of a sensible size; a filled and a stroked
  //    copy of one outline at one spot count once.
  const outlines: Outline[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    const pts = path.points;
    if (pts.length < 3) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const big = Math.max(maxX - minX, maxY - minY);
    if (big < minSize || big > maxSize) continue;
    const f = fingerprint(pts, true, path.curved);
    if (!f) continue;
    if (options.within && !insidePolygon({ x: f.cx, y: f.cy }, options.within)) continue;
    const spot = `${f.key}@${Math.round(f.cx)},${Math.round(f.cy)}`;
    if (seen.has(spot)) continue;
    seen.add(spot);
    outlines.push({ path, key: f.key, cx: f.cx, cy: f.cy });
  }

  const byKey = new Map<string, Outline[]>();
  for (const o of outlines) {
    const list = byKey.get(o.key);
    if (list) list.push(o);
    else byKey.set(o.key, [o]);
  }
  mergeNearKeys(byKey);

  // 2. Each group of copies, measured in its own unturned frame.
  interface Group {
    outlines: Outline[];
    width: number;
    depth: number;
    reach: number;
    block: PdfBlock;
  }
  const groups: Group[] = [];
  for (const list of byKey.values()) {
    if (list.length < minCount) continue;
    const ref = list[0]!;
    const refPts = ref.path.points;
    const refAngle = heading(refPts, ref.cx, ref.cy);
    const turns = list.map((o) => {
      if (refAngle === null) return axisTurn(o, ref);
      const turn = squared(norm((heading(o.path.points, o.cx, o.cy) ?? refAngle) - refAngle));
      // Two symbols that only measure alike have no turn between them.
      return Math.abs(turn) < 1 || misfit(o, ref, turn) < misfit(o, ref, 0) ? turn : 0;
    });
    // The most common turn is "unturned".
    const tally = new Map<number, number>();
    for (const t of turns) tally.set(Math.round(t), (tally.get(Math.round(t)) ?? 0) + 1);
    const common = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const baseIdx = turns.findIndex((t) => Math.round(t) === common);
    const base = list[baseIdx]!;
    const baseTurn = turns[baseIdx]!;
    // Box of the unturned copy about its centroid.
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of base.path.points) {
      const x = p.x - base.cx;
      const y = p.y - base.cy;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const boxCx = (minX + maxX) / 2;
    const boxCy = (minY + maxY) / 2;
    const w = maxX - minX;
    const h = maxY - minY;
    // Detail bunches toward the side the centroid sits on.
    const lean = Math.hypot(boxCx, boxCy);
    const heavySideDeg = lean > Math.max(w, h) * 0.04 ? Math.round(norm((Math.atan2(-boxCy, -boxCx) * 180) / Math.PI)) : null;
    const instances = list.map((o, i) => {
      const turn = norm(turns[i]! - baseTurn);
      const r = (turn * Math.PI) / 180;
      return {
        x: o.cx + boxCx * Math.cos(r) - boxCy * Math.sin(r),
        y: o.cy + boxCx * Math.sin(r) + boxCy * Math.cos(r),
        rotation: Math.round(turn * 10) / 10,
      };
    });
    groups.push({
      outlines: list,
      width: Math.max(w, h),
      depth: Math.min(w, h),
      reach: Math.hypot(w, h) / 2,
      block: { id: '', width: w, depth: h, instances, heavySideDeg, vertices: refPts.length },
    });
  }

  // 3. A symbol drawn with several outlines (a chair's seat, back and arms)
  //    shows up as several groups at the same spots. Keep the biggest outline;
  //    a smaller group whose copies all sit inside its copies is part of it.
  groups.sort((a, b) => b.width * b.depth - a.width * a.depth);
  const kept: Group[] = [];
  const cell = 24;
  for (const g of groups) {
    let partOf = false;
    for (const k of kept) {
      if (g.reach > k.reach) continue;
      const near = new Map<string, PdfBlockInstance[]>();
      for (const i of k.block.instances) {
        const key = `${Math.floor(i.x / cell)},${Math.floor(i.y / cell)}`;
        const l = near.get(key);
        if (l) l.push(i);
        else near.set(key, [i]);
      }
      const inside = g.block.instances.filter((i) => {
        const cx = Math.floor(i.x / cell);
        const cy = Math.floor(i.y / cell);
        const span = Math.ceil(k.reach / cell);
        for (let dx = -span; dx <= span; dx++) {
          for (let dy = -span; dy <= span; dy++) {
            for (const j of near.get(`${cx + dx},${cy + dy}`) ?? []) {
              // In the copy's own box, not just near it: desk chairs stand beside their table.
              const r = (-j.rotation * Math.PI) / 180;
              const [x, y] = [i.x - j.x, i.y - j.y];
              if (
                Math.abs(x * Math.cos(r) - y * Math.sin(r)) <= k.block.width / 2 &&
                Math.abs(x * Math.sin(r) + y * Math.cos(r)) <= k.block.depth / 2
              )
                return true;
            }
          }
        }
        return false;
      }).length;
      if (inside >= g.block.instances.length * 0.9) {
        partOf = true;
        break;
      }
    }
    if (!partOf) kept.push(g);
  }

  const blocks = kept.map((g) => g.block).sort((a, b) => b.instances.length - a.instances.length || b.width * b.depth - a.width * a.depth);
  blocks.forEach((b, i) => (b.id = `B${i + 1}`));
  return blocks;
}

/** Standard drawing scales, as page points per real foot. */
export const COMMON_SCALES: Array<{ label: string; pointsPerFoot: number }> = [
  { label: '1/8" = 1\'', pointsPerFoot: 9 },
  { label: '3/16" = 1\'', pointsPerFoot: 13.5 },
  { label: '1/4" = 1\'', pointsPerFoot: 18 },
  { label: '3/8" = 1\'', pointsPerFoot: 27 },
  { label: '1/2" = 1\'', pointsPerFoot: 36 },
  { label: '1:100', pointsPerFoot: (72 / 25.4) * (304.8 / 100) },
  { label: '1:50', pointsPerFoot: (72 / 25.4) * (304.8 / 50) },
];

/**
 * Reads a scale the way people write one: 1/4" = 1', 1/4in=1ft, 1:48,
 * 3/16" = 1'-0". Returns page points per real foot, or null.
 */
export function parseScaleText(text: string): number | null {
  const s = text.replace(/[’′]/g, "'").replace(/[”″]/g, '"').trim();
  const ratio = s.match(/^1\s*:\s*(\d+(?:\.\d+)?)$/);
  if (ratio) {
    const n = Number(ratio[1]);
    return n > 0 ? (72 * 12) / n : null;
  }
  const m = s.match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*(?:"|in(?:ch(?:es)?)?)?\s*=\s*(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)?\s*(?:-?\s*0\s*"?)?$/i);
  if (!m) return null;
  const paperInches = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  const realFeet = Number(m[3]);
  if (!(paperInches > 0) || !(realFeet > 0)) return null;
  return (paperInches * 72) / realFeet;
}

/**
 * When a page says nothing about its scale, the most repeated block is
 * usually a chair. The standard scale that makes it chair-sized (16 to 24 in
 * across) is a good guess to offer.
 */
export function guessScaleFromChairs(blocks: PdfBlock[]): { label: string; pointsPerFoot: number; blockId: string; chairIn: number } | null {
  const top = blocks[0];
  if (!top || top.instances.length < 20) return null;
  const across = Math.min(top.width, top.depth);
  let best: { label: string; pointsPerFoot: number; blockId: string; chairIn: number } | null = null;
  for (const s of COMMON_SCALES) {
    const inches = (across / s.pointsPerFoot) * 12;
    const long = (Math.max(top.width, top.depth) / s.pointsPerFoot) * 12;
    if (inches < 14 || long > 30) continue;
    // Imperial scales first: 1/4" = 1' and 1:50 differ by only 4%, and a show
    // drawing that guesses is far more often a US one.
    const metric = s.label.startsWith('1:');
    if (metric && best) continue;
    if (!best || Math.abs(inches - 19) < Math.abs(best.chairIn - 19)) best = { label: s.label, pointsPerFoot: s.pointsPerFoot, blockId: top.id, chairIn: Math.round(inches) };
  }
  return best;
}
