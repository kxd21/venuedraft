/**
 * Real heights and weights for VenueDraft's own modern gear.
 *
 * The starter inventory carries a product's plan footprint but not its height
 * or weight, so a placed Martin MAC Aura PXL used to fall back to the typical
 * 2.5 ft and 70 lb of "a moving light". resources/modern-gear.json has the
 * spec-sheet numbers; this reads them by name.
 */

import gear from '../../resources/modern-gear.json';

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

/** Height (file units, 1/10 in) and weight (lb) of a modern-gear product, by exact name. */
export function catalogSpec(name: string): { height?: number; weightLb?: number } | undefined {
  return byName.get(name.trim().toLowerCase());
}
