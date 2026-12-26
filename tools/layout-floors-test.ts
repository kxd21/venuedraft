/**
 * A saved layout comes back as it was: the stage the same way round, no second
 * copy of what already stands there, and every floor's things on their floor.
 * Changing floors keeps the plan sound: stairs fit, nothing leads nowhere.
 *
 *   npx tsx tools/layout-floors-test.ts
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { Session } from '../src/main/session.js';
import {
  activeFloorId, addFloorLink, addStage, editFloors, floorItemIds, floorsInfo, heightsHeld, holdHeights, itemLevels, openPlanModel, overrideKeysById, rekeyOverrides, removePieces, setElevations,
  placedIdsForFloors, placedItems, planFloors, resetPlanModel, setActiveFloor, stageNodeIds, tagNewItemsWithFloor,
} from '../src/main/plan-model.js';
import { findShowFixes } from '../src/main/fix-plan.js';
import { createBlankPlan } from '../src/format/blank.js';
import { addSeating } from '../src/format/seating.js';
import { placeGear } from '../src/format/place.js';
import { indexDocument } from '../src/format/edit.js';
import { emptyInventory, mergeItems } from '../src/inventory/model.js';
import { applyFullLayoutRecipe, layoutOfPlan } from '../src/inventory/apply-layout.js';
import { autoNumberTables } from '../src/format/table-ops.js';
import { UNITS_PER_FOOT as F, UNITS_PER_INCH as IN, walk } from '../src/format/rv.js';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n          ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
}
const stock = () => {
  const inventory = emptyInventory();
  mergeItems(inventory, [
    { name: 'Banquet Chair', width: 18 * IN, height: 18 * IN },
    { name: 'Banquet Round 60"', width: 60 * IN, height: 60 * IN },
  ]);
  return inventory;
};
const dir = mkdtempSync(join(tmpdir(), 'gp-layout-floors-'));
const path = join(dir, 'Plan.vd');
async function plan(): Promise<Session> {
  const blank = createBlankPlan({ room: { width: 60 * F, depth: 40 * F }, roomName: 'Hall', autoDimensions: 'imperial' });
  writeFileSync(path, blank.file!);
  rmSync(`${path}.groundplan`, { force: true });
  resetPlanModel();
  const session = new Session(path, readFileSync(path));
  await openPlanModel(path, session.loaded.document, 'imperial');
  return session;
}
/** An edit as the app makes it: what it adds goes on the floor being edited. */
function edit(s: Session, run: () => unknown): void {
  const before = placedIdsForFloors(s);
  const keyed = overrideKeysById(s);
  run();
  s.refresh();
  if (keyed) rekeyOverrides(s, keyed);
  if (before) tagNewItemsWithFloor(s, before);
}
const chairs = (s: Session, kind: 'theatre' | 'round', x: number, y: number) =>
  edit(s, () => addSeating(s.loaded.document, indexDocument(s.loaded.document), {
    kind, x, y, chair: 'Banquet Chair', table: 'Banquet Round 60"', seats: 8, rows: 2, perRow: 5,
    chairSize: { width: 18 * IN, height: 18 * IN }, tableSize: { width: 60 * IN, height: 60 * IN },
  }));
/** Name, spot and floor of everything placed. */
const list = (s: Session) => {
  const info = floorsInfo(s);
  const name = new Map(info.floors.map((f) => [f.id, f.name]));
  const on = new Map(info.items.map((i) => [i.id, `${name.get(i.floor)}${i.toFloor ? `>${name.get(i.toFloor)}` : ''}`]));
  return placedItems(s.loaded.document).map((i) => `${i.name} ${Math.round(i.x / 5)},${Math.round(i.y / 5)} ${on.get(i.nodeId) ?? ''}`).sort();
};
const put = (s: Session) => applyFullLayoutRecipe(s, layoutOfPlan(s), { inventory: stock(), replaceExistingSeating: true });

