/**
 * A renamed item keeps the look and the height it had, on the plan and in the
 * inventory, unless the new name says it is something else.
 *   npx tsx tools/rename-test.ts
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renameNode } from '../src/format/edit.js';
import { buildScene } from '../src/format/scene.js';
import { walk } from '../src/format/rv.js';
import { emptyInventory, mergeItems, updateInventoryItem } from '../src/inventory/model.js';
import { captureModelForUndo, itemLooks, openPlanModel, placedItems, renameItem, restoreModelFromUndo, savePlanModel } from '../src/main/plan-model.js';
import { Session } from '../src/main/session.js';
import { readRoom } from '../src/renderer/src/gear3d/placement.js';
import { lookKept } from '../src/renderer/src/keep-look.js';
import { fixturePlanBuffer } from './test-fixture.js';

let failures = 0;
function check(label: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) {
    failures++;
    console.error(`  FAIL  ${label} ${String(detail)}`);
  }
}

check('a number after the name changes nothing', lookKept('Zebra case', 'Zebra case 2') === null);
check('a case called something else stays a case', lookKept('Zebra case', 'Client props') === 'Zebra case');
check('a name that says another kind of thing is believed', lookKept('Zebra case', 'Banquet chair') === null);
check('a size in the name is believed', lookKept("Pipe and Drape 10' x 8'", "Pipe and Drape 10' x 16'") === null);
check('more boxes in an array are believed', lookKept('Kiva II x4', 'Kiva II x8') === null);

const inventory = emptyInventory();
mergeItems(inventory, [{ name: 'Zebra case', sizeSource: 'unknown' }] as never, new Date(), { id: 't', type: 'manual', label: 't' });
const item = inventory.items[0]!;
updateInventoryItem(inventory, item.id, { name: 'Client props' });
check('the inventory item remembers', item.looksLike === 'Zebra case');
updateInventoryItem(inventory, item.id, { name: 'Client props B' });
check('also over a second rename', item.looksLike === 'Zebra case');
updateInventoryItem(inventory, item.id, { name: 'Zebra case' });
check('back to its own name, nothing to remember', item.looksLike === undefined);

async function main() {
  const dir = mkdtempSync(join(tmpdir(), 'rename-'));
  const path = join(dir, 'Plan.rv4');
  const body = fixturePlanBuffer();
  writeFileSync(path, body);
  const session = new Session(path, body);
  const doc = session.loaded.document;
  await openPlanModel(path, doc, 'imperial');
  const node = [...walk(doc)].find((n) => n.cls === 'RVShape' && n.fields.nameAt != null)!;
  renameNode(doc, node, 'Work case');
  const at = () => placedItems(doc).find((i) => i.nodeId === node.id)!;
  const kind = () => {
    const scene = buildScene(doc);
    scene.looks = itemLooks(session);
    return readRoom(scene).items.find((i) => i.id === node.id);
  };
  const before = { ...at() };
  const kindBefore = kind()?.kind;
  const saved = captureModelForUndo();
  check('renamed', renameItem(session, node, 'Client props', 'imperial').ok && at().name === 'Client props');
  check('same height', at().top === before.top && before.top > 0, `${before.top} ${at().top}`);
  check('same thing in 3D, under its new name', kind()?.kind === kindBefore && kindBefore === 'road-case' && kind()?.called === 'Client props', `${kindBefore} ${JSON.stringify(kind())}`);
  await savePlanModel(path, body);
  await openPlanModel(path, doc, 'imperial');
  check('kept in the file', itemLooks(session)?.[node.id] === 'Work case');
  renameNode(doc, node, 'Work case');
  restoreModelFromUndo(saved, doc);
  check('undo takes it off', itemLooks(session) === undefined && at().top === before.top);
  rmSync(dir, { recursive: true, force: true });
  console.log(failures ? `rename-test: ${failures} failed` : 'rename-test: all passed');
  process.exit(failures ? 1 : 0);
}
void main();
