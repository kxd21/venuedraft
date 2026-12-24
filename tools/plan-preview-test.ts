/**
 * Pictures and numbers people read at a glance:
 *
 *  1. The small plan picture on Home: walls apart from what stands in the
 *     room, never outside its frame, and light even for a full house.
 *  2. The setting sliders: lengths kept in tenths of an inch read in inches.
 *
 *   npx tsx tools/plan-preview-test.ts
 */
import assert from 'node:assert/strict';
import { planPreview } from '../src/format/plan-preview.js';
import type { Scene, ScenePrimitive } from '../src/format/scene.js';
import { shownAmount } from '../src/renderer/src/SnappySlider.js';

let passed = 0;
function check(name: string, run: () => void): void {
  run();
  passed++;
  console.log(`  ok  ${name}`);
}

const shape = (nodeId: number, layer: string, pts: number[], type = 'polygon', selectId = nodeId) =>
  ({ nodeId, selectId, layer, pts, type }) as unknown as ScenePrimitive;
const box = (x: number, y: number, w: number, h: number) => [x, y, x + w, y, x + w, y + h, x, y + h];
const scene = (primitives: ScenePrimitive[]) => ({ primitives }) as unknown as Scene;
const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

const walls = shape(1, 'walls', box(0, 0, 12000, 6000));

check('an empty plan has no picture', () => {
  assert.equal(planPreview(scene([])), null);
});

check('walls and gear are drawn apart, in the shape of the room', () => {
  const picture = planPreview(scene([walls, shape(2, 'furniture', box(3000, 2000, 2000, 2000))]))!;
  assert.ok(picture.room.startsWith('M'));
  assert.ok(picture.items.startsWith('M'));
  assert.ok(picture.width > picture.height * 1.7 && picture.width < picture.height * 2.3);
  for (const n of numbers(picture.room)) assert.ok(n >= 0 && n <= Math.max(picture.width, picture.height));
});

check('notes and dimensions far outside do not shrink the room', () => {
  const plain = planPreview(scene([walls]))!;
  const noted = planPreview(scene([walls, shape(3, 'annotation', [90000, 90000, 99000, 99000], 'polyline')]))!;
  assert.deepEqual([noted.width, noted.height, noted.room], [plain.width, plain.height, plain.room]);
});

check('two thousand chairs stay a light picture', () => {
  const chairs = (group?: number) => Array.from({ length: 2000 }, (_, i) => {
    const pts: number[] = [];
    for (let k = 0; k < 60; k++) pts.push((i % 50) * 200 + 90 * Math.cos(k), Math.floor(i / 50) * 130 + 60 * Math.sin(k));
    return shape(10 + i, 'furniture', pts, 'polyline', group ?? 10 + i);
  });
  for (const group of [undefined, 9]) {
    const { items } = planPreview(scene([walls, ...chairs(group)]))!;
    assert.ok(items.length > 0 && items.length < 210_000, `${items.length} characters`);
  }
});

check('slider lengths read in inches and centimeters', () => {
  assert.equal(shownAmount(10, 10, 10), '1');
  assert.equal(shownAmount(1, 1, 10), '0.1');
  assert.equal(shownAmount(600, 10, 10), '60');
  assert.equal(shownAmount(120, 10, 10 / 2.54), '30');
  assert.equal(shownAmount(25, 1), '25');
});

console.log(`\n${passed} passed`);
