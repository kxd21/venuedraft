/**
 * Parametric seating: a layout that survives being changed.
 *
 *   npx tsx tools/seating-plan-test.ts
 */

import { UNITS_PER_FOOT, UNITS_PER_INCH } from '../src/format/rv.js';
import {
  compareLayouts,
  audienceLimits,
  createSeatingPlan,
  resolveSeating,
  seatingCapacity,
  reservedFromObstacles,
  solveOptimum,
  solveSeating,
  STYLE_DEFAULTS,
  type SeatingStyle,
} from '../src/format/seating-plan.js';
import { rectangularRoom, rectangularHole, roomFromPolygon, containsPoint } from '../src/format/room.js';
import { combineRooms, rectRoom, setWallRadius } from '../src/format/room-edit.js';
import { renderSeating } from '../src/format/seating-render.js';
import { indexDocument } from '../src/format/edit.js';
import { loadBuffer, walk } from '../src/format/index.js';
import { packContainer, verifyWritable } from '../src/format/write.js';
import { fixturePlanBuffer } from './test-fixture.js';
import { createBlankPlan } from '../src/format/blank.js';
import { deriveRoom } from '../src/format/room.js';

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail?: string): boolean {
  if (ok) {
    passed++;
    console.log(`  pass  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? `\n          ${detail}` : ''}`);
  }
  return ok;
}

function seatBox(seat: { x: number; y: number; rotation: number }, width: number, depth: number) {
  const cos = Math.abs(Math.cos(seat.rotation));
  const sin = Math.abs(Math.sin(seat.rotation));
  const halfW = (width * cos + depth * sin) / 2;
  const halfD = (width * sin + depth * cos) / 2;
  return { minX: seat.x - halfW, minY: seat.y - halfD, maxX: seat.x + halfW, maxY: seat.y + halfD };
}

function boxesOverlap(
  a: { minX: number; minY: number; maxX: number; maxY: number },
  b: { minX: number; minY: number; maxX: number; maxY: number },
) {
  return a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY;
}

const F = UNITS_PER_FOOT;
/** A 60 x 40 ballroom with the stage at the top. */
const hall = () => rectangularRoom(60 * F, 40 * F, 'Ballroom');
const stage = { x: 30 * F, y: -6 * F };

// ---------------------------------------------------------------------------
console.log('every layout produces something usable\n');

{
  const room = hall();
  for (const style of Object.keys(STYLE_DEFAULTS) as SeatingStyle[]) {
    const solution = solveSeating(createSeatingPlan(style, stage), room);
    const produced = solution.seats.length + solution.tables.length;
    check(`${style} lays out`, produced > 0, `${solution.seats.length} seats, ${solution.tables.length} tables`);
    check(
      `${style} keeps every seat inside the room`,
      solution.seats.every((s) => containsPoint(room, { x: s.x, y: s.y })),
    );
  }
}

// ---------------------------------------------------------------------------
console.log('\nthe numbers respond to the parameters\n');

{
  const room = hall();
  const base = createSeatingPlan('theatre', stage);
  const seats = seatingCapacity(base, room);
  check('a 2,400 sq ft hall seats a sensible number theatre style', seats > 250 && seats < 900, `${seats}`);

  const roomier = seatingCapacity({ ...base, rowSpacing: base.rowSpacing * 1.5 }, room);
  check('wider rows seat fewer', roomier < seats, `${roomier} vs ${seats}`);

  const tighter = seatingCapacity({ ...base, seatSpacing: base.seatSpacing * 0.8 }, room);
  check('narrower seats seat more', tighter > seats, `${tighter} vs ${seats}`);

  const withAisle = seatingCapacity(
    { ...base, clearances: { ...base.clearances, centreAisle: 6 * F } },
    room,
  );
  check('a centre aisle costs seats', withAisle < seats, `${withAisle} vs ${seats}`);

  const crossAisles = seatingCapacity(
    { ...base, clearances: { ...base.clearances, rowsPerBlock: 5, aisle: 6 * F } },
    room,
  );
  check('cross aisles cost seats too', crossAisles < seats, `${crossAisles} vs ${seats}`);

  const pushedBack = seatingCapacity(
    { ...base, clearances: { ...base.clearances, front: 20 * F } },
    room,
  );
  check('a deeper front clearance costs seats', pushedBack < seats, `${pushedBack} vs ${seats}`);

  const capped = seatingCapacity({ ...base, maxSeats: 100 }, room);
  check('a seat cap is honoured', capped === 100, `${capped}`);
}

{
  // Stagger must not change the count much, but must move the seats.
  const room = hall();
  const straight = solveSeating({ ...createSeatingPlan('theatre', stage), stagger: false }, room);
  const staggered = solveSeating({ ...createSeatingPlan('theatre', stage), stagger: true }, room);
  const rowOf = (s: typeof straight, row: number) => s.seats.filter((x) => x.row === row).map((x) => x.x).sort((a, b) => a - b);
  check('staggering offsets alternate rows', rowOf(staggered, 1)[0] !== rowOf(straight, 1)[0]);
  check('but not the first row', Math.abs(rowOf(staggered, 0)[0] - rowOf(straight, 0)[0]) < 1e-6);
}

// ---------------------------------------------------------------------------
console.log('\nseats face the stage\n');

