/**
 * How a display or projection screen stands once somebody sets its height.
 *
 * A set height is the underside of the picture: "4 ft" on a 65" display puts
 * the panel 4 ft up, with its stand still reaching the floor. The 3D view,
 * Front/Side and the Room App export all read it from here.
 */
import { mountingOf } from '../inventory/mounting.js';

const IN = 10; // plan units per inch
const FT = 12 * IN;

/** Leaned back on a low wedge at the stage edge: lifted whole, never on a tall stand. */
export const CONFIDENCE_MONITOR = /\bconfidence\b|\bdsm\b|down\s*stage\s*monitor|\bfloor\s*monitor|\bcomfort\s*monitor|\bprompter\s*monitor/i;

/** Where the picture starts above its stand's feet when no height is set. */
export const USUAL_UNDERSIDE = 48 * IN;
/** Lower than this above what it stands on is where the stand is, not the picture. */
const LOWEST_PICTURE = 12 * IN;
/** Stands go no higher: past this it is hung. */
const TALLEST_STAND = 8 * FT;

export interface DisplayStand {
  /** What the item stands on, or is drawn from, above its own floor. */
  base: number;
  /** Underside of the picture above `base`. */
  bottom: number;
  /** On its floor stand or legs, on a small foot on a table, or hung with neither. */
  stand: 'floor' | 'foot' | 'none';
}

/**
 * `height`, `deck` and the answer are plan units above the item's own floor.
 * `deck` is the top of the stage under it (0 on the floor).
 */
export function displayStand(name: string, category: 'flat-panel' | 'screen', height: number, deck: number, onTable = false): DisplayStand {
  if (mountingOf({ name, category }) === 'flown' || height - deck > TALLEST_STAND) return { base: height, bottom: 0, stand: 'none' };
  if (onTable && height >= 18 * IN && height <= 48 * IN) return { base: height, bottom: 2 * IN, stand: 'foot' };
  // On a deck, or a few inches up: the whole thing stands there.
  if (height - deck < LOWEST_PICTURE) return { base: height, bottom: USUAL_UNDERSIDE, stand: 'floor' };
  return { base: deck, bottom: height - deck, stand: 'floor' };
}
