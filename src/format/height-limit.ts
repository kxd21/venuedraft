/**
 * How high an item may be set off its floor, one rule for 3D, Properties and
 * the AI bridge. Above the ceiling an item is outside the room and vanishes
 * from every view. Plans with several floors have no single ceiling.
 */
import { UNITS_PER_INCH, formatLength, type UnitSystem } from './units.js';

const NO_CEILING_LIMIT = 200 * 12 * UNITS_PER_INCH;

/** Why this height cannot be set, or null when it can. `ceiling` 0 is not known. */
export function heightRefusal(height: number, ceiling: number, manyFloors: boolean, units: UnitSystem): string | null {
  const known = ceiling > 0 && !manyFloors;
  if (height < (known ? ceiling : NO_CEILING_LIMIT)) return null;
  return `${formatLength(height, units)} is ${known ? `above the ${formatLength(ceiling, units)} ceiling` : 'too high'}, so the height did not change`;
}
