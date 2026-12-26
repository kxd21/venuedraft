/**
 * A height or an aim set by hand is part of the plan: it waits for Save, one
 * undo takes it back, and closing without saving leaves the old height.
 *   npx tsx tools/heights-unsaved-test.ts
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { companionPathFor } from '../src/format/companion.js';
import {
  captureModelForUndo, heightsHeld, holdHeights, openPlanModel, restoreModelFromUndo, savePlanModel, setInstanceElevation, companionSnapshot, persistSavedViews, setPatchList,
} from '../src/main/plan-model.js';
import { Session } from '../src/main/session.js';
import { fixturePlanBuffer } from './test-fixture.js';

let failures = 0;
function check(label: string, ok: boolean): void {
  if (!ok) {
    failures++;
    console.error(`  FAIL  ${label}`);
  }
}
async function main() {
const dir = mkdtempSync(join(tmpdir(), 'heights-'));
const path = join(dir, 'Plan.rv4');
const body = fixturePlanBuffer();
writeFileSync(path, body);
const session = new Session(path, body);
await openPlanModel(path, session.loaded.document, 'imperial');
const KEY = 'Speaker@100,200';
const height = () => companionSnapshot()?.overrides.find((o) => o.key === KEY)?.elevation;
const onDisk = () => (existsSync(companionPathFor(path)) ? readFileSync(companionPathFor(path), 'utf8') : '');

check('nothing held on open', !heightsHeld());
const before = captureModelForUndo();
check('height set', setInstanceElevation(session, KEY, 960, 'imperial').ok);
holdHeights();
check('height waits for Save', heightsHeld() && height() === 960);
check('disk does not have it yet', !onDisk().includes(KEY));

const after = captureModelForUndo();
restoreModelFromUndo(before, session.loaded.document);
check('one undo takes it back, nothing waits', !heightsHeld() && height() == null);
restoreModelFromUndo(after, session.loaded.document);
check('redo brings it back, it waits again', heightsHeld() && height() === 960);

// Closed without saving: the file still has no height.
await openPlanModel(path, session.loaded.document, 'imperial');
check('Discard drops it', height() == null && !heightsHeld());

setInstanceElevation(session, KEY, 960, 'imperial');
holdHeights();
await savePlanModel(path, body);
check('Save writes it', !heightsHeld() && onDisk().includes(KEY));
await openPlanModel(path, session.loaded.document, 'imperial');
check('it comes back on open', height() === 960 && !heightsHeld());

// Taking the last height out must reach the file too.
setInstanceElevation(session, KEY, null, 'imperial');
holdHeights();
check('clearing waits as well', heightsHeld());
await savePlanModel(path, body);
await openPlanModel(path, session.loaded.document, 'imperial');
check('cleared height stays cleared', height() == null);

// The patch list waits for Save the same way.
const cable = { id: 'c1', type: 'SDI', from: { item: 'Cam 1' }, to: { item: 'Switcher' } };
const cables = () => companionSnapshot()?.patches?.cables.length ?? 0;
const noCables = captureModelForUndo();
setPatchList(session, { cables: [cable] }, 'imperial');
holdHeights();
await persistSavedViews(session);
check('a patch cable waits for Save, also when something else is written', heightsHeld() && cables() === 1 && !onDisk().includes('Switcher'));
const withCable = captureModelForUndo();
restoreModelFromUndo(noCables, session.loaded.document);
check('undo takes the cable back, nothing waits', !heightsHeld() && cables() === 0);
restoreModelFromUndo(withCable, session.loaded.document);
check('redo brings the cable back', heightsHeld() && cables() === 1);
await openPlanModel(path, session.loaded.document, 'imperial');
check('Discard drops the cable', cables() === 0 && !heightsHeld());
setPatchList(session, { cables: [cable] }, 'imperial');
holdHeights();
await savePlanModel(path, body);
await openPlanModel(path, session.loaded.document, 'imperial');
check('Save keeps the cable', cables() === 1);

rmSync(dir, { recursive: true, force: true });
console.log(failures ? `heights-unsaved-test: ${failures} failed` : 'heights-unsaved-test: all passed');
process.exit(failures ? 1 : 0);
}
void main();
