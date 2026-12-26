/**
 * A build of many edits is one undo step, with what it changed beside the
 * drawing, and a refused edit inside it takes back only itself.
 *
 *   npx tsx tools/undo-group-test.ts
 */
import { equal, ok } from 'node:assert/strict';

import { createBlankPlan } from '../src/format/blank.js';
import { addRoot } from '../src/format/edit.js';
import { createShape } from '../src/format/synthesize.js';
import { Session } from '../src/main/session.js';

const FT = 120;
const made = createBlankPlan({ room: { width: 80 * FT, depth: 60 * FT } });
ok(made.ok && made.file, made.reason);
const s = new Session('test.vd', made.file!);
let picture = 'old';
s.sideState = {
  capture: (peer) => ((peer as { picture?: string } | undefined)?.picture ? { picture } : {}),
  restore: (side) => {
    picture = (side as { picture?: string }).picture ?? picture;
  },
};
const base = s.index.byId.size;
const nodes = () => s.index.byId.size;
const put = (commit = true) => {
  s.checkpoint();
  const box = [[{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]] as never;
  const shape = createShape(s.loaded.document, { name: 'Box', x: 0, y: 0, angle: 0, outline: box });
  ok(addRoot(s.loaded.document, shape.node!).ok);
  if (commit) s.refresh();
  else s.rollback();
};

put();
const one = nodes();
s.beginGroup();
// More than the 100 steps the history keeps: the way back must not fall off.
for (let i = 0; i < 130; i++) put();
const built = nodes();
put(false);
equal(nodes(), built, 'a refused edit takes back only itself');
const before = picture;
picture = 'new';
s.endGroup((side) => {
  (side as { picture?: string }).picture = before;
});

ok(s.undo());
equal(nodes(), one, 'one undo takes the build back, not the edit before it');
equal(picture, 'old');
ok(s.redo());
equal(nodes(), built);
equal(picture, 'new', 'redo brings the picture back with the build');
put();
picture = 'later';
ok(s.undo());
equal(picture, 'later', 'an ordinary step leaves the picture alone');
ok(s.undo());
ok(s.undo());
equal(nodes(), base);
equal(s.canUndo(), false);

s.beginGroup();
s.endGroup();
equal(s.canUndo(), false, 'an empty group is no step');
console.log('undo group: ok');
