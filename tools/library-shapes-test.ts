/**
 * Library shapes: placed shapes a plan names but carries no outline for.
 *
 * Room Viewer writes a quarter of all placed shapes in the production corpus
 * with a null geometry pointer, chairs and round tables most of all, and draws
 * them from its shape libraries by name. VenueDraft used to lose their names
 * to a fallback string harvest and draw nothing for them, so a banquet room
 * opened with its tables and seats missing.
 *
 * The plan here is synthetic (the corpus holds client names): shapes are built
 * the way the product builds them and then given a null geometry pointer, which
 * is the exact byte form Room Viewer writes.
 *
 *   npx tsx tools/library-shapes-test.ts
 */

import { join } from 'node:path';

import {
  appendChild,
  clockwiseToPlanRadians,
  facingClockwiseDegrees,
  rotateNode,
  shapeFacing,
  isLibraryShape,
} from '../src/format/edit.js';
import { libraryOutline, readLibrary } from '../src/format/library.js';
import { createPlanDocument } from '../src/format/plan-skeleton.js';
import { parseArchive, walk, type RVDocument, type RVNode } from '../src/format/rv.js';
import { buildScene } from '../src/format/scene.js';
import { createShape } from '../src/format/synthesize.js';
import { packFreshContainer, roundTrip, serializeArchive } from '../src/format/write.js';
import { setDefaultShapeCatalog } from '../src/format/shape-catalog.js';
import { Session } from '../src/main/session.js';
import { countFurniture } from '../src/renderer/src/furniture-counts.js';
import { bundledLibraryFiles, catalogFromFiles } from '../src/main/shape-libraries.js';
import { loadBuffer } from '../src/format/index.js';
import { readFileSync } from 'node:fs';

let passed = 0;
let failed = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    passed++;
    console.log(`  pass  ${what}`);
  } else {
    failed++;
    console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
  }
}

const CHAIR = 'Standard 18"x18"';
const starterDir = join(process.cwd(), 'resources', 'starter-inventory');
const catalog = catalogFromFiles(bundledLibraryFiles(starterDir));

/** Builds a plan whose shapes have null geometry pointers, then reads it back. */
function libraryPlan(): RVDocument {
  const plan = createPlanDocument({
    identity: { date: '2026-01-01', venue: 'Fixture Hall', event: 'Fixture Event' },
    defaults: { roomName: 'Fixture Room' },
  });
  if (!plan.ok || !plan.doc || !plan.skeleton) throw new Error(`fixture: ${plan.reason}`);
  const doc = plan.doc;
  const placements: Array<{ name: string; x: number; y: number; angle: number }> = [
    { name: CHAIR, x: 1000, y: 2000, angle: 0 },
    { name: CHAIR, x: -500, y: 300, angle: Math.PI / 2 },
    { name: 'Not In Any Library', x: 0, y: 0, angle: 0 },
    // Last in its list: what follows is the container's own fields, not a tag.
    { name: 'Round 60"', x: 400, y: -800, angle: 0.3 },
  ];
  for (const p of placements) {
    const made = createShape(doc, {
      ...p,
      outline: [{ rect: [{ x: -95, y: -108 }, { x: 95, y: -108 }, { x: 95, y: 108 }, { x: -95, y: 108 }] }],
    });
    if (!made.ok || !made.node) throw new Error(`fixture: ${made.reason}`);
    // Exactly what Room Viewer writes: the geometry pointer is MFC's null tag.
    made.node.children = [];
    made.node.slots = [{ kind: 'null', node: null }];
    const held = appendChild(doc, plan.skeleton.body, made.node);
    if (!held.ok) throw new Error(`fixture: ${held.reason}`);
  }
  return parseArchive(serializeArchive(doc), doc.archiveStart);
}

const doc = libraryPlan();
const shapes = [...walk(doc)].filter((n) => n.cls === 'RVShape');
const byName = (name: string): RVNode[] => shapes.filter((n) => n.labels[0] === name);

console.log('reading');
check('every shape is read', shapes.length === 4, `${shapes.length}`);
check('every shape is read as a library shape', shapes.every((n) => n.libraryShape && isLibraryShape(n)));
check('every name is read exactly, not harvested', shapes.every((n) => n.fields.nameAt != null));
check('the last shape in a list keeps its name', byName('Round 60"').length === 1);
check('a plan with library shapes saves byte for byte', roundTrip(doc).identical);

