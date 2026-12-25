/** What a person calls something drawn on the plan, from its file class and how it is drawn. */
import type { ScenePrimitive } from './scene.js';

const WORDS: Record<string, string> = {
  RVSegmentLine: 'Line',
  RVSegmentRect: 'Rectangle',
  RVSegmentPoly: 'Polyline',
  RVSegmentArc: 'Curve',
  RVSegmentOle: 'Embedded object',
  RVDimensionLine: 'Dimension',
  RVLabel: 'Label',
  RVShape: 'Item',
};

/** An open run of points that all lie on one circle: how a drawn arc is written. */
function isArc(p: readonly number[]): boolean {
  const n = p.length / 2;
  if (n < 5) return false;
  const [ax, ay] = [p[0]!, p[1]!];
  const [cx, cy] = [p[2 * n - 2]!, p[2 * n - 1]!];
  const m = Math.floor(n / 2);
  const [bx, by] = [p[2 * m]!, p[2 * m + 1]!];
  if (Math.hypot(cx - ax, cy - ay) < 1) return false;
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return false;
  const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  const x = (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d;
  const y = (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d;
  const r = Math.hypot(ax - x, ay - y);
  for (let i = 0; i < n; i++) {
    if (Math.abs(Math.hypot(p[2 * i]! - x, p[2 * i + 1]! - y) - r) > Math.max(0.5, r * 0.002)) return false;
  }
  return true;
}

/**
 * Room Viewer files an ellipse, an arc and a polyline under one class; how it
 * is drawn tells them apart. Without a primitive the class alone answers.
 */
export function shapeWord(cls: string, drawn?: Pick<ScenePrimitive, 'type' | 'pts'>): string {
  if (cls === 'RVSegmentPoly' && drawn?.type === 'bezier') {
    const p = drawn.pts;
    const n = p.length;
    const closed = n > 8 && Math.hypot(p[0]! - p[n - 2]!, p[1]! - p[n - 1]!) < 1;
    return closed ? 'Ellipse' : 'Curve';
  }
  if (cls === 'RVSegmentPoly' && drawn && isArc(drawn.pts)) return 'Arc';
  return WORDS[cls] ?? cls.replace(/^RV/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}
