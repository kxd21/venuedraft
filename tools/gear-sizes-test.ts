/** Gear reads its real size, stands where it stands, and is found by its size. */
import { readFileSync } from 'node:fs';
import { createBlankPlan } from '../src/format/blank.js';
import { inferSpec } from '../src/format/definition.js';
import { indexDocument, orientedExtent } from '../src/format/edit.js';
import { loadBuffer } from '../src/format/index.js';
import { suggestLayer } from '../src/format/layers.js';
import { parseDimensions, placeFromLibrary } from '../src/format/place.js';
import { gearMatches } from '../src/inventory/gear-search.js';
import { flattenInsertLeaves, matchInsertItem } from '../src/inventory/insert-catalog.js';

const LIB = new URL('../resources/starter-inventory/', import.meta.url);
const items: any[] = JSON.parse(readFileSync(new URL('inventory.json', LIB), 'utf8')).items;
let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, detail = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : ` (${detail})`}`);
};

// Every library item that was drawn with curves reads the size it is drawn at.
{
  const plan: any = createBlankPlan({ room: { width: 9600, depth: 7200 } } as any);
  const bar = items.find((i) => /leko bar/i.test(i.name) && i.symbolPath && i.width);
  ok('the library has a Leko bar', !!bar);
  const doc = loadBuffer(plan.file, 'x.rv4').document;
  const lib = loadBuffer(readFileSync(new URL(bar.symbolPath, LIB)), bar.symbolPath).document;
  const placed: any = placeFromLibrary(doc, lib, bar.symbolName ?? bar.name, 1000, 500);
  const size = orientedExtent(indexDocument(doc).byId.get(placed.created[0])!);
  ok('and it measures as drawn, not by its curves\' control points',
    !!size && Math.abs(size.width - bar.width) < bar.width * 0.05,
    `${size?.width} vs ${bar.width}`);
}

const light = inferSpec("12in Box Truss Light Tree 14'");
ok('a light tree stands on the floor', !light.elevation, String(light.elevation));
ok('and is as tall as its name says', light.height === 14 * 120, String(light.height));
ok('a truss still hangs', (inferSpec("12in Box Truss 10'").elevation ?? 0) > 0);

const chair = parseDimensions('Chair 20.5W X 23.23D');
ok('Room Viewer chair sizes are inches', Math.abs(chair.width - 205) <= 1 && Math.abs(chair.height - 232.3) <= 1, JSON.stringify(chair));
ok('a Leko bar is lighting, not a drinks bar', suggestLayer('Leko Bar 10ft') === 'lighting', suggestLayer('Leko Bar 10ft'));

for (const leaf of flattenInsertLeaves().filter((l) => /^tripod/i.test(l.label))) {
  const hit = matchInsertItem(leaf, items as any);
  ok(`Insert > ${leaf.label} finds a tripod screen seen from above`,
    !!hit && /tripod|screen/i.test(hit.name) && !/\b(front|side|rear) view\b/i.test(hit.name), hit?.name ?? 'nothing');
}

const screen = { name: "Fastfold Screen 9' x 16'", category: 'video' };
for (const q of ['9x16', 'screen 9x16', "9' x 16'", '9 x 16', '9ft x 16ft', 'fastfold', 'video'])
  ok(`"${q}" finds a 9' x 16' screen`, gearMatches(q, screen));
ok('"9x12" does not', !gearMatches('9x12', screen));
ok('"8 table" does not take the 8 in 18', gearMatches("8' table", { name: `8' x 30"`, category: 'Tables' }) && !gearMatches("8' table", { name: `6' x 18"`, category: 'Tables' }));

console.log(`\n${pass}/${pass + fail} checks passed`);
if (fail) process.exit(1);
