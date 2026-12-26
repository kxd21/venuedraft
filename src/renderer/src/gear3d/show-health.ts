/**
 * Show health: what an old plan still gets wrong, read the way the 3D view
 * reads it (Prince, Dec 10). Each check counts what is fine out of what it
 * looked at; the score is their average. The issues are the "Needs a look"
 * list: one row per problem, with the ids to select and a point to jump to.
 *
 * The same checks run in the old-shows survey and in `npm test`, so a change
 * that brings back loose drape or backward chairs shows up in both.
 */
import type { Room3D, Item3D, DrapeRun } from './placement.js';
import { isPlanOnlySymbol } from './recipes.js';
import { LED_DEPTH, arcCentreLine, arcSag, ledCurveFromName } from '../../../format/led.js';

export type HealthCheckId = 'drape' | 'chairs' | 'stacked' | 'models' | 'led' | 'steps' | 'drawings';

export interface HealthIssue {
  check: HealthCheckId;
  /** Objects to select (plan node ids). */
  ids: number[];
  name: string;
  /** Where to look, plan units. */
  x: number;
  y: number;
  /** One short line for the list. */
  note: string;
  /** Steps that only need turning half round: Fix this show can do it. */
  turnAround?: boolean;
}

export interface HealthCheck {
  id: HealthCheckId;
  label: string;
  ok: number;
  total: number;
}

export interface ShowHealth {
  /** 0–100; 100 when nothing needs a look. */
  score: number;
  checks: HealthCheck[];
  issues: HealthIssue[];
}

/** An item drawn twice on the same spot (from fix-show's findDuplicateItems). */
export interface StackedPair {
  id: number;
  keeps: number;
  name: string;
}

/** What the Floors panel calls the stairs it draws between two floors. */
const FLOOR_STAIRS = /^Staircase \d/;

const FT = 120;
/** A drape end this close to a wall, stage, screen or other drape is not floating. */
const ANCHOR = 3 * FT;
const LOOSE_KINDS = new Set(['chair', 'door', 'person', 'plant', 'generic', 'mic-stand', 'stanchion', 'stanchion-rope', 'laptop', 'desk-monitor', 'road-case', 'surround', 'cable-ramp', 'chain-hoist']);
function segDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
const dist = (a: Item3D, b: Item3D) => Math.hypot(a.x - b.x, a.y - b.y);

/** Dining and classroom tables chairs pull up to: not carts or cocktail rounds. */
function isSeatingTable(it: Item3D): boolean {
  return (it.kind.startsWith('table') || it.kind === 'desk') && !/\bcart\b|\bhigh\s*boy|\bcocktail\b/i.test(it.name) && Math.max(it.w, it.d) >= 400;
}

const IN = 10;
/** Narrower than this, an LED piece is one column of a wall (500mm cabinets are 19.7in). */
const LED_COLUMN_MAX = 47 * IN;
/** An LED wall's end this close to another wall's face leaves no walk-on gap. */
const LED_BUTT = 1.5 * FT;

type P = [number, number];

/** One LED wall: a single item, or the touching same-named columns of an old one. */
interface LedWall {
  pieces: Item3D[];
  name: string;
  /** Points along the front face, end to end (each piece's run kept apart). */
  faces: P[][];
  /** The wall's two ends, on the cabinets' centre line. */
  ends: [P, P];
}

