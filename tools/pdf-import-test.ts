/**
 * Build plan from PDF: the pieces that do not need a window.
 *
 *  1. A small vector PDF written here (room, airwall, dimension labels,
 *     round tables with chairs) goes through pdf.js and the analysis. The
 *     scale must come from the labels, and the room, airwall and tables must
 *     come back at true size.
 *  2. A picture-only plan (two rooms side by side with a door gap) is traced
 *     from clicks, the way a scanned or JPEG-only PDF is.
 *  3. Round seating honours the ring turn the importer passes.
 *
 *   npx tsx tools/pdf-import-test.ts
 */

import { readPdfPageVectors } from '../src/format/pdf-vectors.js';
import { analyzePdfFoundation, foundationSeatCount, readDimensionLabel } from '../src/format/pdf-foundation.js';
import { pickRasterRoom } from '../src/format/raster-room.js';
import { parseScaleText } from '../src/format/pdf-symbols.js';
import { buildFoundation } from '../src/renderer/src/pdf-import.js';
import type { PdfPath, PdfPoint } from '../src/format/pdf-vectors.js';
import { UNITS_PER_FOOT, loadBuffer } from '../src/format/index.js';
import { createBlankPlan } from '../src/format/blank.js';
import { indexDocument, nodeCentre } from '../src/format/edit.js';
import { addSeating } from '../src/format/seating.js';

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail?: string): void {
  if (ok) {
    passed++;
    console.log(`ok   ${name}`);
  } else {
    failed++;
    console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
  }
}

const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol;

/**
 * An 80' x 60' room on a big sheet (18 points to the foot), as a CAD program
 * draws it: both faces of a 6 in wall, and one corner rounded in short lines.
 */
async function curvedCornerRoom(): Promise<void> {
  const ft = 18;
  const face = (inset: number): PdfPoint[] => {
    const at = (x: number, y: number) => ({ x: 300 + x * ft, y: 200 + y * ft });
    const corner = Array.from({ length: 25 }, (_, i) => {
      const a = -Math.PI / 2 + (i / 24) * (Math.PI / 2);
      return at(65 + (15 - inset) * Math.cos(a), 15 + (15 - inset) * Math.sin(a));
    });
    return [at(inset, inset), ...corner, at(80 - inset, 60 - inset), at(inset, 60 - inset)];
  };
  const lines = [0, 0.5].flatMap((inset) => {
    const pts = face(inset);
    return pts.map((p, i) => {
      const q = pts[(i + 1) % pts.length]!;
      return `${p.x.toFixed(2)} ${p.y.toFixed(2)} m ${q.x.toFixed(2)} ${q.y.toFixed(2)} l S`;
    });
  });
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as never;
  const page = await readPdfPageVectors(pdfjs, makePdf(['0.72 w', ...lines].join('\n'), 2400, 1600), 1);
  const plan = analyzePdfFoundation(page, { pointsPerFoot: ft });
  const room = plan.room ?? [];
  // How far each traced corner is from the wall's outer face, in feet.
  const outer = face(0).map((p) => ({ x: (p.x - plan.anchor.x) / ft, y: (p.y - plan.anchor.y) / ft }));
  const off = (p: PdfPoint, ring: PdfPoint[]) =>
    Math.min(
      ...ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)));
        return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
      }),
    );
  const traced = room.map((p) => ({ x: p.x / UNITS_PER_FOOT, y: p.y / UNITS_PER_FOOT }));
  const worst = traced.length ? Math.max(...outer.map((p) => off(p, traced)), ...traced.map((p) => off(p, outer))) : Infinity;
  check('a curved corner is traced along the wall, not cut across', worst < 0.25, `${worst.toFixed(2)} ft off, ${room.length} corners`);
}

// ---------------------------------------------------------------- 1. vector

