/**
 * 3D clashes and load ratings for the AI's check_space (src/format/load-check.ts).
 *
 *   npx tsx tools/load-check-test.ts
 */
import { SpecLibrary } from '../src/format/definition.js';
import { kindOf, publishedWeightLb, ratingFor, spaceWarnings, spatialCheck, trussCapacity, weightOf, type SpatialItem } from '../src/format/load-check.js';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
};

const FT = 120;
let next = 1;
const box = (name: string, category: SpatialItem['category'], x: number, y: number, w: number, d: number, bottom: number, top: number, weightLb?: number): SpatialItem => ({
  id: next++,
  name,
  category,
  minX: x * FT,
  minY: y * FT,
  maxX: (x + w) * FT,
  maxY: (y + d) * FT,
  bottom: bottom * FT,
  top: top * FT,
  weightLb,
});

// A stage with a speaker sunk into it, and a podium standing on it.
const stage = box('Stage 8x4', 'riser', 0, 0, 8, 4, 0, 2);
const sunk = box('Speaker', 'speaker', 1, 1, 1.5, 1.5, 1, 4);
const podium = box('Podium', 'podium', 5, 1, 2, 2, 2, 6);
let report = spatialCheck([stage, sunk, podium]);
check('a speaker inside a deck is a clash', report.conflicts.some((c) => [c.a, c.b].includes(sunk.id) && c.hint.includes('2 ft')), report.conflicts);
check('a podium on the deck is not a clash', !report.conflicts.some((c) => [c.a, c.b].includes(podium.id)));
const sunkWarning = spaceWarnings(report, 50, [stage, sunk, podium]).find((w) => w.ids.includes(sunk.id));
check('the sunk speaker offers Set on top at the deck height', sunkWarning?.fix?.heightUnits === 2 * FT && sunkWarning.fix.ids[0] === sunk.id && sunkWarning.x != null, sunkWarning);
// Drawn on the stage with no height of its own: it stands on the deck, like the 3D view shows it.
const floorPodium = box('Podium/Lectern', 'podium', 3, 1, 2, 2, 0, 4);
const backdrop = box("Pipe and Drape - 12 '", 'drape', -2, 3.5, 12, 1, 0, 8);
report = spatialCheck([stage, floorPodium, backdrop]);
check('a podium drawn on the stage is not a clash', report.conflicts.length === 0, report.conflicts);
check('the stage carries it', report.loads.find((l) => l.id === stage.id)?.carries.some((c) => c.id === floorPodium.id) === true);
// Room Viewer's stock chair, named by its size, tucks under a table like any chair.
check('Standard 18"x18" is a chair', kindOf('Standard 18"x18"', 'not-drawn') === 'chair' && kindOf("Stage 24' x 12' x 24\"", 'not-drawn') === 'riser');
report = spatialCheck([stage, sunk, podium]);
const deckLoad = report.loads.find((l) => l.id === stage.id);
check('the deck carries the podium against 150 lb/sq ft', deckLoad?.ratedLb === 4800 && deckLoad.status === 'ok', deckLoad);

// Three line-array boxes on one Genie lift: over 650 lb.
const lift = box('Genie Lift', 'lift', 20, 20, 7, 4, 0, 20);
const boxes = [0, 1, 2].map((i) => box('Kiva II', 'speaker', 21 + i * 2, 21, 2, 1.5, 0, 1, 250));
report = spatialCheck([lift, ...boxes]);
const liftLoad = report.loads.find((l) => l.id === lift.id);
check('gear over a lift rides it', liftLoad?.carries.length === 3, liftLoad);
check('750 lb on a Genie lift is over its 650 lb', liftLoad?.status === 'over' && liftLoad.loadLb === 750, liftLoad);
check('riding a lift is not a clash', report.conflicts.length === 0, report.conflicts);

// A projector set on a drape upright.
const upright = box('Drape Upright', 'drape-upright', 40, 0, 1.5, 1.5, 0, 8);
const projector = box('Projector', 'projector', 40, 0, 1.5, 1.5, 8, 9);
report = spatialCheck([upright, projector]);
check('drape is not rated for a projector', report.loads[0]?.status === 'not-rated-for-this', report.loads);
check('the projector weight is estimated when unknown', weightOf(projector).estimated && weightOf(projector).weightLb === 60);

