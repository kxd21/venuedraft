/**
 * add_led_wall on a real plan: a curved wall is ONE continuous piece, and
 * wings stand in front of the centre wall's edges with a walk-on gap behind
 * (Prince's Bentley Cesium review, Dec 19).
 *
 *   npx tsx tools/led-wall-plan-test.ts
 */
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Session } from '../src/main/session.js';
import { addLedWall, builtLedWall, elevationOverrides, replaceLedWall, setElevations, openPlanModel, placedItems, removePieces, resetPlanModel } from '../src/main/plan-model.js';
import { applyFullLayoutRecipe, layoutOfPlan } from '../src/inventory/apply-layout.js';
import { rotateNode } from '../src/format/edit.js';
import { walk, UNITS_PER_FOOT, type RVNode } from '../src/format/rv.js';
import { arcChord, arcSag, ledCurveFromName } from '../src/format/led.js';
import { fixturePlanBuffer } from './test-fixture.js';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${!ok && detail ? `\n          ${detail}` : ''}`);
}

const F = UNITS_PER_FOOT;
const dir = mkdtempSync(join(tmpdir(), 'vd-led-'));

async function open(): Promise<Session> {
  resetPlanModel();
  const path = join(dir, `LED ${Math.random().toString(36).slice(2)}.rv4`);
  writeFileSync(path, fixturePlanBuffer({ walls: false }));
  const session = new Session(path, readFileSync(path));
  await openPlanModel(path, session.loaded.document, 'imperial');
  return session;
}

function nameOf(session: Session, id: number): string {
  return placedItems(session.loaded.document).find((it) => it.nodeId === id)?.name ?? '';
}

function nodes(session: Session, ids: number[]): RVNode[] {
  const out = [...walk(session.loaded.document)].filter((n) => ids.includes(n.id));
  return ids.map((id) => out.find((n) => n.id === id)!);
}

const box = (n: RVNode) => ({
  minX: Math.min(n.bounds.left, n.bounds.right),
  maxX: Math.max(n.bounds.left, n.bounds.right),
  minY: Math.min(n.bounds.top, n.bounds.bottom),
  maxY: Math.max(n.bounds.top, n.bounds.bottom),
});

async function main(): Promise<void> {
  console.log('curved wall is one piece');
  {
    const s = await open();
    s.checkpoint();
    const r = addLedWall(s, 0, 0, { panel: 'p2.6-500', columns: 12, rows: 8, name: 'SL LED Wing', curveDeg: 40 });
    s.refresh();
    check('builds', r.ok, (r as { reason?: string }).reason);
    check('one piece, not one per column', r.created?.length === 1, `${r.created?.length}`);
    const [n] = nodes(s, r.created ?? []);
    check('name carries the curve', ledCurveFromName(nameOf(s, n!.id)) === 40, nameOf(s, n!.id));
    const b = box(n!);
    const length = (12 * 500 * 10) / 25.4;
    const rad = (40 * Math.PI) / 180;
    check('spans the chord', Math.abs(b.maxX - b.minX - arcChord(length, rad)) < 1 * F, `${(b.maxX - b.minX) / F} ft`);
    check('as deep as its sag plus the cabinets', Math.abs(b.maxY - b.minY - arcSag(length, rad) - 6 * 10) < 0.5 * F, `${(b.maxY - b.minY) / F} ft`);
    const item = placedItems(s.loaded.document).find((it) => it.nodeId === n!.id);
    check('weight is the whole wall', !!item && Math.abs((item.spec.weightLb ?? 0) - 96 * 17) < 1, `${item?.spec.weightLb}`);
  }

  console.log('wings stand in front of the centre wall with a walk-on gap');
  {
    const s = await open();
    s.checkpoint();
    const r = addLedWall(s, 0, 0, {
      panel: 'p2.6-500',
      columns: 24,
      rows: 14,
      name: 'Center LED Wall',
      wings: { columns: 12, overlapFt: 1, walkGapFt: 3 },
    });
    s.refresh();
    check('builds', r.ok, (r as { reason?: string }).reason);
    check('centre and two wings', r.created?.length === 3, `${r.created?.length}`);
    const [c, sl, sr] = nodes(s, r.created ?? []).map(box);
    check('SL wing on the left', sl!.maxX < 0 && /SL LED Wing/.test(nameOf(s, r.created![1]!)));
    check('SR wing overlaps the centre edge by 1 ft', Math.abs(c!.maxX - sr!.minX - 1 * F) < 2, `${(c!.maxX - sr!.minX) / F}`);
    check('SL wing overlaps the centre edge by 1 ft', Math.abs(sl!.maxX - c!.minX - 1 * F) < 2, `${(sl!.maxX - c!.minX) / F}`);
    check('3 ft walk-on gap behind the wings', Math.abs(sr!.minY - c!.maxY - 3 * F) < 2, `${(sr!.minY - c!.maxY) / F}`);
    check('build list counts the wings', (r.buildList?.[0]?.quantity ?? 0) === 24 * 14 + 2 * 12 * 14, `${r.buildList?.[0]?.quantity}`);

    const curved = addLedWall(s, 0, 60 * F, {
      panel: 'p2.6-500',
      columns: 24,
      rows: 14,
      curveDeg: 20,
      wings: { columns: 12, curveDeg: 30, walkGapFt: 1 },
    });
    check('curved wings build as one piece each', curved.created?.length === 3);
    check('a tight gap warns', (curved.warnings ?? []).some((w) => /walk-on gap/.test(w)), JSON.stringify(curved.warnings));
  }

  {
    // A wall that stands can be read back and built again where it is.
    const s = await open();
    s.checkpoint();
    for (const [curveDeg, turn] of [[0, 0], [30, 90], [-24, 200], [41, -35]] as const) {
      const made = addLedWall(s, 12 * F, 7 * F, { panel: 'p2.6-500', columns: 9, rows: 6, name: 'Main LED Wall', curveDeg, rotationDeg: turn });
      s.refresh();
      const id = made.created![0]!;
      // Turned by hand after it was built, too.
      rotateNode(s.loaded.document, nodes(s, [id])[0]!, Math.PI / 6);
      s.refresh();
      setElevations(s, [id], 240, 'imperial');
      const was = builtLedWall(s, id)!;
      check(`curve ${curveDeg} reads back`, !!was && Math.abs(was.curveDeg - curveDeg) < 0.3 && was.columns === 9 && was.rows === 6 && was.name === 'Main LED Wall', JSON.stringify(was));
      const next = replaceLedWall(s, { panel: was.panel, columns: 9, rows: 8, name: was.name, curveDeg: was.curveDeg, replace: id });
      s.refresh();
      const now = builtLedWall(s, next.created![0]!)!;
      const turned = (((now.rotationDeg - was.rotationDeg) % 360) + 540) % 360 - 180;
      check('and stands where it stood, taller', next.ok && now.rows === 8 && Math.hypot(now.x - was.x, now.y - was.y) < 3 && Math.abs(turned) < 0.3 && Math.abs(now.curveDeg - curveDeg) < 0.4, JSON.stringify([was, now]));
      check('the old wall is gone and its height is kept', !nodes(s, [id])[0] && elevationOverrides(s).some((o) => o.id === next.created![0] && o.elevation === 240));
      removePieces(s, next.created!);
    }
    const wings = addLedWall(s, 0, 0, { panel: 'p2.5-16x9', columns: 8, rows: 8, wings: { columns: 4, curveDeg: 0 } });
    check('a wing off 16:9 does not speak for the center', (wings.warnings ?? []).some((w) => /^Each wing is/.test(w)) && !(wings.warnings ?? []).some((w) => /^The wall is/.test(w)), JSON.stringify(wings.warnings));
  }

  console.log('a wall with wings is edited as one, a copy and a saved layout stay LED walls');
  {
    for (const [curveDeg, wingCurve, turn, toe] of [[0, 20, 0, 0], [20, 30, 180, 10], [-15, -12, 35, 0]] as const) {
      const s = await open();
      s.checkpoint();
      const made = addLedWall(s, 12 * F, 7 * F, {
        panel: 'p2.6-500', columns: 16, rows: 6, name: 'Main LED Wall', curveDeg, rotationDeg: turn,
        wings: { columns: 5, rows: 6, curveDeg: wingCurve, overlapFt: 1.5, walkGapFt: 3, angleDeg: toe },
      });
      s.refresh();
      const lone = addLedWall(s, 12 * F, 60 * F, { panel: 'p2.6-500', columns: 5, rows: 6, name: 'Lobby' });
      s.refresh();
      setElevations(s, made.created!, 240, 'imperial');
      const parts = made.created!.map((id) => builtLedWall(s, id)!);
      check(
        `any part gives the whole wall (curve ${curveDeg})`,
        parts.every((w) => w.name === 'Main LED Wall' && w.columns === 16 && w.wings?.columns === 5 && Math.abs(w.wings.curveDeg! - wingCurve) < 0.3 && Math.abs(w.wings.overlapFt! - 1.5) < 0.06 && Math.abs(w.wings.walkGapFt! - 3) < 0.06 && Math.abs((w.wings.angleDeg ?? 0) - toe) < 0.3),
        JSON.stringify(parts),
      );
      check('a wall of its own has no wings', !builtLedWall(s, lone.created![0]!)!.wings);
      const spots = () => placedItems(s.loaded.document).filter((i) => /LED W/.test(i.name) && !/Lobby/.test(i.name)).map((i) => `${i.name} ${Math.round(i.x / 12)},${Math.round(i.y / 12)}`).sort();
      const before = spots();
      const { name, panel, columns, rows, wings } = parts[1]!;
      const again = replaceLedWall(s, { panel, columns, rows, name, curveDeg: parts[1]!.curveDeg, wings, replace: made.created![1]! });
      s.refresh();
      check('built again from a wing: three pieces, where they stood', again.created?.length === 3 && JSON.stringify(spots()) === JSON.stringify(before), JSON.stringify([before, spots()]));
      check('all as high as they were', again.created!.every((id) => elevationOverrides(s).some((o) => o.id === id && o.elevation === 240)));
      // Onto another plan by a saved layout, through its file.
      const recipe = JSON.parse(JSON.stringify(layoutOfPlan(s)));
      const other = await open();
      const put = applyFullLayoutRecipe(other, recipe, { includeSeating: false, fitToExistingRoom: false });
      other.refresh();
      const there = placedItems(other.loaded.document).filter((i) => /LED/.test(i.name));
      const got = there.map((i) => builtLedWall(other, i.nodeId));
      check('a saved layout brings LED walls, not boxes', put.ok && there.length === 4 && got.every((w) => w?.panel === 'p2.6-500') && got.filter((w) => w?.wings?.columns === 5).length === 3, JSON.stringify([put.reason, got]));
      const near = there.every((i) => recipe.gear.some((g: { name: string; xFt: number; yFt: number }) => g.name === i.name && Math.hypot(g.xFt * F - i.x, g.yFt * F - i.y) < 3));
      check('each where it stood, at its height', near && elevationOverrides(other).filter((o) => o.elevation === 240).length === 3);
    }
  }

  console.log(`\n${passed}/${passed + failed} checks passed`);
  if (failed) process.exit(1);
}

void main();
