/**
 * What a renamed item goes on looking like.
 *
 * An item's height, model and Front view are read from its name, so "Zebra
 * case" renamed "Client props" turned from a 2' 6" road case into a plain 3'
 * box. A rename keeps the look and the height the item had, unless the new
 * name itself says what it is: another kind of thing, a product VenueDraft
 * knows, or a size.
 */
import { catalogSpec } from '../../format/catalog-specs.js';
import { inferSpec } from '../../format/definition.js';
import { smallGear } from '../../format/small-gear.js';
import { showGear } from '../../gear/show-gear.js';
import { elevationCategory, elevationProfile } from './elevation-profiles.js';

const kindOf = (name: string): string => (showGear(name) ? `show ${name}` : smallGear(name) ?? elevationCategory(name));

/** Sizes and counts written in a name: `12'`, `10x8`, `30"`, `x4`. */
const sizes = (name: string): string => (name.match(/\d+(?:\.\d+)?\s*(?:['’′"”″]|ft\b|in\b|m\b|cm\b|mm\b)|\d+\s*[x×]\s*\d+|\bx\s*\d+/gi) ?? []).join(' ');

/** The name to go on reading the look and height from, or null when the new name does as well. */
export function lookKept(look: string, next: string): string | null {
  if (look.trim().toLowerCase() === next.trim().toLowerCase()) return null;
  if (sizes(next) && sizes(next) !== sizes(look)) return null;
  const was = kindOf(look);
  const now = kindOf(next);
  if (now !== was && now !== 'not-drawn') return null;
  if (catalogSpec(next)) return null;
  const tall = (name: string) => {
    const spec = inferSpec(name);
    return [spec.height, spec.elevation, elevationProfile({ name, span: 240, across: 240, facing: 'front' }).height].join();
  };
  return now === was && tall(look) === tall(next) ? null : look;
}
