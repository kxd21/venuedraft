/**
 * Place copies of a node on a rectangular grid (Illustrator-style array).
 *
 * The original stays at (0,0) of the grid. gapX / gapY is the clear space left
 * between one copy and the next. Product of columns × rows is capped at 200.
 */

import type { RVDocument, RVNode } from './rv.js';
import { duplicateNode, indexDocument, measureNode, nodeCentre, type DocumentIndex, type EditResult } from './edit.js';

export const ARRAY_GRID_MAX = 200;

export interface ArrayGridRequest {
  columns: number;
  rows: number;
  /** Clear space between copies across. Touching when omitted. */
  gapX?: number;
  /** Clear space between copies up and down. Touching when omitted. */
  gapY?: number;
  /** Which way the copies go from the original, in plan axes (y up the page). Right and down unless said. */
  towardX?: 1 | -1;
  towardY?: 1 | -1;
  /** Items copied along with it: the chairs around a table. */
  with?: RVNode[];
}

export function arrayGrid(
  doc: RVDocument,
  index: DocumentIndex,
  node: RVNode,
  request: ArrayGridRequest,
): EditResult & { created?: number[]; copies?: Array<{ from: number; to: number }> } {
  const columns = Math.floor(Number(request.columns));
  const rows = Math.floor(Number(request.rows));
  if (!(columns >= 1 && rows >= 1)) {
    return { ok: false, reason: 'enter at least 1 column and 1 row' };
  }
  const total = columns * rows;
  if (total < 2) {
    return { ok: false, reason: 'array needs at least two cells (try 2×1 or 1×2)' };
  }
  if (total > ARRAY_GRID_MAX) {
    return {
      ok: false,
      reason: `array is capped at ${ARRAY_GRID_MAX} items. Use the seating planner for full-room fills`,
    };
  }

  const members = [node, ...(request.with ?? [])];
  const size = extentOf(members);
  const stepX = size.width + (Number.isFinite(request.gapX) ? request.gapX! : 0);
  const stepY = size.height + (Number.isFinite(request.gapY) ? request.gapY! : 0);
  if ((columns > 1 && !(stepX > 0)) || (rows > 1 && !(stepY > 0))) {
    return { ok: false, reason: 'that gap leaves no room between copies' };
  }
  const toX = request.towardX === -1 ? -stepX : stepX;
  const toY = request.towardY === 1 ? stepY : -stepY;

  const created: number[] = members.map((member) => member.id);
  const copies: Array<{ from: number; to: number }> = [];
  let workingIndex = index;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      if (col === 0 && row === 0) continue;
      for (const { id } of members) {
        const source = workingIndex.byId.get(id);
        if (!source) return { ok: false, reason: 'original object no longer exists' };
        const result = duplicateNode(doc, workingIndex, source, col * toX, row * toY);
        if (!result.ok) return result;
        // The copy itself, not the outline inside it: callers select these, and a
        // six-piece truss run came back as "131 selected".
        if (result.created?.length) {
          created.push(result.created[0]!);
          copies.push({ from: id, to: result.created[0]! });
        }
        workingIndex = indexDocument(doc);
      }
    }
  }

  return { ok: true, created, copies };
}

/** The box round everything that is copied, square to the plan. */
function extentOf(nodes: RVNode[]): { width: number; height: number } {
  if (nodes.length === 1) return measureNode(nodes[0]!);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const at = nodeCentre(node);
    if (!at) continue;
    const { width, height } = measureNode(node);
    minX = Math.min(minX, at.x - width / 2);
    maxX = Math.max(maxX, at.x + width / 2);
    minY = Math.min(minY, at.y - height / 2);
    maxY = Math.max(maxY, at.y + height / 2);
  }
  return Number.isFinite(minX) ? { width: maxX - minX, height: maxY - minY } : { width: 0, height: 0 };
}
