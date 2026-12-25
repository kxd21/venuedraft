/** The room New plan suggests for a headcount must hold that many people. */
import { ok, equal } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { rectangularRoom } from '../src/format/room.js';
import { seatingCapacity } from '../src/format/seating-plan.js';
import { QUICK_START_SIZES, quickStartPlan, seatsForPickedRoom, suggestQuickStartForGuests } from '../src/format/quick-start.js';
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

for (const layout of [undefined, 'theatre', 'banquet', 'classroom', 'general-session', 'custom'] as const) {
  for (const guests of [1, 18, 21, 60, 96, 100, 120, 121, 200, 300, 301, 500, 665, 1500, 5000]) {
    const pick = suggestQuickStartForGuests(guests, layout);
    ok(pick.seats >= guests && pick.seats <= Math.max(20, guests * 1.6), `${guests} for ${layout ?? 'anything'} get about ${guests} seats (got ${pick.seats})`);
    if (layout === 'banquet') ok(/rounds/.test(pick.kind), `a banquet for ${guests} sits at rounds`);
    if (layout === 'classroom') ok(/classroom/.test(pick.kind), `a classroom for ${guests} sits at classroom tables`);
    if (layout === 'theatre') ok(/theater/.test(pick.kind), `theater for ${guests} is theater`);
    if (pick.fill) {
      const plan = quickStartPlan(pick.fill.style, pick.width);
      const holds = seatingCapacity(plan, rectangularRoom(pick.width * 120, pick.depth * 120));
      ok(holds >= guests, `the room for ${guests} holds them (${holds})`);
    }
  }
}
equal(suggestQuickStartForGuests(300).label, 'General session', '300 people do not get an arena');
equal(suggestQuickStartForGuests(9000).seats, 5000, 'past the most one layout holds, the number on offer is the real one');
equal(suggestQuickStartForGuests(Number.NaN).label, 'Boardroom');


// A room picked by its card seats people the way they said, not the way its card is usually laid out.
{
  const hall = rectangularRoom(60 * 120, 90 * 120);
  const pick = (guests: number, layout?: 'theatre' | 'banquet' | 'custom') => seatsForPickedRoom('bundled:banquet-120', hall, guests, layout);
  equal(pick(200, 'theatre')?.style, 'theatre', '200 for theater in a ballroom sit in rows');
  equal(pick(200, 'theatre')?.seats, 200);
  equal(pick(120, 'banquet'), null, 'the ballroom layout is already a banquet for 120');
  equal(pick(200, 'banquet')?.seats, 200, 'a banquet for 200 is not the banquet for 120');
  equal(pick(200), null, 'nothing said about how people sit: the card decides');
  equal(pick(200, 'custom'), null);
  const small = seatsForPickedRoom('bundled:boardroom-20', rectangularRoom(30 * 120, 18 * 120), 500, 'theatre')!;
  ok(small.short && small.seats < 500, 'and a room too small says what it holds');
}

console.log('quick start: ok');
