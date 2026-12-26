/**
 * AABB overlap candidates for place/move — scene or live document.
 *
 * Deliberately axis-aligned (same as `format/overlap.ts`). Walls/region are
 * skipped by default: thin wall boxes false-positive against furniture that
 * sits along the perimeter. Stack-on pairs are filtered by the caller so a
 * laptop on a table is not treated as a mistake.
 */

import { classify, type Category } from '../inventory/classify.js';
import { showGear } from '../gear/show-gear.js';
import {
  besidePosition,
  describeOverlap,
  findOverlaps,
  intersection,
  type Box,
  type Overlap,
  type OverlapCandidate,
} from '../format/overlap.js';
import { measureNode } from '../format/edit.js';
import { shapeName } from '../format/definition.js';
import { walk, type RVDocument, type RVNode } from '../format/rv.js';
import type { Scene } from '../format/scene.js';
import { objectLinkPairKey, type ObjectLinkKind } from './object-links.js';

export interface PlaceMoveOverlapOptions {
  /** Recolor only: a drag through a color picker counts as one undo step. */
  joinSteps?: boolean;
  allowOverlap?: boolean;
  nudge?: boolean;
  /**
   * Rotate only: turn about this plan point instead of the item's own middle.
   * A drape section joined at one end swings about that joint.
   */
  pivot?: { x: number; y: number };
  /**
   * Duplicate only: mirror the copy across its long axis, then move it so its
   * joint nearest this plan point sits on it (a staggered drape run).
   */
  mirrorAt?: { x: number; y: number };
  /**
   * Extra turn, in degrees, applied to a freshly placed item. Set while placing
   * so every copy lands already facing the way the last one was turned, instead
   * of being placed square and rotated by hand afterwards.
   */
  rotate?: number;
  /**
   * Move only: corners of neighbouring walls that sit on a corner of what is
   * being moved. Each is carried by the same distance, so walls that met at a
   * corner stay joined and the neighbours stretch. `x`/`y` is where the corner
   * is before the move, which lets the main process apply the move it
   * actually made (after overlap nudging) rather than the one asked for.
   */
  stretch?: Array<{ nodeId: number; selectId: number; pointIndex: number; x: number; y: number }>;
  /**
   * Move, rotate, duplicate and delete: a table brings the chairs set around it, the ones nearer
   * to it than to any other table, so moving a table never strands its seats.
   */
  withChairs?: boolean;
  /** Delete only: the lights hung on a truss go too, as when it was copied for a cut. */
  withLights?: boolean;
  /** Place only: draw it on a copy of the plan and return the drawing instead of placing it. */
  outline?: boolean;
  /** Flip only: mirror each item where it stands instead of the selection as one picture. */
  each?: boolean;
  /** Rotate only: unturned items the 3D view shows facing opposite to their drawing. */
  shownBack?: number[];
}

export type OverlapHit = Overlap;

export interface OverlapDecision {
  /** Clear, or allowed / already nudged. */
  ok: true;
  /** When nudge moved the subject; callers apply this delta (or re-place). */
  nudge?: { dx: number; dy: number; direction: 'left' | 'right' | 'up' | 'down' };
}

export interface OverlapBlocked {
  ok: false;
  reason: string;
  overlaps: OverlapHit[];
  /** Insertion-point / centre after a beside nudge, when one exists. */
  suggested?: { x: number; y: number };
}

/** World AABB for a placed shape from insertion + measured outline. */
export function worldAabb(node: RVNode): OverlapCandidate | null {
  if (node.cls !== 'RVShape') return null;
  const name = shapeName(node) ?? node.labels[0] ?? 'item';
  const at = node.points[0] ?? {
    x: (node.bounds.left + node.bounds.right) / 2,
    y: (node.bounds.top + node.bounds.bottom) / 2,
  };
  const measured = measureNode(node);
  let width = measured.width;
  let height = measured.height;
  if (!(width > 0 && height > 0)) {
    width = node.bounds.right - node.bounds.left;
    height = node.bounds.bottom - node.bounds.top;
  }
  if (!(width > 0 && height > 0)) return null;
  return {
    id: node.id,
    name,
    minX: at.x - width / 2,
    minY: at.y - height / 2,
    maxX: at.x + width / 2,
    maxY: at.y + height / 2,
  };
}

