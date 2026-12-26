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
  createPolygonalRoom,
  currentStageBuild,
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
import { indexDocument, measureNode, rotateNode } from '../src/format/edit.js';
import { emptyInventory, mergeItems } from '../src/inventory/model.js';
import { recipeCatalogueStub, type LayoutRecipe } from '../src/inventory/layout-recipe.js';
import { applyFullLayoutRecipe, type ApplyFullLayoutOptions } from '../src/inventory/apply-layout.js';
import { exportLayoutRecipe } from '../src/inventory/export-layout-recipe.js';
import { loadLayoutKit } from '../src/inventory/layout-kits.js';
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

const kit = (id: string): LayoutRecipe => loadLayoutKit('/nonexistent', `bundled:${id}`)!;
/** Applies a template the way the app does: seats and the last template go, the rest stays. */
function apply(s: Session, recipe: LayoutRecipe, more: Partial<ApplyFullLayoutOptions> = {}) {
  const inventory = emptyInventory();
  mergeItems(inventory, recipeCatalogueStub(recipe));
  return applyFullLayoutRecipe(s, recipe, { inventory, replaceExistingSeating: true, ...more });
}
const spots = (s: Session) =>
  placedItems(s.loaded.document)
    .map((i) => ({ name: i.name, x: i.x, y: i.y, turn: Math.round(i.rotation) % 360 }));
