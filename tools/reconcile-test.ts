/**
 * Checks the gear-vs-plan comparison.
 *
 *   npx tsx tools/reconcile-test.ts
 *
 * Synthetic fixtures modelled on a real LEMG pull sheet (a Kiva II package
 * flown as two hangs of eight, white valances on perimeter pipe, sub-rented
 * movers) run every time. A real job is checked too when its files are on
 * this machine.
 */
import { existsSync, readFileSync } from 'node:fs';
import { importGearPdf } from '../src/gear/import-pdf.js';
import { loadBuffer } from '../src/format/index.js';
import { buildScene, type Scene } from '../src/format/scene.js';
import { compactReconcile, ledTiles, reconcile, type ReconcileReport } from '../src/gear/reconcile.js';
import { compareNames, pipeLength, unitsPerItem, valanceDrop } from '../src/gear/match.js';
import type { GearItem, GearList } from '../src/gear/model.js';

const checks: Array<[string, boolean, unknown?]> = [];
const check = (n: string, ok: boolean, d?: unknown) => checks.push([n, ok, d]);

let nextId = 0;
const item = (quantity: number, description: string, children: GearItem[] = [], note?: boolean): GearItem => ({
  id: `i${++nextId}`,
  quantity,
  description,
  children,
  note,
});

/** A pull sheet shaped like the real one: packages with pieces, S-QTY rows already summed. */
const pull: GearList = {
  id: 'l1',
  revision: 1,
  title: 'General Session',
  departments: [
    {
      id: 'd1',
      name: 'Audio',
      items: [
        item(4, 'L-Acoustics KIVA II Package', [
          item(0, 'Each package contains (4) Kiva II speakers'),
          item(16, 'L-Acoustics Kiva II Passive Speaker'),
          item(4, 'KIVA II - NL4 Barrel'),
          item(8, 'L-Acoustics Kiet II'),
          item(4, 'Kiva II Case'),
        ]),
        item(2, 'L-Acoustics SB15M Package', [item(4, 'L-Acoustics SB15M Subwoofer'), item(2, 'SB15M Case')]),
        item(1, 'Yamaha QL5 Package', [item(1, 'QL5 Case'), item(1, 'Yamaha QL5 Digital Mixer'), item(1, 'IEC')]),
        item(17, "XLR - 50'"),
        item(4, "NL4 - 100'"),
      ],
    },
    {
      id: 'd2',
      name: 'Lighting',
      items: [
        item(8, 'Mac Aura PXL Wash Light', [item(0, 'Up-stage Wash')]),
        item(7, 'Chauvet Professional Maverick MK3 Wash'),
        item(1, 'DMX 5-Pin Package - Small', [item(10, "DMX 5-Pin - 100'"), item(20, "DMX 5-Pin - 25'")]),
      ],
    },
    {
      id: 'd3',
      name: 'Drape',
      items: [
        item(20, "White Drape w/Pocket - 30'H x 10'W"),
        item(11, "White Valence Tie On 3'H x 10'W"),
        item(11, "White Valence Tie On 1'H x 10'W"),
        item(22, "Crossbar - 7'-12'"),
        item(24, "Triple Upright - 10'- 25' - Black w/Castle Top"),
        item(24, 'Base Pin - 12"'),
      ],
    },
    { id: 'd4', name: 'OVERPACK - Warehouse', items: [item(2, '65" Samsung Standard TV'), item(1, '3/8" Shackle')] },
  ],
};

const scene = (inventory: Scene['inventory']): Scene =>
  ({ primitives: [], extent: null, roomExtent: null, counts: {}, inventory, title: 'Synthetic plan' }) as Scene;

const house: Scene['inventory'] = [
  { name: 'Banquet Chair', count: 300, category: 'chair' },
  { name: '60" Round', count: 30, category: 'table' },
  { name: 'Door', count: 4 },
  { name: 'Label', count: 3 },
];

const row = (report: ReconcileReport, pattern: RegExp) => report.rows.find((r) => pattern.test(r.name));
const consistent = (report: ReconcileReport) =>
  report.rows.every((r) =>
    r.status === 'match'
      ? r.listed === r.drawn
      : r.status === 'missing-on-plan'
        ? r.drawn === 0
        : r.status === 'missing-on-list'
          ? r.listed === 0
          : r.listed !== r.drawn,
  );

