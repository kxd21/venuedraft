/** Renaming a plan takes everything with it, and names typed by hand open again. */
import { equal, ok, rejects, throws } from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { copyPlanSidecars, movePlanFiles, PLAN_SIDECAR_SUFFIXES, renamedPlanPath, withPlanExtension } from '../src/main/plan-files.js';
import { companionPathFor } from '../src/main/companion-store.js';
import { dimensionAssociationPath } from '../src/main/dimension-associations.js';
import { objectLinksPath } from '../src/main/object-links.js';
import { showFileFor } from '../src/main/show-project.js';
import { listVersions, saveVersion } from '../src/main/version-store.js';
import { plainError, planTitle } from '../src/renderer/src/plan-title.js';

const root = mkdtempSync(join(tmpdir(), 'vd-plan-files-'));
async function main(): Promise<void> {
try {
  // Every writer's file is on the list, so a new one cannot be left behind.
  for (const path of [companionPathFor('p'), dimensionAssociationPath('p'), objectLinksPath('p'), showFileFor('p')]) {
    ok(PLAN_SIDECAR_SUFFIXES.some((suffix) => `p${suffix}` === path), `${path} is moved with its plan`);
  }

  const from = join(root, 'VD.Gala.vd');
  writeFileSync(from, 'plan');
  for (const suffix of PLAN_SIDECAR_SUFFIXES) writeFileSync(`${from}${suffix}`, suffix);
  ok(saveVersion(from, Buffer.from('v1'), 'Client look').ok);

  const to = renamedPlanPath(from, 'Winter Gala');
  equal(to, join(root, 'VD.Winter Gala.vd'), 'a .vd plan keeps the VD. prefix on disk');
  await movePlanFiles(from, to);
  ok(!existsSync(from) && readFileSync(to, 'utf8') === 'plan');
  for (const suffix of PLAN_SIDECAR_SUFFIXES) {
    ok(!existsSync(`${from}${suffix}`));
    equal(readFileSync(`${to}${suffix}`, 'utf8'), suffix);
  }
  equal(listVersions(to)[0]?.name, 'Client look', 'saved versions follow');

  // Never over another plan, and nothing moves when it cannot all move.
  const other = join(root, 'VD.Other.vd');
  writeFileSync(other, 'other');
  await rejects(movePlanFiles(to, other), /already exists/);
  equal(readFileSync(other, 'utf8'), 'other');
  const blocked = join(root, 'VD.Blocked.vd');
  mkdirSync(`${blocked}.groundplan-show.json`);
  writeFileSync(join(`${blocked}.groundplan-show.json`, 'x'), '');
  await rejects(movePlanFiles(to, blocked));
  ok(existsSync(to) && existsSync(`${to}.groundplan.json`) && !existsSync(blocked), 'a failed rename is put back');

  await copyPlanSidecars(to, other);
  equal(readFileSync(`${other}.groundplan-links.json`, 'utf8'), '.groundplan-links.json', 'a copy brings its links');

  equal(renamedPlanPath('/a/Old.rv4', 'New.rv4'), join('/a', 'New.rv4'), 'a Room Viewer plan stays one');
  equal(renamedPlanPath('/a/VD.Gala.vd', 'VD.Gala 1.5'), join('/a', 'VD.Gala 1.5.vd'));
  for (const bad of ['', '  ', 'a/b', '..', 'a:b', 'x'.repeat(200)]) throws(() => renamedPlanPath('/a/VD.Gala.vd', bad), bad);

  const known = ['.vd', '.rv4', '.rs4'];
  equal(withPlanExtension('/a/Gala', '/a/x.vd', known), '/a/Gala.vd');
  equal(withPlanExtension('/a/Gala 1.5', '/a/x.rv4', known), '/a/Gala 1.5.vd');
  equal(withPlanExtension('/a/Gala.rv4', '/a/x.vd', known), '/a/Gala.rv4');
  equal(withPlanExtension('/a/Room', '/a/x.rs4', known), '/a/Room.rs4');
  equal(withPlanExtension('/a/Gala', '/a/x.vd', known, '.rv4'), '/a/Gala.rv4');
  equal(withPlanExtension('/a/Gala.vd', '/a/x.rv4', known, '.rv4'), '/a/Gala.vd');

  equal(planTitle('VD.Gala Dinner.vd'), 'Gala Dinner');
  equal(planTitle('Gala 1.5'), 'Gala 1.5');
  equal(plainError("Error invoking remote method 'file:open': Error: that file type is not supported"), 'That file type is not supported');
  equal(plainError('Could not save'), 'Could not save');
  console.log('plan files: ok');
} finally {
  rmSync(root, { recursive: true, force: true });
}
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
