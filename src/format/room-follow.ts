/**
 * What moves with a wall: its doors, its dimensions, and the lines that end on it.
 *
 * A Room Viewer plan holds none of these relationships. A ballroom's doors are
 * placed shapes, its dimensions are a line and a loose number, its air walls
 * are lines that stop where the wall happens to be. Moving only the wall left
 * all of them standing where it used to be, saying the old size. So the ties
 * are read off the drawing: a door sits on a wall, a dimension ends level with
 * one, an air wall stops at one. Anything that does not clearly belong to a
 * wall that moved is left exactly as it was.
 */

import { formatDistance } from './annotate.js';
import { shapeName } from './definition.js';
import {
  alignedDimension,
  arcDimension,
  diameterDimension,
  dimensionCorners,
  radiusDimension,
  type DimensionDrawing,
} from './dimension.js';
import { renderDimension } from './dimension-render.js';
import { deleteNode, indexDocument, moveNode, relabelNode, rotateNode, setPoints } from './edit.js';
import { labelHalfBox } from './latin1.js';
import { arcOf, containsPoint, flattenWall, roomBounds, wallLength, type RoomModel, type WallSegment } from './room.js';
import { UNITS_PER_FOOT, walk, type Point, type RVDocument, type RVNode } from './rv.js';
import { formatLength, parseLength, type UnitSystem } from './units.js';

/** How far a hand-drawn end may be from the wall it is meant to touch: six inches. */
const TOUCH = 60;
/** How far off a wall its dimension may stand: twenty feet. */
const DIMENSION_REACH = 20 * UNITS_PER_FOOT;
/** Drawn by VenueDraft, so expected to the tenth of an inch. */
const EXACT = 2;
/** A line across a corner is part of the corner when both ends are this close to it. */
const CORNER_REACH = 12 * UNITS_PER_FOOT;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
const times = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const same = (a: Point, b: Point): boolean => distance(a, b) < 1e-6;

/** Direction, right-hand (outward) normal and length of a wall's straight run. */
function frame(a: Point, b: Point): { u: Point; n: Point; length: number } | null {
  const length = distance(a, b);
  if (length < 1e-6) return null;
  const u = times(sub(b, a), 1 / length);
  return { u, n: { x: u.y, y: -u.x }, length };
}

/** A name that belongs in a wall. */
export function sitsInWall(name: string | undefined): boolean {
  return !!name && /\b(doors?|openings?|window)\b/i.test(name) && !/laptop|computer|\bpc\b/i.test(name);
}

// ---------------------------------------------------------------------------
// A dimension and its number
// ---------------------------------------------------------------------------

/** The words a label shows, without the font name the format keeps beside them. */
function labelText(node: RVNode): string {
  return node.labels[node.labels.length - 1] ?? '';
}

function isNumber(node: RVNode): boolean {
  return node.cls === 'RVLabel' && node.points.length > 0 && parseLength(labelText(node)) != null;
}

/**
 * The number that belongs to a dimension line.
 *
 * The format stores them as two loose objects. They are one dimension when the
 * number sits on the middle of the line; a little off the middle, it also has
 * to say the line's length.
 */
export function dimensionNumber(line: RVNode, labels: readonly RVNode[]): RVNode | null {
  if (line.cls !== 'RVDimensionLine' || line.points.length < 2) return null;
  const [a, b] = line.points;
  const mid = middle(a, b);
  const length = distance(a, b);
  let best: RVNode | null = null;
  let bestAt = Infinity;
  for (const label of labels) {
    if (!isNumber(label)) continue;
    const away = distance(label.points[0], mid);
    if (away >= bestAt || away > 2 * TOUCH) continue;
    const says = parseLength(labelText(label)) ?? parseLength(labelText(label), 'metric');
    const agrees = says != null && Math.abs(says - length) <= Math.max(TOUCH, length * 0.02);
    if (away > 10 && !agrees) continue;
    best = label;
    bestAt = away;
  }
  return best;
}

/**
 * Adds the other half of every dimension in a selection: the number for a
 * line, the line for a number, so a move or a delete takes both.
 */
export function withDimensionParts(doc: RVDocument, ids: readonly number[]): number[] {
  const wanted = new Set(ids);
  const lines: RVNode[] = [];
  const labels: RVNode[] = [];
  for (const node of walk(doc)) {
    if (node.cls === 'RVDimensionLine') lines.push(node);
    else if (node.cls === 'RVLabel') labels.push(node);
  }
  if (![...lines, ...labels].some((n) => wanted.has(n.id))) return [...ids];
  const numbers = new Map(lines.map((line) => [line, dimensionNumber(line, labels)]));
  const out = [...ids];
  for (const [line, number] of numbers) {
    if (!number) continue;
    const f = frame(line.points[0], line.points[1]);
    if (!f) continue;
    // The short lines from a room dimension back to its wall: square to it,
    // starting at its ends, with no number of their own.
    const witness = lines.filter(
      (other) =>
        other !== line &&
        !numbers.get(other) &&
        other.points.length === 2 &&
        other.points.some((p) => line.points.some((end) => distance(p, end) <= EXACT)) &&
        Math.abs(dot(sub(other.points[1], other.points[0]), f.u)) <= EXACT,
    );
    const parts = [line, number, ...witness];
    if (!parts.some((n) => wanted.has(n.id))) continue;
    for (const part of parts) {
      if (wanted.has(part.id)) continue;
      wanted.add(part.id);
      out.push(part.id);
    }
  }
  return out;
}

