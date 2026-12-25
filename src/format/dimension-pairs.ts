/**
 * Which text belongs to which dimension line.
 *
 * A dimension is two objects in the file, a line and the text at its middle,
 * as Room Viewer draws them. To the person who placed it, it is one thing: it
 * should count once, and deleting or moving the line should take the text too.
 */

interface PairPrimitive {
  selectId: number;
  cls: string;
  type: string;
  pts: number[];
  text?: string;
}

/** `31 ft  9 in`, `R 12' 6"`, `4.20 m`: a measurement and nothing else. */
const LENGTH_TEXT =
  /^(?:R|DIA|ARC)?\s*\d[\d.,\s]*(?:(?:'|’|′|ft|feet)[\s-]*(?:\d[\d.\s/]*(?:"|”|″|in|inches)?)?|"|”|″|in|inches|mm|cm|m)$/i;

/** How far the text may sit from the middle of its line: two feet. */
const REACH = 240;

/** Label id to dimension line id, nearest line first, one label to a line. */
export function dimensionLabels(primitives: readonly PairPrimitive[]): Map<number, number> {
  const lines = primitives.filter((p) => p.cls === 'RVDimensionLine' && p.pts.length >= 4);
  const pairs = new Map<number, number>();
  if (!lines.length) return pairs;
  const close: Array<{ label: number; line: number; far: number }> = [];
  for (const text of primitives) {
    if (text.type !== 'text' || !LENGTH_TEXT.test((text.text ?? '').trim())) continue;
    let sx = 0;
    let sy = 0;
    const n = text.pts.length / 2;
    if (!n) continue;
    for (let i = 0; i + 1 < text.pts.length; i += 2) {
      sx += text.pts[i]!;
      sy += text.pts[i + 1]!;
    }
    for (const line of lines) {
      const far = Math.hypot(sx / n - (line.pts[0]! + line.pts[2]!) / 2, sy / n - (line.pts[1]! + line.pts[3]!) / 2);
      if (far <= REACH) close.push({ label: text.selectId, line: line.selectId, far });
    }
  }
  close.sort((a, b) => a.far - b.far);
  const taken = new Set<number>();
  for (const { label, line } of close) {
    if (pairs.has(label) || taken.has(line)) continue;
    pairs.set(label, line);
    taken.add(line);
  }
  return pairs;
}