/**
 * Union AABB per selectable object from the flattened scene.
 *
 * @param excludeWalls default true — skip walls/region layers
 */
export function overlapCandidatesFromScene(
  scene: Scene,
  options?: { excludeWalls?: boolean; excludeIds?: Iterable<number> },
): OverlapCandidate[] {
  const exclude = new Set(options?.excludeIds ?? []);
  const excludeWalls = options?.excludeWalls !== false;
  const byId = new Map<number, OverlapCandidate>();

  for (const primitive of scene.primitives) {
    if (primitive.type === 'text' || primitive.type === 'dimension') continue;
    if (excludeWalls && (primitive.layer === 'walls' || primitive.layer === 'region')) continue;
    if (exclude.has(primitive.selectId)) continue;
    const pts = primitive.pts;
    if (pts.length < 2) continue;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    if (!(maxX > minX && maxY > minY)) continue;

    const existing = byId.get(primitive.selectId);
    if (!existing) {
      byId.set(primitive.selectId, {
        id: primitive.selectId,
        name: primitive.owner ?? primitive.cls,
        minX,
        minY,
        maxX,
        maxY,
      });
    } else {
      existing.minX = Math.min(existing.minX, minX);
      existing.minY = Math.min(existing.minY, minY);
      existing.maxX = Math.max(existing.maxX, maxX);
      existing.maxY = Math.max(existing.maxY, maxY);
      if (primitive.owner) existing.name = primitive.owner;
    }
  }

  return [...byId.values()];
}

/** Placed RVShapes in the live document (for checks inside an edit). */
export function overlapCandidatesFromDocument(
  doc: RVDocument,
  options?: { excludeIds?: Iterable<number> },
): OverlapCandidate[] {
  const exclude = new Set(options?.excludeIds ?? []);
  const out: OverlapCandidate[] = [];
  for (const node of walk(doc)) {
    if (node.cls !== 'RVShape') continue;
    if (exclude.has(node.id)) continue;
    const box = worldAabb(node);
    if (box) out.push(box);
  }
  return out;
}

/** Drop candidates that are stack-on linked to any of the subject ids. */
export function excludeStackOnPairs(
  subjectIds: Iterable<number>,
  candidates: OverlapCandidate[],
  kinds: Map<string, ObjectLinkKind>,
): OverlapCandidate[] {
  const subjects = [...subjectIds];
  if (!subjects.length) return candidates;
  return candidates.filter((candidate) => {
    for (const id of subjects) {
      if (kinds.get(objectLinkPairKey(id, candidate.id)) === 'stack-on') return false;
    }
    return true;
  });
}

/**
 * Leaves out what an item up in the air passes over, or under: a light on a
 * flown truss does not hit the stage and carpet below it. Things with no known
 * height stay in.
 */
export function overlapsAtHeight(
  others: OverlapCandidate[],
  heights: ReadonlyMap<number, { elevation: number; top: number }>,
  bottom: number,
  top: number,
): OverlapCandidate[] {
  return others.filter((other) => {
    const at = heights.get(other.id);
    return !at || (at.top > bottom && at.elevation < top);
  });
}

export function translateBox(box: Box, dx: number, dy: number): Box {
  return {
    minX: box.minX + dx,
    minY: box.minY + dy,
    maxX: box.maxX + dx,
    maxY: box.maxY + dy,
  };
}

function objectCategory(name: string): Category {
  return classify(name).category;
}

const HANGS = new Set<Category>(['moving-light', 'par-light', 'ellipsoidal', 'light-batten']);
const TABLES = new Set<Category>(['table-rect', 'table-round', 'desk']);
const TABLETOP_WORDS = /\b(switcher|laptop|macbook|mixer|console|playback|scaler|router|intercom|clicker|encoder)\b/i;
/** Wider than this and it stands on its own legs. */
const TABLETOP_MAX = 5 * 120;

