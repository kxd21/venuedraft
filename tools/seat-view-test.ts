/** Seat view geometry: clear gaps between shapes and seat order. */
import assert from 'node:assert/strict';
import { closestOnPolygon, gapBetween, insidePolygon, seatOrder, tablePlaces } from '../src/renderer/src/seat-view.js';
import { seatReportHtml } from '../src/renderer/src/seat-report.js';
import { countSeatViews, rateSeat, rateSight, ratingLine, type Sight } from '../src/renderer/src/seat-ratings.js';
import * as THREE from 'three';
import type { Room3D } from '../src/renderer/src/gear3d/placement.js';
import { rateSeats } from '../src/renderer/src/seat-sightlines.js';
import { findSavedView, nextViewName, parseSavedViews } from '../src/format/saved-views.js';
import { clearSpot, gearOfLabel, insideRoom, roomTexts, spreadTags, textAnchor } from '../src/renderer/src/seat-text.js';
import { M, planX, planY, worldZ } from '../src/renderer/src/gear3d/frame.js';

type P = [number, number];
const sq = (x: number, z: number, s = 1): P[] => [
  [x, z],
  [x + s, z],
  [x + s, z + s],
  [x, z + s],
];

// Two squares 2 m apart side by side: 2 m clear.
let g = gapBetween(sq(0, 0), sq(3, 0));
assert.ok(Math.abs(g.gap - 2) < 1e-9, `gap ${g.gap}`);
// Diagonal corners: sqrt(2).
g = gapBetween(sq(0, 0), sq(2, 2));
assert.ok(Math.abs(g.gap - Math.SQRT2) < 1e-9);
// Overlap: zero.
assert.equal(gapBetween(sq(0, 0, 2), sq(1, 1)).gap, 0);
// A small square inside a big one: zero.
assert.equal(gapBetween(sq(0, 0, 10), sq(4, 4)).gap, 0);

assert.ok(insidePolygon([0.5, 0.5], sq(0, 0)));
assert.ok(!insidePolygon([1.5, 0.5], sq(0, 0)));
assert.deepEqual(closestOnPolygon([0.5, 3], sq(0, 0)), [0.5, 1]);

// Stage at z = 0, audience toward +z. Two rows of three; looking at the
// stage (toward -z) the audience's right is +x.
const seats = [
  { x: 0, z: 5.1, n: 'b2' },
  { x: 1, z: 4, n: 'a3' },
  { x: -1, z: 4.1, n: 'a1' },
  { x: 0, z: 4, n: 'a2' },
  { x: -1, z: 5, n: 'b1' },
  { x: 1, z: 5, n: 'b3' },
];
const order = seatOrder(seats, [0, 0], [0, 5]).map((s) => s.n);
// Front row first, left to right as the audience sees the stage, then the next row.
assert.deepEqual(order, ['a1', 'a2', 'a3', 'b1', 'b2', 'b3']);

// Seat ratings: rules of thumb.
const sight = (over: Partial<Sight> = {}): Sight => ({
  target: 'Screen',
  distance: 10,
  picture: 2,
  offAxis: 10,
  up: 8,
  blocked: 'clear',
  ...over,
});
assert.equal(rateSight(sight()).grade, 0); // 5 picture heights, straight on
assert.equal(rateSight(sight({ distance: 14 })).grade, 1); // 7 heights
assert.equal(rateSight(sight({ distance: 20 })).grade, 2); // 10 heights
assert.equal(rateSight(sight({ distance: 2 })).grade, 1); // too close
assert.equal(rateSight(sight({ offAxis: 50 })).grade, 1);
assert.equal(rateSight(sight({ offAxis: 70 })).grade, 2);
assert.equal(rateSight(sight({ up: 35 })).grade, 1);
assert.equal(rateSight(sight({ blocked: 'partly', blocker: 'Truss' })).grade, 1);
const blocked = rateSight(sight({ blocked: 'blocked', blocker: 'Line array' }));
assert.equal(blocked.grade, 2);
assert.equal(blocked.reasons[0], 'Line array blocks the screen');
// The best screen counts; a blocked one does not spoil a clear one.
assert.equal(rateSeat([sight({ blocked: 'blocked' }), sight()])!.grade, 0);
assert.equal(rateSeat([]), null);
assert.equal(ratingLine(rateSeat([sight()])), 'Good view');
assert.equal(ratingLine(rateSeat([sight({ offAxis: 50 })])), 'Fair view: 50° off to the side of the screen');
// Worse seats score higher inside a grade.
assert.ok(rateSight(sight({ distance: 15 })).score > rateSight(sight({ distance: 13 })).score);

