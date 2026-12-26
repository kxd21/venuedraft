/**
 * Front means standing in the audience, in every view: what is left in the
 * Front view is left in 3D from the audience, whichever side of the page the
 * audience sits on, and what is nearer hides what is farther.
 *   npx tsx tools/show-side-test.ts
 */
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { Room3D } from '../src/renderer/src/gear3d/placement.js';
import { presetDirection } from '../src/renderer/src/plan3d-nav.js';
import { audienceSide, showFrame, turnBounds, turnItems } from '../src/renderer/src/show-side.js';

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions['.css'] = () => undefined;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildScene } = require('../src/renderer/src/Plan3DView.js') as typeof import('../src/renderer/src/Plan3DView.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { placeItems } = require('../src/renderer/src/ElevationCanvas.js') as typeof import('../src/renderer/src/ElevationCanvas.js');

const FT = 120;
// Audience at the bottom of the page; turned a quarter at a time below.
const gear = [
  { id: 1, name: "8'x4' Stage 24\"", kind: 'riser', x: 0, y: 20, w: 16, d: 8 },
  { id: 2, name: 'Lectern', kind: 'podium', x: 6, y: 20, w: 2, d: 2 },
  { id: 3, name: "6' Round Table", kind: 'table-round', x: -15, y: -5, w: 6, d: 6 },
  { id: 4, name: 'Chair', kind: 'chair', x: 6, y: -8, w: 1.5, d: 1.5 },
];
const sides = ['bottom', 'right', 'top', 'left'] as const;
sides.forEach((side, k) => {
  const spin = ([x, y]: [number, number]): [number, number] => {
    for (let i = 0; i < k; i++) [x, y] = [-y, x];
    return [x, y];
  };
  const at = gear.map((g) => {
    const [x, y] = spin([g.x, g.y]);
    return { ...g, x: x * FT, y: y * FT, w: (k % 2 ? g.d : g.w) * FT, d: (k % 2 ? g.w : g.d) * FT };
  });
  const stage = spin([0, 20 * FT]);
  const audience = spin([0, -5 * FT]);
  const room = {
    walls: [], partitions: [], floorLines: [], drapes: [],
    items: at.map((g) => ({ id: g.id, name: g.name, kind: g.kind, x: g.x, y: g.y, w: g.w, d: g.d, facing: 0, outline: [] })),
    minX: -30 * FT, minY: -30 * FT, maxX: 30 * FT, maxY: 30 * FT, stage, audience,
  } as unknown as Room3D;
  assert.equal(audienceSide(room), side);

  // 3D, "Look from Front".
  const built = buildScene(room, 0, true);
  const cam = new THREE.PerspectiveCamera(40, 1.5, 0.1, 500);
  const target = new THREE.Vector3();
  cam.position.copy(target).addScaledVector(presetDirection('front', built.audienceFrom), 60);
  cam.lookAt(target);
  cam.updateMatrixWorld(true);
  const seen = (id: number) => built.footprints.get(id)!.getCenter(new THREE.Vector3()).project(cam);

  // The Front view.
  const items = turnItems(at.map((g) => ({ id: g.id, name: g.name, x: g.x, y: g.y, width: g.w, height: g.d })), side);
  const front = placeItems(items, 'front', new Set(), 16 * FT);
  const middle = (id: number) => {
    const p = front.find((q) => q.id === id)!;
    return p.left + (p.profile.minX + p.profile.maxX) / 2;
  };
  for (const [a, b] of [[1, 2], [3, 1], [3, 4]] as const) {
    assert.ok(middle(a) < middle(b) && seen(a).x < seen(b).x, `${side}: item ${a} is left of ${b} in Front and in 3D`);
  }
  const order = (id: number) => front.findIndex((p) => p.id === id);
  assert.ok(order(1) < order(3) && order(2) < order(4), `${side}: the audience is drawn over the stage`);

  // Side: from the audience's right, the stage end on the right.
  const sideView = placeItems(items, 'side', new Set(), 16 * FT);
  const along = (id: number) => sideView.find((p) => p.id === id)!.left;
  assert.ok(along(1) > along(3), `${side}: stage at the right in Side`);
  assert.ok(sideView.findIndex((p) => p.id === 3) < sideView.findIndex((p) => p.id === 4), `${side}: Side draws house right nearest`);

  // A drag seen in the view lands the right way on the plan.
  const f = showFrame(side);
  const [px, py] = f.point(...f.toPlan(120, 50));
  assert.ok(Math.abs(px - 120) < 1e-6 && Math.abs(py - 50) < 1e-6);
  const b = turnBounds({ minX: -10, minY: -20, maxX: 30, maxY: 40 }, side);
  assert.ok(b.minX < b.maxX && b.minY < b.maxY);
});
assert.equal(audienceSide({ stage: null, audience: null, minX: 0, minY: 0, maxX: 1, maxY: 1 }), 'bottom');
console.log('show-side: ok');