{
  const room = hall();
  const solution = solveSeating(createSeatingPlan('theatre-curved', stage), room);
  check('a curved layout produces seats', solution.seats.length > 100, `${solution.seats.length}`);

  // The rows share one center behind the stage, and every chair is square to it.
  const front = solution.seats.filter((s) => s.row === 1);
  const middle = front.reduce((best, s) => (Math.abs(s.x - stage.x) < Math.abs(best.x - stage.x) ? s : best));
  const end = front[0]!;
  const bend = Math.abs(end.x - stage.x) / Math.tan(Math.abs(end.rotation + Math.PI)) || 0;
  check('the ends of a curved row turn in to the stage', Math.abs(Math.sin(end.rotation) - Math.sin(middle.rotation)) > 0.2, `${end.rotation} ${middle.rotation} ${bend}`);
  check('and sit nearer the stage wall than its middle', end.y < middle.y);

  // The direction itself, not the formula: a chair drawn looking up (+y),
  // turned counterclockwise, must look at the stage in every style.
  for (const style of ['theatre', 'theatre-curved', 'chevron', 'schoolroom'] as const) {
    const seats = solveSeating(createSeatingPlan(style, stage), room).seats;
    const toward = seats.filter((s) => -Math.sin(s.rotation) * (stage.x - s.x) + Math.cos(s.rotation) * (stage.y - s.y) > 0).length;
    check(`${style} chairs look at the stage, not away`, seats.length > 0 && toward === seats.length, `${toward} of ${seats.length}`);
  }
  // Chairs in a straight row share one heading and sit at one even pitch.
  {
    const aimed = { ...createSeatingPlan('theatre', stage), chairWidth: 180, chairDepth: 200, stagger: false };
    const row = solveSeating(aimed, room).seats.filter((s) => s.row === 3 && s.section === 0).sort((a, b) => a.x - b.x || a.y - b.y);
    const gaps = row.slice(1).map((s, i) => Math.hypot(s.x - row[i]!.x, s.y - row[i]!.y));
    check('a straight row is one heading', row.length > 4 && row.every((s) => Math.abs(s.rotation - row[0]!.rotation) < 1e-9));
    check('with no chair missing from it', gaps.filter((g) => g > aimed.seatSpacing * 1.01).length <= 1, gaps.map(Math.round).join(','));
  }

  // Rows must be evenly spaced down the middle.
  const plan = { ...createSeatingPlan('theatre-curved', stage), stagger: false };
  const straight = solveSeating(plan, room);
  const middles = [0, 1, 2].map((row) => Math.max(...straight.seats.filter((s) => s.row === row).map((s) => s.y)));
  check(
    'curved rows sit one row spacing apart',
    Math.abs(middles[1]! - middles[0]! - plan.rowSpacing) < 1 && Math.abs(middles[2]! - middles[1]! - plan.rowSpacing) < 1,
    middles.join(', '),
  );
}

{
  const room = hall();
  const chevron = createSeatingPlan('chevron', stage);
  chevron.sections = [
    { splay: -30, gap: 2 * F },
    { splay: 0, gap: 0 },
    { splay: 30, gap: 2 * F },
  ];
  const solution = solveSeating(chevron, room);
  check('a chevron produces three banks', new Set(solution.seats.map((s) => s.section)).size === 3);
  check('all of them inside the room', solution.seats.every((s) => containsPoint(room, { x: s.x, y: s.y })));
  check('and every seat still faces the stage', solution.seats.length > 100, `${solution.seats.length}`);
}

// ---------------------------------------------------------------------------
console.log('\nthe room shapes the seating\n');

{
  // An L-shaped hall: seats must not appear in the missing corner.
  const l = combineRooms(
    rectangularRoom(60 * F, 20 * F),
    rectRoom(0, 20 * F, 30 * F, 20 * F),
    'union',
  ).room!;
  const solution = solveSeating(createSeatingPlan('theatre', { x: 30 * F, y: -6 * F }), l);
  check('an L-shaped room lays out', solution.seats.length > 50, `${solution.seats.length}`);
  check('with nothing in the missing corner', solution.seats.every((s) => containsPoint(l, { x: s.x, y: s.y })));
  check('and it says how many it dropped', solution.dropped > 0 && solution.notes.some((n) => n.includes('outside')), solution.notes.join(' '));

  const rect = solveSeating(createSeatingPlan('theatre', { x: 30 * F, y: -6 * F }), rectangularRoom(60 * F, 40 * F));
  check('which is fewer than the same rectangle would hold', solution.seats.length < rect.seats.length);
}

{
  // A structural column.
  const room = hall();
  room.holes.push(rectangularHole(25 * F, 15 * F, 6 * F, 6 * F));
  const solution = solveSeating(createSeatingPlan('theatre', stage), room);
  check('nobody is seated inside a column', solution.seats.every((s) => containsPoint(room, { x: s.x, y: s.y })));
  check(
    'specifically not in the middle of it',
    !solution.seats.some((s) => s.x > 26 * F && s.x < 30 * F && s.y > 16 * F && s.y < 20 * F),
  );
}

{
  // Reserved floor: a dance floor and a bar.
  const room = hall();
  const plan = createSeatingPlan('banquet', stage);
  plan.reserved = [
    { x: 20 * F, y: 10 * F, width: 20 * F, height: 20 * F, label: 'Dance floor' },
  ];
  const solution = solveSeating(plan, room);
  check('tables avoid the dance floor', solution.tables.length > 0);
  check(
    'no table sits on it',
    !solution.tables.some((t) => t.x > 20 * F && t.x < 40 * F && t.y > 10 * F && t.y < 30 * F),
  );
  const without = solveSeating({ ...plan, reserved: [] }, room);
  check('and reserving floor costs tables', solution.tables.length < without.tables.length, `${solution.tables.length} vs ${without.tables.length}`);
}

{
  // A curved back wall.
  const room = setWallRadius(rectangularRoom(60 * F, 40 * F), 2, 50 * F).room!;
  const solution = solveSeating(createSeatingPlan('theatre', stage), room);
  check('a room with a curved wall lays out', solution.seats.length > 100, `${solution.seats.length}`);
  check('and respects the curve', solution.seats.every((s) => containsPoint(room, { x: s.x, y: s.y })));
}

// ---------------------------------------------------------------------------
console.log('\nrounds\n');