// Saved views: damaged entries and repeats are dropped; names are found case-blind.
const views = parseSavedViews([
  { id: 'a', name: 'From FOH', position: [0, 1, 2], target: [0, 1, 0] },
  { id: 'a', name: 'Again', position: [0, 1, 2], target: [0, 1, 0] },
  { id: 'b', name: '', position: [0, 1, 2], target: [0, 1, 0] },
  { id: 'c', name: 'CEO table', position: [0, 1], target: [0, 1, 0] },
  { id: 'd', name: 'Seat 12', position: [1, 1, 1], target: [0, 1, 0], seatId: 12, fov: 58 },
]);
assert.deepEqual(views.map((v) => v.id), ['a', 'd']);
assert.equal(findSavedView(views, 'from foh')?.id, 'a');
assert.equal(findSavedView(views, 'd')?.seatId, 12);
assert.equal(nextViewName(views), 'View 3');

// Sightlines in a tiny room: a 10 ft screen at the front (facing +y), one
// chair 30 ft back, and a speaker cabinet that can stand between them.
{
  const U = 120; // plan units per foot
  const FTM = 0.3048;
  const item = (id: number, kind: string, x: number, y: number, w: number, d: number, facing = Math.PI / 2) =>
    ({ id, name: kind, kind, x: x * U, y: y * U, w: w * U, d: d * U, facing, outline: [] }) as unknown as Room3D['items'][number];
  const room = {
    walls: [],
    partitions: [],
    floorLines: [],
    drapes: [],
    items: [item(1, 'screen', 0, 0, 10, 1), item(2, 'chair', 0, 30, 1.5, 1.5, -Math.PI / 2), item(3, 'speaker', 8, 15, 2, 2)],
    minX: -600,
    minY: -100,
    maxX: 600,
    maxY: 4000,
    stage: null,
    audience: null,
  } as Room3D;
  // World boxes: plan (x, y) feet sit at world (x, -y) (gear3d/frame.ts).
  const box = (x: number, y: number, w: number, d: number, h0: number, h1: number) =>
    new THREE.Box3(new THREE.Vector3((x - w / 2) * FTM, h0 * FTM, -(y + d / 2) * FTM), new THREE.Vector3((x + w / 2) * FTM, h1 * FTM, -(y - d / 2) * FTM));
  const fp = new Map([
    [1, box(0, 0, 10, 1, 4, 12)],
    [2, box(0, 30, 1.5, 1.5, 0, 3)],
    [3, box(8, 15, 2, 2, 0, 12)],
  ]);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2 * FTM, 12 * FTM, 2 * FTM));
  cab.position.set(8 * FTM, 6 * FTM, -15 * FTM);
  cab.updateMatrixWorld(true);
  cab.userData.ids = [3];
  const input = { room, footprints: fp, pick: [cab] };
  assert.equal(rateSeats(input).get(2)?.grade, 0, 'clear view');
  // Moving the cabinet 8 ft left puts it straight in the way.
  const moved = rateSeats({ ...input, moved: new Map([[3, { dx: -8 * FTM, dz: 0 }]]) }).get(2)!;
  assert.equal(moved.grade, 2, 'blocked view');
  assert.equal(moved.reasons[0], 'speaker blocks the screen');
  // only: just the seats asked for.
  assert.equal(rateSeats({ ...input, only: [99] }).size, 0);
  // A guest 3 ft in front, on the same floor: their head hides part of the picture.
  const crowded = {
    ...input,
    room: { ...room, items: [...room.items, item(4, 'chair', 0, 27, 1.5, 1.5, -Math.PI / 2)] },
    footprints: new Map([...fp, [4, box(0, 27, 1.5, 1.5, 0, 3)]]),
  };
  const behind = rateSeats(crowded).get(2)!;
  assert.equal(behind.grade, 1);
  assert.equal(behind.reasons[0], 'The guest in front blocks part of the screen');
  assert.equal(rateSeats({ ...crowded, heads: false }).get(2)!.grade, 0);
  assert.equal(rateSeats(crowded).get(4)!.grade, 0, 'the front guest sees fine');
  // The seat upstairs, the screen a floor below: nobody sees through the floor.
  const upstairs = { ...input, footprints: new Map([...fp, [2, box(0, 30, 1.5, 1.5, 20, 23)]]) };
  const slab = { y: 20 * FTM, rect: { minX: -50 * FTM, maxX: 50 * FTM, minZ: -100 * FTM, maxZ: 10 * FTM } };
  assert.equal(rateSeats({ ...upstairs, floors: [slab] }).get(2)!.reasons[0], 'The floor blocks the screen');
  // With a stage on its own floor, the seat is rated on that instead.
  const ownStage = {
    ...upstairs,
    room: { ...room, items: [...room.items, item(5, 'riser', 0, 5, 16, 8)] },
    footprints: new Map([...upstairs.footprints, [5, box(0, 5, 16, 8, 20, 22)]]),
  };
  assert.equal(rateSeats({ ...ownStage, floors: [slab] }).get(2)!.grade, 0, 'sees the stage upstairs');
  // A balcony ends short of the stage, so its seats look over the edge.
  const balcony = { ...slab, rect: { ...slab.rect, maxZ: -29 * FTM } };
  assert.equal(rateSeats({ ...upstairs, floors: [balcony] }).get(2)!.grade < 2, true);
}