/** The text a dimension should carry once its length changed, in the style it had. */
function renumber(text: string, before: number, after: number): string | null {
  const says = parseLength(text);
  if (says == null) return null;
  const metric = /\d\s*(mm|cm|m)\s*$/i.test(text);
  // Rounded to the inch it still names the same line; a number typed over it
  // keeps its difference rather than being corrected without a word.
  const next = Math.abs(says - before) <= 20 ? after : Math.max(0, says + (after - before));
  if (metric) return formatLength(next, 'metric');
  return /'/.test(text) ? formatLength(next, 'imperial') : formatDistance(next, 'imperial');
}

function setNumber(doc: RVDocument, label: RVNode, by: Point, before: number, after: number): void {
  moveNode(doc, label, by.x, by.y);
  if (Math.abs(after - before) < 0.5) return;
  const text = renumber(labelText(label), before, after);
  if (text && text !== labelText(label)) relabelNode(doc, label, text);
}

// ---------------------------------------------------------------------------
// The dimensions "Dimension the room" draws
// ---------------------------------------------------------------------------

/** How far the doors of a wall stand out past it. */
function doorReach(doc: RVDocument, wall: WallSegment): number {
  const length = distance(wall.start, wall.end);
  if (length < 1) return 0;
  const u = { x: (wall.end.x - wall.start.x) / length, y: (wall.end.y - wall.start.y) / length };
  const out = { x: u.y, y: -u.x };
  let reach = 0;
  for (const node of walk(doc)) {
    if (node.cls !== 'RVShape' || !node.labels.some((name) => /\bdoors?\b/i.test(name))) continue;
    const b = node.bounds;
    const corners = [
      { x: b.left, y: b.top },
      { x: b.right, y: b.top },
      { x: b.right, y: b.bottom },
      { x: b.left, y: b.bottom },
    ].map((p) => sub(p, wall.start));
    const away = corners.map((p) => dot(p, out));
    const near = Math.min(...away);
    const far = Math.max(...away);
    const along = dot({ x: (corners[0]!.x + corners[2]!.x) / 2, y: (corners[0]!.y + corners[2]!.y) / 2 }, u);
    // In this wall: it touches the line and lies along it.
    if (along < 0 || along > length || near > 6 * TOUCH || far <= 0 || far > 10 * UNITS_PER_FOOT) continue;
    if (near < -10 * UNITS_PER_FOOT) continue;
    reach = Math.max(reach, far);
  }
  return reach;
}

/** Room for the number between the line and the wall, whichever way the wall runs. */
export function roomDimensionOffset(doc: RVDocument, wall: WallSegment, units: UnitSystem): number {
  const f = frame(wall.start, wall.end);
  if (!f) return 2 * UNITS_PER_FOOT;
  let height = 90;
  for (const node of walk(doc)) {
    if (node.cls === 'RVLabel' && node.font?.height) {
      height = node.font.height;
      break;
    }
  }
  const box = labelHalfBox(formatDistance(f.length, units), height);
  // The number is written level, so beside an upright wall it needs half its
  // width, and beside a level one only half its height. A foot of air keeps it
  // off the wall on screen, where small text is drawn a little larger.
  const needs = box.halfWidth * Math.abs(f.n.x) + box.halfHeight * Math.abs(f.n.y) + 120 + doorReach(doc, wall);
  return Math.max(2 * UNITS_PER_FOOT, Math.ceil(needs / 10) * 10);
}

/** One wall's dimension as VenueDraft draws it. */
export function wallDimension(doc: RVDocument, wall: WallSegment, units: UnitSystem): DimensionDrawing | null {
  if (wall.virtual) return null;
  if (wall.bulge) return radiusDimension(wall, units);
  return alignedDimension(wall.start, wall.end, -roomDimensionOffset(doc, wall, units), units);
}

interface WallDimension {
  nodes: RVNode[];
  main: RVNode;
  label: RVNode;
  /** Distance outside a straight wall; absent for a curve's callout. */
  offset?: number;
  witness?: [RVNode, RVNode];
  callout?: 'radius' | 'diameter' | 'arc';
}

interface Loose {
  lines: RVNode[];
  polys: RVNode[];
  labels: RVNode[];
}

const joins = (node: RVNode, a: Point, b: Point): boolean =>
  node.points.length === 2 &&
  ((distance(node.points[0], a) <= EXACT && distance(node.points[1], b) <= EXACT) ||
    (distance(node.points[0], b) <= EXACT && distance(node.points[1], a) <= EXACT));

