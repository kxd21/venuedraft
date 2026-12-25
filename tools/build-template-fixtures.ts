/**
 * Writes the bundled templates' cable packages and the two new LEMG-style
 * templates (General Session theater, Classroom).
 *
 *   npx tsx tools/build-template-fixtures.ts
 *
 * Cable packages follow how Scott draws a show in H2R Gear: playback and
 * cameras feed converters, converters feed the switcher, the switcher's AUX
 * sends feed projection, stage monitors and record; each device has an area.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parsePatchCsv, newPatchId, type PatchCable, type PatchList } from '../src/format/patch.js';
import type { LayoutRecipe } from '../src/inventory/layout-recipe.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');

const cable = (type: string, from: string, out: string, to: string, inp: string): PatchCable => ({
  id: newPatchId(),
  type,
  from: { item: from, port: out },
  to: { item: to, port: inp },
});

const zones = (map: Record<string, string[]>) =>
  Object.entries(map).flatMap(([zone, names]) => names.map((name) => ({ name, zone })));

/* ── Card Party: the patch list from Scott's H2R drawing ─────────────────── */
{
  const path = join(FIXTURES, 'card-party-layout-recipe.json');
  const recipe = JSON.parse(readFileSync(path, 'utf8')) as LayoutRecipe;
  const parsed = parsePatchCsv(readFileSync(join(FIXTURES, 'patch-list-sample.csv'), 'utf8'));
  const ids = parsed.cables.map((c, i) => ({ ...c, id: `cp${String(i + 1).padStart(3, '0')}` }));
  recipe.setup = 'General Session';
  recipe.description = 'Ballroom general session: stage, theater banks, screens, IMAG and the full video world.';
  recipe.cables = {
    cables: ids,
    devices: zones({
      Playback: ['PC', 'MacBook Pro'],
      Cameras: ['URSA Broadcast G2', 'CV503 HD Mini Camera', 'PXW-X70'],
      'Video World': [
        'ATEM 2 M/E Constellation HD',
        'Atem SDI Extreme ISO',
        'MD-LX',
        'URSA Studio Fiber Converter',
        'ATEM Camera Control Panel',
        'DGS-108/B 8 Port Gigabit Switch',
        'SONY 17" Production Monitor',
        'Shogun 7',
        'Blackmagic SDI to HDMI',
        '27" Monitor',
      ],
      Breakouts: ['V-160HD', 'Roland V-1 SDI', 'Decimator 12G-CROSS', 'Decimator CROSS', 'Decimator CROSS V2', 'Bi Directional HDMI SDI', 'SDI to HDMI'],
      Projection: ['Projector'],
      Stage: ['UHD TV 65"', 'TV Monitor 55"', 'TV Monitor 70"'],
    }),
  } satisfies PatchList;
  writeFileSync(path, JSON.stringify(recipe, null, 2) + '\n');
}

/** The folding screen of the starter library, and its footprint for one that lacks it. */
const SCREEN = "Screen Works E-Z Fold 16:9 9' x 16'";
const SCREEN_FT = { widthFt: 16.33, depthFt: 0.25 };

