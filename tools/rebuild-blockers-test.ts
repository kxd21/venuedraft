/**
 * What stopped an AI rebuilding a real show (Prince, Dec 24 2026), one check
 * per blocker so none comes back. Synthetic names and numbers only.
 *
 *   npx tsx tools/rebuild-blockers-test.ts
 */
import { agentCallSteps, noteAgentCall } from '../src/main/agent-calls.js';
import { decideOverlap, overlapsAtHeight } from '../src/main/overlap-check.js';
import { arcLengthFor, arcChord, ledBaseName } from '../src/format/led.js';
import { mainWallOf } from '../src/format/perimeter.js';
import { likelyGear } from '../src/gear/likely-blocks.js';
import { compareNames } from '../src/gear/match.js';
import { notWorthDrawing } from '../src/gear/reconcile.js';
import { sameGear } from '../src/gear/same-gear.js';
import { unknownArguments } from '../src/agent/protocol.js';
import { nextSectionOffset, type JointItem } from '../src/renderer/src/item-joints.js';
import { blockPlacements, foundationForAssistant } from '../src/renderer/src/pdf-import.js';
import type { PdfFoundation } from '../src/format/pdf-foundation.js';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++;
  else failed++;
  console.log(ok ? `ok   ${name}` : `FAIL ${name}${detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`);
}
const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

// ---- names written another way draw the library's own item, at its size
{
  const library = [
    { name: 'Velour Drape 16\'H x 14\'6"W', view: 'plan' },
    { name: "Velour Drape 16'H x 5'W", view: 'plan' },
    { name: '55" Display on Floor Stand' },
    { name: 'Plasma - 42"' },
    { name: 'QSC K8.2' },
    { name: 'L-Acoustics SB15m' },
    { name: "Riser 4' x 8' (FV)" },
    { name: '200A Power Distro' },
    { name: 'High End Systems Road Hog 4' },
  ];
  const drawn = (name: string) => sameGear(library, name)?.name ?? null;
  check('14.5 ft drape is the 14\'6" one', drawn("Black Velour Drape 16'H x 14.5'W") === library[0]!.name, drawn("Black Velour Drape 16'H x 14.5'W"));
  check('14.5W with no foot mark too', drawn("Black Velour Drape w/ Pockets - 16'H x 14.5W") === library[0]!.name);
  check('a DSM is a display on a stand', drawn('55" DSM on Floor Stand') === library[2]!.name, drawn('55" DSM on Floor Stand'));
  check('a speaker on a sub pole is that speaker', drawn('QSC K8.2 Front Fill on Sub Pole') === 'QSC K8.2');
  check('another size is not the same drape', drawn("Black Velour Drape 8'H x 5'W") === null);
  check('a side view is never placed on a plan', drawn("White Riser 4' x 8'") === null, drawn("White Riser 4' x 8'"));
  check('a 400A distro is not a 200A one', drawn('400A Power Distro') === null);
  check('a coupling bar is not the sub', drawn('L-Acoustics SB15M Coupling Bar') === null);
  check('a desk light is not the console', drawn('Road Hog 4 Desk Light') === null);
  check('a name with no words matches nothing', drawn('  ') === null);
  check('drape named both ways compares as one', compareNames("Black Velour Drape w/ Pockets - 16'H x 14.5W", "Black Velour Drape 16'H x 14.5'W").score > 0.6);
  check('watts are not feet', compareNames('LED Par 500W', 'LED Par 500W').score > 0);
  check('cable is left off the list to draw, a named model is not', notWorthDrawing("XLR - 25'") && !notWorthDrawing('Shure Axient AD4D Receiver'));
}

