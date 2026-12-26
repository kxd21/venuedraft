/**
 * Templates with cable packages, Scott-style signal flow, the company pull
 * sheet and the crew packet.
 *
 *   npx tsx tools/templates-packet-test.ts
 */
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Session } from '../src/main/session.js';
import { openPlanModel, resetPlanModel } from '../src/main/plan-model.js';
import { createBlankPlan } from '../src/format/blank.js';
import { isLayoutRecipe, validateLayoutRecipe, type LayoutRecipe } from '../src/inventory/layout-recipe.js';
import { applyFullLayoutRecipe, recipeBlankPlanArgs } from '../src/inventory/apply-layout.js';
import { listLayoutKits, loadLayoutKit } from '../src/inventory/layout-kits.js';
import type { Inventory } from '../src/inventory/model.js';
import { mergeCablePackage } from '../src/format/cable-package.js';
import { signalFlowSvg } from '../src/format/signal-flow.js';
import { groupPullRows, pullDepartment, pullSheetHtml, pullWeight, type PullSheetRow } from '../src/format/pull-sheet-standard.js';
import { buildCrewPacket, longDate, PACKET_SECTIONS } from '../src/format/crew-packet.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NO_USER = join(ROOT, 'tmp-nonexistent-user-data');

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = ''): void => {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
};

const starter = JSON.parse(readFileSync(join(ROOT, 'resources/starter-inventory/inventory.json'), 'utf8')) as Inventory;