// Chairs at a table, and a projector flown over seating.
const table = box('Round 72"', 'table-round', 60, 0, 6, 6, 0, 2.5);
const chair = box('Banquet Chair', 'chair', 59.5, 2, 1.5, 1.5, 0, 3);
const flown = box('Projector', 'projector', 60, 0, 1.5, 1.5, 14, 15);
report = spatialCheck([table, chair, flown]);
check('chairs tucked under a table are not a clash', report.conflicts.length === 0, report.conflicts);

// Two speakers in the same spot clash; focus limits the report.
const s1 = box('Speaker A', 'speaker', 80, 0, 2, 2, 0, 4);
const s2 = box('Speaker B', 'speaker', 81, 0, 2, 2, 0, 4);
const far = box('Speaker C', 'speaker', 90, 0, 2, 2, 0, 4);
const s3 = box('Speaker D', 'speaker', 90.5, 0, 2, 2, 0, 4);
check('two speakers in one place clash', spatialCheck([s1, s2]).conflicts.length === 1);
check('ids limit the report to those items', spatialCheck([s1, s2, far, s3], new Set([s1.id])).conflicts.length === 1);

// Named models get their maker's rating.
check('an SLA-10 carries 1,000 lb', ratingFor('Genie SLA-10', 'lift')?.ratedLb === 1000);
check('a Sumner 2020 carries 800 lb', ratingFor('Sumner 2020 Lift', 'lift')?.ratedLb === 800);
check('a GS-1930 scissor lift carries 500 lb', ratingFor('Genie GS-1930', 'lift')?.ratedLb === 500);
check('a tripod screen is not a stand', ratingFor("Tripod 6'x6'", 'screen')?.notASupport === true);
check('F34 at 40 ft allows 1,326 lb', trussCapacity('Global Truss F34 12"', 39)?.udlLb === 1326);
check('20.5 in box at 30 ft allows 3,715 lb', trussCapacity('Box Truss 20.5" 10\'', 30)?.udlLb === 3715);
check('past the table there is no figure', trussCapacity('Global Truss F34 12"', 60).udlLb === undefined);

// Four 10 ft sections make one 40 ft run; 1,600 lb of lights on it is over 1,326 lb.
const run = [0, 1, 2, 3].map((i) => box('Global Truss F34 12" 10\'', 'truss', 100 + i * 10, 50, 10, 1, 20, 21));
const lights = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => box('Moving head', 'moving-light', 101 + i * 5, 50, 1, 1, 18, 20, 200));
report = spatialCheck([...run, ...lights]);
const runLoad = report.loads.find((l) => l.name.includes('run of 4'));
check('touching truss sections are one run with one span', !!runLoad && runLoad.ratedLb === 1326, report.loads);
check('1,600 lb hung on a 40 ft F34 run is over', runLoad?.status === 'over', runLoad);

// That run on two lifts: each lift carries half the run and its lights.
const liftL = box('Genie SLA-25', 'lift', 99, 49, 3, 3, 0, 20);
const liftR = box('Genie SLA-25', 'lift', 138, 49, 3, 3, 0, 20);
report = spatialCheck([...run, ...lights, liftL, liftR]);
const left = report.loads.find((l) => l.id === liftL.id);
check('a lift under a truss run carries its share of the lights', !!left && left.loadLb > 800 && left.status === 'over', left);

