/** The far end of a line, rectangle or ellipse whose size was typed. */

import type { DrawShape } from './tool/machine.js';

type Point = { x: number; y: number };

/**
 * `first` is a line's length or a box's width; `second` a line's angle in
 * degrees (counter-clockwise from the right, plan y up) or a box's depth.
 * `undefined` means not typed, and that part is taken from the pointer; `null`
 * or a number that cannot be a size refuses the whole thing.
 */
export function typedSpanEnd(
  shape: DrawShape,
  from: Point,
  pointer: Point | null,
  typed: { first?: number | null; second?: number | null },
): Point | null {
  const dx = pointer ? pointer.x - from.x : 0;
  const dy = pointer ? pointer.y - from.y : 0;
  const bad = (n: number | null | undefined) => n === null || (n !== undefined && !Number.isFinite(n));
  if (bad(typed.first) || bad(typed.second)) return null;
  if (shape === 'line') {
    const length = typed.first ?? Math.hypot(dx, dy);
    if (!(length > 0)) return null;
    const angle = typed.second === undefined ? Math.atan2(dy, dx) : (typed.second! * Math.PI) / 180;
    return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length };
  }
  const width = typed.first ?? Math.abs(dx);
  const depth = typed.second ?? Math.abs(dy);
  if (!(width > 0) || !(depth > 0)) return null;
  // To the right and down the sheet when the pointer has not said otherwise.
  return { x: from.x + (dx < 0 ? -width : width), y: from.y + (dy > 0 ? depth : -depth) };
}
