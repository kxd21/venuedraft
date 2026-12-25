/**
 * Which way a show faces on the plan, decided once for every view.
 *
 * "Front" means standing in the audience looking at the stage. The 3D presets,
 * the Front and Side views and the crew packet pictures all ask here, so what
 * is on the left in one is on the left in all of them.
 *
 * Plan x runs right and plan y runs up the page.
 */
import type { FloorsInfo } from '../../format/floors.js';

/** The side of the page the audience sits on. */
export type PlanSide = 'bottom' | 'top' | 'left' | 'right';

type P = readonly [number, number];

/** The nearest page direction from the stage to its audience (or to the open floor before chairs are in). */
export function audienceSide(room: { stage: P | null; audience: P | null; minX: number; minY: number; maxX: number; maxY: number }): PlanSide {
  if (!room.stage) return 'bottom';
  const [ax, ay] = room.audience ?? [(room.minX + room.maxX) / 2, (room.minY + room.maxY) / 2];
  const dx = ax - room.stage[0];
  const dy = ay - room.stage[1];
  if (Math.hypot(dx, dy) < 120) return 'bottom';
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'top' : 'bottom';
}

/** Unit plan direction from the stage to the audience. */
export function sideDirection(side: PlanSide): [number, number] {
  return side === 'bottom' ? [0, -1] : side === 'top' ? [0, 1] : side === 'left' ? [-1, 0] : [1, 0];
}

/** The plan as the audience sees it: x runs to their right, y away from them. */
export interface ShowFrame {
  point(x: number, y: number): [number, number];
  /** The other way: a move seen in the view, back on the plan. */
  toPlan(x: number, y: number): [number, number];
  angle(a: number): number;
  /** Width and depth trade places. */
  swaps: boolean;
}

export function showFrame(side: PlanSide): ShowFrame {
  const [dx, dy] = sideDirection(side);
  // Away from the audience, and to their right.
  const [fx, fy] = [0 - dx, 0 - dy];
  const [rx, ry] = [fy, 0 - fx];
  const turn = Math.atan2(0 - ry, rx);
  return {
    point: (x, y) => [x * rx + y * ry, x * fx + y * fy],
    toPlan: (x, y) => [x * rx + y * fx, x * ry + y * fy],
    angle: (a) => a + turn,
    swaps: dx !== 0,
  };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  facing?: number;
}

/** Items (centre and size) in the audience's frame. */
export function turnItems<T extends Box>(items: readonly T[], side: PlanSide): T[] {
  if (side === 'bottom') return items as T[];
  const f = showFrame(side);
  return items.map((it) => {
    const [x, y] = f.point(it.x, it.y);
    return {
      ...it,
      x,
      y,
      width: f.swaps ? it.height : it.width,
      height: f.swaps ? it.width : it.height,
      ...(it.facing != null ? { facing: f.angle(it.facing) } : {}),
    };
  });
}

export function turnBounds<T extends { minX: number; minY: number; maxX: number; maxY: number }>(room: T, side: PlanSide): T {
  if (side === 'bottom') return room;
  const f = showFrame(side);
  const [ax, ay] = f.point(room.minX, room.minY);
  const [bx, by] = f.point(room.maxX, room.maxY);
  return { ...room, minX: Math.min(ax, bx), minY: Math.min(ay, by), maxX: Math.max(ax, bx), maxY: Math.max(ay, by) };
}

export function turnFloors(info: FloorsInfo, side: PlanSide): FloorsInfo {
  if (side === 'bottom') return info;
  const f = showFrame(side);
  return {
    ...info,
    floors: info.floors.map((floor) => {
      if (!floor.area) return floor;
      const a = floor.area;
      const b = turnBounds({ minX: a.x, minY: a.y, maxX: a.x + a.width, maxY: a.y + a.height }, side);
      return { ...floor, area: { ...a, x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY } };
    }),
    items: info.items.map((it) => (it.climb != null ? { ...it, climb: f.angle(it.climb) } : it)),
  };
}
