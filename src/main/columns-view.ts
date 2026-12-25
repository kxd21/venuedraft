/**
 * The columns panel's view of a plan: every column, measured, and how much
 * clear floor each leaves to the nearest wall.
 */

import { clearanceToWalls, listColumns, type ColumnInfo, type WallRun } from '../format/columns.js';
import { containsPoint, flattenWall, type RoomModel } from '../format/room.js';
import type { RVDocument } from '../format/rv.js';
import { resolvePlanRoom } from './plan-model.js';

export interface ColumnView extends ColumnInfo {
  /** Clear distance from the column's face to the nearest wall, when the room is known. */
  clearance: number | null;
  /** 1-based number of that wall, matching the room panel's wall list. */
  nearestWall: number | null;
  /** Its center is not in the room. */
  outside: boolean;
}

export interface ColumnsView {
  columns: ColumnView[];
  /** The room's bounding box, so positions can be given from its walls. */
  room: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

export function columnsView(doc: RVDocument): ColumnsView {
  let walls: WallRun[] = [];
  let wallOf: number[] = [];
  let room: ColumnsView['room'] = null;
  let model: RoomModel | null = null;
  try {
    const resolved = resolvePlanRoom(doc);
    if (resolved.source !== 'none' && resolved.room.walls.length >= 3) {
      resolved.room.walls.forEach((wall, index) => {
        const pts = flattenWall(wall);
        for (let i = 1; i < pts.length; i++) {
          walls.push({ start: pts[i - 1]!, end: pts[i]! });
          wallOf.push(index);
        }
      });
      model = resolved.room;
      const all = walls.flatMap((w) => [w.start, w.end]);
      room = {
        minX: Math.min(...all.map((p) => p.x)),
        minY: Math.min(...all.map((p) => p.y)),
        maxX: Math.max(...all.map((p) => p.x)),
        maxY: Math.max(...all.map((p) => p.y)),
      };
    }
  } catch {
    walls = [];
    wallOf = [];
    room = null;
    model = null;
  }

  const columns = listColumns(doc).map((column) => {
    const gap = clearanceToWalls(column, walls);
    return {
      ...column,
      clearance: gap ? gap.distance : null,
      nearestWall: gap ? wallOf[gap.wall]! + 1 : null,
      outside: model ? !containsPoint(model, column) : false,
    };
  });
  return { columns, room };
}

/** Says so when columns just added or moved stand outside the room; null when they are all in it. */
export function outsideNote(doc: RVDocument, ids: readonly number[]): string | null {
  const mine = columnsView(doc).columns.filter((column) => ids.includes(column.id));
  const out = mine.filter((column) => column.outside).length;
  if (!out) return null;
  if (mine.length === 1) return 'That column is outside the room';
  return out === mine.length ? 'Those columns are all outside the room' : `${out} of those ${mine.length} columns ${out === 1 ? 'is' : 'are'} outside the room`;
}
