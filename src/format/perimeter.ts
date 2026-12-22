/**
 * Even spacing around a room's walls: uplights, stanchions, pipe bases.
 *
 * Works in feet with y down, as the assistants do. The walls may be any shape
 * (curves come in as short pieces). Spots are spaced evenly along the line the
 * items stand on, then slid along it to clear doors and gear.
 */
export interface PerimeterWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Door openings, as fractions 0..1 from the first end. */
  gaps?: Array<[number, number]>;
}

export type Side = 'top' | 'right' | 'bottom' | 'left';
export const SIDES: readonly Side[] = ['top', 'right', 'bottom', 'left'];

type P = { x: number; y: number };

export interface PerimeterAsk {
  walls: PerimeterWall[];
  /** Footprints to stay out of. */
  obstacles: Array<{ id: number; name: string; corners: P[] }>;
  count?: number;
  spacingFt?: number;
  offsetFt: number;
  /** Half the item's own widest size. */
  radiusFt: number;
  /** Kept clear each side of a door. */
  doorClearFt: number;
  sides: readonly Side[];
}

export interface PerimeterSpot {
  xFt: number;
  yFt: number;
  /** Way into the room, clockwise with 0 at the top of the plan. */
  inwardDeg: number;
  side: Side;
  /** How far it was slid off its even spot, when it was. */
  movedFt?: number;
}

export interface PerimeterPlan {
  spots: PerimeterSpot[];
  spacingFt: number;
  lengthFt: number;
  /** Even spots with nothing clear nearby. */
  skipped: Array<{ xFt: number; yFt: number; why: string }>;
}

const STEP = 0.25;
const JOIN = 0.5;

