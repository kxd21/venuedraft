/**
 * A template's cable package going into a plan's patch list.
 *
 * Applying the same template twice must not double every cable, and a plan
 * that already has its own patch list keeps it: cables the plan already has
 * (same type, same output, same input) are skipped, the rest are added with
 * fresh ids, and device areas fill in where the plan has none.
 */

import { canonicalType, deviceKey, newPatchId, type PatchCable, type PatchList } from './patch.js';

const cableKey = (c: PatchCable): string =>
  [canonicalType(c.type), deviceKey(c.from.item), c.from.port.trim().toLowerCase(), deviceKey(c.to.item), c.to.port.trim().toLowerCase()].join('|');

export function mergeCablePackage(
  current: PatchList,
  pack: PatchList,
): { list: PatchList; added: number; devicesChanged: boolean } {
  // Count rather than set: a package may hold two identical runs (two PCs into
  // two Decimators), and those are two cables to pull.
  const have = new Map<string, number>();
  for (const c of current.cables) have.set(cableKey(c), (have.get(cableKey(c)) ?? 0) + 1);
  const cables = [...current.cables];
  let added = 0;
  for (const c of pack.cables) {
    const key = cableKey(c);
    const left = have.get(key) ?? 0;
    if (left > 0) {
      have.set(key, left - 1);
      continue;
    }
    // Pinned plan items belong to the template's plan, not this one.
    cables.push({
      ...c,
      id: newPatchId(),
      from: { item: c.from.item, port: c.from.port },
      to: { item: c.to.item, port: c.to.port },
      runKey: undefined,
    });
    added++;
  }
  const devices = [...(current.devices ?? [])];
  let devicesChanged = false;
  for (const d of pack.devices ?? []) {
    const at = devices.findIndex((x) => deviceKey(x.name) === deviceKey(d.name));
    if (at < 0) {
      devices.push({ ...d, planName: undefined, planKey: undefined });
      devicesChanged = true;
    } else if (!devices[at]!.zone && d.zone) {
      devices[at] = { ...devices[at]!, zone: d.zone };
      devicesChanged = true;
    }
  }
  return { list: { cables, ...(devices.length ? { devices } : {}) }, added, devicesChanged };
}
