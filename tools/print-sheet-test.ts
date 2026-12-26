/**
 * What ends up on the printed sheet: the whole drawing, the legend beside it
 * and never on it, and a title block that says what the plan is.
 *
 *   npx tsx tools/print-sheet-test.ts
 */
import assert from 'node:assert/strict';
import { buildSheets, layoutSheets, sheetPlanName, type SheetLegendEntry } from '../src/format/print-sheet.js';
import { sheetFrame } from '../src/format/style.js';
import type { Scene } from '../src/format/scene.js';
import { largestPrintSetup } from '../src/renderer/src/print-fit.js';
import { drawingSize, toSvg } from '../src/renderer/src/svg.js';

let passed = 0;
function check(name: string, run: () => void): void {
  run();
  passed++;
  console.log(`  ok  ${name}`);
}

const scales = [
  { id: '1/16', inchesPerFoot: 1 / 16 },
  { id: '3/32', inchesPerFoot: 3 / 32 },
  { id: '1/8', inchesPerFoot: 1 / 8 },
  { id: '3/16', inchesPerFoot: 3 / 16 },
  { id: '1/4', inchesPerFoot: 1 / 4 },
  { id: 'fit', inchesPerFoot: 0 },
];
const legendOf = (n: number): SheetLegendEntry[] =>
  Array.from({ length: n }, (_, i) => ({ layer: ['Staging', 'Seating', 'Video'][Math.floor((i * 3) / n)]!, name: `Item ${i} with a name of some length`, count: i + 1 }));
const papers = ['Letter', 'Legal', 'Tabloid', 'A4', 'A3'];
const sizes: Array<[number, number]> = [[24, 16], [64, 44], [71, 107], [110, 110], [140, 85], [245, 130], [30, 200]];

check('drawing and legend are inside the frame and apart, on every paper, scale and direction', () => {
  for (const paper of papers) for (const landscape of [true, false]) for (const { id } of scales) for (const [w, h] of sizes) for (const n of [0, 5, 14, 60]) {
    const frame = sheetFrame(paper, landscape);
    const layout = layoutSheets({ drawing: { width: w * 120, height: h * 120 }, paper, landscape, scale: id, legend: legendOf(n) });
    const at = `${paper} ${landscape ? 'landscape' : 'portrait'} ${id} ${w}x${h} ${n}`;
    for (const page of layout.pages) {
      // The frame has a tenth of an inch inside it that a drawing may run into.
      for (const [box, slack] of [[page.drawing, 0.091], [page.legend, 1e-3]] as const) {
        if (!box) continue;
        assert.ok(box.x >= -slack && box.y >= -slack && box.x + box.width <= frame.width + slack && box.y + box.height <= frame.height + slack, `outside: ${at}`);
      }
      const { drawing: d, legend: l } = page;
      if (d && l) assert.ok(l.x >= d.x + d.width || l.y >= d.y + d.height, `legend on the drawing: ${at}`);
    }
    const covered = layout.pages.reduce((sum, page) => sum + (page.part ? page.part.width * page.part.height : 0), 0);
    // All but the two feet of white around it.
    const least = ((w - 4) * (h - 4)) / (w * h);
    assert.ok(covered <= 1 + 1e-6 && covered >= least, `drawing not whole: ${at}`);
    if (n) assert.equal(layout.pages.filter((page) => page.legend).length, 1, `legend missing: ${at}`);
  }
});

check('the largest scale that fits prints one sheet', () => {
  for (const paper of papers) for (const [w, h] of sizes) for (const n of [0, 14, 60]) {
    const legend = legendOf(n);
    const drawing = { width: w * 120, height: h * 120 };
    const best = largestPrintSetup({ drawing: () => drawing, paper, legend, scales, landscape: true });
    if (!best) continue;
    assert.equal(layoutSheets({ drawing, paper, landscape: best.landscape, scale: best.scaleId, legend }).pages.length, 1);
  }
});

check('tiles start at the sheet edge and name the sheets they join', () => {
  const layout = layoutSheets({ drawing: { width: 71 * 120, height: 107 * 120 }, paper: 'Tabloid', landscape: false, scale: '1/4' });
  assert.deepEqual([layout.pages.length, layout.drawingFits], [4, false]);
  for (const page of layout.pages) assert.deepEqual([page.drawing!.x, page.drawing!.y], [0, 0]);
  assert.deepEqual(layout.pages[0]!.joins, { left: undefined, right: 2, top: undefined, bottom: 3 });
  assert.deepEqual(layout.pages[3]!.joins, { left: 3, right: undefined, top: 2, bottom: undefined });
});