function names() {
  check('"array x4" is four units', unitsPerItem('Kiva II array x4') === 4);
  check('"x8" is eight units', unitsPerItem('Kiva II x8') === 8);
  check('"(8) boxes" is eight units', unitsPerItem('Kiva II (8) boxes') === 8);
  check('"8-box hang" is eight units', unitsPerItem('Kiva II 8-box hang') === 8);
  check('a size is not a multiplier', unitsPerItem("Screen 10' x 8'") === 1 && unitsPerItem('Stage 4 x 8') === 1);
  check('Kiva II passive speaker is a Kiva II array', compareNames('L-Acoustics KIVA II Passive Speaker', 'Kiva II array x8').score > 0);
  check(
    'brand words are optional',
    compareNames('Chauvet Professional Maverick MK3 Wash', 'Maverick MK3 Wash').score > 0 &&
      compareNames('Mac Aura PXL Wash Light', 'MAC Aura PXL').score > 0,
  );
  check('a wash is not a spot', compareNames('Chauvet Professional Maverick MK3 Wash', 'Maverick MK3 Spot').score === 0);
  check('a case is not the speaker', compareNames('Kiva II Case', 'Kiva II array x8').score === 0);
  check('a 30\' drape is not an 8\' drape', compareNames("White Drape w/Pocket - 30'H x 10'W", "Drape 8'").score === 0);
  check('a 30\' drape is a 30\' drape', compareNames("White Drape w/Pocket - 30'H x 10'W", "Drape 30'").score > 0);
  check('a mark left off still matches when the size agrees', compareNames('Chroma Q Color Force 72', 'Chroma-Q Color Force II 72').score > 0);
  check('a Color Force 48 is not a 72', compareNames('Chroma Q Color Force 48', 'Chroma-Q Color Force II 72').score === 0);
  check('a plain Kiva is not a Kiva II', compareNames('L-Acoustics Kiva', 'Kiva II array x8').score === 0);
  check('SolaSpot Frame 1500 is a SolaFrame 1500', compareNames('SolaSpot Frame 1500 Fixture', 'High End Systems SolaFrame 1500').score > 0);
  check('a SolaFrame case is not the light', compareNames('SolaFrame 1500 Case', 'High End Systems SolaFrame 1500').score === 0);
  check('a monitor is a monitor whoever makes it', compareNames('27" Dell Computer Monitor', '27" Monitor').score > 0);
  check('a display on a stand is the TV', compareNames('65" Samsung Standard TV', '65" Display on Floor Stand').score > 0);
  check('a 55" DSM is a down stage monitor', compareNames('55" Down Stage Monitor Package', '55" DSM on Floor Stand').score > 0);
  check('a 27" monitor is not a 65" TV', compareNames('65" Samsung Standard TV', '27" Monitor').score === 0);
  check('a stage deck is a deck', compareNames("Intellistage 4' x 4' Stage Deck", 'IntelliStage 4\' x 4\' Deck 24"').score > 0);
  check('a PTZ with its model left off', compareNames('Data Video 4K PTZ Camera', 'Datavideo PTC-200 PTZ Camera on Pipe Stand').score > 0);
  check('SB15m is not SB18', compareNames('L-Acoustics SB15M Subwoofer', 'SB18 sub').score === 0);
  check('a 12\' ladder is a 12\' A-frame ladder', compareNames("12' Ladder", "12' A-Frame Ladder").score > 0 && compareNames("8' Ladder", "12' A-Frame Ladder").score === 0);
  check('K8.2 matches', compareNames('QSC K8.2 Speaker', 'QSC K8.2').score > 0);
  check('a plain chair is not a director\'s chair', compareNames("Director's Chair", 'Chair').score === 0);
  check('valance drop from the pull sheet', valanceDrop("White Valence Tie On 3'H x 10'W") === 3 && valanceDrop("White Valance Tie On 1'H x 10'W") === 1);
  check(
    'valance drop and length from a plan pipe',
    valanceDrop("Perimeter Pipe 40' White Valance 3'") === 3 &&
      valanceDrop("Perimeter Pipe 40' 1' Valence") === 1 &&
      pipeLength("Perimeter Pipe 40' White Valance 3'") === 40 &&
      pipeLength("Perimeter Pipe 30' White 3' Valance") === 30,
  );
}

