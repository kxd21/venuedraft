/**
 * 3D view: gear recipes build for every kind, footprints and facing read
 * from plan outlines, joined drape becomes one straight run, and screens are
 * cut into it.
 */

import { classify } from '../src/inventory/classify.js';
import assert from 'node:assert/strict';

import type { Scene, ScenePrimitive } from '../src/format/scene.js';
import * as THREE from 'three';

import { Kit } from '../src/renderer/src/gear3d/kit.js';
import { arcCentreLine, arcChord, arcSag } from '../src/format/led.js';
import { isMouseWheel, orbitBy, panBy, panGrab, zoomAt } from '../src/renderer/src/plan3d-nav.js';
import { behindDrape, chainDrape, faceWrapsOut, joinCorners, ledTowerColumns, mergeCollinear, minAreaRect, readRoom, throwRatio } from '../src/renderer/src/gear3d/placement.js';
import { chairFrontFromTurn } from '../src/format/footprint.js';
import { showHealth } from '../src/renderer/src/gear3d/show-health.js';
import { buildGear, drapeFabric, drapeSection, drapeScreen, gearKind, liftTop, treeBarUnder } from '../src/renderer/src/gear3d/recipes.js';
import { chairElevation, drapeHeight, elevationProfile, restsOnTable, lightTreeStyle, materialLiftTop, mirrorProfile } from '../src/renderer/src/elevation-profiles.js';
import { gearSize } from '../src/format/place.js';
import { findBackwardDrawings, findDuplicateItems, fixedCopyName } from '../src/format/fix-show.js';

const IN = 10;
const FT = 12 * IN;

// Every kind builds something sensible and stands within reason.
const names = [
  'Standard 18"x18"',
  'Chiavari chair',
  'Round 60"',
  'Cocktail round 30"',
  '6\' x 30"',
  'Desk',
  'Stage 24\' x 12\' x 24"',
  'Stairs · Stage 24\' x 12\' x 24"',
  'Podium/Lectern',
  'Fast-Fold Screen 9x16',
  'LCD Monitor 65"',
  'JBL Speaker',
  'Subwoofer 18"',
  'Barco LC w/1.2 Lens',
  'Audio Mixer',
  'Lighting Console',
  'Camera',
  'Moving Head Light',
  'Par Can',
  'Ellipsoidal',
  'Light Tree',
  'Truss - 10\'',
  'Pipe and Drape - 12 \'',
  'Genie Lift',
  'Ladder 8\'',
  'Technician',
  'Mystery Crate 30" x 30" x 48"',
  // From Prince's photos (Dec 9).
  'Confidence Monitor 55"',
  'RCF EVOX 12',
  'Kiva II x6',
  'Kiva x8 stacked',
  'QSC K12',
  'Shock Rack 8U',
  'Stage Box 32ch',
  'Mic Stand Boom',
  'Acrylic Podium',
  'White Lounge Chair',
  'Oversize Chair',
  'Bar Stool',
  'Column',
  'Plant/Tree',
];
for (const name of names) {
  const k = new Kit();
  const ok = buildGear(k, { name, w: 0.8, d: 0.6, trim: 16 * 0.3048, outline: [[-0.4, -0.3], [0.4, -0.3], [0.4, 0.3], [-0.4, 0.3]] });
  assert.ok(ok, `${name} builds`);
  const model = k.build();
  assert.ok(model.pieces.length > 0, `${name} has parts`);
  assert.ok(model.box.max.y > 0.05 && model.box.max.y < 8, `${name} height ${model.box.max.y.toFixed(2)} m`);
  assert.ok(model.box.min.y > -0.05, `${name} stands on the floor`);
}
// To scale: gear that stands on its plan footprint fills that footprint
// (within the cloth's fall and a skirt's pleats), and stands as tall as the
// Front/Side views draw it.
{
  const m = (inches: number) => inches * 0.0254;
  const cases: Array<[string, number, number, number]> = [
    // name, plan width and depth (inches), expected height (inches)
    ['Standard 18"x18"', 18, 18, 33],
    ['Round 60"', 60, 60, 30],
    ['6\' x 30"', 72, 30, 30],
    ['Stage 24\' x 12\' x 24"', 288, 144, 24],
    ['Barco LC w/1.2 Lens', 25, 51, 36],
    ['Podium/Lectern', 24, 20, 46],
    ['Subwoofer 18"', 24, 30, 20.4],
  ];
  for (const [name, w, d, h] of cases) {
    const k = new Kit();
    buildGear(k, { name, w: m(w), d: m(d) });
    const b = k.build().box;
    const bw = b.max.x - b.min.x;
    const bd = b.max.z - b.min.z;
    assert.ok(Math.abs(bw - m(w)) < 0.09 && Math.abs(bd - m(d)) < 0.09, `${name}: ${(bw / 0.0254).toFixed(1)}x${(bd / 0.0254).toFixed(1)} in, plan ${w}x${d}`);
    assert.ok(b.max.y >= m(h) - 0.02, `${name}: ${(b.max.y / 0.0254).toFixed(1)} in tall, expected at least ${h}`);
  }
  // The stage deck is exactly the height its name gives.
  const k = new Kit();
  buildGear(k, { name: 'Stage 24\' x 12\' x 32"', w: m(288), d: m(144) });
  assert.ok(Math.abs(k.build().box.max.y - m(32)) < 0.005, 'deck height from the name');
}
// A DSM surround is the white panel hiding the monitors, not a monitor;
// the monitors themselves still face the stage as confidence monitors.
assert.equal(gearKind('White DSM Hardset Surround 12\' x 30"H'), 'surround');
assert.equal(gearKind('55" DSM on Floor Stand'), 'confidence-monitor');
assert.equal(gearKind('Stage 32\' x 12\' x 24" White Surround'), 'riser');
{
  // "White" in the name: white stage, white steps, white panel; no black skirt.
  const mats = (name: string, w = 2, d = 1) => {
    const k = new Kit();
    buildGear(k, { name, w, d });
    return new Set(k.parts.map((p) => p.material));
  };
  assert.ok(!mats('Stage 32\' x 12\' x 24" White Surround', 9.7, 3.6).has('fabric:velour'), 'white stage has no velour skirt');
  assert.ok(mats('Stage 32\' x 12\' x 24"', 9.7, 3.6).has('fabric:velour'), 'plain stage keeps its black skirt');
  assert.ok(mats('White Steps w/ Acrylic Handrail 24"', 1.2, 1.2).has('matte:white'), 'white steps');
  assert.ok(mats('White DSM Hardset Surround 12\' x 30"H', 3.6, 0.05).has('matte:white'), 'white surround panel');
  // Fills and foldback sit on the floor: no tripod, so nothing reaches 5 ft.
  const fill = new Kit();
  buildGear(fill, { name: 'QSC K8.2 Front Fill', w: 0.28, d: 0.27 });
  assert.ok(fill.build().box.max.y < 0.8, 'front fill has no tripod');
  // A fill on a sub pole: cabinet about 3 ft above its base, on a bare pole (no tripod legs).
  const poled = new Kit();
  buildGear(poled, { name: 'QSC K8.2 Front Fill on Sub Pole', w: 0.28, d: 0.27 });
  const pb = poled.build().box;
  assert.ok(pb.max.y > 1.3 && pb.max.y < 1.6, `pole fill top ${pb.max.y.toFixed(2)} m`);
  assert.ok(pb.max.x - pb.min.x < 0.35, 'pole fill has no tripod legs');
  assert.equal(drapeFabric("White Drape 30'H x 10'W"), 'fabric:linen');
  assert.equal(drapeFabric("Black Velour 16'"), 'fabric:velour');
}
assert.equal(gearKind('Standard 18"x18"'), 'chair');
assert.equal(gearKind('Door - Double (In)'), 'door');
assert.equal(buildGear(new Kit(), { name: 'Door - Double (In)', w: 1, d: 0.2 }), false, 'doors open walls, not models');

// A 1.2 lens reads as 1.2; no lens gives the common 1.5.
assert.equal(throwRatio('Barco LC w/1.2 Lens'), 1.2);
assert.equal(throwRatio('Epson 1.8:1 throw'), 1.8);
assert.equal(throwRatio('Projector'), 1.5);

// Smallest rectangle of a turned box finds the turn and the size.
{
  const a = (30 * Math.PI) / 180;
  const pts: Array<[number, number]> = [
    [-50, -20],
    [50, -20],
    [50, 20],
    [-50, 20],
  ].map(([x, y]) => [100 + x * Math.cos(a) - y * Math.sin(a), 200 + x * Math.sin(a) + y * Math.cos(a)]);
  const r = minAreaRect(pts);
  assert.ok(Math.abs(r.cx - 100) < 1e-6 && Math.abs(r.cy - 200) < 1e-6, 'centre');
  assert.ok(Math.abs(Math.max(r.len, r.wid) - 100) < 1e-6 && Math.abs(Math.min(r.len, r.wid) - 40) < 1e-6, 'size');
}