/* ── General Session, theater for 300 ────────────────────────────────────── */
{
  const chair = 'Chair 20.5W X 23.23D';
  const bank = (xFt: number) => ({
    xFt,
    yFt: 2.5,
    angleDeg: 0,
    chair,
    seatSpacingFt: 1.79,
    rowSpacingFt: 3.5,
    rows: 10,
    perRow: 15,
    expectCount: 150,
  });
  const recipe: LayoutRecipe = {
    format: 'groundplan-layout-recipe',
    version: 1,
    setup: 'General Session',
    description: 'General session for 300: stage, two screens, IMAG cameras, FOH and video world.',
    identity: { event: 'General Session · Theater 300', venue: 'Ballroom', roomLabel: "90' × 70'", capacityGuests: 300 },
    room: { widthFt: 90, depthFt: 70 },
    stage: [{ xFt: -16, yFt: -35, widthFt: 32, depthFt: 12, heightIn: 24, stairs: ['left', 'right'] }],
    seating: [bank(-16.5), bank(16.5)],
    gear: [
      { name: 'Podium/Lectern', xFt: 11, yFt: -27 },
      { name: 'Speaker', xFt: -19, yFt: -25 },
      { name: 'Speaker', xFt: 19, yFt: -25 },
      { name: 'Confidence Monitor - 21"', xFt: -4, yFt: -21.5 },
      { name: 'Confidence Monitor - 21"', xFt: 4, yFt: -21.5 },
      { name: SCREEN, xFt: -30, yFt: -32.5, ...SCREEN_FT },
      { name: SCREEN, xFt: 30, yFt: -32.5, ...SCREEN_FT },
      { name: 'Camera', xFt: -6, yFt: 24 },
      { name: 'Camera', xFt: 6, yFt: 24 },
      { name: 'Mixer', xFt: 0, yFt: 29 },
    ],
    labels: [
      { text: 'SCREEN L', xFt: -30, yFt: -31 },
      { text: 'SCREEN R', xFt: 30, yFt: -31 },
      { text: 'STAGE', xFt: 0, yFt: -30 },
      { text: 'CAMERA RISER', xFt: 0, yFt: 22 },
      { text: 'FOH', xFt: 0, yFt: 31.5 },
      { text: 'VIDEO WORLD', xFt: -36, yFt: 31 },
      { text: '300 Chairs', xFt: 36, yFt: 31 },
    ],
    dimensions: [],
    cables: {
      cables: [
        cable('HDMI', 'Keynote Main', 'HDMI', 'Decimator MD-HX 1', 'In HDMI'),
        cable('HDMI', 'Keynote Backup', 'HDMI', 'Decimator MD-HX 2', 'In HDMI'),
        cable('HDMI', 'Playback PC', 'HDMI', 'Decimator MD-HX 3', 'In HDMI'),
        cable('SDI', 'Decimator MD-HX 1', 'Out SDI 1', 'ATEM 2 M/E Constellation HD', 'In 1'),
        cable('SDI', 'Decimator MD-HX 2', 'Out SDI 1', 'ATEM 2 M/E Constellation HD', 'In 2'),
        cable('SDI', 'Decimator MD-HX 3', 'Out SDI 1', 'ATEM 2 M/E Constellation HD', 'In 3'),
        cable('SDI', 'Camera 1', 'SDI', 'ATEM 2 M/E Constellation HD', 'In 4'),
        cable('SDI', 'Camera 2', 'SDI', 'ATEM 2 M/E Constellation HD', 'In 5'),
        cable('SDI', 'ATEM 2 M/E Constellation HD', 'AUX 1', 'Projector L', 'SDI'),
        cable('SDI', 'ATEM 2 M/E Constellation HD', 'AUX 2', 'Projector R', 'SDI'),
        cable('SDI', 'ATEM 2 M/E Constellation HD', 'AUX 3', 'Decimator MD-LX', 'In SDI'),
        cable('HDMI', 'Decimator MD-LX', 'HDMI', 'Confidence Monitor', 'HDMI 1'),
        cable('SDI', 'ATEM 2 M/E Constellation HD', 'PGM', 'HyperDeck', 'SDI In'),
        cable('HDMI', 'ATEM 2 M/E Constellation HD', 'MV 1', 'Multiview Monitor', 'HDMI 1'),
        cable('Ethernet', 'ATEM 2 M/E Constellation HD', 'Network', 'Network Switch', 'LAN 1'),
        cable('Ethernet', 'ATEM Camera Control Panel', 'Network', 'Network Switch', 'LAN 2'),
        cable('XLR', 'Wireless Receiver', 'Out 1', 'Audio Console', 'In 1'),
        cable('XLR', 'Podium Mic', 'XLR', 'Audio Console', 'In 2'),
        cable('XLR', 'Audio Console', 'Mix L', 'Speaker L', 'In'),
        cable('XLR', 'Audio Console', 'Mix R', 'Speaker R', 'In'),
      ],
      devices: zones({
        Playback: ['Keynote Main', 'Keynote Backup', 'Playback PC', 'Decimator MD-HX 1', 'Decimator MD-HX 2', 'Decimator MD-HX 3'],
        Cameras: ['Camera 1', 'Camera 2'],
        'Video World': ['ATEM 2 M/E Constellation HD', 'Decimator MD-LX', 'HyperDeck', 'Multiview Monitor', 'Network Switch', 'ATEM Camera Control Panel'],
        Projection: ['Projector L', 'Projector R'],
        Stage: ['Confidence Monitor', 'Podium Mic', 'Speaker L', 'Speaker R'],
        FOH: ['Audio Console', 'Wireless Receiver'],
      }),
    },
    expectations: { chairs: 300, requireGearNames: ['Podium/Lectern', chair] },
  };
  writeFileSync(join(FIXTURES, 'general-session-300-layout-recipe.json'), JSON.stringify(recipe, null, 2) + '\n');
}

