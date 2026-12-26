/**
 * Editing the walls of a plan this app did not draw.
 *
 * Room Viewer draws a ballroom clockwise; the room model reads it the other
 * way round. Matching walls on direction found none of them, so moving a wall
 * drew a second room beside the first and saved both, with the doors and the
 * dimensions still on the old one. Every check here is on what the plan holds
 * after the edit, a save and a reopen.
 *
 *   npx tsx tools/room-follow-test.ts
 */

import { createDimension } from '../src/format/annotate.js';
import { createBlankPlan } from '../src/format/blank.js';
import { shapeName } from '../src/format/definition.js';
import { appendChild, deleteNode, indexDocument, rotateNode, setPoints } from '../src/format/edit.js';
import { planBody } from '../src/format/plan-skeleton.js';
import { withDimensionParts } from '../src/format/room-follow.js';
import { UNITS_PER_FOOT, walk, type Point, type RVNode } from '../src/format/rv.js';
import { createSegment, createShape, doorOutline } from '../src/format/synthesize.js';
import { Session } from '../src/main/session.js';
import {
  addRoomCorner,
  createPolygonalRoom,
  createRectangularRoom,
  curveRoomWall,
  dimensionTheRoom,
  moveRoomCorner,
  offsetRoomWall,
  openPlanModel,
  planModelView,
  removeRoomCorner,
  reshapeRoom,
} from '../src/main/plan-model.js';

const F = UNITS_PER_FOOT;
let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}

const at = (p: Point): string => `${Math.round(p.x)},${Math.round(p.y)}`;
const nodes = (s: Session, cls: string): RVNode[] => [...walk(s.loaded.document)].filter((n) => n.cls === cls);
const walls = (s: Session): RVNode[] => nodes(s, 'RVWalls').flatMap((w) => w.children);
const doors = (s: Session): RVNode[] => nodes(s, 'RVShape').filter((n) => /door/i.test(shapeName(n) ?? ''));
const numbers = (s: Session): string[] =>
  nodes(s, 'RVLabel')
    .map((n) => n.labels[n.labels.length - 1]!)
    .filter((t) => /ft/.test(t))
    .sort();
const reopen = (s: Session): Session => {
  s.refresh();
  return new Session('/tmp/follow.rv4', s.file());
};
/** Each wall as a run without a direction, so two copies of one wall show up. */
const outline = (s: Session): string[] =>
  walls(s)
    .map((n) => [at(n.points[0]), at(n.points[n.points.length - 1])].sort().join(' '))
    .sort();

/** A 60 x 40 ft room drawn clockwise, with doors, an air wall and hand-drawn dimensions. */
async function legacyPlan(): Promise<Session> {
  const blank = createBlankPlan({ room: { width: 60 * F, depth: 40 * F } });
  if (!blank.ok || !blank.file) throw new Error(blank.reason);
  const s = new Session('/tmp/follow.rv4', blank.file);
  const doc = s.loaded.document;
  for (const wall of walls(s)) setPoints(doc, wall, [...wall.points].reverse());
  const body = planBody(doc)!;
  // The blank plan centres its room on the origin.
  const box = { x: -30 * F, y: -20 * F };
  const door = (x: number, y: number, turn: number): void => {
    const made = createShape(doc, { name: 'Door - Double (Out)', x, y, outline: doorOutline(6 * F, 3 * F) });
    appendChild(doc, body, made.node!);
    if (turn) rotateNode(doc, made.node!, turn);
  };
  const right = box.x + 60 * F;
  const top = box.y + 40 * F;
  door(right + 150, box.y + 20 * F, Math.PI / 2);
  door(right - 5 * F, top + 150, 0);
  const line = createSegment(doc, {
    cls: 'RVSegmentLine',
    points: [
      { x: box.x - 10, y: box.y + 10 * F },
      { x: right + 12, y: box.y + 10 * F },
    ],
  });
  appendChild(doc, body, line.node!);
  createDimension(doc, indexDocument(doc), box.x + 30, top + 8 * F, right + 30, top + 8 * F);
  createDimension(doc, indexDocument(doc), right + 6 * F, box.y, right + 6 * F, top);
  const again = reopen(s);
  await openPlanModel('/tmp/follow.rv4', again.loaded.document, 'imperial');
  return again;
}