// Table and seat: a numbered round table, chairs counted clockwise from the stage side.
{
  const T = (id: number, kind: string, x: number, y: number, w = 18) => ({ id, kind, x, y, w, d: w });
  const room = {
    stage: [0, -1000] as [number, number],
    items: [T(10, 'table-round', 0, 0, 660), T(11, 'chair', 0, -420), T(12, 'chair', 420, 0), T(13, 'chair', 0, 420), T(14, 'chair', -420, 0), T(20, 'chair', 5000, 5000)],
  };
  const places = tablePlaces(room, [{ x: 10, y: 5, text: '12' }, { x: 3000, y: 0, text: 'Buffet' }]);
  assert.equal(places.get(11), 'Table 12, seat 1'); // toward the stage
  // Then clockwise on the plan (+y up the page): stage side, left, far side, right.
  assert.equal(places.get(14), 'Table 12, seat 2');
  assert.equal(places.get(13), 'Table 12, seat 3');
  assert.equal(places.get(12), 'Table 12, seat 4');
  assert.equal(places.has(20), false); // not at a table
  assert.equal(tablePlaces(room, []).size, 0); // no numbers, no places
}

// The ratings page lists the seats to check, worst first.
{
  const room = { walls: [], partitions: [], floorLines: [], drapes: [], items: [], minX: 0, minY: 0, maxX: 1000, maxY: 1000, stage: null, audience: null } as Room3D;
  const r = (grade: 0 | 1 | 2, reason?: string) => ({ grade, reasons: reason ? [reason] : [], score: grade * 10 });
  const html = seatReportHtml({
    planName: 'Gala <Ballroom>',
    room,
    seats: [
      { id: 1, n: 1, name: 'Table 1, seat 1', x: 100, y: 100, rating: r(0) },
      { id: 2, n: 2, name: 'Table 1, seat 2', x: 200, y: 100, rating: r(1, '7.0 picture heights from the screen') },
      { id: 3, n: 3, name: 'Table 2, seat 1', x: 300, y: 100, rating: r(2, 'Truss blocks the screen') },
    ],
    colors: ['#0a0', '#fa0', '#e00'],
    date: 'December 10, 2026',
  });
  assert.ok(html.includes('Gala &lt;Ballroom&gt;'));
  assert.ok(html.indexOf('Truss blocks') < html.indexOf('7.0 picture'), 'poor seats first');
  assert.ok(html.includes('<b>1</b> good'));
  assert.ok(!html.includes('<script'));
}


