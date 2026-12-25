/**
 * Seating layouts.
 *
 * The corpus makes the case on its own: 305,784 chairs across 1,486 plans, an
 * average of 206 a drawing. Nobody places those by hand, and Room Viewer did
 * not make them by hand either — it wrote `RVTableAndChairBanquet` and
 * `RVTableAndChairSchoolroom` groups. This builds the same arrangements from
 * the plan's own table and chair shapes.
 *
 * Every chair is a real placed shape, so the result is indistinguishable from
 * one laid out in the original application: selectable, movable, countable in
 * the inventory.
 */

import type { RVDocument } from './rv.js';
import { UNITS_PER_FOOT } from './rv.js';
import { indexDocument, measureNode, orientedExtent, rotateNode, type DocumentIndex, type EditResult } from './edit.js';
import { findMatchingShape, gearSize, placeGear, type PlaceResult } from './place.js';

export type SeatingKind = 'round' | 'theatre' | 'schoolroom';

export interface SeatingRequest {
  kind: SeatingKind;
  /** Centre of a round, or the front-left corner of rows. */
  x: number;
  y: number;
  /** Catalogue name of the chair to use. */
  chair: string;
  /** Catalogue name of the table, for rounds and schoolroom. */
  table?: string;
  /** Seats around a round table. */
  seats?: number;
  /**
   * Where each chair of a round sits, degrees counter-clockwise from +x. For a
   * ring that is not even, such as a crescent open to the stage; `seats` and
   * `angle` are then not used.
   */
  bearings?: number[];
  /** Rows and seats per row, for theatre and schoolroom. */
  rows?: number;
  perRow?: number;
  /**
   * Optional per-row seat counts for irregular theatre / classroom banks.
   *
   * When set, each entry is one row's length (front to back). The block is
   * still centred on (x, y); width uses the longest row. `rows` / `perRow` are
   * ignored for seat placement when this is present (perRow may still seed
   * the UI). Enables recreating houses whose centre banks are not rectangles
   * (e.g. Card Party South Florida's 147-seat back banks).
   */
  rowLengths?: number[];
  /** Overrides for spacing, in logical units. */
  seatSpacing?: number;
  rowSpacing?: number;
  /**
   * Rotation of the whole block, in degrees.
   *
   * Angled banks are how real houses are laid out: the Riverbend Hall arena
   * plan has 227 chairs at +30 degrees and 227 at -30, flanking a straight
   * centre block.
   */
  angle?: number;
  /**
   * Turn the chairs of a row block round where they stand, so they face down
   * the page instead of up it. The rows themselves stay put.
   */
  faceDown?: boolean;
  /** Footprint from the company inventory when the plan has no chair to clone. */
  chairSize?: { width: number; height: number };
  /** Footprint from the company inventory when the plan has no table to clone. */
  tableSize?: { width: number; height: number };
  /** Shapes to copy, by object id, instead of whatever the plan has under the name. */
  templates?: { chair?: number; table?: number };
}

export interface SeatingResult extends EditResult {
  placed?: number;
}

/** How many chairs a request will place (before mutating the plan). */
export function expectedSeatCount(request: SeatingRequest): number {
  if (request.kind === 'round') {
    return Math.max(1, Math.min(24, request.bearings?.length || (request.seats ?? 10)));
  }
  const rowLengths = sanitizeRowLengths(request.rowLengths);
  if (rowLengths) return rowLengths.reduce((a, b) => a + b, 0);
  const rows = Math.max(1, Math.min(60, request.rows ?? 5));
  const perRow = Math.max(1, Math.min(80, request.perRow ?? 10));
  return rows * perRow;
}

/** Comfortable defaults, in logical units (tenths of an inch). */
const DEFAULT_SEAT_SPACING = 2 * UNITS_PER_FOOT;

const DEFAULT_ROW_SPACING = 3 * UNITS_PER_FOOT;
/** Gap between the table edge and the chair's centre. */
const CHAIR_STANDOFF = 1.1 * UNITS_PER_FOOT;
/** Room to push a chair back between it and the table behind. */
const BEHIND_CHAIR = 0.5 * UNITS_PER_FOOT;

/**
 * Seats round a table, from its middle: a ring for a round one, the two long
 * sides and then the ends for a long one. `turn` is the way the chair faces.
 */