// Five drape sections joined end to end, wobbling an inch off line, become
// one straight run; a corner splits it in two.
{
  const sections = [0, 1, 2, 3, 4].map((i) => ({
    id: 10 + i,
    name: 'Pipe and Drape - 10\'',
    ends: [
      [i * 10 * FT, i % 2 ? IN : 0],
      [(i + 1) * 10 * FT, i % 2 ? 0 : IN],
    ] as [[number, number], [number, number]],
  }));
  // Shuffle and flip one so chaining has to work for it.
  const shuffled = [sections[3]!, sections[0]!, { ...sections[2]!, ends: [sections[2]!.ends[1], sections[2]!.ends[0]] as typeof sections[0]['ends'] }, sections[4]!, sections[1]!];
  const runs = chainDrape(shuffled);
  assert.equal(runs.length, 1, 'one run');
  assert.equal(runs[0]!.joints.length, 6);
  const [a, b] = [runs[0]!.joints[0]!, runs[0]!.joints[5]!];
  for (const p of runs[0]!.joints) {
    const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    assert.ok(Math.abs(cross) < 1e-6, 'every joint on the line');
  }
  const corner = chainDrape([
    { id: 1, name: 'd', ends: [[0, 0], [10 * FT, 0]] },
    { id: 2, name: 'd', ends: [[10 * FT, 0], [10 * FT, 10 * FT]] },
  ]);
  assert.equal(corner.length, 2, 'a right angle is two legs');
}

// A room: drape across the back, a projector behind it aimed at the room,
// chairs facing a round table. The projector implies a screen cut in the drape.
{
  let id = 1;
  const prim = (owner: string, type: ScenePrimitive['type'], pts: number[]): ScenePrimitive => ({
    id: id,
    nodeId: id,
    selectId: id,
    type,
    pts,
    color: 0,
    cls: 'RVShape',
    layer: 'furniture',
    discipline: 'Staging',
    owner,
  });
  const prims: ScenePrimitive[] = [];
  const rect = (owner: string, cx: number, cy: number, w: number, d: number) => {
    prims.push(prim(owner, 'polygon', [cx - w / 2, cy - d / 2, cx + w / 2, cy - d / 2, cx + w / 2, cy + d / 2, cx - w / 2, cy + d / 2]));
    id++;
  };
  // Walls.
  for (const [x0, y0, x1, y1] of [
    [0, 0, 600 * IN, 0],
    [600 * IN, 0, 600 * IN, 600 * IN],
    [600 * IN, 600 * IN, 0, 600 * IN],
    [0, 600 * IN, 0, 0],
  ]) {
    prims.push({ ...prim('', 'line', [x0!, y0!, x1!, y1!]), owner: undefined, layer: 'walls', penWidth: 40 });
    id++;
  }
  // Drape: three 10' sections along y = 60', uprights drawn as half circles.
  for (let i = 0; i < 3; i++) {
    const x0 = 150 * IN + i * 10 * FT;
    const x1 = x0 + 10 * FT;
    const y = 60 * FT;
    prims.push(prim('Pipe and Drape - 10\'', 'line', [x0, y - 20, x1, y + 20]));
    for (const x of [x0, x1]) {
      prims.push(prim('Pipe and Drape - 10\'', 'bezier', [x - 20, y, x - 20, y + 26, x + 20, y + 26, x + 20, y]));
      prims.push(prim('Pipe and Drape - 10\'', 'bezier', [x - 20, y, x - 20, y - 26, x + 20, y - 26, x + 20, y]));
    }
    id++;
  }
  // Projector 20' behind the drape, aimed back at the room; chairs and table in front.
  rect('Barco LC w/1.2 Lens', 330 * IN, 80 * FT, 25 * IN, 51 * IN);
  rect('Round 60"', 300 * IN, 20 * FT, 60 * IN, 60 * IN);
  rect('Standard 18"x18"', 300 * IN, 20 * FT - 45 * IN, 18 * IN, 18 * IN);
  rect('Standard 18"x18"', 300 * IN + 45 * IN, 20 * FT, 18 * IN, 18 * IN);
  rect('Stage 24\' x 12\' x 24"', 300 * IN, 52 * FT, 24 * FT, 12 * FT);
  // A foldback wedge at the stage lip and a front fill on the floor below it.
  rect('QSC K8.2 Foldback', 300 * IN, 47 * FT, 11 * IN, 10.5 * IN);
  rect('QSC K8.2 Front Fill', 300 * IN, 44 * FT, 11 * IN, 10.5 * IN);

  const scene: Scene = {
    primitives: prims,
    extent: { minX: 0, minY: 0, maxX: 600 * IN, maxY: 600 * IN },
    roomExtent: { minX: 0, minY: 0, maxX: 600 * IN, maxY: 600 * IN },
    counts: {},
    inventory: [],
  };
  const room = readRoom(scene);
  assert.equal(room.walls.length, 4);
  assert.equal(room.drapes.length, 1, 'the drape is one run');
  assert.equal(room.drapes[0]!.sectionIds.length, 3);
  assert.ok(!room.items.some((it) => it.kind === 'drape'), 'drape sections are drawn by the run');
  // A projector out front lights the screen it faces; the drape behind stays whole.
  {
    const back = id;
    const keep = prims.length;
    rect('Barco LC w/1.2 Lens', 330 * IN, 30 * FT, 25 * IN, 51 * IN);
    rect(`Fastfold 16:9 6'7" x 11'8"`, 330 * IN, 56 * FT, 12 * FT, 3 * IN);
    const lit = readRoom({ ...scene, primitives: prims.filter((p) => !(p.owner ?? '').startsWith('Barco') || p.id >= back) });
    assert.equal(lit.drapes[0]!.openings.length, 0, 'no hole behind a screen that stands in the beam');
    prims.length = keep;
  }
  const open = room.drapes[0]!.openings;
  assert.equal(open.length, 1, 'the projector implies one screen');
  assert.ok(open[0]!.implied);
  // 20′ throw at 1.2 is a 16.7′ image, narrowed to leave a foot of drape each side of a 30′ run.
  assert.ok(open[0]!.width > 10 * FT && open[0]!.width <= 28 * FT, `screen width ${open[0]!.width / FT} ft`);
  assert.ok(Math.abs(open[0]!.at - 15 * FT) < 2 * IN, 'screen centred where the beam lands');

  const projector = room.items.find((it) => it.kind === 'projector')!;
  assert.ok(Math.abs(Math.sin(projector.facing) + 1) < 1e-6, 'projector faces the stage (up the plan)');
  // Prince (Dec 22): speakers pointed the right way. Foldback points at the
  // people on stage; a front fill points at the audience.
  const foldback = room.items.find((it) => /Foldback/.test(it.name))!;
  assert.ok(Math.abs(Math.sin(foldback.facing) - 1) < 1e-6, 'foldback faces the stage');
  const fill = room.items.find((it) => /Front Fill/.test(it.name))!;
  assert.ok(Math.abs(Math.sin(fill.facing) + 1) < 1e-6, 'front fill faces the audience');
  const chairs = room.items.filter((it) => it.kind === 'chair');
  for (const c of chairs) {
    const want = Math.atan2(20 * FT - c.y, 300 * IN - c.x);
    assert.ok(Math.abs(Math.atan2(Math.sin(c.facing - want), Math.cos(c.facing - want))) < 1e-6, 'chair faces its table');
  }

  // Prince (Dec 9): the drape line stands 12″ over the screen with a valance
  // there and a skirt below; uprights and pipe stay hidden behind the cloth.
  {
    const k = new Kit();
    drapeSection(k, 4, 3 + 0.3048, [{ x0: 0.5, x1: 3.5, bottom: 1.2, top: 3 }], { start: true, end: true });
    const model = k.build();
    for (const piece of model.pieces) {
      piece.geometry.computeBoundingBox();
      const bb = piece.geometry.boundingBox!;
      if (piece.material.startsWith('metal:')) assert.ok(bb.max.z < -0.02, `${piece.material} hidden behind the drape`);
      if (piece.material.startsWith('fabric:')) assert.ok(Math.abs(bb.max.y - (3 + 0.3048)) < 0.01, 'cloth reaches the drape top');
    }
  }

  // Prince (Dec 24): no poles in the middle of a drape line. The cloth runs
  // edge to edge, and an upright is built only where the line ends.
  {
    const metal = (ends: { start: boolean; end: boolean }, corners = {}) => {
      const k = new Kit();
      drapeSection(k, 3, 2.4, [], ends, 'fabric:velour', corners);
      const model = k.build();
      const box = (prefix: string) => {
        const bb = new THREE.Box3();
        for (const piece of model.pieces) {
          if (!piece.material.startsWith(prefix)) continue;
          piece.geometry.computeBoundingBox();
          bb.union(piece.geometry.boundingBox!);
        }
        return bb;
      };
      return { cloth: box('fabric:'), metal: box('metal:') };
    };
    const middle = metal({ start: false, end: false });
    assert.ok(Math.abs(middle.cloth.min.x) < 1e-6 && Math.abs(middle.cloth.max.x - 3) < 1e-6, 'no slit between joined sections');
    assert.ok(middle.metal.min.y > 2, 'a middle section has no upright, only the pipe at the top');
    assert.ok(metal({ start: true, end: false }).metal.min.y < 0.01, 'the open end keeps its upright');
    assert.ok(metal({ start: false, end: false }, { end: true }).metal.max.x < 2.9, 'the pipe stops clear of a corner');
  }

  // Two legs 3" short of each other close at the corner; the far ends stay open.
  {
    const run = (joints: Array<[number, number]>, id: number, name = "Black Velour Drape 5'H x 5'W") => ({
      joints, sectionIds: [id], sectionNames: [name], openings: [], tech: false,
    }) as import('../src/renderer/src/gear3d/placement.js').DrapeRun;
    const a = run([[0, 0], [10 * FT, 0]], 1);
    const b = run([[10 * FT + 30, 20], [10 * FT + 30, 10 * FT]], 2);
    joinCorners([a, b]);
    assert.deepEqual(a.joints[1], [10 * FT + 30, 0]);
    assert.deepEqual(b.joints[0], [10 * FT + 30, 0]);
    assert.deepEqual([a.corners, b.corners], [{ start: false, end: true }, { start: true, end: false }]);

    // An upright drawn on the line steps behind the cloth (the face is on the run's left, +y here).
    const back = behindDrape(5 * FT, 0, [a])!;
    assert.ok(back[1] < -10 * IN && Math.abs(back[0]) < 1e-6);
    assert.equal(behindDrape(5 * FT, 5 * FT, [a]), null, 'one away from the drape stays put');

    // Three low sides round a riser all face out, whichever way each was run.
    const face = (r: typeof a, p: [number, number]) =>
      -(p[0] - r.joints[0]![0]) * (r.joints[1]![1] - r.joints[0]![1]) + (p[1] - r.joints[0]![1]) * (r.joints[1]![0] - r.joints[0]![0]);
    const wrap = (name?: string) => [
      run([[0, 0], [5 * FT, 0]], 1, name),
      run([[0, 0], [0, 5 * FT]], 2, name),
      run([[5 * FT, 0], [5 * FT, 5 * FT]], 3, name),
    ];
    const u = wrap();
    joinCorners(u);
    faceWrapsOut(u);
    for (const r of u) assert.ok(face(r, [2.5 * FT, 2.5 * FT]) < 0, 'cloth faces out of the wrap');
    // Tall drape round a stage keeps facing the audience.
    const tall = wrap("Black Velour Drape 16'H x 5'W");
    joinCorners(tall);
    faceWrapsOut(tall);
    assert.deepEqual(tall[0]!.joints[0], [0, 0]);
    // A zigzag wraps nothing.
    const z = [run([[0, 0], [5 * FT, 0]], 1), run([[0, -5 * FT], [0, 0]], 2), run([[5 * FT, 0], [5 * FT, 5 * FT]], 3)];
    joinCorners(z);
    faceWrapsOut(z);
    assert.deepEqual(z[0]!.joints[0], [0, 0]);
  }

  // The run and its screen build.
  const k = new Kit();
  drapeSection(k, 3, 4, [{ x0: 0.5, x1: 2.5, bottom: 1.5, top: 3 }], { start: true, end: true });
  drapeScreen(k, 2, 1.5, 3);
  assert.ok(k.build().pieces.length > 2);
}

