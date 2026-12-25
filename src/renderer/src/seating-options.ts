/**
 * The seating pickers are not general equipment browsers.
 *
 * A Room Viewer catalogue contains plan drawings, front/side/rear elevations,
 * and hundreds of unrelated production assets. Keeping this filter in one
 * place prevents the New Seating flow and the full Seating Planner from
 * drifting back into different, equally confusing lists.
 */

import { classify } from '../../inventory/classify.js';

export interface SeatingCatalogItem {
  name: string;
  category?: string | null;
  view?: string | null;
  /**
   * Explicit override for furniture curated for the seating workflow.
   * `false` keeps an otherwise table-like service object out of the picker.
   */
  seatingEligible?: SeatingAssetKind | false | null;
}

export type SeatingAssetKind = 'chair' | 'table';

const NON_SEATING_TABLE_NAME =
  /\b(bar\s*mat|booth|buffet|cart|casino|cradle|flip\s*chart|glass|napkin|piano|plate|platter|pool\s*table|serving|utensil|whiteboard|test\s*item)\b/i;

/**
 * Classify catalogue stock for the purpose-built seating pickers. This is
 * intentionally stricter than the general inventory taxonomy: a buffet line
 * may be table-shaped on a plan, but it is not a table a planner can seat.
 */
export function seatingEligibility(item: SeatingCatalogItem): SeatingAssetKind | null {
  if (item.seatingEligible === false) return null;
  if (item.seatingEligible === 'chair' || item.seatingEligible === 'table') {
    return item.seatingEligible;
  }

  const inferred = classify(item.name);
  if ((item.view ?? inferred.view) !== 'plan') return null;
  const category = item.category ?? inferred.category;

  if (category === 'chair' || /\b(chair|seat)\b/i.test(item.name)) {
    return ['table-round', 'table-rect', 'desk', 'stairs', 'riser'].includes(category)
      ? null
      : 'chair';
  }

  if (NON_SEATING_TABLE_NAME.test(item.name)) return null;
  if (category === 'table' || category === 'table-round' || category === 'table-rect') {
    return 'table';
  }
  if (category === 'desk' && /\btable\b/i.test(item.name)) return 'table';
  return null;
}

/** Only top-down chairs or tables, in the order the catalogue supplied. */
export function filterSeatingAssets<T extends SeatingCatalogItem>(
  items: T[],
  kind: SeatingAssetKind,
): T[] {
  return items.filter((item) => seatingEligibility(item) === kind);
}

/** Prefer hospitality stock when auto-picking chairs for a new seating job. */
export const PREFERRED_SEATING_CHAIRS = [
  'Banquet Chair 18" × 20"',
  'Banquet Chair 18" x 20"',
  'Chair 20.5W X 23.23D',
  'Chiavari Chair',
];

/** Prefer common banquet / classroom tables when auto-picking. */
export const PREFERRED_SEATING_TABLES = [
  'Banquet Round 60"',
  'Round 60"',
  'Banquet 6′ × 30″',
  `6' x 30"`,
  'Banquet 6′ × 18″',
];

