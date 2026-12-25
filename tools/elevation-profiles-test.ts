/**
 * Front/Side view line art: every kind of gear draws something sensible.
 */
import assert from 'node:assert/strict';

import { elevationCategory, elevationProfile, lineArrayHang, nameHeight, type Profile } from '../src/renderer/src/elevation-profiles.js';
import { lineArrayBoxes, lineArrayFamily, withLineArrayBoxes } from '../src/inventory/mounting.js';
import { drapeRunHeight } from '../src/renderer/src/gear3d/placement.js';
import { placeItems, type ElevationItem } from '../src/renderer/src/ElevationCanvas.js';
import { turnBounds, turnItems } from '../src/renderer/src/show-side.js';
import { typicalWeightLb } from '../src/format/load-check.js';
import { catalogSpec } from '../src/format/catalog-specs.js';

const IN = 10;
const FT = 120;

// Room Viewer's own names that the inventory classifier leaves undrawn.
assert.equal(elevationCategory('Standard 18"x18"'), 'chair');
assert.equal(elevationCategory('Stage 24\' x 12\' x 24"'), 'riser');
assert.equal(elevationCategory('Barco LC w/1.2 Lens'), 'projector');
assert.equal(elevationCategory('RCF EVOX 12'), 'speaker');

assert.equal(nameHeight('Stage 24\' x 12\' x 24"'), 24 * IN);
assert.equal(nameHeight('Pipe and Drape 10\' tall'), 10 * FT);
assert.equal(nameHeight('Round 60"'), null);

const cases: [string, number, number, number, number][] = [
  // name, span, across, min height, max height
  ['Standard 18"x18"', 18 * IN, 18 * IN, 30 * IN, 36 * IN],
  ['6\' x 30"', 72 * IN, 30 * IN, 29 * IN, 31 * IN],
  ['Podium/Lectern', 24 * IN, 20 * IN, 46 * IN, 66 * IN],
  ['Technician', 20 * IN, 12 * IN, 66 * IN, 72 * IN],
  ['RCF EVOX 12', 14 * IN, 16 * IN, 60 * IN, 96 * IN],
  ['Stage 24\' x 12\' x 24"', 24 * FT, 12 * FT, 24 * IN, 24 * IN],
  ['Light Tree', 36 * IN, 36 * IN, 12 * FT, 12 * FT + 1 * IN],
  ['Pipe Light Tree', 36 * IN, 36 * IN, 10 * FT, 10 * FT + 2 * IN],
  ['Truss Light Tree', 36 * IN, 36 * IN, 12 * FT, 12 * FT + 1 * IN],
  ['Truss - 10\'', 10 * FT, 12 * IN, 16 * FT, 18 * FT],
  ['Wooden Floor Stands', 50 * IN, 20 * IN, 20 * IN, 28 * IN],
  ['White Lounge Chair', 32 * IN, 30 * IN, 32 * IN, 32 * IN],
  ['Bar Stool', 18 * IN, 18 * IN, 42 * IN, 42 * IN],
  ['RCF EVOX 12 Array System', 16 * IN, 22 * IN, 80 * IN, 88 * IN],
  ['L-Acoustics Kiva II Ground Stack', 20.5 * IN, 15.7 * IN, 40 * IN, 44 * IN],
  ['Modern Acrylic Podium', 30 * IN, 16 * IN, 46 * IN, 56 * IN],
  ['Microphone Stand with Boom', 24 * IN, 24 * IN, 55 * IN, 60 * IN],
  ['Yamaha Rio1608-D2 Stage Box 6U', 24 * IN, 20 * IN, 16 * IN, 17 * IN],
  ['Mystery crate', 30 * IN, 30 * IN, 36 * IN, 36 * IN],
];
for (const [name, span, across, lo, hi] of cases) {
  for (const facing of ['front', 'side'] as const) {
    const p = elevationProfile({ name, span: facing === 'front' ? span : across, across: facing === 'front' ? across : span, facing });
    assert.ok(p.ops.length > 0, `${name} ${facing}: draws something`);
    assert.ok(p.height >= lo - 1 && p.height <= hi + 1, `${name} ${facing}: height ${p.height / IN}" not in ${lo / IN}–${hi / IN}"`);
    for (const op of p.ops) {
      const nums = op.k === 'circle' ? [op.cx, op.cy, op.r] : op.pts;
      assert.ok(nums.every(Number.isFinite), `${name} ${facing}: finite geometry`);
    }
  }
}

// Flown truss follows the trim height it is given.
assert.equal(elevationProfile({ name: 'Truss - 10\'', span: 10 * FT, across: 12 * IN, facing: 'front', trimHeight: 11 * FT }).height, 12 * FT);

