/** Stage sets: `npx tsx tools/stage-sets-test.ts` */
import { cleanSets, isInSet, itemsToBring, neverTogether, setNames } from '../src/format/sets.js';
import { spatialCheck, type SpatialItem } from '../src/format/load-check.js';
import { createBlankPlan } from '../src/format/blank.js';
import { loadBuffer } from '../src/format/index.js';
import { createCompanion, parseCompanion } from '../src/format/companion.js';

let passed = 0;
let total = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  total++;
  if (ok) passed++;
  else console.log(`  FAIL  ${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}

check('names are tidied', JSON.stringify(cleanSets([' Panel ', 'panel', '', 4, 'Key  note'])) === '["Panel","Key note"]', cleanSets([' Panel ', 'panel', '', 4, 'Key  note']));
check('no sets means always there', isInSet({}, 'Panel') && isInSet({ sets: ['panel'] }, 'Panel') && !isInSet({ sets: ['Keynote'] }, 'Panel'));
check('never together only when no set has both', neverTogether({ sets: ['A'] }, { sets: ['B'] }) && !neverTogether({ sets: ['A', 'B'] }, { sets: ['b'] }) && !neverTogether({}, { sets: ['A'] }));

{
  const table = (sets?: string[]) => ({ name: 'Water Table', sets });
  const chair = (sets?: string[]) => ({ name: 'Chair', sets });
  const items = [table(['Panel']), table(['Panel']), table(['Keynote']), table(['Keynote']), chair(), chair(['Panel']), chair(['Panel']), chair(['Keynote'])];
  const bring = itemsToBring(items);
  check('two tables drawn in two spots are two tables', bring.filter((i) => i.name === 'Water Table').length === 2, bring);
  check('one chair always there plus the two the panel needs', bring.filter((i) => i.name === 'Chair').length === 3, bring);
  check('sets listed in order', setNames(items).join() === 'Panel,Keynote');
  check('a plan without sets is left as it is', itemsToBring([chair(), chair()]).length === 2);
}
{
  const at = (id: number, sets?: string[]): SpatialItem => ({ id, name: `Case ${id}`, minX: 0, minY: 0, maxX: 240, maxY: 240, bottom: 0, top: 360, sets }) as SpatialItem;
  check('one spot, two sets: no clash', spatialCheck([at(1, ['A']), at(2, ['B'])]).conflicts.length === 0);
  check('one spot, same set: a clash', spatialCheck([at(1, ['A']), at(2, ['A', 'B'])]).conflicts.length === 1);
  check('one spot, one always there: a clash', spatialCheck([at(1), at(2, ['B'])]).conflicts.length === 1);
}
{
  const companion = createCompanion(loadBuffer(createBlankPlan().file!).document, 'imperial');
  companion.overrides = [{ key: 'k', sets: ['Panel'] }];
  const back = parseCompanion(JSON.parse(JSON.stringify(companion)));
  check('sets are saved with the plan', JSON.stringify(back) .includes('"sets":["Panel"]'), back);
}

console.log(`${passed}/${total} checks passed`);
if (passed !== total) process.exit(1);
