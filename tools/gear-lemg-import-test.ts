/**
 * LEMG / Omni PULL SHEET import regression.
 *
 *   npx tsx tools/gear-lemg-import-test.ts [path-to-pull.pdf]
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { importGearPdf } from '../src/gear/import-pdf.js';
import { totalsFor } from '../src/gear/model.js';

const defaultPull = join(
  process.env.HOME || '',
  'Downloads',
  '20260816-19_Electricities_Annual Conference PULL.pdf',
);
const path = process.argv[2] || defaultPull;

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: string) => {
  if (ok) {
    passed++;
    console.log(`  ok  ${name}`);
  } else {
    failed++;
    console.log(` FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

/** One text run on a page: x, y in PDF points. */
type Run = [x: number, y: number, text: string];

/** A minimal PDF with text at exact positions, enough for the importer's geometry. */
function makePdf(pages: Run[][]): Uint8Array {
  const objects: string[] = [];
  const escape = (t: string) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  const kids: string[] = [];
  pages.forEach((runs, i) => {
    const page = 4 + i * 2;
    const content = runs.map(([x, y, t]) => `BT /F1 9 Tf 1 0 0 1 ${x} ${y} Tm (${escape(t)}) Tj ET`).join('\n');
    objects[page] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${page + 1} 0 R >>`;
    objects[page + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    kids.push(`${page} 0 R`);
  });
  objects[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let n = 1; n < objects.length; n++) {
    offsets[n] = out.length;
    out += `${n} 0 obj\n${objects[n]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objects.length; n++) out += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

/**
 * A two-page LEMG pull sheet: sub-rented rows (QTY 0 + S-QTY 20, or S-QTY
 * alone), and a package whose pieces carry on past the page break under
 * "Audio Continued".
 */
async function synthetic() {
  console.log('LEMG pull import · synthetic two-page sheet');
  const header: Run[] = [[19.6, 740, 'QTY'], [50.6, 740, 'S-QTY'], [91.6, 740, 'Product Name']];
  const pdf = makePdf([
    [
      [280, 780, 'PULL SHEET'],
      [290, 766, 'Job # 4321'],
      [65.8, 750, '20260606-11_Example Co_2026 DevCon - General Session'],
      ...header,
      [19.6, 726, 'Audio'],
      [27.1, 705, '0'], [60.3, 705, '20'], [91.6, 705, 'Shure Axient AD4D Dual Wireless Mic Package'],
      [27.1, 690, '4'], [91.6, 690, 'L-Acoustics KIVA II Package'],
      [24.4, 675, '16'], [110, 675, 'L-Acoustics Kiva II Passive Speaker'],
      [27.1, 660, '2'], [63.1, 660, '0'], [91.6, 660, 'L-Acoustics SB15M Package'],
      [15.1, 17, 'Page 1 of 2'],
    ],
    [
      ...header,
      [19.6, 726, 'Audio Continued'],
      [27.1, 705, '4'], [110, 705, 'L-Acoustics SB15M Subwoofer'],
      [19.6, 690, 'Drape'],
      [60.3, 675, '11'], [91.6, 675, "White Valence Tie On 3'H x 10'W"],
      [15.1, 17, 'Page 2 of 2'],
    ],
  ]);
  const [list] = await importGearPdf(pdf, 'synthetic.pdf');
  const audio = list?.departments.find((d) => d.name === 'Audio');
  const drape = list?.departments.find((d) => d.name === 'Drape');
  const find = (name: RegExp) => audio?.items.find((i) => name.test(i.description));
  check('job number', list?.jobNumber === '4321', String(list?.jobNumber));
  check('QTY 0 + S-QTY 20 is 20', find(/AD4D/)?.quantity === 20, String(find(/AD4D/)?.quantity));
  check('package piece keeps its quantity', find(/KIVA II Package/)?.children[0]?.quantity === 16);
  check(
    'pieces after "Audio Continued" stay in the package',
    find(/SB15M Package/)?.children.some((c) => /SB15M Subwoofer/.test(c.description) && c.quantity === 4) === true,
    JSON.stringify(find(/SB15M Package/)),
  );
  check('a blank QTY with S-QTY 11 is 11', drape?.items[0]?.quantity === 11 && !drape.items[0].note, JSON.stringify(drape?.items[0]));
}

async function main() {
  await synthetic();
  if (!existsSync(path)) {
    console.log(`skip: no pull PDF at ${path}`);
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }
  console.log(`LEMG pull import · ${path}`);
  const lists = await importGearPdf(new Uint8Array(readFileSync(path)), path);
  check('one list', lists.length === 1, `got ${lists.length}`);
  const list = lists[0]!;
  check('title from job line', /Electricities/i.test(list.title), list.title);
  check('job number', list.jobNumber === '2508', String(list.jobNumber));
  check('location', /Omni Homestead/i.test(list.location ?? ''), list.location);
  const names = list.departments.map((d) => d.name);
  for (const want of ['Audio', 'Video', 'Lighting', 'Power', 'Scenic', 'Miscellaneous']) {
    check(`dept ${want}`, names.includes(want), names.join(', '));
  }
  const totals = totalsFor(list);
  check('has top-level lines', totals.lines >= 50, String(totals.lines));
  check('has package contents', totals.allLines > totals.lines, String(totals.allLines));
  check('piece count', totals.pieces >= 500, String(totals.pieces));
  const audio = list.departments.find((d) => d.name === 'Audio');
  const wireless = audio?.items.find((i) => /ULXD 8 Pack/i.test(i.description));
  check('Audio ULXD package', Boolean(wireless), wireless?.description);
  check('ULXD has children', (wireless?.children.length ?? 0) >= 5, String(wireless?.children.length));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

void main();