// Plan text in 3D (seat-text.ts): tags sit on top of what is there, else on
// the floor; text outside the room (title blocks) stays off.
{
  const m = M;
  const wz2 = worldZ;
  // A 30 in high table at plan (1200, 1200), 60 in across.
  const fp = new Map<number, THREE.Box3>([
    [1, new THREE.Box3(new THREE.Vector3(900 * m, 0, wz2(1500)), new THREE.Vector3(1500 * m, 300 * m, wz2(900)))],
    // A 16 ft truss tower: too tall to stand a tag on.
    [2, new THREE.Box3(new THREE.Vector3(2900 * m, 0, wz2(3100)), new THREE.Vector3(3100 * m, 1920 * m, wz2(2900)))],
  ]);
  const onTable = textAnchor(1200, 1200, fp);
  assert.ok(Math.abs(onTable.y - (300 * m + 0.05)) < 1e-9, `on the table: ${onTable.y}`);
  assert.ok(Math.abs(onTable.z - wz2(1200)) < 1e-9, 'plan y runs to world −z');
  assert.ok(Math.abs(textAnchor(2000, 2000, fp).y - 0.05) < 1e-9, 'open floor');
  assert.ok(Math.abs(textAnchor(3000, 3000, fp).y - 0.05) < 1e-9, 'not on top of a truss tower');
  const room = { minX: 0, minY: 0, maxX: 6000, maxY: 6000 } as unknown as Room3D;
  const shown = roomTexts(
    [
      { x: 1200, y: 1200, text: 'Table 1' },
      { x: 9000, y: 100, text: 'Title block' },
      { x: 100, y: 100, text: '   ' },
      { x: 200, y: 200, text: 'A very long note about where the coat check will go tonight' },
    ],
    room,
    fp,
  );
  assert.deepEqual(
    shown.map((s) => s.text),
    ['Table 1', 'A very long note about where the coat c…'],
  );
  assert.deepEqual(roomTexts([{ x: 1, y: 1, text: 'x' }], null, fp), []);
  // Text typed on a wall, or past it, lands inside the room, where 3D shows it.
  const past = insideRoom(new THREE.Vector3(6500 * m, 0, wz2(3000)), room);
  assert.equal(roomTexts([{ x: planX(past.x), y: planY(past.z), text: 'Bar' }], room, fp).length, 1);
  assert.ok(Math.abs(planY(past.z) - 3000) < 1e-6, 'only the side it was past moves');
}