console.log('\ndrawing');
const scene = buildScene(doc, { catalog });
const chairDefinition = catalog.get(CHAIR)!;
check('the bundled libraries define the stock chair', !!chairDefinition);
const definitionPoints: Array<{ x: number; y: number }> = [];
for (const n of walk({ roots: [chairDefinition.node] } as RVDocument)) definitionPoints.push(...n.points);

function drawnPoints(node: RVNode): number[] {
  return scene.primitives.filter((p) => p.selectId === node.id).flatMap((p) => p.pts);
}

const [upright, turned] = byName(CHAIR).sort((a, b) => (a.angle ?? 0) - (b.angle ?? 0));
const uprightPts = drawnPoints(upright);
check('a library chair is drawn', uprightPts.length > 0);
check(
  'as furniture that selects the chair',
  scene.primitives.filter((p) => p.selectId === upright.id).every((p) => p.layer === 'furniture' && p.nodeId === upright.id),
);
const first = definitionPoints[0];
check(
  'at its insertion point, unturned at angle 0',
  Math.abs(uprightPts[0] - (1000 + first.x)) < 1e-6 && Math.abs(uprightPts[1] - (2000 + first.y)) < 1e-6,
  `${uprightPts.slice(0, 2)} vs ${1000 + first.x},${2000 + first.y}`,
);

// Room Viewer turns the definition by the opposite of the stored angle.
const turnedPts = drawnPoints(turned);
const a = -(turned.angle ?? 0);
const expectX = -500 + first.x * Math.cos(a) - first.y * Math.sin(a);
const expectY = 300 + first.x * Math.sin(a) + first.y * Math.cos(a);
check(
  'turned by the opposite of its stored angle',
  Math.abs(turnedPts[0] - expectX) < 1e-6 && Math.abs(turnedPts[1] - expectY) < 1e-6,
  `${turnedPts.slice(0, 2)} vs ${expectX},${expectY}`,
);

const round = byName('Round 60"')[0];
check('the round table is drawn from its definition', drawnPoints(round).length > 0);

const unknown = byName('Not In Any Library')[0];
const standIn = scene.primitives.filter((p) => p.selectId === unknown.id);
check('a name no library defines still draws a dashed stand-in', standIn.length === 1 && standIn[0].penStyle === 1);
check('and is reported as unresolved', scene.unresolved?.some((u) => u.name === 'Not In Any Library') ?? false);
check('known names are not reported', !(scene.unresolved ?? []).some((u) => u.name === CHAIR));

const bare = buildScene(doc, { catalog: null });
check('without libraries, every library shape is a stand-in', (bare.unresolved ?? []).reduce((n, u) => n + u.count, 0) === 4);

console.log('\nediting');
const before = { ...upright.points[0] };
const turnBy = Math.PI / 6;
const turnedResult = rotateNode(doc, upright, turnBy);
check('a library shape can be rotated', turnedResult.ok, turnedResult.ok ? '' : turnedResult.reason);
check('rotating does not move its insertion point', upright.points[0].x === before.x && upright.points[0].y === before.y);
check('a plan turn (counterclockwise on screen) takes the turn off the stored angle', Math.abs((upright.angle ?? 0) + turnBy) < 1e-9);
check('its facing reads as the turn applied', Math.abs((shapeFacing(upright) ?? 0) - turnBy) < 1e-9);
const reread = parseArchive(serializeArchive(doc), doc.archiveStart);
const rereadChair = [...walk(reread)].find((n) => n.cls === 'RVShape' && n.id === upright.id);
check('the new angle is saved', !!rereadChair && Math.abs((rereadChair.angle ?? 0) + turnBy) < 1e-9);

{
  // An item that carries its own outline keeps the angle the same way round.
  // Room Viewer's angle counts clockwise on screen (plan y up), so a plan
  // turn, which is counterclockwise, takes it off.
  const body = [...walk(doc)].find((n) => n.children.includes(upright))!;
  const made = createShape(doc, {
    name: 'Outline Box',
    x: 0,
    y: 0,
    angle: 0,
    outline: [{ rect: [{ x: -95, y: -10 }, { x: 95, y: -10 }, { x: 95, y: 10 }, { x: -95, y: 10 }] }],
  });
  if (!made.ok || !made.node) throw new Error(`fixture: ${made.reason}`);
  appendChild(doc, body, made.node);
  const box = made.node;
  const turned = rotateNode(doc, box, turnBy);
  check('an outline item can be rotated', turned.ok);
  check('its stored angle takes the turn off, as Room Viewer stores it', Math.abs((box.angle ?? 0) + turnBy) < 1e-9, `${box.angle}`);
  check('and its facing reads as the turn applied', Math.abs((shapeFacing(box) ?? 0) - turnBy) < 1e-9);
}