/* ── Classroom for 96 ────────────────────────────────────────────────────── */
{
  const chair = 'Chair 20.5W X 23.23D';
  const table = 'Classroom 6′ × 18″';
  const bank = (xFt: number) => ({
    kind: 'schoolroom' as const,
    xFt,
    yFt: 3,
    angleDeg: 0,
    chair,
    table,
    seatSpacingFt: 2,
    rowSpacingFt: 5,
    rows: 8,
    perRow: 6,
    expectCount: 48,
  });
  const recipe: LayoutRecipe = {
    format: 'groundplan-layout-recipe',
    version: 1,
    setup: 'Classroom',
    description: 'Breakout classroom for 96: low stage, one screen, podium and a small sound system.',
    identity: { event: 'Classroom 96', venue: 'Breakout room', roomLabel: "60' × 56'", capacityGuests: 96 },
    room: { widthFt: 60, depthFt: 56 },
    stage: [{ xFt: -8, yFt: -28, widthFt: 16, depthFt: 8, heightIn: 16, stairs: ['left'] }],
    seating: [bank(-8.5), bank(8.5)],
    gear: [
      { name: 'Podium/Lectern', xFt: 5, yFt: -23 },
      { name: 'Speaker', xFt: -12, yFt: -21 },
      { name: 'Speaker', xFt: 12, yFt: -21 },
      { name: 'Mixer', xFt: 0, yFt: 25 },
      { name: SCREEN, xFt: -20, yFt: -26.5, ...SCREEN_FT },
    ],
    labels: [
      { text: 'SCREEN', xFt: -20, yFt: -25 },
      { text: 'STAGE', xFt: 0, yFt: -25 },
      { text: 'FOH', xFt: 5, yFt: 25 },
    ],
    dimensions: [],
    cables: {
      cables: [
        cable('HDMI', 'Presenter Laptop', 'HDMI', 'Roland V-1HD', 'HDMI 1'),
        cable('HDMI', 'Playback Laptop', 'HDMI', 'Roland V-1HD', 'HDMI 2'),
        cable('HDMI', 'Roland V-1HD', 'PGM', 'Projector', 'HDMI'),
        cable('HDMI', 'Roland V-1HD', 'Preview', 'Confidence Monitor', 'HDMI 1'),
        cable('XLR', 'Wireless Receiver', 'Out 1', 'Audio Console', 'In 1'),
        cable('XLR', 'Podium Mic', 'XLR', 'Audio Console', 'In 2'),
        cable('XLR', 'Audio Console', 'Mix L', 'Speaker L', 'In'),
        cable('XLR', 'Audio Console', 'Mix R', 'Speaker R', 'In'),
      ],
      devices: zones({
        Stage: ['Presenter Laptop', 'Confidence Monitor', 'Podium Mic', 'Speaker L', 'Speaker R'],
        FOH: ['Playback Laptop', 'Roland V-1HD', 'Audio Console', 'Wireless Receiver'],
        Projection: ['Projector'],
      }),
    },
    expectations: { chairs: 96, requireGearNames: ['Podium/Lectern', chair, table] },
  };
  writeFileSync(join(FIXTURES, 'classroom-96-layout-recipe.json'), JSON.stringify(recipe, null, 2) + '\n');
}

console.log('templates written');
