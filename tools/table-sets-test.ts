/**
 * A table and its chairs act as one: what the plan holds after each edit.
 *
 *   npx tsx tools/table-sets-test.ts
 */
import { arrangeMoves } from '../src/format/arrange.js';
import { arrayGrid } from '../src/format/array-grid.js';
import { createBlankPlan } from '../src/format/blank.js';
import { UNITS_PER_INCH } from '../src/format/constants.js';
import { duplicateNode, indexDocument, measureNode, moveNode, nodeCentre, rotateNode } from '../src/format/edit.js';
import { loadBuffer } from '../src/format/index.js';
import { placeGear } from '../src/format/place.js';
import { isTableNode, stampTableGrid } from '../src/format/table-ops.js';
import {
  arrangeUnits,
  chairOwners,
  chairsOfTables,
  completeTableSets,
  middleOf,
  mirrorNode,
  ownRectangle,
  resizeAnchored,
  turnInPlace,
} from '../src/format/table-sets.js';

const F = 120;
let checks = 0;
let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  checks++;
  if (!ok) {
    failures++;
    console.error(`  FAIL  ${name}${detail === undefined ? '' : ` (${JSON.stringify(detail)})`}`);
  }
};
const near = (a: number, b: number, by = 2) => Math.abs(a - b) <= by;
const NONE = new Map<number, number[]>();

function plan(columns = 2, seats = 8, spacing = 10) {
  const blank = createBlankPlan({ room: { width: 80 * F, depth: 60 * F } });
  if (!blank.ok || !blank.file) throw new Error(blank.reason || 'blank failed');
  const doc = loadBuffer(blank.file, 'sets.rv4').document;
  const stamp = stampTableGrid(doc, indexDocument(doc), {
    x: 0, y: 0, columns, rows: 1, spacingX: spacing * F, spacingY: 10 * F,
    table: '60" Round', chair: 'Chair', seats,
    tableSize: { width: 60 * UNITS_PER_INCH, height: 60 * UNITS_PER_INCH },
    chairSize: { width: 20 * UNITS_PER_INCH, height: 20 * UNITS_PER_INCH },
  });
  if (!stamp.ok) throw new Error(stamp.reason);
  return { doc, tables: stamp.tableIds!, chairs: stamp.chairIdsByTable! };
}
const by = (doc: ReturnType<typeof plan>['doc']) => indexDocument(doc).byId;
const sorted = (ids: Iterable<number>) => [...ids].sort((a, b) => a - b);

{
  // Turn each in place: the chairs go round with their table, and face it still.
  const { doc, tables, chairs } = plan();
  const ids = by(doc);
  const table = ids.get(tables[0]!)!;
  const seats = chairs[0]!.map((id) => ids.get(id)!);
  const at = { ...nodeCentre(table)! };
  const before = seats.map((c) => ({ ...nodeCentre(c)! }));
  const other = { ...nodeCentre(ids.get(chairs[1]![0]!)!)! };
  check('turns', turnInPlace(doc, table, Math.PI / 2, seats).ok);
  const mid = nodeCentre(table)!;
  check('the table stays on its spot', near(mid.x, at.x) && near(mid.y, at.y), { at, mid });
  check('every chair went a quarter round it', seats.every((c, i) => {
    const now = nodeCentre(c)!;
    return near(now.x, at.x - (before[i]!.y - at.y), 4) && near(now.y, at.y + (before[i]!.x - at.x), 4);
  }));
  const still = nodeCentre(ids.get(chairs[1]![0]!)!)!;
  check('the next table kept its chairs', still.x === other.x && still.y === other.y);
}

{
  const { doc, tables, chairs } = plan();
  const ids = by(doc);
  check('a table brings exactly its own chairs', String(sorted(chairsOfTables(ids, NONE, [tables[0]!]))) === String(sorted(chairs[0]!)));

  // A box across both tables that caught one table and a few stray chairs.
  const caught = [tables[0]!, chairs[0]![0]!, chairs[1]![0]!, chairs[1]![1]!];
  const window = completeTableSets(ids, NONE, caught, false);
  check('a box round one table takes that whole set only', String(sorted(window)) === String(sorted([tables[0]!, ...chairs[0]!])));
  const crossing = completeTableSets(ids, NONE, caught, true);
  check('a crossing box takes both whole sets', crossing.length === 18, crossing.length);
  const seats = [chairs[0]![0]!, chairs[0]![1]!];
  check('a box over two chairs of one table still picks two chairs', String(completeTableSets(ids, NONE, seats, false)) === String(seats));
}