// ---- lights over a stage do not hit the stage
{
  const light = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  const stage = { id: 1, name: "Stage 32' x 12' x 24\"", minX: -500, minY: -500, maxX: 500, maxY: 500 };
  const other = { id: 2, name: 'Wash Light', minX: 10, minY: 0, maxX: 110, maxY: 100 };
  const heights = new Map([[1, { elevation: 0, top: 240 }], [2, { elevation: 2300, top: 2450 }]]);
  check('a light on the floor hits the stage', !decideOverlap(light, [stage], { x: 50, y: 50 }, { subjectName: 'Wash Light' }).ok);
  const up = overlapsAtHeight([stage, other], heights, 2280, 2400);
  check('hung from the truss, only what is up there is in the way', up.length === 1 && up[0]!.id === 2, up);
  check('something of unknown height stays in the way', overlapsAtHeight([{ ...stage, id: 9 }], heights, 2280, 2400).length === 1);
}

// ---- a run goes the way it is told
{
  const lone = new Map<number, JointItem>([[1, { family: 'truss', upright: false, joints: [{ x: 0, y: 0 }, { x: -1200, y: 0 }] } as unknown as JointItem]]);
  check('with nothing said, past its second joint', nextSectionOffset(lone, 1)?.dx === -1200);
  check('toward the right, the other way', nextSectionOffset(lone, 1, { x: 1, y: 0 })?.dx === 1200);
  const joined = new Map(lone).set(2, { family: 'truss', upright: false, joints: [{ x: 0, y: 0 }, { x: 1200, y: 0 }] } as unknown as JointItem);
  check('a joined end is never built on again', nextSectionOffset(joined, 1, { x: 1, y: 0 })?.dx === -1200);
}

// ---- undo by call
{
  const stack: object[] = [];
  const plan = {
    historyMark: () => stack.at(-1) ?? null,
    stepsSince: (mark: object | null) => (mark === null ? stack.length : stack.includes(mark) ? stack.length - 1 - stack.indexOf(mark) : null),
  };
  const act = (tool: string, steps: number) => {
    const before = plan.historyMark();
    for (let i = 0; i < Math.abs(steps); i++) steps > 0 ? stack.push({}) : stack.pop();
    noteAgentCall(plan, before, tool);
  };
  const steps = (n: number) => { const r = agentCallSteps(plan, n); return 'steps' in r ? r.steps : r.reason; };
  check('nothing to take back yet', typeof steps(1) === 'string');
  act('add_section', 10);
  act('get_plan', 0);
  act('place_items', 4);
  check('the last call is 4 steps, two are 14', steps(1) === 4 && steps(2) === 14, [steps(1), steps(2)]);
  act('undo', -4);
  check('after undoing it, the one before is next', steps(1) === 10, steps(1));
  stack.push({});
  check('the user\'s own edit on top is never taken back', typeof steps(1) === 'string');
  act('place_items', 2);
  check('nor one in between', steps(1) === 2 && typeof steps(2) === 'string');
}

// ---- LED walls
{
  check('a size in the name is not written twice', ledBaseName("Center LED Wall 26.2' W x 14.8' H") === 'Center LED Wall', ledBaseName("Center LED Wall 26.2' W x 14.8' H"));
  check('nor the curve', ledBaseName("SL LED Wing 9.8' W x 13.1' H Curved 40°") === 'SL LED Wing');
  check('a plain name is left alone', ledBaseName('LED Wall 2') === 'LED Wall 2');
  const bend = (52 * Math.PI) / 180;
  check('an arc between two ends has the length that puts them there', near(arcChord(arcLengthFor(20, bend), bend), 20) && arcLengthFor(20, 0) === 20);
}

// ---- the real wall, not the room's bounding box
{
  const walls = [
    { x1: 0, y1: 0, x2: 120, y2: 0 },
    { x1: 120, y1: 0, x2: 120, y2: 40 },
    { x1: 120, y1: 44, x2: 120, y2: 80 },
    { x1: 120, y1: 80, x2: 126, y2: 80 },
    { x1: 126, y1: 80, x2: 126, y2: 86 },
    { x1: 126, y1: 86, x2: 0, y2: 86 },
    { x1: 0, y1: 86, x2: 0, y2: 0 },
  ];
  const right = mainWallOf(walls, 'right', { widthFt: 126, depthFt: 86 });
  check('the right wall is at 120, past a door, not the notch at 126', right?.at === 120 && right.from === 0 && right.to === 80, right);
  check('the left wall is at 0', mainWallOf(walls, 'left', { widthFt: 126, depthFt: 86 })?.at === 0);
  check('no wall on a side is said', mainWallOf([walls[0]!], 'bottom', { widthFt: 126, depthFt: 86 }) === null);
}