/** Every dimension VenueDraft drew for one wall, at whatever distance it was drawn. */
function dimensionsOfWall(wall: WallSegment, loose: Loose, units: UnitSystem, taken: Set<RVNode> = new Set()): WallDimension[] {
  const out: WallDimension[] = [];
  if (wall.bulge) {
    for (const system of [units, units === 'metric' ? 'imperial' : 'metric'] as UnitSystem[]) {
      for (const [callout, drawing] of [
        ['radius', radiusDimension(wall, system)],
        ['diameter', diameterDimension(wall, system)],
        ['arc', arcDimension(wall, system)],
      ] as const) {
        if (!drawing) continue;
        const label = loose.labels.find((n) => labelText(n) === drawing.text && distance(n.points[0], drawing.at) <= EXACT);
        const points = drawing.lines[0];
        const main = [...loose.lines, ...loose.polys].find(
          (n) =>
            n.points.length === points.length &&
            distance(n.points[0], points[0]) <= EXACT &&
            distance(n.points[n.points.length - 1], points[points.length - 1]) <= EXACT,
        );
        if (label && main) out.push({ nodes: [main, label], main, label, callout });
      }
      if (out.length) return out;
    }
    return out;
  }
  const f = frame(wall.start, wall.end);
  if (!f) return out;
  for (const line of loose.lines) {
    if (line.points.length !== 2) continue;
    const offset = dot(sub(line.points[0], wall.start), f.n);
    if (Math.abs(offset) < EXACT || Math.abs(offset) > DIMENSION_REACH) continue;
    const a = add(wall.start, times(f.n, offset));
    const b = add(wall.end, times(f.n, offset));
    if (!joins(line, a, b)) continue;
    // Two walls in one line meet with a lead each in the very same place, so
    // the one already given to the neighbour is a last resort.
    const lead = (at: Point, end: Point, not?: RVNode): RVNode | undefined => {
      const fits = loose.lines.filter((n) => n !== line && n !== not && joins(n, at, end));
      return fits.find((n) => !taken.has(n)) ?? fits[0];
    };
    const from = lead(wall.start, a);
    const to = lead(wall.end, b, from);
    const label = dimensionNumber(line, loose.labels);
    if (!from || !to || !label) continue;
    taken.add(from).add(to);
    out.push({ nodes: [line, from, to, label], main: line, label, offset, witness: [from, to] });
  }
  return out;
}

function looseParts(doc: RVDocument): Loose {
  const out: Loose = { lines: [], polys: [], labels: [] };
  for (const node of walk(doc)) {
    if (node.cls === 'RVDimensionLine' && node.points.length === 2) out.lines.push(node);
    else if (node.cls === 'RVSegmentPoly' && node.points.length > 2) out.polys.push(node);
    else if (node.cls === 'RVLabel' && node.points.length) out.labels.push(node);
  }
  return out;
}

/** Takes objects out of the plan, whatever order they are held in. */
function removeNodes(doc: RVDocument, nodes: Iterable<RVNode>): void {
  for (const node of new Set(nodes)) deleteNode(doc, indexDocument(doc), node);
}

/** The corner angles drawn for a room that is not square. */
function drawnCornerAngles(room: RoomModel, loose: Loose): RVNode[] {
  const out: RVNode[] = [];
  for (const drawing of dimensionCorners(room)) {
    const label = loose.labels.find((n) => labelText(n) === drawing.text && distance(n.points[0], drawing.at) <= EXACT);
    if (!label) continue;
    out.push(label);
    const [curve, ...rays] = drawing.lines;
    const arc = loose.polys.find(
      (n) => distance(n.points[0], curve[0]) <= EXACT && distance(n.points[n.points.length - 1], curve[curve.length - 1]) <= EXACT,
    );
    if (arc) out.push(arc);
    for (const ray of rays) {
      const line = loose.lines.find((n) => joins(n, ray[0], ray[1]));
      if (line) out.push(line);
    }
  }
  return out;
}

/**
 * Takes out the dimensions a room already carries, so drawing them again
 * replaces the set instead of printing one number over another.
 */
export function clearRoomDimensions(doc: RVDocument, room: RoomModel, units: UnitSystem, only?: WallSegment, callout?: WallDimension['callout']): number {
  const loose = looseParts(doc);
  const taken = new Set<RVNode>();
  const nodes = (only ? [only] : room.walls).flatMap((wall) =>
    dimensionsOfWall(wall, loose, units, taken)
      .filter((d) => !callout || d.callout === callout)
      .flatMap((d) => d.nodes),
  );
  if (!only) nodes.push(...drawnCornerAngles(room, loose));
  removeNodes(doc, nodes);
  return nodes.length;
}

// ---------------------------------------------------------------------------
// Following a wall
// ---------------------------------------------------------------------------

