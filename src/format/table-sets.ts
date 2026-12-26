/**
 * A table and the chairs set around it act as one thing.
 *
 * Nothing in a plan file says which chair belongs to which table, so this is
 * the one rule for it: chairs grouped with the table, else the chairs that sit
 * at its edge and face it. Drag, turn, align, delete,
 * duplicate, copy, box select and resize all ask here.
 */
import { flipNode, measureNode, moveNode, nodeCentre, ownRectangle as ownSides, resizeNode, rotateNode, rotateNodeAbout, shapeFacing, type EditResult } from './edit.js';
import type { ArrangeBounds, ArrangeItem } from './arrange.js';
import { CHAIR_FRONT_UNTURNED, chairFrontFromTurn } from './footprint.js';
import type { RVDocument, RVNode } from './rv.js';
import { UNITS_PER_FOOT } from './rv.js';
import { DEFAULT_CHAIR_STANDOFF, isChairNode, isRoundTable, isTableNode } from './table-ops.js';

/** Item id to the ids it is linked with (object-links in the main process). */
export type ItemLinks = ReadonlyMap<number, readonly number[]>;
type NodesById = ReadonlyMap<number, RVNode>;
/** On a plan with floors, whether two items stand on the same one: a chair upstairs is not at the table below it. */
type SameFloor = (a: number, b: number) => boolean;

/** How far past the table's edge a chair can sit and still be one of its chairs. */
const CHAIR_REACH = 3 * UNITS_PER_FOOT;
/** A chair with its back or side to a table counts as this much farther from it. */
const NOT_FACING = 1.5 * UNITS_PER_FOOT;

interface TableEdge { x: number; y: number; w: number; h: number; cos: number; sin: number; round: boolean }

/** From a point to the nearest spot on a table's edge: how far (negative inside), and which way. */
function toEdge(t: TableEdge, at: { x: number; y: number }): { gap: number; angle: number } {
  const dx = at.x - t.x;
  const dy = at.y - t.y;
  const px = dx * t.cos + dy * t.sin;
  const py = -dx * t.sin + dy * t.cos;
  let ex: number;
  let ey: number;
  let inside: boolean;
  if (t.round) {
    const [a, b] = [t.w / 2, t.h / 2];
    // The nearest spot on an ellipse, closed in on by its curve there (a few steps settle it).
    let ux = Math.SQRT1_2;
    let uy = Math.SQRT1_2;
    for (let i = 0; i < 4; i++) {
      const cx = ((a * a - b * b) * ux ** 3) / a;
      const cy = ((b * b - a * a) * uy ** 3) / b;
      const q = Math.hypot(Math.abs(px) - cx, Math.abs(py) - cy) || 1;
      const r = Math.hypot(a * ux - cx, b * uy - cy);
      ux = Math.min(1, Math.max(0, (((Math.abs(px) - cx) * r) / q + cx) / a));
      uy = Math.min(1, Math.max(0, (((Math.abs(py) - cy) * r) / q + cy) / b));
      const n = Math.hypot(ux, uy) || 1;
      ux /= n;
      uy /= n;
    }
    ex = a * ux * (px < 0 ? -1 : 1);
    ey = b * uy * (py < 0 ? -1 : 1);
    inside = (px / a) ** 2 + (py / b) ** 2 < 1;
  } else {
    ex = Math.max(-t.w / 2, Math.min(t.w / 2, px));
    ey = Math.max(-t.h / 2, Math.min(t.h / 2, py));
    inside = ex === px && ey === py;
    if (inside) {
      if (t.w / 2 - Math.abs(px) < t.h / 2 - Math.abs(py)) ex = (Math.sign(px) || 1) * (t.w / 2);
      else ey = (Math.sign(py) || 1) * (t.h / 2);
    }
  }
  const far = Math.hypot(px - ex, py - ey);
  // From inside, the table is toward its middle.
  const way = inside ? Math.atan2(-py, -px) : Math.atan2(ey - py, ex - px);
  return { gap: inside ? -far : far, angle: way + Math.atan2(t.sin, t.cos) };
}

/**
 * Chair id to the table it belongs to: the one it is grouped with, else the
 * one whose edge it sits nearest to and faces. A chair has one table at most;
 * chairs in rows belong to none.
 */
