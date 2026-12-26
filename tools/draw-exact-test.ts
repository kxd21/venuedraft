/**
 * Drawing to an exact size.
 *
 * The grid spacing that was picked is the one used, a typed size lands where it
 * says, a turned rectangle stays a rectangle, a drawn line takes a length and a
 * look, and a door goes into its wall. Results are read back after a save.
 *
 *   npx tsx tools/draw-exact-test.ts
 */

import { createBlankPlan } from '../src/format/blank.js';
import { indexDocument, ownRectangle, resizeNode, rotateNode, setLineLook } from '../src/format/edit.js';
import { placeGear } from '../src/format/place.js';
import { UNITS_PER_FOOT, walk, type RVNode } from '../src/format/rv.js';
import { seatInWall } from '../src/format/wall-seat.js';
import { nearestWallSnap } from '../src/format/wall-snap.js';
import { shapeWord } from '../src/format/shape-word.js';
import { Session } from '../src/main/session.js';
import { drawShape, openPlanModel, resolvePlanRoom } from '../src/main/plan-model.js';
import { editSnapStep, snapPlanPoint } from '../src/renderer/src/snap.js';
import { typedSpanEnd } from '../src/renderer/src/typed-span.js';

const F = UNITS_PER_FOOT;
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
const near = (a: number | undefined, b: number, by = 0.5): boolean => a !== undefined && Math.abs(a - b) <= by;
const NONE = { shift: false, alt: false };

async function blank(): Promise<Session> {
  const made = createBlankPlan({ room: { width: 60 * F, depth: 40 * F } });
  if (!made.ok || !made.file) throw new Error(made.reason);
  const s = new Session('/tmp/draw-exact.rv4', made.file);
  await openPlanModel('/tmp/draw-exact.rv4', s.loaded.document, 'imperial');
  return s;
}
const reopen = (s: Session): Session => {
  s.refresh();
  return new Session('/tmp/draw-exact.rv4', s.file());
};
/** The last object of a class that is not one of the room's walls. */
const only = (s: Session, cls: string): RVNode => {
  const walls = new Set([...walk(s.loaded.document)].filter((n) => n.cls === 'RVWalls').flatMap((n) => n.children));
  return [...walk(s.loaded.document)].filter((n) => n.cls === cls && !walls.has(n)).at(-1)!;
};