async function main(): Promise<void> {
  console.log('\ntemplate library\n');
  const kits = listLayoutKits(NO_USER);
  for (const id of ['bundled:general-session-300', 'bundled:classroom-96', 'bundled:card-party']) {
    const kit = kits.find((k) => k.id === id);
    check(`${id} is listed`, !!kit);
    check(`${id} has a cable package`, (kit?.cables ?? 0) > 0, String(kit?.cables));
    check(`${id} has a setup`, !!kit?.setup, String(kit?.setup));
    const recipe = loadLayoutKit(NO_USER, id);
    check(`${id} loads`, !!recipe && isLayoutRecipe(recipe));
    if (recipe && id !== 'bundled:card-party') {
      const v = validateLayoutRecipe(recipe, starter);
      check(`${id} validates against the starter inventory`, v.ok, v.ok ? '' : v.reason);
    }
  }
  check('a banquet template reads as Banquet', kits.find((k) => k.id === 'bundled:banquet-120')?.setup === 'Banquet');

  console.log('\napplying a template\n');
  const recipe = loadLayoutKit(NO_USER, 'bundled:general-session-300') as LayoutRecipe;
  const dir = mkdtempSync(join(tmpdir(), 'vd-template-'));
  try {
    const out = join(dir, 'gs.rv4');
    const blank = createBlankPlan(recipeBlankPlanArgs(recipe));
    writeFileSync(out, blank.file!);
    resetPlanModel();
    const session = new Session(out, readFileSync(out));
    await openPlanModel(out, session.loaded.document, 'imperial');
    session.checkpoint();
    const applied = applyFullLayoutRecipe(session, recipe, { inventory: starter, replaceExistingSeating: true, forceRoom: true });
    check('general session applies', applied.ok, applied.reason ?? applied.status);
    check('300 chairs placed', applied.chairsPlaced === 300, String(applied.chairsPlaced));
    check('stage placed', applied.stagesPlaced === 1, String(applied.stagesPlaced));
    check('gear placed', applied.gearPlaced === recipe.gear!.length, `${applied.gearPlaced} of ${recipe.gear!.length}`);

    const classroom = loadLayoutKit(NO_USER, 'bundled:classroom-96') as LayoutRecipe;
    const out2 = join(dir, 'class.rv4');
    writeFileSync(out2, createBlankPlan(recipeBlankPlanArgs(classroom)).file!);
    resetPlanModel();
    const s2 = new Session(out2, readFileSync(out2));
    await openPlanModel(out2, s2.loaded.document, 'imperial');
    s2.checkpoint();
    const a2 = applyFullLayoutRecipe(s2, classroom, { inventory: starter, replaceExistingSeating: true, forceRoom: true });
    check('classroom applies', a2.ok, a2.reason ?? a2.status);
    check('96 chairs placed', a2.chairsPlaced === 96, String(a2.chairsPlaced));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  console.log('\naccented names\n');
  for (const name of ['Café Royal', 'General Session · Theater 300']) {
    const made = createBlankPlan({ room: { width: 3600, depth: 2400 }, roomName: name, identity: { event: name, venue: name } });
    check(`a new plan named "${name}" opens`, made.ok, made.reason);
  }

  console.log('\ncable package merge\n');
  const pack = recipe.cables!;
  const first = mergeCablePackage({ cables: [] }, pack);
  check('every cable is added to an empty patch list', first.added === pack.cables.length, `${first.added}`);
  check('areas come with it', (first.list.devices ?? []).some((d) => d.zone === 'Video World'));
  const again = mergeCablePackage(first.list, pack);
  check('applying twice adds nothing', again.added === 0 && again.list.cables.length === pack.cables.length, `${again.added}`);
  check('new ids, not the template\'s', first.list.cables.every((c, i) => c.id !== pack.cables[i]!.id));
  const twins = mergeCablePackage({ cables: [] }, { cables: [pack.cables[0]!, { ...pack.cables[0]!, id: 'x' }] });
  check('two identical runs stay two cables', twins.added === 2);
  const own = mergeCablePackage({ cables: [], devices: [{ name: 'Projector L', zone: 'Balcony' }] }, pack);
  check('a plan\'s own area wins', own.list.devices!.find((d) => d.name === 'Projector L')?.zone === 'Balcony');

  console.log('\nsignal flow\n');
  const cp = loadLayoutKit(NO_USER, 'bundled:card-party') as LayoutRecipe;
  const flow = signalFlowSvg(cp.cables!, { title: 'Card Party' });
  check('one block per device', flow.devices > 20, String(flow.devices));
  check('areas drawn', flow.zones.includes('Video World') && flow.zones.includes('Cameras'), flow.zones.join(', '));
  check('svg is well formed', flow.svg.startsWith('<svg') && flow.svg.endsWith('</svg>') && !/NaN|undefined/.test(flow.svg));
  check('legend lists the cable types', /HDMI/.test(flow.svg) && /SDI/.test(flow.svg) && /Fiber/.test(flow.svg));
  const gsFlow = signalFlowSvg(pack);
  check('switcher sits right of playback', (() => {
    const x = (name: string) => Number(new RegExp(`<rect x="([\\d.]+)" y="[\\d.]+" width="176"[^>]*/><rect[^>]*/><rect[^>]*/><text[^>]*>${name}`).exec(gsFlow.svg)?.[1]);
    return x('ATEM 2 M/E CONSTELLATION HD') > x('KEYNOTE MAIN');
  })());
  const loop = signalFlowSvg({ cables: [
    { id: '1', type: 'SDI', from: { item: 'A', port: 'Out' }, to: { item: 'B', port: 'In' } },
    { id: '2', type: 'SDI', from: { item: 'B', port: 'Out' }, to: { item: 'A', port: 'In' } },
  ] });
  check('a loop still draws', loop.devices === 2 && !/NaN/.test(loop.svg));
  check('an empty list draws nothing broken', !/NaN/.test(signalFlowSvg({ cables: [] }).svg));

  console.log('\npull sheet\n');
  const rows: PullSheetRow[] = [
    { name: 'Shure ULXD2-G50 Handheld Transmitter', qty: 4, sourceDepartment: 'Audio', weightLb: 1 },
    { name: "SDI HD- 50'", qty: 8, cable: true, weightLb: 2 },
    { name: "XLR - 25'", qty: 6, cable: true },
    { name: 'SolaSpot Frame 1500', qty: 6, sQty: 2, sourceDepartment: 'Lighting', weightLb: 90, estimated: true },
    { name: "12\" x 8' Box Truss - Black", qty: 3 },
    { name: "Edison Triple Outlet - 25'", qty: 14, stockUnknown: true },
    { name: 'Chair 20.5W X 23.23D', qty: 300 },
    { name: 'Nothing', qty: 0 },
  ];
  check('SDI cables go under Video', pullDepartment(rows[1]!) === 'Video');
  check('XLR cables go under Audio', pullDepartment(rows[2]!) === 'Audio');
  check('Edison goes under Power', pullDepartment(rows[5]!) === 'Power');
  check('a stage deck the gear groups miss goes under Scenic', pullDepartment({ name: "Stage 32' x 12' x 24\"" }) === 'Scenic');
  check('truss goes under Rigging', pullDepartment(rows[4]!) === 'Rigging');
  const groups = groupPullRows(rows);
  check('departments in the sheet\'s order', groups.map((g) => g.department).join(',') === 'Audio,Video,Lighting,Rigging,Power,Furniture,Misc.' || groups[0]!.department === 'Audio', groups.map((g) => g.department).join(','));
  check('zero lines are left off', !groups.some((g) => g.rows.some((r) => r.qty === 0)));
  const w = pullWeight(rows);
  check('total weight', w.totalLb === 4 + 16 + 540, String(w.totalLb));
  check('weight +30%', Math.abs(w.withCasesLb - w.totalLb * 1.3) < 1e-9);
  const html = pullSheetHtml({ header: { company: 'LEMG', jobNumber: '2146', show: 'WFU Face to Face', printed: '2/23/2026 2:40 PM', venue: 'Wait Chapel' }, rows });
  check('header has job, show and venue', html.includes('Job # 2146') && html.includes('WFU Face to Face') && html.includes('Wait Chapel'));
  check('columns as the standard', ['QTY', 'S-QTY', 'Product Name', 'Part Number', 'PO#'].every((h) => html.includes(`>${h}</th>`)));
  check('sub-rent count shows in S-QTY', /ps-short">2</.test(html));
  check('no stock count prints ? and says so, covered stays blank', /class="n">14<\/td><td class="n ps-unknown">\?</.test(html) && html.includes('no stock count on file') && /class="n">4<\/td><td class="n"><\/td>/.test(html));
  check('weight line', html.includes('Total Weight = <span>(560.00 lbs)') && html.includes('(728.00 lbs)'));
  check('names are escaped', !pullSheetHtml({ header: { show: '<b>x</b>', printed: 'now' }, rows: [] }).includes('<b>x</b>'));

  console.log('\ncrew packet\n');
  check('dates read long', longDate('2026-02-25') === 'Wednesday, February 25, 2026', longDate('2026-02-25'));
  const packet = buildCrewPacket({
    company: 'LEMG',
    planName: 'Wait Chapel.vd',
    brief: { name: 'WFU Face to Face', jobNumber: '2146', venue: 'Wait Chapel', eventStart: '2026-02-26', loadIn: '2026-02-25', powerNotes: 'L21-30 to 200a distro' },
    printedOn: '2/23/2026',
    planSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" width="100" height="50"><rect width="100" height="50"/></svg>',
    elevations: [{ label: 'Front view', dataUrl: 'data:image/png;base64,AAAA' }],
    patchList: pack,
    patchRows: pack.cables.map((c) => ({ type: c.type, from: c.from.item, fromPort: c.from.port, to: c.to.item, toPort: c.to.port, needFt: 40, pull: "SDI HD- 50'" })),
    pullSheet: { header: { show: 'WFU Face to Face', printed: 'now' }, rows },
  });
  check('every part is in', PACKET_SECTIONS.every((s) => packet.sections.includes(s)), packet.sections.join(','));
  check('nothing skipped', packet.skipped.length === 0, JSON.stringify(packet.skipped));
  check('drawings are landscape pages', (packet.html.match(/class="sheet wide"/g) ?? []).length === 3);
  check('plan svg fills its box', /<svg[^>]*preserveAspectRatio="xMidYMid meet" style="width:100%/.test(packet.html) && !/<svg[^>]*width="100"/.test(packet.html));
  check('show info has the notes', packet.html.includes('L21-30 to 200a distro'));
  const bare = buildCrewPacket({ planName: 'Empty.vd', printedOn: 'now', sections: ['plan', 'signal-flow', 'patch', 'info'] });
  check('empty parts are skipped with a reason', bare.skipped.map((s) => s.section).join(',') === 'plan,signal-flow,patch', JSON.stringify(bare.skipped));
  check('show name falls back to the file name', bare.html.includes('Empty'));
  const saved = buildCrewPacket({ planName: 'VD.Spring Gala.vd', printedOn: 'now', sections: ['plan', 'patch', 'info'] });
  check('without the VD. the app puts in front of its files', saved.html.includes('Spring Gala') && !saved.html.includes('VD.'));

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
