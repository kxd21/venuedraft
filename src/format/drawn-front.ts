/**
 * Which way a placed item's drawing faces before it is turned, in one place.
 *
 * The library rule: at 0 degrees everything faces UP the page (plan +y). A
 * chair's back rest, a console's operator edge and a lectern's speaker are at
 * the bottom; a projector's lens, a speaker's grille and a panel's screen are
 * at the top. A few of Room Viewer's own shapes are drawn facing down.
 */

/** Room Viewer shapes drawn facing DOWN the page: its plasmas (arrow on the drawing), lectern and Folsom rack. */
const DRAWN_FACING_DOWN = /^\s*plasma\s*-|^\s*podium\s*\/\s*lectern\b|\bfolsom\b/i;

/** Room Viewer's projection screens are a bare bar: nothing on them says which side is the front. */
const NO_DRAWN_FRONT = /^\s*(fast\s*-?\s*fold|tripod)\s+\d(?!.*16\s*:\s*9)/i;

/** Front of an unturned item (plan radians), or null when its drawing shows none. */
export function unturnedFront(name: string): number | null {
  if (NO_DRAWN_FRONT.test(name)) return null;
  return DRAWN_FACING_DOWN.test(name) ? -Math.PI / 2 : Math.PI / 2;
}

const SEAT = /\bchairs?\b|\bbar\s*stools?\b|\bstools?\b/i;
const LECTERN = /\bpodium\b|\blectern\b/i;
const CONSOLE = /\bmixer\b|\bconsole\b|\blighting\s*control\b|\byamaha\b|\bdigico\b|\bhog\b|\bgrand\s*ma\d?\b|\bstage\s*setter\b|\bavid\b|\ballen\s*&\s*heath\b|\bmidas\b|\bsoundcraft\b|\bbehringer\b/i;

/**
 * VenueDraft up to 1.4.10 drew its consoles, director's and executive chairs
 * and lecterns upside down: turned to face the stage, a console showed its
 * faders to the stage and a chair its back. The saved turn was right; only the
 * drawing was not. `paths` are the item's outlines with its turn taken off,
 * flat [x0, y0, x1, y1, ...], y up the page.
 */
export function isDrawnBackwards(name: string, paths: ReadonlyArray<readonly number[]>): boolean {
  const seat = SEAT.test(name);
  const lectern = LECTERN.test(name) && !DRAWN_FACING_DOWN.test(name);
  if (!seat && !lectern && !CONSOLE.test(name)) return false;
  const boxes = paths.filter((p) => p.length >= 4).map(boxOf);
  if (boxes.length < 2) return false;
  const all = boxes.reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), n: 0 }));
  const w = all.x1 - all.x0;
  const d = all.y1 - all.y0;
  if (w <= 0 || d <= 0) return false;
  /** Height up the drawing, 0 at the bottom edge and 1 at the top. */
  const up = (y: number) => (y - all.y0) / d;
  if (seat) {
    // The back rest: a full-width bar along one edge, thinner than the seat,
    // with the seat reaching the other edge.
    const bar = (b: Box) => b.x1 - b.x0 > w * 0.9 && b.y1 - b.y0 < d * 0.3;
    const back = boxes.filter((b) => bar(b) && up(b.y0) > 0.7 && up(b.y1) > 0.98);
    const other = boxes.some((b) => bar(b) && up(b.y1) < 0.3);
    const cushion = boxes.some((b) => up(b.y0) < 0.02 && up(b.y1) > 0.7 && up(b.y1) < 0.95 && b.x1 - b.x0 > w * 0.7);
    return back.length > 0 && cushion && !other;
  }
  if (lectern) {
    // The lip that stops papers sliding off, on the speaker's side.
    const lips = boxes.filter((b) => b.n === 2 && b.y1 - b.y0 < d * 0.02 && b.x1 - b.x0 > w * 0.8);
    return lips.length > 0 && lips.every((b) => up(b.y0) > 0.7);
  }
  // Fader slots run front to back along the operator's edge.
  const faders = boxes.filter((b) => b.n === 2 && b.x1 - b.x0 < w * 0.02 && b.y1 - b.y0 > d * 0.2);
  if (faders.length < 4) return false;
  return faders.reduce((t, b) => t + up((b.y0 + b.y1) / 2), 0) / faders.length > 0.6;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Points in the path. */
  n: number;
}

function boxOf(pts: readonly number[]): Box {
  const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: Math.floor(pts.length / 2) };
  for (let i = 0; i + 1 < pts.length; i += 2) {
    b.x0 = Math.min(b.x0, pts[i]!);
    b.x1 = Math.max(b.x1, pts[i]!);
    b.y0 = Math.min(b.y0, pts[i + 1]!);
    b.y1 = Math.max(b.y1, pts[i + 1]!);
  }
  return b;
}
