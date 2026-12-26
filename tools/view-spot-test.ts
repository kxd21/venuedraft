/** Switching between Top and 3D keeps the part of the plan you were working on. */
import assert from 'node:assert/strict';
import { sameSpot, spotFor3d, type ViewSpot } from '../src/renderer/src/view-spot.js';
import { UNITS_PER_INCH } from '../src/format/units.js';

const ft = 12 * UNITS_PER_INCH;
const spot = (over: Partial<ViewSpot> = {}): ViewSpot => ({ x: 10 * ft, y: -30 * ft, span: 50 * ft, whole: false, fit: 1, ...over });
const item = (x: number, y: number, size: number) => ({ minX: (x - size / 2) * ft, maxX: (x + size / 2) * ft, minY: (y - size / 2) * ft, maxY: (y + size / 2) * ft });

assert.equal(spotFor3d(null, null), null, 'nothing known: the whole room');
assert.equal(spotFor3d(spot({ whole: true }), null), null, 'whole room in view stays whole');
assert.deepEqual(spotFor3d(spot(), null), { x: 10 * ft, y: -30 * ft, span: 50 * ft }, 'zoomed in: the same part');
assert.equal(spotFor3d(spot({ span: 2 * ft }), null)!.span, 12 * ft, 'never inside the gear');
const picked = spotFor3d(spot({ x: 0, y: 0, span: 120 * ft, whole: true }), item(20, -40, 4))!;
assert.ok(Math.abs(picked.x - 20 * ft) < 1 && Math.abs(picked.y + 40 * ft) < 1 && Math.abs(picked.span - 40 * ft) < 1, 'a selected item in view leads');
assert.deepEqual(spotFor3d(spot(), item(10, 200, 4)), spotFor3d(spot(), null), 'a selection out of view does not');
assert.equal(spotFor3d(spot({ x: 0, y: 0, span: 120 * ft, whole: true }), item(0, 0, 100)), null, 'everything selected: the whole room');
assert.ok(sameSpot(spot(), spot({ x: 10.2 * ft, span: 50.3 * ft })), 'the plan was left alone: 3D opens as it was');
assert.ok(!sameSpot(spot(), spot({ x: 20 * ft })) && !sameSpot(spot(), spot({ span: 30 * ft })) && !sameSpot(spot(), spot({ fit: 2 })), 'moved, zoomed or another plan: it does not');
assert.ok(sameSpot(spot({ whole: true }), spot({ whole: true, x: 0, span: 90 * ft })) && !sameSpot(spot({ whole: true }), spot()), 'the whole room is the whole room');
console.log('view-spot: ok');