/** Where a point on (or beside) a wall goes when the wall changes. */
function carry(p: Point, was: WallSegment, now: WallSegment, clearance = 0): { to: Point; turn: number } | null {
  const f = frame(was.start, was.end);
  const g = frame(now.start, now.end);
  if (!f || !g) return null;
  const rel = sub(p, was.start);
  let along = dot(rel, f.u);
  let off = dot(rel, f.n);
  let facing = Math.atan2(f.u.y, f.u.x);
  const oldArc = arcOf(was);
  if (oldArc) {
    const at = nearestOnArc(p, oldArc);
    along = at.fraction * f.length;
    off = dot(sub(p, at.point), at.normal);
    facing = at.angle;
  }
  const newArc = arcOf(now);
  if (newArc || oldArc) {
    const t = Math.max(0, Math.min(1, along / f.length));
    if (!newArc) {
      const to = add(add(now.start, times(g.u, t * g.length)), times(g.n, off));
      return { to, turn: turnBetween(facing, Math.atan2(g.u.y, g.u.x)) };
    }
    const angle = newArc.startAngle + newArc.sweep * t;
    const at = {
      x: newArc.centre.x + newArc.radius * Math.cos(angle),
      y: newArc.centre.y + newArc.radius * Math.sin(angle),
    };
    const tangent = angle + (Math.sign(newArc.sweep) * Math.PI) / 2;
    const normal = { x: Math.sin(tangent), y: -Math.cos(tangent) };
    return { to: add(at, times(normal, off)), turn: turnBetween(facing, tangent) };
  }
  // Straight to straight: hold the place in the room, not the fraction of the
  // wall. Pushing one end of a ballroom out does not slide every door along.
  let place = dot(sub(add(was.start, times(f.u, along)), now.start), g.u);
  const least = Math.min(clearance, Math.max(0, along));
  const most = g.length - Math.min(clearance, Math.max(0, f.length - along));
  place = least > most ? g.length / 2 : Math.max(least, Math.min(most, place));
  return {
    to: add(add(now.start, times(g.u, place)), times(g.n, off)),
    turn: turnBetween(facing, Math.atan2(g.u.y, g.u.x)),
  };
}

function nearestOnArc(
  p: Point,
  arc: NonNullable<ReturnType<typeof arcOf>>,
): { point: Point; normal: Point; angle: number; fraction: number } {
  let from = Math.atan2(p.y - arc.centre.y, p.x - arc.centre.x) - arc.startAngle;
  const full = 2 * Math.PI * Math.sign(arc.sweep || 1);
  while (from / full < 0) from += full;
  while (from / full >= 1) from -= full;
  let fraction = from / arc.sweep;
  if (fraction > 1) fraction = fraction - 1 < full / arc.sweep - fraction ? 1 : 0;
  const angle = arc.startAngle + arc.sweep * fraction;
  const tangent = angle + (Math.sign(arc.sweep) * Math.PI) / 2;
  return {
    point: { x: arc.centre.x + arc.radius * Math.cos(angle), y: arc.centre.y + arc.radius * Math.sin(angle) },
    normal: { x: Math.sin(tangent), y: -Math.cos(tangent) },
    angle: tangent,
    fraction,
  };
}

function turnBetween(from: number, to: number): number {
  let turn = to - from;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn <= -Math.PI) turn += 2 * Math.PI;
  return Math.abs(turn) < 1e-9 ? 0 : turn;
}

/** How far a point is from a wall as drawn. */
function fromWall(p: Point, wall: WallSegment): number {
  const arc = arcOf(wall);
  if (arc) return distance(p, nearestOnArc(p, arc).point);
  const f = frame(wall.start, wall.end);
  if (!f) return distance(p, wall.start);
  const along = Math.max(0, Math.min(f.length, dot(sub(p, wall.start), f.u)));
  return distance(p, add(wall.start, times(f.u, along)));
}

function nearestWall(p: Point, walls: readonly WallSegment[], reach: number): WallSegment | null {
  let best: WallSegment | null = null;
  let bestAt = reach;
  for (const wall of walls) {
    const away = fromWall(p, wall);
    if (away <= bestAt && (!best || away < bestAt)) {
      best = wall;
      bestAt = away;
    }
  }
  return best;
}

const sameWall = (a: WallSegment, b: WallSegment): boolean =>
  same(a.start, b.start) && same(a.end, b.end) && Math.abs((a.bulge ?? 0) - (b.bulge ?? 0)) < 1e-9;

/** What a placed shape draws, around its own insertion point. */
function outlineOf(shape: RVNode): Point[] {
  const out: Point[] = [];
  const visit = (node: RVNode, depth: number): void => {
    if (depth > 64) return;
    // An arc's leading points are how it was built, not where it is.
    out.push(...(node.cls === 'RVSegmentArc' ? node.points.slice(-4) : node.points));
    for (const child of node.children) visit(child, depth + 1);
  };
  for (const child of shape.children) visit(child, 0);
  // Room Viewer writes a shape's drawing out once and stores the repeats bare,
  // so three of a ballroom's doors have only the box they fill.
  const at = shape.points[0];
  const box = shape.bounds;
  if (!out.length && at && box && (box.right !== box.left || box.bottom !== box.top)) {
    for (const x of [box.left, box.right]) for (const y of [box.top, box.bottom]) out.push({ x: x - at.x, y: y - at.y });
  }
  return out;
}