// ---- a drawing's symbols
{
  const sheet = [
    { library: 'Batten 72', listed: 14, widthFt: 5.8, depthFt: 0.55 },
    { library: 'Drape 6 ft', listed: 20, widthFt: 6, depthFt: 0.2 },
    { library: 'Wash', listed: 7, widthFt: 1.6, depthFt: 1 },
  ];
  check('14 long thin symbols are the 14 battens', likelyGear({ id: 'B8', copies: 14, widthFt: 5.77, depthFt: 0.56 }, sheet)[0]?.name === 'Batten 72');
  check('nothing of that size is nothing', likelyGear({ id: 'B9', copies: 3, widthFt: 12, depthFt: 12 }, sheet).length === 0);

  const copies = (n: number, x0: number) => Array.from({ length: n }, (_, i) => ({ x: x0 + i * 20, y: 0, rotation: 0 }));
  const block = (id: string, n: number, width: number, depth: number, heavy: number | null) => ({ id, width, depth, instances: copies(n, -900), heavySideDeg: heavy, vertices: 12 });
  // 18 points to the foot, a 100 x 60 ft room.
  const k = 120 / 18;
  const f = {
    ok: true, page: { width: 2000, height: 1200 }, scale: { unitsPerPoint: k, note: '1/4" = 1\'' }, anchor: { x: 0, y: 0 },
    room: [{ x: -6000, y: -3600 }, { x: 6000, y: -3600 }, { x: 6000, y: 3600 }, { x: -6000, y: 3600 }], roomIsRectangle: true, roomWidth: 12000, roomDepth: 7200,
    dividers: [], tables: [], items: [], stages: [], screens: [], statedTotals: [], underlay: null,
    blocks: [block('B1', 300, 27, 31, 90), block('B2', 6, 25, 36, 90), block('B3', 12, 1, 6, null)],
  } as unknown as PdfFoundation;
  const seen = foundationForAssistant(f, 1, false, [
    { str: 'Front of House', x: 0, y: 0, angle: 0, size: 10, width: 60 },
    { str: '12\'', x: 0, y: 40, angle: 0, size: 10, width: 10 },
  ]);
  check('hundreds of chairs are chairs, six lights are not', seen.repeatedBlocks[0]?.looksLike === 'chair' && seen.repeatedBlocks[1]?.looksLike === undefined);
  check('a few copies list every spot in feet', JSON.stringify((seen.repeatedBlocks[1] as { at?: unknown }).at).startsWith('[[0,30]'), seen.repeatedBlocks[1]);
  check('crumbs inside a symbol are left out', seen.repeatedBlocks.length === 2);
  check('words on the drawing come with their spot, dimensions do not', seen.labels.length === 1 && seen.labels[0]!.xFt === 50 && seen.labels[0]!.yFt === 30, seen.labels);
  const flown = blockPlacements(f, [{ id: 'B2', name: 'Moving Light', elevationFt: 20 }, { id: 'B1', name: 'Banquet Chair' }]).items;
  check('flown blocks carry their height, and a light is not turned like a chair', flown[0]!.elevationFt === 20 && flown[0]!.rotationDeg === 0 && flown[6]!.rotationDeg === 180, [flown[0], flown[6]]);
}

// ---- the bridge takes the new arguments
for (const [tool, args] of [
  ['add_section', { id: 1, toward: 'right' }],
  ['undo', { calls: 2 }],
  ['add_led_wall', { x1Ft: 1, y1Ft: 1, x2Ft: 9, y2Ft: 1, rows: 4, panel: 'p2.6-500' }],
  ['read_pdf_plan', { path: '/a.pdf', picture: false, listIndex: 0 }],
] as const) check(`${tool} takes ${Object.keys(args).join(', ')}`, unknownArguments(tool, args as Record<string, unknown>) === null);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