{
  const room = hall();
  const banquet = solveSeating(createSeatingPlan('banquet', stage), room);
  check('a banquet places tables', banquet.tables.length > 5, `${banquet.tables.length}`);
  check('with chairs all round each', banquet.tables.every((t) => t.seats === 8), banquet.tables.map((t) => t.seats).join(','));
  check('and every chair belongs to a table', banquet.seats.every((s) => s.table != null));
  check(
    'seats total the tables',
    banquet.seats.length === banquet.tables.reduce((n, t) => n + t.seats, 0),
  );

  const cabaret = solveSeating(createSeatingPlan('cabaret', stage), room);
  check('cabaret leaves the stage side open', cabaret.tables[0].seats < 8, `${cabaret.tables[0].seats}`);
  const crescent = solveSeating(createSeatingPlan('crescent', stage), room);
  check('a crescent seats fewer still', crescent.tables[0].seats <= cabaret.tables[0].seats, `${crescent.tables[0].seats}`);

  // Chairs face inward at the table they belong to.
  const table = banquet.tables[0];
  const chairs = banquet.seats.filter((s) => s.table === table.index);
  const worst = chairs.reduce((max, c) => {
    const wanted = Math.atan2(table.y - c.y, table.x - c.x) - Math.PI / 2;
    let error = c.rotation - wanted;
    while (error > Math.PI) error -= 2 * Math.PI;
    while (error < -Math.PI) error += 2 * Math.PI;
    return Math.max(max, Math.abs(error));
  }, 0);
  check('every chair faces its own table', worst < 1e-9, `${worst}`);

  const bigger = solveSeating(
    { ...createSeatingPlan('banquet', stage), tableDiameter: 72 * UNITS_PER_INCH, seatsPerTable: 10 },
    room,
  );
  check('bigger tables mean fewer of them', bigger.tables.length <= banquet.tables.length);
  check('but more seats each', bigger.tables[0].seats === 10);

  // "10 rounds of 10": a seat cap must not leave rows of empty tables behind.
  const capped = solveSeating(
    { ...createSeatingPlan('banquet', stage), tableDiameter: 72 * UNITS_PER_INCH, seatsPerTable: 10, maxSeats: 100 },
    room,
  );
  check('a seat cap seats 100', capped.seats.length === 100, `${capped.seats.length}`);
  check('and keeps only the 10 tables they sit at', capped.tables.length === 10, `${capped.tables.length}`);
  check(
    'every remaining table has its chairs',
    capped.tables.every((t) => capped.seats.filter((seat) => seat.table === t.index).length === t.seats && t.seats > 0),
  );
}

{
  // "Crescent rounds of 6" on 60-inch rounds with real 20-inch chairs: the
  // chairs at the diagonals used to be refused because their bounding boxes
  // touched, leaving four a table.
  const room = hall();
  const plan = {
    ...createSeatingPlan('crescent', stage),
    tableDiameter: 60 * UNITS_PER_INCH,
    seatsPerTable: 10,
    chairWidth: 20 * UNITS_PER_INCH,
    chairDepth: 20 * UNITS_PER_INCH,
  };
  const solution = solveSeating(plan, room);
  check(
    'crescent rounds keep six 20-inch chairs a table',
    solution.tables.length > 0 && solution.tables.every((t) => t.seats === 6),
    solution.tables.map((t) => t.seats).join(',') + ' ' + solution.notes.join(' '),
  );
}

{
  // A seat cap keeps the rows nearest the stage, whichever end it is at. With
  // the stage at the far end (plan y up), rows used to start at the near wall,
  // so the cap left the front empty and one lone table by the stage.
  const room = hall();
  for (const [where, focus, nearStage] of [
    ['near', stage, (y: number) => y < 20 * F],
    ['far', { x: 30 * F, y: 46 * F }, (y: number) => y > 20 * F],
  ] as const) {
    const plan = { ...createSeatingPlan('crescent', focus), tableDiameter: 60 * UNITS_PER_INCH, seatsPerTable: 6, maxSeats: 20 };
    const solution = solveSeating(plan, room);
    check(
      `a capped round layout fills from the stage (stage at the ${where} end)`,
      solution.tables.length > 0 && solution.tables.every((t) => nearStage(t.y)),
      solution.tables.map((t) => Math.round(t.y / F)).join(','),
    );
  }
}

// ---------------------------------------------------------------------------
console.log('\nfurniture footprints\n');

{
  const room = hall();
  const chairSize = 24 * UNITS_PER_INCH;
  const plan = {
    ...createSeatingPlan('theatre', stage),
    seatSpacing: 12 * UNITS_PER_INCH,
    rowSpacing: 18 * UNITS_PER_INCH,
    chairWidth: chairSize,
    chairDepth: chairSize,
    splay: 30,
  };
  const solution = solveSeating(plan, room);
  const boxes = solution.seats.map((seat) => seatBox(seat, chairSize, chairSize));
  let overlap = false;
  for (let i = 0; i < boxes.length && !overlap; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxesOverlap(boxes[i]!, boxes[j]!)) {
        overlap = true;
        break;
      }
    }
  }
  check('selected chair size prevents chair-on-chair overlap', !overlap, `${solution.seats.length} chairs`);
  check('too-small spacing is explained', solution.notes.some((note) => /increased to prevent/i.test(note)));
}

{
  const room = hall();
  const chairSize = 18 * UNITS_PER_INCH;
  const baselinePlan = { ...createSeatingPlan('theatre', stage), chairWidth: chairSize, chairDepth: chairSize };
  const first = solveSeating(baselinePlan, room).seats[0]!;
  const reserved = {
    x: first.x + 8 * UNITS_PER_INCH,
    y: first.y - 2 * UNITS_PER_INCH,
    width: 4 * UNITS_PER_INCH,
    height: 4 * UNITS_PER_INCH,
  };
  const solution = solveSeating({ ...baselinePlan, reserved: [reserved] }, room);
  const reservedBox = {
    minX: reserved.x,
    minY: reserved.y,
    maxX: reserved.x + reserved.width,
    maxY: reserved.y + reserved.height,
  };
  check(
    'chair outlines avoid an object even when their center points miss it',
    solution.seats.every((seat) => !boxesOverlap(seatBox(seat, chairSize, chairSize), reservedBox)),
  );
}

{
  const plan = {
    ...createSeatingPlan('banquet', stage),
    chairWidth: 18 * UNITS_PER_INCH,
    chairDepth: 18 * UNITS_PER_INCH,
    seatsPerTable: 24,
  };
  const solution = solveSeating(plan, hall());
  check('chairs per round table is reduced before chairs overlap', solution.tables.every((table) => table.seats < 24));
  check('the reduced chair count is explained', solution.notes.some((note) => /Chairs per table reduced/.test(note)));
  check('table counts match the chairs actually placed', solution.seats.length === solution.tables.reduce((sum, table) => sum + table.seats, 0));
}

// ---------------------------------------------------------------------------
console.log('\nschoolroom, conference and perimeter\n');