/** A one-page PDF with the given content stream and Helvetica as /F1. */
function makePdf(content: string, width = 612, height = 792): Uint8Array {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** A circle as four cubic Béziers. */
function circle(cx: number, cy: number, r: number): string {
  const k = 0.5523 * r;
  return [
    `${cx + r} ${cy} m`,
    `${cx + r} ${cy + k} ${cx + k} ${cy + r} ${cx} ${cy + r} c`,
    `${cx - k} ${cy + r} ${cx - r} ${cy + k} ${cx - r} ${cy} c`,
    `${cx - r} ${cy - k} ${cx - k} ${cy - r} ${cx} ${cy - r} c`,
    `${cx + k} ${cy - r} ${cx + r} ${cy - k} ${cx + r} ${cy} c`,
    'h S',
  ].join('\n');
}

function text(x: number, y: number, str: string, size = 9): string {
  return `BT /F1 ${size} Tf ${x} ${y} Td (${str}) Tj ET`;
}

// Scale: 5 points per foot. Room 80' x 60' at (100, 200).
const PPF = 5;
const RX = 100;
const RY = 200;
const RW = 80 * PPF;
const RH = 60 * PPF;
const parts: string[] = [];
parts.push(`3 w ${RX} ${RY} ${RW} ${RH} re S`); // walls
parts.push(`1 w [6 3] 0 d ${RX + 40 * PPF} ${RY - 6} m ${RX + 40 * PPF} ${RY + RH + 6} l S [] 0 d`); // airwall, overshoots
// Dimension lines with labels, the way CAD and Room Viewer print them.
parts.push(`0.5 w ${RX} ${RY + RH + 20} m ${RX + RW} ${RY + RH + 20} l S`);
parts.push(text(RX + RW / 2 - 18, RY + RH + 23, '80 ft 0 in'));
parts.push(`0.5 w ${RX - 20} ${RY} m ${RX - 20} ${RY + RH} l S`);
parts.push(text(RX - 60, RY + RH / 2, '60 ft 0 in'));
parts.push(`0.5 w ${RX} ${RY - 20} m ${RX + 40 * PPF} ${RY - 20} l S`);
parts.push(text(RX + 20 * PPF - 18, RY - 17, '40 ft 0 in'));
// Two 60" rounds of 8, in the left half.
const tables = [
  { x: RX + 15 * PPF, y: RY + 20 * PPF },
  { x: RX + 15 * PPF, y: RY + 40 * PPF },
];
for (const t of tables) {
  parts.push(`0.75 w ${circle(t.x, t.y, 2.5 * PPF)}`);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const cx = t.x + Math.cos(a) * 3.6 * PPF;
    const cy = t.y + Math.sin(a) * 3.6 * PPF;
    const s = 0.9 * PPF;
    parts.push(`0.5 w ${cx - s} ${cy - s} ${2 * s} ${2 * s} re S`);
  }
}