// A 75 ft run is past the F34 table: the check says how many hoists it needs, and hoists on it are the spans.
{
  const long = Array.from({ length: 15 }, (_, i) => box('12" Box Truss 5 ft', 'truss', 400 + i * 5, 50, 5, 1, 20, 21));
  const gear = Array.from({ length: 15 }, (_, i) => box('Moving head', 'moving-light', 402 + i * 5, 50, 1, 1, 18, 20, 74));
  const bare = spatialCheck([...long, ...gear]).loads.find((l) => l.name.includes('run of 15'));
  check('a long run says how many hoists would carry it', bare?.status === 'check-chart' && /3 chain hoists, evenly spaced about 38 ft/.test(bare.note), bare?.note);
  const hoist = (x: number, name = 'Chain Hoist 1 Ton') => box(name, 'not-drawn', x - 0.5, 50, 1, 0.8, 21, 22.5, 110);
  const hung = [hoist(402), hoist(437.5), hoist(473)];
  const held = spatialCheck([...long, ...gear, ...hung]);
  const bay = held.loads.find((l) => l.name.includes('run of 15'));
  check('three hoists carry it', bay?.status === 'ok' && /3 picks/.test(bay.note), bay);
  check('a hoist hooked in the truss is not a clash', held.conflicts.length === 0, held.conflicts);
  const lifts = hung.map((h) => held.loads.find((l) => l.id === h.id));
  check('each hoist lifts its share, the middle one most', lifts.every((l) => l?.status === 'ok') && lifts[1]!.loadLb > lifts[0]!.loadLb, lifts);
  check('the shares add up to the run', lifts[0]!.loadLb + lifts[1]!.loadLb / 1.25 + lifts[2]!.loadLb > 15 * 74 + 15 * 21 - 5, lifts.map((l) => l?.loadLb));
  const weak = [hoist(402, 'Chain Hoist 1/4 Ton'), hoist(437.5, 'Chain Hoist 1/4 Ton'), hoist(473, 'Chain Hoist 1/4 Ton')];
  check('a quarter-ton hoist in the middle is over', spatialCheck([...long, ...gear, ...weak]).loads.find((l) => l.id === weak[1]!.id)?.status === 'over');
}

// Makers' weights: JTE GP 20.5 88 lb / 10 ft, Global Truss F34 12.5 kg / 2 m, Da-Lite Fast-Fold 16:9.
{
  // Right under the joint, a light touches both sections: its weight counts once.
  const joint = [0, 1].map((i) => box('Global Truss F34 12" 10\'', 'truss', 300 + i * 10, 50, 10, 1, 20, 21));
  const light = box('Moving Light', 'moving-light', 309.5, 50, 1, 1, 18, 20, 40);
  const held = spatialCheck([...joint, light]).loads.find((l) => l.carries.some((c) => c.id === light.id));
  check('a light under a truss joint is weighed once', held?.carries.length === 1 && held.loadLb === 40, held);
}
const w20 = weightOf(box('20.5" Box Truss 10 ft', 'truss', 0, 0, 10, 2, 0, 2));
check('a 10 ft 20.5" box truss weighs 88 lb from the sheet', w20.weightLb === 88 && !w20.estimated, w20);
check('a 10 ft 12" box truss weighs 42 lb', publishedWeightLb(box('12" Box Truss 10 ft', 'truss', 0, 0, 10, 1, 0, 1)) === 42);
check('a 10 ft 12" circle truss is weighed by its arc', publishedWeightLb(box('12" Circle Truss 10 ft Full Circle', 'truss', 0, 0, 10, 10, 0, 1)) === 132);
check('a 7\'8" x 13\'8" Fast-Fold kit weighs 94 lb', publishedWeightLb(box('Fastfold 16:9 7\'8" x 13\'8"', 'screen', 0, 0, 14, 1, 0, 9)) === 94);
check('a plain truss name keeps the typical estimate', weightOf(box('Truss 10\'', 'truss', 0, 0, 10, 1, 0, 1)).estimated);

// Packed banquet chairs and a hang of one speaker model are meant to touch.
report = spatialCheck([box('Chair', 'chair', 0, 0, 1.7, 1.9, 0, 3), box('Chair', 'chair', 1.5, 0, 1.7, 1.9, 0, 3)]);
check('banquet chairs that tuck together are not a clash', report.conflicts.length === 0, report.conflicts);
report = spatialCheck([box('L-Acoustics K2', 'speaker', 0, 0, 4.4, 1.7, 10, 12), box('L-Acoustics K2', 'speaker', 0, 0, 4.4, 1.7, 11, 13)]);
check('boxes of one line array are not a clash', report.conflicts.length === 0, report.conflicts);

report = spatialCheck([box("SL LED Wing 13.1' W x 14.8' H", undefined, 0, 0, 1.2, 1.7, 3, 17.8), box("SL LED Wing 13.1' W x 14.8' H", undefined, 1, 0, 1.2, 1.7, 3, 17.8), box("SL LED Wall 27.9' W x 14.8' H", undefined, 2, 0, 27.9, 0.5, 3, 17.8)]);
check('the columns of a curved LED wall, and a wing meeting a flat wall, are not a clash', report.conflicts.length === 0, report.conflicts);
report = spatialCheck([box("White Carpet (12' X 32')", undefined, 0, 0, 32, 12, 2, 2.1), box('Barstool', 'chair', 5, 5, 1.5, 1.5, 2, 5)]);
check('gear standing on carpet is not a clash', report.conflicts.length === 0, report.conflicts);