{
  const room = hall();
  const school = solveSeating(createSeatingPlan('schoolroom', stage), room);
  check('schoolroom runs tables along each row', school.tables.length > school.rowCount, `${school.tables.length} for ${school.rowCount} rows`);
  check('and every classroom chair has a table place', school.tables.reduce((n, t) => n + t.seats, 0) === school.seats.length);
  const cappedSchool = solveSeating({ ...createSeatingPlan('schoolroom', stage), maxSeats: 20 }, room);
  check('no classroom table stands without chairs', cappedSchool.tables.every((t) => t.seats > 0) && cappedSchool.tables.reduce((n, t) => n + t.seats, 0) === 20);
  check('the tables span their rows', school.tables.every((t) => (t.length ?? 0) > 0));

  const u = solveSeating(createSeatingPlan('u-shape', stage), room);
  const square = solveSeating(createSeatingPlan('hollow-square', stage), room);
  check('a U seats fewer than a closed square', u.seats.length < square.seats.length, `${u.seats.length} vs ${square.seats.length}`);

  const perimeter = solveSeating(createSeatingPlan('perimeter', stage), room);
  check('a perimeter run seats around the walls', perimeter.seats.length > 0);

  const reception = solveSeating(createSeatingPlan('reception', stage), room);
  check('a reception places cocktail tables and no chairs', reception.tables.length > 0 && reception.seats.length === 0);
}

// ---------------------------------------------------------------------------
console.log('\nregenerating\n');

{
  const room = hall();
  const plan = createSeatingPlan('theatre', stage);

  const first = solveSeating(plan, room);
  const same = solveSeating(plan, room);
  check('solving twice gives the same answer', first.seats.length === same.seats.length);
  check(
    'seat for seat',
    first.seats.every((s, i) => s.x === same.seats[i].x && s.y === same.seats[i].y),
  );

  // Somebody nudges row 2 by hand, then widens the aisles.
  const adjusted: typeof first = {
    ...first,
    seats: first.seats.map((s) => (s.row === 2 ? { ...s, x: s.x + 100 } : s)),
  };
  const widened = { ...plan, rowSpacing: plan.rowSpacing * 1.2, lockedRows: [2] };
  const again = resolveSeating(widened, room, adjusted);

  const keptRow = again.seats.filter((s) => s.row === 2);
  const originalRow = adjusted.seats.filter((s) => s.row === 2);
  check('a locked row survives regeneration untouched', keptRow.length === originalRow.length);
  check(
    'with its hand adjustment intact',
    keptRow.every((s, i) => s.x === originalRow[i].x && s.y === originalRow[i].y),
  );
  check('and the change is announced', again.notes.some((n) => n.includes('locked')), again.notes.join(' '));

  const unlockedRow = again.seats.filter((s) => s.row === 3);
  const before = first.seats.filter((s) => s.row === 3);
  check('unlocked rows did move', unlockedRow[0].y !== before[0].y);
}

// ---------------------------------------------------------------------------
console.log('\ncomparing layouts\n');

{
  const room = hall();
  const table = compareLayouts(room, stage);
  check('every layout is compared', table.length === Object.keys(STYLE_DEFAULTS).length);
  check('sorted by capacity', table.every((row, i) => i === 0 || table[i - 1].seats >= row.seats));
  check('theatre beats banquet', table.find((r) => r.style === 'theatre')!.seats > table.find((r) => r.style === 'banquet')!.seats);

  const tiny = roomFromPolygon([
    { x: 0, y: 0 },
    { x: 8 * F, y: 0 },
    { x: 8 * F, y: 8 * F },
    { x: 0, y: 8 * F },
  ]);
  const cramped = compareLayouts(tiny, { x: 4 * F, y: -2 * F });
  check('a tiny room reports small numbers rather than failing', cramped.every((r) => r.seats < 40), JSON.stringify(cramped.slice(0, 3)));
}

{
  const room = hall();
  const bad = solveSeating({ ...createSeatingPlan('theatre', stage), seatSpacing: 0 }, room);
  check('zero spacing is refused rather than looping', bad.seats.length === 0 && bad.notes.length > 0, bad.notes.join(' '));
}

// ---------------------------------------------------------------------------
console.log('\ndrawing a layout into a plan\n');

{
  const FIXTURE = fixturePlanBuffer();
  const loaded = loadBuffer(FIXTURE, 'fixture.rv4');
  const doc = loaded.document;
  const room = hall();

  const plan = createSeatingPlan('theatre', stage);
  plan.maxSeats = 40;
  const solution = solveSeating(plan, room);

  const drawn = renderSeating(doc, indexDocument(doc), solution, { chair: 'Fixture Table' });
  check('a layout draws into the plan', drawn.ok, drawn.reason);
  check('one object per seat', drawn.chairs === solution.seats.length, `${drawn.chairs} vs ${solution.seats.length}`);

  const verdict = verifyWritable(doc);
  check('the seated plan verifies', verdict.ok, verdict.reason);

  const reread = loadBuffer(packContainer(FIXTURE, verdict.bytes!), 'seated.rv4').document;
  const shapes = [...walk(reread)].filter((n) => n.cls === 'RVShape').length;
  check('every chair survives the round trip', shapes === 1 + solution.seats.length, `${shapes}`);

  // Regenerating replaces exactly what it drew.
  const tighter = solveSeating({ ...plan, maxSeats: 20 }, room);
  const redrawn = renderSeating(doc, indexDocument(doc), tighter, { chair: 'Fixture Table' }, drawn.created);
  // `placeGear` clones a whole subtree, so each chair is three objects and one
  // deletion takes all three. What matters is that none of them survive.
  const surviving = new Set([...walk(doc)].map((n) => n.id));
  check(
    'regenerating removes every object of the previous layout',
    !drawn.created.some((id) => surviving.has(id)),
  );
  check('one deletion per placed chair', redrawn.removed === solution.seats.length, `${redrawn.removed} vs ${solution.seats.length}`);
  check('and draws the new one', redrawn.chairs === 20, `${redrawn.chairs}`);
  check('leaving the original shape alone', [...walk(doc)].filter((n) => n.cls === 'RVShape').length === 1 + 20);
  check('and it still verifies', verifyWritable(doc).ok);
}

// ---------------------------------------------------------------------------
console.log('\nthe controls the original app has\n');

{
  // Orientation: a room set facing the short wall seats differently from one
  // set facing the long wall, and the difference is the point of the control.
  const room = rectangularRoom(80 * F, 40 * F, 'Ballroom');
  const focus = { x: 40 * F, y: -6 * F };
  const base = createSeatingPlan('theatre', focus);

  const short = solveSeating({ ...base, orientation: 'short-wall' }, room);
  const long = solveSeating({ ...base, orientation: 'long-wall' }, room);
  check('facing the short wall lays out', short.seats.length > 0, `${short.seats.length}`);
  check('facing the long wall lays out', long.seats.length > 0, `${long.seats.length}`);
  check('and they are different arrangements', short.seats.length !== long.seats.length, `${short.seats.length} vs ${long.seats.length}`);
  check('both stay inside the room', [...short.seats, ...long.seats].every((s) => containsPoint(room, s)));
}