// An LED wall edge-on stands on a 12" truss tower behind its cabinets, as in
// 3D; face-on the tower is hidden. A curved wall edge-on fills its depth.
{
  const xsOf = (p: ReturnType<typeof elevationProfile>) => p.ops.flatMap((op) => (op.k === 'circle' ? [op.cx] : op.pts.filter((_, i) => i % 2 === 0)));
  const straight = elevationProfile({ name: "Center LED Wall 19.7' W x 13.1' H", span: 6 * IN, across: 19.7 * FT, facing: 'side' });
  assert.ok(Math.abs(straight.height - 13.1 * FT) < 1, 'edge-on LED wall is as tall as named');
  assert.ok(straight.minX <= -12 * IN, 'edge-on LED wall has its truss tower behind');
  const lacing = straight.ops.find((op) => op.k === 'line' && op.thin && op.pts.length >= 20);
  assert.ok(lacing, 'the tower is laced zig-zag up its height');
  const face = elevationProfile({ name: "Center LED Wall 19.7' W x 13.1' H", span: 19.7 * FT, across: 6 * IN, facing: 'front' });
  assert.ok(face.minX >= 0 && face.maxX <= 19.7 * FT, 'face-on: the tower is hidden behind');
  const deep = 4 * FT;
  const curved = elevationProfile({ name: "SL LED Wing 19.7' W x 13.1' H Curved 90°", span: deep, across: 17.7 * FT, facing: 'side' });
  const cab = curved.ops.find((op) => op.k === 'shape' && op.fill === 'sheet' && Math.min(...xsOf({ ...curved, ops: [op] })) === 0);
  assert.ok(cab && Math.max(...xsOf({ ...curved, ops: [cab] })) === deep, 'curved wall edge-on: cabinets span back to front');
  assert.ok(Math.min(...xsOf(curved)) <= -12 * IN, 'curved wall edge-on: tower behind');
}
// Line arrays: one item is one hang, its box count set in the name (Bentley:
// 16 Kiva on the pull sheet flew as 2 hangs of 8, not fixed 4-box hangs).
assert.equal(lineArrayBoxes('Kiva array x4'), 4);
assert.equal(lineArrayBoxes('Kiva 8 box'), 8);
assert.equal(lineArrayBoxes('K2 12-box hang'), 12);
assert.equal(lineArrayBoxes('L-Acoustics Kiva II'), null);
assert.equal(lineArrayBoxes('Banquet table x8'), null);
assert.equal(withLineArrayBoxes('Kiva array x4', 8), 'Kiva array x8');
assert.equal(withLineArrayBoxes('Kiva 8 box', 6), 'Kiva 6 box');
assert.equal(withLineArrayBoxes('L-Acoustics Kiva II', 8), 'L-Acoustics Kiva II x8');
assert.equal(lineArrayFamily('L-Acoustics Kiva II Flown Array x8'), 'L-Acoustics Kiva II Flown Array');
{
  const lowest = (p: Profile): number => Math.min(...p.ops.flatMap((op) => (op.k === 'circle' ? [op.cy - op.r] : op.pts.filter((_, i) => i % 2 === 1))));
  const trim = 20 * FT;
  for (const facing of ['front', 'side'] as const) {
    const four = elevationProfile({ name: 'Kiva array x4', span: 20.5 * IN, across: 15.7 * IN, facing, trimHeight: trim });
    const eight = elevationProfile({ name: 'Kiva array x8', span: 20.5 * IN, across: 15.7 * IN, facing, trimHeight: trim });
    // A flown hang hangs from trim, as in 3D, and 8 boxes reach further down than 4.
    assert.ok(lowest(four) > 8 * FT, `flown Kiva ${facing}: in the air, not on the floor (${lowest(four) / FT} ft)`);
    assert.ok(lowest(eight) < lowest(four) - 2 * 6 * IN, `8 boxes hang lower than 4 (${facing})`);
  }
  const box = lineArrayHang(20.5 * IN, 15.7 * IN, 'Kiva array x8', trim).boxH;
  const front = elevationProfile({ name: 'Kiva array x8', span: 20.5 * IN, across: 15.7 * IN, facing: 'front', trimHeight: trim });
  assert.ok(Math.abs(trim - lowest(front) - 8 * box) < 1, 'front: 8 boxes under the frame at trim');
  // Ground stacked: "8 box" counts too.
  const stack = (name: string): number => elevationProfile({ name, span: 20.5 * IN, across: 15.7 * IN, facing: 'front' }).height;
  assert.ok(stack('Kiva 8 box Ground Stack') > stack('Kiva 4 box Ground Stack') + 3 * 6 * IN, 'a ground stack draws the boxes its name gives');
}
// Weight follows the box count: per box from the maker's sheet, times the boxes.
const weigh = (name: string) => typicalWeightLb({ name, category: 'speaker', minX: 0, maxX: 205, minY: 0, maxY: 157 });
assert.equal(weigh('Kiva array x8'), 8 * 31);
assert.equal(weigh('Kiva array x4'), 4 * 31);
assert.equal(weigh('L-Acoustics Kiva II'), 31);
assert.equal(catalogSpec('L-Acoustics Kiva II Flown Array x4')?.weightLb, 139);
assert.equal(catalogSpec('L-Acoustics Kiva II Flown Array x8')?.weightLb, 278);
assert.equal(catalogSpec('L-Acoustics Kiva II x8')?.weightLb, 247.2);

