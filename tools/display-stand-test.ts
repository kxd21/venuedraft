/**
 * A display's or screen's set height is the underside of its picture, and its
 * stand still reaches the floor: in 3D, in Front/Side, and where a screen is
 * cut into drape.
 *
 *   npx tsx tools/display-stand-test.ts
 */
import assert from 'node:assert/strict';

import { displayStand } from '../src/format/display-stand.js';
import { M } from '../src/renderer/src/gear3d/frame.js';
import type { Room3D } from '../src/renderer/src/gear3d/placement.js';

// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions['.css'] = () => undefined;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildScene } = require('../src/renderer/src/Plan3DView.js') as typeof import('../src/renderer/src/Plan3DView.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { placeItems } = require('../src/renderer/src/ElevationCanvas.js') as typeof import('../src/renderer/src/ElevationCanvas.js');

let passed = 0;
const check = (name: string, ok: boolean, detail?: unknown): void => {
  assert.ok(ok, detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`);
  passed++;
};
const near = (a: number, b: number, by = 0.02): boolean => Math.abs(a - b) <= by;
const IN = 10;
const F = 12 * IN;
const TV = '65" Display on Chief Stand';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
check('4 ft up: the stand is on the floor', same(displayStand(TV, 'flat-panel', 4 * F, 0), { base: 0, bottom: 4 * F, stand: 'floor' }));
check('set to a deck, it stands on the deck', same(displayStand(TV, 'flat-panel', 2 * F, 2 * F), { base: 2 * F, bottom: 48 * IN, stand: 'floor' }));
check('over a deck, the stand reaches the deck', same(displayStand(TV, 'flat-panel', 6 * F, 2 * F), { base: 2 * F, bottom: 4 * F, stand: 'floor' }));
check('on a table, it has a small foot', displayStand('Speaker Timer', 'flat-panel', 30 * IN, 0, true).stand === 'foot');
check('a wall mount has no stand', displayStand('Plasma - 50" Wall Mount', 'flat-panel', 5 * F, 0).stand === 'none');
check('higher than a stand goes, it is hung', displayStand(TV, 'flat-panel', 14 * F, 0).stand === 'none');

// The same item through 3D and Front.
const item = (id: number, name: string, kind: string, x: number, y: number, w: number, d: number) =>
  ({ id, name, kind, x: x * F, y: y * F, w: w * F, d: d * F, facing: -Math.PI / 2, outline: [] }) as unknown as Room3D['items'][number];
const items = [
  item(1, "Stage 16' x 8' x 24\"", 'riser', 0, 20, 16, 8),
  item(2, TV, 'flat-panel', -15, 0, 4.8, 2),
  item(3, TV, 'flat-panel', 0, 20, 4.8, 2),
  item(4, "Fast-Fold Screen 7.5' x 13.3'", 'screen', 15, 0, 13.3, 2),
  item(5, "6' x 30\" Table", 'table-rect', 0, 5, 6, 2.5),
  item(6, 'Speaker Timer', 'flat-panel', 0, 5, 2, 0.5),
];
const room: Room3D = {
  walls: [], partitions: [], floorLines: [], drapes: [], items,
  minX: -25 * F, minY: -15 * F, maxX: 25 * F, maxY: 30 * F, stage: [0, 20 * F], audience: [0, -5 * F],
};
const heights = (set: Array<[number, number]>) => {
  const lifts = new Map(set.map(([id, ft]) => [id, ft * F] as const));
  const built = buildScene(room, 0, true, undefined, undefined, 'high', lifts);
  const front = placeItems(
    items.map((it) => ({ id: it.id, name: it.name, x: it.x, y: it.y, width: it.w, height: it.d, elevation: lifts.get(it.id) })) as Parameters<typeof placeItems>[0],
    'front', new Set(), 16 * F,
  );
  const of = (id: number) => {
    const box = built.footprints.get(id)!;
    const f = front.find((p) => p.id === id)!;
    return { low: box.min.y / M / F, top: box.max.y / M / F, under: built.underside.get(id)! / M / F, front: [f.bottom / F, (f.bottom + f.profile.height) / F] as const };
  };
  return of;
};
const usual = heights([]);
check('no height set: 4 ft up on its stand, as before', near(usual(2).low, 0) && near(usual(2).under, 4) && near(usual(3).low, 2) && near(usual(3).under, 6), [usual(2), usual(3)]);
const set = heights([[2, 3], [3, 7], [4, 6], [6, 2.5]]);
const picture = (4.8 * 9) / 16;
check('3D: on the floor, picture at 3 ft', near(set(2).low, 0) && near(set(2).under, 3) && near(set(2).top, 3 + picture), set(2));
check('Front agrees', near(set(2).front[0], 0) && near(set(2).front[1], 3 + picture, 0.05), set(2));
check('3D: on the deck, picture 7 ft over the floor', near(set(3).low, 2) && near(set(3).under, 7), set(3));
check('Front agrees on the deck', near(set(3).front[0], 2) && near(set(3).front[1], 7 + picture, 0.05), set(3));
check('a projection screen keeps its legs on the floor too', near(set(4).low, 0) && near(set(4).under, 6) && near(set(4).front[0], 0), set(4));
check('a timer sits on its table', near(set(6).low, 2.5) && set(6).top < 4.5 && near(set(6).front[0], 2.5), set(6));
const hung = heights([[2, 14]]);
check('hung at 14 ft, no stand below it', near(hung(2).low, 14) && near(hung(2).front[0], 14), hung(2));

// A screen cut into drape takes its opening along.
{
  const at = (lift?: number) => {
    const dressed: Room3D = {
      ...room,
      items: [items[3]!],
      drapes: [{ joints: [[5 * F, 0], [25 * F, 0]], sectionIds: [7], sectionNames: ["Pipe & Drape 20'"], openings: [{ at: 10 * F, width: 13.3 * F, bottom: 4 * F, top: 11.5 * F, implied: false, screenId: 4 }], tech: false }],
    };
    return buildScene(dressed, 0, true, undefined, undefined, 'high', lift == null ? undefined : new Map([[4, lift * F]])).footprints.get(7)!.max.y / M / F;
  };
  check('raised 2 ft, the drape around it goes up 2 ft', near(at(6) - at(), 2, 0.05), [at(), at(6)]);
}

console.log(`display-stand: ${passed} checks passed`);