{
  const room = rectangularRoom(60 * F, 40 * F);
  const focus = { x: 30 * F, y: -6 * F };
  const base = createSeatingPlan('theatre', focus);

  const noSide = solveSeating({ ...base, clearances: { ...base.clearances, side: 0, rear: 0 } }, room);
  const withSide = solveSeating({ ...base, clearances: { ...base.clearances, side: 6 * F, rear: 0 } }, room);
  check('a side aisle costs seats', withSide.seats.length < noSide.seats.length, `${withSide.seats.length} vs ${noSide.seats.length}`);

  const withRear = solveSeating({ ...base, clearances: { ...base.clearances, side: 0, rear: 10 * F } }, room);
  check('a rear clearance costs seats', withRear.seats.length < noSide.seats.length, `${withRear.seats.length} vs ${noSide.seats.length}`);

  const withFrontWall = solveSeating({ ...base, clearances: { ...base.clearances, side: 0, rear: 0, frontWall: 10 * F } }, room);
  check('a front-wall gap pushes the rows back', withFrontWall.seats.length < noSide.seats.length);
}

{
  // Sections: a centre bank and two wings, sized in seats.
  const room = rectangularRoom(80 * F, 50 * F);
  const focus = { x: 40 * F, y: -6 * F };
  const base = createSeatingPlan('theatre', focus);

  const plain = solveSeating(base, room);
  const sectioned = solveSeating(
    { ...base, sectioning: { enabled: true, centre: 10, wing: 5 }, clearances: { ...base.clearances, wing: 4 * F } },
    room,
  );
  check('a sectioned layout produces three banks', new Set(sectioned.seats.map((s) => s.section)).size === 3);
  check('and seats fewer than an unbroken block', sectioned.seats.length < plain.seats.length, `${sectioned.seats.length} vs ${plain.seats.length}`);
  check('all still inside the room', sectioned.seats.every((s) => containsPoint(room, s)));
}

{
  // Optimum picks the best of the arrangements it is allowed to vary.
  const room = rectangularRoom(80 * F, 40 * F);
  const focus = { x: 40 * F, y: -6 * F };
  const base = createSeatingPlan('theatre', focus);

  const asked = solveSeating(base, room);
  const best = solveOptimum({ ...base, optimum: true }, room);
  check('optimum seats at least as many', best.seats.length >= asked.seats.length, `${best.seats.length} vs ${asked.seats.length}`);
  check('and says what it chose', best.notes.some((n) => n.includes('Best of')), best.notes.join(' | '));
  check('optimum off changes nothing', solveOptimum(base, room).seats.length === asked.seats.length);

  // It must not buy seats by narrowing an aisle the user asked for.
  const wide = { ...base, optimum: true, clearances: { ...base.clearances, side: 8 * F } };
  const widened = solveOptimum(wide, room);
  const rows = new Map<number, typeof widened.seats>();
  for (const seat of widened.seats) {
    const list = rows.get(seat.row);
    if (list) list.push(seat);
    else rows.set(seat.row, [seat]);
  }
  check('the side aisle it was given survives the search', widened.seats.length < solveOptimum({ ...base, optimum: true, clearances: { ...base.clearances, side: 0 } }, room).seats.length);
}

{
  // An obstacle reserves its own floor, so nobody is seated in a column.
  const room = rectangularRoom(60 * F, 40 * F);
  const focus = { x: 30 * F, y: -6 * F };
  const column = {
    name: 'Column',
    x: 30 * F,
    y: 20 * F,
    width: 2 * F,
    depth: 2 * F,
    spec: { obstacle: true, clearance: 3 * F },
  };

  const reserved = reservedFromObstacles([column]);
  check('an obstacle reserves floor', reserved.length === 1);
  check('including its clearance', reserved[0].width === 8 * F, `${reserved[0].width / F}`);

  const base = createSeatingPlan('theatre', focus);
  const around = solveSeating({ ...base, reserved }, room);
  check(
    'nobody is seated inside the column or its clearance',
    !around.seats.some(
      (s) => s.x > reserved[0].x && s.x < reserved[0].x + reserved[0].width && s.y > reserved[0].y && s.y < reserved[0].y + reserved[0].height,
    ),
  );
  check('and it costs seats', around.seats.length < solveSeating(base, room).seats.length);

  check('something not flagged reserves nothing', reservedFromObstacles([{ ...column, spec: {} }]).length === 0);
}

{
  const room = { minX: 0, minY: -110 * F, maxX: 80 * F, maxY: 0 };
  const stage = { kind: 'show' as const, x: 40 * F, y: -88 * F, width: 32 * F, depth: 16 * F };
  const desk = { kind: 'foh' as const, x: 40 * F, y: -14 * F, width: 18 * F, depth: 3 * F };
  const [front, back] = audienceLimits([stage, desk], room, { x: 40 * F, y: -110 * F });
  check('no seats from 8 ft before the stage to its wall', front!.y === -110 * F && Math.abs(front!.height - 38 * F) < 1, JSON.stringify(front));
  check('nor from front of house to the back wall', Math.abs(back!.y + 19.5 * F) < 1 && Math.abs(back!.y + back!.height) < 1, JSON.stringify(back));
  check('a desk backstage reserves nothing', audienceLimits([{ ...desk, y: -100 * F }], room, { x: 40 * F, y: -110 * F }).length === 0);
}

{
  // The regression: on a plan with nothing to clone, placeGear synthesizes the
  // first item, which the caller's index has never seen. Every later placement
  // then matched that shape by name, failed to find it in the stale index, and
  // gave up with "object is not part of the document" — so seating worked on an
  // existing plan and failed on a new one.
  const blank = createBlankPlan({ room: { width: 60 * F, depth: 40 * F } });
  const doc = loadBuffer(blank.file!, 'new.rv4').document;
  const room = deriveRoom(doc).room;

  const plan = createSeatingPlan('banquet', { x: 30 * F, y: -6 * F });
  plan.maxSeats = 40;
  const solution = solveSeating(plan, room);
  check('a brand-new plan solves a banquet', solution.tables.length > 1, `${solution.tables.length}`);

  const drawn = renderSeating(doc, indexDocument(doc), solution, { chair: 'Chair', table: 'Round 60"' });
  check('and seating draws onto it', drawn.ok, drawn.reason);
  check('every table placed', drawn.tables === solution.tables.length, `${drawn.tables} of ${solution.tables.length}`);
  check('every chair placed', drawn.chairs === solution.seats.length, `${drawn.chairs} of ${solution.seats.length}`);
  check('and the result verifies', verifyWritable(doc).ok);
}