// A console on a table sits flat on it; one on the floor brings its own desk.
{
  for (const name of ['Audio console', 'Yamaha QL5', 'MA Lighting grandMA3 light']) {
    const tall = (mounted: boolean) => {
      const k = new Kit();
      buildGear(k, { name, w: 0.9, d: 0.6, mounted });
      return k.build().pieces.reduce((h, p) => { p.geometry.computeBoundingBox(); return Math.max(h, p.geometry.boundingBox!.max.y); }, 0);
    };
    assert.ok(tall(false) - tall(true) > 0.7, `${name} loses its desk on a table`);
    const side = (mounted: boolean) => elevationProfile({ name, span: 36 * IN, across: 24 * IN, facing: 'front', mounted }).height;
    assert.ok(side(false) - side(true) > 28 * IN, `${name} in Front view`);
  }
  assert.ok(restsOnTable('mixer', 30 * IN) && !restsOnTable('mixer', 0) && !restsOnTable('speaker', 30 * IN));
}

// Names from old plans and the photos find their recipes; building columns
// are not column speakers.
{
  const kinds: Array<[string, string]> = [
    ['Confidence Monitor 55"', 'confidence-monitor'],
    ['DSM 65', 'confidence-monitor'],
    ['RCF EVOX 12', 'speaker'],
    ['Kiva II x6', 'speaker'],
    ['Column', 'column'],
    ['Post', 'column'],
    ['Column Array Speaker', 'speaker'],
    ['Plant/Tree', 'plant'],
    ['Oversize Chair', 'chair'],
    ['White Sofa', 'chair'],
    ['Stage Box 32ch', 'stage-box'],
    ['Amp Rack', 'rack'],
    ['Mic Stand Boom', 'mic-stand'],
  ];
  for (const [name, kind] of kinds) assert.equal(gearKind(name), kind, name);
  const m = (inches: number) => inches * 0.0254;
  // EVOX 12 stands about 7′ to the top of its column.
  const evox = new Kit();
  buildGear(evox, { name: 'RCF EVOX 12', w: m(15), d: m(20) });
  assert.ok(Math.abs(evox.build().box.max.y - m(83)) < m(2), 'EVOX column tops out near 83″');
  // A flown Kiva hang tops out at trim, its frame clear of the floor.
  const kiva = new Kit();
  buildGear(kiva, { name: 'Kiva II x6', w: m(21), d: m(13), trim: m(16 * 12) });
  const kb = kiva.build().box;
  assert.ok(kb.min.y > m(8 * 12), 'Kiva hangs above head height');
  // One item, any box count: 2 hangs of 8 Kiva, not fixed 4-box hangs.
  const hang = (name: string) => {
    const k = new Kit();
    buildGear(k, { name, w: m(21), d: m(13), trim: m(20 * 12) });
    return k.build().box;
  };
  const four = hang('Kiva array x4');
  const eight = hang('Kiva array x8');
  assert.ok(Math.abs(four.max.y - eight.max.y) < m(1), 'both hangs top out at trim');
  assert.ok(four.min.y - eight.min.y > m(4 * 6), '8 boxes reach 4 boxes lower than 4');
  assert.ok(hang('Kiva 8 box').min.y - eight.min.y < m(1), '"8 box" reads as 8 boxes');
  // A building column runs to the ceiling.
  const col = new Kit();
  buildGear(col, { name: 'Column', w: m(24), d: m(24), ceiling: m(14 * 12) });
  assert.ok(Math.abs(col.build().box.max.y - m(14 * 12)) < m(1), 'column meets the ceiling');
  // A confidence monitor is a low wedge.
  const dsm = new Kit();
  buildGear(dsm, { name: 'Confidence Monitor', w: m(48), d: m(30) });
  assert.ok(dsm.build().box.max.y < m(24), 'confidence monitor stays low');
  // "Barstool" (one word) is a stool, not a banquet chair; executive ones get a high back.
  const bar = new Kit();
  buildGear(bar, { name: 'White Executive Highback Barstool', w: m(21), d: m(22) });
  assert.ok(Math.abs(bar.build().box.max.y - m(44)) < m(1.5), `highback barstool ${(bar.build().box.max.y / 0.0254).toFixed(1)} in`);
  const plain = new Kit();
  buildGear(plain, { name: 'Black Bar Stool', w: m(18), d: m(18) });
  assert.ok(plain.build().box.max.y > m(36), 'bar stool seat at bar height');
  // Carpet lies flat: a 12' x 32' stage carpet is not a 30-inch box that buries the stools.
  for (const name of ["White Carpet (12' X 32')", "Sq. Ft. White Carpet - 12' x 32' Stage", 'Grey Rug 8x10']) {
    assert.equal(gearKind(name), 'floor-cover', name);
    const rug = new Kit();
    buildGear(rug, { name, w: m(32 * 12), d: m(12 * 12) });
    assert.ok(rug.build().box.max.y < m(1), `${name} lies flat`);
  }
  assert.notEqual(gearKind('Carpet Kicker'), 'floor-cover');
  // A white-wrapped truss carries cloth over the top and a skirt below the bottom chords.
  const bare = new Kit();
  buildGear(bare, { name: '12" Box Truss 5 ft', w: m(60), d: m(12), trim: m(240) });
  const wrapped = new Kit();
  buildGear(wrapped, { name: '12" Box Truss 5 ft White Wrap 2\' Skirt', w: m(60), d: m(12), trim: m(240) });
  const wb = wrapped.build();
  assert.ok(wb.box.min.y < bare.build().box.min.y - m(20), 'wrap skirt hangs under the truss');
  assert.ok(wb.pieces.some((p) => p.material === 'fabric:linen'), 'wrap is white cloth');
  assert.equal(classify('12" Box Truss 5 ft White Wrap 2\' Skirt').category, 'truss');
  assert.equal(classify('Truss Cover 10\'').category, 'not-drawn');
  // Hoists sit just above the truss with their chain up to the ceiling, so a
  // motor never floats in the air on its own.
  const hung = new Kit();
  buildGear(hung, { name: '12" Box Truss 5 ft', w: m(60), d: m(12), trim: m(240), ceiling: m(360) });
  assert.ok(Math.abs(hung.build().box.max.y - m(360)) < m(1), `hoist chain reaches the ceiling (${(hung.build().box.max.y / 0.0254).toFixed(0)} in)`);
}

