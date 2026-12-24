/**
 * A small picture of a whole plan, for the recent shows on Home.
 *
 * Two SVG paths: the room, and what stands in it. Small things such as chairs
 * become plain boxes, so a 2,000-seat plan stays a light picture.
 */
import type { Scene, ScenePrimitive } from './scene.js';

export interface PlanPreview {
  width: number;
  height: number;
  /** SVG path data for the walls. */
  room: string;
  /** SVG path data for everything placed or drawn in it. */
  items: string;
}

/** The longer side of the picture, in SVG units. */
const SIZE = 400;
/** Anything smaller than this on both sides is drawn as a box. */
const BOXED = 14;
/** The most path data sent for one card. */
const MAX_CHARS = 200_000;

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boxOf(primitives: ScenePrimitive[]): Box | null {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { pts } of primitives) {
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      box.minX = Math.min(box.minX, x);
      box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y);
      box.maxY = Math.max(box.maxY, y);
    }
  }
  return box.maxX >= box.minX ? box : null;
}

/** Null when there is nothing worth a picture, such as a plan with no room yet. */
export function planPreview(scene: Scene): PlanPreview | null {
  // Notes and dimensions are unreadable this small, and text stands far outside the room.
  const drawn = scene.primitives.filter(
    (p) => p.type !== 'text' && p.type !== 'dimension' && p.layer !== 'annotation' && !p.paperInk && p.discipline !== 'measurements',
  );
  const walls = drawn.filter((p) => p.layer === 'walls');
  const frame = boxOf(walls) ?? boxOf(drawn);
  if (!frame) return null;
  const spanX = frame.maxX - frame.minX;
  const spanY = frame.maxY - frame.minY;
  const span = Math.max(spanX, spanY);
  if (!(span > 0)) return null;

  const scale = SIZE / span;
  const at = (n: number) => Math.round(n * 10) / 10;
  const px = (x: number) => at((x - frame.minX) * scale);
  // Stored y points up; a picture's points down.
  const py = (y: number) => at((frame.maxY - y) * scale);

  const trace = (p: ScenePrimitive): string => {
    const at2 = (i: number) => `${px(p.pts[i]!)} ${py(p.pts[i + 1]!)}`;
    if (p.pts.length < 4 || p.pts.some((n) => !Number.isFinite(n))) return '';
    if (p.type === 'bezier') return p.pts.length < 8 ? '' : `M${at2(0)}C${at2(2)} ${at2(4)} ${at2(6)}`;
    let d = `M${at2(0)}`;
    for (let i = 2; i + 1 < p.pts.length; i += 2) d += `L${at2(i)}`;
    return p.type === 'polygon' ? `${d}Z` : d;
  };

  const groups = new Map<number, ScenePrimitive[]>();
  for (const p of drawn) {
    if (p.layer === 'walls') continue;
    const group = groups.get(p.selectId);
    if (group) group.push(p);
    else groups.set(p.selectId, [p]);
  }

  let items = '';
  for (const group of groups.values()) {
    if (items.length > MAX_CHARS) break;
    const box = boxOf(group);
    // Left off the picture: parked outside the room, where the card would cut it.
    if (!box || box.maxX < frame.minX || box.minX > frame.maxX || box.maxY < frame.minY || box.minY > frame.maxY) continue;
    const w = at((box.maxX - box.minX) * scale);
    const h = at((box.maxY - box.minY) * scale);
    if (w < BOXED && h < BOXED) {
      items += `M${px(box.minX)} ${py(box.maxY)}h${w}v${h}h${-w}Z`;
      continue;
    }
    // A whole seating block can be one group, so the limit holds inside it too.
    for (const p of group) {
      if (items.length > MAX_CHARS) break;
      items += trace(p);
    }
  }

  return { width: at(spanX * scale), height: at(spanY * scale), room: walls.map(trace).join(''), items };
}
