/**
 * Bundled layout kits keep their stage inside the room and clear of the tables.
 *
 *   npx tsx tools/layout-kit-stage-test.ts
 *
 * A recipe stage's xFt/yFt is its near-left corner (addStage builds from
 * x..x+width and y..y+depth), not its centre. The banquet kit was written as
 * if it were the centre, so the stage landed off to one side and on top of
 * the front row of tables.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { UNITS_PER_FOOT } from '../src/format/constants.js';
import { createBlankPlan } from '../src/format/blank.js';
import { indexDocument } from '../src/format/edit.js';
import { loadBuffer } from '../src/format/index.js';
import { addSeating } from '../src/format/seating.js';
import { isLayoutRecipe, seatingRequestFromBlock, type LayoutRecipe } from '../src/inventory/layout-recipe.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
/** Chair depth plus a little push-back room, beyond the table edge. */
const CHAIR_RING_FT = 2.5;

let passed = 0;
let failed = 0;
const check = (label: string, ok: boolean, detail = ''): void => {
  if (ok) { passed++; console.log(`  pass  ${label}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? ` — ${detail}` : ''}`); }
};

function tableDiameterFt(name: string | undefined): number {
  const inches = /(\d+(?:\.\d+)?)\s*(?:"|in)/i.exec(name ?? '');
  return inches ? Number(inches[1]) / 12 : 5;
}

for (const file of readdirSync(FIXTURES).filter((f) => f.endsWith('-layout-recipe.json')).sort()) {
  const raw = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8'));
  if (!isLayoutRecipe(raw)) continue;
  const recipe = raw as LayoutRecipe;
  const stages = recipe.stage ?? [];
  if (!stages.length || !recipe.room) continue;
  console.log(`\n${file}\n`);

  const halfW = recipe.room.widthFt / 2;
  const halfD = recipe.room.depthFt / 2;
  for (const [i, s] of stages.entries()) {
    const depth = s.depthFt + (s.back?.depthFt ?? 0);
    const box = { minX: s.xFt, maxX: s.xFt + s.widthFt, minY: s.yFt, maxY: s.yFt + depth };
    check(
      `stage ${i + 1} inside the room`,
      box.minX >= -halfW && box.maxX <= halfW && box.minY >= -halfD && box.maxY <= halfD,
      JSON.stringify(box),
    );

    const clashes: string[] = [];
    for (const block of recipe.seating) {
      if ((block as { kind?: string }).kind !== 'round') continue;
      const b = block as { xFt: number; yFt: number; table?: string };
      const r = tableDiameterFt(b.table) / 2 + CHAIR_RING_FT;
      const nx = Math.max(box.minX, Math.min(b.xFt, box.maxX));
      const ny = Math.max(box.minY, Math.min(b.yFt, box.maxY));
      if ((b.xFt - nx) ** 2 + (b.yFt - ny) ** 2 < r * r) clashes.push(`${b.xFt},${b.yFt}`);
    }
    check(`stage ${i + 1} clear of round tables and their chairs`, !clashes.length, clashes.join(' '));
  }
}

/** Which way a row block's chairs look, plan axes (y up the page, 0 degrees looks up). */
const look = (r: { angle?: number; faceDown?: boolean }): [number, number] => {
  const a = ((r.angle ?? 0) * Math.PI) / 180 + (r.faceDown ? Math.PI : 0);
  return [-Math.sin(a), Math.cos(a)];
};

console.log('\nchairs look at the stage\n');
for (const file of readdirSync(FIXTURES).filter((f) => f.endsWith('-layout-recipe.json')).sort()) {
  const recipe = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as LayoutRecipe;
  if (!isLayoutRecipe(recipe)) continue;
  const stage = recipe.stage?.[0];
  const front = stage
    ? { x: stage.xFt + stage.widthFt / 2, y: stage.yFt + (stage.depthFt + (stage.back?.depthFt ?? 0)) / 2 }
    : { x: 0, y: -(recipe.room?.depthFt ?? 0) / 2 };
  const away = recipe.seating.filter((block) => {
    if (block.kind === 'round') return false;
    const [lx, ly] = look(seatingRequestFromBlock(block, 0, 0, stage));
    return lx * (front.x - block.xFt) + ly * (front.y - block.yFt) <= 0;
  });
  check(file, !away.length, `${away.length} of ${recipe.seating.length} blocks look away`);
}

{
  const bank = { xFt: 0, yFt: 0, chair: 'Chair', table: 'Classroom', kind: 'schoolroom' as const, rows: 1, perRow: 1, expectCount: 1 };
  const deck = { xFt: -8, widthFt: 16, depthFt: 8 };
  const top = seatingRequestFromBlock(bank, 0, 0, { ...deck, yFt: 20 });
  const bottom = seatingRequestFromBlock(bank, 0, 0, { ...deck, yFt: -28 });
  check('a stage at the top of the page turns the same rows up', look(top)[1] > 0 && look(bottom)[1] < 0);
  for (const [name, request] of [['up', top], ['down', bottom]] as const) {
    const blank = createBlankPlan({ room: { width: 60 * UNITS_PER_FOOT, depth: 60 * UNITS_PER_FOOT } });
    const doc = loadBuffer(blank.file!, 'classroom.rv4').document;
    const size = { width: 1.7 * UNITS_PER_FOOT, height: 1.9 * UNITS_PER_FOOT };
    const placed = addSeating(doc, indexDocument(doc), {
      ...request,
      chairSize: size,
      tableSize: { width: 6 * UNITS_PER_FOOT, height: 1.5 * UNITS_PER_FOOT },
    });
    const y = (id: number | undefined): number => {
      const b = indexDocument(doc).byId.get(id!)!.bounds;
      return (b.top + b.bottom) / 2;
    };
    const [table, chair] = placed.created ?? [];
    check(`classroom chairs facing ${name} have their table in front`, placed.ok && (y(table) - y(chair)) * look(request)[1] > 0, placed.reason);
  }
}

{
  // Every chair is copied from the first, which is already turned.
  const blank = createBlankPlan({ room: { width: 60 * UNITS_PER_FOOT, depth: 60 * UNITS_PER_FOOT } });
  const doc = loadBuffer(blank.file!, 'bank.rv4').document;
  const placed = addSeating(doc, indexDocument(doc), {
    kind: 'theatre', x: 0, y: 0, chair: 'Chair', angle: 20, faceDown: true, rows: 2, perRow: 4,
    chairSize: { width: 1.7 * UNITS_PER_FOOT, height: 1.9 * UNITS_PER_FOOT },
  });
  const nodes = indexDocument(doc).byId;
  const turns = (placed.created ?? []).map((id) => Math.round(((-(nodes.get(id)?.angle ?? 0) * 180) / Math.PI + 720) % 360));
  check('every chair in a turned bank is turned once', turns.length === 8 && turns.every((t) => t === 200), turns.join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