/** How far along `u` from `p` a wall is crossed, nearest first; null when it is not. */
function crossing(p: Point, u: Point, wall: WallSegment): number | null {
  const run = flattenWall(wall);
  let best: number | null = null;
  for (let i = 0; i + 1 < run.length; i++) {
    const f = frame(run[i], run[i + 1]);
    if (!f) continue;
    const across = dot(u, f.n);
    if (Math.abs(across) < 0.2) continue;
    const at = dot(sub(run[i], p), f.n) / across;
    const along = dot(sub(add(p, times(u, at)), run[i]), f.u);
    if (along < -1 || along > f.length + 1) continue;
    if (best == null || Math.abs(at) < Math.abs(best)) best = at;
  }
  return best;
}

export interface FollowResult {
  doors: number;
  dimensions: number;
  lines: number;
}

/**
 * Brings everything tied to a room's walls along after they changed.
 *
 * Call after the walls are drawn. Walls are paired by id, so an edit that
 * makes a new outline has to carry the ids over (`keepWallIds`).
 */
export function followRoom(
  doc: RVDocument,
  before: RoomModel,
  after: RoomModel,
  units: UnitSystem = 'imperial',
): FollowResult {
  const result: FollowResult = { doors: 0, dimensions: 0, lines: 0 };
  const now = new Map(after.walls.map((w) => [w.id, w]));
  const sameShape =
    before.walls.length === after.walls.length && before.walls.every((w) => now.has(w.id));
  if (sameShape && before.walls.every((w) => sameWall(w, now.get(w.id)!))) return result;

  const touched = new Set<RVNode>();
  followRoomDimensions(doc, before, after, now, sameShape, units, touched, result);

  /** A corner's new place, or null when it stayed or is no longer a corner. */
  const count = before.walls.length;
  const corners = before.walls.map((wall, i) => {
    const incoming = now.get(before.walls[(i - 1 + count) % count].id);
    const outgoing = now.get(wall.id);
    const at = wall.start;
    if (incoming && outgoing && distance(incoming.end, outgoing.start) < 1) return { from: at, to: outgoing.start };
    return { from: at, to: at };
  });
  const bounds = roomBounds(before);
  const near = (p: Point, reach: number): boolean =>
    !bounds ||
    (p.x >= bounds.minX - reach && p.x <= bounds.maxX + reach && p.y >= bounds.minY - reach && p.y <= bounds.maxY + reach);

  const wallNodes = new Set<RVNode>();
  const inShapes = new Set<RVNode>();
  const shapes: RVNode[] = [];
  const lines: RVNode[] = [];
  const dimensions: RVNode[] = [];
  const labels: RVNode[] = [];
  for (const node of walk(doc)) {
    if (node.cls === 'RVWalls') for (const child of node.children) wallNodes.add(child);
    if (node.cls === 'RVShape' || inShapes.has(node)) for (const child of node.children) inShapes.add(child);
    if (inShapes.has(node) || wallNodes.has(node)) continue;
    if (node.cls === 'RVShape') shapes.push(node);
    else if (node.cls === 'RVSegmentLine' && node.points.length === 2) lines.push(node);
    else if (node.cls === 'RVDimensionLine' && node.points.length === 2) dimensions.push(node);
    else if (node.cls === 'RVLabel') labels.push(node);
  }

  // Doors: slide with their wall, turn with it, and stay clear of its ends.
  for (const shape of shapes) {
    const at = shape.points[0];
    if (!at || !sitsInWall(shapeName(shape))) continue;
    const drawn = outlineOf(shape);
    const reach = Math.max(0, ...drawn.map((p) => Math.hypot(p.x, p.y))) + TOUCH;
    const host = nearestWall(at, before.walls, reach);
    if (!host) continue;
    let next = now.get(host.id);
    if (!next) {
      // Its wall was split, joined or cut: whichever wall is there now.
      if (nearestWall(at, after.walls, fromWall(at, host) + 1)) continue;
      next = nearestWall(at, after.walls, DIMENSION_REACH) ?? undefined;
      if (!next) continue;
    } else if (sameWall(host, next)) continue;
    const run = frame(host.start, host.end);
    const clearance = run ? Math.max(0, ...drawn.map((p) => Math.abs(dot(p, run.u)))) : 0;
    const moved = carry(at, host, next, clearance);
    if (!moved || (same(moved.to, at) && !moved.turn)) continue;
    if (moved.turn) rotateNode(doc, shape, moved.turn);
    moveNode(doc, shape, moved.to.x - at.x, moved.to.y - at.y);
    result.doors++;
  }

  // Loose lines that stop at a wall: air walls, splays across a corner.
  for (const line of lines) {
    const hosts = line.points.map((p) => (near(p, TOUCH) ? nearestWall(p, before.walls, TOUCH) : null));
    if (!hosts[0] && !hosts[1]) continue;
    let next: Point[] | null = null;
    if (hosts[0] && hosts[1] && hosts[0] !== hosts[1]) {
      const corner = corners.find(
        ({ from }) =>
          line.points.every((p) => distance(p, from) <= CORNER_REACH) &&
          hosts.every((w) => same(w!.start, from) || same(w!.end, from)),
      );
      if (corner) next = line.points.map((p) => add(p, sub(corner.to, corner.from)));
    }
    next ??= line.points.map((p, i) => {
      const host = hosts[i];
      const wall = host ? now.get(host.id) : undefined;
      if (!host || !wall || sameWall(host, wall)) return p;
      // It runs into the wall, so it is trimmed or stretched along itself.
      const heading = frame(line.points[1 - i], p);
      const from = heading && crossing(p, heading.u, host);
      const to = heading && crossing(p, heading.u, wall);
      if (from != null && to != null && Math.abs(from) <= 2 * TOUCH) return add(p, times(heading!.u, to - from));
      return carry(p, host, wall)?.to ?? p;
    });
    if (next.every((p, i) => same(p, line.points[i])) || distance(next[0], next[1]) < 1) continue;
    if (setPoints(doc, line, next).ok) result.lines++;
  }

  // Dimensions drawn by hand, here or in Room Viewer.
  for (const line of dimensions) {
    if (touched.has(line)) continue;
    const [p, q] = line.points;
    if (!near(p, DIMENSION_REACH) && !near(q, DIMENSION_REACH)) continue;
    const f = frame(p, q);
    if (!f) continue;
    const next = carryDimension(line.points as [Point, Point], f, before, now, corners);
    if (!next || (same(next[0], p) && same(next[1], q)) || distance(next[0], next[1]) < 10) continue;
    const label = dimensionNumber(line, labels);
    if (!setPoints(doc, line, next).ok) continue;
    if (label) setNumber(doc, label, sub(middle(next[0], next[1]), middle(p, q)), f.length, distance(next[0], next[1]));
    result.dimensions++;
  }

  return result;
}