// Old Room Viewer rooms drawn as plain lines: a closed outline is walls, a line
// across it is an air wall, and a narrow drawn object (a truss leg drawn as
// two rails) stays on the floor.
{
  let id = 1;
  const line = (pts: number[]): ScenePrimitive => ({ id: id++, type: 'line', pts, layer: 'other' }) as unknown as ScenePrimitive;
  const W = 60 * FT;
  const H = 40 * FT;
  const prims: ScenePrimitive[] = [
    line([0, 0, W, 0]),
    line([W, 0, W, H]),
    line([W, H, 0, H]),
    line([0, H, 0, 0]),
    line([30 * FT, 0, 30 * FT, H]), // air wall between two salons
    // A 1′-wide leg drawn inside the room, its rails capped at both ends.
    line([10 * FT, 10 * FT, 10 * FT, 22 * FT]),
    line([11 * FT, 10 * FT, 11 * FT, 22 * FT]),
    line([10 * FT, 10 * FT, 11 * FT, 10 * FT]),
    line([10 * FT, 22 * FT, 11 * FT, 22 * FT]),
  ];
  const scene: Scene = {
    primitives: prims,
    extent: { minX: 0, minY: 0, maxX: W, maxY: H },
    roomExtent: { minX: 0, minY: 0, maxX: W, maxY: H },
    counts: {},
    inventory: [],
  };
  const room = readRoom(scene);
  assert.equal(room.walls.length, 4, `outline is four walls (got ${room.walls.length})`);
  assert.equal(room.partitions.length, 1, 'the air wall is a partition');
  assert.equal(room.floorLines.length, 4, 'the narrow leg stays on the floor');

  // Two leaders from one note outside, pointing at the air wall, are not walls.
  const noted = readRoom({
    ...scene,
    primitives: [...prims, line([76 * FT, 30 * FT, 30 * FT, 20 * FT]), line([76.9 * FT, 29.5 * FT, 30 * FT, 12 * FT])],
  });
  assert.equal(noted.walls.length, 4, 'leader lines do not stand up as walls');
  assert.equal(noted.partitions.length, 1, 'or as partitions');
  assert.equal(noted.floorLines.length, 6, 'they stay flat');
}

// Panel chairs on a riser face the audience; a confidence monitor faces the stage.
{
  let id = 1;
  const prims: ScenePrimitive[] = [];
  const rect = (owner: string, cx: number, cy: number, w: number, d: number) =>
    prims.push({
      id: id,
      nodeId: id,
      selectId: id++,
      type: 'polygon',
      pts: [cx - w / 2, cy - d / 2, cx + w / 2, cy - d / 2, cx + w / 2, cy + d / 2, cx - w / 2, cy + d / 2],
      color: 0,
      cls: 'RVShape',
      layer: 'furniture',
      discipline: 'Staging',
      owner,
    } as ScenePrimitive);
  rect('Stage 24\' x 8\' x 24"', 30 * FT, 10 * FT, 24 * FT, 8 * FT);
  rect('White Lounge Chair', 28 * FT, 10 * FT, 32 * IN, 32 * IN);
  rect('Confidence Monitor', 30 * FT, 16 * FT, 48 * IN, 30 * IN);
  for (let i = 0; i < 6; i++) rect('Standard 18"x18"', (24 + 2 * i) * FT, 30 * FT, 18 * IN, 18 * IN);
  const scene: Scene = {
    primitives: prims,
    extent: { minX: 0, minY: 0, maxX: 60 * FT, maxY: 40 * FT },
    roomExtent: { minX: 0, minY: 0, maxX: 60 * FT, maxY: 40 * FT },
    counts: {},
    inventory: [],
  };
  const room = readRoom(scene);
  const lounge = room.items.find((it) => it.name === 'White Lounge Chair')!;
  assert.ok(Math.sin(lounge.facing) > 0.99, 'panel chair faces the audience (down the plan)');
  const dsm = room.items.find((it) => it.kind === 'confidence-monitor')!;
  assert.ok(Math.sin(dsm.facing) < -0.99, 'confidence monitor faces the stage (up the plan)');
  for (const c of room.items.filter((it) => it.name.startsWith('Standard'))) assert.ok(Math.sin(c.facing) < -0.9, 'audience chairs face the stage');
}

// A curved LED wall (one 500mm column per piece) carries a truss tower on
// every third column and both ends; a straight wall is not split up.
{
  const col = (id: number, x: number, name = "SL LED Wing 13.1' W x 14.8' H") =>
    ({ id, name, kind: 'led-wall', x, y: 0, w: 19.7 * IN, d: 6 * IN, facing: 0, outline: [] }) as unknown as import('../src/renderer/src/gear3d/placement.js').Item3D;
  const wing = Array.from({ length: 8 }, (_, i) => col(i + 1, i * 19.7 * IN));
  const other = Array.from({ length: 8 }, (_, i) => col(i + 11, 400 * FT + i * 19.7 * IN));
  const towers = ledTowerColumns([...wing, ...other]);
  assert.deepEqual([...towers].filter((id) => id < 10).sort((a, b) => a - b).length, 4, 'one wing: columns 1, 4, 7 and the last');
  assert.equal([...towers].filter((id) => id > 10).length, 4, 'a same-named wing elsewhere gets its own towers');
  assert.equal(ledTowerColumns([col(30, 0, 'Center LED Wall')].map((c) => ({ ...c, w: 21 * FT }))).size, 0, 'a wide wall spaces its own towers');
  assert.equal(ledTowerColumns([col(31, 0, "SL LED Wing 3.3' W x 13.1' H Curved 40°")]).size, 0, 'a one-piece curved wall spaces its own towers');
}

// A curved LED wall is one plan item: cabinets laid along the arc inside its
// chord-by-depth box, truss towers behind about every 8 ft of arc.
{
  for (const deg of [40, -30, 90, 180]) {
    const arc = 19.7 * 0.3048;
    const rad = (deg * Math.PI) / 180;
    // As the plan's band measures: its back arc's ends stand a little wider.
    const w = arcChord(arc, rad) + 6 * 0.0254 * Math.sin(Math.abs(rad) / 2);
    const d = arcSag(arc, rad) + 6 * 0.0254;
    const k = new Kit();
    assert.ok(buildGear(k, { name: `SL LED Wing 19.7' W x 13.1' H Curved ${deg}°`, w, d }), `curved ${deg}° builds`);
    const cabs = new THREE.Box3();
    let count = 0;
    let towers = 0;
    for (const p of k.parts) {
      p.geometry.computeBoundingBox();
      if (p.material === 'satin:black') {
        count++;
        cabs.union(p.geometry.boundingBox!);
      }
      if (p.material === 'metal:#7d8188') towers++;
    }
    assert.equal(count, Math.round(arc / 0.5), `curved ${deg}°: one cabinet column per 500mm of arc`);
    assert.ok(cabs.max.x - cabs.min.x < w + 0.05 && cabs.max.x - cabs.min.x > w - 0.15, `curved ${deg}°: spans the chord`);
    assert.ok(cabs.max.z <= d / 2 + 0.001 && cabs.min.z >= -d / 2 - 0.001, `curved ${deg}°: fits the plan depth`);
    assert.ok(Math.abs(cabs.max.y - 13.1 * 0.3048) < 0.01, `curved ${deg}°: as tall as named`);
    assert.ok(Math.abs(towers - (arc / (8 * 0.3048) + 1)) <= 1, `curved ${deg}°: ${towers} towers along ${arc.toFixed(1)} m of arc`);
  }
  // Positive: the ends wrap forward, so the middle cabinets are furthest back.
  const k = new Kit();
  buildGear(k, { name: "SL LED Wing 19.7' W x 13.1' H Curved 60°", w: 5.6, d: 0.9 });
  const centreZ = (pick: (x: number) => boolean) => {
    const zs = k.parts.filter((p) => p.material === 'led:white').map((p) => (p.geometry.computeBoundingBox(), p.geometry.boundingBox!)).filter((b) => pick((b.min.x + b.max.x) / 2)).map((b) => (b.min.z + b.max.z) / 2);
    return zs.reduce((a, z) => a + z, 0) / zs.length;
  };
  assert.ok(centreZ((x) => Math.abs(x) < 0.5) < centreZ((x) => Math.abs(x) > 2.3) - 0.3, 'positive curve: middle behind the ends');
  // A straight wall is drawn as before: one face, two towers on 13 ft.
  const flat = new Kit();
  buildGear(flat, { name: "Center LED Wall 13.1' W x 9.8' H", w: 4, d: 0.15 });
  assert.equal(flat.parts.filter((p) => p.material === 'led:white').length, 1, 'straight wall: one face');
}