// Tags in one spot: the nearest keeps its place, the next move up, the rest
// turn into dots. Nothing shown overlaps, whatever the crowd.
{
  const crowd = Array.from({ length: 12 }, (_, i) => ({ x: 300 + (i % 4) * 25, y: 200 + (i % 3) * 6, w: 60 + i * 9, h: 24 }));
  const ups = spreadTags(crowd);
  assert.equal(ups[0], 0);
  assert.ok(ups.some((u) => u != null && u > 0));
  assert.ok(ups.some((u) => u == null));
  const shown = crowd.flatMap((b, i) => (ups[i] == null ? [] : [{ ...b, y: b.y - ups[i]! }]));
  for (const [i, a] of shown.entries())
    for (const b of shown.slice(i + 1))
      assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || a.y <= b.y - b.h || b.y <= a.y - a.h, 'tags overlap');
  // Far apart: nobody moves. A distance label in the way: the tag steps up.
  assert.deepEqual(spreadTags([{ x: 0, y: 0, w: 50, h: 20 }, { x: 200, y: 0, w: 50, h: 20 }]), [0, 0]);
  assert.ok(spreadTags([{ x: 0, y: 0, w: 50, h: 20 }], [{ x: 10, y: 4, w: 40, h: 20 }])[0]! > 0);
}

console.log('seat-view-test: ok');
{
  // A distance label goes to a part of its line that no bar covers, on purpose.
  const view = { w: 1000, h: 700 };
  const bar = { x: 500, y: 700, w: 900, h: 90 };
  const size = { w: 120, h: 24 };
  const clear = (p: { x: number; y: number } | null, taken: Array<{ x: number; y: number; w: number; h: number }>) =>
    !!p && p.x >= 60 && p.x <= 940 && p.y >= 12 && p.y <= 688 && taken.every((t) => Math.abs(t.x - p.x) >= (t.w + 120) / 2 || p.y + 12 <= t.y - t.h || p.y - 12 >= t.y);
  assert.deepEqual(clearSpot([{ x: 300, y: 300 }], size, view, [bar]), { x: 300, y: 300 });
  assert.deepEqual(clearSpot([{ x: 300, y: 650 }, { x: 320, y: 500 }], size, view, [bar]), { x: 320, y: 500 }, 'further along the line');
  assert.ok(clear(clearSpot([{ x: 300, y: 650 }], size, view, [bar]), [bar]), 'beside the bar when the whole line is under it');
  const crowd = [bar, { x: 300, y: 610, w: 300, h: 60 }];
  assert.ok(clear(clearSpot([{ x: 300, y: 650 }], size, view, crowd), crowd));
  assert.ok(clear(clearSpot([{ x: 995, y: 300 }], size, view, [bar]), [bar]), 'not cut at the edge');
  assert.equal(clearSpot([{ x: -400, y: 300 }], size, view, [bar]), null, 'not dragged in from off the picture');
}
{
  // What a label names does not hide it; a wall of screens in front of it does.
  const box = (x: number, z: number, w: number, d: number, h: number) => new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, h, z + d / 2));
  const things = new Map([
    [1, box(0, 0.8, 1.8, 0.7, 0.75)], // the desk by the label
    [2, box(0, 0.8, 0.8, 0.5, 1.1)], // its console
    [3, box(0, 1.6, 0.6, 0.6, 1.8)], // the operator behind
    [4, box(1.2, 2.2, 0.7, 0.7, 1.4)], // a rack by the operator
    [5, box(0, 1, 6, 0.2, 4)], // an LED wall
    [6, box(0, 9, 1.8, 0.7, 0.75)], // a table across the room
  ]);
  assert.deepEqual([...gearOfLabel({ x: 0, z: 0 }, things)].sort(), [1, 2, 3, 4]);
  assert.ok(gearOfLabel({ x: 0, z: 1 }, things).has(5), 'a label on the wall itself');
}
console.log('labels in the clear: ok');

assert.deepEqual(
  countSeatViews([
    { grade: 0, reasons: [] },
    { grade: 1, reasons: ['6.4 picture heights from the screen'] },
    { grade: 1, reasons: ['7.1 picture heights from the screen', '50° off to the side of the screen'] },
    { grade: 2, reasons: ['65° off to the side of the screen'] },
  ]),
  { good: 1, fair: 2, poor: 1, reasons: [{ text: 'over 6 picture heights from the screen', seats: 2 }, { text: 'over 60° off to the side of the screen', seats: 1 }] },
);
console.log('seat views counted for the report: ok');