// One stairs item with steps at both ends of a deck.
{
  const deck = box("Stage 32' x 14' x 24\"", 'riser', 3, 0, 32, 14, 0, 2);
  const steps = box("Stairs · Stage 32' x 14' x 24\"", 'stairs', 0, 5, 38, 4, 0, 2);
  const podium = box('Podium/Lectern', 'podium', 28, 6, 2, 2, 0, 3.8);
  const beside = box('Podium/Lectern', 'podium', 0.5, 6, 2, 2, 0, 3.8);
  check('a podium on the deck is not in the steps at its ends', spatialCheck([deck, steps, podium]).conflicts.length === 0, spatialCheck([deck, steps, podium]).conflicts);
  check('a podium on the steps still clashes', spatialCheck([deck, steps, beside]).conflicts.length === 1);
}

// A drape wing at 45 degrees: its axis box covers a light standing clear of it.
{
  const wing = box("White Drape 30'H x 10'W", 'drape', 0, 0, 7.1, 7.1, 0, 30);
  const r = 3.55 * FT;
  const h = 0.25 * FT;
  wing.corners = [
    { x: r - 5 * FT, y: r - 5 * FT - h }, { x: r + 5 * FT, y: r + 5 * FT - h }, { x: r + 5 * FT, y: r + 5 * FT + h }, { x: r - 5 * FT, y: r - 5 * FT + h },
  ].map((p) => ({ x: p.x - h, y: p.y + h }));
  const clear = box('Chauvet Maverick MK3 Wash', 'moving-light', 5, 0.5, 1.5, 1.5, 0, 2);
  check('a light beside a turned drape wing is not a clash', spatialCheck([wing, clear]).conflicts.length === 0, spatialCheck([wing, clear]).conflicts);
  const on = box('Chauvet Maverick MK3 Wash', 'moving-light', 2.8, 2.8, 1.5, 1.5, 0, 2);
  check('a light on the turned drape line still clashes', spatialCheck([wing, on]).conflicts.length === 1);
}

{
  // An LED wing across three decks: each takes its part, not the whole wall.
  const decks = [0, 4, 8].map((x) => box('White Riser 4\' x 2\' x 36"', 'riser', x, 0, 4, 2, 0, 3));
  const wall = box('LED Wing', 'screen', 0, 0.5, 12, 1, 3, 17, 1200);
  const shared = spatialCheck([...decks, wall]);
  check('a wall across three decks loads each with a third', decks.every((d) => Math.abs((shared.loads.find((l) => l.id === d.id)?.loadLb ?? 0) - 400) < 5), shared.loads);

  // A desk across the joint of two decks, a laptop on it over a pushed-in chair.
  const joint = [box("Riser 16' x 6'", 'riser', 0, 10, 16, 6, 0, 1), box("Riser 6' x 8'", 'riser', 10, 16, 6, 8, 0, 1)];
  const desk = box('6\' x 30"', 'table-rect', 11, 15.8, 2.5, 6, 1, 3.5, 40);
  const chair = box('Banquet Chair', 'chair', 13, 18, 1.5, 1.5, 1, 4, 12);
  const laptop = box('Laptop', 'not-drawn', 12.4, 18.2, 1.2, 1, 3.5, 4.2, 5);
  const seated = spatialCheck([...joint, desk, chair, laptop]);
  check('a desk across a deck joint is not a clash', !seated.conflicts.some((c) => [c.a, c.b].includes(desk.id) && !([c.a, c.b].includes(chair.id))), seated.conflicts);
  check('a laptop on a desk is not on the chair under it', !seated.loads.some((l) => l.id === chair.id), seated.loads);

  const post = box('Stanchion', 'not-drawn', 0, 40, 1, 1, 0, 3);
  const rope = box('Stanchion Rope (R)', 'not-drawn', 0.5, 40.4, 3, 0.2, 0, 3);
  check('a rope on its post is not a clash', spatialCheck([post, rope]).conflicts.length === 0);
}