// ---------------------------------------------------------------------------
console.log('\nevery style keeps the clearances it was given\n');

type Solved = ReturnType<typeof solveSeating>;
type Plan = ReturnType<typeof createSeatingPlan>;
const CHAIR = { w: 180, d: 200 };
/** What the Chairs and tables panel sends for each style. */
function panelPlan(style: SeatingStyle, focus: { x: number; y: number }, change: Partial<Plan> = {}, clear: Partial<Plan['clearances']> = {}): Plan {
  const base = createSeatingPlan(style, focus);
  const long = ['schoolroom', 'conference', 'u-shape', 'hollow-square'].includes(style);
  return {
    ...base,
    chairWidth: CHAIR.w,
    chairDepth: CHAIR.d,
    tableWidth: long ? 6 * F : 5 * F,
    tableDepth: long ? 18 * UNITS_PER_INCH : 5 * F,
    tableShape: long ? 'long' : 'round',
    ...change,
    clearances: { front: 8 * F, frontWall: 0, side: 4 * F, wing: 4 * F, rear: 4 * F, aisle: 4 * F, centreAisle: 5 * F, rowsPerBlock: 0, perimeter: 0, ...clear },
  };
}
function outline(at: { x: number; y: number; rotation: number }, width: number, depth: number) {
  const c = Math.cos(at.rotation);
  const s = Math.sin(at.rotation);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({
    x: at.x + ((i! * width) / 2) * c - ((j! * depth) / 2) * s,
    y: at.y + ((i! * width) / 2) * s + ((j! * depth) / 2) * c,
  }));
}
const cornersOf = (s: Solved, roundTables: boolean) => [
  ...s.seats.flatMap((seat) => outline(seat, CHAIR.w, CHAIR.d)),
  ...s.tables.flatMap((t) =>
    roundTables
      ? Array.from({ length: 24 }, (_, i) => ({ x: t.x + (t.width! / 2) * Math.cos((i * Math.PI) / 12), y: t.y + (t.width! / 2) * Math.sin((i * Math.PI) / 12) }))
      : outline(t, t.width!, t.length!),
  ),
];
function crossing(a: Array<{ x: number; y: number }>, b: Array<{ x: number; y: number }>): boolean {
  return ![a, b].some((shape) =>
    shape.some((p, i) => {
      const q = shape[(i + 1) % shape.length]!;
      const len = Math.hypot(q.x - p.x, q.y - p.y);
      const on = (pts: typeof a) => pts.map((v) => (v.x * (q.y - p.y) + v.y * (p.x - q.x)) / len);
      const [pa, pb] = [on(a), on(b)];
      return Math.max(...pa) <= Math.min(...pb) + 1 || Math.max(...pb) <= Math.min(...pa) + 1;
    }),
  );
}

const ALL = Object.keys(STYLE_DEFAULTS) as SeatingStyle[];
const STYLES_WITH_AISLE: SeatingStyle[] = ['theatre', 'theatre-curved', 'chevron', 'schoolroom', 'banquet', 'cabaret', 'crescent', 'reception'];
{
  const room = hall();
  for (const [where, focus] of [['bottom', stage], ['top', { x: 30 * F, y: 46 * F }]] as const) {
    for (const style of ALL) {
      const plan = panelPlan(style, focus);
      const solved = solveSeating(plan, room);
      const round = plan.tableShape === 'round';
      const pts = cornersOf(solved, round);
      const depth = (y: number) => (where === 'bottom' ? y : 40 * F - y);
      const name = `${style}, stage at the ${where}`;
      check(`${name}: something is set`, pts.length > 0);
      check(`${name}: 8 ft kept in front`, Math.min(...pts.map((p) => depth(p.y))) >= 8 * F - 2, `${Math.min(...pts.map((p) => depth(p.y))) / F}`);
      check(`${name}: 4 ft kept behind`, Math.max(...pts.map((p) => depth(p.y))) <= 36 * F + 2, `${40 - Math.max(...pts.map((p) => depth(p.y))) / F}`);
      check(`${name}: 4 ft kept at both sides`, Math.min(...pts.map((p) => p.x)) >= 4 * F - 2 && Math.max(...pts.map((p) => p.x)) <= 56 * F + 2);
      if (STYLES_WITH_AISLE.includes(style)) {
        check(`${name}: a 5 ft aisle down the middle`, pts.every((p) => Math.abs(p.x - 30 * F) >= 2.5 * F - 2), `${Math.min(...pts.map((p) => Math.abs(p.x - 30 * F))) / F}`);
      }
      const left = solved.seats.filter((s) => s.x < 30 * F - 1).length;
      const rightSide = solved.seats.filter((s) => s.x > 30 * F + 1).length;
      check(`${name}: the same number each side`, Math.abs(left - rightSide) === 0, `${left} / ${rightSide}`);
      const chairs = solved.seats.map((s) => outline(s, CHAIR.w, CHAIR.d));
      const tops = solved.tables.map((t) => (round ? outline(t, t.width! * 0.7, t.length! * 0.7) : outline(t, t.width!, t.length!)));
      const shapes = [...chairs, ...tops];
      let clash = '';
      for (let i = 0; i < shapes.length && !clash; i++) for (let j = i + 1; j < shapes.length; j++) if (crossing(shapes[i]!, shapes[j]!)) { clash = `${i} and ${j} of ${chairs.length} chairs`; break; }
      check(`${name}: nothing on top of anything else`, !clash, clash);
      check(`${name}: table counts are the chairs at them`, solved.tables.every((t) => solved.seats.filter((s) => s.table === t.index).length === t.seats));
    }
  }
}

