/** The room New plan suggests for a headcount must hold that many people. */
import { ok, equal } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { QUICK_START_SIZES, suggestQuickStartForGuests } from '../src/format/quick-start.js';
import { listLayoutKits } from '../src/inventory/layout-kits.js';

const kits = new Map(listLayoutKits('/nonexistent').map((kit) => [kit.id, kit]));

for (const size of QUICK_START_SIZES) {
  const kit = kits.get(size.kitId);
  ok(kit, `${size.kitId} is bundled`);
  equal(size.seats, kit.chairs, `${size.label} says how many chairs its layout places`);
  const file = join('tools/fixtures', `${size.kitId.replace('bundled:', '')}-layout-recipe.json`);
  const room = (JSON.parse(readFileSync(file, 'utf8')) as { room: { widthFt: number; depthFt: number } }).room;
  ok(Math.abs(room.widthFt - size.width) < 1 && Math.abs(room.depthFt - size.depth) < 1, `${size.label} uses the room its layout was drawn for`);
}

for (const guests of [1, 18, 19, 60, 96, 100, 120, 121, 300, 301, 664, 665, 2234]) {
  const pick = suggestQuickStartForGuests(guests);
  ok(pick.seats >= guests, `${guests} people get at least ${guests} seats (got ${pick.seats})`);
}
equal(suggestQuickStartForGuests(300).label, 'General session', '300 people do not get an arena');
const huge = suggestQuickStartForGuests(5000);
ok((huge.width * huge.depth) / 5000 > 12, '5,000 people get floor to stand on');
equal(suggestQuickStartForGuests(Number.NaN).label, 'Boardroom');

console.log('quick start: ok');
