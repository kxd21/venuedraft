/**
 * The part of the plan you are working on, carried between Top and 3D, so
 * switching views never sends you back to the start.
 *
 * A view writes its spot when it closes and reads it when it opens. Front and
 * Side leave it alone, so it survives a trip through them.
 */
import { UNITS_PER_INCH } from '../../format/units.js';

export interface ViewSpot {
  /** Middle of what was in view, in plan units. */
  x: number;
  y: number;
  /** How much of the plan showed from the top of the view to the bottom, in plan units. */
  span: number;
  /** The whole room was showing, as fitted: the next view fits it too. */
  whole: boolean;
  /** The fit it belongs to. Opening a plan, or asking for a fit, starts over. */
  fit: number;
  /** Kept from the last time this plan was open: go there instead of fitting. */
  restore?: boolean;
  /** Where the 3D camera stood when 3D closed; dropped once the plan is moved. */
  pose?: SpotPose;
}

export interface SpotPose {
  position: [number, number, number];
  target: [number, number, number];
  /** What was selected then: a new selection leads instead. */
  selected: string;
}

/** The plan still shows what 3D left it on, so 3D can open just as it was. */
export function sameSpot(a: ViewSpot, b: ViewSpot): boolean {
  if (a.fit !== b.fit) return false;
  if (a.whole || b.whole) return a.whole && b.whole;
  const slack = 0.02 * a.span;
  return Math.abs(a.x - b.x) < slack && Math.abs(a.y - b.y) < slack && Math.abs(a.span - b.span) < slack;
}

const SPOTS = 'groundplan:plan-views';
const SPOTS_KEPT = 60;

/** Where a plan was last looked at, for opening it there when "Zoom to fit on open" is off. */
export function savedSpot(path: string): ViewSpot | null {
  try {
    const all = JSON.parse(localStorage.getItem(SPOTS) ?? '[]') as Array<[string, number, number, number]>;
    const found = all.find((entry) => entry[0] === path);
    if (!found || !found.slice(1).every((n) => Number.isFinite(n)) || !(found[3] > 0)) return null;
    return { x: found[1], y: found[2], span: found[3], whole: false, fit: 0, restore: true };
  } catch {
    return null;
  }
}

export function saveSpot(path: string, spot: { x: number; y: number; span: number }): void {
  try {
    const all = JSON.parse(localStorage.getItem(SPOTS) ?? '[]') as Array<[string, number, number, number]>;
    const rest = all.filter((entry) => entry[0] !== path);
    localStorage.setItem(SPOTS, JSON.stringify([[path, spot.x, spot.y, spot.span], ...rest].slice(0, SPOTS_KEPT)));
  } catch {
    // A full or blocked store only means the plan opens fitted.
  }
}

export interface SpotBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const FEET = 12 * UNITS_PER_INCH;
/** Closer than this, 3D would open inside the gear. */
const NEAREST = 12 * FEET;
/** Room kept around a selected item, so you can see where it stands. */
const AROUND = 40 * FEET;

/**
 * What 3D opens on: the selected gear when it was in view, else what was in
 * view. Null means the whole room.
 */
export function spotFor3d(spot: ViewSpot | null, selected: SpotBounds | null): { x: number; y: number; span: number } | null {
  if (!spot || !(spot.span > 0)) return null;
  if (selected) {
    const x = (selected.minX + selected.maxX) / 2;
    const y = (selected.minY + selected.maxY) / 2;
    const span = Math.max(AROUND, 3 * Math.max(selected.maxX - selected.minX, selected.maxY - selected.minY));
    const seen = Math.abs(x - spot.x) < spot.span && Math.abs(y - spot.y) < spot.span / 2;
    if (seen && span < spot.span) return { x, y, span };
  }
  return spot.whole ? null : { x: spot.x, y: spot.y, span: Math.max(NEAREST, spot.span) };
}