/** The two ends of a loose dimension after the walls they mark have moved. */
function carryDimension(
  ends: [Point, Point],
  f: { u: Point; n: Point; length: number },
  before: RoomModel,
  now: ReadonlyMap<string, WallSegment>,
  corners: ReadonlyArray<{ from: Point; to: Point }>,
): [Point, Point] | null {
  interface Tie {
    miss: number;
    shift: Point;
    corner?: { from: Point; to: Point };
    offset: number;
  }
  const tie = (end: Point): Tie | null => {
    let best: Tie | null = null;
    for (const corner of corners) {
      const rel = sub(end, corner.from);
      const miss = Math.abs(dot(rel, f.u));
      const offset = dot(rel, f.n);
      if (miss > TOUCH || Math.abs(offset) > DIMENSION_REACH) continue;
      if (best && (miss > best.miss + 0.5 || (Math.abs(miss - best.miss) <= 0.5 && Math.abs(offset) >= Math.abs(best.offset)))) continue;
      best = { miss, shift: sub(corner.to, corner.from), corner, offset };
    }
    for (const wall of before.walls) {
      const g = frame(wall.start, wall.end);
      if (!g || wall.bulge) continue;
      const across = dot(f.u, g.n);
      if (Math.abs(across) < 0.5) continue; // runs along the wall, not up to it
      const reach = dot(sub(wall.start, end), g.n) / across;
      if (Math.abs(reach) > TOUCH || (best && Math.abs(reach) >= best.miss - 0.5)) continue;
      const hit = add(end, times(f.u, reach));
      const along = dot(sub(hit, wall.start), g.u);
      if (along < -DIMENSION_REACH || along > g.length + DIMENSION_REACH) continue;
      const next = now.get(wall.id);
      const h = next && !next.bulge ? frame(next.start, next.end) : null;
      const cross = h ? dot(f.u, h.n) : 0;
      if (!next || !h || Math.abs(cross) < 0.2) continue;
      const moved = dot(sub(next.start, hit), h.n) / cross;
      best = { miss: Math.abs(reach), shift: times(f.u, moved), offset: 0 };
    }
    return best;
  };
  const a = tie(ends[0]);
  const b = tie(ends[1]);

  // Both ends stand off two corners by the same amount: the dimension of that
  // run, so it turns with it as well.
  if (a?.corner && b?.corner && a.corner !== b.corner && Math.abs(a.offset - b.offset) <= TOUCH) {
    const was = frame(a.corner.from, b.corner.from);
    const next = frame(a.corner.to, b.corner.to);
    if (was && next) {
      const place = (end: Point, corner: { from: Point; to: Point }): Point => {
        const rel = sub(end, corner.from);
        return add(corner.to, add(times(next.u, dot(rel, was.u)), times(next.n, dot(rel, was.n))));
      };
      return [place(ends[0], a.corner), place(ends[1], b.corner)];
    }
  }

  // Otherwise each end slides along the dimension with its own wall, and the
  // whole of it keeps its distance outside the wall it runs beside.
  let beside: Point = { x: 0, y: 0 };
  const mid = middle(ends[0], ends[1]);
  if (!containsPoint(before, mid)) {
    let closest = DIMENSION_REACH;
    for (const wall of before.walls) {
      const g = frame(wall.start, wall.end);
      const next = now.get(wall.id);
      if (!g || wall.bulge || !next || next.bulge || Math.abs(dot(f.u, g.n)) > 0.02) continue;
      const out = dot(sub(mid, wall.start), g.n);
      const along = dot(sub(mid, wall.start), g.u);
      if (out < 0 || out > closest || along < 0 || along > g.length) continue;
      closest = out;
      const h = frame(next.start, next.end);
      if (!h || Math.abs(dot(h.u, g.n)) > 0.02) {
        beside = { x: 0, y: 0 };
        continue;
      }
      beside = times(g.n, dot(sub(next.start, wall.start), g.n));
    }
  }
  const slide = (end: Point, t: Tie | null): Point => add(add(end, times(f.u, t ? dot(t.shift, f.u) : 0)), beside);
  return [slide(ends[0], a), slide(ends[1], b)];
}

