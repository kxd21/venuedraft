/**
 * Fix this show, on a real document: what the plan holds afterwards, that it
 * is one undo step, and that nothing is claimed that was not done.
 *
 *   npx tsx tools/fix-plan-test.ts
 */
import { deepEqual, equal, ok } from 'node:assert/strict';

import { createBlankPlan } from '../src/format/blank.js';
import { addRoot, nodeCentre } from '../src/format/edit.js';
import { createShape } from '../src/format/synthesize.js';
import { applyShowFixes, findShowFixes, fixCount, leftToCheck } from '../src/main/fix-plan.js';
import { Session } from '../src/main/session.js';

const FT = 120;

function plan(build: (put: (name: string, x: number, y: number, w: number, d: number, angle?: number) => number) => void): Session {
  const made = createBlankPlan({ room: { width: 80 * FT, depth: 60 * FT } });
  ok(made.ok && made.file, made.reason);
  const s = new Session('test.vd', made.file!);
  build((name, x, y, w, d, angle = 0) => {
    const shape = createShape(s.loaded.document, {
      name,
      x,
      y,
      angle,
      outline: [[{ x: -w / 2, y: -d / 2 }, { x: w / 2, y: -d / 2 }, { x: w / 2, y: d / 2 }, { x: -w / 2, y: d / 2 }]] as never,
    });
    ok(shape.ok && shape.node, shape.reason);
    ok(addRoot(s.loaded.document, shape.node!).ok);
    return shape.node!.id;
  });
  s.refresh();
  s.markSaved();
  return s;
}

const edit = (s: Session, only?: number[]) => {
  s.checkpoint();
  const done = applyShowFixes(s.loaded.document, s.scene, only);
  if (fixCount(done)) s.refresh();
  else s.rollback();
  return done;
};

// Steps at the front of a stage, climbing away from it, and a stage deck drawn twice.
{
  let back = 0;
  let right = 0;
  let twin = 0;
  const s = plan((put) => {
    put(`Stage 24' x 12' x 24"`, 0, 0, 24 * FT, 12 * FT);
    back = put('Stage Steps 24"', -6 * FT, -7.5 * FT, 4 * FT, 3 * FT, Math.PI);
    right = put('Stage Steps 24"', 6 * FT, -7.5 * FT, 4 * FT, 3 * FT, Math.PI * 2);
    put('Lectern', 20 * FT, 20 * FT, 24 * 10, 18 * 10);
    twin = put('Lectern', 20 * FT, 20 * FT, 24 * 10, 18 * 10);
  });
  const found = findShowFixes(s.scene);
  equal(found.stepsTurned.length, 1, 'one set of steps climbs the wrong way');
  const wrong = found.stepsTurned[0]!.id;
  ok(wrong === back || wrong === right);
  deepEqual(found.removed.map((f) => f.id), [twin]);
  const at = nodeCentre(s.index.byId.get(wrong)!)!;
  const count = s.index.byId.size;

  // Only the row that was pressed.
  deepEqual(edit(s, [twin]).stepsTurned, []);
  ok(!s.index.byId.has(twin) && findShowFixes(s.scene).stepsTurned.length === 1);
  s.undo();
  equal(s.index.byId.size, count);

  const done = edit(s);
  equal(fixCount(done), 2);
  equal(fixCount(findShowFixes(s.scene)), 0, 'nothing left that it says it can fix');
  ok(!s.index.byId.has(twin), 'the copy is gone');
  const now = nodeCentre(s.index.byId.get(wrong)!)!;
  ok(Math.hypot(now.x - at.x, now.y - at.y) <= 1, 'the steps turned where they stood');
  equal(leftToCheck(s.scene), 0);

  s.undo();
  equal(s.index.byId.size, count, 'one undo puts everything back');
  equal(findShowFixes(s.scene).stepsTurned.length, 1);
  ok(!s.dirty && !s.canUndo(), 'and the plan is as saved');
}

// Steps left short of the stage need a person: nothing is changed or claimed.
{
  const s = plan((put) => {
    put(`Stage 24' x 12' x 24"`, 0, 0, 24 * FT, 12 * FT);
    put('Stage Steps 24"', 0, -9.5 * FT, 4 * FT, 3 * FT);
  });
  equal(leftToCheck(s.scene), 1);
  equal(fixCount(edit(s)), 0);
  ok(!s.dirty && !s.canUndo());
}

console.log('fix plan tests passed');