export function chairOwners(byId: NodesById, links: ItemLinks, sameFloor?: SameFloor): Map<number, number> {
  const tables: Array<TableEdge & { id: number; reach: number; linked: boolean }> = [];
  const chairs: RVNode[] = [];
  const owners = new Map<number, number>();
  for (const node of byId.values()) {
    if (isTableNode(node)) {
      const at = nodeCentre(node);
      if (!at) continue;
      const own = ownRectangle(node);
      let linked = false;
      for (const id of links.get(node.id) ?? []) {
        const chair = byId.get(id);
        if (!chair || !isChairNode(chair) || (sameFloor && !sameFloor(id, node.id))) continue;
        owners.set(id, node.id);
        linked = true;
      }
      tables.push({
        id: node.id, ...at, w: Math.max(1, own.width), h: Math.max(1, own.height), cos: Math.cos(own.angle), sin: Math.sin(own.angle),
        round: isRoundTable(node), reach: Math.max(own.width, own.height) / 2 + CHAIR_REACH, linked,
      });
    } else if (isChairNode(node)) chairs.push(node);
  }
  if (!tables.length) return owners;
  const beside = chairs.flatMap((chair) => {
    const at = owners.has(chair.id) ? null : nodeCentre(chair);
    if (!at) return [];
    const near = tables.flatMap((table) => {
      if (Math.abs(table.x - at.x) > table.reach + UNITS_PER_FOOT || Math.abs(table.y - at.y) > table.reach + UNITS_PER_FOOT) return [];
      if (sameFloor && !sameFloor(chair.id, table.id)) return [];
      const edge = toEdge(table, at);
      return edge.gap <= CHAIR_REACH ? [{ table, ...edge }] : [];
    });
    if (!near.length) return [];
    const front = chairFrontFromTurn(shapeFacing(chair) ?? undefined, ownRectangle(chair).angle);
    return [{ chair, near: near.map((one) => ({ ...one, turned: front == null || Math.cos(front - one.angle) > 0.5 ? 0 : NOT_FACING })) }];
  });
  // How far this plan's chairs stand from their tables: with two tables on
  // nearly one spot (a copy put down on its original) or one stretched over the
  // next one's chairs, the nearest edge can be the wrong one.
  const gaps = beside.filter((one) => one.near.length === 1).map((one) => one.near[0]!.gap).sort((a, b) => a - b);
  const usual = gaps[Math.floor(gaps.length / 2)] ?? DEFAULT_CHAIR_STANDOFF;
  for (const { chair, near } of beside) {
    const cost = (one: (typeof near)[number]) => Math.abs(one.gap - usual) + one.turned;
    const best = near.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    if (!best.table.linked) owners.set(chair.id, best.table.id);
  }
  return owners;
}

/** Chairs of the tables among `ids` that are not in `ids` already. */
export function chairsOfTables(byId: NodesById, links: ItemLinks, ids: readonly number[], sameFloor?: SameFloor): number[] {
  const picked = new Set(ids);
  if (![...picked].some((id) => { const n = byId.get(id); return n != null && isTableNode(n); })) return [];
  const out: number[] = [];
  for (const [chair, table] of chairOwners(byId, links, sameFloor)) if (picked.has(table) && !picked.has(chair)) out.push(chair);
  return out;
}

/**
 * What a box select takes, with every table set whole or not at all.
 *
 * A box around whole items (`crossing` false) takes a set when it holds the
 * table; one that takes whatever it touches takes a set when it touches any
 * part of it. A box over nothing but chairs of one table picks just those
 * chairs, so a few seats can still be pulled from a table.
 */
export function completeTableSets(byId: NodesById, links: ItemLinks, caught: readonly number[], crossing: boolean, sameFloor?: SameFloor): number[] {
  const out = new Set(caught);
  const owners = chairOwners(byId, links, sameFloor);
  const touched = new Set<number>();
  let table = false;
  let other = false;
  for (const id of caught) {
    const owner = owners.get(id);
    if (owner != null) touched.add(owner);
    else {
      const node = byId.get(id);
      if (node && isTableNode(node)) {
        touched.add(id);
        table = true;
      } else other = true;
    }
  }
  if (!table && !other && touched.size <= 1) return [...caught];
  for (const [chair, owner] of owners) {
    if (!touched.has(owner)) continue;
    if (out.has(owner)) out.add(chair);
    else if (crossing && byId.has(owner)) {
      out.add(owner);
      out.add(chair);
    }
  }
  for (const id of [...out]) {
    const owner = owners.get(id);
    if (owner != null && !out.has(owner)) out.delete(id);
  }
  return [...out];
}

export interface ArrangeUnit extends ArrangeItem {
  /** Everything that moves with this item. */
  members: number[];
}

