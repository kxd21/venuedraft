/**
 * What a key, a typed value and an align button leave on the plan.
 *
 *   npx tsx tools/keys-test.ts
 *
 * Each of these was found by using the app: Delete in Settings deleted the item
 * behind it, Align top lined things up along the bottom, a turned rectangle
 * leaned over when it was resized, a dimension left its number behind, a metric
 * dimension was written in feet, and one drag through the color picker took
 * more than six undos to take back.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBlankPlan } from '../src/format/blank.js';
import { arrangeMoves } from '../src/format/arrange.js';
import { createDimension } from '../src/format/annotate.js';
import { dimensionLabels } from '../src/format/dimension-pairs.js';
import { isDrawnRect, orientedExtent, recolorNode, resizeNode, rotateNode } from '../src/format/edit.js';
import { INSERT_TREE, flattenInsertLeaves, matchInsertItem } from '../src/inventory/insert-catalog.js';
import { UNITS_PER_FOOT, walk } from '../src/format/rv.js';
import { drawShape } from '../src/main/plan-model.js';
import { hungOnTrusses } from '../src/main/overlap-check.js';
import { createBlankGearList, gearListHtml } from '../src/gear/model.js';
import { saveGearFile } from '../src/gear/store.js';
import { Session } from '../src/main/session.js';
import { COMMAND_IDS } from '../src/shell/command-ids.js';
import { changesPlan, commandChangesPlan, controlUsesKey, isTypingTarget } from '../src/renderer/src/shortcut-target.js';
import { gridSnapStep, snapPlanPoint } from '../src/renderer/src/snap.js';

let pass = 0;
let fail = 0;
const ok = (name: string, cond: boolean, detail = '') => {
  if (cond) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`); }
};
const near = (a: number, b: number, tol = 0.5) => Math.abs(a - b) <= tol;
const FT = UNITS_PER_FOOT;

console.log('\nwho a key belongs to');
ok('a text field takes letters', isTypingTarget({ tagName: 'INPUT', type: 'text' }));
ok('a checkbox does not take letters', !isTypingTarget({ tagName: 'INPUT', type: 'checkbox' }));
ok('a checkbox keeps Space', controlUsesKey({ tagName: 'INPUT', type: 'checkbox' }, ' '));
const key = (k: string, ctrlKey = false) => ({ key: k, ctrlKey, metaKey: false, altKey: false });
ok('Delete waits while presenting', changesPlan(key('Delete')));
ok('Ctrl+Z waits while presenting', changesPlan(key('z', true)));
ok('Fit does not', !changesPlan(key('f')));
// Presenting is look-only by every route: only these commands of the whole list may touch the plan's own tools.
const waits = COMMAND_IDS.filter(commandChangesPlan);
ok('Every edit command waits while presenting', COMMAND_IDS.filter((id) => id.startsWith('edit.') && id !== 'edit.copy').every((id) => waits.includes(id)));
ok('So do adding a floor, building and fixing', ['floors.add', 'floors.add-stairs', 'stage.build', 'led.build', 'seating.planner', 'wall.push', 'plan.fix-show', 'plan.dimension-room'].every((id) => (waits as string[]).includes(id)));
ok('Looking does not', !['view.fit', 'view.3d', 'view.present', 'plan.save', 'plan.print', 'floors.up', 'isolation.exit', 'tool.measure'].some((id) => (waits as string[]).includes(id)));

console.log('\nalign, with y growing up the screen');
{
  const box = (id: number, y: number, h: number) => ({ id, bounds: { minX: 0, maxX: 10, minY: y, maxY: y + h } });
  const items = [box(1, 0, 10), box(2, 100, 30)];
  const after = (mode: 'align-top' | 'align-bottom') =>
    items.map((item) => {
      const dy = arrangeMoves(items as never, mode).find((move) => move.id === item.id)?.dy ?? 0;
      return { top: item.bounds.maxY + dy, bottom: item.bounds.minY + dy };
    });
  ok('top edges meet at the highest top', after('align-top').every((b) => b.top === 130));
  ok('bottom edges meet at the lowest bottom', after('align-bottom').every((b) => b.bottom === 0));
}

const blank = createBlankPlan({ room: { width: 60 * FT, depth: 40 * FT } });
if (!blank.ok || !blank.file) throw new Error(`blank plan failed: ${blank.reason}`);
const session = new Session('/tmp/keys-fixture.rv4', blank.file);
const doc = session.loaded.document;

console.log('\na drawn rectangle that was turned');
session.checkpoint();
drawShape(session, 'rect', 0, 0, 10 * FT, 6 * FT);
session.refresh();
const rect = [...walk(doc)].filter(isDrawnRect).at(-1);
if (!rect) throw new Error('no rectangle was drawn');
rotateNode(doc, rect, 30);
session.refresh();
{
  const own = orientedExtent(rect)!;
  ok('reads its own size, not the box around it', near(own.width, 10 * FT) && near(own.height, 6 * FT), `${own.width} x ${own.height}`);
  resizeNode(doc, rect, 2, 1);
  session.refresh();
  const wide = orientedExtent(rect)!;
  ok('doubling the width doubles only the width', near(wide.width, 20 * FT, 2) && near(wide.height, 6 * FT, 2), `${wide.width} x ${wide.height}`);
  const [a, b, c] = rect.points as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  const corner = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
  ok('its corners stay square', Math.abs(corner) < 0.01 * wide.width * wide.height, String(corner));
}

console.log('\na dimension is one thing');
session.checkpoint();
const metric = createDimension(doc, session.index, 0, -10 * FT, 20 * FT, -10 * FT, 'metric');
session.refresh();
{
  ok('a metric plan writes it in metric', /m$/.test(metric.text ?? ''), metric.text);
  const pairs = dimensionLabels(session.scene.primitives);
  const line = session.scene.primitives.find((p) => p.cls === 'RVDimensionLine');
  ok('the text is known to belong to the line', !!line && [...pairs.values()].includes(line.selectId));
}

console.log('\nundo steps');
{
  const before = session.undoSteps;
  session.checkpoint();
  ok('an edit that changed nothing is seen as such', session.sameAsCheckpoint());
  session.rollback();
  ok('and leaves no step', session.undoSteps === before);

  const live = () => session.index.byId.get(target)!;
  const target = [...walk(session.loaded.document)].filter(isDrawnRect).at(-1)!.id;
  const saved = session.body();
  let now = 1000;
  for (const color of [0x0000ff, 0x00ff00, 0xff0000, 0x123456]) {
    session.checkpoint();
    recolorNode(session.loaded.document, live(), color);
    ok(`color ${color.toString(16)} is a change`, !session.sameAsCheckpoint());
    session.refresh();
    session.joinStep('recolor 1', (now += 200));
  }
  ok('a drag through the picker is one step', session.undoSteps === before + 1, String(session.undoSteps - before));
  session.undo();
  ok('one undo brings the first color back', session.body().equals(saved));
}

console.log('\ngrid');
const free = { shift: false, alt: false };
ok('five feet means five feet', snapPlanPoint({ x: 13 * FT, y: 2 * FT }, 5 * FT, 'imperial', free).x === 15 * FT);
ok('off still lands on an inch', gridSnapStep(0, 'imperial', free) === 10);
ok('Alt is free', gridSnapStep(5 * FT, 'imperial', { shift: false, alt: true }) === 0);
ok('Shift is fine', gridSnapStep(5 * FT, 'imperial', { shift: true, alt: false }) === 1);

console.log('\nInsert menu');
{
  const leaf = (id: string) => flattenInsertLeaves(INSERT_TREE).find((row) => row.id === id)!;
  const stock = [
    { id: 'cam', name: 'Blackmagic URSA Broadcast G2 Camera on Tripod', category: 'camera' },
    { id: 'up', name: "Tech Drape Upright 3'-5'", category: 'drape' },
  ];
  ok('Tripod screen is not a camera', matchInsertItem(leaf('tripod'), stock) === null);
  ok('Tech drape is not its upright', matchInsertItem(leaf('drape-tech'), stock) === null);
  ok('a real tripod screen is found', matchInsertItem(leaf('tripod'), [...stock, { id: 's', name: "Tripod 6'x6'", category: 'screen' }])?.id === 's');
}

console.log('\nlights on a truss');
{
  const box = (id: number, name: string, x: number, y: number, w: number, h: number, elevation: number, tall: number) =>
    ({ id, name, minX: x - w / 2, maxX: x + w / 2, minY: y - h / 2, maxY: y + h / 2, elevation, top: elevation + tall });
  const items = [
    box(1, '12" Box Truss 10 ft', 0, 0, 1200, 120, 1440, 120),
    box(2, '12" Box Truss 10 ft', 0, 150, 1200, 120, 1440, 120),
    box(3, 'Mac 500', 100, 0, 180, 180, 1200, 240),
    box(4, 'Mac 500', 100, 150, 180, 180, 1200, 240),
    box(5, 'Mac 500', -100, 0, 180, 180, 0, 240),
    box(6, '60" Round', 0, 0, 600, 600, 0, 300),
  ];
  ok('its own light goes along, not the next truss\'s, the floor light or a table', hungOnTrusses(new Set([1]), items).join() === '3');
  ok('a table carries no lights', hungOnTrusses(new Set([6]), items).length === 0);
}

console.log('\ngear list file');
void (async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gear-'));
  const list = createBlankGearList();
  list.departments[0]!.items.push({ id: 'a', quantity: 2, description: 'Round <60">', children: [], checked: false });
  const before = JSON.stringify(list);
  await saveGearFile(join(dir, 'a.gear.json'), [list]);
  ok('saving leaves the open list as it was', JSON.stringify(list) === before);
  const html = gearListHtml(list, 'today');
  ok('the printed list has its rows, escaped', html.includes('Round &lt;60&quot;&gt;') && html.includes('General'));
  rmSync(dir, { recursive: true });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
})();