type Spot = ReturnType<typeof spots>[number];
const near = (a: Spot, b: Spot) => a.name === b.name && Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3 && a.turn === b.turn;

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
    apply(s, kit('banquet-120'));
    s.refresh();
    const had = labels(s).some((l) => l.includes('BANQUET'));
    applySeating(s, { ...theater, maxSeats: 60 }, CHAIR);
    s.refresh();
    check('the word BANQUET goes with the banquet', had && !labels(s).some((l) => l.includes('BANQUET')), labels(s).join('|'));
    check('and nothing else that is written', labels(s).filter((l) => /ft/.test(l)).length === 4, labels(s).join('|'));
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

  {
    // One template after another.
    const s = await plan(90, 70);
    const doc = s.loaded.document;
    placeGear(doc, s.index, "LED wall 16' x 9'", 0, 30 * F, { width: 16 * F, height: 1 * F });
    createLabel(doc, indexDocument(doc), 'Fire exit', 40 * F, 30 * F);
    s.refresh();
    const first = apply(s, kit('general-session-300'));
    check('the first template lands', first.ok && first.chairsPlaced === 300, first.reason ?? first.status);
    check('and is named as what the next one takes', view(s).kit?.stages === 3 && view(s).kit?.gear === 10 && view(s).kit?.notes === 7, JSON.stringify(view(s).kit));
    const second = apply(s, kit('banquet-120'));
    check('the second replaces its seats', second.ok && count(s, /chair/i) === 120, `${count(s, /chair/i)}`);
    check('its stage and gear', count(s, /^(Tiered )?Stage/) === 1 && count(s, /speaker|camera/i) === 0, JSON.stringify(spots(s)).slice(0, 400));
    check('and its notes', !labels(s).some((l) => /SCREEN L|VIDEO WORLD|300 Chairs/.test(l)), labels(s).join('|'));
    check("the user's LED wall and label stay", count(s, /LED wall/) === 1 && labels(s).some((l) => /Fire exit/.test(l)));
  }

  {
    // A stage of the user's own stays the stage; no table lands on it.
    const s = await plan(60, 40);
    addStage(s, -12 * F, -20 * F, 24 * F, 12 * F, 24 * IN);
    s.refresh();
    const own = placedItems(s.loaded.document).find((i) => /^Stage/.test(i.name))!;
    const done = apply(s, kit('banquet-120'));
    const items = placedItems(s.loaded.document);
    check('one stage, the user own', items.filter((i) => /^Stage/.test(i.name)).length === 1 && /Kept your stage/.test(done.status ?? ''), done.status);
    const on = items.filter((i) => /chair|round/i.test(i.name) && Math.abs(i.x - own.x) < own.width / 2 && Math.abs(i.y - own.y) < own.depth / 2);
    check('nothing sits on it', on.length === 0, on.length);
    check('whole tables were left out', count(s, /chair/i) === 10 * count(s, /round/i) && done.chairsPlaced === count(s, /chair/i), `${count(s, /chair/i)} at ${count(s, /round/i)}`);
  }

  {
    // An L-shaped room: nobody sits outside it.
    const s = await plan(60, 40);
    const corners = [[-30, -20], [30, -20], [30, 0], [0, 0], [0, 20], [-30, 20]].map(([x, y]) => ({ x: x! * F, y: y! * F }));
    createPolygonalRoom(s, corners, 'imperial');
    s.refresh();
    const done = apply(s, kit('banquet-120'));
    const out = placedItems(s.loaded.document).filter((i) => /chair|round/i.test(i.name) && i.x > 0 && i.y > 0);
    check('no seat outside an L-shaped room', done.ok && out.length === 0 && done.chairsPlaced < 120, `${out.length} outside, ${done.chairsPlaced} placed`);
    check('and it says how many were left out', /left out/.test(done.status ?? ''), done.status);
  }

  {
    const s = await plan(30, 18);
    apply(s, kit('boardroom-20'));
    const items = placedItems(s.loaded.document);
    const chairs = items.filter((i) => /chair/i.test(i.name));
    const tables = items.filter((i) => /30/.test(i.name) && !/chair/i.test(i.name));
    check('Boardroom for 20 seats 20', chairs.length === 20, chairs.length);
    const clash = chairs.filter((c) => tables.some((t) => Math.abs(c.x - t.x) < (c.width + t.width) / 2 - 10 && Math.abs(c.y - t.y) < (c.depth + t.depth) / 2 - 10));
    check('round one table, no chair on it', tables.length === 6 && clash.length === 0, `${tables.length} tables, ${clash.length} clashes`);
  }

  {
    // Its back row passes close to the console: those chairs are seats too.
    const s = await plan(60, 56);
    apply(s, kit('classroom-96'));
    s.refresh();
    check('every seat of a template is counted', view(s).floorSeating.chairs === 96, view(s).floorSeating.chairs);
    apply(s, kit('banquet-120'));
    s.refresh();
    check('one template replacing another leaves no old chair', count(s, /chair/i) === 120, count(s, /chair/i));
  }

  for (const id of ['classroom-96', 'general-session-300', 'banquet-120', 'boardroom-20', 'arena-floor']) {
    // Saved as a template and put back, a plan is the plan it was.
    const recipe = kit(id);
    const s = await plan(recipe.room!.widthFt, recipe.room!.depthFt);
    apply(s, recipe);
    s.refresh();
    const before = spots(s);
    const notes = labels(s).length;
    const saved = exportLayoutRecipe(s.loaded.document, placedItems(s.loaded.document), currentStageBuild());
    const t = await plan(recipe.room!.widthFt, recipe.room!.depthFt);
    const back = apply(t, saved);
    const after = spots(t);
    const odd = [...before.filter((x) => !after.some((y) => near(x, y))), ...after.filter((x) => !before.some((y) => near(x, y)))];
    check(`${id} comes back as it was saved`, back.ok && before.length === after.length && odd.length === 0 && notes === labels(t).length, back.reason ?? `${before.length} then ${after.length}: ${JSON.stringify(odd.slice(0, 4))}, labels ${notes} then ${labels(t).length}`);
    check(`${id} is filed under ${recipe.setup ?? 'Banquet'}`, saved.setup === ({ 'classroom-96': 'Classroom', 'banquet-120': 'Banquet', 'boardroom-20': 'Boardroom' }[id] ?? 'Theater'), saved.setup);
  }

  {
    // The library the app ships draws its chair from a Room Viewer shape
    // library, whose definitions carry no name of their own.
    const recipe = kit('general-session-300');
    const inventory = emptyInventory();
    mergeItems(inventory, recipeCatalogueStub(recipe));
    const name = 'Chair 20.5W X 23.23D';
    const chair = inventory.items.find((i) => i.name === name)!;
    chair.symbolPath = join(import.meta.dirname, '../resources/starter-inventory/inventory-assets/d1a97b95b4d7200dee3bfbe3212745262a036f4247a886217fe95a3d1a067cb2.lib');
    chair.symbolName = name;
    const s = await plan(115, 85);
    const reply = applyFullLayoutRecipe(s, recipe, { inventory });
    check('chairs drawn from the shipped library can be counted', reply.ok && placedItems(s.loaded.document).filter((i) => i.name === name).length === 300, reply.reason);
  }

  {
    // A reception has tables and no chairs, and is still a layout.
    const s = await plan();
    const poser = placeGear(s.loaded.document, s.index, 'Cocktail Table 30"', 0, 0, { width: 30 * IN, height: 30 * IN });
    s.refresh();
    const laid = applySeating(s, { ...theater, style: 'reception', maxSeats: 60, tableWidth: 30 * IN, tableDepth: 30 * IN }, CHAIR, 'Cocktail Table 30"');
    s.refresh();
    const before = planModelView(s, 'imperial').floorSeating;
    const refused = apply(s, kit('banquet-120'), { replaceExistingSeating: false });
    check('a template does not drop onto a reception', poser.ok && laid.ok && before.tables > 0 && !refused.ok && /layout of \d+ tables/.test(refused.reason ?? ''), refused.reason ?? JSON.stringify([laid, before]));
  }

  {
    // An item no library lists is drawn at its size, not a reason to refuse.
    const s = await plan();
    placeGear(s.loaded.document, s.index, "Elevator 7' x 7'", 10 * F, 0, { width: 7 * F, height: 7 * F });
    s.refresh();
    const saved = exportLayoutRecipe(s.loaded.document, placedItems(s.loaded.document));
    const t = await plan();
    const back = applyFullLayoutRecipe(t, saved, { inventory: emptyInventory() });
    const lift = placedItems(t.loaded.document).find((i) => /elevator/i.test(i.name));
    check('a plan with an elevator comes back', back.ok && !!lift && Math.abs(lift.width - 7 * F) < 20, back.reason ?? lift?.width);
  }

  {
    // A layout fitted to another room brings its show, not its own doors and room names.
    const s = await plan();
    const laid = applyFullLayoutRecipe(s, {
      ...(exportLayoutRecipe(s.loaded.document, placedItems(s.loaded.document))),
      room: { widthFt: 200, depthFt: 200 },
      gear: [
        { name: 'Door - Double', xFt: 99, yFt: 0, widthFt: 6, depthFt: 6 },
        { name: 'Lectern', xFt: 0, yFt: 0, widthFt: 2, depthFt: 2 },
      ],
      labels: [
        { text: 'OLD FOYER', xFt: 105, yFt: 0 },
        { text: 'FOH', xFt: 10, yFt: 10 },
      ],
    } as LayoutRecipe, { inventory: emptyInventory() });
    const text = [...walk(s.loaded.document)].filter((n) => n.cls === 'RVLabel').flatMap((n) => n.labels).join(' ');
    const names = placedItems(s.loaded.document).map((i) => i.name).join(' ');
    check('a layout fitted to another room leaves its old doors and room names behind', laid.ok && /Lectern/.test(names) && !/Door/.test(names) && /FOH/.test(text) && !/FOYER/.test(text), `${laid.reason} ${names} ${text}`);
  }

  {
    // Older AI plans saved a chair's turn mirrored to its drawing: the chair
    // below and right of a table still has to come back facing the table.
    const s = await plan();
    placeGear(s.loaded.document, s.index, 'Round 60"', 0, 0, { width: 5 * F, height: 5 * F });
    s.refresh();
    const chair = placeGear(s.loaded.document, s.index, CHAIR, 1.1 * F, -3.4 * F, { width: 1.5 * F, height: 1.5 * F }).created![0]!;
    s.refresh();
    rotateNode(s.loaded.document, s.index.byId.get(chair)!, (18 * Math.PI) / 180);
    s.refresh();
    const items = placedItems(s.loaded.document);
    const turn = (rotation?: number) =>
      exportLayoutRecipe(s.loaded.document, items.map((i) => (rotation != null && i.nodeId === chair ? { ...i, rotation } : i))).seating[0]!.chairsAt![0]![2];
    check('a saved layout keeps a chair facing its table', Math.abs(turn() - 18) < 0.5 && Math.abs(turn(198) - 18) < 0.5, `${turn()} ${turn(198)}`);
  }
}

main()
  .catch((err) => check('ran', false, err instanceof Error ? err.stack : err))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