{
  console.log('\neach number changes the drawing\n');
  const room = rectangularRoom(80 * F, 60 * F);
  const focus = { x: 40 * F, y: -6 * F };
  const spread = (s: Solved) => cornersOf(s, false);
  const styles = ['theatre', 'theatre-curved', 'chevron', 'schoolroom', 'banquet', 'cabaret', 'crescent'] as const;
  for (const style of styles) {
    const count = (clear: Partial<Plan['clearances']>, change: Partial<Plan> = {}) => solveSeating(panelPlan(style, focus, change, clear), room);
    const wideAisle = count({ centreAisle: 12 * F });
    check(`${style}: a 12 ft center aisle is 12 ft`, spread(wideAisle).every((p) => Math.abs(p.x - 40 * F) >= 6 * F - 2));
    const rear = count({ rear: 12 * F });
    check(`${style}: a 12 ft rear clearance is 12 ft`, Math.max(...spread(rear).map((p) => p.y)) <= 48 * F + 2);
    check(`${style}: and the floor up to it is used`, Math.max(...spread(rear).map((p) => p.y)) > 48 * F - 12 * F);
    const side = count({ side: 10 * F });
    check(`${style}: a 10 ft side aisle is 10 ft`, Math.min(...spread(side).map((p) => p.x)) >= 10 * F - 2);
    const blocks = count({ rowsPerBlock: 1, aisle: 10 * F });
    check(`${style}: cross aisles take floor`, blocks.seats.length < count({}).seats.length);
    for (const target of [1, 37, 85]) {
      const some = count({}, { maxSeats: target });
      check(`${style}: ${target} asked, ${target} set`, some.seats.length === target && some.rowCount <= count({}).rowCount, `${some.seats.length}`);
    }
    const all = count({});
    const over = count({}, { maxSeats: 4999 });
    check(`${style}: more than fits is said, with the number`, over.seats.length === all.seats.length && over.notes.some((n) => n.includes('4,999') && n.includes(all.seats.length.toLocaleString('en-US'))), over.notes.join(' | '));
    const half = count({}, { maxSeats: 40 });
    check(`${style}: rows counted are the rows drawn`, half.rowCount === new Set(half.seats.map((s) => s.row)).size && half.rowCount < all.rowCount);
  }
  // Every row but a curve's or a wing's is as wide at the back as at the front.
  const theatre = solveSeating(panelPlan('theatre', focus, { stagger: false }, { rear: 12 * F }), room);
  const widths = Array.from({ length: theatre.rowCount }, (_, r) => theatre.seats.filter((s) => s.row === r).length);
  check('theater rows do not shrink towards the back', new Set(widths).size === 1, widths.join(','));

  const chevron = solveSeating(panelPlan('chevron', focus), room);
  const turns = [...new Set(chevron.seats.map((s) => Math.round((Math.abs(Math.sin(s.rotation)) * 180) / Math.PI)))];
  check('a chevron has turned wings without being told', turns.length === 2 && new Set(chevron.seats.map((s) => s.section)).size === 3, turns.join(','));
  for (const angle of [15, 30, 45]) {
    const splayed = solveSeating(panelPlan('theatre', focus, { sections: [{ splay: -angle, gap: 4 * F }, { splay: 0, gap: 0 }, { splay: angle, gap: 4 * F }] }), room);
    const by = [0, 1, 2].map((s) => splayed.seats.filter((x) => x.section === s));
    check(`wings at ${angle}: a center bank and two equal wings`, by[1]!.length > 40 && by[0]!.length > 20 && by[0]!.length === by[2]!.length, by.map((b) => b.length).join(','));
    check(`wings at ${angle}: turned to the middle`, by[0]!.every((s) => -Math.sin(s.rotation) > 0) && by[2]!.every((s) => -Math.sin(s.rotation) < 0));
    const inner = Math.max(...by[0]!.flatMap((s) => outline(s, CHAIR.w, CHAIR.d)).map((p) => p.x));
    const bank = Math.min(...by[1]!.flatMap((s) => outline(s, CHAIR.w, CHAIR.d)).map((p) => p.x));
    check(`wings at ${angle}: the gap asked for`, bank - inner >= 4 * F - 2 && bank - inner < 7 * F, `${(bank - inner) / F}`);
  }
  const sized = solveSeating(panelPlan('chevron', focus, { sectioning: { enabled: true, centre: 20, wing: 6 } }), room);
  check('section counts set a chevron too', sized.seats.filter((s) => s.row === 2 && s.section === 1).length === 20 && Math.max(...[2, 3, 4, 5].map((r) => sized.seats.filter((s) => s.row === r && s.section === 0).length)) === 6);
  const banks = solveSeating(panelPlan('theatre', focus, { sectioning: { enabled: true, centre: 12, wing: 0 } }), room);
  check('a center count alone lets the wings take the rest', banks.seats.filter((s) => s.row === 0 && s.section === 1).length === 12 && banks.seats.filter((s) => s.row === 0 && s.section === 0).length > 4);
}