export function seatsAround(
  seats: number,
  table: { width: number; height: number },
  chairDepth = 1.5 * UNITS_PER_FOOT,
): Array<{ x: number; y: number; turn: number }> {
  const long = Math.max(table.width, table.height);
  const short = Math.min(table.width, table.height);
  if (long <= short * 1.15) {
    const radius = long / 2 + CHAIR_STANDOFF;
    // Start at the top of the table and work clockwise. A chair drawn facing up
    // must turn to face the centre.
    return Array.from({ length: seats }, (_, i) => {
      const bearing = -Math.PI / 2 + (i * 2 * Math.PI) / seats;
      return { x: radius * Math.cos(bearing), y: radius * Math.sin(bearing), turn: bearing + Math.PI / 2 };
    });
  }
  // Two feet a seat along the sides; what is left sits at the ends.
  const perSide = Math.max(1, Math.floor(long / (1.75 * UNITS_PER_FOOT)));
  const ends = Math.min(2 * Math.max(1, Math.floor(short / (1.75 * UNITS_PER_FOOT))), Math.max(0, seats - 2 * perSide));
  const sides = seats - ends;
  const off = short / 2 + chairDepth / 2 + 10;
  const out: Array<{ x: number; y: number; turn: number }> = [];
  const lay = (count: number, length: number, at: (u: number) => { x: number; y: number; turn: number }) => {
    for (let i = 0; i < count; i++) out.push(at(((i + 0.5) / count - 0.5) * length));
  };
  lay(Math.ceil(sides / 2), long, (u) => ({ x: u, y: -off, turn: 0 }));
  lay(Math.floor(sides / 2), long, (u) => ({ x: u, y: off, turn: Math.PI }));
  const endOff = long / 2 + chairDepth / 2 + 10;
  lay(Math.ceil(ends / 2), short, (u) => ({ x: -endOff, y: u, turn: -Math.PI / 2 }));
  lay(Math.floor(ends / 2), short, (u) => ({ x: endOff, y: u, turn: Math.PI / 2 }));
  if (table.width >= table.height) return out;
  return out.map((s) => ({ x: -s.y, y: s.x, turn: s.turn + Math.PI / 2 }));
}

function sizeOf(result: PlaceResult, fallback: number): { width: number; height: number } {
  if (result.size) return { width: result.size.width, height: result.size.height };
  return { width: fallback, height: fallback };
}

/**
 * Builds a seating arrangement.
 *
 * Chairs are placed then turned to face where the audience looks: inward at a
 * round, forward in rows. A chair's stored outline faces up the page, so the
 * rotation needed is the bearing to the focus plus a quarter turn.
 */