{
  // The Bentley bug: "turn clockwise" turned items counterclockwise on
  // screen. Plan y grows up the page, so a quarter turn clockwise on screen
  // takes a point below the item (its front, for a chair facing the foot of
  // the sheet) round to its left.
  const body = [...walk(doc)].find((n) => n.children.includes(upright))!;
  const made = createShape(doc, {
    name: 'Front Marker',
    x: 1000,
    y: 1000,
    angle: 0,
    outline: [[{ x: 0, y: 0 }, { x: 0, y: -50 }]],
  });
  if (!made.ok || !made.node) throw new Error(`fixture: ${made.reason}`);
  appendChild(doc, body, made.node);
  const marker = made.node;
  const tipOf = (): { x: number; y: number } => {
    const geometry = marker.children.find((c) => c.cls === 'RVGeometry')!;
    const all = (n: typeof geometry): Array<{ x: number; y: number }> => [...n.points, ...n.children.flatMap(all)];
    const pts = all(geometry);
    return pts.reduce((far, p) => (Math.hypot(p.x, p.y) > Math.hypot(far.x, far.y) ? p : far), { x: 0, y: 0 });
  };
  const quarter = rotateNode(doc, marker, clockwiseToPlanRadians(90));
  const tip = tipOf();
  check('a quarter turn clockwise moves the front from below to the left', quarter.ok && Math.abs(tip.x + 50) < 1e-6 && Math.abs(tip.y) < 1e-6, `${tip.x},${tip.y}`);
  check('its facing reads 90 clockwise', Math.abs((facingClockwiseDegrees(marker) ?? 0) - 90) < 1e-9, `${facingClockwiseDegrees(marker)}`);
  check('and Room Viewer\'s angle field reads 90 too', Math.abs((marker.angle ?? 0) - Math.PI / 2) < 1e-9, `${marker.angle}`);

  // Library shapes turn the same way: drawn from the definition turned by
  // -angle, so a clockwise turn adds to the stored angle.
  const startAngle = upright.angle ?? 0;
  rotateNode(doc, upright, clockwiseToPlanRadians(90));
  check('a library shape turned clockwise adds 90 to its stored angle', Math.abs((upright.angle ?? 0) - startAngle - Math.PI / 2) < 1e-9);
  rotateNode(doc, upright, clockwiseToPlanRadians(-90));
}

console.log('\nlibrary outlines');
const stock = loadBuffer(readFileSync(chairDefinition.source), chairDefinition.source).document;
const entry = readLibrary(stock).find((e) => e.name === CHAIR)!;
const runPoints = libraryOutline(entry).flatMap((run) =>
  Array.isArray(run) ? run : 'rect' in run ? run.rect : run.curve,
);
const xs = runPoints.map((p) => p.x);
const ys = runPoints.map((p) => p.y);
const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
check(
  'a library outline sits on its insertion point, not its definition rect',
  Math.abs(cx) < 2 && Math.abs(cy) < 2,
  `centre ${cx.toFixed(1)},${cy.toFixed(1)}`,
);

console.log('\nreload gear and shapes');
// A plan opened before the libraries loaded shows stand-ins; Reload redraws it
// from the libraries without touching the file or the undo history.
const file = packFreshContainer(serializeArchive(libraryPlan()));
setDefaultShapeCatalog(null);
const session = new Session('/fixture/library-plan.rv4', file);
const missingBefore = (session.scene.unresolved ?? []).reduce((n, u) => n + u.count, 0);
check('opened with no libraries, every library shape is missing', missingBefore === 4, `${missingBefore}`);
const revisionBefore = session.revision;
setDefaultShapeCatalog(catalog);
session.redraw();
const stillMissing = session.scene.unresolved ?? [];
check(
  'after reload only the name no library defines is missing',
  stillMissing.length === 1 && stillMissing[0].name === 'Not In Any Library',
  JSON.stringify(stillMissing),
);
check('reload is not an edit: nothing to undo', !session.canUndo());
check('reload is not an edit: the plan stays saved', !session.dirty);
check('reload moves the revision so panels re-read the drawing', session.revision > revisionBefore);
setDefaultShapeCatalog(null);

console.log('\nfurniture counts');
const counted = countFurniture([
  { name: CHAIR, count: 108 },
  { name: 'Round 60"', count: 18 },
]);
check(
  "Room Viewer's stock chair counts as a chair",
  counted.chairs === 108 && counted.tables === 18,
  JSON.stringify(counted),
);

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
