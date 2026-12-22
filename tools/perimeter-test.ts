/** Even spacing around a room: `npx tsx tools/perimeter-test.ts` */
import { planPerimeter, SIDES, type PerimeterAsk, type PerimeterWall } from '../src/format/perimeter.js';

let passed = 0;
let total = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  total++;
  if (ok) passed++;
  else console.log(`  FAIL  ${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
const near = (a: number, b: number, by = 0.3) => Math.abs(a - b) <= by;

/** Walls around a list of corners, drawn in no helpful order or direction. */
const around = (corners: Array<[number, number]>, gaps: Record<number, Array<[number, number]>> = {}): PerimeterWall[] => {
  const walls = corners.map(([x1, y1], i): PerimeterWall => {
    const [x2, y2] = corners[(i + 1) % corners.length]!;
    return i % 2 ? { x1: x2, y1: y2, x2: x1, y2: y1, gaps: (gaps[i] ?? []).map(([a, b]) => [1 - b, 1 - a]) } : { x1, y1, x2, y2, gaps: gaps[i] };
  });
  return [...walls.filter((_, i) => i % 2), ...walls.filter((_, i) => !(i % 2))];
};
const base: Omit<PerimeterAsk, 'walls'> = { obstacles: [], offsetFt: 1.5, radiusFt: 0.5, doorClearFt: 1, sides: SIDES };
const room = around([[0, 0], [103, 0], [103, 53], [0, 53]]);
const box = (id: number, x1: number, y1: number, x2: number, y2: number) => ({ id, name: `box ${id}`, corners: [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }] });

{
  const plan = planPerimeter({ ...base, walls: room, count: 30 });
  check('as many as asked for', plan.spots.length === 30 && !plan.skipped.length, plan.spots.length);
  check('100 x 50 line shared by 30', near(plan.spacingFt, 10, 0.05), plan.spacingFt);
  check('every one stands off its wall', plan.spots.every((s) => near(Math.min(s.xFt, 103 - s.xFt, s.yFt, 53 - s.yFt), 1.5, 0.02)));
  const facing = { top: 180, right: 270, bottom: 0, left: 90 };
  check('each one faces into the room', plan.spots.every((s) => near(s.inwardDeg, facing[s.side], 0.1)), plan.spots.find((s) => !near(s.inwardDeg, facing[s.side], 0.1)));
  check('long walls get twice the short ones', (['top', 'bottom'] as const).every((side) => plan.spots.filter((s) => s.side === side).length === 10));
  const top = plan.spots.filter((s) => s.side === 'top').map((s) => s.xFt).sort((a, b) => a - b);
  check('evenly apart', top.every((x, i) => !i || near(x - top[i - 1]!, 10, 0.3)), top);
}
{
  const plan = planPerimeter({ ...base, walls: room, spacingFt: 10, sides: ['left', 'right'] });
  check('only the walls asked for', plan.spots.length === 10 && plan.spots.every((s) => s.side === 'left' || s.side === 'right'), plan.spots);
}
{
  // A 6 ft door right where the middle one of five would stand.
  const walls = around([[0, 0], [103, 0], [103, 53], [0, 53]], { 0: [[48.5 / 103, 54.5 / 103]] });
  const plan = planPerimeter({ ...base, walls, count: 5, sides: ['top'] });
  check('slid clear of a door', plan.spots.length === 5 && plan.spots.every((s) => s.xFt <= 47.1 || s.xFt >= 55.9), plan.spots);
  check('and says so', plan.spots.filter((s) => s.movedFt).length === 1);
}
{
  const plan = planPerimeter({ ...base, walls: room, count: 5, sides: ['top'], obstacles: [box(1, 49, 0, 54, 4), box(2, 10, 1, 30, 2)] });
  check('slid clear of gear', plan.spots.every((s) => !(s.xFt > 48.4 && s.xFt < 54.6) && !(s.xFt > 9.4 && s.xFt < 30.6)), plan.spots);
  const full = planPerimeter({ ...base, walls: room, count: 10, sides: ['top'], obstacles: [box(3, 0, 0, 40, 4)] });
  check('no room: left out, with the reason', full.spots.length + full.skipped.length === 10 && full.skipped.length >= 3 && full.skipped.every((s) => s.why === 'box 3'), full.skipped);
  check('never two in one place', full.spots.every((a, i) => full.spots.every((b, j) => i === j || Math.hypot(a.xFt - b.xFt, a.yFt - b.yFt) >= 1)));
}
{
  // An L: the inside corner sticks into the room.
  const plan = planPerimeter({ ...base, walls: around([[0, 0], [60, 0], [60, 30], [30, 30], [30, 60], [0, 60]]), count: 24 });
  check('an L-shaped room', plan.spots.length === 24 && plan.spots.every((s) => s.xFt < 28.6 || s.yFt < 28.6), plan.spots);
}
{
  const circle = Array.from({ length: 48 }, (_, i): [number, number] => [50 + 40 * Math.cos((i * Math.PI) / 24), 50 + 40 * Math.sin((i * Math.PI) / 24)]);
  const plan = planPerimeter({ ...base, walls: around(circle), count: 12 });
  check('a round room', plan.spots.length === 12 && plan.spots.every((s) => near(Math.hypot(s.xFt - 50, s.yFt - 50), 38.5, 0.2)), plan.spots);
}
{
  // A shed inside the room is not the room.
  const plan = planPerimeter({ ...base, walls: [...around([[40, 20], [50, 20], [50, 30], [40, 30]]), ...room], count: 8 });
  check('the biggest outline is the room', plan.spots.every((s) => s.xFt < 5 || s.xFt > 98 || s.yFt < 5 || s.yFt > 48), plan.spots);
}
for (const [name, ask] of [
  ['open walls', { ...base, walls: room.slice(0, 3), count: 4 }],
  ['too many to fit', { ...base, walls: room, count: 400 }],
  ['an offset past the middle', { ...base, walls: room, count: 4, offsetFt: 30 }],
] as const) {
  let said = '';
  try {
    planPerimeter(ask);
  } catch (e) {
    said = (e as Error).message;
  }
  check(`${name}: refused in words`, said.length > 10, said);
}

console.log(`${passed}/${total} checks passed`);
if (passed !== total) process.exit(1);
