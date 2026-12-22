/**
 * Real heights and weights for VenueDraft's own modern gear.
 *
 * The starter inventory carries a product's plan footprint but not its height
 * or weight, so a placed Martin MAC Aura PXL used to fall back to the typical
 * 2.5 ft and 70 lb of "a moving light". resources/modern-gear.json has the
 * spec-sheet numbers; this reads them by name.
 */

import gear from '../../resources/modern-gear.json';
import { LINE_ARRAY, lineArrayBoxes, lineArrayFamily } from '../inventory/mounting.js';

interface GearRow {
  name: string;
  dimensions?: { width?: number; depth?: number; height?: number };
  weightLb?: number;
}

const byName = new Map<string, { height?: number; weightLb?: number }>();
for (const row of gear as GearRow[]) {
  const height = row.dimensions?.height;
  const weightLb = row.weightLb;
  if (!(height && height > 0) && !(weightLb && weightLb > 0)) continue;
  byName.set(row.name.trim().toLowerCase(), {
    ...(height && height > 0 ? { height } : {}),
    ...(weightLb && weightLb > 0 ? { weightLb } : {}),
  });
}

/** Line-array rows by name without their box count, with the boxes each row holds. */
const byFamily = new Map<string, { boxes: number; height?: number; weightLb?: number }>();
for (const row of gear as GearRow[]) {
  const spec = byName.get(row.name.trim().toLowerCase());
  const family = lineArrayFamily(row.name).toLowerCase();
  if (!spec || !LINE_ARRAY.test(row.name) || byFamily.has(family)) continue;
  byFamily.set(family, { boxes: lineArrayBoxes(row.name) ?? 1, ...spec });
}

/**
 * Height (file units, 1/10 in) and weight (lb) of a modern-gear product, by
 * exact name. A line-array hang with another box count ("Kiva II x8",
 * "Kiva II Flown Array x6") scales the row it shares a name with.
 */
export function catalogSpec(name: string): { height?: number; weightLb?: number } | undefined {
  const exact = byName.get(name.trim().toLowerCase());
  const boxes = lineArrayBoxes(name);
  if (exact || boxes == null) return exact;
  const row = byFamily.get(lineArrayFamily(name).toLowerCase());
  if (!row) return undefined;
  const k = boxes / row.boxes;
  return {
    ...(row.height ? { height: Math.round(row.height * k * 10) / 10 } : {}),
    ...(row.weightLb ? { weightLb: Math.round(row.weightLb * k * 10) / 10 } : {}),
  };
}
