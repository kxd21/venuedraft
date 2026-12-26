/**
 * Sets a placed door or opening into a wall.
 *
 * A door's drawing is a jamb across the wall and a leaf swinging off it. Its
 * insertion point is the middle of that whole drawing, so putting the point on
 * the wall left the jamb feet inside the room and half the door outside. The
 * jamb is what belongs on the wall line, and Room Viewer paints it white, which
 * is what opens the gap.
 */

import { moveNode, recolorNode, rotateNode, type EditResult } from './edit.js';
import type { Point, RVDocument, RVNode } from './rv.js';
import { doorFacingTurn, type WallSnap } from './wall-snap.js';

const WHITE = 0xffffff;

export function seatInWall(doc: RVDocument, node: RVNode, name: string, snap: WallSnap, inside: Point): EditResult {
  const turn = doorFacingTurn(snap, name, inside);
  if (turn) {
    const turned = rotateNode(doc, node, turn);
    if (!turned.ok) return turned;
  }

  const along = { x: Math.cos(snap.angle), y: Math.sin(snap.angle) };
  const side = Math.sign((inside.x - snap.x) * -along.y + (inside.y - snap.y) * along.x) || 1;
  const inward = { x: -along.y * side, y: along.x * side };
  const at = node.points[0] ?? { x: 0, y: 0 };
  /** How far a set of the drawing's points reaches along the wall and into the room. */
  const reach = (points: readonly Point[]) => {
    const a = points.map((p) => (at.x + p.x - snap.x) * along.x + (at.y + p.y - snap.y) * along.y);
    const d = points.map((p) => (at.x + p.x - snap.x) * inward.x + (at.y + p.y - snap.y) * inward.y);
    return { from: Math.min(...a), to: Math.max(...a), low: Math.min(...d), high: Math.max(...d) };
  };

  const parts = node.children.find((c) => c.cls === 'RVGeometry')?.children ?? [];
  if (!parts.some((p) => p.points.length)) return { ok: true };

  const measure = () => {
    const live = parts.flatMap((p) => (p.cls === 'RVSegmentArc' && p.points.length >= 4 ? p.points.slice(-4) : p.points));
    const whole = reach(live);
    const width = whole.to - whole.from;
    let jamb: { part: RVNode; low: number; high: number } | null = null;
    for (const part of parts) {
      if (part.points.length < 4 || part.points.length > 5 || !/Rect|Poly/.test(part.cls)) continue;
      const r = reach(part.points);
      if (r.to - r.from < width * 0.6 || r.high - r.low > (r.to - r.from) * 0.3) continue;
      if (!jamb || r.high - r.low < jamb.high - jamb.low) jamb = { part, low: r.low, high: r.high };
    }
    return { whole, jamb };
  };
  let { whole, jamb } = measure();

  // An "(In)" door opens into the room and an "(Out)" door away from it.
  const opensOut = /\bout\b/i.test(name);
  if (jamb && (opensOut || /\bin\b/i.test(name))) {
    const leafInside = (whole.low + whole.high) / 2 - (jamb.low + jamb.high) / 2;
    if (Math.abs(leafInside) > 10 && leafInside > 0 === opensOut) {
      const turned = rotateNode(doc, node, Math.PI);
      if (!turned.ok) return turned;
      ({ whole, jamb } = measure());
    }
  }

  // No jamb of its own: a plain box stands against the wall on the side the
  // door opens to, the way Room Viewer's own plans have it.
  const off = jamb ? (jamb.low + jamb.high) / 2 : opensOut ? whole.high : whole.low;
  const slide = (whole.from + whole.to) / 2;
  const moved = moveNode(
    doc,
    node,
    -off * inward.x - slide * along.x,
    -off * inward.y - slide * along.y,
  );
  if (!moved.ok) return moved;
  if (jamb && parts.length > 1) recolorNode(doc, jamb.part, WHITE);
  return { ok: true };
}