/** What an item put here would stand on or hang from: a table for a console, a flown truss for a light. */
export function supportFor(
  subjectName: string,
  subject: Box,
  others: Array<OverlapCandidate & { elevation: number; top: number }>,
): { id: number; name: string; how: 'on' | 'from'; height: number } | null {
  const kind = objectCategory(subjectName);
  const x = (subject.minX + subject.maxX) / 2;
  const y = (subject.minY + subject.maxY) / 2;
  const under = (box: Box, reach: number) =>
    x >= box.minX - reach && x <= box.maxX + reach && y >= box.minY - reach && y <= box.maxY + reach;
  if (HANGS.has(kind)) {
    const truss = others.find((o) => o.elevation > 0 && objectCategory(o.name) === 'truss' && under(o, 60));
    return truss ? { id: truss.id, name: truss.name, how: 'from', height: truss.elevation } : null;
  }
  if (!sitsOnTables(subjectName) || Math.max(subject.maxX - subject.minX, subject.maxY - subject.minY) > TABLETOP_MAX) return null;
  const table = others.find((o) => TABLES.has(objectCategory(o.name)) && under(o, 0));
  return table ? { id: table.id, name: table.name, how: 'on', height: table.top } : null;
}

/** The lights hung on these trusses: over the truss, at its height, and not nearer to another one. */
export function hungOnTrusses(
  trussIds: ReadonlySet<number>,
  items: Array<Box & { id: number; name: string; elevation: number; top: number }>,
): number[] {
  const trusses = items.filter((o) => o.elevation > 0 && objectCategory(o.name) === 'truss');
  if (!trusses.some((t) => trussIds.has(t.id))) return [];
  return items
    .filter((item) => {
      if (trussIds.has(item.id) || item.elevation <= 0 || !HANGS.has(objectCategory(item.name))) return false;
      const x = (item.minX + item.maxX) / 2;
      const y = (item.minY + item.maxY) / 2;
      const off = (t: Box) => Math.hypot(Math.max(t.minX - x, 0, x - t.maxX), Math.max(t.minY - y, 0, y - t.maxY));
      const near = trusses
        .filter((t) => item.top >= t.elevation - 120 && item.elevation <= t.top + 120 && off(t) <= 60)
        .sort((a, b) => off(a) - off(b) || Number(trussIds.has(b.id)) - Number(trussIds.has(a.id)))[0];
      return !!near && trussIds.has(near.id);
    })
    .map((item) => item.id);
}

function sitsOnTables(name: string): boolean {
  const shown = showGear(name);
  if (shown) return shown.desk === true;
  const kind = objectCategory(name);
  if (kind === 'lighting-console' || kind === 'mixer' || kind === 'flat-panel' || kind === 'projector') return true;
  return kind === 'not-drawn' && TABLETOP_WORDS.test(name) && !/\b(table|desk|cart)\b/i.test(name);
}

/**
 * Category-aware overlap exceptions — deliberate stacks the user expects.
 * Everything else at or above the overlap threshold is blocked.
 */
export function isAllowedOverlap(subjectName: string, otherName: string, fraction: number): boolean {
  const a = objectCategory(subjectName);
  const b = objectCategory(otherName);
  if (a === b && a === 'truss' && fraction < 0.35) return true;
  if (a === 'projector' && (b === 'riser' || b === 'table-round' || b === 'table-rect' || b === 'desk')) {
    return true;
  }
  if (TABLES.has(b) && sitsOnTables(subjectName)) return true;
  if (HANGS.has(a) && b === 'truss') return true;
  if (a === 'person' && b === 'chair') return true;
  if (a === 'speaker' && (b === 'riser' || b === 'truss')) return true;
  if ((a === 'flat-panel' || a === 'screen') && (b === 'riser' || b === 'truss' || b === 'table-rect')) {
    return true;
  }
  return false;
}

function filterBlockingOverlaps(
  subjectName: string,
  overlaps: Overlap[],
  others: OverlapCandidate[],
): Overlap[] {
  return overlaps.filter((hit) => {
    const other = others.find((c) => c.id === hit.id);
    if (!other) return true;
    return !isAllowedOverlap(subjectName, other.name, hit.fraction);
  });
}