/** Front face and ends of one LED item, in plan. */
function ledPieceShape(it: Item3D): { face: P[]; ends: [P, P] } {
  const n: P = [Math.cos(it.facing), Math.sin(it.facing)];
  const u: P = [n[1], -n[0]];
  const at = (x: number, y: number): P => [it.x + u[0] * x + n[0] * y, it.y + u[1] * x + n[1] * y];
  const deg = it.w < LED_COLUMN_MAX ? null : ledCurveFromName(it.name);
  if (deg === null) {
    const front = it.d / 2;
    return { face: [at(-it.w / 2, front), at(it.w / 2, front)], ends: [at(-it.w / 2, 0), at(it.w / 2, 0)] };
  }
  // One continuous curved wall: w is the chord. Find the panel length along
  // the curve whose chord that is, then walk the arc (its ends sit on y = 0,
  // the middle back by the sag for a positive curve).
  const c = (deg * Math.PI) / 180;
  const length = (it.w * Math.abs(c)) / (2 * Math.sin(Math.abs(c) / 2));
  const sag = arcSag(length, c);
  const shift = Math.sign(c) * sag / 2;
  const pts = arcCentreLine(length, c, 16);
  const face = pts.map((p) => at(p.x - (Math.sin(p.angle) * LED_DEPTH) / 2, p.y + shift + (Math.cos(p.angle) * LED_DEPTH) / 2));
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  return { face, ends: [at(a.x, a.y + shift), at(b.x, b.y + shift)] };
}

/**
 * LED walls as the crew builds them. Old plans drew a curved wall as one
 * narrow item per 500mm column, all with the same name: pieces that touch are
 * one wall (two wings can share a name, so the chains are kept apart).
 */
function ledWalls(items: Item3D[]): LedWall[] {
  const leds = items.filter((it) => it.kind === 'led-wall');
  const out: LedWall[] = [];
  const columns = new Map<string, Item3D[]>();
  for (const it of leds) {
    if (it.w < LED_COLUMN_MAX) columns.set(it.name, [...(columns.get(it.name) ?? []), it]);
    else out.push({ pieces: [it], name: it.name, ...wallShape([it]) });
  }
  for (const list of columns.values()) {
    const left = new Set(list);
    while (left.size) {
      const chain: Item3D[] = [left.values().next().value!];
      left.delete(chain[0]!);
      for (let i = 0; i < chain.length; i++) {
        for (const o of [...left]) {
          if (Math.hypot(o.x - chain[i]!.x, o.y - chain[i]!.y) <= Math.max(o.w, chain[i]!.w) * 1.6) {
            chain.push(o);
            left.delete(o);
          }
        }
      }
      out.push({ pieces: chain, name: chain[0]!.name, ...wallShape(chain) });
    }
  }
  return out;
}

function wallShape(pieces: Item3D[]): { faces: P[][]; ends: [P, P] } {
  const shapes = pieces.map(ledPieceShape);
  if (shapes.length === 1) return { faces: [shapes[0]!.face], ends: shapes[0]!.ends };
  // A chain's ends are its two column ends furthest apart.
  const all = shapes.flatMap((s) => s.ends);
  let ends: [P, P] = [all[0]!, all[1]!];
  let far = -1;
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const d = Math.hypot(all[i]![0] - all[j]![0], all[i]![1] - all[j]![1]);
      if (d > far) {
        far = d;
        ends = [all[i]!, all[j]!];
      }
    }
  return { faces: shapes.map((s) => s.face), ends };
}

/** Nearest point on a wall's front face to p. */
function nearestOnFace(wall: LedWall, p: P): { at: P; dist: number } {
  let best: { at: P; dist: number } = { at: wall.faces[0]![0]!, dist: Infinity };
  for (const face of wall.faces) {
    for (let i = 0; i + 1 < face.length; i++) {
      const [a, b] = [face[i]!, face[i + 1]!];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
      const at: P = [a[0] + t * dx, a[1] + t * dy];
      const dist = Math.hypot(p[0] - at[0], p[1] - at[1]);
      if (dist < best.dist) best = { at, dist };
    }
  }
  return best;
}

/** Which side of the stage a wall's name puts it on. */
function ledSide(name: string): 'left' | 'right' | null {
  if (/\b(?:cent(?:er|re))\b/i.test(name)) return null;
  if (/\b(?:SL|DSL|USL|left)\b/i.test(name)) return 'left';
  return /\b(?:SR|DSR|USR|right)\b/i.test(name) ? 'right' : null;
}

/**
 * One side wall built in two pieces, a straight run flowing into a curved
 * wing: the same side's walls, meeting end to end. That is not a wing butted
 * against the centre wall.
 */