check('a sheet that would hold only the white border is not printed', () => {
  // 40 ft wide at 1/4" is 10 in, the frame of a portrait Tabloid sheet; the border adds an inch.
  const size = (w: number, h: number) => ({ width: w * 120 + 480, height: h * 120 + 480 });
  const sheets = (w: number, h: number) =>
    layoutSheets({ drawing: size(w, h), paper: 'Tabloid', landscape: false, scale: '1/4' });
  assert.equal(sheets(40, 50).pages.length, 1);
  assert.equal(sheets(40.5, 50).pages.length, 1, 'a hair over goes into the space inside the frame');
  assert.equal(sheets(42, 50).pages.length, 2, 'half an inch of drawing gets its sheet');
  assert.equal(sheets(80, 50).pages.length, 2);
  for (const [w, h] of [[40, 50], [40.5, 50], [80.4, 110], [42, 50]] as const) {
    const { pages } = sheets(w, h);
    const total = size(w, h);
    const box = (n: number, of: number) => n * of;
    const first = Math.min(...pages.map((p) => box(p.part!.x, total.width)));
    const last = Math.max(...pages.map((p) => box(p.part!.x + p.part!.width, total.width)));
    assert.ok(first <= 240 && last >= total.width - 240, `${w} ft: the drawing is shown from ${first} to ${last} of ${total.width}`);
    for (const p of pages) {
      assert.ok(p.drawing!.x >= -0.1 && p.drawing!.x + p.drawing!.width <= 10.1, 'inside the frame');
      assert.ok(Math.abs(p.drawing!.width - ((p.part!.width * total.width) / 120) * 0.25) < 1e-6, 'and at scale');
    }
  }
});

const wall = { id: 1, nodeId: 1, selectId: 1, type: 'polygon', pts: [0, 0, 7200, 0, 7200, 4800, 0, 4800], color: 0, cls: 'RVWall', layer: 'walls', discipline: 'architecture' };
const label = (text: string, x: number, y: number, angleDegrees: number) => ({
  id: 2, nodeId: 2, selectId: 2, type: 'text', pts: [x, y], color: 0, cls: 'RVText', layer: 'annotation', discipline: 'annotation', text,
  textStyle: { family: 'Arial', size: 12, bold: false, italic: false, underline: false, strikeOut: false, angleDegrees },
});
const scene = (...primitives: unknown[]) => ({ primitives, extent: null, inventory: [], unresolved: [] }) as unknown as Scene;
const all = new Set(['architecture', 'annotation']);

check('a name beside the room is framed whole, and stays turned as the plan shows it', () => {
  const plan = scene(wall, label('PRE FUNCTION SPACE', -300, 2400, 0), label('SERVICE HALL SIDE', 7500, 2400, 90));
  for (const scale of ['fit', '1/16', '1/8']) {
    const sheet = { paper: 'Letter', landscape: false };
    const svg = toSvg(plan, all, scale, null, sheet);
    const [minX, , width] = /viewBox="([^"]+)"/.exec(svg)![1]!.split(' ').map(Number) as [number, number, number];
    const size = Number(/<text x="-300"[^>]*font-size="([\d.]+)"/.exec(svg)![1]);
    // Helvetica capitals run about 0.67 em each.
    assert.ok(minX <= -300 - ('PRE FUNCTION SPACE'.length * size * 0.67) / 2, `${scale}: starts at ${minX} with ${size} text`);
    assert.match(svg, /rotate\(90 7500 -2400\)/);
    assert.ok(Math.abs(drawingSize(plan, all, scale, null, sheet)!.width - width) < 0.01);
  }
});

check('the title block says what the plan is, and nothing empty', () => {
  const svg = toSvg(scene(wall), all, '1/8', null, { paper: 'Letter', landscape: true });
  const { html } = buildSheets({
    svg, title: sheetPlanName('VD.Spring Gala.vd'), show: 'Spring Gala', subtitle: 'For approval', jobNumber: 'J-4417', venue: 'Main <Hall>',
    drawnBy: 'Sam', revision: 'B', scale: '1/8', paper: 'Letter', landscape: true, printedOn: '1/2/2027', roomWidth: 7200, roomHeight: 4800,
  });
  const cells = [...html.matchAll(/<span class="k">([^<]+)<\/span><span class="v">([^<]+)<\/span>/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(cells, [
    ['Plan', 'Spring Gala'], ['Venue', 'Main &lt;Hall&gt;'], ['Note', 'For approval'], ['Room', "60' × 40'"], ['Scale', '1/8&quot; = 1\'-0&quot;'],
    ['Job #', 'J-4417'], ['Drawn by', 'Sam'], ['Rev', 'B'], ['Sheet', '1 of 1 · Letter'], ['Printed', '1/2/2027'],
  ]);
  assert.match(html, /<title>Spring Gala<\/title>/);
});

check('a metric plan prints its room size in meters', () => {
  const svg = toSvg(scene(wall), all, '1/8', null, { paper: 'Letter', landscape: true });
  const { html } = buildSheets({
    svg, title: 'Gala', scale: '1/8', paper: 'Letter', landscape: true, printedOn: '1/2/2027',
    roomWidth: 7200, roomHeight: 4800, ceilingHeight: 2160, units: 'metric',
  });
  assert.match(html, /<span class="k">Room<\/span><span class="v">18\.29 m × 12\.19 m × 5\.49 m ceiling<\/span>/);
});

console.log(`\n${passed} passed`);
