/**
 * Smoke: hang plot filter + CSV.
 *   npx tsx tools/hang-plot-test.ts
 */

import type { PlacedItem } from '../src/format/definition.js';
import { hangPlotItems, hangPlotToCsv } from '../src/format/hang-plot.js';
import { UNITS_PER_FOOT } from '../src/format/rv.js';
import { ownSizes, scheduleToCsv, type Schedule } from '../src/format/schedule.js';

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  if (ok) console.log(`PASS  ${name}`);
  else {
    failed++;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const floor: PlacedItem = {
  nodeId: 1,
  key: 'chair@0,0',
  name: 'Chair',
  x: 0,
  y: 0,
  rotation: 0,
  width: 18,
  depth: 18,
  spec: { name: 'Chair', category: 'chair' } as PlacedItem['spec'],
  elevation: 0,
  top: 36,
  obstruction: 'partial',
  seats: 1,
  estimated: true,
};

const truss: PlacedItem = {
  ...floor,
  nodeId: 2,
  key: 'truss@120,240',
  name: '12" Box Truss',
  x: 120,
  y: 240,
  elevation: 16 * UNITS_PER_FOOT,
  top: 16 * UNITS_PER_FOOT + 12,
  seats: 0,
};

const hang = hangPlotItems([floor, truss]);
check('filters floor items', hang.length === 1 && hang[0]?.name === '12" Box Truss');
const csv = hangPlotToCsv([floor, truss]);
check('csv has AFF header', csv.startsWith('Item,X (ft)'));
check('csv includes truss AFF', csv.includes('16.00'));
check('csv omits floor chair', !csv.includes('Chair'));

const schedule: Schedule = {
  total: 1,
  groups: [
    {
      name: '12" Box Truss',
      count: 1,
      entries: [
        {
          key: 'truss@12,24',
          name: '12" Box Truss',
          x: 12 * 10,
          y: 24 * 10,
          width: 120,
          height: 12,
          rotation: 0,
        },
      ],
    },
  ],
};
const withAff = scheduleToCsv(schedule, new Map([['truss@12,24', 16 * UNITS_PER_FOOT]]));
check('schedule CSV has AFF column', withAff.includes('AFF (ft)'));
check('schedule CSV AFF value', withAff.includes('16.00'));

// A turned item keeps its own size: a 2' x 1' box at 30 degrees is still 2' x 1'.
{
  const turn = Math.PI / 6;
  const corners = [[0, 0], [240, 0], [240, 120], [0, 120]].flatMap(([x, y]) => [
    x! * Math.cos(turn) - y! * Math.sin(turn),
    x! * Math.sin(turn) + y! * Math.cos(turn),
  ]);
  const sizes = ownSizes({ primitives: [{ type: 'polygon', selectId: 9, nodeId: 9, pts: corners }], turns: { 9: turn } } as never);
  const turned: Schedule = { total: 1, groups: [{ name: 'Box', count: 1, entries: [{ key: 'box@0,0', id: 9, name: 'Box', x: 0, y: 0, width: 268, height: 224, rotation: 330 }] }] };
  const csv = scheduleToCsv(turned, undefined, sizes);
  check('schedule CSV gives a turned item its own width and depth', csv.includes(',2.00,1.00,330') && csv.includes('Depth (ft)'));
}

console.log(failed ? `${failed} failed` : '7/7 checks passed');
process.exit(failed ? 1 : 0);