async function main(): Promise<void> {
  {
    // Fix this show took out the chairs upstairs as second drawings of the ones below.
    const s = await plan();
    chairs(s, 'theatre', 0, 0);
    editFloors(s, { op: 'add', name: 'Balcony', elevation: 14 * F }, 'imperial');
    setActiveFloor('Balcony');
    chairs(s, 'theatre', 0, 0);
    check('chairs right above chairs are not drawn twice', findShowFixes(s.scene, itemLevels(s)).removed.length === 0 && findShowFixes(s.scene).removed.length === 10);
    chairs(s, 'theatre', 0, 0);
    check('a second set on the same floor still is', findShowFixes(s.scene, itemLevels(s)).removed.length === 10);
    const [first] = findShowFixes(s.scene, itemLevels(s)).removed;
    setElevations(s, [first!.id], 3 * F, 'imperial');
    check('nor is one stacked at its own height', findShowFixes(s.scene, itemLevels(s)).removed.length === 9);
  }
  {
    // Chairs right above chairs: replacing the seating downstairs leaves the ones upstairs upstairs.
    const s = await plan();
    chairs(s, 'theatre', 0, 0);
    editFloors(s, { op: 'add', name: 'Balcony', elevation: 14 * F }, 'imperial');
    setActiveFloor('Balcony');
    chairs(s, 'theatre', 0, 0);
    const layout = layoutOfPlan(s);
    chairs(s, 'theatre', 0, 0); // a third set on the spot, also upstairs
    setActiveFloor('Floor 1');
    const down = [...floorItemIds(s)!];
    const keyed = overrideKeysById(s)!;
    removePieces(s, down);
    check('chairs upstairs stay upstairs when the ones below go', down.length === 10 && floorItemIds(s)!.size === 0, [down.length, floorItemIds(s)!.size, list(s)]);
    rekeyOverrides(s, keyed);
    check('and still do at the end of the edit', floorItemIds(s)!.size === 0 && list(s).every((x) => x.endsWith('Balcony')), list(s));
    const all = overrideKeysById(s)!;
    removePieces(s, placedItems(s.loaded.document).map((i) => i.nodeId));
    rekeyOverrides(s, all);
    chairs(s, 'theatre', 0, 0);
    check('a chair set where an upstairs one was deleted stays downstairs', list(s).length === 10 && list(s).every((x) => x.endsWith('Floor 1')), list(s));
    setActiveFloor('Balcony');
    chairs(s, 'theatre', 0, 0);
    const done = applyFullLayoutRecipe(s, layout, { inventory: stock(), replaceExistingSeating: true });
    s.refresh();
    check('a two-floor layout replaces the chairs of both floors', done.ok && list(s).length === 20 && list(s).filter((x) => x.endsWith('Balcony')).length === 10, [done.reason, list(s)]);
  }
  {
    const s = await plan();
    chairs(s, 'round', 0, 0);
    const tables = placedItems(s.loaded.document).filter((i) => /Round/.test(i.name)).map((i) => i.nodeId);
    autoNumberTables(s.loaded.document, s.index, tables, {});
    s.refresh();
    const numbers = () => [...walk(s.loaded.document)].filter((n) => n.cls === 'RVLabel' && n.labels.some((l) => /^\d+$/.test(l))).length;
    const before = numbers();
    const again = put(s);
    check('table numbers come back once, not on top of the old ones', again.ok && before === tables.length && numbers() === before, [before, numbers(), again.reason]);
  }
  for (const stairs of [['front'], ['back'], ['left', 'right']] as const) {
    const s = await plan();
    addStage(s, -8 * F, -20 * F, 16 * F, 8 * F, 24 * IN, { back: { depth: 8 * F, height: 16 * IN }, stairs: [...stairs] });
    s.refresh();
    chairs(s, 'theatre', 0, 6 * F);
    const was = list(s);
    const saved = layoutOfPlan(s);
    const t = await plan();
    const back = applyFullLayoutRecipe(t, saved, { inventory: stock(), replaceExistingSeating: true });
    t.refresh();
    check(`a stage with steps ${stairs.join(' and ')} comes back the same way round`, back.ok && JSON.stringify(was) === JSON.stringify(list(t)), [was.filter((x) => /stage/i.test(x)), list(t).filter((x) => /stage/i.test(x))]);
    check('and so do its levels', JSON.stringify(layoutOfPlan(t).stage) === JSON.stringify(saved.stage), [saved.stage, layoutOfPlan(t).stage]);
  }

  {
    const s = await plan();
    for (const [name, x] of [['Center LED Wall 15.7\' W x 8.9\' H', 0], ['SR LED Wing', -14 * F], ['SL LED Wing', 14 * F]] as const) {
      placeGear(s.loaded.document, indexDocument(s.loaded.document), name, x, -18 * F, { width: 8 * F, height: 6 * IN });
    }
    s.refresh();
    chairs(s, 'theatre', 0, 6 * F);
    const was = list(s);
    const again = put(s);
    s.refresh();
    check('a layout put back on its own plan doubles nothing', again.ok && JSON.stringify(was) === JSON.stringify(list(s)), [again.reason, list(s).filter((x) => /LED/.test(x))]);
    check('and says the walls were there', /3 pieces of gear already there/.test(again.status ?? ''), again.status);
  }

  {
    const s = await plan();
    addStage(s, -8 * F, -20 * F, 16 * F, 8 * F, 24 * IN, { stairs: ['front'] });
    s.refresh();
    chairs(s, 'round', -20 * F, 10 * F);
    editFloors(s, { op: 'add', name: 'Balcony', elevation: 14 * F }, 'imperial');
    chairs(s, 'theatre', 15 * F, 10 * F);
    addFloorLink(s, { kind: 'stair', x: 0, y: 5 * F }, 'imperial');
    s.refresh();
    const was = list(s);
    const saved = JSON.parse(JSON.stringify(layoutOfPlan(s)));
    const t = await plan();
    const back = applyFullLayoutRecipe(t, saved, { inventory: stock(), replaceExistingSeating: true });
    t.refresh();
    check('a two-floor layout makes its floors', planFloors().map((f) => `${f.name} ${f.elevation / F}`).join() === 'Floor 1 0,Balcony 14', planFloors());
    check('and puts everything on its own floor', back.ok && JSON.stringify(was) === JSON.stringify(list(t)), [back.reason, was.filter((x) => !list(t).includes(x)), list(t).filter((x) => !was.includes(x))]);
    const twice = put(t);
    t.refresh();
    check('put on again it replaces itself, floor by floor', twice.ok && JSON.stringify(was) === JSON.stringify(list(t)), [twice.reason, list(t).length, was.length]);

    // Edit stage from upstairs: the stage is still the one downstairs.
    setActiveFloor('Balcony');
    const deck = stageNodeIds(t);
    check('the stage is found with its steps', deck.length === 2 && !floorItemIds(t)!.has(deck[0]!), deck);
    check('another floor at the same height is turned down', !editFloors(t, { op: 'update', floor: 'Balcony', elevation: 0 }, 'imperial').ok && planFloors()[1]!.elevation === 14 * F);
    const lower = editFloors(t, { op: 'update', floor: 'Balcony', elevation: 7 * F }, 'imperial');
    t.refresh();
    const stairs = placedItems(t.loaded.document).filter((i) => /^Staircase/.test(i.name));
    check('stairs are drawn for the new height', lower.ok && stairs.length === 1 && /\(12 steps\)/.test(stairs[0]!.name) && floorsInfo(t).items.some((i) => i.id === stairs[0]!.nodeId && i.toFloor), stairs.map((i) => i.name));
    holdHeights();
    check('floors wait for Save', heightsHeld());
    const gone = editFloors(t, { op: 'remove', floor: 'Balcony', withItems: true }, 'imperial');
    t.refresh();
    check('a floor goes with its things and the stairs to it', gone.ok && activeFloorId() === null && list(t).length === was.length - 11 && !list(t).some((x) => /Staircase/.test(x)), [gone, list(t)]);
  }
  {
    // New stairs stand clear: where only a quarter turn fits, they are turned.
    const s = await plan();
    editFloors(s, { op: 'add', name: 'Up', elevation: 20 * F }, 'imperial');
    setActiveFloor(planFloors()[0]!.id);
    const block = (x: number, y: number, w: number, h: number) => {
      edit(s, () => placeGear(s.loaded.document, indexDocument(s.loaded.document), `Case ${x},${y}`, x * F, y * F, { width: w * F, height: h * F }));
    };
    // Leaves a 7 ft lane down the right side and nothing else.
    block(-3.5, 0, 53, 40);
    const stair = addFloorLink(s, { kind: 'stair', x: 0, y: 0, findRoom: true }, 'imperial');
    s.refresh();
    const made = placedItems(s.loaded.document).find((i) => i.nodeId === stair.created?.[0])!;
    check('stairs take the clear lane, turned to fit', !!made && made.x - made.width / 2 >= 23 * F - 1 && made.x + made.width / 2 <= 30 * F + 1 && made.depth > 25 * F, made);
    block(26.5, 0, 7, 40);
    const lift = addFloorLink(s, { kind: 'elevator', x: 0, y: 0, findRoom: true }, 'imperial');
    check('a full room still gets one', lift.ok);
  }
}

main()
  .catch((err) => check('ran', false, err instanceof Error ? err.stack : err))
  .finally(() => {
    rmSync(dir, { recursive: true, force: true });
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  });
