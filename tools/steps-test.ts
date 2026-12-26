/**
 * The seven steps are how people reach everything in a plan, so nothing may
 * quietly lose its place: npx tsx tools/steps-test.ts
 */
import assert from 'node:assert/strict';
import { STEPS, stepContent, type StepActions, type StepFacts, type StepState } from '../src/renderer/src/shell/steps.js';
import { clearArea, NO_INSETS, rulerFrame, shellInsets } from '../src/renderer/src/shell/insets.js';
import { MORE_TOOLS, QUICK_DRAW_STEPS, stepTile, TOOL_TOUR } from '../src/renderer/src/guide/guide-content.js';

const facts: StepFacts = {
  editable: true, hasRoom: true, roomSize: '100′ × 60′', ceiling: '18′', floors: 1, floorName: null, hasBackground: false,
  chairs: 300, tables: 0, hasStage: true, items: 320, gearPieces: null, inventory: 10, missing: 0, cables: 0, checks: 2,
  checksReady: true, shapes: 400, fileSize: '20 KB',
  openPlans: [
    { path: 'a', title: 'A', active: true, dirty: false },
    { path: 'b', title: 'B', active: false, dirty: true },
  ],
};
const state: StepState = {
  view: 'plan', panel: null, walls: false, outline: false, seating: false, sightlines: false, floorsOpen: false,
  calculator: false, cableMode: false, tool: null,
};

/** Presses everything a step offers and returns what it did. */
function pressAll(over: Partial<StepFacts> = {}): Set<string> {
  const did = new Set<string>();
  const note = (name: string) => (arg?: string) => void did.add(arg ? `${name}:${arg}` : name);
  const act: StepActions = {
    command: note('command'), closeCalculator: note('closeCalculator'), hint: () => undefined, room: note('room'), roomPanel: note('roomPanel'), background: note('background'),
    gearPanel: note('gearPanel'), setup: note('setup'), files: note('files'), cable: note('cable'), askToFix: note('askToFix'),
    switchPlan: note('switchPlan'), view: note('view'), sitInSeat: note('sitInSeat'), howManyFit: note('howManyFit'),
  };
  for (const { id } of STEPS) {
    const step = stepContent(id, { ...facts, ...over }, state, act);
    const rows = step.groups.flatMap((g) => g.rows);
    for (const list of [step.options, step.actions, rows]) {
      assert.equal(new Set(list.map((x) => x.id)).size, list.length, `${id}: ids repeat`);
      for (const item of list) {
        assert.ok(item.label.trim(), `${id}/${item.id} has no label`);
        if (!item.disabled) item.run?.();
      }
    }
    assert.ok(step.actions.length <= 2, `${id}: at most two main buttons`);
    assert.ok(step.options.length <= 5, `${id}: options fit one row`);
  }
  return did;
}

const did = pressAll();
for (const need of [
  'room', 'roomPanel', 'background', 'setup', 'files', 'askToFix', 'sitInSeat', 'howManyFit', 'switchPlan:b',
  'gearPanel:gear', 'gearPanel:lists', 'gearPanel:pull', 'view:gear', 'view:inventory', 'cable:power', 'cable:signal',
  ...[
    'room.edit', 'room.outline', 'plan.dimension-room', 'plan.dimension-room-corners', 'floors.manage', 'seating.planner',
    'seating.variant-save', 'stage.build', 'led.build', 'plan.templates', 'view.sight', 'view.cable-mode', 'calc.open', 'calc.quick', 'calc.lens',
    'inventory.new-item', 'shape.wizard', 'plan.reload-gear', 'plan.fix-show', 'tool.measure', 'plan.print', 'plan.crew-packet',
    'plan.pull-sheet-pdf', 'plan.export-dxf', 'plan.export-svg', 'plan.save', 'plan.save-as', 'plan.rename', 'plan.close', 'plan.open', 'plan.open-folder',
    'plan.import-pdf', 'plan.new', 'window.open-beside',
  ].map((id) => `command:${id}`),
]) assert.ok(did.has(need), `nothing in the steps does ${need}`);
assert.ok(!did.has('command:floors.add'), 'Floors opens the floor list; it never adds a floor by itself');
assert.ok(pressAll({ floors: 2, floorName: 'Lower' }).has('command:floors.manage'), 'and with two floors');

{
  const did: string[] = [];
  const act = new Proxy({}, { get: (_t, name) => (arg?: string) => void did.push(arg ?? String(name)) }) as StepActions;
  stepContent('check', facts, { ...state, calculator: true }, act).options.find((o) => o.id === 'calculator')!.run();
  assert.deepEqual(did.filter((x) => /calc/i.test(x)), ['closeCalculator'], 'Calculators puts away the calculator it opened');
}

// A locked plan can be read and sent out, never changed.
const locked = pressAll({ editable: false });
for (const no of ['room', 'command:seating.planner', 'command:stage.build', 'command:plan.save', 'gearPanel:gear', 'cable:power']) {
  assert.ok(!locked.has(no), `${no} must be off on a read-only plan`);
}
assert.ok(locked.has('command:plan.print') && locked.has('command:plan.save-as'));

// The tour points at controls that exist: step tiles, or a tool (or the button it sits behind).
const tiles = new Set(STEPS.map((s) => stepTile(s.id)));
for (const entry of [...QUICK_DRAW_STEPS, ...TOOL_TOUR.flatMap((g) => g.tools)]) {
  if (!entry.target) continue;
  assert.ok(tiles.has(entry.target) || entry.target.endsWith(MORE_TOOLS) || entry.target.startsWith('.rs-title'), `${entry.id}: ${entry.target}`);
}

// The plan fits what the panels leave clear.
assert.deepEqual(shellInsets({ clear: true, leftOpen: true, rightWidth: 340 }), NO_INSETS);
const open = shellInsets({ clear: false, leftOpen: true, rightWidth: 340, dock: 200 });
const area = clearArea(1440, 900, open);
assert.ok(area.x >= 300 && area.x + area.width <= 1440 - 340 && area.y + area.height <= 900 - 200);
assert.equal(clearArea(300, 200, open).width, 300, 'too small to split: use the whole view');
const small = clearArea(1028, 540, open);
assert.ok(small.y === open.top && small.y + small.height <= 540 - open.bottom, 'the patch list on a small window leaves the plan under the bars');
assert.equal(clearArea(1028, 480, open).y, open.top, 'too tight for the patch list: the top bars still keep their place');

// The rulers frame that clear part: under the bars, beside the panels, never behind them.
const rulers = rulerFrame(1440, 900, open);
assert.ok(rulers.y >= open.top && rulers.x > open.left && rulers.right < 1440 - open.right && rulers.bottom <= 900 - open.bottom);
assert.deepEqual(rulerFrame(1440, 900, NO_INSETS), { x: 0, y: 0, right: 1440, bottom: 900 });

console.log('steps: every feature has a place');