async function main(): Promise<void> {
  await curvedCornerRoom();
  const pdfjs = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as never;
  const page = await readPdfPageVectors(pdfjs, makePdf(parts.join('\n')), 1);
  check('pdf.js reads the drawn paths', page.paths.length > 20, `${page.paths.length} paths`);
  check(
    'pdf.js reads the labels',
    page.texts.some((t) => t.str.includes('80 ft')),
  );

  check('label "80 ft 0 in" reads as 80 feet', readDimensionLabel('80 ft 0 in') === 80 * UNITS_PER_FOOT);
  check('label 34\' 2" reads', readDimensionLabel(`34' 2"`) === 34 * UNITS_PER_FOOT + 20);
  check('a bare number is not a dimension', readDimensionLabel('12') === null);

  const f = analyzePdfFoundation(page);
  check('vector page is understood', f.ok, f.reason);
  check('scale comes from the labels', f.scale.source === 'dimensions', f.scale.source);
  check('room width 80 ft', near(f.roomWidth / UNITS_PER_FOOT, 80, 0.1), String(f.roomWidth / UNITS_PER_FOOT));
  check('room depth 60 ft', near(f.roomDepth / UNITS_PER_FOOT, 60, 0.1), String(f.roomDepth / UNITS_PER_FOOT));
  check('room is a rectangle', f.roomIsRectangle);
  check('one airwall', f.dividers.length === 1, String(f.dividers.length));
  if (f.dividers[0]) {
    const d = f.dividers[0];
    const len = Math.hypot(d.b.x - d.a.x, d.b.y - d.a.y) / UNITS_PER_FOOT;
    check('airwall is clipped to the walls', near(len, 60, 0.5), len.toFixed(2));
  }
  check('two round tables', f.tables.length === 2, String(f.tables.length));
  check(
    'tables snap to 60" stock',
    f.tables.every((t) => t.stockDiameterIn === 60),
    f.tables.map((t) => t.stockDiameterIn).join(),
  );
  check(
    '8 seats each',
    f.tables.every((t) => t.seats === 8),
    f.tables.map((t) => t.seats).join(),
  );
  check('16 seats in total', foundationSeatCount(f) === 16, String(foundationSeatCount(f)));

  const known = analyzePdfFoundation({ ...page, texts: [] }, { knownRoomWidth: 80 * UNITS_PER_FOOT });
  check(
    'without labels, a typed room width sets the scale',
    known.ok && known.scale.source === 'known-length',
    known.reason,
  );
  check(
    'typed width gives the right depth',
    near(known.roomDepth / UNITS_PER_FOOT, 60, 0.2),
    String(known.roomDepth / UNITS_PER_FOOT),
  );

  // ---------------------------------------------------------------- 2. raster

  // 600 x 400 white image. Two rooms (200 x 240 each) share a wall at x = 300
  // with a door gap. Walls are 6 px black.
  const W = 600;
  const H = 400;
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  function ink(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
  }
  function blank(x0: number, y0: number, x1: number, y1: number): void {
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
      }
  }
  ink(100, 80, 500, 86); // top
  ink(100, 314, 500, 320); // bottom
  ink(100, 80, 106, 320); // left
  ink(494, 80, 500, 320); // right
  ink(297, 80, 303, 320); // party wall
  blank(297, 180, 303, 196); // door in it
  blank(180, 314, 196, 320); // door in the outside wall
  const image = { width: W, height: H, data };

  const one = pickRasterRoom(image, [{ x: 200, y: 200 }], { gapPx: 10 });
  check('one click traces one room', one.ok, one.reason);
  const xs = one.outline.map((p) => p.x);
  const ys = one.outline.map((p) => p.y);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  check('the door gaps do not leak', spanX < 260 && spanY < 260, `${spanX} x ${spanY}`);
  check('left room is about 200 x 240 px', near(spanX, 197, 10) && near(spanY, 237, 10), `${spanX} x ${spanY}`);
  check('a plain room is four corners', one.outline.length === 4, String(one.outline.length));

  const both = pickRasterRoom(
    image,
    [
      { x: 200, y: 200 },
      { x: 400, y: 200 },
    ],
    { gapPx: 10 },
  );
  check('two clicks join both rooms', both.ok, both.reason);
  const bx = both.outline.map((p) => p.x);
  check(
    'joined room spans both',
    near(Math.max(...bx) - Math.min(...bx), 394, 12),
    String(Math.max(...bx) - Math.min(...bx)),
  );
  check('the party wall becomes an airwall', both.dividers.length === 1, String(both.dividers.length));

  const outside = pickRasterRoom(image, [{ x: 20, y: 20 }]);
  check('a click outside every room is refused', !outside.ok);

  // ---------------------------------------------------------------- 3. seating

  function ring(angle: number): { x: number; y: number } | null {
    const blank = createBlankPlan({
      room: { width: 40 * UNITS_PER_FOOT, depth: 40 * UNITS_PER_FOOT },
    });
    if (!blank.ok || !blank.file) throw new Error(blank.reason || 'blank failed');
    const doc = loadBuffer(blank.file, 'new.rv4').document;
    const result = addSeating(doc, indexDocument(doc), {
      kind: 'round',
      table: 'Round 60"',
      chair: 'Chair',
      seats: 4,
      x: 0,
      y: 0,
      angle,
    });
    if (!result.ok || !result.created?.length) return null;
    // The table is placed first; the next placement is the first chair.
    const chair = indexDocument(doc).byId.get(result.created[1]);
    return chair ? nodeCentre(chair) : null;
  }
  const straight = ring(0);
  const turned = ring(45);
  check('round seating places its first chair', !!straight && !!turned);
  if (straight && turned) {
    const a0 = Math.atan2(straight.y, straight.x);
    const a1 = Math.atan2(turned.y, turned.x);
    let diff = ((a1 - a0) * 180) / Math.PI;
    diff = ((diff % 360) + 360) % 360;
    check('the ring turns by the requested angle', near(diff, 45, 3), diff.toFixed(1));
  }

  // ---------------------------------------------------------------- 4. CAD show drawings
  // A Vectorworks seating plan: no dimension labels, tens of thousands of
  // short lines, and every chair a copy of one symbol, some turned 15°.
  {
    const ppf = 18; // 1/4" = 1'
    // A chair 17 in x 21 in with a curved back: most vertices sit on the back.
    const chair: PdfPoint[] = [
      { x: -8.5, y: -10.5 },
      { x: 8.5, y: -10.5 },
      { x: 8.5, y: 6 },
      ...Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * Math.PI;
        return { x: 8.5 * Math.cos(a), y: 6 + 4.5 * Math.sin(a) };
      }),
      { x: -8.5, y: 6 },
    ].map((p) => ({ x: (p.x / 12) * ppf, y: (p.y / 12) * ppf }));
    const copy = (cx: number, cy: number, deg: number): PdfPath => {
      const r = (deg * Math.PI) / 180;
      return {
        points: chair.map((p) => ({ x: cx + p.x * Math.cos(r) - p.y * Math.sin(r), y: cy + p.x * Math.sin(r) + p.y * Math.cos(r) })),
        closed: true,
        curved: true,
        stroked: true,
        filled: false,
        stroke: '#000000',
        fill: '#000000',
        lineWidth: 0.5,
        group: 0,
      };
    };
    const line = (a: PdfPoint, b: PdfPoint, w = 0.5): PdfPath => ({
      points: [a, b],
      closed: false,
      curved: false,
      stroked: true,
      filled: false,
      stroke: '#000000',
      fill: '#000000',
      lineWidth: w,
      group: 0,
    });
    const paths: PdfPath[] = [];
    // Room 100 ft x 60 ft in heavy walls, offset on a big sheet.
    const x0 = 300;
    const y0 = 200;
    const room = [
      { x: x0, y: y0 },
      { x: x0 + 100 * ppf, y: y0 },
      { x: x0 + 100 * ppf, y: y0 + 60 * ppf },
      { x: x0, y: y0 + 60 * ppf },
    ];
    room.forEach((p, i) => paths.push(line(p, room[(i + 1) % 4]!, 4)));
    // Hatching and detail: 30,000 short thin lines, the load that used to take minutes.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 30000; i++) {
      const p = { x: x0 + rand() * 100 * ppf, y: y0 + rand() * 60 * ppf };
      paths.push(line(p, { x: p.x + 3 + rand() * 6, y: p.y + rand() * 3 }));
    }
    // 10 rows of 20 chairs facing down the page, plus two wings turned ±15°.
    const truth: Array<{ x: number; y: number; deg: number }> = [];
    for (let row = 0; row < 10; row++) {
      for (let c = 0; c < 20; c++) truth.push({ x: x0 + (30 + c * 2) * ppf, y: y0 + (50 - row * 3) * ppf, deg: 0 });
      for (let c = 0; c < 6; c++) truth.push({ x: x0 + (8 + c * 2) * ppf, y: y0 + (48 - row * 3 + c * 0.5) * ppf, deg: 15 });
      for (let c = 0; c < 6; c++) truth.push({ x: x0 + (82 + c * 2) * ppf, y: y0 + (48 - row * 3 - c * 0.5) * ppf, deg: -15 });
    }
    for (const t of truth) paths.push(copy(t.x, t.y, t.deg), { ...copy(t.x, t.y, t.deg), closed: false });
    const page = { width: 2600, height: 1600, paths, texts: [] };

    const started = Date.now();
    const f = analyzePdfFoundation(page);
    const took = Date.now() - started;
    check('a 30,000-line show drawing reads in under 10 s', took < 10_000, `${took} ms`);
    check('its room is found', !!f.room, f.reason);
    const chairs = f.blocks[0];
    check('every copy of the chair symbol is one block', chairs?.instances.length === truth.length, `${chairs?.instances.length} of ${truth.length}`);
    check('the chair block is 17 x 21 in', !!chairs && near(chairs.width, (17 / 12) * ppf, 0.5) && near(chairs.depth, (21 / 12) * ppf, 0.5), chairs ? `${chairs.width} x ${chairs.depth}` : undefined);
    check('the scale is guessed as 1/4" = 1\' from the chairs', f.scale.source === 'chairs' && near(f.scale.unitsPerPoint, UNITS_PER_FOOT / 18, 0.01), f.scale.note);
    check('the room comes out 100 x 60 ft', near(f.roomWidth / UNITS_PER_FOOT, 100, 0.5) && near(f.roomDepth / UNITS_PER_FOOT, 60, 0.5), `${f.roomWidth} x ${f.roomDepth}`);
    const turns = new Map<number, number>();
    for (const i of chairs?.instances ?? []) turns.set(Math.round(i.rotation), (turns.get(Math.round(i.rotation)) ?? 0) + 1);
    check('the wings are turned ±15°', turns.get(0) === 200 && turns.get(15) === 60 && turns.get(-15) === 60, JSON.stringify([...turns]));
    check('each copy lands on its spot', !!chairs && truth.every((t) => chairs.instances.some((i) => near(i.x, t.x, 1.5) && near(i.y, t.y, 2))));
    // The curved back is the heavy side: up the page (90°), so they face down.
    check('the chair back is found', chairs?.heavySideDeg !== null && near(chairs?.heavySideDeg ?? 0, 90, 5), String(chairs?.heavySideDeg));
    // Six tables, two of them turned a quarter, and front of house decks set in an L.
    const rect = (cx: number, cy: number, w: number, d: number): PdfPath => ({
      ...line({ x: 0, y: 0 }, { x: 0, y: 0 }),
      points: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => ({ x: x0 + (cx + (i! * w) / 2) * ppf, y: y0 + (cy + (j! * d) / 2) * ppf })),
      closed: true,
    });
    const words = (str: string, x: number, y: number) => ({ str, x: x0 + x * ppf, y: y0 + y * ppf, size: 12, angle: 0, width: 80 });
    const tables = [[10, 5, 6, 2.5], [18, 5, 6, 2.5], [26, 5, 6, 2.5], [34, 5, 6, 2.5], [70, 6, 2.5005, 5.9995], [75, 6, 2.5005, 5.9995]] as const;
    const decks = [[44, 12, 8, 6], [52, 12, 8, 6], [60, 12, 8, 6], [68, 12, 8, 6], [44, 18, 8, 6], [52, 18, 8, 6], [60, 18, 8, 6], [68, 18, 8, 6], [84, 54, 8, 6], [92, 54, 8, 6], [93, 47, 6, 8]] as const;
    const show = analyzePdfFoundation(
      { ...page, paths: [...paths, ...tables.map(([cx, cy, w, d]) => rect(cx, cy, w, d)), ...decks.map(([cx, cy, w, d]) => rect(cx, cy, w, d))], texts: [words("Stage 32' x 12'", 56, 15), words('Front of House', 86, 55)] as never },
      { pointsPerFoot: ppf },
    );
    const six = show.blocks.find((b) => near(b.width / ppf, 6, 0.1) && near(b.depth / ppf, 2.5, 0.1));
    check('tables turned a quarter stay with their block', six?.instances.length === 6 && six.instances.filter((i) => near(Math.abs(i.rotation), 90, 1)).length === 2, JSON.stringify(six));
    const riser = show.stages.filter((st) => st.riser);
    const area = riser.reduce((sum, st) => sum + (st.width * st.depth) / UNITS_PER_FOOT ** 2, 0);
    check('decks in an L are two risers, not one box', riser.length === 2 && near(area, 144, 2), JSON.stringify(show.stages));
    check('a plain stage stays one piece', show.stages.filter((st) => !st.riser).length === 1, JSON.stringify(show.stages));
    const stated = analyzePdfFoundation(page, { pointsPerFoot: 36 });
    check('a stated scale wins', stated.scale.source === 'stated' && near(stated.roomWidth / UNITS_PER_FOOT, 50, 0.5));
  }
  // A chair is drawn facing up the page, and each one must end up looking at its table.
  {
    const turns = new Map<number, number>();
    let next = 1;
    const facings = [0, 90, 180, -90];
    const api = {
      placeGear: async () => ({ ok: true, created: [next++] }),
      batch: async (_kind: string, ids: number[], clockwise: number) => {
        turns.set(ids[0]!, clockwise);
        return { ok: true };
      },
    };
    const foundation = {
      ok: true,
      room: [],
      roomWidth: 6000,
      roomDepth: 6000,
      dividers: [],
      tables: [],
      stages: [],
      screens: [],
      items: facings.map((rotation) => ({ kind: 'chair', x: 0, y: 0, width: 200, depth: 200, rotation })),
    };
    await buildFoundation(api as never, foundation as never, { items: true, chair: 'Banquet Chair' } as never);
    const looks = facings.map((_, i) => ((90 - (turns.get(i + 1) ?? 0)) % 360 + 360) % 360);
    check('chairs from a picture face their table', looks.join() === facings.map((f) => (f + 360) % 360).join(), looks.join());
  }
  // A crescent comes back with its open side, and a room in whole inches.
  {
    const asked: Array<Record<string, unknown>> = [];
    const calls: string[] = [];
    let corners: Array<{ x: number; y: number }> = [];
    const api = {
      buildGroup: async (open: boolean) => (calls.push(open ? 'open' : 'close'), { ok: true }),
      roomCreatePolygon: async (points: typeof corners) => ((corners = points), calls.push('room'), { ok: true }),
      addSeating: async (request: Record<string, unknown>) => {
        asked.push(request);
        if (asked.length === 2) throw new Error('stop');
        return { ok: true };
      },
    };
    const table = { x: 0, y: 0, diameter: 720, stockDiameterIn: 72, seats: 3, chairAngle: 0, chairAngles: [30, 90, 150] };
    const f = {
      ok: true, roomWidth: 7997, roomDepth: 5004, dividers: [], stages: [], screens: [], items: [], tables: [table, table],
      room: [{ x: -3998.5, y: -2502 }, { x: 3998.5, y: -2502 }, { x: 3998.5, y: 2502 }, { x: -3998.5, y: 2502 }],
    };
    const failed = await buildFoundation(api as never, f as never, { newPlan: false, room: true, tables: true, chair: 'C', roundName: () => 'R' } as never)
      .then(() => false, () => true);
    check('a build is one group, closed even when a step throws', failed && calls.join() === 'open,room,close', calls.join());
    check('the room is whole inches', corners[1]!.x - corners[0]!.x === 8000 && corners[2]!.y - corners[1]!.y === 5000, JSON.stringify(corners));
    check('chairs keep the open side of a crescent', JSON.stringify(asked[0]?.bearings) === '[30,90,150]');
  }
  check('1/4" = 1\' is 18 points a foot', parseScaleText('1/4" = 1\'') === 18);
  check('3/16" = 1\'-0" reads', parseScaleText('3/16" = 1\'-0"') === 13.5);
  check('1:48 is the same as 1/4" = 1\'', parseScaleText('1:48') === 18);
  check('1/8in=1ft reads', parseScaleText('1/8in=1ft') === 9);
  check('nonsense is refused', parseScaleText('quarter inch') === null);

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
