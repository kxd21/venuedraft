/**
 * Smoke: hang plot filter + CSV.
 *   npx tsx tools/hang-plot-test.ts
 */

import type { PlacedItem } from '../src/format/definition.js';
import { hangPlotItems, hangPlotToCsv } from '../src/format/hang-plot.js';
import { UNITS_PER_FOOT, walk } from '../src/format/rv.js';
import { clockwiseToPlanRadians, rotateNode, shownRectangle } from '../src/format/edit.js';
import { loadBuffer } from '../src/format/index.js';
import { fixturePlanBuffer } from './test-fixture.js';
import { buildSchedule, ownSizes, scheduleToCsv, type Schedule } from '../src/format/schedule.js';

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

// Every row reads as Properties does: the item's own width, depth and facing, at any turn.
{
  const doc = loadBuffer(fixturePlanBuffer(), 'fixture.rv4').document;
  const node = [...walk(doc)].find((n) => {
    const size = n.cls === 'RVShape' ? shownRectangle(n) : null;
    return !!size && size.own && Math.abs(size.width - size.height) > 5;
  })!;
  const row = () => {
    const line = scheduleToCsv(buildSchedule(doc), undefined, ownSizes(doc)).split('\n').find((_, i) => i > 0 && buildSchedule(doc).groups.flatMap((g) => g.entries)[i - 1]?.id === node.id)!;
    return line.split(',').slice(-10).slice(0, 3).map(Number);
  };
  const before = shownRectangle(node);
  for (const turn of [0, 30, 60, 90, 90]) {
    rotateNode(doc, node, clockwiseToPlanRadians(turn));
    const shown = shownRectangle(node);
    const [w, d, r] = row();
    check(`turned ${turn} more: the CSV gives the size and turn Properties shows`, Math.abs(w! - shown.width / 120) < 0.006 && Math.abs(d! - shown.height / 120) < 0.006 && Math.abs((((shown.facing! - r!) % 360) + 360) % 360) < 1, `${w} ${d} ${r} ${JSON.stringify(shown)}`);
    const sides = [shown.width, shown.height].sort((a, b) => a - b);
    const was = [before.width, before.height].sort((a, b) => a - b);
    check(`turned ${turn} more: it did not grow`, Math.abs(sides[0]! - was[0]!) < 3 && Math.abs(sides[1]! - was[1]!) < 3);
  }
}

console.log(failed ? `${failed} failed` : 'hang-plot-test: all passed');
process.exit(failed ? 1 : 0);