/**
 * Decide whether a subject box may occupy its current (or proposed) place.
 *
 * `anchor` is the insertion / centre used for `suggested` when nudging beside.
 */
export function decideOverlap(
  subject: Box,
  others: OverlapCandidate[],
  anchor: { x: number; y: number },
  options?: PlaceMoveOverlapOptions & { subjectName?: string },
): OverlapDecision | OverlapBlocked {
  const raw = findOverlaps(subject, others);
  const overlaps = options?.subjectName
    ? filterBlockingOverlaps(options.subjectName, raw, others)
    : raw;
  if (!overlaps.length) return { ok: true };

  if (options?.allowOverlap) return { ok: true };

  const blockers: Box[] = [];
  for (const hit of overlaps) {
    const box = others.find((c) => c.id === hit.id);
    if (box) blockers.push(box);
  }
  const nudge = besidePosition(subject, blockers);
  const suggested = nudge
    ? { x: anchor.x + nudge.dx, y: anchor.y + nudge.dy }
    : undefined;

  if (options?.nudge) {
    if (!nudge) {
      return {
        ok: false,
        reason: describeOverlap(overlaps),
        overlaps,
        suggested,
      };
    }
    return { ok: true, nudge };
  }

  return {
    ok: false,
    reason: describeOverlap(overlaps),
    overlaps,
    suggested,
  };
}

export interface ClearanceIssue {
  id: number;
  name: string;
  /** What it sits in, deepest first (deliberate stacks, like a projector on a table, are left out). */
  overlaps: string[];
  /** A door whose 3 ft clear space it stands in, so an exit path is blocked. */
  blocksExit: string | null;
}

/** Clear space kept round a door and its swing (plan units, tenths of an inch). */
const EXIT_CLEAR = 360;

/**
 * Items that overlap other gear or stand in a door's clear space. Checks
 * `ids` (or every placed item) against the rest of the plan. Same footprint
 * boxes as the place/move overlap check; doors and drape are never blockers.
 */
export function clearanceIssues(doc: RVDocument, ids?: Iterable<number>, floors?: Map<number, Set<string>>): ClearanceIssue[] {
  const all = overlapCandidatesFromDocument(doc);
  const kind = (name: string) => objectCategory(name);
  // Flown and high gear (lights, truss, lifts) passes over the floor below it,
  // so in a top-down check only doors and the floor's own things block.
  const AIRBORNE = new Set<Category>(['moving-light', 'par-light', 'ellipsoidal', 'light-batten', 'truss', 'lift', 'light-tree', 'not-drawn']);
  const passive = (name: string) => {
    const k = kind(name);
    return k === 'door' || k === 'drape' || k === 'drape-upright' || AIRBORNE.has(k);
  };
  const doors = all.filter((c) => kind(c.name) === 'door');
  const others = all.filter((c) => !passive(c.name));
  const wanted = ids ? new Set([...ids].map(Number)) : null;
  const out: ClearanceIssue[] = [];
  for (const subject of others) {
    if (wanted && !wanted.has(subject.id)) continue;
    // On a plan with floors, only things on a floor this item stands on can block it.
    const mine = floors?.get(subject.id);
    const shares = (id: number) => {
      const theirs = floors?.get(id);
      return !mine || !theirs || [...theirs].some((f) => mine.has(f));
    };
    const rest = others.filter((c) => c.id !== subject.id && shares(c.id));
    const overlaps = filterBlockingOverlaps(subject.name, findOverlaps(subject, rest), rest).map((o) => o.name);
    const door = doors.find((d) => shares(d.id) &&
      intersection(subject, { minX: d.minX - EXIT_CLEAR, minY: d.minY - EXIT_CLEAR, maxX: d.maxX + EXIT_CLEAR, maxY: d.maxY + EXIT_CLEAR }),
    );
    if (overlaps.length || door) out.push({ id: subject.id, name: subject.name, overlaps, blocksExit: door?.name ?? null });
  }
  return out;
}
