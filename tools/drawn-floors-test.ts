/**
 * Lines and shapes drawn on the plan stand on a floor, like items: the one
 * being edited when they were drawn, and it stays with them when they move.
 *   npx tsx tools/drawn-floors-test.ts
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addRoot, moveNode } from '../src/format/edit.js';
import { otherFloorIds } from '../src/format/floors.js';
import { createSegment } from '../src/format/synthesize.js';
import { assignFloor, editFloors, floorsInfo, openPlanModel, overrideKeysById, placedIdsForFloors, rekeyOverrides, savePlanModel, setActiveFloor, tagNewItemsWithFloor } from '../src/main/plan-model.js';
import { Session } from '../src/main/session.js';
import { fixturePlanBuffer } from './test-fixture.js';

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'drawn-floors-'));
  const path = join(dir, 'Plan.rv4');
  const body = fixturePlanBuffer();
  writeFileSync(path, body);
  const session = new Session(path, body);
  const doc = session.loaded.document;
  await openPlanModel(path, doc, 'imperial');
  const line = (y: number) => {
    const made = createSegment(doc, { cls: 'RVSegmentLine', points: [{ x: -400, y }, { x: 400, y }] });
    assert.ok(made.ok && made.node, made.reason);
    assert.ok(addRoot(doc, made.node).ok);
    return made.node;
  };
  const low = line(100);
  assert.ok(editFloors(session, { op: 'add' }, 'imperial').ok);
  const upper = floorsInfo(session).floors.at(-1)!;
  assert.ok(setActiveFloor(upper.id).ok);
  assert.ok(otherFloorIds(floorsInfo(session)).includes(low.id), 'a line on floor 1 fades on floor 2');

  const before = placedIdsForFloors(session)!;
  const high = line(-300);
  tagNewItemsWithFloor(session, before);
  const floorOf = (id: number) => floorsInfo(session).items.find((it) => it.id === id)?.floor;
  assert.equal(floorOf(high.id), upper.id, 'a line drawn on floor 2 belongs to it');
  assert.notEqual(floorOf(low.id), upper.id);

  const keys = overrideKeysById(session)!;
  assert.ok(moveNode(doc, high, 120, 60).ok);
  rekeyOverrides(session, keys);
  assert.equal(floorOf(high.id), upper.id, 'and still does after a move');

  assert.ok(assignFloor(session, [low.id], upper.id, 'imperial').ok, 'a line can be put on another floor');
  assert.equal(floorOf(low.id), upper.id);
  await savePlanModel(path, body);
  await openPlanModel(path, doc, 'imperial');
  assert.equal(floorOf(high.id), upper.id, 'kept in the file');
  rmSync(dir, { recursive: true, force: true });
  console.log('drawn-floors: ok');
}
void main();