// The plan draws a curved wall as one bent band: the 3D view reads it as one
// LED wall, chord wide, facing the audience off its long side, even bent 180°.
for (const deg of [40, 90, 180]) {
  const arc = 19.7 * FT;
  const rad = (deg * Math.PI) / 180;
  const pts = arcCentreLine(arc, rad, 24);
  const band = [...pts.map((p) => [p.x - Math.sin(p.angle) * 3 * IN, p.y + Math.cos(p.angle) * 3 * IN]), ...pts.reverse().map((p) => [p.x + Math.sin(p.angle) * 3 * IN, p.y - Math.cos(p.angle) * 3 * IN])];
  const prims: ScenePrimitive[] = [
    { id: 1, nodeId: 1, selectId: 1, type: 'polygon', pts: band.flatMap(([x, y]) => [x! + 30 * FT, y! + 8 * FT]), color: 0, cls: 'RVShape', layer: 'furniture', discipline: 'Video', owner: `SL LED Wing 19.7' W x 13.1' H Curved ${deg}°` } as ScenePrimitive,
    ...Array.from({ length: 6 }, (_, i) => ({ id: 2 + i, nodeId: 2 + i, selectId: 2 + i, type: 'polygon', pts: [0, 0, 18 * IN, 0, 18 * IN, 18 * IN, 0, 18 * IN].map((v, j) => v + (j % 2 ? 30 * FT : (40 + 2 * i) * FT)), color: 0, cls: 'RVShape', layer: 'furniture', discipline: 'Staging', owner: 'Standard 18"x18"' }) as ScenePrimitive),
  ];
  const room = readRoom({ primitives: prims, extent: { minX: 0, minY: 0, maxX: 80 * FT, maxY: 40 * FT }, roomExtent: { minX: 0, minY: 0, maxX: 80 * FT, maxY: 40 * FT }, counts: {}, inventory: [] });
  const wall = room.items.find((it) => it.kind === 'led-wall')!;
  assert.ok(wall, `curved ${deg}°: one LED wall item`);
  assert.ok(Math.abs(wall.w - (arcChord(arc, rad) + 6 * IN * Math.sin(rad / 2))) < 6 * IN, `curved ${deg}°: w ${(wall.w / FT).toFixed(1)}' is the chord`);
  assert.ok(Math.sin(wall.facing) > 0.9, `curved ${deg}°: faces the audience (down the plan)`);
}

// Desk gear faces the person at the desk, wherever the audience is.
{
  const at = (id: number, owner: string, x: number, y: number, w: number, d: number) =>
    ({ id, nodeId: id, selectId: id, type: 'polygon', pts: [x - w / 2, y - d / 2, x + w / 2, y - d / 2, x + w / 2, y + d / 2, x - w / 2, y + d / 2].map((v) => v * IN), color: 0, cls: 'RVShape', layer: 'furniture', discipline: 'Video', owner }) as ScenePrimitive;
  const prims = [at(1, "6' x 30\"", 600, 600, 72, 30), at(2, 'Banquet Chair', 600, 622, 18, 20), at(3, 'Laptop', 600, 604, 14, 10), at(4, '27" Monitor', 590, 594, 24, 8), ...Array.from({ length: 8 }, (_, i) => at(10 + i, 'Banquet Chair', 500 + i * 22, 200, 18, 20))];
  const extent = { minX: 0, minY: 0, maxX: 1200 * IN, maxY: 1200 * IN };
  const desk = readRoom({ primitives: prims, extent, roomExtent: extent, counts: {}, inventory: [] } as never);
  for (const name of ['Laptop', '27" Monitor']) assert.ok(Math.sin(desk.items.find((it) => it.name === name)!.facing) > 0.9, `${name} faces its chair, not the house`);
}

// A wide front row close to the stage: every chair faces the stage, the
// aisle ends too, even with camera decks behind the house and small LED base
// risers (Bentley Cesium: half the chairs turned sideways when the aim point
// was the average of every riser).
{
  let id = 1;
  const prims: ScenePrimitive[] = [];
  const rect = (owner: string, cx: number, cy: number, w: number, d: number) =>
    prims.push({
      id: id,
      nodeId: id,
      selectId: id++,
      type: 'polygon',
      pts: [cx - w / 2, cy - d / 2, cx + w / 2, cy - d / 2, cx + w / 2, cy + d / 2, cx - w / 2, cy + d / 2],
      color: 0,
      cls: 'RVShape',
      layer: 'furniture',
      discipline: 'Staging',
      owner,
    } as ScenePrimitive);
  rect('Stage 32\' x 12\' x 24"', 60 * FT, 10 * FT, 32 * FT, 12 * FT);
  rect('IntelliStage 4\' x 4\' Deck 24"', 52 * FT, 75 * FT, 4 * FT, 4 * FT);
  rect('IntelliStage 4\' x 4\' Deck 24"', 68 * FT, 75 * FT, 4 * FT, 4 * FT);
  for (let i = 0; i < 6; i++) rect('White Riser 1.75\' x 1.5\' x 12" (LED Base)', (20 + 3 * i) * FT, 14 * FT, 1.75 * FT, 1.5 * FT);
  for (let row = 0; row < 3; row++) for (let i = 0; i < 40; i++) rect('Banquet Chair 18" x 20"', (20 + 1.5 * i) * FT, (20 + 3 * row) * FT, 18 * IN, 20 * IN);
  const scene: Scene = {
    primitives: prims,
    extent: { minX: 0, minY: 0, maxX: 120 * FT, maxY: 80 * FT },
    roomExtent: { minX: 0, minY: 0, maxX: 120 * FT, maxY: 80 * FT },
    counts: {},
    inventory: [],
  };
  const room = readRoom(scene);
  const chairs = room.items.filter((it) => it.name.startsWith('Banquet'));
  assert.equal(chairs.length, 120);
  const sideways = chairs.filter((c) => Math.sin(c.facing) > -0.9);
  assert.equal(sideways.length, 0, `every chair in the rows faces the stage (${sideways.length} turned)`);
}