/** Redraws the dimensions VenueDraft drew for the walls that changed. */
function followRoomDimensions(
  doc: RVDocument,
  before: RoomModel,
  after: RoomModel,
  now: ReadonlyMap<string, WallSegment>,
  sameShape: boolean,
  units: UnitSystem,
  touched: Set<RVNode>,
  result: FollowResult,
): void {
  const loose = looseParts(doc);
  const taken = new Set<RVNode>();
  const found = before.walls.map((wall) => ({ wall, drawn: dimensionsOfWall(wall, loose, units, taken) }));
  const angles = drawnCornerAngles(before, loose);
  const colorOf = (node: RVNode | undefined): number | undefined => node?.color;

  const add_ = (drawing: DimensionDrawing | null, color: number | undefined): void => {
    if (!drawing) return;
    const made = renderDimension(doc, drawing, color);
    if (!made.ok) return;
    const ids = new Set(made.created);
    for (const node of walk(doc)) if (ids.has(node.id)) touched.add(node);
    result.dimensions++;
  };

  if (angles.length) {
    const color = colorOf(angles[0]);
    removeNodes(doc, angles);
    for (const drawing of dimensionCorners(after)) add_(drawing, color);
  }

  const measured = found.filter(({ drawn }) => drawn.length);
  if (!measured.length) return;

  // Walls were added or taken away in a room dimensioned all round: draw the
  // set again, so the new walls have theirs and the gone ones do not.
  const allRound = found.every(({ wall, drawn }) => drawn.length || wall.virtual);
  if (!sameShape && allRound) {
    const color = colorOf(measured[0].drawn[0].main);
    removeNodes(doc, measured.flatMap(({ drawn }) => drawn.flatMap((d) => d.nodes)));
    for (const wall of after.walls) add_(wallDimension(doc, wall, units), color);
    return;
  }

  for (const { wall, drawn } of measured) {
    const next = now.get(wall.id);
    for (const dimension of drawn) {
      if (next && sameWall(wall, next)) {
        for (const node of dimension.nodes) touched.add(node);
        continue;
      }
      if (!next) {
        // Split or cut in two: the length across is still a true one.
        const keeps =
          after.walls.some((w) => same(w.start, wall.start) || same(w.end, wall.start)) &&
          after.walls.some((w) => same(w.start, wall.end) || same(w.end, wall.end));
        if (keeps) for (const node of dimension.nodes) touched.add(node);
        else removeNodes(doc, dimension.nodes);
        continue;
      }
      const f = frame(wall.start, wall.end);
      const g = frame(next.start, next.end);
      if (f && g && !next.bulge && dimension.witness && dimension.offset != null) {
        // The same three lines and number, moved: they keep their pen and font.
        const a = add(next.start, times(g.n, dimension.offset));
        const b = add(next.end, times(g.n, dimension.offset));
        const put = (node: RVNode, from: Point, first: Point, second: Point): void => {
          setPoints(doc, node, distance(node.points[0], from) <= EXACT ? [first, second] : [second, first]);
        };
        const oldA = add(wall.start, times(f.n, dimension.offset));
        const oldB = add(wall.end, times(f.n, dimension.offset));
        put(dimension.main, oldA, a, b);
        put(dimension.witness[0], wall.start, next.start, a);
        put(dimension.witness[1], wall.end, next.end, b);
        setNumber(doc, dimension.label, sub(middle(a, b), middle(oldA, oldB)), f.length, g.length);
        for (const node of dimension.nodes) touched.add(node);
        result.dimensions++;
        continue;
      }
      // A wall that was bowed or straightened is called out differently.
      const color = colorOf(dimension.main);
      removeNodes(doc, dimension.nodes);
      const drawing = !next.bulge
        ? wallDimension(doc, next, units)
        : dimension.callout === 'diameter'
          ? diameterDimension(next, units)
          : dimension.callout === 'arc'
            ? arcDimension(next, units)
            : radiusDimension(next, units);
      add_(drawing, color);
    }
  }
}

/**
 * The loose dimensions that measure a room's outline: the ones standing outside
 * along a wall, and the ones inside that run from wall to wall.
 */
