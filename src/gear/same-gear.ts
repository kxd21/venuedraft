/**
 * The library item that is the same product as a name someone else wrote:
 * "Black Velour Drape 16'H x 14.5'W" is the library's "Velour Drape 16'H x
 * 14'6"W", and a "55" DSM on Floor Stand" is its "55" Display on Floor Stand".
 *
 * Stricter than a search: a size on either side has to agree, and an accessory
 * or a different model never matches (see compareNames), so what comes back
 * can be drawn without asking.
 */
import { drawnFromAbove } from '../inventory/match.js';
import { compareNames, gearTokens, searchTokens, shareAWord } from './match.js';

interface Named {
  name: string;
  view?: string | null;
}

/** Below this, two names only resemble each other. */
const SAME = 0.6;

const sizes = (tokens: string[]) => tokens.filter((t) => /^\d+(\.\d+)?['"]$/.test(t));

/** A downstage monitor is a display; the shop's rows say DSM, the library says Display. */
const asLibrarySays = (text: string) => text.replace(/\b(?:dsm|(?:down\s*stage|confidence)\s+monitor)s?\b/gi, 'monitor');

/** Every library item that is this product, best first. */
export function sameGearList<T extends Named>(library: readonly T[], description: string): T[] {
  const text = asLibrarySays(description);
  const wanted = gearTokens(text);
  if (!wanted.length) return [];
  const wantedSizes = sizes(wanted);
  const said = searchTokens(text);
  const out: Array<{ item: T; score: number; words: number }> = [];
  for (const item of library) {
    if (!shareAWord(text, item.name) || !drawnFromAbove(item)) continue;
    const { score } = compareNames(text, item.name);
    if (score < SAME) continue;
    const has = sizes(gearTokens(item.name));
    // One side giving a size the other leaves out is a choice, not a match.
    if (has.length !== wantedSizes.length || !has.every((s) => wantedSizes.includes(s))) continue;
    const words = searchTokens(asLibrarySays(item.name));
    // Between two finishes or stands of one product, the one that says more of the same words.
    out.push({ item, score, words: said.filter((w) => words.includes(w)).length - words.filter((w) => !said.includes(w)).length * 0.5 });
  }
  return out
    .sort((a, b) => b.words - a.words || b.score - a.score || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name))
    .map((r) => r.item);
}

export function sameGear<T extends Named>(library: readonly T[], description: string): T | null {
  return sameGearList(library, description)[0] ?? null;
}

/** Kinds whose drawing only stands in for its own kind: a ladder is not a Genie lift. */
const OWN_KIND = [/\bladders?\b/i, /\bscissor\b/i];

/** The library's ladder or scissor lift for one asked for by another name, the same length first. */
export function ownKind<T extends Named>(library: readonly T[], description: string): T | null {
  const kind = OWN_KIND.find((k) => k.test(description));
  if (!kind) return null;
  const rows = library.filter((item) => kind.test(item.name) && drawnFromAbove(item));
  const wanted = sizes(gearTokens(description));
  return rows.find((item) => sizes(gearTokens(item.name)).some((s) => wanted.includes(s))) ?? rows[0] ?? null;
}
