/**
 * Cable mode routing: where each patch cable is drawn on the plan.
 *
 * Cables are run the way a crew runs them: square to the room, around gear
 * and seating rather than through it, and along paths other cables already
 * take, so they bundle into a few tidy runs instead of a web of lines.
 *
 * The room is a grid of 2 ft cells. Each cable takes the cheapest path from
 * its source to its destination, where crossing gear or seating costs more,
 * every turn costs a little, and a cell an earlier cable already runs through
 * costs less. Longest cables are routed first, so the main runs form trunks
 * that shorter cables then join.
 */

export interface RouteBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RouteLine {
  fromId: number;
  toId: number;
  color: string;
}

/** Plan-unit corner points of one cable's path, source first. */
export type RoutePath = Array<{ x: number; y: number }>;

/** Routes are keyed by what decides them, so selecting a cable keeps them. */
export const routeKey = (line: RouteLine): string => `${line.fromId}>${line.toId}|${line.color}`;

const CELL_FT = 2;
/** Crossing gear or seating: allowed, but avoided when a way round exists. */
const BLOCKED_COST = 8;
const TURN_COST = 4;
/** A cell some other cable already uses: cheaper, so cables bundle. */
const SHARED_COST = 0.6;
/** Anything this big across is the room or a wall run, not an obstacle. */
const HUGE_FT = 60;