function ledRunsOn(a: LedWall, b: LedWall): boolean {
  const side = ledSide(a.name);
  if (!side || side !== ledSide(b.name)) return false;
  return a.ends.some((p) => b.ends.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= LED_BUTT));
}

/** Steps this far from the deck are not steps to it. */
const STEPS_NEAR = 6 * FT;
/** The top step sits against the deck; more than this is a hole to step over. */
const STEPS_GAP = 9 * IN;

/** Distance from a point to an item's outline, 0 inside it. */
function distToItem(it: Item3D, p: P): number {
  const pts = it.outline.map(([x, y]): P => [it.x + x, it.y + y]);
  if (pts.length < 3) return Math.max(0, Math.hypot(p[0] - it.x, p[1] - it.y) - Math.min(it.w, it.d) / 2);
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = [pts[j]!, pts[i]!];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return inside ? 0 : best;
}

/** Two items this far apart in height stand on different floors. */
const OTHER_FLOOR = 6 * FT;

/** `levels`: how high each item stands, on a plan with floors. A chair upstairs has nothing to do with the table below it. */
export function showHealth(
  room: Room3D,
  stacked: StackedPair[] = [],
  backward: Array<{ id: number; name: string }> = [],
  levels?: ReadonlyMap<number, number>,
): ShowHealth {
  const sameFloor = (a: Item3D, b: Item3D): boolean => Math.abs((levels?.get(a.id) ?? 0) - (levels?.get(b.id) ?? 0)) < OTHER_FLOOR;
  const issues: HealthIssue[] = [];
  const byId = new Map(room.items.map((it) => [it.id, it]));

  // Drape: a section that joins no other, and touches nothing, floats in the
  // room. A single 12 ft panel hiding a wall, flanking a screen, closing off a
  // stage or running into another line (Scott's plans have thousands) is fine.
  const anchors = (run: DrapeRun, p: P): boolean => {
    for (const o of room.drapes) {
      if (o === run) continue;
      for (let k = 0; k < o.joints.length - 1; k++) if (segDist(p, o.joints[k]!, o.joints[k + 1]!) <= ANCHOR) return true;
    }
    for (const w of [...room.walls, ...room.partitions]) if (segDist(p, [w.x0, w.y0], [w.x1, w.y1]) <= ANCHOR) return true;
    for (const it of room.items) {
      if (LOOSE_KINDS.has(it.kind) || it.kind.startsWith('table') || it.kind === 'desk') continue;
      if (Math.hypot(p[0] - it.x, p[1] - it.y) - Math.max(it.w, it.d) / 2 <= ANCHOR) return true;
    }
    return false;
  };
  let sections = 0;
  let lone = 0;
  for (const run of room.drapes) {
    sections += run.sectionIds.length;
    if (run.sectionIds.length !== 1) continue;
    const [a, b] = [run.joints[0]!, run.joints[run.joints.length - 1]!];
    if (anchors(run, a) || anchors(run, b)) continue;
    lone++;
    issues.push({
      check: 'drape',
      ids: [...run.sectionIds],
      name: run.sectionNames[0] ?? 'Drape',
      x: (a[0] + b[0]) / 2,
      y: (a[1] + b[1]) / 2,
      note: 'Drape section stands alone',
    });
  }

  // Chairs: the nearest table within 6 ft should be in front of the chair.
  // Chairs with no table (theatre rows) should face the stage: the side of
  // the room in front of them, not more than 80 degrees off. Chairs on a deck
  // are panel seats and face the audience instead.
  const tables = room.items.filter(isSeatingTable);
  const decks = room.items.filter((it) => it.kind === 'riser');
  const onDeck = (c: Item3D): boolean =>
    decks.some((d) => {
      if (!sameFloor(c, d)) return false;
      const dx = c.x - d.x;
      const dy = c.y - d.y;
      const along = dx * Math.cos(d.facing) + dy * Math.sin(d.facing);
      const across = -dx * Math.sin(d.facing) + dy * Math.cos(d.facing);
      return Math.abs(along) <= d.d / 2 && Math.abs(across) <= d.w / 2;
    });
  let chairs = 0;
  let away = 0;
  /** Counts a table-less chair against the stage; true when it was looked at. */
  const faceStage = (c: Item3D): boolean => {
    const st = room.stage;
    if (!st || onDeck(c)) return false;
    if (decks.length && !decks.some((d) => sameFloor(c, d))) return false;
    const want = Math.atan2(st[1] - c.y, st[0] - c.x);
    const off = Math.abs(Math.atan2(Math.sin(c.facing - want), Math.cos(c.facing - want)));
    chairs++;
    if (off <= (80 * Math.PI) / 180) return true;
    away++;
    issues.push({
      check: 'chairs',
      ids: [c.id],
      name: c.name,
      x: c.x,
      y: c.y,
      note: off >= (100 * Math.PI) / 180 ? 'Chair faces away from the stage' : 'Chair faces sideways to the stage',
    });
    return true;
  };
  for (const c of room.items) {
    if (c.kind !== 'chair') continue;
    let best: Item3D | null = null;
    for (const t of tables) if (sameFloor(c, t) && (!best || dist(c, t) < dist(c, best))) best = t;
    if (!best || dist(c, best) > 6 * FT) {
      faceStage(c);
      continue;
    }
    chairs++;
    const dot = Math.cos(c.facing) * (best.x - c.x) + Math.sin(c.facing) * (best.y - c.y);
    if (dot >= 0) continue;
    away++;
    issues.push({ check: 'chairs', ids: [c.id], name: c.name, x: c.x, y: c.y, note: `Chair faces away from ${best.name}` });
  }

  // Stacked: the same item drawn twice on one spot.
  for (const s of stacked) {
    const it = byId.get(s.id) ?? byId.get(s.keeps);
    issues.push({
      check: 'stacked',
      ids: [s.id],
      name: s.name,
      x: it?.x ?? 0,
      y: it?.y ?? 0,
      note: 'Drawn twice on the same spot',
    });
  }

  // Drawings: consoles, chairs and lecterns the library drew upside down.
  for (const b of backward) {
    const it = byId.get(b.id);
    issues.push({ check: 'drawings', ids: [b.id], name: b.name, x: it?.x ?? 0, y: it?.y ?? 0, note: 'Drawn backwards on the plan' });
  }

  // Models: gear the 3D view can only draw as a plain box.
  let modelled = 0;
  let looked = 0;
  for (const it of room.items) {
    // Plan-only symbols, and tabletop things under a foot (bowls, phones), are
    // fine as they are.
    if (isPlanOnlySymbol(it.name) || Math.max(it.w, it.d) < 12 * 10) continue;
    looked++;
    if (it.kind !== 'generic') {
      modelled++;
      continue;
    }
    issues.push({ check: 'models', ids: [it.id], name: it.name, x: it.x, y: it.y, note: 'Shows as a plain box in 3D' });
  }

  // LED: wings stand in front of the centre wall, overlapping its edge, with a
  // walk-on gap behind them (Prince, Bentley Cesium, Dec 2026): an end of one
  // wall right against another's face means they butt together. And a curved
  // wall is one item now, not a column per 500mm cabinet.
  const walls = ledWalls(room.items);
  const flagged = new Set<LedWall>();
  for (const wall of walls) {
    if (wall.pieces.length < 3 || wall.pieces.some((p) => p.w >= LED_COLUMN_MAX)) continue;
    flagged.add(wall);
    const n = wall.pieces.length;
    issues.push({
      check: 'led',
      ids: wall.pieces.map((p) => p.id),
      name: wall.name,
      x: wall.pieces.reduce((a, p) => a + p.x, 0) / n,
      y: wall.pieces.reduce((a, p) => a + p.y, 0) / n,
      note: 'Curved LED wall is built from loose columns: rebuild it as one curved wall',
    });
  }
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const [a, b] = [walls[i]!, walls[j]!];
      let joint: { end: P; at: P; dist: number } | null = null;
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        for (const end of from.ends) {
          const hit = nearestOnFace(to, end);
          if (hit.dist <= LED_BUTT && (!joint || hit.dist < joint.dist)) joint = { end, ...hit };
        }
      }
      if (!joint || ledRunsOn(a, b)) continue;
      flagged.add(a);
      flagged.add(b);
      issues.push({
        check: 'led',
        ids: [...a.pieces, ...b.pieces].map((p) => p.id),
        name: a.name === b.name ? a.name : `${a.name} / ${b.name}`,
        x: (joint.end[0] + joint.at[0]) / 2,
        y: (joint.end[1] + joint.at[1]) / 2,
        note: 'LED walls butt together: set the wing in front with a walk-on gap',
      });
    }
  }

  // Steps: the top step meets the deck it climbs to. Angled steps at a stage
  // corner were left short of the deck and facing the wrong way more than once
  // (Bentley Cesium, Dec 2026).
  let steps = 0;
  let badSteps = 0;
  for (const s of room.items) {
    // The stairs from floor to floor do not climb to a stage.
    if (s.kind !== 'stairs' || FLOOR_STAIRS.test(s.name)) continue;
    const near = decks.filter((d) => sameFloor(s, d) && Math.hypot(d.x - s.x, d.y - s.y) < STEPS_NEAR + Math.hypot(d.w, d.d) / 2 + Math.hypot(s.w, s.d) / 2);
    const gap = (dir: number, half: number): number => {
      const edge: P = [s.x + Math.cos(dir) * half, s.y + Math.sin(dir) * half];
      return Math.min(Infinity, ...near.map((d) => distToItem(d, edge)));
    };
    const top = gap(s.facing + Math.PI, s.d / 2);
    const foot = gap(s.facing, s.d / 2);
    const sides = Math.min(gap(s.facing + Math.PI / 2, s.w / 2), gap(s.facing - Math.PI / 2, s.w / 2));
    const best = Math.min(top, foot, sides);
    if (best > STEPS_NEAR) continue;
    steps++;
    // Only a turn saved in the plan says which way they climb; a guess does not.
    const wrongWay = s.turnFromPlan === true && top > STEPS_GAP && foot <= STEPS_GAP;
    if (best <= STEPS_GAP && !wrongWay) continue;
    badSteps++;
    issues.push({
      check: 'steps',
      ids: [s.id],
      name: s.name,
      x: s.x,
      y: s.y,
      note: wrongWay ? 'Steps climb away from the stage: turn them around' : `Steps stop ${Math.round(best / IN)} in short of the stage`,
      ...(wrongWay ? { turnAround: true } : {}),
    });
  }

  const checks: HealthCheck[] = [
    { id: 'drape', label: 'Drape joined', ok: sections - lone, total: sections },
    { id: 'chairs', label: 'Chairs facing forward', ok: chairs - away, total: chairs },
    { id: 'stacked', label: 'Nothing drawn twice', ok: room.items.length - stacked.length, total: room.items.length },
    { id: 'models', label: 'Gear with a 3D model', ok: modelled, total: looked },
    { id: 'led', label: 'LED walls built right', ok: walls.length - flagged.size, total: walls.length },
    { id: 'steps', label: 'Steps meet the stage', ok: steps - badSteps, total: steps },
    { id: 'drawings', label: 'Drawn the right way round', ok: 0, total: backward.length },
  ];
  const counted = checks.filter((c) => c.total > 0);
  const score = counted.length ? Math.floor((100 * counted.reduce((n, c) => n + c.ok / c.total, 0)) / counted.length) : 100;
  // Issues name things as the plan calls them.
  const called = new Map(room.items.flatMap((it) => (it.called ? [[it.id, it.called] as const] : [])));
  for (const issue of issues) issue.name = called.get(issue.ids[0]!) ?? issue.name;
  return { score: issues.length ? Math.min(score, 99) : 100, checks, issues };
}