// Front is the audience's view whichever end the stage is at: chairs nearest,
// then the stage, then the projector behind it (farthest is painted first).
{
  const show = (up: 1 | -1): ElevationItem[] => [
    { id: 1, name: 'Standard 18"x18"', x: 100, y: -20 * FT * up, width: 18 * IN, height: 18 * IN, facing: (Math.PI / 2) * up },
    { id: 2, name: 'Stage 24\' x 12\' x 24"', x: 0, y: 20 * FT * up, width: 24 * FT, height: 12 * FT },
    { id: 3, name: 'Barco LC w/1.2 Lens', x: 0, y: 30 * FT * up, width: 18 * IN, height: 24 * IN },
  ];
  const order = (items: ElevationItem[], view: 'front' | 'side') => placeItems(items, view, new Set(), 16 * FT).map((p) => p.id);
  assert.deepEqual(order(show(1), 'front'), [3, 2, 1]);
  assert.deepEqual(order(turnItems(show(-1), 'top'), 'front'), [3, 2, 1]);
  const turned = turnBounds({ minX: -10, maxX: 200, minY: -50, maxY: 90 }, 'top');
  assert.deepEqual([turned.minX, turned.maxX, turned.minY, turned.maxY], [-200, 10, -90, 50]);
  // Side: seen from the right of the sheet, so the item farther right is nearer.
  const across = [{ ...show(1)[0]!, id: 7, x: 500 }, { ...show(1)[0]!, id: 8, x: -500 }];
  assert.deepEqual(order(across, 'side'), [8, 7]);
}

// Drape: a run stands as tall in Front as in 3D, on the floor even where it
// touches the deck, with the picture 3D lets into it drawn in front of the cloth.
{
  assert.equal(drapeRunHeight({ sectionNames: ['Drape 10\' x 8\'', 'Drape 10\' x 10\''], tech: false }, [], 0), 10 * FT);
  assert.equal(drapeRunHeight({ sectionNames: ['Drape 10\' x 8\''], tech: false }, [12 * FT], 0), 13 * FT);
  assert.equal(drapeRunHeight({ sectionNames: ['Drape 10\' x 8\''], tech: false }, [22 * FT], 20 * FT), 19 * FT);
  const drape = (id: number, x: number): ElevationItem => ({ id, name: 'Drape 10\' x 8\'', x, y: 0, width: 10 * FT, height: 120, tall: 13 * FT });
  const placed = placeItems(
    [
      { id: 9, name: 'Stage 24\' x 12\' x 24"', x: 5 * FT, y: 0, width: 24 * FT, height: 12 * FT },
      { id: 1, name: 'Projection screen', x: 5 * FT, y: 0, width: 12 * FT, height: 120, picture: { bottom: 4 * FT, top: 12 * FT } },
      drape(1, 0),
      drape(2, 10 * FT),
    ],
    'front',
    new Set(),
    16 * FT,
  );
  const cloth = placed.filter((p) => p.profile.category === 'drape');
  assert.ok(cloth.length === 2 && cloth.every((p) => p.bottom === 0 && Math.abs(p.profile.height - 13 * FT) < 2 * IN), 'every section as tall as its run, from the floor');
  const picture = placed.findIndex((p) => p.name === 'Projection screen');
  assert.ok(placed.every((p, i) => p.profile.category !== 'drape' || i < picture), 'the picture is drawn over the cloth');
  assert.equal(placed[picture]!.bottom, 0);
}
// Steps seen end-on have a rail post each side and nothing across between them.
{
  const steps = elevationProfile({ name: 'Stairs 4\' x 3\' x 24"', span: 4 * FT, across: 3 * FT, facing: 'front' });
  assert.ok(!steps.ops.some((op) => op.k === 'line' && op.pts[0] !== op.pts[2] && op.pts[1]! > 24 * IN + 1), 'no bar across the top');
}

console.log('elevation profiles: ok');
