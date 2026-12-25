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
  return WORDS[cls] ?? cls.replace(/^RV/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}
