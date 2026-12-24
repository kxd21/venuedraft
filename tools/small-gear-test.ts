/**
 * Stanchions, laptops, road cases, DSM surrounds and cable ramps
 * (format/small-gear.ts): the right look from the name, and one height in 3D,
 * Front/Side and the clearance checks.
 */

import assert from 'node:assert/strict';

import { inferSpec, SpecLibrary } from '../src/format/definition.js';
import { hoistRatingLb, namedFootprintFt, smallGear, smallGearHeight, type SmallGearKind } from '../src/format/small-gear.js';
import { ownKind } from '../src/gear/same-gear.js';
import { elevationProfile } from '../src/renderer/src/elevation-profiles.js';
import { gearModel } from '../src/renderer/src/gear-models.js';
import { Kit } from '../src/renderer/src/gear3d/kit.js';
import { buildGear, gearKind } from '../src/renderer/src/gear3d/recipes.js';

const M = 0.0254;
const UNITS = 10;

// name, kind, footprint in inches (across the front, front to back), height.
const gear: Array<[string, SmallGearKind, number, number, number]> = [
  ['Stanchion', 'stanchion', 14, 14, 38],
  ['Stanchion Rope (R)', 'stanchion-rope', 120, 1.5, 36],
  ['Laptop', 'laptop', 12.6, 9, 9.5],
  ['Macbook Pro Package', 'laptop', 14, 10, 9.5],
  ['27" Monitor', 'desk-monitor', 24, 8, 17.8],
  ['L-Acoustics Kiva II Case', 'road-case', 30, 24, 40],
  ['L-Acoustics SB15m Case', 'road-case', 28, 25, 26],
  ['LED Tile Case', 'road-case', 46, 24, 36],
  ['Large Work Box', 'road-case', 48, 24, 30],
  ['White DSM Hardset Surround 12\' x 30"H', 'surround', 144, 1.5, 30],
  ['16" Stage Skirt / Hardset Surround (8\')', 'surround', 96, 2, 16],
  ['Chain Hoist 1 Ton', 'chain-hoist', 11, 9, 18],
  ['Cable Ramp 36" x 17" Low Profile', 'cable-ramp', 36, 17, 1.25],
  ['Cable Ramp 36" x 19.75"', 'cable-ramp', 36, 19.75, 2],
];

for (const [name, kind, w, d, h] of gear) {
  assert.equal(smallGear(name), kind, name);
  assert.equal(gearKind(name), kind, `${name} in 3D`);
  const known = smallGearHeight(kind, name);
  assert.ok(Math.abs(known - h) < 1, `${name} stands ${known}", expected ${h}"`);
  const spec = new SpecLibrary().resolve(name);
  assert.ok(Math.abs(spec.height! / UNITS - known) < 0.01, `${name}: checks use the same height`);

  const k = new Kit();
  assert.ok(buildGear(k, { name, w: w * M, d: d * M }));
  const { box } = k.build();
  assert.ok(Math.abs(box.max.y / M - known) < 0.5, `${name}: 3D top ${(box.max.y / M).toFixed(1)}", expected ${known}"`);
  assert.ok(box.min.y > -0.001, `${name} stands on the floor`);
  assert.ok((box.max.x - box.min.x) / M <= w + 0.8 && (box.max.z - box.min.z) / M <= d + 0.8, `${name} stays in its footprint`);
  assert.ok(k.parts.length > (kind === 'surround' ? 0 : 1), `${name} is more than a box`);

  for (const facing of ['front', 'side'] as const) {
    const [span, across] = facing === 'front' ? [w, d] : [d, w];
    const p = elevationProfile({ name, span: span * UNITS, across: across * UNITS, facing });
    assert.ok(Math.abs(p.height / UNITS - known) < 0.5, `${name} ${facing} is ${p.height / UNITS}" tall, expected ${known}"`);
  }
}

assert.equal(hoistRatingLb('Chain Hoist 1 Ton'), 2000);
assert.equal(hoistRatingLb('1/2 Ton Chain Motor'), 1000);
assert.equal(hoistRatingLb('CM Lodestar'), undefined);

// The case is not the gear in it, and the surround is not a monitor.
assert.equal(gearModel('L-Acoustics SB15m Case'), null);
assert.equal(gearModel('L-Acoustics SB15m')?.kind, 'subwoofer');
assert.ok(!inferSpec('White DSM Hardset Surround 12\' x 30"H').sightTarget);

// Names that only sound like small gear keep their own look.
for (const name of ['Bookcase', 'Display Case', 'Glass Case', 'Laptop Table', 'Staircase', 'Stage 32\' x 12\' x 24" White Surround', 'Rodeo Roper', 'L-Acoustics Kiva II', 'DSM 65', '15" Stage Monitor', '65" Display on Floor Stand', '24" Confidence Monitor', '12" Powered Monitor Speaker', 'Chain Hoist Control Cable', 'Motorized Cart']) {
  assert.equal(smallGear(name), null, name);
}

// A name that carries its size is drawn that size, and a ladder is not a lift.
assert.deepEqual(namedFootprintFt('White Riser 29.5\' x 1.5\' x 36" (LED Base)'), { widthFt: 29.5, depthFt: 1.5 });
assert.deepEqual(namedFootprintFt('White DSM Hardset Surround 12\' x 30"H'), { widthFt: 12, depthFt: 0.125 });
assert.equal(namedFootprintFt("White Drape 30'H x 10'W"), null);
assert.equal(namedFootprintFt('Riser'), null);
const library = ["8' A-Frame Ladder", "12' A-Frame Ladder", 'Genie Lift', 'Genie GS-1930 Scissor Lift'].map((name) => ({ name }));
assert.equal(ownKind(library, "Ladder 12'")?.name, "12' A-Frame Ladder");
assert.equal(ownKind(library, "Electric Scissor Lift 19'")?.name, 'Genie GS-1930 Scissor Lift');
assert.equal(ownKind(library, 'Genie Superlift'), null);

console.log('small gear tests passed');