export function addSeating(doc: RVDocument, index: DocumentIndex, request: SeatingRequest): SeatingResult {
  const created: number[] = [];
  let placed = 0;
  // First placement on a blank plan synthesizes a chair; later clones need that
  // node in the index. Rebuild only when placeGear did not match an existing
  // template — same rule as seating-render.
  let live = index;

  const put = (name: string, x: number, y: number, rotate: number, known?: { width: number; height: number }) => {
    const template = name === request.table ? request.templates?.table : request.templates?.chair;
    const from = template != null ? findNode(doc, template) : null;
    const result = placeGear(doc, live, name, x, y, known, from ?? undefined);
    if (!result.ok || !result.created?.length) return result;

    // Only the placed shape itself. A matched clone also reports the outline
    // inside it, which doubled the selection ("70 selected" for 35 pieces) and
    // handed geometry ids to callers that link the first id as the table and
    // the rest as its chairs.
    created.push(result.created[0]!);
    placed++;

    if (rotate) {
      // The freshly placed copy is the last object created.
      const node = findNode(doc, result.created[0]);
      if (node) rotateNode(doc, node, rotate);
    }
    if (result.method !== 'matched') live = indexDocument(doc);
    return result;
  };

  if (request.kind === 'round') {
    const seats = expectedSeatCount(request);
    if (!request.table) return { ok: false, reason: 'choose a table for a round' };

    const table = put(request.table, request.x, request.y, 0, request.tableSize);
    if (!table.ok) return table;

    const node = findNode(doc, table.created![0]!);
    const size = node ? measureNode(node) : sizeOf(table as PlaceResult, 5 * UNITS_PER_FOOT);
    // `angle` turns the ring, so chairs can match a drawing they came from. A
    // long table turns with its chairs; a round one looks the same either way.
    const turn = ((request.angle ?? 0) * Math.PI) / 180;
    if (turn && node && Math.abs(size.width - size.height) > 0.15 * Math.min(size.width, size.height)) rotateNode(doc, node, turn);
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const radius = Math.max(size.width, size.height) / 2 + CHAIR_STANDOFF;
    const around = request.bearings
      ? // Read off a drawing: each chair where it was drawn, e.g. a crescent's open side.
        Array.from({ length: seats }, (_, i) => {
          const own = request.bearings![i];
          const bearing = own != null ? (own * Math.PI) / 180 - turn : -Math.PI / 2 + (i * 2 * Math.PI) / seats;
          return { x: radius * Math.cos(bearing), y: radius * Math.sin(bearing), turn: bearing + Math.PI / 2 };
        })
      : seatsAround(seats, size, request.chairSize?.height);
    for (const seat of around) {
      const x = request.x + seat.x * cos - seat.y * sin;
      const y = request.y + seat.x * sin + seat.y * cos;
      const result = put(request.chair, x, y, seat.turn + turn, request.chairSize);
      if (!result.ok) return { ...result, created, placed };
    }

    return { ok: true, created, placed };
  }

  const blockAngle = ((request.angle ?? 0) * Math.PI) / 180;
  const chairAngle = request.faceDown ? blockAngle + Math.PI : blockAngle;
  /** The way the chairs look along the block's own y axis; plan y runs up the page. */
  const ahead = request.faceDown ? -1 : 1;
  const ca = Math.cos(blockAngle);
  const sa = Math.sin(blockAngle);
  /** Rotates a seat position about the block's origin. */
  const placeAt = (dx: number, dy: number): [number, number] => [
    request.x + dx * ca - dy * sa,
    request.y + dx * sa + dy * ca,
  ];

  const seatGap = request.seatSpacing ?? DEFAULT_SEAT_SPACING;
  let rowGap = request.rowSpacing ?? (request.kind === 'schoolroom' ? 5 * UNITS_PER_FOOT : DEFAULT_ROW_SPACING);
  let tableSize = { width: 6 * UNITS_PER_FOOT, height: 1.5 * UNITS_PER_FOOT };
  const chairDepth = request.chairSize?.height ?? 1.5 * UNITS_PER_FOOT;
  if (request.kind === 'schoolroom' && request.table) {
    const known = templateSize(doc, request) ?? request.tableSize ?? gearSize(request.table, undefined);
    if (known.width <= known.height * 1.15) {
      return { ok: false, reason: 'classroom rows need a long table, like a 6 ft x 18 in' };
    }
    tableSize = known;
    // Rows closer than this put the tables on the chairs in front.
    rowGap = Math.max(rowGap, tableSize.height + chairDepth + BEHIND_CHAIR);
  }

  const rowLengths = sanitizeRowLengths(request.rowLengths);
  const rows = rowLengths
    ? rowLengths.length
    : Math.max(1, Math.min(60, request.rows ?? 5));
  const perRow = rowLengths
    ? Math.max(...rowLengths)
    : Math.max(1, Math.min(80, request.perRow ?? 10));

  // Centre the block on the point the user clicked, then turn the whole thing.
  const height = (rows - 1) * rowGap;

  for (let r = 0; r < rows; r++) {
    const dy = r * rowGap - height / 2;
    const seatsInRow = rowLengths ? rowLengths[r]! : perRow;
    const rowWidth = Math.max(0, seatsInRow - 1) * seatGap;

    if (request.kind === 'schoolroom' && request.table) {
      // Long tables end to end in front of the chairs, enough for the row.
      const count = Math.max(1, Math.round((seatsInRow * seatGap) / tableSize.width));
      const ty = dy + ahead * (tableSize.height / 2 + chairDepth / 2 + 10);
      for (let t = 0; t < count; t++) {
        const [x, y] = placeAt((t - (count - 1) / 2) * tableSize.width, ty);
        const result = put(request.table, x, y, blockAngle, request.tableSize);
        if (!result.ok) return { ...result, created, placed };
      }
    }

    for (let c = 0; c < seatsInRow; c++) {
      // Centre each row on the block axis so short rows sit mid-aisle.
      const [x, y] = placeAt(c * seatGap - rowWidth / 2, dy);
      const result = put(request.chair, x, y, chairAngle, request.chairSize);
      if (!result.ok) return { ...result, created, placed };
    }
  }

  return { ok: true, created, placed };
}

/** The size of the table that will be copied, when the plan already holds it. */
function templateSize(doc: RVDocument, request: SeatingRequest): { width: number; height: number } | null {
  const id = request.templates?.table;
  const node = (id != null ? findNode(doc, id) : null) ?? findMatchingShape(doc, request.table!);
  return node ? orientedExtent(node) ?? measureNode(node) : null;
}

/** Clamps and filters a row-length list; empty / invalid → undefined (use perRow). */
function sanitizeRowLengths(raw: number[] | undefined): number[] | undefined {
  if (!raw?.length) return undefined;
  const cleaned = raw
    .map((n) => Math.round(Number(n)))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 80)
    .slice(0, 60);
  return cleaned.length ? cleaned : undefined;
}

function findNode(doc: RVDocument, id: number) {
  const seen = new Set<unknown>();
  const stack = [...doc.roots];
  while (stack.length) {
    const n = stack.pop()!;
    if (seen.has(n)) continue;
    seen.add(n);
    if (n.id === id) return n;
    for (const c of n.children) stack.push(c);
  }
  return null;
}
