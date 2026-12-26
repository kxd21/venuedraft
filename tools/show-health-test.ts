/**
 * Show health and the old-show fixes, on a plan laid out like Scott's
 * CP-Dallas show (his file stays on Prince's Mac; this is a stand-in with the
 * same measurements). It runs in `npm test`, so a change that brings back
 * floating drape, mismatched screens or backward chairs fails the build.
 */
import assert from 'node:assert/strict';

import type { Scene, ScenePrimitive } from '../src/format/scene.js';
import { findDuplicateItems } from '../src/format/fix-show.js';
import { readRoom } from '../src/renderer/src/gear3d/placement.js';
import { showHealth } from '../src/renderer/src/gear3d/show-health.js';
import { LED_DEPTH, arcCentreLine, arcChord } from '../src/format/led.js';

const IN = 10;
const FT = 120;

function scene(build: (rect: (owner: string, cx: number, cy: number, w: number, d: number) => number, poly: (owner: string, pts: number[]) => number) => void): Scene {
  let id = 1;
  const prims: ScenePrimitive[] = [];
  const prim = (owner: string, pts: number[], nodeId: number): ScenePrimitive => ({
    id: prims.length + 1,
    nodeId,
    selectId: nodeId,
    type: 'polygon',
    pts,
    color: 0,
    cls: 'RVShape',
    layer: 'furniture',
    discipline: 'Staging',
    owner,
  });
  const poly = (owner: string, pts: number[]) => {
    prims.push(prim(owner, pts, id));
    return id++;
  };
  const rect = (owner: string, cx: number, cy: number, w: number, d: number) =>
    poly(owner, [cx - w / 2, cy - d / 2, cx + w / 2, cy - d / 2, cx + w / 2, cy + d / 2, cx - w / 2, cy + d / 2]);
  build(rect, poly);
  const S = 2000 * IN;
  return { primitives: prims, extent: { minX: -S, minY: -S, maxX: S, maxY: S }, roomExtent: { minX: -S, minY: -S, maxX: S, maxY: S }, counts: {}, inventory: [] };
}

// CP-Dallas: the back line is 6.5 ft panels (778 units) on a 10 ft pitch, so
// 42″ gaps, with square polyline uprights and no circles. The line stops 89
// units (9″) short of a 15' screen at each end, and two
// more of the same screen sit downstage, drawn as front-view squares.
{
  let stackedChair = 0;
  const plan = scene((rect, poly) => {
    const y = 0;
    for (let x0 = -9211; x0 <= 8789; x0 += 1200) {
      const x1 = x0 + 778;
      // The panel and its two square uprights, as one item.
      poly("P&D 8'", [x0 - 16, y - 34, x0 + 16, y - 34, x0 + 16, y - 10, x1 - 16, y - 10, x1 - 16, y - 34, x1 + 16, y - 34, x1 + 16, y + 34, x1 - 16, y + 34, x1 - 16, y + 10, x0 + 16, y + 10, x0 + 16, y + 34, x0 - 16, y + 34]);
    }
    const W = 15 * FT;
    rect("Fastfold 15' x 15' Screen", -(9300 + W / 2), y, W, 28);
    rect("Fastfold 15' x 15' Screen", 9656 + W / 2, y, W, 28);
    rect("Fastfold 15' x 15' Screen", -4000, 3000, 240, 240);
    rect("Fastfold 15' x 15' Screen", 4000, 3000, 240, 240);
    // Rounds of chairs in the audience; one chair turned away, one drawn twice.
    for (let k = 0; k < 4; k++) {
      const tx = -3000 + k * 2000;
      const ty = 9000;
      rect('Round 72"', tx, ty, 720, 720);
      rect('Standard 18"x18"', tx, ty - 500, 180, 180);
      rect('Standard 18"x18"', tx, ty + 500, 180, 180);
    }
    stackedChair = rect('Standard 18"x18"', -3000, 8500, 180, 180);
  });

  const room = readRoom(plan);
  const back = room.drapes.filter((r) => !r.tech);
  assert.equal(back.length, 1, `the back line is one run (${back.length})`);
  const run = back[0]!;
  const xs = run.joints.map((j) => j[0]);
  assert.ok(Math.min(...xs) <= -9299 && Math.max(...xs) >= 9655, `drape meets both screens (${Math.min(...xs)}..${Math.max(...xs)})`);

  const screens = room.items.filter((it) => it.kind === 'screen');
  assert.equal(screens.length, 4);
  for (const s of screens) {
    assert.ok(Math.abs(s.w - 15 * FT) < 1, `screen ${s.id} is 15' wide (${s.w})`);
    assert.ok(s.d <= 30, `screen ${s.id} is thin (${s.d})`);
  }
  const f0 = screens[0]!.facing;
  for (const s of screens) assert.ok(Math.abs(Math.sin(s.facing - f0)) < 1e-6, `screen ${s.id} faces the same way`);

  const stacked = findDuplicateItems(plan);
  assert.deepEqual(stacked.map((s) => s.id), [stackedChair]);
  const health = showHealth(room, stacked);
  const by = (c: string) => health.issues.filter((i) => i.check === c);
  assert.equal(by('drape').length, 0, 'no lone drape');
  assert.equal(by('stacked').length, 1);
  assert.ok(health.score < 100 && health.score > 50, `score ${health.score}`);
}

