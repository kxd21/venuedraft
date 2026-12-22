/**
 * The shape libraries a plan's library shapes are drawn from.
 *
 * Room Viewer writes many placed shapes with a null geometry pointer: the plan
 * records only the name, insertion point and rotation, and the editor draws the
 * outline from its installed libraries (`StockShapes.stk`, the `.add`
 * catalogues, `UserLib.lib`). Across the production corpus that is a quarter of
 * all placed shapes, and most of the chairs and round tables, so a viewer that
 * does not resolve them opens a banquet room with no seating in it.
 *
 * A catalogue maps a shape name to its library definition. Names are matched
 * the way Room Viewer shows them, ignoring case and surrounding spaces; the
 * first library to define a name wins, so callers list the libraries they
 * trust most first.
 *
 * A definition's points are local to the insertion point already. The
 * definition's own `CRect` is somewhere else entirely, a leftover of where it
 * was drawn, and is not used.
 */

import type { RVDocument, RVNode } from './rv.js';
import { readLibrary } from './library.js';
import { LINE_ARRAY, lineArrayFamily } from '../inventory/mounting.js';

export interface CatalogShape {
  name: string;
  /** The definition: a typed library root whose segments are local points. */
  node: RVNode;
  /** Where it came from, for diagnostics. */
  source: string;
}

export class ShapeCatalog {
  private readonly byName = new Map<string, CatalogShape>();
  /** Line arrays by name without their box count: a hang set to 8 boxes keeps the x4 item's outline. */
  private readonly byFamily = new Map<string, CatalogShape>();

  /** Adds every definition in a library document that is not already known. */
  addLibrary(doc: RVDocument, source = '<library>'): number {
    let added = 0;
    for (const entry of readLibrary(doc)) {
      const key = catalogKey(entry.name);
      if (!key || this.byName.has(key)) continue;
      const shape = { name: entry.name.trim(), node: entry.node, source };
      this.byName.set(key, shape);
      if (LINE_ARRAY.test(entry.name)) {
        const family = catalogKey(lineArrayFamily(entry.name));
        if (!this.byFamily.has(family)) this.byFamily.set(family, shape);
      }
      added++;
    }
    return added;
  }

  get(name: string | undefined): CatalogShape | undefined {
    if (!name) return undefined;
    const exact = this.byName.get(catalogKey(name));
    if (exact || !LINE_ARRAY.test(name)) return exact;
    return this.byFamily.get(catalogKey(lineArrayFamily(name)));
  }

  get size(): number {
    return this.byName.size;
  }
}

function catalogKey(name: string): string {
  return name.trim().toLowerCase();
}

let defaultCatalog: ShapeCatalog | null = null;

/**
 * Sets the catalogue scenes use when none is passed. The app sets this once at
 * startup from the bundled Room Viewer libraries and the user's own.
 */
export function setDefaultShapeCatalog(catalog: ShapeCatalog | null): void {
  defaultCatalog = catalog;
}

export function getDefaultShapeCatalog(): ShapeCatalog | null {
  return defaultCatalog;
}