function rightShow() {
  const report = reconcile(
    pull,
    scene([
      { name: 'Kiva II array x8', count: 2 },
      { name: 'SB15m', count: 4 },
      { name: 'Yamaha QL5', count: 1 },
      { name: 'MAC Aura PXL', count: 8 },
      { name: 'Maverick MK3 Wash', count: 7 },
      { name: "Drape 30'", count: 20 },
      { name: "Perimeter Pipe 40' White Valance 3'", count: 2 },
      { name: "Perimeter Pipe 30' White Valance 3'", count: 1 },
      { name: "Perimeter Pipe 40' White Valence 1'", count: 2 },
      { name: "Perimeter Pipe 30' White Valance 1'", count: 1 },
      ...house,
    ]),
  );
  const kiva = row(report, /Kiva II Passive/);
  check('Kiva package vs 2 × array x8: match', kiva?.status === 'match' && kiva.listed === 16 && kiva.drawn === 16, kiva);
  check('the reason shows the arithmetic', /2 × Kiva II array x8 = 16/.test(kiva?.reason ?? ''), kiva?.reason);
  check('the matched plan names are kept', kiva?.planNames?.includes('Kiva II array x8') === true, kiva);
  check('the package row is not counted twice', !report.rows.some((r) => /KIVA II Package|SB15M Package/.test(r.name)) && report.packages === 3, report.packages);
  check('cases, barrels and rigging are not rows', !report.rows.some((r) => /Case|Barrel|Kiet/.test(r.name)));
  check('SB15m matches its pieces', row(report, /SB15M Subwoofer/)?.status === 'match');
  check('the QL5 matches the console piece', row(report, /QL5 Digital Mixer/)?.status === 'match');
  check('MK3 and Aura PXL match', row(report, /Maverick MK3 Wash/)?.status === 'match' && row(report, /Aura PXL/)?.status === 'match');
  const v3 = report.rows.find((r) => r.kind === 'valance' && /3'H/.test(r.name));
  const v1 = report.rows.find((r) => r.kind === 'valance' && /1'H/.test(r.name));
  check('3\' valance: 2 × 40\' + 1 × 30\' pipe is 11 panels', v3?.status === 'match' && v3.drawn === 11, v3);
  check('1\' valance with the Valence spelling on the plan', v1?.status === 'match' && v1.drawn === 11, v1);
  check('drape 30\' matches', row(report, /White Drape/)?.status === 'match');
  check('cable is left out', !report.rows.some((r) => /XLR|NL4|DMX/.test(r.name)) && report.ignored >= 4, report.ignored);
  check('drape hardware is left out', !report.rows.some((r) => /Upright|Crossbar|Base Pin/.test(r.name)));
  check('spares are left out', !report.rows.some((r) => /Samsung|Shackle/.test(r.name)));
  check('house chairs, tables, doors and labels are not extra', !report.rows.some((r) => /Chair|Round|Door|Label/.test(r.name)));
  check('they are counted as left out', report.ignoredOnPlan === 337, report.ignoredOnPlan);
  check('nothing is extra or off', report.missingOnList === 0 && report.countMismatch === 0 && report.missingOnPlan === 0, report.rows.filter((r) => r.status !== 'match'));
  check('rows are consistent', consistent(report));
  const compact = compactReconcile(report);
  check('compact says it agrees', compact.problems.length === 0 && /agrees/.test(compact.verdict), compact.verdict);
}

function wrongShow() {
  const report = reconcile(
    pull,
    scene([
      { name: 'Kiva II array x4', count: 4 },
      { name: 'Kiva II delay array x2', count: 2 },
      { name: 'SB15m', count: 4 },
      { name: 'MAC Aura PXL', count: 8 },
      { name: 'Maverick MK3 Spot', count: 7 },
      { name: "Drape 30'", count: 20 },
      { name: "Perimeter Pipe 40' White Valance 3'", count: 1 },
      { name: 'Projector 20K', count: 2 },
      ...house,
    ]),
  );
  const kiva = row(report, /Kiva II Passive/);
  check(
    '4 × array x4 + 2 delay hangs of 2: 4 more than the pull sheet',
    kiva?.status === 'count' && kiva.drawn === 20 && /4 more on the plan/.test(kiva.reason ?? ''),
    kiva,
  );
  const v3 = report.rows.find((r) => r.kind === 'valance' && /3'H/.test(r.name));
  const v1 = report.rows.find((r) => r.kind === 'valance' && /1'H/.test(r.name));
  check('3\' valance short: one 40\' pipe is 4 of 11', v3?.status === 'count' && v3.drawn === 4 && /7 short/.test(v3.reason ?? ''), v3);
  check('1\' valance missing on the plan', v1?.status === 'missing-on-plan' && /no plan pipe carries/.test(v1.reason ?? ''), v1);
  check('a spot drawn for a wash: wash missing, spot extra', row(report, /Maverick MK3 Wash/)?.status === 'missing-on-plan' && row(report, /Maverick MK3 Spot/)?.status === 'missing-on-list');
  check('a projector with no row is extra on the plan', row(report, /Projector/)?.status === 'missing-on-list');
  check('the QL5 not drawn is missing', row(report, /QL5 Digital Mixer/)?.status === 'missing-on-plan');
  check('problems sort above matches', report.rows[0].status !== 'match' && report.rows.at(-1)?.status === 'match');
  check('rows are consistent', consistent(report));
  const compact = compactReconcile(report);
  check('compact lists problems first, each with a reason', compact.problems.length > 0 && compact.problems.every((p) => p.reason), compact.problems);
  check('compact puts extra-on-plan first', compact.problems[0].status === 'missing-on-list', compact.problems[0]);

  // The real mistake: four hangs drawn as plain "Kiva II", no box count.
  const bare = reconcile(pull, scene([{ name: 'Kiva II', count: 4 }]));
  const short = row(bare, /Kiva II Passive/);
  check('4 plain Kiva II for 16 boxes is 12 short', short?.status === 'count' && short.drawn === 4 && /12 short/.test(short.reason ?? ''), short);

  // A dressed pipe with no length in its name is counted by its drawn length.
  const drawnLength = reconcile(pull, scene([{ name: 'Perimeter Pipe White Valance 3\'', count: 2, widthsFt: [40, 30] }]));
  const byWidth = drawnLength.rows.find((r) => r.kind === 'valance' && /3'H/.test(r.name));
  check('pipe length from the drawing when the name has none', byWidth?.drawn === 7, byWidth);
}

/** Packages, per-foot rows and dressed truss: the gear is drawn, under other words. */
function drawnUnderOtherWords() {
  const list: GearList = {
    id: 'l3',
    revision: 1,
    title: 'Scenic',
    departments: [
      {
        id: 'd1',
        name: 'Everything',
        items: [
          item(2, '55" Down Stage Monitor Package', [item(2, '65" 4K LED TV'), item(20, 'White DSM Hardset Surround - per ft.')]),
          item(1, 'Spy Camera Package', [item(1, 'Marshall Mini HD Camera')]),
          item(1, 'Multiview Monitor Package', [item(4, '27" Dell Computer Monitor')]),
          item(1, 'Stage & DSM Aluminum Surround Package'),
          item(2, 'K&M Pole for L-Acoustics Speakers'),
          item(4, 'QSC K8.2 Speaker'),
          item(8, "White Valence Tie On 1'H x 10'W"),
        ],
      },
    ],
  };
  const drawn: Scene['inventory'] = [
    { name: '55" DSM on Floor Stand', count: 2 },
    { name: 'White DSM Hardset Surround 12\' x 30"H', count: 1 },
    { name: 'White DSM Hardset Surround 4\' x 30"H', count: 2 },
    { name: '27" Monitor', count: 4 },
    { name: 'Stage 32\' x 12\' x 24" White Surround', count: 1 },
    { name: 'QSC K8.2 Front Fill on Sub Pole', count: 2 },
    { name: 'QSC K8.2 Speaker', count: 2 },
    { name: '12" Box Truss 5 ft White Wrap 1\' Skirt', count: 15, widthsFt: Array(15).fill(5) },
    { name: 'White Riser 29.5\' x 1.5\' x 36" (LED Base)', count: 2 },
  ];
  const report = reconcile(list, scene(drawn));
  const surround = row(report, /per ft/);
  check('a surround sold by the foot is 20 ft, not 3 pieces', surround?.status === 'match' && surround.drawn === 20, surround);
  check('the TV inside a drawn DSM package is not missing', !row(report, /4K LED TV/) && !row(report, /Multiview/), report.rows);
  check('a stage named with its surround has it', row(report, /Aluminum Surround/)?.status === 'match', row(report, /Aluminum/));
  check('a speaker on a sub pole accounts for its pole', row(report, /K&M Pole/)?.status === 'match' && row(report, /K8\.2/)?.status === 'match', report.rows);
  check("75 ft of truss with a 1' skirt is 8 panels", row(report, /1'H/)?.status === 'match', row(report, /1'H/));
  check('risers under an LED wall are not extra gear', !row(report, /LED Base/), row(report, /LED Base/));
  check('a package with nothing drawn is one line', report.rows.filter((r) => /Spy|Marshall/.test(r.name)).length === 1 && report.missingOnPlan === 1, report.rows);
  check('rows are consistent', consistent(report));
}

/** Bentley Cesium, Dec 2026: a wing lost a column and two lights were drawn twice. */
function ledAndCounts() {
  const list: GearList = {
    id: 'l2',
    revision: 1,
    title: 'Cesium',
    departments: [
      {
        id: 'd1',
        name: 'Video and lights',
        items: [
          item(580, 'INFiLED DB Pro 2.3mm LED Tile'),
          item(6, 'SolaSpot Frame 1500', [item(6, 'SolaFrame 1500 Case'), item(6, 'SolaSpot Frame 1500 Fixture')]),
          item(1, '(C18) Set of Paired Acrylic Steps w/ Handrail'),
        ],
      },
    ],
  };
  const walls = (srColumns: number): Scene['inventory'] => [
    { name: "SL LED Wall 27.9' W x 14.8' H", count: 1 },
    { name: "SR LED Wall 27.9' W x 14.8' H", count: 1 },
    { name: "SL LED Wing 13.1' W x 14.8' H", count: 8 },
    { name: "SR LED Wing 13.1' W x 14.8' H", count: srColumns },
    { name: "Center LED Wall 26.2' W x 13.1' H", count: 1 },
    { name: 'White Steps w/ Acrylic Handrail 24"', count: 2 },
    { name: 'INFiLED 2.3mm LED Tile Case', count: 10 },
  ];
  check('a 27.9 x 14.8 wall is 153 tiles', ledTiles("SL LED Wall 27.9' W x 14.8' H", 1)?.tiles === 153);
  const good = reconcile(list, scene([...walls(8), { name: 'High End Systems SolaFrame 1500', count: 6 }]));
  const led = good.rows.find((r) => r.kind === 'led');
  check('578 tiles of 580 agrees, 2 spare', led?.status === 'match' && led.drawn === 578 && /2 spare/.test(led.reason ?? ''), led);
  check('a set of paired steps is two', row(good, /Paired Acrylic Steps/)?.status === 'match', row(good, /Steps/));
  check('nothing else is off', good.missingOnList === 0 && good.countMismatch === 0 && good.missingOnPlan === 0, good.rows);
  const bad = reconcile(list, scene([...walls(7), { name: 'High End Systems SolaFrame 1500', count: 8 }]));
  const lost = bad.rows.find((r) => r.kind === 'led');
  check('a lost wing column is caught', lost?.status === 'count' && /SR LED Wing.* 1 column narrower/.test(lost.reason ?? ''), lost);
  const sola = row(bad, /Frame 1500 Fixture/);
  check('8 drawn for 6 pulled is caught', sola?.status === 'count' && /2 more on the plan/.test(sola.reason ?? ''), sola);
}

async function realJob() {
  const PDF = '/Users/princedavidthompson/Downloads/Spring Gala 2026 - Example City.pdf';
  const PLAN = '/Volumes/Prince/Roomviewer/Data/Riverbend Hall 2026 Main Stage - (Riverbend Convention Center).rv4';
  if (!existsSync(PDF) || !existsSync(PLAN)) {
    console.log('  skip: the real job files are not on this machine');
    return;
  }
  const lists = await importGearPdf(new Uint8Array(readFileSync(PDF)), PDF);
  const plan = buildScene(loadBuffer(readFileSync(PLAN), PLAN).document);
  const report = reconcile(lists[0], plan);
  check('real job: produced rows', report.rows.length > 0, report.rows.length);
  check('real job: ignored cable and consumables', report.ignored > 20, report.ignored);
  check('real job: problems sort above matches', report.rows[0].status !== 'match', report.rows[0].status);
  check('real job: every row is consistent', consistent(report));
}

async function main() {
  names();
  rightShow();
  wrongShow();
  ledAndCounts();
  drawnUnderOtherWords();
  await realJob();
  let failed = 0;
  for (const [n, ok, d] of checks) {
    console.log(`  ${ok ? 'pass' : 'FAIL'}  ${n}${!ok && d !== undefined ? ` — ${JSON.stringify(d)}` : ''}`);
    if (!ok) failed++;
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  process.exit(failed ? 1 : 0);
}
void main();