{
  // Align top of two tables at different heights: chairs keep their places.
  const { doc, tables, chairs } = plan();
  for (const id of [tables[1]!, ...chairs[1]!]) moveNode(doc, by(doc).get(id)!, 0, 4 * F);
  const ids = by(doc);
  const gapBefore = nodeCentre(ids.get(chairs[1]![2]!)!)!.y - nodeCentre(ids.get(tables[1]!)!)!.y;
  const box = (id: number) => {
    const at = nodeCentre(ids.get(id)!)!;
    const m = measureNode(ids.get(id)!);
    return { minX: at.x - m.width / 2, maxX: at.x + m.width / 2, minY: at.y - m.height / 2, maxY: at.y + m.height / 2 };
  };
  for (const picked of [tables, [...tables, ...chairs.flat()]]) {
    const units = arrangeUnits(ids, NONE, picked, box);
    check('two tables are two things to align, chairs selected or not', units.length === 2 && units.every((u) => u.members.length === 9), units.map((u) => u.members.length));
    check('a set is measured by its table', near(units[0]!.bounds.maxX - units[0]!.bounds.minX, 60 * UNITS_PER_INCH));
  }
  const units = arrangeUnits(ids, NONE, tables, box);
  for (const move of arrangeMoves(units, 'align-middle'))
    for (const id of units.find((u) => u.id === move.id)!.members) moveNode(doc, ids.get(id)!, move.dx, move.dy);
  const [a, b] = tables.map((id) => nodeCentre(ids.get(id)!)!);
  check('aligned tables are level', near(a!.y, b!.y));
  check('and the chairs came along', near(nodeCentre(ids.get(chairs[1]![2]!)!)!.y - b!.y, gapBefore));
}

{
  // A copy one foot off its original keeps its own chairs.
  const { doc, tables, chairs } = plan(1);
  const copies: number[] = [];
  for (const id of [tables[0]!, ...chairs[0]!]) {
    const index = indexDocument(doc);
    copies.push(duplicateNode(doc, index, index.byId.get(id)!, F, F).created![0]!);
  }
  const owners = chairOwners(by(doc), NONE);
  check('chairs of a copy put down on its original belong to the copy', copies.slice(1).every((id) => owners.get(id) === copies[0]), copies.slice(1).map((id) => owners.get(id)));
  check('and the original keeps all of its own', chairs[0]!.every((id) => owners.get(id) === tables[0]));
}

{
  // A table stretched until its ring meets the next one's: every chair keeps its own table.
  for (const [spacing, width, height] of [[10, 9, 5], [9, 8, 5], [8.5, 7, 5], [10, 5, 9], [10, 8, 8]] as const) {
    for (const seats of [8, 10]) {
      const { doc, tables, chairs } = plan(3, seats, spacing);
      const ids = by(doc);
      const middle = ids.get(tables[1]!)!;
      resizeAnchored(doc, middle, { width: width * F, height: height * F }, { chairs: chairs[1]!.map((id) => ids.get(id)!) });
      const owners = chairOwners(by(doc), NONE);
      const wrong = chairs.flatMap((set, i) => set.filter((id) => owners.get(id) !== tables[i])).length;
      check(`stretched to ${width} by ${height} ft among tables ${spacing} ft apart, ${seats} each: every chair has its table`, wrong === 0, wrong);
    }
  }
  // Grouping wins over where a chair stands.
  const { doc, tables, chairs } = plan();
  const links = new Map([[tables[0]!, [chairs[1]![0]!]], [chairs[1]![0]!, [tables[0]!]]]);
  check('a chair grouped with a table is that table’s', chairOwners(by(doc), links).get(chairs[1]![0]!) === tables[0]);
}

{
  // Resize from the right-hand side: the left side stays put, chairs keep their gap.
  const { doc, tables, chairs } = plan(1);
  const table = by(doc).get(tables[0]!)!;
  const at = nodeCentre(table)!;
  const seats = chairs[0]!.map((id) => by(doc).get(id)!);
  const gap = (c: (typeof seats)[number]) => {
    const t = nodeCentre(table)!;
    const p = nodeCentre(c)!;
    return Math.hypot(p.x - t.x, p.y - t.y) - measureNode(table).width / 2;
  };
  const before = seats.map(gap);
  const reply = resizeAnchored(doc, table, { width: 720, height: 720 }, { hold: { x: 1, y: 0 }, chairs: seats });
  check('resizing a table succeeds', reply.ok, reply.reason);
  check('the far side stays put', near(nodeCentre(table)!.x - 360, at.x - 300), nodeCentre(table));
  check('chairs keep their gap from the edge', seats.every((c, i) => near(gap(c), before[i]!, 4)), seats.map(gap));
}

{
  // The same on an item turned 30 degrees.
  const { doc } = plan(1);
  const placed = placeGear(doc, indexDocument(doc), "Riser 8'x4'", 2000, 1000, { width: 960, height: 480 });
  const id = placed.created![0]!;
  const turn = Math.PI / 6;
  rotateNode(doc, by(doc).get(id)!, turn);
  const node = by(doc).get(id)!;
  const edge = (side: number) => {
    const own = ownRectangle(node);
    const c = nodeCentre(node)!;
    return { x: c.x + side * (own.width / 2) * Math.cos(own.angle), y: c.y + side * (own.width / 2) * Math.sin(own.angle) };
  };
  const held = edge(-1);
  resizeAnchored(doc, node, { width: 1440, height: 480 }, { hold: { x: 1, y: 0 }, angle: ownRectangle(node).angle });
  const now = edge(-1);
  check('a turned item holds its far side too', near(now.x, held.x, 3) && near(now.y, held.y, 3), { held, now });
  check('and is the size asked for', near(ownRectangle(node).width, 1440), ownRectangle(node).width);
}

