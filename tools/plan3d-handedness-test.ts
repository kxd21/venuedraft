/**
 * The 3D view is the plan, not its mirror image.
 *
 * The plan draws +y up the page. Up to 1.4.5 the 3D world put plan y on world
 * +z, so from above the room came out mirrored: a stair at the left wall in
 * 2D stood at the right wall in 3D. These checks build a small room with the
 * real buildScene, look at it the way the Top button does, and pin which side
 * of the screen each thing lands on.
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';

import type { Room3D } from '../src/renderer/src/gear3d/placement.js';
import { M, planX, planY, worldZ, yawAlong, yawFacing } from '../src/renderer/src/gear3d/frame.js';
import { presetDirection } from '../src/renderer/src/plan3d-nav.js';
import { screenTargets, seatEye } from '../src/renderer/src/seat-sightlines.js';
import { seatMapSvg } from '../src/renderer/src/seat-report.js';
import { unmirrorViews } from '../src/format/companion.js';

// Plan3DView pulls in stylesheets; node only needs its scene builder.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions['.css'] = () => undefined;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildScene } = require('../src/renderer/src/Plan3DView.js') as typeof import('../src/renderer/src/Plan3DView.js');

let passed = 0;
const check = (name: string, ok: boolean) => {
  assert.ok(ok, name);
  passed++;
};

const FT = 120; // plan units per foot
const item = (id: number, name: string, kind: string, x: number, y: number, w: number, d: number, facing: number) =>
  ({ id, name, kind, x: x * FT, y: y * FT, w: w * FT, d: d * FT, facing, outline: [] }) as unknown as Room3D['items'][number];

// Stage at the top of the plan (+y), audience below. A table at the left, a
// lectern on the stage's right, and a chair at the right facing the stage.
const room: Room3D = {
  walls: [],
  partitions: [],
  floorLines: [],
  drapes: [],
  items: [
    item(1, "8'x4' Stage 24\"", 'riser', 0, 20, 16, 8, -Math.PI / 2),
    item(2, "6' Round Table", 'table-round', -15, -5, 6, 6, 0),
    item(3, 'Chair', 'chair', 15, -5, 1.5, 1.5, Math.PI / 2),
    item(4, 'Lectern', 'lectern', 6, 20, 2, 2, -Math.PI / 2),
  ],
  minX: -25 * FT,
  minY: -15 * FT,
  maxX: 25 * FT,
  maxY: 30 * FT,
  stage: [0, 20 * FT],
  audience: [0, -5 * FT],
};
const built = buildScene(room, 0, true);

// Look at it like the Top button: straight down, the audience at the bottom.
const camera = new THREE.PerspectiveCamera(40, 1.5, 0.1, 500);
const target = built.bounds.getCenter(new THREE.Vector3());
camera.position.copy(target).addScaledVector(presetDirection('top', built.viewFrom), 40);
camera.lookAt(target);
camera.updateMatrixWorld(true);
const screen = (id: number) => {
  const box = built.footprints.get(id);
  assert.ok(box, `item ${id} was built`);
  return box.getCenter(new THREE.Vector3()).project(camera);
};
const stage = screen(1);
const table = screen(2);
const chair = screen(3);
const lectern = screen(4);
// (The Top view turns a little off square, as the app's does, so compare sides.)
check('Top view: the table at plan left shows at screen left', table.x < 0 && table.x < chair.x - 0.2);
check('Top view: the chair at plan right shows at screen right', chair.x > 0);
check('Top view: the stage (plan top) shows at the top', stage.y > table.y + 0.2 && stage.y > chair.y + 0.2);
check("Top view: the lectern on the stage's right stays right of centre", lectern.x > stage.x + 0.05);

// Positions: plan (x, y) is world (x, -y).
const fp = built.footprints.get(2)!.getCenter(new THREE.Vector3());
check('a plan point lands at world (x, -y)', Math.abs(fp.x - -15 * FT * M) < 0.01 && Math.abs(fp.z - 5 * FT * M) < 0.01);
check('worldZ and planY undo each other', Math.abs(planY(worldZ(123.4)) - 123.4) < 1e-9 && Math.abs(planX(4.2 * M) - 4.2) < 1e-9);

// Turns: a model's front (+z) and its long axis (+x) point the plan's way.
for (const f of [0, 0.4, Math.PI / 2, 2.5, -Math.PI / 2, Math.PI]) {
  const front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawFacing(f));
  check(`facing ${f.toFixed(2)}: front points the plan's way`, Math.abs(front.x - Math.cos(f)) < 1e-9 && Math.abs(front.z + Math.sin(f)) < 1e-9);
  const along = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawAlong(f));
  check(`angle ${f.toFixed(2)}: +x runs the plan's way`, Math.abs(along.x - Math.cos(f)) < 1e-9 && Math.abs(along.z + Math.sin(f)) < 1e-9);
}

// Seat view: the eye sits behind the chair, away from the way it faces.
const eye = seatEye({ x: 0, y: 0, facing: Math.PI / 2 }, 0);
check('seated eye is behind a chair facing up the plan', planY(eye.z) < 0);

// A screen cut into drape faces the audience.
{
  const drapeRoom: Room3D = {
    ...room,
    items: [],
    drapes: [
      {
        joints: [
          [-10 * FT, 25 * FT],
          [10 * FT, 25 * FT],
        ],
        sectionIds: [7],
        sectionNames: ["Pipe & Drape 20'"],
        openings: [{ at: 10 * FT, width: 8 * FT, bottom: 48 * 10, top: 48 * 10 + 4.5 * FT, implied: false }],
        tech: false,
      },
    ],
  };
  // The plan runs it with the audience on its left: (-10, 25) to (10, 25) has
  // the audience (below, -y) on the right, so run it the other way.
  drapeRoom.drapes[0]!.joints.reverse();
  const [t] = screenTargets(drapeRoom, new Map());
  assert.ok(t);
  const elevated = new THREE.Box3(new THREE.Vector3(0, 3, 0), new THREE.Vector3(1, 6, 1));
  const raised = screenTargets(drapeRoom, new Map([[7, elevated]]))[0]!;
  check('balcony screen target follows the drape elevation', Math.abs(raised.c.y - t.c.y - 3) < 1e-6);
  const toAudience = new THREE.Vector3(0, t.c.y, worldZ(-5 * FT)).sub(t.c);
  check('a drape screen faces the audience', toAudience.x * t.nx + toAudience.z * t.nz > 0);
  const b = buildScene(drapeRoom, 0, true);
  const box = b.footprints.get(7)!;
  check('the drape stands where the plan draws it', Math.abs(box.getCenter(new THREE.Vector3()).z - worldZ(25 * FT)) < 0.3);
}

// The seat ratings map reads like the plan: the stage near the top of the page.
{
  const svg = seatMapSvg({ ...room, items: [room.items[0]!] }, [{ id: 3, n: 1, name: 'Chair', x: 15 * FT, y: -5 * FT, rating: undefined }], ['#0a0', '#fa0', '#d00']);
  const rect = /<rect x="([-\d.]+)" y="([-\d.]+)"/.exec(svg)!;
  const dot = /<circle cx="([-\d.]+)" cy="([-\d.]+)"/.exec(svg)!;
  check('ratings map: the stage is above the seats', Number(rect[2]) < Number(dot[2]));
  check('ratings map: a seat at plan right is on the right', Number(dot[1]) > 0);
}

// Views and pins saved in the mirrored world come back the right way round.
{
  const { views, pins } = unmirrorViews([{ id: 'a', name: 'FOH', position: [1, 2, 3], target: [0, 1, -4] }], [{ a: [1, 0, 2], b: [3, 0, -5] }]);
  check('old saved views flip z', views[0]!.position[2] === -3 && views[0]!.target[2] === 4);
  check('old pins flip z', pins[0]!.a[2] === -2 && pins[0]!.b[2] === 5);
}

// Asymmetric balcony and links catch a second reflection in the walk map.
{
  const lower = { id: 'g', name: 'Ground', elevation: 0 };
  const upper = { id: 'b', name: 'Balcony', elevation: 10 * FT,
    area: { x: -20 * FT, y: 5 * FT, width: 40 * FT, height: 20 * FT } };
  const stairs = item(50, 'Stairs', 'stair', 4, 10, 4, 16, Math.PI / 2);
  const lift = item(51, 'Elevator', 'elevator', -8, 15, 6, 6, 0);
  const lowerTruss = item(52, 'Truss', 'truss', 0, 10, 12, 1, 0);
  const upperTruss = item(53, 'Truss', 'truss', 0, 10, 12, 1, 0);
  const scene = buildScene({ ...room, items: [stairs, lift, lowerTruss, upperTruss] }, 0, true, undefined, {
    floors: [lower, upper], active: 'b', upTo: Infinity, floorOf: new Map([[52, 'g'], [53, 'b']]), base: new Map([[53, upper.elevation]]),
    links: new Map<number, import('../src/format/floors.js').FloorItem>([
      [50, { id: 50, floor: 'g', toFloor: 'b', link: 'stair', climb: Math.PI / 2 }],
      [51, { id: 51, floor: 'g', toFloor: 'b', link: 'elevator', climb: 0 }],
    ]),
  });
  check('only the active level offers rigging snaps', scene.hangers.length === 1 && scene.hangers[0]!.bar > upper.elevation * M);
  const balcony = scene.walk.floors[1]!.rect;
  check('balcony bounds follow the plan', balcony.minZ === worldZ(25 * FT) && balcony.maxZ === worldZ(5 * FT));
  const flight = scene.walk.stairs[0]!;
  check('stairs climb towards plan top', flight.uz < -0.99 && flight.z === worldZ(10 * FT));
  check('elevator aligns with balcony', scene.walk.elevators[0]!.z === worldZ(15 * FT));
  scene.dispose();
}

built.dispose();
console.log(`plan3d handedness: ${passed} passed`);
