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
  if (cls === 'RVSegmentPoly' && drawn && isDrawnEllipse(drawn.pts)) return 'Ellipse';
  return WORDS[cls] ?? cls.replace(/^RV/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}

/**
 * VenueDraft draws an ellipse as many short sides. Turned or stretched, each
 * corner still stands the same way between its neighbors about the middle.
 */
function isDrawnEllipse(pts: readonly number[]): boolean {
  let n = Math.floor(pts.length / 2);
  if (n > 1 && Math.hypot(pts[0]! - pts[2 * n - 2]!, pts[1]! - pts[2 * n - 1]!) < 1) n--;
  if (n < 24) return false;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += pts[2 * i]! / n;
    cy += pts[2 * i + 1]! / n;
  }
  const k = 2 * Math.cos((2 * Math.PI) / n);
  for (let i = 0; i < n; i++) {
    const a = 2 * ((i + n - 1) % n);
    const b = 2 * ((i + 1) % n);
    const dx = pts[a]! + pts[b]! - 2 * cx - k * (pts[2 * i]! - cx);
    const dy = pts[a + 1]! + pts[b + 1]! - 2 * cy - k * (pts[2 * i + 1]! - cy);
    // The file keeps whole tenths of an inch.
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) return false;
  }
  return true;
}