export function routePatchLines(
  lines: RouteLine[],
  bounds: Map<number, RouteBounds>,
  unitsPerFoot: number,
  /** Objects that are walls: cables never cross them, and stay inside them. */
  walls: ReadonlySet<number> = new Set(),
  /**
   * What crossing one cell of an object costs, by id, instead of the usual
   * (0 = not in the way, e.g. truss and lights overhead; seating costs more
   * than a stage, which cable can run under or along).
   */
  weights: ReadonlyMap<number, number> = new Map(),
): Map<string, RoutePath> {
  const out = new Map<string, RoutePath>();
  const cell = CELL_FT * unitsPerFoot;
  const centre = (id: number) => {
    const b = bounds.get(id);
    return b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : null;
  };
  const ends = lines
    .map((line) => ({ line, a: centre(line.fromId), b: centre(line.toId) }))
    .filter((e): e is { line: RouteLine; a: { x: number; y: number }; b: { x: number; y: number } } => !!e.a && !!e.b);
  if (!ends.length) return out;

  // Grid extent: every endpoint plus the gear around them, with a margin.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of bounds.values()) {
    if (b.maxX - b.minX > HUGE_FT * unitsPerFoot * 3) continue;
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  for (const { a, b } of ends) {
    minX = Math.min(minX, a.x, b.x);
    minY = Math.min(minY, a.y, b.y);
    maxX = Math.max(maxX, a.x, b.x);
    maxY = Math.max(maxY, a.y, b.y);
  }
  // Cables stay inside the room: when the walls hold every end, the grid
  // stops at them.
  let room: RouteBounds | null = null;
  for (const id of walls) {
    const b = bounds.get(id);
    if (!b) continue;
    room = room
      ? { minX: Math.min(room.minX, b.minX), minY: Math.min(room.minY, b.minY), maxX: Math.max(room.maxX, b.maxX), maxY: Math.max(room.maxY, b.maxY) }
      : { ...b };
  }
  const inside = (p: { x: number; y: number }) =>
    !!room && p.x >= room.minX && p.x <= room.maxX && p.y >= room.minY && p.y <= room.maxY;
  if (room && ends.every((e) => inside(e.a) && inside(e.b))) {
    minX = room.minX;
    minY = room.minY;
    maxX = room.maxX;
    maxY = room.maxY;
  } else {
    minX -= cell * 2;
    minY -= cell * 2;
  }
  const cols = Math.min(400, Math.ceil((maxX - minX) / cell) + 1);
  const rows = Math.min(400, Math.ceil((maxY - minY) / cell) + 1);
  const toCol = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor((x - minX) / cell)));
  const toRow = (y: number) => Math.max(0, Math.min(rows - 1, Math.floor((y - minY) / cell)));

  // Which objects cover each cell, so a cable's own two ends never block it.
  const covered: number[][] = Array.from({ length: cols * rows }, () => []);
  // Walls block crossing, not the strip of floor beside them: a cable can
  // still run along a wall. crossV[r*cols+c] blocks moving between rows r-1
  // and r in column c; crossH blocks moving between columns c-1 and c.
  const crossV = new Uint8Array(cols * (rows + 1));
  const crossH = new Uint8Array((cols + 1) * rows);
  const huge = HUGE_FT * unitsPerFoot;
  for (const [id, b] of bounds) {
    if (walls.has(id)) {
      // A straight wall run is a thin box. Angled and curved walls have fat
      // boxes and are left to the room's edge.
      const w = b.maxX - b.minX;
      const h = b.maxY - b.minY;
      if (Math.min(w, h) > cell) continue;
      if (w >= h) {
        const r = Math.round(((b.minY + b.maxY) / 2 - minY) / cell);
        if (r <= 0 || r >= rows) continue;
        for (let c = toCol(b.minX); c <= toCol(b.maxX); c++) crossV[r * cols + c] = 1;
      } else {
        const c = Math.round(((b.minX + b.maxX) / 2 - minX) / cell);
        if (c <= 0 || c >= cols) continue;
        for (let r = toRow(b.minY); r <= toRow(b.maxY); r++) crossH[r * (cols + 1) + c] = 1;
      }
      continue;
    }
    if (b.maxX - b.minX > huge && b.maxY - b.minY > huge) continue;
    if (weights.get(id) === 0) continue;
    for (let r = toRow(b.minY); r <= toRow(b.maxY); r++) {
      for (let c = toCol(b.minX); c <= toCol(b.maxX); c++) covered[r * cols + c]!.push(id);
    }
  }
  const used = new Uint8Array(cols * rows);

  const order = [...ends].sort(
    (p, q) => Math.abs(q.a.x - q.b.x) + Math.abs(q.a.y - q.b.y) - (Math.abs(p.a.x - p.b.x) + Math.abs(p.a.y - p.b.y)),
  );
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  for (const { line, a, b } of order) {
    const start = toRow(a.y) * cols + toCol(a.x);
    const goal = toRow(b.y) * cols + toCol(b.x);
    if (start === goal) {
      out.set(routeKey(line), [a, b]);
      continue;
    }
    const mine = new Set([line.fromId, line.toId]);
    const stepCost = (i: number) => {
      let extra = 0;
      for (const id of covered[i]!) if (!mine.has(id)) extra = Math.max(extra, weights.get(id) ?? BLOCKED_COST);
      return (used[i] ? SHARED_COST : 1) + extra;
    };
    // Dijkstra over (cell, heading); headings make turns cost something.
    const n = cols * rows * 4;
    const dist = new Float64Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    const heap = new MinHeap();
    for (let d = 0; d < 4; d++) {
      dist[start * 4 + d] = 0;
      heap.push(start * 4 + d, 0);
    }
    let found = -1;
    while (heap.size) {
      const [state, cost] = heap.pop();
      if (cost > dist[state]!) continue;
      const i = state >> 2;
      const d = state & 3;
      if (i === goal) {
        found = state;
        break;
      }
      const r = Math.floor(i / cols);
      const c = i - r * cols;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === (d + 2) % 4) continue;
        const nc = c + DX[nd]!;
        const nr = r + DY[nd]!;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const ni = nr * cols + nc;
        if (nd === 1 && crossV[nr * cols + nc]) continue;
        if (nd === 3 && crossV[r * cols + c]) continue;
        if (nd === 0 && crossH[r * (cols + 1) + nc]) continue;
        if (nd === 2 && crossH[r * (cols + 1) + c]) continue;
        const next = cost + stepCost(ni) + (nd === d ? 0 : TURN_COST);
        const ns = ni * 4 + nd;
        if (next < dist[ns]!) {
          dist[ns] = next;
          prev[ns] = state;
          heap.push(ns, next);
        }
      }
    }
    if (found < 0) {
      out.set(routeKey(line), [a, b]);
      continue;
    }
    const cells: number[] = [];
    for (let s = found; s >= 0; s = prev[s]!) {
      const i = s >> 2;
      if (cells[cells.length - 1] !== i) cells.push(i);
      if (i === start) break;
    }
    cells.reverse();
    for (const i of cells) used[i] = 1;
    // Corner points only, at cell centers; the ends sit on the gear itself.
    const mid = (i: number) => {
      const r = Math.floor(i / cols);
      const c = i - r * cols;
      return { x: minX + (c + 0.5) * cell, y: minY + (r + 0.5) * cell };
    };
    const pts: RoutePath = [];
    for (let k = 0; k < cells.length; k++) {
      const here = cells[k]!;
      if (k === 0 || k === cells.length - 1) {
        pts.push(mid(here));
        continue;
      }
      const before = cells[k - 1]!;
      const after = cells[k + 1]!;
      if (here - before !== after - here) pts.push(mid(here));
    }
    // Snap the first and last legs onto the gear's own center line.
    const first = pts[0]!;
    const second = pts[1];
    if (second) {
      if (Math.abs(second.y - first.y) < 1e-6) second.y = a.y;
      else second.x = a.x;
    }
    pts[0] = { ...a };
    const last = pts.length - 1;
    const beforeLast = pts[last - 1];
    if (beforeLast && last - 1 > 0) {
      if (Math.abs(beforeLast.y - pts[last]!.y) < 1e-6) beforeLast.y = b.y;
      else beforeLast.x = b.x;
    }
    pts[last] = { ...b };
    out.set(routeKey(line), pts);
  }
  return out;
}

class MinHeap {
  private keys: number[] = [];
  private costs: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, cost: number): void {
    const k = this.keys;
    const c = this.costs;
    k.push(key);
    c.push(cost);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p]! <= cost) break;
      k[i] = k[p]!;
      c[i] = c[p]!;
      i = p;
    }
    k[i] = key;
    c[i] = cost;
  }
  pop(): [number, number] {
    const k = this.keys;
    const c = this.costs;
    const top: [number, number] = [k[0]!, c[0]!];
    const lastK = k.pop()!;
    const lastC = c.pop()!;
    if (k.length) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= k.length) break;
        const r = l + 1;
        const m = r < k.length && c[r]! < c[l]! ? r : l;
        if (c[m]! >= lastC) break;
        k[i] = k[m]!;
        c[i] = c[m]!;
        i = m;
      }
      k[i] = lastK;
      c[i] = lastC;
    }
    return top;
  }
}