const kiva = new SpecLibrary([]).resolve('L-Acoustics Kiva II');
check('modern gear brings its real height and weight (Kiva II 6.6 in, 30.9 lb)', kiva.height === 66.1 && kiva.weightLb === 30.9 && !kiva.inferred, kiva);

check('a 12" box corner block weighs 12.3 lb (F34 corner box)', publishedWeightLb(box('12" Box Truss Corner Block 2-Way Corner', 'truss', 0, 0, 1, 1, 0, 1)) === 12.3);
check('a 20.5" corner block weighs 35 lb', publishedWeightLb(box('20.5" Box Truss Corner Block 6-Way Block', 'truss', 0, 0, 2, 2, 0, 2)) === 35);
check('a 16 x 14\'6" velour panel weighs about 17 lb', publishedWeightLb(box('Velour Drape 16\'H x 14\'6"W', 'drape', 0, 0, 14.5, 0.2, 0, 16)) === 17.2);

check('a 9 x 16 Heavy Duty Fast-Fold weighs 178 lb', publishedWeightLb(box("Fastfold 16:9 9' x 16'", 'screen', 0, 0, 17, 1, 0, 10)) === 178);
check('a 20.5" truss tower on a 36" base weighs 166 lb', publishedWeightLb(box('20.5" Box Truss Tower with 36" Base', 'truss', 0, 0, 3, 3, 0, 8)) === 166);
check('a 14 ft 12" light tree on its base weighs 155 lb', publishedWeightLb(box('12" Box Truss Light Tree 14\'', 'light-tree', 0, 0, 3, 3, 0, 14)) === 155);
check('a 36" truss base plate weighs 96 lb', publishedWeightLb(box('36" Truss Base Plate', 'truss-base', 0, 0, 3, 3, 0, 0.1)) === 96);
check('a Freedom Flex H4 IP weighs 8.8 lb', publishedWeightLb(box('Chauvet Freedom Flex H4 IP', 'par-light', 0, 0, 1, 1, 0, 1)) === 8.8);

// Bentley Cesium: the truss lights end where the taller center wall begins.
const wallTruss = box('12" Box Truss 5 ft', 'truss', 100, 0, 5, 1, 20, 21);
const hungLight = box('Martin MAC Aura PXL', 'moving-light', 102, 0, 1, 1, 18.31, 20);
const ledWall = box("Center LED Wall 29.5' W x 16.4' H", 'screen', 95, 0, 20, 0.5, 2, 18.4);
report = spatialCheck([wallTruss, hungLight, ledWall]);
check('a light hung on truss does not load the LED wall under it', !report.loads.some((l) => l.id === ledWall.id) && report.loads.some((l) => l.id === wallTruss.id && l.carries[0]?.how === 'hangs-from'), report.loads);

// Bentley: steps at both ends are one item, and the chairs between them are clear of it.
{
  const flights = {
    ...box("Stairs · Stage 32' x 12'", 'stairs', 0, 0, 38, 4, 0, 2),
    parts: [
      { minX: 0, minY: 0, maxX: 360, maxY: 480 },
      { minX: 35 * 120, minY: 0, maxX: 38 * 120, maxY: 480 },
    ],
  };
  const stool = box('Barstool', 'chair', 18, 1, 2, 2, 0, 3.8);
  const onSteps = box('Barstool', 'chair', 0.5, 1, 2, 2, 0, 3.8);
  check('a stool between the two flights is clear', spatialCheck([flights, stool]).conflicts.length === 0);
  check('a stool on a flight is still a clash', spatialCheck([flights, onSteps]).conflicts.length === 1);
  const sub = box('L-Acoustics SB15m', 'subwoofer', 0, 10, 2, 2, 0, 1.4);
  const fill = box('QSC K8.2 Front Fill on Sub Pole', 'speaker', 0.5, 10.5, 1, 1, 0, 4);
  const loose = box('QSC K8.2', 'speaker', 0.5, 10.5, 1, 1, 0, 4);
  check('a speaker on its sub pole is not a clash', spatialCheck([sub, fill]).conflicts.length === 0);
  check('a speaker standing in a sub is', spatialCheck([sub, loose]).conflicts.length === 1);
}

console.log(`\nload check: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
