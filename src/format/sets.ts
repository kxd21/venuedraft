/**
 * Stage sets: some items are only there for part of a show (water tables for
 * the panel, a lectern for the keynote). An item with no sets is always there.
 * The same piece can be drawn twice, on stage for one set and in the wings for
 * another, so counts take the most any one set needs, not every copy drawn.
 */
export interface InSets {
  name: string;
  sets?: string[];
}

export const MAX_SETS = 30;

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Tidy set names: trimmed, no repeats whatever the case, nothing empty. */
export function cleanSets(value: unknown): string[] {
  const out: string[] = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
    if (name && !out.some((o) => same(o, name)) && out.length < MAX_SETS) out.push(name);
  }
  return out;
}

export const isInSet = (item: { sets?: string[] }, set: string): boolean => !item.sets?.length || item.sets.some((s) => same(s, set));

/** Two items that no set has at the same time cannot be in each other's way. */
export const neverTogether = (a: { sets?: string[] }, b: { sets?: string[] }): boolean =>
  !!a.sets?.length && !!b.sets?.length && !a.sets.some((s) => b.sets!.some((o) => same(s, o)));

/** Every set named on the plan, in the order first used. */
export const setNames = (items: Array<{ sets?: string[] }>): string[] => cleanSets(items.flatMap((i) => i.sets ?? []));

/** The items a show has to bring: for each name, those always there plus the most any one set uses. */
export function itemsToBring<T extends InSets>(items: T[]): T[] {
  const names = setNames(items);
  if (!names.length) return items;
  const most = new Map<string, number>();
  for (const set of names) {
    const count = new Map<string, number>();
    for (const item of items) if (item.sets?.length && isInSet(item, set)) count.set(item.name, (count.get(item.name) ?? 0) + 1);
    for (const [name, n] of count) most.set(name, Math.max(most.get(name) ?? 0, n));
  }
  return items.filter((item) => {
    if (!item.sets?.length) return true;
    const left = most.get(item.name) ?? 0;
    most.set(item.name, left - 1);
    return left > 0;
  });
}