// A tidy plan scores 100 with nothing to look at; a lone section is listed.
{
  const plan = scene((rect) => {
    rect('Round 72"', 0, 0, 720, 720);
    rect('Standard 18"x18"', 0, -500, 180, 180);
    rect("Window - 5'", 3000, 0, 600, 40);
  });
  const health = showHealth(readRoom(plan), findDuplicateItems(plan));
  assert.equal(health.score, 100);
  assert.deepEqual(health.issues, []);

  // The same chair turned away from the table is a fault, but not when that table is a floor below.
  const turned = scene((rect) => {
    rect('Round 72"', 0, 0, 720, 720);
    rect('Standard 18"x18"', 0, 500, 180, 180);
  });
  const r = readRoom(turned);
  const chair = r.items.find((it) => it.kind === 'chair')!;
  const table = r.items.find((it) => it !== chair)!;
  chair.facing = Math.atan2(chair.y - table.y, chair.x - table.x);
  assert.equal(showHealth(r).issues.length, 1);
  assert.equal(showHealth(r, [], [], new Map([[chair.id, 14 * FT]])).issues.length, 0, 'a table on another floor is not its table');

  const lone = scene((rect) => {
    rect("Pipe and Drape - 10'", 0, 0, 1200, 30);
  });
  const h2 = showHealth(readRoom(lone));
  assert.equal(h2.issues.length, 1);
  assert.equal(h2.issues[0]!.check, 'drape');
}