const rightWall = (s: Session): number =>
  planModelView(s, 'imperial').room!.wallDetails.findIndex((w) => w.startX === w.endX && w.endY > w.startY);

async function main(): Promise<void> {
  console.log('\nMoving a wall somebody else drew');
  {
    const s = await legacyPlan();
    const before = [...walk(s.loaded.document)].length;
    const room = planModelView(s, 'imperial').room!;
    const x1 = room.x + 50 * F;
    const edit = offsetRoomWall(s, rightWall(s), -10 * F, 'imperial');
    check('the edit is accepted', edit.ok, edit.reason);
    const after = reopen(s);
    check('there are still four walls', walls(after).length === 4, outline(after));
    check('and no wall where the old one was', !outline(after).some((w) => w.split(' ').some((p) => p.startsWith(`${room.x + 60 * F},`))), outline(after));
    check('nothing was added or lost', [...walk(after.loaded.document)].length === before);
    const [side, top] = doors(after);
    check('the door in the wall went with it', Math.abs(side.points[0].x - (x1 + 150)) < 1, side.points[0]);
    check('a door near the corner slid clear of it', top.points[0].x < x1 - 2.9 * F && top.points[0].x > x1 - 3.5 * F, top.points[0]);
    const air = nodes(after, 'RVSegmentLine').find((n) => n.points[0].y === room.y + 10 * F)!;
    check('the air wall stops at the wall', Math.abs(air.points[1].x - (x1 + 12)) < 1 && air.points[0].x === room.x - 10, air.points);
    check('its dimensions read the new width', numbers(after).join('|') === '40 ft  0 in|50 ft  0 in', numbers(after));
    const upright = nodes(after, 'RVDimensionLine').find((n) => n.points[0].x === n.points[1].x)!;
    check('the depth stayed beside the wall', Math.abs(upright.points[0].x - (x1 + 6 * F)) < 1, upright.points);
    check('the room is 50 ft wide', planModelView(s, 'imperial').room!.width === 50 * F);
  }

  console.log('\nOne rectangle for the whole room');
  {
    const s = await legacyPlan();
    const doc = s.loaded.document;
    const box = planModelView(s, 'imperial').room!;
    const host = nodes(s, 'RVWalls')[0];
    for (const wall of [...host.children]) deleteNode(doc, indexDocument(doc), wall);
    const rect = createSegment(doc, {
      cls: 'RVSegmentRect',
      points: [
        { x: box.x, y: box.y },
        { x: box.x, y: box.y + 40 * F },
        { x: box.x + 60 * F, y: box.y + 40 * F },
        { x: box.x + 60 * F, y: box.y },
      ],
    });
    appendChild(doc, host, rect.node!);
    await openPlanModel('/tmp/follow.rv4', doc, 'imperial');
    check('the wall moves', offsetRoomWall(s, rightWall(s), 2 * F, 'imperial').ok);
    check('four lines replace the rectangle', walls(s).length === 4 && walls(s).every((w) => w.points.length === 2), outline(s));
  }

  console.log('\nA drawing that no longer matches is refused, not doubled');
  {
    const s = await legacyPlan();
    offsetRoomWall(s, rightWall(s), 2 * F, 'imperial');
    const doc = s.loaded.document;
    // Someone drags the left wall and opens the outline: nothing closes any more.
    const left = walls(s).find((w) => w.points.every((p) => p.x === w.points[0].x && p.x < 20 * F))!;
    setPoints(doc, left, left.points.map((p) => ({ x: p.x - 3 * F, y: p.y })));
    const before = outline(s).join();
    const edit = offsetRoomWall(s, 1, 2 * F, 'imperial');
    check('the edit is refused with a reason', !edit.ok && /Redraw the outline/.test(edit.reason ?? ''), edit);
    check('and the walls are untouched', outline(s).join() === before);
  }

  console.log('\nRoom dimensions follow, and never stack');
  {
    const s = await legacyPlan();
    const start = numbers(s).length;
    dimensionTheRoom(s, 'imperial');
    const once = [...walk(s.loaded.document)].length;
    dimensionTheRoom(s, 'imperial');
    check('pressing it twice leaves one set', [...walk(s.loaded.document)].length === once && numbers(s).length === start + 4, numbers(s));
    offsetRoomWall(s, rightWall(s), -5 * F, 'imperial');
    check('they read the new size', numbers(s).filter((t) => t === '55 ft  0 in').length === 3 && !numbers(s).includes('60 ft  0 in'), numbers(s));
    dimensionTheRoom(s, 'imperial');
    check('drawing them again after a change still leaves one set', [...walk(s.loaded.document)].length === once);

    const cut = planModelView(s, 'imperial').room!;
    reshapeRoom(s, 'difference', cut.x, cut.y, 10 * F, 10 * F, 'imperial');
    check('new walls are dimensioned too', numbers(s).filter((t) => t === '10 ft  0 in').length === 2, numbers(s));
    check('a corner cut from the room is on the plan', walls(s).length === 6, outline(s));

    const index = rightWall(s);
    curveRoomWall(s, index, 4 * F, 'imperial', { method: 'sagitta', outward: true });
    check('a bowed wall is called out by its radius', nodes(s, 'RVLabel').some((n) => n.labels.some((l) => l.startsWith('R '))), numbers(s));
    curveRoomWall(s, index, 0, 'imperial');
    check('and by its length once straight again', !nodes(s, 'RVLabel').some((n) => n.labels.some((l) => l.startsWith('R '))), numbers(s));
  }

  console.log('\nCut-outs, corners and new outlines');
  {
    const s = await legacyPlan();
    const room = planModelView(s, 'imperial').room!;
    const area = room.area;
    const edit = reshapeRoom(s, 'difference', room.x + 20 * F, room.y + 15 * F, 10 * F, 5 * F, 'imperial');
    check('a cut-out in the middle is drawn', edit.ok && walls(s).length === 8, outline(s));
    check('and taken off the floor', Math.abs(area - planModelView(s, 'imperial').room!.area - 50 * F * F) < 1);
    offsetRoomWall(s, rightWall(s), 2 * F, 'imperial');
    check('it stays put when a wall moves', walls(s).length === 8, outline(s));
    const away = reshapeRoom(s, 'difference', room.x + 200 * F, room.y, 10 * F, 5 * F, 'imperial');
    check('a cut outside the room says so', !away.ok && /outside the room/.test(away.reason ?? ''), away);
  }
  {
    const s = await legacyPlan();
    const room = planModelView(s, 'imperial').room!;
    addRoomCorner(s, rightWall(s), 'imperial');
    check('splitting a wall leaves five', walls(s).length === 5, outline(s));
    moveRoomCorner(s, rightWall(s) + 1, room.x + 64 * F, room.y + 20 * F, 'imperial');
    const turned = doors(s)[0];
    check('a door keeps touching a wall that turned', turned.points[0].x > room.x + 60 * F + 150, turned.points[0]);
    check('still five walls', walls(s).length === 5, outline(s));
  }
  {
    const s = await legacyPlan();
    const count = doors(s).map((d) => at(d.points[0])).join();
    const room = planModelView(s, 'imperial').room!;
    const drawn = createPolygonalRoom(
      s,
      [
        { x: room.x, y: room.y },
        { x: room.x + 70 * F, y: room.y },
        { x: room.x + 50 * F, y: room.y + 50 * F },
      ],
      'imperial',
    );
    check('a new outline replaces the old walls', drawn.ok && walls(s).length === 3, outline(s));
    check('and moves nothing else', doors(s).map((d) => at(d.points[0])).join() === count);
    check('the old outline takes its dimensions with it, also ones drawn by hand', !numbers(s).some((n) => /^(60|40) ft/.test(n)), numbers(s));
  }
  {
    const s = await legacyPlan();
    dimensionTheRoom(s, 'imperial');
    const room = planModelView(s, 'imperial').room!;
    // One measurement in the middle of the room, between nothing in particular.
    const free = createDimension(s.loaded.document, indexDocument(s.loaded.document), room.x + 20 * F, room.y + 10 * F, room.x + 32 * F, room.y + 10 * F);
    check('a loose measurement is drawn', free.ok, free);
    createPolygonalRoom(
      s,
      [
        { x: room.x, y: room.y },
        { x: room.x + 70 * F, y: room.y },
        { x: room.x + 70 * F, y: room.y + 30 * F },
        { x: room.x + 35 * F, y: room.y + 30 * F },
        { x: room.x + 35 * F, y: room.y + 50 * F },
        { x: room.x, y: room.y + 50 * F },
      ],
      'imperial',
    );
    const now = numbers(s);
    check('a dimensioned room is dimensioned again', now.filter((n) => /^(70|50|35|30|20) ft/.test(n)).length === 6, now);
    check('with nothing of the old one', !now.some((n) => /^(60|40) ft/.test(n)), now);
    check('and the measurement inside stays', now.some((n) => /^12 ft/.test(n)), now);
  }
  {
    const s = await legacyPlan();
    createRectangularRoom(s, 80 * F, 40 * F, 'imperial');
    check('a resized rectangle keeps its four walls', walls(s).length === 4, outline(s));
    check('and its dimensions', numbers(s).includes('80 ft  0 in') && !numbers(s).includes('60 ft  0 in'), numbers(s));
  }

  console.log('\nWhat a corner or a cut-out leaves behind');
  {
    const s = await legacyPlan();
    dimensionTheRoom(s, 'imperial');
    const before = [...walk(s.loaded.document)].map((n) => `${n.cls} ${n.points.map(at).join(' ')}`).sort();
    const index = rightWall(s);
    addRoomCorner(s, index, 'imperial');
    removeRoomCorner(s, index + 1, 'imperial');
    const now = [...walk(s.loaded.document)].map((n) => `${n.cls} ${n.points.map(at).join(' ')}`);
    check('adding a corner and taking it out leaves no stray lines', now.length === before.length, now.filter((n) => !before.includes(n)));
    const room = planModelView(s, 'imperial').room!;
    reshapeRoom(s, 'difference', room.x + 20 * F, room.y + 15 * F, 10 * F, 5 * F, 'imperial');
    check('a cut-out in the room is not called outside', !planModelView(s, 'imperial').room!.problems.some((p) => /outside/.test(p)), planModelView(s, 'imperial').room!.problems);
  }

  console.log('\nA door Room Viewer stored without its drawing');
  {
    const s = await legacyPlan();
    const room = planModelView(s, 'imperial').room!;
    const bare = doors(s)[1]!;
    bare.children = [];
    bare.slots = [];
    const from = bare.points[0].y;
    const top = room.wallDetails.findIndex((w) => w.startY === w.endY && w.startY > room.y + F);
    check('its wall moves', offsetRoomWall(s, top, -6 * F, 'imperial').ok);
    check('and it goes along', Math.abs(from - doors(s)[1]!.points[0].y - 6 * F) < 1, doors(s)[1]!.points);
    offsetRoomWall(s, rightWall(s), -10 * F, 'imperial');
    check('it stays clear of the corner', doors(s)[1]!.bounds.right <= room.x + 50 * F + 1, doors(s)[1]!.bounds);
  }

  console.log('\nA dimension and its number are one thing');
  {
    const s = await legacyPlan();
    const doc = s.loaded.document;
    const line = nodes(s, 'RVDimensionLine')[0];
    const both = withDimensionParts(doc, [line.id]);
    check('the line brings its number', both.length === 2, both);
    const number = both.find((id) => id !== line.id)!;
    check('and the number brings its line', withDimensionParts(doc, [number]).includes(line.id));
    const door = doors(s)[0];
    check('nothing else gains a partner', withDimensionParts(doc, [door.id]).length === 1);
  }

  console.log('\nHow a room dimension is drawn');
  {
    const s = await legacyPlan();
    check('the room is dimensioned', dimensionTheRoom(s, 'imperial').ok);
    s.refresh();
    const drawn = s.scene.primitives.filter((p) => p.type === 'dimension');
    // Two drawn by hand and one for each wall carry arrowheads; the two leads of each wall do not.
    check('only the measuring lines carry arrowheads', drawn.filter((p) => !p.witness).length === 6 && drawn.filter((p) => p.witness).length === 8, drawn.map((p) => [p.pts, p.witness]));
    const out = Math.max(...doors(s).map((d) => d.bounds.right));
    const line = Math.max(...drawn.filter((p) => !p.witness && p.pts[0] === p.pts[2] && p.pts[0]! !== 36 * F).map((p) => p.pts[0]!));
    check('the dimension stands clear of the doors', line > out, { line, out });
  }

  console.log(`\n${passed}/${passed + failed} checks passed`);
  if (failed) process.exit(1);
}

void main();
