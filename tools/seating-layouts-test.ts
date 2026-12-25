/**
 * Seating on a real plan: what a layout replaces, what it leaves alone, and
 * that one floor's seating never touches another's.
 *
 *   npx tsx tools/seating-layouts-test.ts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { Session } from '../src/main/session.js';
import {
  addStage,
  applySeating,
  clearManagedSeating,
  editFloors,
  openPlanModel,
  placedItems,
  planFloors,
  placedIdsForFloors,
  planModelView,
  resetPlanModel,
  savePlanModel,
  setActiveFloor,
  tagNewItemsWithFloor,
} from '../src/main/plan-model.js';
import { createBlankPlan } from '../src/format/blank.js';
import { addSeating } from '../src/format/seating.js';
import { createLabel } from '../src/format/annotate.js';
import { placeGear } from '../src/format/place.js';
import { indexDocument, measureNode } from '../src/format/edit.js';
import { UNITS_PER_FOOT as F, UNITS_PER_INCH as IN, walk } from '../src/format/rv.js';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n          ${String(detail)}`}`);
}

const dir = mkdtempSync(join(tmpdir(), 'gp-seating-'));
const path = join(dir, 'Seating.vd');
const CHAIR = 'Banquet Chair';
const ROUND = 'Banquet Round 60″';

async function plan(width = 60, depth = 40): Promise<Session> {
  const blank = createBlankPlan({ room: { width: width * F, depth: depth * F }, roomName: 'Hall', autoDimensions: 'imperial' });
  writeFileSync(path, blank.file!);
  rmSync(`${path}.groundplan`, { force: true });
  resetPlanModel();
  const session = new Session(path, readFileSync(path));
  await openPlanModel(path, session.loaded.document, 'imperial');
  session.checkpoint();
  return session;
}
const count = (s: Session, re: RegExp) => placedItems(s.loaded.document).filter((i) => re.test(i.name)).length;
const labels = (s: Session) => [...walk(s.loaded.document)].filter((n) => n.cls === 'RVLabel').map((n) => n.labels.join(' '));
const view = (s: Session) => planModelView(s, 'imperial');
const theater = { style: 'theatre' as const, focusX: 0, focusY: -26 * F, chairWidth: 18 * IN, chairDepth: 18 * IN };
const banquet = { ...theater, style: 'banquet' as const, tableWidth: 60 * IN, tableDepth: 60 * IN };

async function main(): Promise<void> {
  {
    const s = await plan();
    // A starting layout: chairs nobody placed with the panel, and its own note.
    addSeating(s.loaded.document, s.index, { kind: 'theatre', x: 0, y: 0, chair: CHAIR, rows: 10, perRow: 12, chairSize: { width: 18 * IN, height: 18 * IN } });
    createLabel(s.loaded.document, indexDocument(s.loaded.document), '120 Chairs', 20 * F, 15 * F);
    s.refresh();
    check('the panel says what a replace would take', view(s).seatingToReplace.chairs === 120, JSON.stringify(view(s).seatingToReplace));
    const done = applySeating(s, { ...theater, maxSeats: 80 }, CHAIR);
    s.refresh();
    check('Replace layout replaces a starting layout', done.ok && count(s, /chair/i) === 80, `${count(s, /chair/i)} chairs`);
    check('and says so', /Replaced 120 chairs/.test(done.note ?? ''), done.note);
    check('its chair-count note follows', labels(s).some((l) => l.includes('80 Chairs')) && !labels(s).some((l) => l.includes('120 Chairs')), labels(s).join('|'));
  }

  {
    const s = await plan();
    const doc = s.loaded.document;
    addSeating(doc, s.index, { kind: 'round', x: 0, y: 0, chair: CHAIR, table: ROUND, seats: 10 });
    placeGear(doc, indexDocument(doc), 'Table 6 ft x 30 in', 22 * F, 15 * F);
    placeGear(doc, indexDocument(doc), 'Mixer', -22 * F, 15 * F, { width: 3 * F, height: 2 * F });
    placeGear(doc, indexDocument(doc), CHAIR, -22 * F, 17 * F, { width: 18 * IN, height: 18 * IN });
    s.refresh();
    const round = placedItems(doc).find((i) => /round/i.test(i.name))!;
    createLabel(doc, indexDocument(doc), '01', round.x, round.y);
    s.refresh();
    const done = applySeating(s, { ...theater, maxSeats: 60 }, CHAIR);
    s.refresh();
    check('a bank of tables goes with its chairs', count(s, /round 60/i) === 0);
    check('a bare table and the chair at the console stay', count(s, /table 6/i) === 1 && count(s, /chair/i) === 61, `${count(s, /chair/i)}`);
    check('table numbers go with their tables', !labels(s).some((l) => /\b01\b/.test(l)) && /1 table number went/.test(done.note ?? ''), done.note);
  }

  {
    const s = await plan();
    applySeating(s, { ...banquet, maxSeats: 5000, seatsPerTable: 8 }, CHAIR, ROUND);
    s.refresh();
    const v = view(s);
    check('the counts are what is drawn', v.seatingStatus?.chairs === count(s, /chair/i) && v.seatingStatus?.tables === count(s, /round/i), JSON.stringify(v.seatingStatus));
    check('the target typed is remembered', v.seatingSpine?.maxSeats === 5000);
    check('a bank reports chairs and tables apart', v.seatingBanks[0]!.chairs === 8 * v.seatingBanks[0]!.tables);
  }

  {
    // Two floors. Each keeps its own layout; a stage downstairs is not upstairs.
    const s = await plan();
    addStage(s, -12 * F, -20 * F, 24 * F, 8 * F, 24 * IN);
    s.refresh();
    applySeating(s, { ...theater, maxSeats: 100 }, CHAIR);
    s.refresh();
    const ground = view(s).seatingSpine!.managedIds.length;
    editFloors(s, { op: 'add' } as never, 'imperial');
    const [first, second] = planFloors();
    setActiveFloor(second!.id);
    check('an empty upper floor has nothing to replace', view(s).seatingToReplace.chairs === 0 && view(s).seatingSpine === null);
    const before = placedIdsForFloors(s)!;
    const up = applySeating(s, { ...theater, maxSeats: 5000 }, CHAIR);
    s.refresh();
    tagNewItemsWithFloor(s, before);
    const upstairs = up.created!.length;
    check('it fills as an empty room', upstairs > 200, `${upstairs} chairs`);
    check('the floor below keeps its chairs', count(s, /chair/i) === ground + upstairs);
    setActiveFloor(first!.id);
    check('the first floor still has its own layout', view(s).seatingSpine?.managedIds.length === ground);
    applySeating(s, { ...theater, maxSeats: 50 }, CHAIR);
    s.refresh();
    check('Update on the first floor changes the first floor', count(s, /chair/i) === 50 + upstairs, `${count(s, /chair/i)}`);
    writeFileSync(path, s.file());
    s.markSaved(readFileSync(path), s.body());
    await savePlanModel(path, s.body());
    resetPlanModel();
    const again = new Session(path, readFileSync(path));
    await openPlanModel(path, again.loaded.document, 'imperial');
    check('both layouts reopen', view(again).seatingSpine?.managedIds.length === 50, `${view(again).seatingSpine?.managedIds.length}`);
    setActiveFloor(planFloors()[1]!.id);
    check('upstairs too', view(again).seatingSpine?.managedIds.length === upstairs, `${view(again).seatingSpine?.managedIds.length}`);
    clearManagedSeating(planFloors()[1]!.id);
    check('clearing upstairs forgets only upstairs', view(again).seatingSpine === null);
    setActiveFloor(planFloors()[0]!.id);
    check('and leaves the first floor', view(again).seatingSpine !== null);
  }

  {
    // The first placement and the next Update draw the same table and chair.
    const s = await plan();
    const seed = placeGear(s.loaded.document, s.index, ROUND, 5000 * F, 0, { width: 60 * IN, height: 60 * IN });
    s.refresh();
    const sizes = (): string => placedItems(s.loaded.document).filter((i) => /round/i.test(i.name) && i.x < 1000 * F).slice(0, 1).map((i) => `${Math.round(i.width)}x${Math.round(i.depth)}`).join();
    const ids = { table: seed.created![0] };
    applySeating(s, { ...banquet, maxSeats: 40, seatsPerTable: 8 }, CHAIR, ROUND, ids);
    s.refresh();
    const first = sizes();
    applySeating(s, { ...banquet, maxSeats: 40, seatsPerTable: 8 }, CHAIR, ROUND);
    s.refresh();
    check('Update draws the tables the first placement drew', first !== '' && first === sizes(), `${first} then ${sizes()}`);
    const table = [...walk(s.loaded.document)].find((n) => n.cls === 'RVShape' && n.labels.some((l) => /round/i.test(l)))!;
    check('a 60" round is 60" wide', Math.abs(measureNode(table).width - 600) < 30, measureNode(table).width);
  }
}

main()
  .catch((err) => check('ran', false, err instanceof Error ? err.stack : err))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