{
  // Rows: the gap is clear space, and a table repeats with its chairs.
  const { doc, tables, chairs } = plan(1);
  const placed = placeGear(doc, indexDocument(doc), 'Case', 3000, 0, { width: 480, height: 240 }).created![0]!;
  let index = indexDocument(doc);
  const run = arrayGrid(doc, index, index.byId.get(placed)!, { columns: 2, rows: 2, gapX: 600, gapY: 120 });
  const spots = run.created!.map((id) => nodeCentre(by(doc).get(id)!)!);
  check('a 5 foot gap leaves 5 clear feet', near(spots[1]!.x - spots[0]!.x, 1080), spots);
  check('rows go down the page', near(spots[2]!.y - spots[0]!.y, -360), spots);
  index = indexDocument(doc);
  const set = arrayGrid(doc, index, index.byId.get(tables[0]!)!, {
    columns: 3, rows: 1, with: chairs[0]!.map((id) => index.byId.get(id)!),
  });
  check('three tables come with their chairs', set.created?.length === 27, set.created?.length);
  const owners = [...chairOwners(by(doc), NONE).values()];
  check('eight at each', sorted(new Set(owners)).every((t) => owners.filter((o) => o === t).length === 8));
}

{
  // Flip mirrors the arrangement; chairs still face their table.
  const { doc, tables, chairs } = plan(1, 5);
  const placed = placeGear(doc, indexDocument(doc), 'Case', 3000, 400, { width: 480, height: 240 }).created![0]!;
  const ids = by(doc);
  const table = ids.get(tables[0]!)!;
  const case1 = ids.get(placed)!;
  const middle = middleOf([table, case1])!;
  const tableAt = nodeCentre(table)!;
  const caseAt = nodeCentre(case1)!;
  for (const node of [table, ...chairs[0]!.map((id) => ids.get(id)!), case1]) mirrorNode(doc, node, 'horizontal', middle);
  check('flipping a selection swaps sides', near(nodeCentre(table)!.x, 2 * middle.x - tableAt.x) && near(nodeCentre(case1)!.x, 2 * middle.x - caseAt.x));
  check('and keeps heights', near(nodeCentre(case1)!.y, caseAt.y));
  const facingTable = chairs[0]!.every((id) => {
    const chair = ids.get(id)!;
    const c = nodeCentre(chair)!;
    const t = nodeCentre(table)!;
    const off = Math.atan2(t.y - c.y, t.x - c.x) - (-chair.angle! + Math.PI / 2);
    return Math.abs(Math.sin(off / 2)) < 0.03;
  });
  check('flipped chairs still face the table', facingTable);
}

{
  // Lengthening a joined drape keeps its joint, which sits inside the end.
  const { doc } = plan(1, 0);
  const id = placeGear(doc, indexDocument(doc), 'Case', 3000, 400, { width: 1200, height: 120 }).created![0]!;
  const node = by(doc).get(id)!;
  const c = nodeCentre(node)!;
  const o = node.points[0]!;
  const own = { x: c.x + 575 - o.x, y: c.y + 10 - o.y };
  const pin = { x: c.x + 575, y: c.y + 10 };
  resizeAnchored(doc, node, { width: 1800, height: 120 }, { hold: { x: -1, y: 0 }, pin });
  const p = node.points[0]!;
  check('a joined end stays on its joint', near(p.x + own.x * 1.5, pin.x) && near(p.y + own.y, pin.y), { p, pin });
  check('and the item has its new length', near(ownRectangle(node).width, 1800), ownRectangle(node));
}

{
  // A second set right above the first, on another floor.
  const { doc, tables, chairs } = plan();
  const upstairs = new Set<number>();
  for (const id of [tables[0]!, ...chairs[0]!]) upstairs.add(duplicateNode(doc, indexDocument(doc), by(doc).get(id)!, 0, 0).created![0]!);
  const ids = by(doc);
  const upper = [...upstairs].find((id) => isTableNode(ids.get(id)!))!;
  const same = (a: number, b: number) => upstairs.has(a) === upstairs.has(b);
  const seats = chairsOfTables(ids, NONE, [upper], same);
  check('a table upstairs brings its own chairs, not the ones below', seats.length === 8 && seats.every((id) => upstairs.has(id)), seats.length);
  const boxed = completeTableSets(ids, NONE, [upper, ...seats], true, same);
  check('and a box upstairs takes nothing from below', boxed.length === 9 && boxed.every((id) => upstairs.has(id)), boxed.length);
}

console.log(`table sets: ${checks - failures}/${checks} passed`);
if (failures) process.exit(1);
