/**
 * The trace image under a plan is part of the plan: placing it, moving it and
 * giving it a scale are each one undo step, on screen and in the file beside
 * the plan. Undo used to skip them and take back the edit before instead.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { companionPathFor } from '../src/format/companion.js';
import { captureModelForUndo, openPlanModel, persistSavedViews, planBackgroundNow, resetPlanModel, restoreModelFromUndo, updatePlanBackground } from '../src/main/plan-model.js';
import { Session } from '../src/main/session.js';
import { fixturePlanBuffer } from './test-fixture.js';

async function main(): Promise<void> {
  const path = join(mkdtempSync(join(tmpdir(), 'trace-undo-')), 'Plan.rv4');
  writeFileSync(path, fixturePlanBuffer());
  const s = new Session(path, readFileSync(path));
  resetPlanModel();
  await openPlanModel(path, s.loaded.document, 'imperial');
  s.sideState = {
    capture: () => captureModelForUndo(),
    restore: (saved) => void restoreModelFromUndo(saved as ReturnType<typeof captureModelForUndo>, s.loaded.document),
  };
  const set = async (value: unknown) => {
    const reply = await updatePlanBackground(s, value, 'imperial', (change) => {
      s.checkpoint();
      change();
      s.refresh({ bodyChanged: false });
    });
    return reply.ok;
  };
  const image = {
    name: 'site.png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', visible: true, opacity: 0.5, x: 0, y: 0, width: 1200, height: 600,
    rotation: 0, flipX: false, flipY: false, locked: false, includeInExport: false, blendMode: 'normal', brightness: 1, contrast: 1, saturation: 1, grayscale: 0,
  };
  const onDisk = () => (JSON.parse(readFileSync(companionPathFor(path), 'utf8')) as { background?: { width: number } }).background;

  assert.ok(!s.canUndo());
  assert.ok(await set(image));
  assert.ok(await set({ ...image, width: 2400, height: 1200 }));
  assert.equal(s.dirty, false, 'the drawing itself is untouched');
  assert.equal(onDisk()?.width, 2400);

  s.undo();
  assert.equal(planBackgroundNow()?.width, 1200, 'undo puts the old scale back');
  await persistSavedViews(s);
  assert.equal(onDisk()?.width, 1200);
  s.undo();
  assert.equal(planBackgroundNow(), undefined, 'and then takes the image off');
  await persistSavedViews(s);
  assert.equal(onDisk(), undefined, 'also from the file beside the plan');
  s.redo();
  s.redo();
  assert.equal(planBackgroundNow()?.width, 2400, 'redo brings both back');

  assert.equal(await set({ name: 'bad' }), false);
  s.undo();
  assert.equal(planBackgroundNow()?.width, 1200, 'a refused image is not an undo step');
  console.log('trace-undo: ok');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