function normalizeFurnitureName(name: string): string {
  return name
    .replace(/[′'']/g, "'")
    .replace(/[″""]/g, '"')
    .replace(/×/g, 'x')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** First preferred name that exists in `available`, else the first available name. */
export function pickPreferredSeatingName(available: string[], preferred: string[]): string {
  if (available.length === 0) return '';
  const byNorm = new Map(available.map((n) => [normalizeFurnitureName(n), n] as const));
  for (const want of preferred) {
    const hit = byNorm.get(normalizeFurnitureName(want));
    if (hit) return hit;
  }
  for (const want of preferred) {
    const wn = normalizeFurnitureName(want);
    const hit = available.find((n) => {
      const an = normalizeFurnitureName(n);
      return an.includes(wn) || wn.includes(an);
    });
    if (hit) return hit;
  }
  return available[0]!;
}

// ---------------------------------------------------------------------------
// What each style uses
// ---------------------------------------------------------------------------

export type SeatingControl =
  | 'seatsPerTable'
  | 'crescent'
  | 'seatSpacing'
  | 'rowSpacing'
  | 'centreAisle'
  | 'crossAisle'
  | 'wing'
  | 'wingAngle'
  | 'stagger'
  | 'tablesAcross'
  | 'sections'
  | 'endChairs'
  | 'rotate90'
  | 'chairsBothSides';

const ROUND_TABLES = new Set(['banquet', 'cabaret', 'crescent']);
const TABLE_BLOCKS = new Set(['conference', 'u-shape', 'hollow-square']);

/**
 * The settings that change what this style draws. The panel turns the others
 * off: a slider that does nothing teaches people not to trust the ones that do.
 */
export function seatingControls(
  style: string,
  options: { longTable?: boolean; wingAngle?: number; crescent?: boolean; sections?: boolean } = {},
): Set<SeatingControl> {
  if (ROUND_TABLES.has(style)) {
    const out: SeatingControl[] = ['seatsPerTable', 'rowSpacing', 'centreAisle', 'crossAisle', 'tablesAcross'];
    if (style === 'banquet') out.push('crescent');
    out.push('stagger');
    if (options.longTable && style === 'banquet' && !options.crescent) out.push('endChairs', 'rotate90');
    return new Set(out);
  }
  if (style === 'conference') return new Set(['seatsPerTable', 'tablesAcross']);
  if (TABLE_BLOCKS.has(style)) return new Set(['seatsPerTable', 'tablesAcross', 'chairsBothSides']);
  if (style === 'reception') return new Set(['seatsPerTable', 'rowSpacing', 'centreAisle', 'crossAisle', 'stagger', 'tablesAcross']);
  if (style === 'perimeter') return new Set(['seatSpacing']);
  const rows: SeatingControl[] = ['rowSpacing', 'centreAisle', 'crossAisle', 'stagger'];
  if (style === 'schoolroom') rows.push('seatsPerTable', 'tablesAcross');
  else rows.push('seatSpacing');
  if (style !== 'theatre-curved') {
    rows.push('sections', 'wingAngle');
    if (style === 'chevron' || (options.wingAngle ?? 0) > 0) rows.push('wing');
  }
  return new Set(rows);
}

/** Round and long tables are not interchangeable; each style is drawn for one. */
export function tableShapeFor(style: string): 'round' | 'long' | null {
  if (ROUND_TABLES.has(style) || style === 'reception') return 'round';
  if (style === 'schoolroom' || TABLE_BLOCKS.has(style)) return 'long';
  return null;
}

export function tableShapeOf(name: string): 'round' | 'long' {
  return classify(name).category === 'table-round' ? 'round' : 'long';
}

const TABLES_FOR: Record<string, string[]> = {
  round: ['Banquet Round 60"', 'Round 60"', 'Banquet Round 72"', 'Round 72"'],
  reception: ['Cocktail Round 30"', 'Cocktail 30"', 'Highboy 30"', 'Round 30"', 'Round 36"'],
  schoolroom: ["Classroom 6' x 18\"", "Banquet 6' x 18\"", "6' x 18\"", "8' x 18\"", "6' x 24\"", "6' x 30\""],
  block: ["Banquet 6' x 30\"", "6' x 30\"", "8' x 30\"", "Banquet 6' x 18\"", "6' x 18\""],
};

/** The table to start this style with: the one in hand when it suits, else the usual one. */
export function tableForStyle(style: string, current: string, available: string[]): string {
  const shape = tableShapeFor(style);
  if (!shape) return current;
  const standing = style === 'reception';
  if (current && available.includes(current) && tableShapeOf(current) === shape && !standing) return current;
  const right = available.filter((name) => tableShapeOf(name) === shape);
  if (!right.length) return current;
  const wanted = TABLES_FOR[standing ? 'reception' : shape === 'round' ? 'round' : style === 'schoolroom' ? 'schoolroom' : 'block']!;
  return pickPreferredSeatingName(right, wanted);
}

/** Chairs are set off half a seat so nobody sits behind a head; tables stay in line. */
export function staggersByDefault(style: string): boolean {
  return style === 'theatre' || style === 'theatre-curved' || style === 'chevron';
}

/** Reads "6' x 18\"" or "Round 60\"" for tables the library has no size for. */
export function tableSizeFromName(name: string): { width: number; height: number } | null {
  const plain = normalizeFurnitureName(name);
  const rect = /(\d+(?:\.\d+)?)\s*(?:'|ft)\s*x\s*(\d+(?:\.\d+)?)/.exec(plain);
  if (rect) return { width: Number(rect[1]) * 120, height: Number(rect[2]) * 10 };
  const round = /(\d{2})\s*(?:"|in)?/.exec(plain);
  return round && tableShapeOf(name) === 'round' ? { width: Number(round[1]) * 10, height: Number(round[1]) * 10 } : null;
}

/** Starting numbers for a style and its table, plan units (tenths of an inch). */
export function seatingDefaults(style: string, table?: { width: number; height: number } | null): { seatsPerTable: number; seatSpacing: number; rowSpacing: number } {
  const long = table ? Math.max(table.width, table.height) : 0;
  const short = table ? Math.min(table.width, table.height) : 0;
  const seatSpacing = 200;
  if (style === 'reception') return { seatsPerTable: 4, seatSpacing, rowSpacing: 960 };
  if (ROUND_TABLES.has(style)) {
    // Two feet of table edge to a chair, which is 8 at a 60" and 10 at a 72".
    const around = !table ? 8 : long <= short * 1.15 ? Math.max(2, Math.floor((Math.PI * long) / 226)) : Math.max(2, 2 * Math.floor(long / 240));
    return { seatsPerTable: around, seatSpacing, rowSpacing: (short || 600) + 600 };
  }
  if (style === 'schoolroom') return { seatsPerTable: Math.max(1, Math.floor((long || 720) / 240)), seatSpacing, rowSpacing: 600 };
  if (TABLE_BLOCKS.has(style)) return { seatsPerTable: Math.max(1, Math.floor((long || 720) / 300)), seatSpacing, rowSpacing: 600 };
  return { seatsPerTable: 8, seatSpacing: style === 'perimeter' ? 240 : seatSpacing, rowSpacing: 360 };
}

/** What the seating panel would send for this style with nothing changed: for a new plan's first seats. */
export function startingSeating(
  style: string,
  maxSeats: number,
  focus: { x: number; y: number },
  items: Array<SeatingCatalogItem & { width?: number | null; height?: number | null }>,
): { request: Record<string, unknown>; chair: string; table?: string } | null {
  const chair = pickPreferredSeatingName(filterSeatingAssets(items, 'chair').map((item) => item.name), PREFERRED_SEATING_CHAIRS);
  const table = tableShapeFor(style) ? tableForStyle(style, '', filterSeatingAssets(items, 'table').map((item) => item.name)) : '';
  if (!chair || (tableShapeFor(style) && !table)) return null;
  const sized = items.find((item) => item.name === table);
  const start = seatingDefaults(style, sized?.width && sized.height ? { width: sized.width, height: sized.height } : tableSizeFromName(table));
  const ft = 120;
  return {
    chair,
    table: table || undefined,
    request: {
      style,
      focusX: focus.x,
      focusY: focus.y,
      chairName: chair,
      tableName: table || undefined,
      ...start,
      front: 8 * ft,
      side: 4 * ft,
      wing: 4 * ft,
      rear: 4 * ft,
      frontWall: 0,
      aisle: 4 * ft,
      centreAisle: 5 * ft,
      rowsPerBlock: 0,
      stagger: staggersByDefault(style),
      splay: 0,
      maxSeats,
    },
  };
}