// Chairs face the way the plan turns them (Bentley Cesium, Dec 19): the
// saved turn wins over any guess. Side sections angled 15 degrees in face
// along their turn, a chair the plan turned to face the back shows backward
// (and show health flags it), and a turn that disagrees with the outline (an
// early AI plan saved it mirrored) falls back to the guess.
{
  let id = 1;
  const prims: ScenePrimitive[] = [];
  const turns: Record<number, number> = {};
  // A chair outline turned like the plan turns it: unturned, its front is +y.
  const chair = (cx: number, cy: number, turn: number, saved = turn) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const corner = (u: number, v: number) => [cx + u * c - v * s, cy + u * s + v * c];
    const w = 18 * IN;
    const d = 20 * IN;
    turns[id] = saved;
    prims.push({
      id,
      nodeId: id,
      selectId: id++,
      type: 'polygon',
      pts: [...corner(-w / 2, -d / 2), ...corner(w / 2, -d / 2), ...corner(w / 2, d / 2), ...corner(-w / 2, d / 2)],
      color: 0,
      cls: 'RVShape',
      layer: 'furniture',
      discipline: 'Staging',
      owner: 'Banquet Chair 18" x 20"',
    } as ScenePrimitive);
    return id - 1;
  };
  const deck = (owner: string, cx: number, cy: number, w: number, d: number) =>
    prims.push({
      id,
      nodeId: id,
      selectId: id++,
      type: 'polygon',
      pts: [cx - w / 2, cy - d / 2, cx + w / 2, cy - d / 2, cx + w / 2, cy + d / 2, cx - w / 2, cy + d / 2],
      color: 0,
      cls: 'RVShape',
      layer: 'furniture',
      discipline: 'Staging',
      owner,
    } as ScenePrimitive);
  // Stage at the bottom of the plan; the audience sits above it facing down.
  deck('Stage 32\' x 12\' x 24"', 60 * FT, 10 * FT, 32 * FT, 12 * FT);
  deck('IntelliStage 4\' x 4\' Deck 24"', 30 * FT, 75 * FT, 4 * FT, 4 * FT);
  for (let i = 0; i < 6; i++) deck('White Riser 1.75\' x 1.5\' x 12" (LED Base)', (20 + 3 * i) * FT, 14 * FT, 1.75 * FT, 1.5 * FT);
  const centre: number[] = [];
  const left: number[] = [];
  for (let i = 0; i < 10; i++) centre.push(chair((52 + 1.6 * i) * FT, 22 * FT, Math.PI)); // turned 180: front -y
  const angled = Math.PI + (15 * Math.PI) / 180; // turned 195: angled in toward centre
  for (let i = 0; i < 10; i++) left.push(chair((14 + 1.6 * i) * FT, 24 * FT, angled));
  const backward = chair(60 * FT, 30 * FT, 0); // turned 0: front +y, back to the stage
  // An early AI plan: the outline is turned 162 but the saved turn says 198.
  const mirrored = chair(40 * FT, 40 * FT, (162 * Math.PI) / 180, (198 * Math.PI) / 180);
  // Steps set at 45 degrees in the stage's left corner, climbing in from the
  // front-left (Bentley Cesium, Dec 22): the audience is up and to the right
  // of them, so a guess would make them climb in from the wrong side.
  const stepTurn = Math.PI / 4;
  const steps = chair(6 * FT, 12 * FT, stepTurn);
  (prims[prims.length - 1] as { owner: string }).owner = 'White Steps w/ Acrylic Handrail 24"';
  {
    const c = Math.cos(stepTurn);
    const s = Math.sin(stepTurn);
    const corner = (u: number, v: number) => [6 * FT + u * c - v * s, 12 * FT + u * s + v * c];
    (prims[prims.length - 1] as { pts: number[] }).pts = [...corner(-2 * FT, -1.5 * FT), ...corner(2 * FT, -1.5 * FT), ...corner(2 * FT, 1.5 * FT), ...corner(-2 * FT, 1.5 * FT)];
  }
  // A speaker turned 90 degrees (as a turn in 3D does) keeps that turn: it
  // faces sideways, not back at the audience.
  const turnedSpeaker = id;
  deck('QSC K12.2 Speaker', 90 * FT, 40 * FT, 1.5 * FT, 2 * FT);
  turns[turnedSpeaker] = Math.PI / 2;
  const plainSpeaker = id;
  deck('QSC K12.2 Speaker', 95 * FT, 40 * FT, 2 * FT, 1.5 * FT);
  turns[plainSpeaker] = 0;
  const upstageSpeaker = id;
  deck('QSC K12.2 Speaker', 30 * FT, 6 * FT, 2 * FT, 1.5 * FT);
  turns[upstageSpeaker] = 0;
  // A round par's outline has no side to line up with; its turn still counts.
  const par = id;
  deck('Chauvet Freedom Flex H4 IP', 100 * FT, 50 * FT, 1 * FT, 1 * FT);
  turns[par] = (30 * Math.PI) / 180;
  // Gear already turned 180 degrees to the stage looks at the stage (1.4.10
  // spun it round: cameras, a QL5 and a Hog 4).
  const toStage: number[] = [];
  for (const [name, x] of [['Blackmagic URSA Broadcast G2 Camera on Tripod', 40], ['Yamaha QL5', 80], ['High End Systems Road Hog 4', 85], ['Barco LC w/1.2 Lens', 60]] as const) {
    toStage.push(id);
    turns[id] = Math.PI;
    deck(name, x * FT, 60 * FT, 3 * FT, 2.6 * FT);
  }
  // Never turned: shown facing the stage, though it is drawn facing away.
  const plainCamera = id;
  deck('Video Camera', 50 * FT, 60 * FT, 2 * FT, 3 * FT);
  turns[plainCamera] = 0;
  // Room Viewer draws its plasmas facing down the page, so unturned is right
  // for a stage at the bottom and a half turn faces the audience.
  const plasma = id;
  deck('Plasma - 50" on Stand', 60 * FT, 20 * FT, 4 * FT, 2 * FT);
  turns[plasma] = Math.PI;
  // A distro has no target: its outlets face where the drawing and its turn put them.
  const distro = [0, Math.PI / 2, Math.PI].map((turn, i) => {
    const at = id;
    const side = i === 1;
    deck('400A Power Distribution', (100 + 5 * i) * FT, 70 * FT, (side ? 26 : 24) * IN, (side ? 24 : 26) * IN);
    turns[at] = turn;
    return { at, front: turn + Math.PI / 2 };
  });
  const scene: Scene = {
    primitives: prims,
    extent: { minX: 0, minY: 0, maxX: 120 * FT, maxY: 80 * FT },
    roomExtent: { minX: 0, minY: 0, maxX: 120 * FT, maxY: 80 * FT },
    counts: {},
    inventory: [],
    turns,
  };
  const room = readRoom(scene);
  {
    const st = room.items.find((it) => it.id === steps)!;
    assert.equal(st.kind, 'stairs');
    const f = st.facing - (stepTurn + Math.PI / 2);
    assert.ok(Math.abs(Math.atan2(Math.sin(f), Math.cos(f))) < 1e-6, `angled steps climb from their turned front, got ${((st.facing * 180) / Math.PI).toFixed(0)} degrees`);
  }
  const byId = new Map(room.items.map((it) => [it.id, it]));
  const near = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-6;
  for (const c of centre) assert.ok(near(byId.get(c)!.facing, -Math.PI / 2) && byId.get(c)!.turnFromPlan, 'centre chairs face the stage, from their turn');
  for (const c of left) assert.ok(near(byId.get(c)!.facing, angled + Math.PI / 2), 'side-section chairs keep their 15 degree angle');
  assert.ok(near(byId.get(backward)!.facing, Math.PI / 2), 'a chair the plan turns backward shows backward');
  const audienceWay = byId.get(plainSpeaker)!.facing;
  for (const g of toStage) assert.ok(near(byId.get(g)!.facing, -Math.PI / 2), `${byId.get(g)!.name} turned 180 degrees faces the stage (got ${((byId.get(g)!.facing * 180) / Math.PI).toFixed(0)})`);
  assert.ok(near(byId.get(plainCamera)!.facing, -Math.PI / 2) && byId.get(plainCamera)!.guessedBack, 'an unturned camera is guessed round to the stage');
  assert.ok(near(byId.get(par)!.facing, (120 * Math.PI) / 180), 'a round light keeps the turn it was given');
  assert.ok(near(byId.get(upstageSpeaker)!.facing, Math.PI / 2) && !byId.get(upstageSpeaker)!.guessedBack, 'a speaker already drawn facing the audience is not');
  for (const { at, front } of distro) {
    const it = byId.get(at)!;
    assert.ok(near(it.facing, front) && Math.abs(it.w - 24 * IN) < 1e-6, `a distro's outlets face ${((front * 180) / Math.PI).toFixed(0)} (got ${((it.facing * 180) / Math.PI).toFixed(0)})`);
  }
  assert.ok(near(byId.get(plasma)!.facing, Math.PI / 2), 'a Room Viewer plasma turned round faces the audience');
  assert.ok(near(byId.get(turnedSpeaker)!.facing, Math.PI), `a speaker turned 90 degrees stays turned (got ${(byId.get(turnedSpeaker)!.facing * 180 / Math.PI).toFixed(0)}, unturned ${(audienceWay * 180 / Math.PI).toFixed(0)})`);
  assert.ok(!byId.get(mirrored)!.turnFromPlan, 'a turn that disagrees with the outline is not trusted');
  assert.equal(chairFrontFromTurn(undefined, 0), null);
  assert.equal(chairFrontFromTurn(0.3, 0), null, '17 degrees off every side of the outline');
  const health = showHealth(room);
  const flagged = health.issues.filter((i) => i.check === 'chairs');
  assert.deepEqual(flagged.map((i) => i.ids[0]), [backward], 'show health flags only the backward chair');
  assert.equal(flagged[0]!.note, 'Chair faces away from the stage');
  // Front/Side: a chair facing the stage is edge-on in Side (seat front on
  // the left, toward the stage) and face-on in Front; one facing right in a
  // Front view is edge-on and mirrored.
  assert.deepEqual(chairElevation(-Math.PI / 2, 'side'), { view: 'side', mirror: false });
  assert.deepEqual(chairElevation(Math.PI / 2, 'side'), { view: 'side', mirror: true });
  assert.deepEqual(chairElevation(-Math.PI / 2, 'front'), { view: 'front', mirror: false });
  assert.deepEqual(chairElevation(0, 'front'), { view: 'side', mirror: true });
  const prof = elevationProfile({ name: 'Banquet Chair', span: 20 * IN, across: 18 * IN, facing: 'side', trimHeight: 0 });
  const flipped = mirrorProfile(prof, 20 * IN);
  assert.ok(Math.abs(flipped.minX - (20 * IN - prof.maxX)) < 1e-9 && Math.abs(flipped.maxX - (20 * IN - prof.minX)) < 1e-9, 'mirrored profile keeps its span');
}