async function main(): Promise<void> {
  console.log('\ngrid spacing');
  for (const step of [10, 30, 60, F, 5 * F]) {
    const p = snapPlanPoint({ x: 12.4 * F, y: -7.7 * F }, step, 'imperial', NONE);
    check(`a ${step / 10} in grid is used as picked`, p.x % step === 0 && p.y % step === 0, p);
  }
  check('Shift is still finer than the grid', editSnapStep(5 * F, 'imperial', { shift: true, alt: false }) === 1);
  check('Alt is still free', editSnapStep(5 * F, 'imperial', { shift: false, alt: true }) === 0);
  check('with the grid off sizes stay whole inches', editSnapStep(0, 'imperial', NONE) === 10);

  console.log('\ntyped sizes');
  const from = { x: 100, y: 100 };
  const line = typedSpanEnd('line', from, { x: 100, y: 500 }, { first: 12 * F });
  check('a typed length runs the way the pointer points', near(line?.x, 100) && near(line?.y, 100 + 12 * F), line);
  const angled = typedSpanEnd('line', from, null, { first: 10 * F, second: 90 });
  check('a typed angle of 90 runs up the sheet', near(angled?.x, 100) && near(angled?.y, 100 + 10 * F), angled);
  const box = typedSpanEnd('rect', from, { x: -300, y: 900 }, { first: 20 * F, second: 8 * F });
  check('a typed box opens toward the pointer', box?.x === 100 - 20 * F && box?.y === 100 + 8 * F, box);
  const half = typedSpanEnd('rect', from, { x: 100 + 5 * F, y: 100 - 3 * F }, { first: 20 * F });
  check('a side left empty keeps the pointer\'s', half?.x === 100 + 20 * F && half?.y === 100 - 3 * F, half);
  check('nonsense draws nothing', typedSpanEnd('rect', from, { x: 5, y: 5 }, { first: null, second: 10 }) === null);

  console.log('\na turned rectangle');
  {
    const s = await blank();
    drawShape(s, 'rect', 0, 0, 20 * F, 8 * F);
    const rect = only(s, 'RVSegmentRect');
    rotateNode(s.loaded.document, rect, (30 * Math.PI) / 180);
    const own = ownRectangle(rect);
    check('reads its own size, not its box', near(own?.width, 20 * F) && near(own?.height, 8 * F), own);
    resizeNode(s.loaded.document, rect, 1.5, 1);
    const back = only(reopen(s), 'RVSegmentRect');
    const after = ownRectangle(back);
    check('made half as wide again it is still a rectangle', near(after?.width, 30 * F) && near(after?.height, 8 * F), after);
    check('and still turned 30 degrees', near((after?.angleRadians ?? 0) * (180 / Math.PI), 30, 0.05), after);
  }
  {
    const s = await blank();
    drawShape(s, 'rect', 0, 0, 20 * F, 8 * F);
    const rect = only(s, 'RVSegmentRect');
    resizeNode(s.loaded.document, rect, 1, 2);
    const after = ownRectangle(rect);
    check('one square to the sheet resizes as before', near(after?.width, 20 * F) && near(after?.height, 16 * F), after);
  }

  console.log('\na drawn ellipse');
  {
    const s = await blank();
    drawShape(s, 'ellipse', 0, 0, 20 * F, 8 * F);
    const node = only(s, 'RVSegmentPoly');
    rotateNode(s.loaded.document, node, 0.5);
    const again = reopen(s);
    const word = (session: Session) => session.scene.primitives.filter((p) => p.cls === 'RVSegmentPoly').map((p) => shapeWord(p.cls, p));
    check('is called an ellipse, turned and saved too', word(again).join() === 'Ellipse', word(again));
  }

  console.log('\na drawn line');
  {
    const s = await blank();
    drawShape(s, 'line', 0, 0, 10 * F, 0);
    const node = only(s, 'RVSegmentLine');
    check('takes a length and an angle', setLineLook(s.loaded.document, node, { length: 24 * F, angleDegrees: 45 }).ok);
    check('takes a weight and a dash', setLineLook(s.loaded.document, node, { weight: 20, dash: 1 }).ok);
    check('refuses a length of zero', !setLineLook(s.loaded.document, node, { length: 0 }).ok);
    const back = only(reopen(s), 'RVSegmentLine');
    const [a, b] = back.points;
    check('its first end stays put', near(a!.x, 0) && near(a!.y, 0), a);
    check('and all of it is in the saved file', near(Math.hypot(b!.x, b!.y), 24 * F) && near(b!.x, b!.y) && back.pen?.width === 20 && back.pen?.style === 1, { b, pen: back.pen });
  }

  console.log('\na door in its wall');
  for (const [name, y, x] of [
    ['Door - Single (In) Left Swing', 40 * F, 20 * F],
    ['Door - Single (Out) Right Swing', 40 * F, 20 * F],
    ['Door - Double (Out)', 12 * F, 60 * F],
    ["Opening 6' x 6\"", 0, 30 * F],
  ] as const) {
    const s = await blank();
    const { room } = resolvePlanRoom(s.loaded.document);
    const xs = room!.walls.map((w) => w.start.x);
    const ys = room!.walls.map((w) => w.start.y);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    const middle = { x: x0 + 30 * F, y: y0 + 20 * F };
    const snap = nearestWallSnap(room!.walls, x0 + x, y0 + y)!;
    const placed = placeGear(s.loaded.document, s.index, name, snap.x, snap.y);
    const node = indexDocument(s.loaded.document).byId.get(placed.created![0]!)!;
    seatInWall(s.loaded.document, node, name, snap, middle);
    const back = reopen(s);
    const prims = back.scene.primitives.filter((p) => p.owner === name);
    const n = { x: Math.sign(Math.round(middle.x - snap.x)) * (x === 60 * F ? 1 : 0), y: Math.sign(middle.y - snap.y) * (x === 60 * F ? 0 : 1) };
    const depth = (pts: number[]): number[] =>
      pts.flatMap((_, i) => (i % 2 ? [] : [(pts[i]! - snap.x) * n.x + (pts[i + 1]! - snap.y) * n.y]));
    const jamb = prims.find((p) => p.paperInk);
    const j = jamb ? depth(jamb.pts) : [];
    check(`${name}: the gap is on the wall line`, j.length > 0 && near(Math.min(...j) + Math.max(...j), 0, 2), j);
    const all = prims.flatMap((p) => (p.paperInk ? [] : depth(p.pts)));
    const leaf = Math.abs(Math.min(...all)) > Math.max(...all) ? 'out' : 'in';
    if (/\(/.test(name)) check(`${name}: the leaf opens ${/Out/.test(name) ? 'out of' : 'into'} the room`, leaf === (/Out/.test(name) ? 'out' : 'in'), all);
  }
  {
    const s = await blank();
    const placed = placeGear(s.loaded.document, s.index, 'Door - Single (In) Left Swing', 0, 0, { width: 3 * F, height: 3 * F });
    const node = indexDocument(s.loaded.document).byId.get(placed.created![0]!)!;
    const own = ownRectangle(node);
    check('a 3 ft door measures about 3 ft', near(own?.width, 3 * F, 30) && near(own?.height, 3 * F, 40), own);
  }

  console.log(`\n${passed}/${passed + failed} passed`);
  if (failed) process.exit(1);
}

void main();