function outlineDimensions(
  doc: RVDocument,
  room: RoomModel,
  skip: ReadonlySet<RVNode>,
): { nodes: RVNode[]; walls: Set<WallSegment> } {
  const inShapes = new Set<RVNode>();
  const byId = new Map<number, RVNode>();
  const lines: RVNode[] = [];
  for (const node of walk(doc)) {
    if (node.cls === 'RVShape' || inShapes.has(node)) for (const child of node.children) inShapes.add(child);
    if (inShapes.has(node)) continue;
    byId.set(node.id, node);
    if (node.cls === 'RVDimensionLine' && node.points.length === 2 && !skip.has(node)) lines.push(node);
  }
  const walls = new Set<WallSegment>();
  const ids: number[] = [];
  for (const line of lines) {
    const [p, q] = line.points;
    const f = frame(p, q);
    if (!f) continue;
    const mid = middle(p, q);
    if (containsPoint(room, mid)) {
      if ([p, q].every((end) => nearestWall(end, room.walls, TOUCH))) ids.push(line.id);
      continue;
    }
    let host: WallSegment | null = null;
    let closest = DIMENSION_REACH;
    for (const wall of room.walls) {
      const g = frame(wall.start, wall.end);
      if (!g || wall.bulge || Math.abs(dot(f.u, g.n)) > 0.02) continue;
      const out = Math.abs(dot(sub(mid, wall.start), g.n));
      const on = [p, q].every((end) => {
        const along = dot(sub(end, wall.start), g.u);
        return along >= -TOUCH && along <= g.length + TOUCH;
      });
      if (!on || out > closest) continue;
      host = wall;
      closest = out;
    }
    if (!host) continue;
    walls.add(host);
    ids.push(line.id);
  }
  const nodes = withDimensionParts(doc, ids).flatMap((id) => byId.get(id) ?? []);
  return { nodes: nodes.filter((n) => !skip.has(n)), walls };
}

/**
 * After the whole outline is drawn anew: the old outline's dimensions go, and
 * a room that was dimensioned all round is dimensioned again. Nothing else on
 * the plan moves.
 */
export function redimensionRoom(doc: RVDocument, before: RoomModel, after: RoomModel, units: UnitSystem): void {
  const loose = looseParts(doc);
  const taken = new Set<RVNode>();
  const found = before.walls.map((wall) => ({ wall, drawn: dimensionsOfWall(wall, loose, units, taken) }));
  const own = [...found.flatMap(({ drawn }) => drawn.flatMap((d) => d.nodes)), ...drawnCornerAngles(before, loose)];
  // Room Viewer's dimensions, and ones drawn by hand along the old walls.
  const others = outlineDimensions(doc, before, new Set(own));
  const nodes = [...own, ...others.nodes];
  if (!nodes.length) return;
  const color = nodes[0].color;
  const allRound = found.every(({ wall, drawn }) => drawn.length || wall.virtual || others.walls.has(wall));
  removeNodes(doc, nodes);
  if (!allRound) return;
  for (const wall of after.walls) {
    const drawing = wallDimension(doc, wall, units);
    if (drawing) renderDimension(doc, drawing, color);
  }
}

/**
 * Gives the walls of a reworked outline the ids of the ones they came from, so
 * the drawing moves its own lines and what hangs on them follows.
 *
 * A wall keeps its id when it is the same run, or a longer or shorter piece of
 * the same line that still starts or ends at one of the old corners.
 */
export function keepWallIds(before: RoomModel, after: RoomModel): RoomModel {
  const free = new Set(before.walls);
  const ids = new Map<WallSegment, string>();
  const take = (matches: (old: WallSegment, wall: WallSegment) => boolean): void => {
    for (const wall of after.walls) {
      if (ids.has(wall)) continue;
      for (const old of free) {
        if (!matches(old, wall)) continue;
        ids.set(wall, old.id);
        free.delete(old);
        break;
      }
    }
  };
  take((old, wall) => sameWall(old, wall));
  take((old, wall) => {
    if (old.bulge || wall.bulge || wallLength(wall) < 1) return false;
    const f = frame(old.start, old.end);
    const g = frame(wall.start, wall.end);
    return !!f && !!g && dot(f.u, g.u) > 0.999999 && (same(old.start, wall.start) || same(old.end, wall.end));
  });
  return {
    ...after,
    walls: after.walls.map((wall) => {
      const id = ids.get(wall);
      const old = id ? before.walls.find((w) => w.id === id) : undefined;
      return old ? { ...wall, id: old.id, thickness: wall.thickness ?? old.thickness, label: wall.label ?? old.label } : wall;
    }),
    holes: after.holes.map((loop) =>
      loop.map((wall) => {
        const old = before.holes.flat().find((w) => sameWall(w, wall));
        return old ? { ...wall, id: old.id } : wall;
      }),
    ),
  };
}

/** The same for a rectangle redrawn as a rectangle of another size. */
export function keepRectangleIds(before: RoomModel, after: RoomModel): RoomModel {
  const square = (room: RoomModel): boolean =>
    room.walls.length === 4 &&
    room.walls.every((w) => !w.bulge && (Math.abs(w.start.x - w.end.x) < 1 || Math.abs(w.start.y - w.end.y) < 1));
  if (!square(before) || !square(after)) return after;
  return {
    ...after,
    walls: after.walls.map((wall) => {
      const g = frame(wall.start, wall.end);
      const old = before.walls.find((w) => {
        const f = frame(w.start, w.end);
        return !!f && !!g && dot(f.u, g.u) > 0.99;
      });
      return old ? { ...wall, id: old.id } : wall;
    }),
  };
}