// 3D navigation: trackpad scrolls are told apart from wheel notches, and
// zooming keeps the spot under the pointer where it was.
{
  assert.ok(isMouseWheel({ deltaMode: 0, deltaX: 0, deltaY: 100 }), 'wheel notch of 100');
  assert.ok(isMouseWheel({ deltaMode: 1, deltaX: 0, deltaY: 3 }), 'wheel in lines');
  assert.ok(!isMouseWheel({ deltaMode: 0, deltaX: 0, deltaY: 4.5 }), 'trackpad scroll');
  assert.ok(!isMouseWheel({ deltaMode: 0, deltaX: 12, deltaY: 100 }), 'trackpad diagonal');

  const camera = new THREE.PerspectiveCamera(40, 1.6, 0.05, 2000);
  camera.position.set(0, 10, 12);
  const controls = { target: new THREE.Vector3(0, 0, 0), minDistance: 0.6, maxDistance: Infinity, minPolarAngle: 0, maxPolarAngle: Math.PI * 0.495 };
  camera.lookAt(controls.target);
  camera.updateMatrixWorld();
  const nav = { camera, controls: controls as never, request: () => {} };
  const ndc = new THREE.Vector2(0.4, -0.3);
  const ground = (c: THREE.PerspectiveCamera) => {
    c.updateMatrixWorld();
    const r = new THREE.Raycaster();
    r.setFromCamera(ndc, c);
    return r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())!;
  };
  const before = ground(camera);
  const d0 = camera.position.distanceTo(controls.target);
  zoomAt(nav, 0.7, ndc);
  assert.ok(Math.abs(camera.position.distanceTo(controls.target) - d0 * 0.7) < 1e-6, 'zoomed in by the factor');
  assert.ok(ground(camera).distanceTo(before) < 1e-6, 'the spot under the pointer stays put');
  // A pan moves camera and target together.
  const off = camera.position.clone().sub(controls.target);
  panBy(nav, 120, 0, 800);
  assert.ok(camera.position.clone().sub(controls.target).distanceTo(off) < 1e-9, 'pan keeps the angle');
  assert.ok(controls.target.length() > 0.1, 'pan moved the target');
  // Turning keeps the distance and stays above the floor.
  orbitBy(nav, 1, 2);
  assert.ok(Math.abs(camera.position.distanceTo(controls.target) - d0 * 0.7) < 1e-6);
  assert.ok(camera.position.y > controls.target.y);
}

// Tech drape (Prince, Dec 9): the short 3–5 ft drape that masks a tech table.
{
  assert.equal(drapeHeight("10' x 8' Pipe and Drape"), 8 * FT, 'drape named length by height');
  assert.equal(drapeHeight("8' x 4' Tech Drape"), 4 * FT);
  assert.equal(drapeHeight('Tech Drape'), 4 * FT, 'tech drape defaults to 4 ft');
  assert.equal(drapeHeight('Pipe and Drape'), 8 * FT);
  assert.equal(drapeHeight("Tech Drape 3' tall"), 3 * FT);
  assert.equal(drapeHeight("10' x 20' Pipe and Drape"), 20 * FT, 'a 20 ft drape stands 20 ft');
  assert.equal(drapeHeight("Black Velour Drape 8'H x 5'W hung at 5'"), 5 * FT, 'drape set lower than its cloth');
  assert.equal(drapeHeight("White Drape 30'H x 10'W"), 30 * FT, "30'H drape stands 30 ft");
  assert.equal(drapeHeight("10' x 40' Pipe and Drape"), 30 * FT, 'drape stands 30 ft at most');
  assert.equal(gearKind("8' x 4' Tech Drape"), 'drape');
  const placed = gearSize("10' x 4' Tech Drape");
  assert.equal(placed.width, 10 * FT, 'placed as a 10 ft section');
  assert.equal(placed.height, 18 * IN, 'as deep as an upright base, not 4 ft');
  assert.equal(gearSize("10' x 8' Pipe and Drape").height, 18 * IN);
  assert.equal(gearSize('Tech Drape').width, 10 * FT, 'an unsized drape section is 10 ft wide');
  assert.equal(gearSize('Pipe and Drape').width, 10 * FT);
  const k = new Kit();
  buildGear(k, { name: "8' x 4' Tech Drape", w: 8 * 0.3048, d: 0.45 });
  assert.ok(Math.abs(k.build().box.max.y - 4 * 0.3048) < 0.03, 'tech drape stands 4 ft');
}

// A Genie lift is a material lift (mast on outriggers that carries truss,
// speakers or gear); scissor and personnel lifts stay their own thing.
{
  for (const n of ['Genie Lift', 'Genie Superlift', 'Sumner Lift', 'Material Lift']) assert.equal(gearKind(n), 'lift', n);
  for (const n of ['Scissor Lift', 'Genie GS-1930', 'Personnel Lift', 'Boom Lift']) assert.equal(gearKind(n), 'scissor-lift', n);
  const trim = 16 * 0.3048;
  assert.ok(Math.abs(liftTop('Genie Lift', trim) - 15 * 0.3048) < 1e-6, 'forks sit a foot under trim');
  assert.ok(Math.abs(liftTop("Genie Lift 12' high", trim) - 12 * 0.3048) < 1e-6, 'a height in the name wins');
  assert.equal(materialLiftTop('Genie Lift', 16 * FT), 15 * FT, 'same rule in Front/Side');
  const k = new Kit();
  buildGear(k, { name: 'Genie Lift', w: 83 * 0.0254, d: 46 * 0.0254, trim });
  const box = k.build().box;
  assert.ok(Math.abs(box.max.y - 15 * 0.3048) < 0.1, `mast reaches the forks (${box.max.y})`);
  assert.ok(box.max.x - box.min.x > 1.8, 'outriggers reach the footprint');
  const s = new Kit();
  buildGear(s, { name: 'Scissor Lift', w: 1.8, d: 0.8 });
  assert.ok(s.build().box.max.y < 3, 'a scissor lift stays a low platform');
  // A speaker on a lift has no tripod of its own.
  const free = new Kit();
  buildGear(free, { name: 'JBL Speaker', w: 0.5, d: 0.4 });
  const mounted = new Kit();
  buildGear(mounted, { name: 'JBL Speaker', w: 0.5, d: 0.4, mounted: true });
  assert.ok(mounted.build().box.min.y > -0.01 && mounted.build().box.max.y < free.build().box.max.y - 0.5, 'mounted speaker drops its stand');
  // Front view: material lift is tall, scissor lift is short.
  const genie = elevationProfile({ name: 'Genie Lift', span: 83 * IN, across: 46 * IN, facing: 'front', trimHeight: 16 * FT });
  assert.ok(genie.height >= 15 * FT - 1 && genie.height < 16 * FT, `genie elevation reaches the forks (${genie.height})`);
  const scissor = elevationProfile({ name: 'Scissor Lift', span: 70 * IN, across: 30 * IN, facing: 'front', trimHeight: 16 * FT });
  assert.ok(scissor.height < 10 * FT);
}

// Grab-pan: the floor point under the pointer stays under it, near or far.
{
  for (const [dist, height] of [[30, 12], [2, 0.8]] as const) {
    const camera = new THREE.PerspectiveCamera(40, 1.5, 0.05, 2000);
    camera.position.set(0, height, dist);
    const controls = { target: new THREE.Vector3(0, 0, 0) };
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    const nav = { camera, controls: controls as never, request: () => {} };
    const from = new THREE.Vector2(0.1, -0.3);
    const to = new THREE.Vector2(0.35, -0.1);
    const ray = new THREE.Raycaster();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    ray.setFromCamera(from, camera);
    const grabbed = ray.ray.intersectPlane(floor, new THREE.Vector3())!;
    assert.ok(panGrab(nav, from, to, 0));
    camera.updateMatrixWorld();
    ray.setFromCamera(to, camera);
    const now = ray.ray.intersectPlane(floor, new THREE.Vector3())!;
    assert.ok(now.distanceTo(grabbed) < 1e-6, `grabbed point stays under the pointer at ${dist} m`);
  }
}

// Loose drape on one line (PMDE Amelia Island): overlapping sections and a
// screen between them join into one run; a section drawn twice is dropped.
{
  const sec = (id: number, x0: number, x1: number, y = 2580) => ({ joints: [[x0, y], [x1, y + 10]] as Array<[number, number]>, ids: [id], names: ["P&D 12'"] });
  const runs = mergeCollinear(
    [sec(157, -2821, -1696), sec(187, -1948, -767), sec(201, 408, 1589), sec(215, 997, 2178), sec(172, 1872, 2997), sec(999, 1000, 1500)],
    [{ x: -38, y: 2610, w: 1198 }],
  );
  assert.equal(runs.length, 1, 'one drape line');
  assert.deepEqual(runs[0]!.ids, [157, 187, 201, 215, 172], 'in order, the duplicate dropped');
  const j = runs[0]!.joints;
  assert.equal(j.length, 6);
  for (let i = 1; i < j.length; i++) assert.ok(j[i]![0] > j[i - 1]![0], 'joints run one way');
  // CP-Dallas: 778-long sections on a 1200 pitch (42″ gaps) make one line.
  assert.equal(mergeCollinear([sec(1, 9211, 9989), sec(2, 10411, 11189), sec(3, 11611, 12389)], []).length, 1, '42-inch gaps join');
  // Side-wall pieces 2400 apart stay separate.
  assert.equal(mergeCollinear([sec(1, 0, 778), sec(2, 2400, 3178)], []).length, 2);
  // Far apart with nothing between: separate lines.
  assert.equal(mergeCollinear([sec(1, 0, 1200), sec(2, 3000, 4200)], []).length, 2);
  // Parallel but a few feet apart: separate.
  assert.equal(mergeCollinear([sec(1, 0, 1200), sec(2, 1300, 2500, 2580 + 600)], []).length, 2);
}