function distToSegment(p: P, a: P, b: P): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function inside(p: P, poly: P[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i]!, poly[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function distToPolygon(p: P, poly: P[]): number {
  if (inside(p, poly)) return 0;
  return Math.min(...poly.map((a, i) => distToSegment(p, a, poly[(i + 1) % poly.length]!)));
}

const area = (poly: P[]): number => poly.reduce((sum, a, i) => sum + a.x * poly[(i + 1) % poly.length]!.y - poly[(i + 1) % poly.length]!.x * a.y, 0) / 2;

interface Edge {
  a: P;
  b: P;
  gaps: Array<[number, number]>;
}

/** The walls that close into the biggest room outline, in order. */
function outline(walls: PerimeterWall[]): Edge[] | null {
  const left = new Set(walls.filter((w) => Math.hypot(w.x2 - w.x1, w.y2 - w.y1) > 0.01));
  const near = (p: P, q: P) => Math.hypot(p.x - q.x, p.y - q.y) <= JOIN;
  let best: Edge[] | null = null;
  while (left.size) {
    const first: PerimeterWall = left.values().next().value!;
    left.delete(first);
    const loop: Edge[] = [{ a: { x: first.x1, y: first.y1 }, b: { x: first.x2, y: first.y2 }, gaps: first.gaps ?? [] }];
    for (;;) {
      const end = loop[loop.length - 1]!.b;
      if (loop.length > 2 && near(end, loop[0]!.a)) break;
      let next: Edge | null = null;
      for (const w of left) {
        const [a, b] = [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];
        if (near(a, end)) next = { a, b, gaps: w.gaps ?? [] };
        else if (near(b, end)) next = { a: b, b: a, gaps: (w.gaps ?? []).map(([s, t]): [number, number] => [1 - t, 1 - s]) };
        if (next) {
          left.delete(w);
          break;
        }
      }
      if (!next) break;
      loop.push(next);
    }
    if (loop.length < 3 || !near(loop[loop.length - 1]!.b, loop[0]!.a)) continue;
    if (!best || Math.abs(area(loop.map((e) => e.a))) > Math.abs(area(best.map((e) => e.a)))) best = loop;
  }
  return best;
}

export function planPerimeter(ask: PerimeterAsk): PerimeterPlan {
  const edges = outline(ask.walls);
  if (!edges) throw new Error('the walls do not close into a room; use place_along for each wall');
  const poly = edges.map((e) => e.a);
  // With y down, a positive area runs clockwise on screen: the room is on the right.
  const turn = area(poly) > 0 ? 1 : -1;

  type Station = P & { at: number; inward: P; side: Side; door: boolean };
  const line: Station[] = [];
  let at = 0;
  for (const { a, b, gaps } of edges) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
    const inward = { x: -uy * turn, y: ux * turn };
    const side: Side = Math.abs(inward.y) >= Math.abs(inward.x) ? (inward.y > 0 ? 'top' : 'bottom') : inward.x > 0 ? 'left' : 'right';
    if (!ask.sides.includes(side)) continue;
    const steps = Math.max(1, Math.ceil(length / STEP));
    const clear = ask.radiusFt + ask.doorClearFt;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = { x: a.x + (b.x - a.x) * t + inward.x * ask.offsetFt, y: a.y + (b.y - a.y) * t + inward.y * ask.offsetFt };
      // In a corner the next wall is nearer than the offset: not on the line.
      if (!inside(p, poly) || edges.some((e) => distToSegment(p, e.a, e.b) < ask.offsetFt - 0.02)) continue;
      const last = line[line.length - 1];
      const hop = last ? Math.hypot(p.x - last.x, p.y - last.y) : 0;
      if (last && hop < 0.01) continue;
      // A jump past a wall that was left out is not part of the line.
      at += last && hop > 2 * ask.offsetFt + 1 ? 0 : hop;
      const door = gaps.some(([s, e]) => t * length > s * length - clear && t * length < e * length + clear);
      line.push({ ...p, at, inward, side, door });
    }
  }
  if (line.length < 2) throw new Error('there is no room for items that far from the walls; give a smaller offsetFt');
  const lengthFt = at;
  const count = ask.count ?? Math.max(1, Math.floor(lengthFt / ask.spacingFt! + 1e-6));
  const spacingFt = lengthFt / count;
  if (spacingFt < 2 * ask.radiusFt) throw new Error(`${count} do not fit: the walls leave ${Math.round(spacingFt * 10) / 10} ft each`);

  const blocked = (s: Station): string | null => {
    if (s.door) return 'a door';
    const hit = ask.obstacles.find((o) => distToPolygon(s, o.corners) < ask.radiusFt + 0.1);
    return hit ? hit.name : null;
  };
  const spots: Array<PerimeterSpot & P> = [];
  const skipped: PerimeterPlan['skipped'] = [];
  const round = (n: number) => Math.round(n * 100) / 100;
  for (let k = 0; k < count; k++) {
    const want = (k + 0.5) * spacingFt;
    const reach = spacingFt * 0.45;
    const nearby = line.filter((s) => Math.abs(s.at - want) <= reach + STEP).sort((p, q) => Math.abs(p.at - want) - Math.abs(q.at - want));
    const ideal = nearby[0];
    if (!ideal) continue;
    const pick = nearby.find((s) => !blocked(s) && !spots.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 2 * ask.radiusFt + 0.1));
    if (!pick) {
      skipped.push({ xFt: round(ideal.x), yFt: round(ideal.y), why: blocked(ideal) ?? 'too close to the next one' });
      continue;
    }
    const moved = Math.abs(pick.at - want);
    spots.push({
      x: pick.x,
      y: pick.y,
      xFt: round(pick.x),
      yFt: round(pick.y),
      inwardDeg: round(((Math.atan2(pick.inward.x, -pick.inward.y) * 180) / Math.PI + 360) % 360),
      side: pick.side,
      ...(moved > 0.5 ? { movedFt: Math.round(moved * 10) / 10 } : {}),
    });
  }
  return { spots: spots.map(({ x: _x, y: _y, ...spot }) => spot), spacingFt: round(spacingFt), lengthFt: round(lengthFt), skipped };
}
