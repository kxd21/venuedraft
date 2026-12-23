/**
 * Cable mode routing: runs stay square, go round walls and gear, and bundle.
 *
 *   npx tsx tools/patch-routes-test.ts
 */
import { routeKey, routePatchLines, type RouteBounds } from '../src/format/patch-routes.js';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${!ok && detail ? ` — ${detail}` : ''}`);
}
const U = 120;
const box = (x: number, y: number, w: number, h: number): RouteBounds => ({ minX: x * U, minY: y * U, maxX: (x + w) * U, maxY: (y + h) * U });

// A 60 x 40 ft room: four wall lines, a rack at the left, two monitors at the
// right, and a wide block of seating between them with an aisle at the top.
const bounds = new Map<number, RouteBounds>([
  [1, box(0, 0, 60, 0)],
  [2, box(0, 40, 60, 0)],
  [3, box(0, 0, 0, 40)],
  [4, box(60, 0, 0, 40)],
  [10, box(4, 20, 2, 2)],
  [11, box(52, 18, 2, 2)],
  [12, box(52, 24, 2, 2)],
  [20, box(20, 8, 20, 30)],
]);
const walls = new Set([1, 2, 3, 4]);
const a = { fromId: 10, toId: 11, color: '#2f6fd0' };
const b = { fromId: 10, toId: 12, color: '#e08a00' };
const routes = routePatchLines([a, b], bounds, U, walls);
const pa = routes.get(routeKey(a))!;
const pb = routes.get(routeKey(b))!;

check('both cables routed', !!pa && !!pb);
const square = (p: typeof pa) => p.every((q, i) => i === 0 || Math.abs(q.x - p[i - 1]!.x) < 1e-6 || Math.abs(q.y - p[i - 1]!.y) < 1e-6);
check('runs are square to the room', square(pa) && square(pb), JSON.stringify(pa));
check('runs start and end on the gear', pa[0]!.x === 5 * U && pa[pa.length - 1]!.x === 53 * U);
const inSeats = (p: typeof pa) =>
  p.some((q, i) => {
    if (!i) return false;
    const r = p[i - 1]!;
    // A leg that crosses the seating block's middle.
    const midX = (q.x + r.x) / 2;
    const midY = (q.y + r.y) / 2;
    return midX > 22 * U && midX < 38 * U && midY > 10 * U && midY < 36 * U;
  });
check('runs go round the seating, not through it', !inSeats(pa) && !inSeats(pb), JSON.stringify(pa.map((q) => [q.x / U, q.y / U])));
const insideRoom = (p: typeof pa) => p.every((q) => q.x >= 0 && q.x <= 60 * U && q.y >= 0 && q.y <= 40 * U);
check('runs stay inside the walls', insideRoom(pa) && insideRoom(pb));
const legsY = (p: typeof pa) => new Set(p.slice(1).filter((q, i) => Math.abs(q.y - p[i]!.y) < 1e-6).map((q) => Math.round(q.y)));
const shared = [...legsY(pa)].some((y) => legsY(pb).has(y));
check('cables heading the same way share a run', shared);

// An inner wall with a gap at the far end: the cable goes through the gap,
// and can still run along the wall's side.
const room2 = new Map<number, RouteBounds>([
  [1, box(0, 0, 60, 0)],
  [2, box(0, 40, 60, 0)],
  [3, box(0, 0, 0, 40)],
  [4, box(60, 0, 0, 40)],
  [5, box(30, 0, 0, 34)],
  [10, box(10, 10, 2, 2)],
  [11, box(48, 10, 2, 2)],
]);
const c = { fromId: 10, toId: 11, color: '#13968a' };
const pc = routePatchLines([c], room2, U, new Set([1, 2, 3, 4, 5])).get(routeKey(c))!;
const crossesAt = pc.find((q, i) => i > 0 && (pc[i - 1]!.x - 30 * U) * (q.x - 30 * U) < 0 && Math.abs(q.y - pc[i - 1]!.y) < 1e-6);
check('inner walls are crossed only at a gap', !!crossesAt && crossesAt.y > 34 * U, JSON.stringify(pc.map((q) => [q.x / U, q.y / U])));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