/**
 * The things align and distribute line up: a table with its chairs is one
 * thing, measured by the table, and items linked together are one thing. With
 * only one linked set selected its members line up with each other.
 */
export function arrangeUnits(
  byId: NodesById,
  links: ItemLinks,
  ids: readonly number[],
  boundsOf: (id: number) => ArrangeBounds | undefined,
  sameFloor?: SameFloor,
): ArrangeUnit[] {
  const owners = chairOwners(byId, links, sameFloor);
  const picked = [...new Set(ids)].filter((id) => byId.has(id));
  const inside = new Set(picked);
  const seatsOf = new Map<number, number[]>();
  for (const [chair, table] of owners) seatsOf.set(table, [...(seatsOf.get(table) ?? []), chair]);
  const leads = picked.filter((id) => {
    const owner = owners.get(id);
    return owner == null || !inside.has(owner);
  });

  const setOf = (id: number): number[] => {
    const seen = new Set([id]);
    const queue = [id];
    while (queue.length) for (const next of links.get(queue.pop()!) ?? []) if (byId.has(next) && !seen.has(next)) { seen.add(next); queue.push(next); }
    return [...seen];
  };
  const build = (whole: boolean): ArrangeUnit[] => {
    const taken = new Set<number>();
    const units: ArrangeUnit[] = [];
    for (const id of leads) {
      if (taken.has(id)) continue;
      const set = whole ? setOf(id) : [id];
      const members = [...new Set(set.flatMap((m) => [m, ...(seatsOf.get(m) ?? [])]))].filter((m) => !taken.has(m));
      for (const m of members) taken.add(m);
      const measured = members.filter((m) => { const owner = owners.get(m); return owner == null || !members.includes(owner); });
      const boxes = measured.flatMap((m) => boundsOf(m) ?? []);
      if (!boxes.length) continue;
      units.push({
        id,
        members,
        bounds: {
          minX: Math.min(...boxes.map((b) => b.minX)),
          minY: Math.min(...boxes.map((b) => b.minY)),
          maxX: Math.max(...boxes.map((b) => b.maxX)),
          maxY: Math.max(...boxes.map((b) => b.maxY)),
        },
      });
    }
    return units;
  };
  const units = build(true);
  return units.length > 1 ? units : build(false);
}

/**
 * How far a table's chairs move when it changes size, so each keeps its gap
 * from the table's edge. Offsets are in the table's own axes.
 */
export function chairShift(
  offset: { x: number; y: number },
  before: { width: number; height: number },
  after: { width: number; height: number },
  round: boolean,
): { x: number; y: number } {
  if (round) {
    const far = Math.hypot(offset.x, offset.y);
    if (!(far > 0)) return { x: 0, y: 0 };
    const ux = offset.x / far;
    const uy = offset.y / far;
    const edge = (s: { width: number; height: number }) => 1 / Math.hypot((2 * ux) / s.width, (2 * uy) / s.height);
    const grow = edge(after) - edge(before);
    return { x: ux * grow, y: uy * grow };
  }
  const along = (at: number, was: number, now: number) => {
    const half = was / 2;
    if (Math.abs(at) > half) return Math.sign(at) * ((now - was) / 2);
    return half > 0 ? at * (now / was - 1) : 0;
  };
  return { x: along(offset.x, before.width, after.width), y: along(offset.y, before.height, after.height) };
}

/** An item's own rectangle: its sides and the way it is turned, as the resize handles draw it. */
export function ownRectangle(node: RVNode): { width: number; height: number; angle: number } {
  const own = ownSides(node);
  return own ? { width: own.width, height: own.height, angle: own.angleRadians } : { ...measureNode(node), angle: 0 };
}

export interface ResizeOptions {
  /** The side that was pulled, in the item's own axes: the side across from it stays put. */
  hold?: { x: number; y: number };
  /** Which way those axes point, in plan radians. A rectangle turned half round is the same rectangle. */
  angle?: number;
  /** A plan point of the item that must not move: the end that is joined to the next drape or truss. */
  pin?: { x: number; y: number };
  /** A table takes its chairs along, each keeping its gap from the edge. On unless false. */
  withChairs?: boolean;
}

/**
 * Gives an item a new size. It grows from its middle, or with `hold` from the
 * side across from the one that was pulled; `chairs` stay set at its edge.
 */