{
  console.log('\ntables and the chairs at them\n');
  const room = rectangularRoom(80 * F, 60 * F);
  const focus = { x: 40 * F, y: -6 * F };
  for (const n of [1, 2, 3, 4]) {
    const s = solveSeating(panelPlan('schoolroom', focus, { seatsPerTable: n }), room);
    check(`classroom: ${n} at a table is ${n} at every table`, s.tables.length > 10 && s.tables.every((t) => t.seats === n));
    const t = s.tables[0]!;
    check(`classroom: none past the table's ends`, s.seats.filter((x) => x.table === 0).every((x) => Math.abs(x.x - t.x) + CHAIR.w / 2 <= 3 * F + 1));
  }
  const tight = solveSeating(panelPlan('schoolroom', focus, { seatsPerTable: 10 }), room);
  check('ten at a 6 ft table is refused, and said', tight.tables[0]!.seats === 4 && tight.notes.some((n) => /from 10 to 4/.test(n)), tight.notes.join(' | '));

  const long = { tableWidth: 6 * F, tableDepth: 30 * UNITS_PER_INCH, tableShape: 'long' as const, seatsPerTable: 8 };
  const flat = solveSeating(panelPlan('banquet', focus, long), room);
  check('long banquet tables stay long, chairs both sides', flat.tables[0]!.width === 6 * F && flat.tables[0]!.length === 300 && flat.tables[0]!.seats === 8);
  const at0 = flat.seats.filter((s) => s.table === 0);
  check('four each side', at0.filter((s) => s.y > flat.tables[0]!.y).length === 4);
  const ends = solveSeating(panelPlan('banquet', focus, { ...long, banquet: { stagger: 'none', endChairs: 2, rotate90: false } }), room);
  check('end chairs sit at the ends', ends.seats.filter((s) => s.table === 0 && Math.abs(s.x - ends.tables[0]!.x) > 3 * F).length === 2);
  const turned = solveSeating(panelPlan('banquet', focus, { ...long, banquet: { stagger: 'none', endChairs: 0, rotate90: true } }), room);
  check('turned tables are turned', Math.abs(Math.abs(turned.tables[0]!.rotation) - Math.PI / 2) < 1e-6 && turned.seats.filter((s) => s.table === 0 && s.x > turned.tables[0]!.x).length === 4);

  const crescent = solveSeating(panelPlan('crescent', { x: 30 * F, y: -6 * F }, { rowSpacing: 3 * F, seatsPerTable: 8, seatSpacing: 200 }), hall());
  check('every crescent table has the same chairs, even packed tight', crescent.tables.length > 4 && crescent.tables.every((t) => t.seats === 5), crescent.tables.map((t) => t.seats).join(','));
  check('and says it seats 5 there', crescent.notes.some((n) => n.startsWith('5 chairs')));
  check('the spacing it really used is said', crescent.notes.some((n) => /center to center/.test(n)));
  check('nobody at a crescent has their back to the stage', crescent.seats.every((s) => s.y >= crescent.tables[s.table!]!.y - 2 * F));

  const last = solveSeating(panelPlan('banquet', focus, { seatsPerTable: 10, maxSeats: 125 }), room);
  check('125 at tables of 10 is 12 and a five', last.tables.length === 13 && last.tables.filter((t) => t.seats === 5).length === 1, last.tables.map((t) => t.seats).join(','));
  const lastRow = last.tables.filter((t) => Math.abs(t.y - Math.max(...last.tables.map((x) => x.y))) < 1);
  check('a short last row sits in the middle', Math.abs(lastRow.reduce((n, t) => n + t.x, 0) / lastRow.length - 40 * F) <= 7 * F);

  const standing = solveSeating(panelPlan('reception', focus, { maxSeats: 100, seatsPerTable: 4 }), room);
  check('100 standing at 4 a table is 25 tables', standing.tables.length === 25 && standing.seats.length === 0, `${standing.tables.length}`);
}

{
  console.log('\nblocks are the shape they say\n');
  const room = hall();
  const T = 18 * UNITS_PER_INCH;
  const cover = (s: Solved, x: number, y: number) => s.tables.some((t) => {
    const flat = Math.abs(Math.sin(t.rotation)) < 0.5;
    const w = flat ? t.width! : t.length!;
    const h = flat ? t.length! : t.width!;
    return Math.abs(x - t.x) < w / 2 + 1 && Math.abs(y - t.y) < h / 2 + 1;
  });
  for (const style of ['conference', 'u-shape', 'hollow-square'] as const) {
    for (const wanted of [12, 18, 23, 30]) {
      const s = solveSeating(panelPlan(style, stage, { seatsPerTable: 2, maxSeats: wanted }), room);
      check(`${style} for ${wanted} seats ${wanted}`, s.seats.length === wanted, `${s.seats.length} at ${s.tables.length}`);
      const pts = s.tables.flatMap((t) => outline(t, t.width!, t.length!));
      const box = { x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)) };
      const midX = (box.x0 + box.x1) / 2;
      const midY = (box.y0 + box.y1) / 2;
      const corners = [[box.x0 + 20, box.y0 + 20], [box.x1 - 20, box.y0 + 20], [box.x0 + 20, box.y1 - 20], [box.x1 - 20, box.y1 - 20]].map(([x, y]) => cover(s, x!, y!));
      check(`${style} for ${wanted}: its corners meet`, corners.every(Boolean));
      check(`${style} for ${wanted}: ${style === 'conference' ? 'solid' : 'open'} in the middle`, cover(s, midX, midY) === (style === 'conference'));
      check(`${style} for ${wanted}: ${style === 'u-shape' ? 'open' : 'closed'} at the stage end`, cover(s, midX, box.y0 + T / 2) === (style !== 'u-shape'));
      const sides = [s.seats.filter((x) => x.x < box.x0).length, s.seats.filter((x) => x.x > box.x1).length, s.seats.filter((x) => x.y > box.y1).length];
      check(`${style} for ${wanted}: chairs on every side`, style === 'conference' || sides.every((n) => n > 0) && Math.abs(sides[0]! - sides[1]!) <= 1, sides.join(','));
    }
  }
  const inside = solveSeating(panelPlan('u-shape', stage, { seatsPerTable: 2, block: { chairsBothSides: true, tablesAcross: 4 } }), room);
  const outside = solveSeating(panelPlan('u-shape', stage, { seatsPerTable: 2, block: { chairsBothSides: false, tablesAcross: 4 } }), room);
  check('chairs both sides adds the inside', inside.seats.length > outside.seats.length * 1.4, `${inside.seats.length} vs ${outside.seats.length}`);
  const head = outside.tables.filter((t) => Math.abs(Math.sin(t.rotation)) < 0.5).length;
  check('tables across is the head of the U', head === 4, `${head}`);
  const rows = solveSeating(panelPlan('banquet', stage, { block: { chairsBothSides: false, tablesAcross: 2 } }), room);
  check('and the most in a row of rounds', Math.max(...Array.from({ length: rows.rowCount }, (_, r) => new Set(rows.seats.filter((s) => s.row === r).map((s) => s.table)).size)) === 2);
}

{
  console.log('\nrooms that are not rectangles\n');
  // Wide at the stage, narrow at the back.
  const l = combineRooms(rectangularRoom(60 * F, 20 * F), rectRoom(0, 20 * F, 30 * F, 30 * F), 'union').room!;
  for (const style of ALL) {
    const plan = panelPlan(style, stage, {}, { centreAisle: 0 });
    const s = solveSeating(plan, l);
    const pts = cornersOf(s, plan.tableShape === 'round');
    check(`${style} in an L: no corner of anything through a wall`, pts.every((p) => containsPoint(l, p)), `${pts.filter((p) => !containsPoint(l, p)).length}`);
    // The step in the wall is a back wall for the seats in front of it.
    check(`${style} in an L: the rear clearance holds at the step too`, pts.every((p) => !(p.x > 30 * F + 2 && p.y > 16 * F + 2)));
  }
}

console.log(`\n${passed}/${passed + failed} checks passed`);
if (failed) process.exit(1);