// Old Room Viewer names get the right models.
{
  const want: Array<[string, string]> = [
    ['Speaker - EAW SB330e', 'subwoofer'],
    ['Speaker - Meyer 650-R2', 'subwoofer'],
    ['Speaker - EAW BH853F', 'subwoofer'],
    ['Speaker - EAW KF850EF', 'speaker'],
    ['Speaker - Single', 'speaker'],
    ['Speaker Timer', 'flat-panel'],
    ['Cyberlight', 'moving-light'],
    ['Mac 600', 'moving-light'],
    ['Follow Spot', 'ellipsoidal'],
    ['Borderlight', 'light-batten'],
    ['Bordelight', 'light-batten'],
    ['Light Tree', 'light-tree'],
    ['DLP 15SX - 2.0', 'projector'],
    ['Sanyo 9000', 'projector'],
    ['Microphone', 'mic-stand'],
    ['SM 57', 'mic-stand'],
    ["Tripod 8'x8'", 'screen'],
    ["Oval 6'x5'", 'table-round'],
    ['Genie Lift', 'lift'],
    ["4' x 4'", 'riser'],
    ["3' x 3' (P)", 'riser'],
    ['6\' x 30"', 'table-rect'],
    ["P&D 12'", 'drape'],
    ["P&amp;D 12'", 'drape'],
  ];
  for (const [n, k] of want) assert.equal(gearKind(n), k, n);
  // Elevation symbols, windows and outlets are not gear on the floor.
  for (const n of ['Truss (SV)', 'S4 Leko (FV)', 'Box Truss (RV)', "Window - 5'", 'Outlet - Electric']) {
    assert.equal(buildGear(new Kit(), { name: n, w: 0.5, d: 0.5 }), false, n);
  }
  // A KF850 stands on the floor, not raised on a tripod.
  const kf = new Kit();
  buildGear(kf, { name: 'Speaker - EAW KF850EF', w: 0.76, d: 0.66 });
  assert.ok(kf.build().box.max.y < 1.4, 'ground-stacked');
  // A hung leko sits below its clamp and aims down at the front.
  const hung = new Kit();
  buildGear(hung, { name: 'Leko Light', w: 0.43, d: 0.66, hung: true });
  const hb = hung.build().box;
  assert.ok(hb.max.y <= 0.001 && hb.min.y > -1, 'hangs under the pipe');
}

// A line array on a lift hangs from the arm and stays a metre clear of the floor.
{
  const k = new Kit();
  buildGear(k, { name: 'Kiva II x8', w: 0.53, d: 0.33, mounted: true, mountTop: 15 * 0.3048 });
  const b = k.build().box;
  assert.ok(b.max.y <= 15 * 0.3048 && b.min.y >= 0.8, `flown from the arm (${b.min.y.toFixed(2)}..${b.max.y.toFixed(2)})`);
}

// Fix this show: an item drawn twice on the same spot is found; the copy keeps its folder.
{
  const sq = (id: number, owner: string, x: number, y: number, w = 180) =>
    ({ id, nodeId: id, selectId: id, type: 'polygon', pts: [x, y, x + w, y, x + w, y + w, x, y + w], color: 0, cls: 'RVShape', layer: 'furniture', discipline: 'Staging', owner }) as ScenePrimitive;
  const scene: Scene = {
    primitives: [sq(1, 'Standard 18"x18"', 0, 0), sq(2, 'Standard 18"x18"', 2, 1), sq(3, 'Standard 18"x18"', 400, 0), sq(4, 'Round 72"', 0, 0)],
    extent: { minX: 0, minY: 0, maxX: 600, maxY: 600 },
    roomExtent: { minX: 0, minY: 0, maxX: 600, maxY: 600 },
    counts: {},
    inventory: [],
  };
  const fixes = findDuplicateItems(scene);
  assert.deepEqual(fixes.map((f) => [f.id, f.keeps]), [[2, 1]]);
  assert.equal(fixedCopyName('/a/b/Show.rv4'), '/a/b/Show (fixed).rv4');
  assert.equal(fixedCopyName('/a/b.c/VD.Show.vd'), '/a/b.c/VD.Show (fixed).vd');
}

// Consoles that VenueDraft up to 1.4.10 drew upside down are found at any turn,
// and only those: here one drawn right, one drawn backwards, each turned 180.
{
  const prims: Scene['primitives'] = [];
  const turns: Record<number, number> = {};
  const drawConsole = (id: number, up: 1 | -1, turn: number) => {
    turns[id] = turn;
    const put = (pts: number[], closed: boolean) => {
      const out: number[] = [];
      for (let i = 0; i < pts.length; i += 2) {
        const x = pts[i]! * up;
        const y = pts[i + 1]! * up;
        out.push(x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn));
      }
      prims.push({ type: closed ? 'polygon' : 'polyline', nodeId: id, selectId: id, owner: 'Yamaha QL5', pts: out, fill: null, stroke: '#000' } as unknown as Scene['primitives'][number]);
    };
    put([-160, -110, 160, -110, 160, 110, -160, 110], true);
    for (let x = -140; x <= 140; x += 28) put([x, -100, x, -30], false);
  };
  drawConsole(1, 1, Math.PI);
  drawConsole(2, -1, Math.PI);
  drawConsole(3, -1, 0.3);
  const box = { minX: 0, minY: 0, maxX: 600, maxY: 600 };
  const scene: Scene = { primitives: prims, extent: box, roomExtent: box, counts: {}, inventory: [], turns };
  assert.deepEqual(findBackwardDrawings(scene).map((b) => b.id), [2, 3]);
}

// Lighting trees: a crank-up stand unless the name says truss or pipe. The
// crossbar sits at 12 ft (pipe 10 ft) or the named height, and lights hang under it.
{
  assert.equal(lightTreeStyle('Light Tree'), 'crank');
  assert.equal(lightTreeStyle('Truss Light Tree'), 'truss');
  assert.equal(lightTreeStyle('Pipe Light Tree'), 'pipe');
  assert.equal(lightTreeStyle('Sched 40 Light Tree w/ Base'), 'pipe');
  assert.equal(gearKind('Truss Tree'), 'light-tree', 'a truss tree is a lighting tree, not a plant');
  for (const [name, top] of [['Light Tree', 12], ['Truss Light Tree', 12], ['Pipe Light Tree', 10], ["Light Tree 16'", 16]] as const) {
    const k = new Kit();
    buildGear(k, { name, w: 0.9, d: 0.9 });
    const b = k.build().box;
    assert.ok(Math.abs(b.max.y - top * 0.3048) < 0.1, `${name} reaches ${top} ft (${(b.max.y / 0.3048).toFixed(2)})`);
    assert.ok(treeBarUnder(name) < top * 0.3048 && treeBarUnder(name) > top * 0.3048 - 0.1, `${name} crossbar`);
    const bare = new Kit();
    buildGear(bare, { name, w: 0.9, d: 0.9, mounted: true });
    assert.ok(bare.parts.length < k.parts.length, `${name} with the plan's own lights draws none of its own`);
  }
  // A leko hung on a tree tips down less than one under truss.
  const tree = new Kit();
  buildGear(tree, { name: 'Leko Light', w: 0.43, d: 0.66, hung: true, tilt: 20 });
  const truss = new Kit();
  buildGear(truss, { name: 'Leko Light', w: 0.43, d: 0.66, hung: true });
  assert.ok(tree.build().box.min.y > truss.build().box.min.y, 'tree lights hang shallower');
}

// Uplights sit on the floor; only a PAR named as on a stand gets the tripod.
{
  const top = (name: string) => {
    const k = new Kit();
    buildGear(k, { name, w: 0.3, d: 0.3 });
    const { min, max } = k.build().box;
    assert.ok(min.y > -0.01, `${name} does not go through the floor (${min.y.toFixed(3)})`);
    return max.y / 0.3048;
  };
  assert.ok(top('Chauvet Freedom Flex H4 IP') < 1.5, `an uplight is on the floor (${top('Chauvet Freedom Flex H4 IP').toFixed(1)} ft)`);
  assert.ok(top('LED Par on Stand') > 5, 'a PAR on a stand is up on it');
}

console.log('gear3d tests passed');