export function resizeAnchored(
  doc: RVDocument,
  node: RVNode,
  size: { width: number; height: number },
  options: { hold?: ResizeOptions['hold']; angle?: number; pin?: ResizeOptions['pin']; chairs?: RVNode[] } = {},
): EditResult {
  const before = ownRectangle(node);
  const at = nodeCentre(node);
  const origin = node.cls === 'RVShape' && node.points[0] ? { ...node.points[0] } : null;
  const resized = resizeNode(doc, node, size.width / before.width, size.height / before.height);
  if (!resized.ok || !at) return resized;
  const after = ownRectangle(node);
  const cos = Math.cos(before.angle);
  const sin = Math.sin(before.angle);
  const toPlan = (x: number, y: number) => ({ x: x * cos - y * sin, y: x * sin + y * cos });
  const end = options.angle != null && Math.cos(options.angle - before.angle) < 0 ? -1 : 1;
  const hold = { x: Math.sign(options.hold?.x ?? 0) * end, y: Math.sign(options.hold?.y ?? 0) * end };
  // Where the middle has to be for the held side to stay where it was.
  const by = toPlan((hold.x * (after.width - before.width)) / 2, (hold.y * (after.height - before.height)) / 2);
  const now = nodeCentre(node) ?? at;
  if (options.pin && origin) {
    // A joint sits a little inside the end (the middle of a drape's upright),
    // so holding the edge alone would open it. The item was sized about its
    // insertion point; put the joint back where it was.
    const ox = options.pin.x - origin.x;
    const oy = options.pin.y - origin.y;
    const went = toPlan(((ox * cos + oy * sin) * size.width) / before.width, ((-ox * sin + oy * cos) * size.height) / before.height);
    by.x = options.pin.x - (origin.x + went.x) + now.x - at.x;
    by.y = options.pin.y - (origin.y + went.y) + now.y - at.y;
  }
  const dx = at.x + by.x - now.x;
  const dy = at.y + by.y - now.y;
  if (dx || dy) {
    const moved = moveNode(doc, node, dx, dy);
    if (!moved.ok) return moved;
  }
  const round = isRoundTable(node);
  for (const chair of options.chairs ?? []) {
    const seat = nodeCentre(chair);
    if (!seat) continue;
    const ox = seat.x - at.x;
    const oy = seat.y - at.y;
    const shift = chairShift({ x: ox * cos + oy * sin, y: -ox * sin + oy * cos }, before, after, round);
    const out = toPlan(shift.x, shift.y);
    const moved = moveNode(doc, chair, by.x + out.x, by.y + out.y);
    if (!moved.ok) return moved;
  }
  return { ok: true };
}

/** Turns an item on its own spot. What belongs to it (a table's chairs, a truss's lights) goes round with it. */
export function turnInPlace(doc: RVDocument, node: RVNode, radians: number, members: readonly RVNode[] = []): EditResult {
  const at = nodeCentre(node);
  if (!members.length || !at) return rotateNode(doc, node, radians);
  const middle = { ...at };
  for (const one of [node, ...members]) {
    const turned = rotateNodeAbout(doc, one, radians, middle);
    if (!turned.ok) return turned;
  }
  return { ok: true };
}

/** Middle of the box round these items, square to the plan. */
export function middleOf(nodes: readonly RVNode[]): { x: number; y: number } | null {
  const boxes = nodes.map((node) => node.bounds).filter(Boolean);
  if (!boxes.length) return null;
  const xs = boxes.flatMap((b) => [b.left, b.right]);
  const ys = boxes.flatMap((b) => [b.top, b.bottom]);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/**
 * Mirrors an item, and with `about` carries it across that point's line as
 * well, so a whole selection flips as one picture.
 *
 * A chair is the same left and right, so mirroring one only turns it. Turning
 * keeps its saved facing true for 3D, and works on chairs whose outline comes
 * from the shape library.
 */
export function mirrorNode(
  doc: RVDocument,
  node: RVNode,
  axis: 'horizontal' | 'vertical',
  about: { x: number; y: number } | null,
): EditResult {
  const at = nodeCentre(node);
  const facing = isChairNode(node) ? shapeFacing(node) : null;
  const flipped =
    facing != null
      ? rotateNode(doc, node, axis === 'horizontal' ? -2 * facing : -2 * facing - 2 * CHAIR_FRONT_UNTURNED)
      : flipNode(doc, node, axis);
  if (!flipped.ok || !about || !at) return flipped;
  const now = nodeCentre(node) ?? at;
  const to = axis === 'horizontal' ? { x: 2 * about.x - at.x, y: at.y } : { x: at.x, y: 2 * about.y - at.y };
  return to.x === now.x && to.y === now.y ? flipped : moveNode(doc, node, to.x - now.x, to.y - now.y);
}
