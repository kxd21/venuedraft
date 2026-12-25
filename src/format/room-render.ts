/**
 * Drawing a room model into the plan.
 *
 * The companion holds the room as parameters; the `.rv4` has to hold it as
 * ordinary geometry, or a legacy Room Viewer opening the same file sees an
 * empty document. This is the bridge, and its whole job is to be *idempotent*:
 * applying a room twice must leave one room, not two.
 *
 * That is harder than it sounds, because the format has nowhere to write "this
 * wall belongs to VenueDraft". So the previous model is used as the record:
 * given the room as it was last drawn, each of its walls is found in the plan
 * by its exact coordinates, and then moved. Walls that cannot be found are left
 * alone rather than guessed at — a plan edited in Room Viewer since keeps
 * whatever the user did there, and the walls this could not account for are
 * reported so the caller can say so.
 */

import { appendChild, addRoot, deleteNode, indexDocument, setPoints } from './edit.js';
import { planBody, planWalls, setRoomRect, wallExtent } from './plan-skeleton.js';
import { flattenWall, type RoomModel, type WallSegment } from './room.js';
import { walk, type Point, type RVDocument, type RVNode } from './rv.js';
import { createContainer, createSegment, type SynthesizableSegment } from './synthesize.js';

/**
 * Deliberately not an `EditResult`: that type's `created` is a list of object
 * ids, and these counts are about walls, which are not one-to-one with objects.
 */
export interface RoomRenderResult {
  ok: boolean;
  reason?: string;
  /** Walls moved in place. */
  updated: number;
  /** Walls drawn for the first time. */
  created: number;
  /** Walls removed because the room no longer has them. */
  removed: number;
  /**
   * Walls of the previous model that could not be found in the plan, usually
   * because it was edited elsewhere. Nothing was done to them.
   */
  unmatched: number;
  /** Objects this created, so the caller can select what it just drew. */
  createdIds: number[];
}

/** How finely an arc is drawn: a hundredth of an inch off the true curve. */
const RENDER_TOLERANCE = 0.1;

/** The points a wall is drawn as. Straight runs are two; arcs are flattened. */
function renderPoints(segment: WallSegment): Point[] {
  return flattenWall(segment, RENDER_TOLERANCE);
}