// LED walls (Prince, Bentley Cesium, Dec 2026). The stage is upstage of the
// room's middle, so every wall faces +y. A curved wing is one item drawn as
// its arc: its ends on y = endY, the middle back by the sag.
{
  const WING = 236.4 * IN; // 12 columns of 500mm
  const curve = (40 * Math.PI) / 180;
  const arc = (poly: (owner: string, pts: number[]) => number, name: string, endX: number, endY: number, side: 'left' | 'right') => {
    const line = arcCentreLine(WING, curve, 24);
    const half = arcChord(WING, curve) / 2;
    // Put the named end (left or right) at (endX, endY).
    const ox = side === 'right' ? endX - half : endX + half;
    const front = line.map((p) => [ox + p.x - (Math.sin(p.angle) * LED_DEPTH) / 2, endY + p.y + (Math.cos(p.angle) * LED_DEPTH) / 2]);
    const back = line.map((p) => [ox + p.x + (Math.sin(p.angle) * LED_DEPTH) / 2, endY + p.y - (Math.cos(p.angle) * LED_DEPTH) / 2]).reverse();
    return poly(name, [...front, ...back].flat());
  };
  const SL = "SL LED Wing 19.7' W x 13.1' H Curved 40°";
  const SR = "SR LED Wing 19.7' W x 13.1' H Curved 40°";
  const centreY = -3000;
  const centreFront = centreY + LED_DEPTH / 2;
  const led = (plan: Scene) => {
    const room = readRoom(plan);
    const h = showHealth(room);
    return { room, h, issues: h.issues.filter((i) => i.check === 'led'), check: h.checks.find((c) => c.id === 'led')! };
  };

  // Wings overlap the centre wall's edges by a foot, standing in front of it
  // with 3 ft clear behind them: fine.
  {
    const plan = scene((rect, poly) => {
      rect("Centre LED Wall 30' x 12'", 0, centreY, 30 * FT, LED_DEPTH);
      const y = centreFront + 3 * FT + LED_DEPTH / 2;
      arc(poly, SL, -15 * FT + FT, y, 'right');
      arc(poly, SR, 15 * FT - FT, y, 'left');
    });
    const { room, issues, check } = led(plan);
    const wing = room.items.find((it) => it.name === SL)!;
    assert.ok(Math.abs(wing.w - arcChord(WING, curve)) < 3 * IN, `the wing's width is its chord (${wing.w})`);
    assert.ok(Math.abs(Math.sin(wing.facing) - 1) < 1e-6, 'the wing faces the room');
    assert.deepEqual(issues, [], 'overlapping wings with a walk gap are fine');
    assert.deepEqual([check.ok, check.total], [3, 3]);
  }

  // Wings butted end to end against the centre wall: one issue at each joint.
  {
    const ids: number[] = [];
    const plan = scene((rect, poly) => {
      ids.push(rect("Centre LED Wall 30' x 12'", 0, centreY, 30 * FT, LED_DEPTH));
      ids.push(arc(poly, SL, -15 * FT, centreY, 'right'));
      ids.push(arc(poly, SR, 15 * FT, centreY, 'left'));
    });
    const { issues, check } = led(plan);
    assert.equal(issues.length, 2, `two joints (${issues.map((i) => i.note).join('; ')})`);
    for (const i of issues) {
      assert.match(i.note, /butt together/);
      assert.ok(i.ids.includes(ids[0]!), 'the centre wall is in each issue');
      assert.ok(Math.abs(Math.abs(i.x) - 15 * FT) < 1.5 * FT && Math.abs(i.y - centreY) < 1.5 * FT, `the issue sits at the joint (${i.x}, ${i.y})`);
    }
    assert.deepEqual([check.ok, check.total], [0, 3]);
  }

  // An old curved wall built column by column: 12 same-named 19.7in pieces.
  {
    const ids: number[] = [];
    const plan = scene((rect) => {
      const col = 19.7 * IN;
      for (let k = 0; k < 12; k++) ids.push(rect("LED Wall 500mm Column", -6 * col + col * (k + 0.5), centreY, col, LED_DEPTH));
    });
    const { issues, check } = led(plan);
    assert.equal(issues.length, 1, `one issue for the whole wall (${issues.map((i) => i.note).join('; ')})`);
    assert.match(issues[0]!.note, /loose columns/);
    assert.deepEqual([...issues[0]!.ids].sort((a, b) => a - b), ids);
    assert.deepEqual([check.ok, check.total], [0, 1]);
  }

  // A one-piece curved wall on its own is fine.
  {
    const plan = scene((_rect, poly) => {
      arc(poly, "Centre LED Wall 19.7' W x 13.1' H Curved 40°", 8 * FT, centreY, 'right');
    });
    const { issues, check, h } = led(plan);
    assert.deepEqual(issues, []);
    assert.deepEqual([check.ok, check.total], [1, 1]);
    assert.equal(h.score, 100);
  }

  // No LED walls: the check looks at nothing and leaves the score alone.
  {
    const plan = scene((rect) => {
      rect('Round 72"', 0, 0, 720, 720);
    });
    const h = showHealth(readRoom(plan));
    assert.equal(h.checks.find((c) => c.id === 'led')!.total, 0);
    assert.equal(h.score, 100);
  }
}

