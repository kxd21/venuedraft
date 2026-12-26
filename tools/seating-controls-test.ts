/**
 * Every setting the seating panel offers for a style changes what is drawn,
 * and every setting it turns off would have done nothing.
 *
 *   npx tsx tools/seating-controls-test.ts
 */
import { seatingControls, seatingDefaults, tableForStyle, type SeatingControl } from '../src/renderer/src/seating-options.js';
import { createSeatingPlan, solveSeating, type SeatingPlan, type SeatingStyle } from '../src/format/seating-plan.js';
import { rectangularRoom } from '../src/format/room.js';

const FT = 120;
let failed = 0;
let passed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`  FAIL  ${name} ${detail}`);
  }
};

const room = rectangularRoom(80 * FT, 60 * FT, 'Hall');
const LONG = new Set(['schoolroom', 'conference', 'u-shape', 'hollow-square']);

function base(style: SeatingStyle, long = LONG.has(style)): SeatingPlan {
  const table = long ? { width: 720, height: 180 } : style === 'reception' ? { width: 300, height: 300 } : { width: 600, height: 600 };
  const d = seatingDefaults(style, table);
  const plan = createSeatingPlan(style, { x: 40 * FT, y: -6 * FT });
  Object.assign(plan, { chairWidth: 180, chairDepth: 180, tableWidth: table.width, tableDepth: table.height, tableDiameter: table.width, tableShape: long ? 'long' : 'round', ...d });
  plan.clearances = { ...plan.clearances, front: 8 * FT, side: 4 * FT, rear: 4 * FT, centreAisle: 5 * FT, aisle: 4 * FT, rowsPerBlock: 0, wing: 4 * FT, perimeter: 0 };
  return plan;
}

const change: Record<SeatingControl, (plan: SeatingPlan) => void> = {
  seatsPerTable: (p) => void (p.seatsPerTable = Math.max(1, p.seatsPerTable! - 1)),
  crescent: (p) => void (p.crescent = true),
  seatSpacing: (p) => void (p.seatSpacing += 80),
  rowSpacing: (p) => void (p.rowSpacing += 240),
  centreAisle: (p) => void (p.clearances.centreAisle = 14 * FT),
  crossAisle: (p) => void (p.clearances.rowsPerBlock = 2),
  wing: (p) => void (p.clearances.wing = 12 * FT),
  wingAngle: (p) => {
    p.sections = [{ splay: -45, gap: p.clearances.wing }, { splay: 0, gap: 0 }, { splay: 45, gap: p.clearances.wing }];
  },
  stagger: (p) => void (p.stagger = !p.stagger),
  tablesAcross: (p) => void (p.block.tablesAcross = 2),
  sections: (p) => void (p.sectioning = { enabled: true, centre: 6, wing: 4 }),
  endChairs: (p) => void (p.banquet.endChairs = 2),
  rotate90: (p) => void (p.banquet.rotate90 = true),
  chairsBothSides: (p) => void (p.block.chairsBothSides = true),
};
const drawn = (plan: SeatingPlan) => {
  const s = solveSeating(plan, room);
  return JSON.stringify([s.seats.map((c) => [Math.round(c.x), Math.round(c.y), Math.round(c.rotation * 100)]), s.tables.map((t) => [Math.round(t.x), Math.round(t.y), Math.round(t.rotation * 100)]), s.notes]);
};

const styles: SeatingStyle[] = ['theatre', 'theatre-curved', 'chevron', 'schoolroom', 'banquet', 'cabaret', 'crescent', 'conference', 'u-shape', 'hollow-square', 'reception', 'perimeter'];
for (const style of styles) {
  for (const long of style === 'banquet' ? [false, true] : [undefined]) {
    const offered = seatingControls(style, { longTable: long ?? LONG.has(style) });
    const plain = drawn(base(style, long));
    for (const control of Object.keys(change) as SeatingControl[]) {
      const plan = base(style, long);
      change[control](plan);
      const moved = drawn(plan) !== plain;
      check(`${style}${long ? ' (long tables)' : ''}: ${control} ${offered.has(control) ? 'does something' : 'is turned off because it does nothing'}`, moved === offered.has(control));
    }
  }
}
// The gap beside a turned bank only shows once there is one.
check('the wing gap needs an angle', !seatingControls('theatre').has('wing') && seatingControls('theatre', { wingAngle: 30 }).has('wing'));

const stock = ['Banquet Round 60"', 'Round 72"', "6' x 18\"", "6' x 30\"", 'Cocktail 30"'];
check('classroom swaps rounds for long tables', tableForStyle('schoolroom', 'Banquet Round 60"', stock) === "6' x 18\"", tableForStyle('schoolroom', 'Banquet Round 60"', stock));
check('banquet swaps them back', tableForStyle('banquet', "6' x 18\"", stock) === 'Banquet Round 60"');
check('a suitable table is kept', tableForStyle('u-shape', "6' x 18\"", stock) === "6' x 18\"" && tableForStyle('banquet', 'Round 72"', stock) === 'Round 72"');
check('a reception stands at cocktail tables', tableForStyle('reception', 'Banquet Round 60"', stock) === 'Cocktail 30"');
check('8 at a 60, 10 at a 72', seatingDefaults('banquet', { width: 600, height: 600 }).seatsPerTable === 8 && seatingDefaults('banquet', { width: 720, height: 720 }).seatsPerTable === 10);
check('3 to a 6 ft classroom table, 4 to an 8 ft', seatingDefaults('schoolroom', { width: 720, height: 180 }).seatsPerTable === 3 && seatingDefaults('schoolroom', { width: 960, height: 180 }).seatsPerTable === 4);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