/** A wall's geometry as an exact key, for finding it again in the plan. */
function signature(points: Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

const DRAWABLE = new Set(['RVSegmentLine', 'RVSegmentPoly', 'RVSegmentRect', 'RVDimensionLine']);

/**
 * How far a wall's end may be from the corner the room model gives it: joints
 * closer than a tenth of an inch on each axis are read as one corner.
 */
const JOINT_SLACK = 2;

const close = (a: Point, b: Point): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= JOINT_SLACK;

/** The object that draws a wall, and whether it was drawn the other way round. */
interface DrawnWall {
  node: RVNode;
  reversed: boolean;
}

export interface DrawnRoom {
  /** Walls with an object of their own, by wall id. */
  walls: Map<string, DrawnWall[]>;
  /** Objects that draw several walls in one run (a rectangle, a closed polyline). */
  shared: Array<{ node: RVNode; ids: string[] }>;
  /** Walls nothing in the plan draws. */
  missing: WallSegment[];
  /** Wall geometry in the plan that is not one of the room's walls. */
  strays: RVNode[];
}

/** The outline and the edges of anything cut out of it. */
function allWalls(room: RoomModel): WallSegment[] {
  return [...room.walls, ...room.holes.flat()];
}

/**
 * Finds the objects that draw a room's walls.
 *
 * A wall is the same wall whichever end it was drawn from. A room read off a
 * Room Viewer plan is wound counter-clockwise while the lines in the file run
 * whichever way they were drawn, so matching on direction found none of the
 * four walls of a clockwise ballroom: every edit drew a second set beside it.
 */
export function findDrawnRoom(doc: RVDocument, room: RoomModel): DrawnRoom {
  const inWalls: RVNode[] = [];
  const elsewhere: RVNode[] = [];
  const hosts = new Set<RVNode>();
  for (const node of walk(doc)) {
    if (node.cls === 'RVWalls') for (const child of node.children) hosts.add(child);
    if (!DRAWABLE.has(node.cls) || !node.points.length) continue;
    (hosts.has(node) ? inWalls : elsewhere).push(node);
  }
  const index = (nodes: RVNode[]): Map<string, RVNode[]> => {
    const out = new Map<string, RVNode[]>();
    for (const node of nodes) {
      const key = signature(node.points);
      const list = out.get(key);
      if (list) list.push(node);
      else out.set(key, [node]);
    }
    return out;
  };
  const wallIndex = index(inWalls);
  const otherIndex = index(elsewhere);
  const used = new Set<RVNode>();
  const walls = new Map<string, DrawnWall[]>();
  const segments = allWalls(room);
  let left: WallSegment[] = [];

  for (const segment of segments) {
    const points = renderPoints(segment);
    const forward = signature(points);
    const backward = signature([...points].reverse());
    const hits: DrawnWall[] = [
      ...(wallIndex.get(forward) ?? []).map((node) => ({ node, reversed: false })),
      ...(wallIndex.get(backward) ?? []).map((node) => ({ node, reversed: true })),
    ].filter((hit) => !used.has(hit.node));
    // Two copies of one wall in the walls list move together: leaving either
    // behind is a wall the room does not have. Loose line work elsewhere that
    // happens to lie on a wall is not a wall, so only the first is taken.
    if (!hits.length) {
      const loose = [
        ...(otherIndex.get(forward) ?? []).map((node) => ({ node, reversed: false })),
        ...(otherIndex.get(backward) ?? []).map((node) => ({ node, reversed: true })),
      ].find((hit) => !used.has(hit.node));
      if (loose) hits.push(loose);
    }
    if (!hits.length && points.length === 2) {
      // Corners that do not quite meet: the model joined them, the file did not.
      const near = inWalls.find(
        (node) =>
          !used.has(node) &&
          node.points.length === 2 &&
          ((close(node.points[0], points[0]) && close(node.points[1], points[1])) ||
            (close(node.points[0], points[1]) && close(node.points[1], points[0]))),
      );
      if (near) hits.push({ node: near, reversed: !close(near.points[0], points[0]) });
    }
    if (!hits.length) {
      left.push(segment);
      continue;
    }
    for (const hit of hits) used.add(hit.node);
    walls.set(segment.id, hits);
  }

  // What is left may be drawn together: one rectangle for the whole room.
  const shared: DrawnRoom['shared'] = [];
  if (left.length) {
    for (const node of inWalls) {
      if (used.has(node) || node.points.length < 3) continue;
      const ring =
        node.cls === 'RVSegmentRect' && !close(node.points[0], node.points[node.points.length - 1])
          ? [...node.points, node.points[0]]
          : node.points;
      const ids: string[] = [];
      let all = true;
      for (let i = 0; i + 1 < ring.length && all; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        if (close(a, b)) continue;
        const wall = segments.find(
          (w) => !w.bulge && ((close(w.start, a) && close(w.end, b)) || (close(w.start, b) && close(w.end, a))),
        );
        if (wall) ids.push(wall.id);
        else all = false;
      }
      if (!all || !ids.length || !ids.some((id) => left.some((w) => w.id === id))) continue;
      used.add(node);
      shared.push({ node, ids });
      left = left.filter((w) => !ids.includes(w.id));
    }
  }
  return { walls, shared, missing: left, strays: inWalls.filter((node) => !used.has(node)) };
}

/**
 * Where new wall geometry should go.
 *
 * Only a container that means "room" will do. An `RVGeometry` would accept the
 * children happily, but the ones in a plan belong to placed shapes, and a wall
 * filed under a table is classified as furniture — so the room would draw
 * correctly, save correctly, and then fail to be recognised as a room when the
 * file was reopened. `plan-skeleton.ts` owns both answers now — this used to be
 * one of six copies of the same search, two of which walked the roots backwards.
 */
function findWallHost(doc: RVDocument): RVNode | null {
  return planWalls(doc) ?? planBody(doc);
}

function classFor(points: Point[]): SynthesizableSegment {
  return points.length === 2 ? 'RVSegmentLine' : 'RVSegmentPoly';
}

/**
 * Draws a room into the plan, replacing the walls of `previous`.
 *
 * Pass `previous` as the room as it was last drawn — normally the copy in the
 * companion document. Omit it the first time a room is drawn.
 *
 * The caller must run `verifyWritable` before saving. Nothing here writes to
 * disk, and a failed verification means the document should be discarded
 * rather than repaired.
 */
export function applyRoom(doc: RVDocument, room: RoomModel, previous?: RoomModel): RoomRenderResult {
  const result: RoomRenderResult = {
    ok: true,
    updated: 0,
    created: 0,
    removed: 0,
    unmatched: 0,
    createdIds: [],
  };

  // Pair each wall of the previous model with the object that drew it.
  const drawn: DrawnRoom = previous ? findDrawnRoom(doc, previous) : { walls: new Map(), shared: [], missing: [], strays: [] };
  const drawnBefore = drawn.walls;
  // A cut-out saved before cut-outs were drawn has no lines to find; it gets them now.
  const outer = new Set(previous?.walls);
  result.unmatched = drawn.missing.filter((w) => outer.has(w)).length;
  const before = new Map((previous ? allWalls(previous) : []).map((w) => [w.id, w]));

  const wanted = new Map(allWalls(room).map((w) => [w.id, w]));
  const remove = (node: RVNode): void => {
    if (deleteNode(doc, indexDocument(doc), node).ok) result.removed++;
  };

  // One object drawing several walls cannot follow one of them. It stays if
  // none of its walls changed; otherwise each wall gets a line of its own, in
  // the same pen.
  const settled = new Set<string>();
  let pen: RVNode | undefined;
  for (const { node, ids } of drawn.shared) {
    const same = ids.every((id) => {
      const was = before.get(id);
      const now = wanted.get(id);
      return !!was && !!now && signature(renderPoints(was)) === signature(renderPoints(now));
    });
    if (same) {
      for (const id of ids) settled.add(id);
      result.updated += ids.length;
      continue;
    }
    pen ??= node;
    remove(node);
  }

  // Walls the room no longer has come out of the plan.
  for (const [id, hits] of [...drawnBefore]) {
    pen ??= hits[0]?.node;
    if (wanted.has(id)) continue;
    for (const hit of hits) remove(hit.node);
    drawnBefore.delete(id);
  }

  let host: RVNode | null = null;
  const ensureHost = (): RVNode | null => {
    if (host) return host;
    host = findWallHost(doc);
    if (host) return host;
    // A plan with no container to put walls in gets one.
    const made = createContainer(doc, { cls: 'RVWalls' });
    if (!made.ok || !made.node) return null;
    if (!addRoot(doc, made.node).ok) return null;
    host = made.node;
    return host;
  };

  for (const segment of allWalls(room)) {
    if (settled.has(segment.id)) continue;
    const points = renderPoints(segment);
    const existing = drawnBefore.get(segment.id) ?? [];

    // A wall that kept its shape class can be moved rather than replaced,
    // which preserves the pen and fill bytes the original object carried, and
    // the direction it was drawn in.
    if (existing.length && existing.every((hit) => hit.node.fields.pointCount === points.length)) {
      const was = before.get(segment.id);
      const unchanged = !!was && signature(renderPoints(was)) === signature(points);
      // An untouched wall keeps its own bytes, down to a joint that is a hair off.
      const moved =
        unchanged ||
        existing.every((hit) => setPoints(doc, hit.node, hit.reversed ? [...points].reverse() : points).ok);
      if (moved) {
        result.updated++;
        continue;
      }
    }

    // Otherwise it is replaced: a straight wall that became a curve needs a
    // different number of points, and the array cannot be resized in place.
    const style = existing[0]?.node ?? pen;
    for (const hit of existing) remove(hit.node);

    const container = ensureHost();
    if (!container) {
      return { ...result, ok: false, reason: 'this plan has nowhere to put wall geometry' };
    }

    const built = createSegment(doc, {
      cls: classFor(points),
      points,
      ...(style ? { styleNode: style, ...(style.color != null ? { color: style.color } : {}) } : {}),
    });
    if (!built.ok || !built.node) {
      return { ...result, ok: false, reason: built.reason ?? 'the wall could not be built' };
    }
    const added = appendChild(doc, container, built.node);
    if (!added.ok) return { ...result, ok: false, reason: added.reason };

    result.createdIds.push(built.node.id);
    result.created++;
  }

  // The plan keeps the size of its walls in three records of its own.
  const extent = wallExtent(doc);
  if (extent) setRoomRect(doc, extent);

  return result;
}