// Scott's plans are full of single 12 ft drape panels beside a stage, a screen
// or another line. Only one floating in the open room is flagged.
{
  const beside = scene((rect) => {
    rect("Riser 6'x8'", 0, 0, 960, 720);
    rect("Pipe and Drape - 12 '", 1200, 0, 1440, 30); // 2 ft off the riser's edge
    rect("Pipe and Drape - 12 '", -1200, 6000, 1440, 30); // floating, nothing within 3 ft
  });
  const h = showHealth(readRoom(beside));
  const lone = h.issues.filter((i) => i.check === 'drape');
  assert.equal(lone.length, 1, 'only the floating panel is flagged');
  assert.ok(lone[0]!.y > 5000, 'the flagged one is the floating panel');
  const drapeCheck = h.checks.find((c) => c.id === 'drape')!;
  assert.equal(drapeCheck.ok, 1);
  assert.equal(drapeCheck.total, 2);

  // Front-view drape symbols ("Run Off Drape ... (FV)") are plan-only: not drawn, not counted.
  const sym = scene((rect) => {
    rect('Run Off Drape for 6x8 (FV)', 0, 0, 1440, 30);
  });
  const rs = readRoom(sym);
  assert.equal(rs.drapes.length, 0);
  assert.equal(showHealth(rs).issues.length, 0);
}

console.log('show health tests passed');

// Steps: the top step meets the deck. Straight steps at the front, angled
// steps on a corner, steps left short, and steps out in the room.
{
  const ids: Record<string, number> = {};
  const plan = scene((rect, poly) => {
    rect("Stage 32' x 12' x 24\"", 0, 0, 32 * FT, 12 * FT);
    ids.good = rect('Stage Steps 24"', 0, -6 * FT - 1.5 * FT, 4 * FT, 3 * FT);
    ids.short = rect('Stage Steps 24"', 10 * FT, -6 * FT - 1.5 * FT - 20 * IN, 4 * FT, 3 * FT);
    // On the corner at 45 degrees, top edge centred on it.
    const [cx, cy, c] = [16 * FT, -6 * FT, Math.SQRT1_2];
    const at = (across: number, out: number) => [cx + c * across + c * out, cy + c * across - c * out];
    ids.corner = poly('Stage Steps 24"', [...at(-2 * FT, 0), ...at(2 * FT, 0), ...at(2 * FT, 3 * FT), ...at(-2 * FT, 3 * FT)]);
    ids.away = rect('Stage Steps 24"', 60 * FT, -60 * FT, 4 * FT, 3 * FT);
  });
  const room = readRoom(plan);
  const health = showHealth(room);
  const steps = health.checks.find((c) => c.id === 'steps')!;
  assert.equal(steps.total, 3, 'steps out in the room are not steps to the stage');
  const flagged = health.issues.filter((i) => i.check === 'steps');
  assert.deepEqual(flagged.map((i) => i.ids[0]), [ids.short]);
  assert.match(flagged[0]!.note, /20 in short of the stage/);
  // With a turn saved in the plan, steps that climb away from the deck are caught.
  const good = room.items.find((it) => it.id === ids.good)!;
  good.turnFromPlan = true;
  good.facing = Math.PI / 2;
  assert.match(showHealth(room).issues.find((i) => i.ids[0] === ids.good)?.note ?? '', /turn them around/);
}
console.log('steps meet the stage: ok');

// What the Floors panel draws: stairs to the next floor are not steps to a stage, and an elevator has a model.
{
  const plan = scene((rect) => {
    rect("Stage 32' x 12' x 24\"", 0, 0, 32 * FT, 12 * FT);
    rect("Staircase 4' x 31'2\" (35 steps)", 0, -12 * FT, 31 * FT, 4 * FT);
    rect("Elevator 7' x 7'", 30 * FT, -30 * FT, 7 * FT, 7 * FT);
  });
  assert.deepEqual(showHealth(readRoom(plan)).issues, []);
}
console.log('floor stairs and elevators need no look: ok');
