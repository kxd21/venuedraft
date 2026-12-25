/**
 * Seating that stays a seating plan.
 *
 * `seating.ts` places chairs, and places them well — every chair is a real
 * object, selectable and countable, which is why the results are
 * indistinguishable from a layout done in Room Viewer. What it cannot do is
 * change its mind. Once the loop ends, 227 chairs are 227 unrelated objects:
 * the row count, the spacing, the chevron angle and the aisle positions are all
 * gone, so "make the aisles wider" means deleting the lot and starting again.
 *
 * This is the configuration, kept. A plan is solved into seat positions, and
 * the solve is a pure function of the plan and the room — so it can be re-run
 * after any change, and the answer is the same every time.
 *
 * Three things fall out of that which were not possible before:
 *
 *   - **The room shapes the seating.** Seats are generated across the whole
 *     floor and then dropped where they fall outside the boundary, inside a
 *     column, or on reserved floor. An L-shaped room lays out correctly without
 *     anyone trimming rows by hand, and so does a room with a curved back wall.
 *   - **Rows can be locked.** A row somebody has adjusted by hand survives a
 *     regeneration instead of being flattened by it.
 *   - **Capacity is answered before the chairs exist.** Solving is cheap, so
 *     "how many does this room hold in a chevron with a 6 ft cross aisle" is a
 *     question the plan can answer rather than a thing to try.
 */

import { roomBounds, roomPolygon, type RoomModel } from './room.js';
import type { Point } from './rv.js';
import { UNITS_PER_FOOT, UNITS_PER_INCH } from './rv.js';

/** The twelve arrangements this trade actually sets. */
export type SeatingStyle =
  /** Straight rows facing the stage. */
  | 'theatre'
  /** Rows curved on the stage, so every seat faces it square. */
  | 'theatre-curved'
  /** Straight rows in angled banks — the corpus's +/-30 degree wings. */
  | 'chevron'
  /** Rows of long tables with chairs behind them, all facing front. */
  | 'schoolroom'
  /** Round tables, fully seated. */
  | 'banquet'
  /** Round tables with the stage side left open. */
  | 'cabaret'
  /** Round tables at about two thirds seated, all on the stage side. */
  | 'crescent'
  /** One block of tables with seats all round. */
  | 'conference'
  /** Tables in a U with seats on the outside. */
  | 'u-shape'
  /** Tables in a closed rectangle with seats on the outside. */
  | 'hollow-square'
  /** Standing, with cocktail tables on a loose grid. */
  | 'reception'
  /** Seats around the walls, facing in. */
  | 'perimeter';

export interface Clearances {
  /** Between the focus — stage, screen, head table — and the first row. */
  front: number;
  /** Kept clear at the walls. */
  perimeter: number;
  /** Width of a horizontal (cross) aisle. */
  aisle: number;
  /** Rows between cross aisles. Zero means no cross aisles. */
  rowsPerBlock: number;
  /** Width of the aisle down the middle. Zero means none. */
  centreAisle: number;
  /**
   * Down each side of the seating block, inside the perimeter.
   *
   * Distinct from `perimeter`: that keeps seats off the walls, this is the
   * walkway the audience uses to reach the rows, and a venue will specify them
   * separately.
   */
  side: number;
  /** Between the centre bank and each wing, when the layout is sectioned. */
  wing: number;
  /** Behind the last row. */
  rear: number;
  /** Between the front wall and the stage — not the same as `front`. */
  frontWall: number;
}

/**
 * How a banquet room offsets alternate rows of tables.
 *
 * Room Viewer's dropdown has more entries than "No stagger", but the others
 * were not legible in the reference screenshots, so only the two whose
 * behaviour is unambiguous are offered rather than guessing at the rest.
 */
export type StaggerMode = 'none' | 'half';

/**
 * Which wall the audience faces.
 *
 * `focus` points the layout at whatever the focus point is, which is what a
 * drawing with a stage already on it wants. The other two are how a room is
 * specified before anything is drawn: a ballroom is set "facing the short wall"
 * or "facing the long wall", and the choice changes the seat count materially.
 */
export type Orientation = 'focus' | 'short-wall' | 'long-wall';

/** One angled bank of seats. */
export interface Section {
  /** Turn from the centre bank, in degrees. Negative is house left. */
  splay: number;
  /** Seats across, or `undefined` to fill the room. */
  width?: number;
  /** Gap to the bank on its left, in logical units. */
  gap: number;
}

export interface ReservedArea {
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
}

/** Options that apply to a sectioned theatre or schoolroom layout. */
export interface SectionOptions {
  /** Split into a centre bank and two wings. */
  enabled: boolean;
  /** Seats (or tables, for schoolroom) across the centre bank. */
  centre: number;
  /** Seats (or tables) across each wing. */
  wing: number;
}

/** Options that apply to rounds. */
export interface BanquetOptions {
  stagger: StaggerMode;
  /** Chairs on the short ends of a rectangular table. */
  endChairs: number;
  /** Turn every table a quarter, for a long table in a narrow room. */
  rotate90: boolean;
}

/** Options that apply to a U-shape or conference block. */
export interface BlockOptions {
  /** Seat the inside of the U as well as the outside. */
  chairsBothSides: boolean;
  /** Tables across the head of a block, or the most in one row of tables. Zero picks. */
  tablesAcross: number;
}

export interface SeatingPlan {
  id: string;
  name: string;
  style: SeatingStyle;
  /** The room this describes, for the report and the title block. */
  roomName?: string;
  /** Which wall the audience faces. */
  orientation: Orientation;
  /** Where the audience looks. Rows are laid out away from it. */
  focus: Point;
  /** Centre-to-centre across a row. */
  seatSpacing: number;
  /** Centre-to-centre between rows. */
  rowSpacing: number;
  /** Actual selected chair footprint. Omitted when the catalogue has no size. */
  chairWidth?: number;
  chairDepth?: number;
  /** Actual selected table footprint. Used for capacity and collision checks. */
  tableWidth?: number;
  tableDepth?: number;
  /** Long and square tables seat people along their sides, not in a ring. */
  tableShape?: 'round' | 'long';
  /** How far the stage or screens reach into the room from the front wall. */
  showLine?: number;
  clearances: Clearances;
  /** Offset alternate rows by half a seat, so nobody sits behind a head. */
  stagger: boolean;
  /** Angled banks. One straight section when empty. */
  sections: Section[];
  /** Round tables: diameter and seats. */
  tableDiameter?: number;
  seatsPerTable?: number;
  sectioning: SectionOptions;
  banquet: BanquetOptions;
  block: BlockOptions;
  /**
   * Search the settings for the arrangement that seats the most.
   *
   * Tries each orientation and both stagger states and keeps the best. It does
   * not tighten the spacing the user asked for — an "optimum" that quietly
   * narrows the aisles would be a fire risk, not a feature.
   */
  optimum: boolean;
  /** Leave the stage side of every round open, at any table style. */
  crescent: boolean;
  /** Catalogue names to place, when the plan is drawn. */
  chairName?: string;
  tableName?: string;
  /** Rows a person has adjusted, which regeneration leaves alone. */
  lockedRows: number[];
  /** Floor that is spoken for: stage, dance floor, bars, buffet. */
  reserved: ReservedArea[];
  /** Stop at this many seats, whatever the room would hold. */
  maxSeats?: number;
}

export interface SeatPosition {
  x: number;
  y: number;
  /** Radians. Zero faces up the page, matching how a chair outline is stored. */
  rotation: number;
  row: number;
  seat: number;
  section: number;
  /** Set when this seat belongs to a table. */
  table?: number;
}

export interface TablePosition {
  index: number;
  x: number;
  y: number;
  rotation: number;
  seats: number;
  /** Long tables carry a length; rounds use the diameter. */
  length?: number;
  width?: number;
}

export interface SeatingSolution {
  seats: SeatPosition[];
  tables: TablePosition[];
  rowCount: number;
  /** Positions generated but discarded for falling outside usable floor. */
  dropped: number;
  /** Things the caller should tell the user. */
  notes: string[];
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const FT = UNITS_PER_FOOT;

/** A hard stop, so a bad number cannot generate a million objects. */
const MAX_SEATS = 5000;
const MAX_ROWS = 400;

/** The turn of a chevron's wings when nobody has said. */
export const DEFAULT_WING_ANGLE = 30;

export const DEFAULT_CLEARANCES: Clearances = {
  front: 8 * FT,
  perimeter: 3 * FT,
  aisle: 4 * FT,
  rowsPerBlock: 0,
  centreAisle: 0,
  side: 3 * FT,
  wing: 0,
  rear: 8 * FT,
  frontWall: 0,
};

/**
 * Spacing that matches how these rooms are actually set.
 *
 * A banquet chair is about 18in across and rows are set at 36in back-to-back
 * for comfort; theatre style tightens the rows and keeps the seats touching.
 * Life-safety codes govern aisle widths and row lengths and are not modelled
 * here — `clearances` exists so the numbers a venue requires can be entered.
 */
export const STYLE_DEFAULTS: Record<SeatingStyle, { seatSpacing: number; rowSpacing: number }> = {
  theatre: { seatSpacing: 20 * UNITS_PER_INCH, rowSpacing: 36 * UNITS_PER_INCH },
  'theatre-curved': { seatSpacing: 20 * UNITS_PER_INCH, rowSpacing: 36 * UNITS_PER_INCH },
  chevron: { seatSpacing: 20 * UNITS_PER_INCH, rowSpacing: 36 * UNITS_PER_INCH },
  schoolroom: { seatSpacing: 24 * UNITS_PER_INCH, rowSpacing: 60 * UNITS_PER_INCH },
  banquet: { seatSpacing: 24 * UNITS_PER_INCH, rowSpacing: 10 * FT },
  cabaret: { seatSpacing: 24 * UNITS_PER_INCH, rowSpacing: 10 * FT },
  crescent: { seatSpacing: 24 * UNITS_PER_INCH, rowSpacing: 10 * FT },
  conference: { seatSpacing: 30 * UNITS_PER_INCH, rowSpacing: 5 * FT },
  'u-shape': { seatSpacing: 30 * UNITS_PER_INCH, rowSpacing: 5 * FT },
  'hollow-square': { seatSpacing: 30 * UNITS_PER_INCH, rowSpacing: 5 * FT },
  reception: { seatSpacing: 8 * FT, rowSpacing: 8 * FT },
  perimeter: { seatSpacing: 24 * UNITS_PER_INCH, rowSpacing: 3 * FT },
};

/**
 * Turns the obstacles already on a plan into floor the layout must avoid.
 *
 * A column is not a thing you seat around by eye — it wants its footprint plus
 * whatever clearance it was given, and the solver already knows how to keep off
 * reserved floor, so this is the whole implementation.
 */
export function reservedFromObstacles(
  items: Array<{
    name: string;
    x: number;
    y: number;
    width: number;
    depth: number;
    spec: { obstacle?: boolean; clearance?: number };
  }>,
): ReservedArea[] {
  return items
    .filter((item) => item.spec.obstacle)
    .map((item) => {
      const margin = item.spec.clearance ?? 0;
      return {
        x: item.x - item.width / 2 - margin,
        y: item.y - item.depth / 2 - margin,
        width: item.width + margin * 2,
        height: item.depth + margin * 2,
        label: item.name,
      };
    });
}

/** Clear floor in front of front of house. */
const FOH_GAP = 4 * UNITS_PER_FOOT;

/** Something on the floor that says where the show is, or where it is run from. */
export interface HouseMark {
  kind: 'show' | 'foh';
  x: number;
  y: number;
  width: number;
  depth: number;
}

/**
 * Floor the audience never sits on: everything from the stage line (stage,
 * screens, floor monitors) back to the wall behind it, and front of house with
 * the floor behind it. Works along whichever wall the room faces.
 */
export function audienceLimits(
  marks: HouseMark[],
  room: { minX: number; minY: number; maxX: number; maxY: number },
  focus: Point,
  /** Clear floor between the stage line and the first row. */
  stageGap = DEFAULT_CLEARANCES.front,
): ReservedArea[] {
  const midX = (room.minX + room.maxX) / 2;
  const midY = (room.minY + room.maxY) / 2;
  const vertical = Math.abs(focus.y - midY) >= Math.abs(focus.x - midX);
  const toShow = vertical ? Math.sign(focus.y - midY) : Math.sign(focus.x - midX);
  if (!toShow) return [];
  // Distance towards the show, from the middle of the room.
  const along = (m: HouseMark) => (vertical ? m.y - midY : m.x - midX) * toShow;
  const half = (m: HouseMark) => (vertical ? m.depth : m.width) / 2;
  const end = (vertical ? room.maxY - room.minY : room.maxX - room.minX) / 2;
  const strip = (from: number, to: number, label: string): ReservedArea => {
    const a = (vertical ? midY : midX) + from * toShow;
    const b = (vertical ? midY : midX) + to * toShow;
    return vertical
      ? { x: room.minX, y: Math.min(a, b), width: room.maxX - room.minX, height: Math.abs(b - a), label }
      : { x: Math.min(a, b), y: room.minY, width: Math.abs(b - a), height: room.maxY - room.minY, label };
  };
  const out: ReservedArea[] = [];
  const show = marks.filter((m) => m.kind === 'show' && along(m) > 0);
  if (show.length) out.push(strip(Math.min(...show.map((m) => along(m) - half(m))) - stageGap, end, 'Stage area'));
  // A console at the back of the room; one backstage says nothing about the house.
  const foh = marks.filter((m) => m.kind === 'foh' && along(m) < -end * 0.3);
  if (foh.length) out.push(strip(-end, Math.max(...foh.map((m) => along(m) + half(m))) + FOH_GAP, 'Front of house'));
  return out.filter((area) => area.width > 0 && area.height > 0);
}

/**
 * Where the audience looks: a point beyond the wall the stage stands at. With
 * no stage, or one out on the floor, the front is the bottom of the page.
 */
export function houseFocus(marks: HouseMark[], room: { minX: number; minY: number; maxX: number; maxY: number }): Point {
  const beyond = 6 * FT;
  const midX = (room.minX + room.maxX) / 2;
  const midY = (room.minY + room.maxY) / 2;
  const front = { x: midX, y: room.minY - beyond };
  const show = marks.filter((m) => m.kind === 'show').sort((a, b) => b.width * b.depth - a.width * a.depth)[0];
  if (!show) return front;
  const walls = [
    { gap: show.y - show.depth / 2 - room.minY, reach: room.maxY - room.minY, focus: front },
    { gap: room.maxY - show.y - show.depth / 2, reach: room.maxY - room.minY, focus: { x: midX, y: room.maxY + beyond } },
    { gap: show.x - show.width / 2 - room.minX, reach: room.maxX - room.minX, focus: { x: room.minX - beyond, y: midY } },
    { gap: room.maxX - show.x - show.width / 2, reach: room.maxX - room.minX, focus: { x: room.maxX + beyond, y: midY } },
  ];
  const best = walls.reduce((a, b) => (b.gap < a.gap - 1 * FT ? b : a));
  return best.gap < best.reach / 4 ? best.focus : front;
}

/** Styles set with separate tables that people sit round. */
const ROUND_STYLES = new Set<SeatingStyle>(['banquet', 'cabaret', 'crescent']);

/** A plan with everything filled in, ready to solve. */
export function createSeatingPlan(style: SeatingStyle, focus: Point, overrides: Partial<SeatingPlan> = {}): SeatingPlan {
  const defaults = STYLE_DEFAULTS[style];
  return {
    id: `seating-${style}`,
    name: style,
    style,
    orientation: 'focus',
    focus,
    seatSpacing: defaults.seatSpacing,
    rowSpacing: defaults.rowSpacing,
    clearances: { ...DEFAULT_CLEARANCES },
    stagger: style === 'theatre' || style === 'theatre-curved' || style === 'chevron',
    sections: [],
    sectioning: { enabled: false, centre: 0, wing: 0 },
    banquet: { stagger: 'half', endChairs: 0, rotate90: false },
    block: { chairsBothSides: false, tablesAcross: 0 },
    optimum: false,
    crescent: false,
    tableDiameter: 60 * UNITS_PER_INCH,
    // Long tables take what their length holds unless a number is given.
    ...(ROUND_STYLES.has(style) ? { seatsPerTable: 8 } : {}),
    lockedRows: [],
    reserved: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Solving
// ---------------------------------------------------------------------------

interface Frame {
  /** Unit vector from the seats toward the focus. */
  forward: Point;
  /** Unit vector across a row. */
  right: Point;
}

function frameFor(plan: SeatingPlan, bounds: { minX: number; minY: number; maxX: number; maxY: number }): Frame {
  const centre = { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };

  // Facing a named wall squares the layout to the room, which is how a room is
  // specified before anything has been drawn in it. The focus still decides
  // *which* of the two opposite walls, so the stage stays where it was put.
  if (plan.orientation !== 'focus') {
    const wide = bounds.maxX - bounds.minX >= bounds.maxY - bounds.minY;
    // The short walls stand at the ends of the room's longer dimension.
    const shortWallsFaceX = wide;
    const facingX = plan.orientation === 'short-wall' ? shortWallsFaceX : !shortWallsFaceX;
    const forward = facingX
      ? { x: plan.focus.x <= centre.x ? -1 : 1, y: 0 }
      : { x: 0, y: plan.focus.y <= centre.y ? -1 : 1 };
    return { forward, right: { x: -forward.y, y: forward.x } };
  }

  const dx = plan.focus.x - centre.x;
  const dy = plan.focus.y - centre.y;
  const length = Math.hypot(dx, dy);
  // A focus at the centre of the room gives no heading; face the bottom wall,
  // which is where a stage is drawn by default.
  const forward = length < 1e-6 ? { x: 0, y: -1 } : { x: dx / length, y: dy / length };
  return { forward, right: { x: -forward.y, y: forward.x } };
}

/**
 * Rotation that turns a chair, drawn facing up the page (+y), along a heading.
 * A quarter turn BACK from the heading's angle: plan turns run counterclockwise
 * and the drawing already points at 90°. Adding it instead sat every chair with
 * its back to the stage.
 */
function headingTurn(dx: number, dy: number): number {
  return Math.atan2(dy, dx) - Math.PI / 2;
}

/** The four corners of a turned footprint. */
function footprintCorners(point: Point, width: number, depth: number, rotation: number): Point[] {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  return [
    [-width / 2, -depth / 2],
    [width / 2, -depth / 2],
    [width / 2, depth / 2],
    [-width / 2, depth / 2],
  ].map(([dx, dy]) => ({ x: point.x + dx! * cos - dy! * sin, y: point.y + dx! * sin + dy! * cos }));
}

/** Separating-axis test for two convex outlines; touching edges do not count. */
function outlinesOverlap(a: Point[], b: Point[]): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const p = shape[i]!;
      const q = shape[(i + 1) % shape.length]!;
      const axis = { x: q.y - p.y, y: p.x - q.x };
      const length = Math.hypot(axis.x, axis.y);
      if (length < 1e-9) continue;
      const project = (pts: Point[]) => pts.map((v) => (v.x * axis.x + v.y * axis.y) / length);
      const pa = project(a);
      const pb = project(b);
      if (Math.max(...pa) <= Math.min(...pb) + SLACK || Math.max(...pb) <= Math.min(...pa) + SLACK) return false;
    }
  }
  return true;
}

/** Half a tenth of an inch: footprints this close are touching, not overlapping. */
const SLACK = 0.5;

interface Box {
  minU: number;
  maxU: number;
  minV: number;
  maxV: number;
}

function boxOf(corners: Point[]): Box {
  const us = corners.map((c) => c.x);
  const vs = corners.map((c) => c.y);
  return { minU: Math.min(...us), maxU: Math.max(...us), minV: Math.min(...vs), maxV: Math.max(...vs) };
}

function insidePolygon(polygon: Point[], u: number, v: number): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a.y > v !== b.y > v && u < ((b.x - a.x) * (v - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** True when a wall passes through the inside of a box. */
function crossesBox(a: Point, b: Point, box: Box): boolean {
  let from = 0;
  let to = 1;
  const clip = (start: number, delta: number, min: number, max: number): boolean => {
    if (Math.abs(delta) < 1e-9) return start > min && start < max;
    const t1 = (min - start) / delta;
    const t2 = (max - start) / delta;
    from = Math.max(from, Math.min(t1, t2));
    to = Math.min(to, Math.max(t1, t2));
    return from < to;
  };
  return clip(a.x, b.x - a.x, box.minU + SLACK, box.maxU - SLACK) && clip(a.y, b.y - a.y, box.minV + SLACK, box.maxV - SLACK);
}

/** A piece of furniture on the solver's own sheet: u across the audience, v back from the front wall. */
interface Piece {
  u: number;
  v: number;
  /** Radians, on the solver's sheet; zero for a chair looking at the front wall. */
  turn: number;
  width: number;
  depth: number;
}

/**
 * The room turned so the audience looks at v = 0.
 *
 * Every clearance is measured here, once, for every style: the aisle down each
 * side, the gap behind the last row and the floor in front of the first one are
 * distances from walls, not from whatever block of chairs happened to come out.
 */
class Floor {
  readonly forward: Point;
  readonly right: Point;
  /** The middle of the front wall, on the plan. */
  private readonly origin: Point;
  /** Usable half width, from the middle to the side aisle. */
  readonly half: number;
  /** Where the first row's front edge goes. */
  readonly front: number;
  /** Where the last row's back edge stops. */
  readonly back: number;
  private readonly side: number;
  private readonly rear: number;
  private readonly lead: number;
  private readonly outline: Point[] | null;
  private readonly holes: Point[][];
  private readonly reserved: Array<{ corners: Point[]; box: Box }>;

  constructor(plan: SeatingPlan, room: RoomModel) {
    const open = 50 * FT;
    const bounds = roomBounds(room) ?? {
      minX: plan.focus.x - open,
      maxX: plan.focus.x + open,
      minY: plan.focus.y,
      maxY: plan.focus.y + 2 * open,
    };
    const { forward, right } = frameFor(plan, bounds);
    this.forward = forward;
    this.right = right;
    const wide = bounds.maxX - bounds.minX;
    const tall = bounds.maxY - bounds.minY;
    const reach = (Math.abs(forward.x) * wide + Math.abs(forward.y) * tall) / 2;
    const across = (Math.abs(right.x) * wide + Math.abs(right.y) * tall) / 2;
    this.origin = {
      x: (bounds.minX + bounds.maxX) / 2 + forward.x * reach,
      y: (bounds.minY + bounds.maxY) / 2 + forward.y * reach,
    };
    const c = plan.clearances;
    this.side = Math.max(c.side, c.perimeter);
    this.rear = Math.max(c.rear, c.perimeter);
    this.lead = Math.max(c.front, c.perimeter);
    this.half = across - this.side;
    this.front = Math.max(c.frontWall, plan.showLine ?? 0) + this.lead;
    this.back = reach * 2 - this.rear;
    this.outline = room.walls.length >= 3 ? roomPolygon(room.walls).map((p) => this.toSheet(p)) : null;
    this.holes = room.holes.map((hole) => roomPolygon(hole).map((p) => this.toSheet(p)));
    this.reserved = plan.reserved.map((area) => {
      const corners = [
        { x: area.x, y: area.y },
        { x: area.x + area.width, y: area.y },
        { x: area.x + area.width, y: area.y + area.height },
        { x: area.x, y: area.y + area.height },
      ].map((p) => this.toSheet(p));
      return { corners, box: boxOf(corners) };
    });
  }

  private toSheet(p: Point): Point {
    const dx = p.x - this.origin.x;
    const dy = p.y - this.origin.y;
    return { x: dx * this.right.x + dy * this.right.y, y: -(dx * this.forward.x + dy * this.forward.y) };
  }

  toPlan(u: number, v: number): Point {
    return {
      x: this.origin.x + this.right.x * u - this.forward.x * v,
      y: this.origin.y + this.right.y * u - this.forward.y * v,
    };
  }

  /** A turn on the solver's sheet as a plan rotation: the sheet is the plan, turned and not mirrored. */
  toPlanTurn(turn: number): number {
    return headingTurn(this.forward.x, this.forward.y) + turn;
  }

  private clear(polygon: Point[], box: Box): boolean {
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      if (crossesBox(polygon[j]!, polygon[i]!, box)) return false;
    }
    return true;
  }

  /** Inside the walls, clear of every aisle, and on floor nothing else has. */
  fits(piece: Piece): boolean {
    const corners = footprintCorners({ x: piece.u, y: piece.v }, piece.width, piece.depth, piece.turn);
    const box = boxOf(corners);
    if (box.minU < -this.half - SLACK || box.maxU > this.half + SLACK) return false;
    if (box.minV < this.front - SLACK || box.maxV > this.back + SLACK) return false;
    if (this.outline) {
      if (!insidePolygon(this.outline, piece.u, piece.v)) return false;
      // An aisle runs along every side wall and behind the last row, wherever
      // that wall is: beside a pilaster, or where an L steps in.
      if (!this.clear(this.outline, { ...box, minU: box.minU - this.side, maxU: box.maxU + this.side })) return false;
      if (!this.clear(this.outline, { ...box, minV: box.minV - this.lead, maxV: box.maxV + this.rear })) return false;
    }
    for (const hole of this.holes) {
      if (insidePolygon(hole, piece.u, piece.v) || !this.clear(hole, box)) return false;
    }
    return !this.reserved.some(
      (area) =>
        box.maxU > area.box.minU + SLACK &&
        box.minU < area.box.maxU - SLACK &&
        box.maxV > area.box.minV + SLACK &&
        box.minV < area.box.maxV - SLACK &&
        outlinesOverlap(corners, area.corners),
    );
  }
}

/** One chair, or one table with its chairs: what a layout is made of and what a seat target adds or leaves out. */
interface Unit {
  row: number;
  u: number;
  v: number;
  section: number;
  table?: Piece;
  chairs: Piece[];
  /** The same unit with fewer chairs, set out again for that many. */
  reseat?: (count: number) => Piece[];
}

interface Accumulator {
  units: Unit[];
  dropped: number;
  notes: Set<string>;
}

/** Refuses a chair that lands on one already placed. */
class Claims {
  private readonly cells = new Map<string, Point[][]>();
  constructor(private readonly cell: number) {}

  take(piece: Piece): boolean {
    if (piece.width <= 0 || piece.depth <= 0) return true;
    const corners = footprintCorners({ x: piece.u, y: piece.v }, piece.width, piece.depth, piece.turn);
    const box = boxOf(corners);
    const keys: string[] = [];
    for (let col = Math.floor(box.minU / this.cell); col <= Math.floor(box.maxU / this.cell); col++) {
      for (let row = Math.floor(box.minV / this.cell); row <= Math.floor(box.maxV / this.cell); row++) keys.push(`${col}:${row}`);
    }
    if (keys.some((key) => this.cells.get(key)?.some((other) => outlinesOverlap(corners, other)))) return false;
    for (const key of keys) {
      const bucket = this.cells.get(key);
      if (bucket) bucket.push(corners);
      else this.cells.set(key, [corners]);
    }
    return true;
  }
}

const chairWidth = (plan: SeatingPlan) => plan.chairWidth ?? 0;
const chairDepth = (plan: SeatingPlan) => plan.chairDepth ?? 0;

/** Behind the first row: rows plus the cross aisles between blocks of them. */
function rowOffset(plan: SeatingPlan, row: number, pitch: number): number {
  const { aisle, rowsPerBlock } = plan.clearances;
  return row * pitch + (rowsPerBlock > 0 ? Math.floor(row / rowsPerBlock) * aisle : 0);
}

/**
 * Places across one straight bank, mirrored about the middle.
 *
 * `pitch` is center to center and `width` what one place takes up, so the aisle
 * and the ends come out as clear floor rather than as chair centers.
 */
function across(half: number, aisle: number, pitch: number, width: number, shift: boolean, count?: number): number[] {
  const out: number[] = [];
  if (aisle > 0) {
    const start = aisle / 2 + width / 2 + (shift ? pitch / 2 : 0);
    const wanted = count == null ? Infinity : count;
    for (let i = 0; out.length < wanted; i++) {
      const u = start + i * pitch;
      if (u + width / 2 > half + SLACK) break;
      out.push(u);
      if (out.length < wanted) out.push(-u);
    }
  } else {
    const most = Math.floor((2 * half - width + SLACK) / pitch) + 1;
    let n = count == null ? most : Math.min(count, most);
    // One place fewer, centered, is what sits an offset row between the heads
    // of the row in front.
    if (shift) n = n > 1 ? n - 1 : n;
    for (let i = 0; i < n; i++) out.push((i - (n - 1) / 2) * pitch);
  }
  return out.sort((a, b) => a - b);
}

interface Banks {
  /** Turn of each wing, in radians. */
  angle: number;
  centre?: number;
  wing?: number;
  gap: number;
}

/** The three banks a sectioned or angled layout asks for, or none. */
function banksFor(plan: SeatingPlan): Banks | null {
  const splayed = plan.sections.filter((s) => Math.abs(s.splay) > 0.5);
  const degrees = splayed.length
    ? Math.max(...splayed.map((s) => Math.abs(s.splay)))
    : plan.style === 'chevron'
      ? DEFAULT_WING_ANGLE
      : 0;
  if (!degrees && !plan.sectioning.enabled) return null;
  const square = plan.sections.find((s) => Math.abs(s.splay) <= 0.5);
  const pick = (n: number | undefined) => (n && n > 0 ? Math.floor(n) : undefined);
  return {
    angle: (Math.min(60, degrees) * Math.PI) / 180,
    centre: pick(plan.sectioning.enabled ? plan.sectioning.centre : square?.width),
    wing: pick(plan.sectioning.enabled ? plan.sectioning.wing : splayed[0]?.width),
    gap: Math.max(plan.clearances.wing, ...plan.sections.map((s) => s.gap)),
  };
}

/** Rows of chairs or of long tables: theatre, chevron, classroom. */
function solveRows(plan: SeatingPlan, floor: Floor, acc: Accumulator, place: RowPlace): void {
  const { pitch, width, depth, make } = place;
  const banks = banksFor(plan);
  const aisle = plan.clearances.centreAisle;
  const limit = plan.block.tablesAcross > 0 && place.tables ? plan.block.tablesAcross : undefined;
  const claims = new Claims(Math.max(width, depth, FT));
  const slip = plan.stagger ? pitch / 2 : 0;

  let half = floor.half;
  let wingFrom = 0;
  if (banks) {
    const lean = depth * Math.sin(banks.angle);
    const run = (n: number) => ((n - 1) * pitch + width + slip) * Math.cos(banks.angle) + lean;
    if (banks.centre != null) {
      half = aisle > 0 ? aisle / 2 + (Math.ceil(banks.centre / 2) - 1) * pitch + width + slip : ((banks.centre - 1) * pitch + width) / 2;
    } else if (banks.wing != null) {
      half = floor.half - banks.gap - run(banks.wing);
    } else {
      half = floor.half / 2;
    }
    half = Math.min(half, floor.half);
    // The gap is clear floor from the last chair of the bank, not from the
    // width the bank was allowed.
    const reached = [0, 1].flatMap((r) => across(half, aisle, pitch, width, plan.stagger && r === 1, banks.centre));
    wingFrom = (reached.length ? Math.max(...reached) + width / 2 : half) + banks.gap;
  }

  const put = (row: number, section: number, u: number, v: number, turn: number): void => {
    const unit = make(row, section, u, v, turn);
    const pieces = unit.table ? [unit.table, ...unit.chairs] : unit.chairs;
    if (!pieces.every((piece) => floor.fits(piece)) || !pieces.every((piece) => claims.take(piece))) {
      acc.dropped++;
      return;
    }
    acc.units.push(unit);
  };

  const straight = floor.back - floor.front - depth;
  for (let row = 0; row < MAX_ROWS; row++) {
    const offset = rowOffset(plan, row, plan.rowSpacing);
    if (offset > straight + SLACK) break;
    const v = floor.front + depth / 2 + offset;
    const shift = plan.stagger && row % 2 === 1;
    for (const u of across(half, aisle, pitch, width, shift, banks?.centre ?? limit)) put(row, banks ? 1 : 0, u, v, 0);
    if (banks && !banks.angle) {
      for (let i = 0; i < (banks.wing ?? Infinity); i++) {
        const u = wingFrom + width / 2 + i * pitch + (shift ? slip : 0);
        if (u + width / 2 > floor.half + SLACK) break;
        put(row, 0, -u, v, 0);
        put(row, 2, u, v, 0);
      }
    }
  }

  if (banks?.angle) {
    const cos = Math.cos(banks.angle);
    const sin = Math.sin(banks.angle);
    // Rows start at the aisle beside the center bank and run out towards the
    // stage, each square to the same angle and one row spacing apart.
    const firstU = wingFrom + (width / 2) * cos + (depth / 2) * sin;
    const firstV = floor.front + (width / 2) * sin + (depth / 2) * cos;
    const longest = Math.ceil((floor.half - wingFrom) / (pitch * cos)) + 1;
    const count = Math.min(banks.wing ?? Infinity, longest);
    for (let row = 0; row < MAX_ROWS; row++) {
      const v = firstV + rowOffset(plan, row, plan.rowSpacing) / cos;
      if (v - count * pitch * sin > floor.back) break;
      const shift = plan.stagger && row % 2 === 1 ? slip : 0;
      for (let i = 0; i < count; i++) {
        const along = i * pitch + shift;
        const u = firstU + along * cos;
        const at = v - along * sin;
        if (u > floor.half || at < floor.front || at > floor.back) continue;
        put(row, 0, -u, at, banks.angle);
        put(row, 2, u, at, -banks.angle);
      }
    }
    dropLoneChairs(acc);
  }
}

/** The stage corner of a turned wing can leave one chair on its own ahead of the first real row. */
function dropLoneChairs(acc: Accumulator): void {
  for (const wing of [0, 2]) {
    const rows = new Map<number, Unit[]>();
    for (const unit of acc.units) if (unit.section === wing) rows.set(unit.row, [...(rows.get(unit.row) ?? []), unit]);
    const [first, second] = [...rows.keys()].sort((a, b) => a - b).map((row) => rows.get(row)!);
    if (first?.length !== 1 || first[0]!.table || (second?.length ?? 0) < 3) continue;
    acc.units.splice(acc.units.indexOf(first[0]!), 1);
    acc.dropped++;
  }
}

interface RowPlace {
  pitch: number;
  width: number;
  depth: number;
  tables: boolean;
  make: (row: number, section: number, u: number, v: number, turn: number) => Unit;
}

/** Moves a point out from (u, v) along a piece's own axes: right of it, and behind it. */
function beside(u: number, v: number, turn: number, right: number, behind: number): Point {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return { x: u + right * cos - behind * sin, y: v + right * sin + behind * cos };
}

function chairAt(plan: SeatingPlan, u: number, v: number, turn: number): Piece {
  return { u, v, turn, width: chairWidth(plan), depth: chairDepth(plan) };
}

function chairPlace(plan: SeatingPlan): RowPlace {
  return {
    pitch: plan.seatSpacing,
    width: chairWidth(plan),
    depth: chairDepth(plan),
    tables: false,
    make: (row, section, u, v, turn) => ({ row, section, u, v, chairs: [chairAt(plan, u, v, turn)] }),
  };
}

interface LongTable {
  long: number;
  deep: number;
}

/** A table's long side and its short side, whichever way its symbol is drawn. */
function longTable(plan: SeatingPlan): LongTable {
  const width = plan.tableWidth ?? 6 * FT;
  const depth = plan.tableDepth ?? 18 * UNITS_PER_INCH;
  return { long: Math.max(width, depth), deep: Math.min(width, depth) };
}

/** Chairs along one side of a table: the number asked for, or what its length takes at a comfortable width. */
function chairsAlong(plan: SeatingPlan, length: number, acc: Accumulator, wanted = plan.seatsPerTable): number {
  const each = Math.max(chairWidth(plan), 1);
  const most = chairWidth(plan) > 0 ? Math.max(1, Math.floor((length + SLACK) / each)) : Infinity;
  const asked = wanted && wanted > 0 ? wanted : Math.max(1, Math.floor((length + SLACK) / Math.max(each, 24 * UNITS_PER_INCH)));
  if (asked > most) acc.notes.add(`Chairs per table reduced from ${asked} to ${most} so chairs do not overlap.`);
  return Math.min(asked, most);
}

/** Even places along a side of the given length. */
function evenly(count: number, length: number): number[] {
  return Array.from({ length: count }, (_, i) => ((i + 0.5) / count - 0.5) * length);
}

/** Classroom: a long table with its chairs behind it, all looking at the front. */
function classroomPlace(plan: SeatingPlan, acc: Accumulator): RowPlace {
  const { long, deep } = longTable(plan);
  const count = chairsAlong(plan, long, acc);
  const depth = deep + chairDepth(plan);
  return {
    pitch: long,
    width: long,
    depth,
    tables: true,
    make: (row, section, u, v, turn) => {
      const at = beside(u, v, turn, 0, -chairDepth(plan) / 2);
      const seat = (n: number) =>
        evenly(n, long).map((along) => {
          const spot = beside(u, v, turn, along, deep / 2);
          return chairAt(plan, spot.x, spot.y, turn);
        });
      return { row, section, u, v, table: { u: at.x, v: at.y, turn, width: long, depth: deep }, chairs: seat(count), reseat: seat };
    },
  };
}

/** Rows bent round a point behind the stage, each chair square to its own arc. */
function solveCurvedRows(plan: SeatingPlan, floor: Floor, acc: Accumulator): void {
  const width = chairWidth(plan);
  const depth = chairDepth(plan);
  const claims = new Claims(Math.max(width, depth, FT));
  // A gentle bend: tight enough to turn the ends of a row to the stage, open
  // enough that the front row is a row and not three chairs.
  const first = Math.max(1.8 * floor.half, 10 * FT);
  const chord = floor.half / 2;
  const centre = floor.front + depth / 2 + first - Math.sqrt(first * first - chord * chord) - first;
  const aisle = plan.clearances.centreAisle / 2;

  for (let row = 0; row < MAX_ROWS; row++) {
    const radius = first + rowOffset(plan, row, plan.rowSpacing);
    if (centre + radius + depth / 2 > floor.back + SLACK) break;
    // The fronts of neighbours come together on the inside of a curve.
    const step = Math.max(plan.seatSpacing, (width * radius) / (radius - depth / 2)) / radius;
    const start = aisle > 0 ? Math.asin(Math.min(1, (aisle + width / 2 + depth / 8) / radius)) : 0;
    const shift = plan.stagger && row % 2 === 1 ? 0.5 : 0;
    for (let i = 0; ; i++) {
      const angle = start + (i + shift) * step;
      if (angle > Math.PI / 2 || radius * Math.sin(angle) > floor.half) break;
      for (const side of angle === 0 ? [1] : [-1, 1]) {
        const u = side * radius * Math.sin(angle);
        const v = centre + radius * Math.cos(angle);
        const chair = chairAt(plan, u, v, -side * angle);
        if (aisle > 0) {
          const box = boxOf(footprintCorners({ x: u, y: v }, width, depth, chair.turn));
          if (side > 0 ? box.minU < aisle - SLACK : box.maxU > -aisle + SLACK) continue;
        }
        if (!floor.fits(chair)) {
          // Past the front line is how a curve starts, not floor it lost.
          if (v - depth / 2 >= floor.front) acc.dropped++;
          continue;
        }
        if (!claims.take(chair)) {
          acc.dropped++;
          continue;
        }
        acc.units.push({ row, section: 0, u, v, chairs: [chair] });
      }
    }
  }
}

/** Clear floor between a table's edge and the center of its chairs. */
const CHAIR_REACH = 13 * UNITS_PER_INCH;

/** One banquet table and its chairs, round or long, about its own center. */
interface TableSet {
  width: number;
  depth: number;
  table: Omit<Piece, 'u' | 'v'>;
  seats: number;
  round: boolean;
  chairs: (count: number) => Piece[];
}

function roundSet(plan: SeatingPlan, acc: Accumulator): TableSet {
  const diameter = plan.tableDiameter ?? 60 * UNITS_PER_INCH;
  const seats = Math.max(1, Math.min(24, plan.seatsPerTable ?? 8));
  const radius = diameter / 2 + CHAIR_REACH;
  const arc = plan.style === 'cabaret' ? Math.PI * 1.4 : plan.style === 'crescent' || plan.crescent ? Math.PI * 1.2 : 2 * Math.PI;
  const open = arc < 2 * Math.PI;
  const wanted = open ? Math.max(1, Math.round((seats * arc) / (2 * Math.PI))) : seats;
  // Chairs meet at their inner corners first, so that is the ring to share out.
  const inner = radius - chairDepth(plan) / 2;
  const each = chairWidth(plan) > 0 ? 2 * Math.atan(chairWidth(plan) / 2 / inner) : 0;
  const most = each > 0 ? Math.max(1, Math.floor(arc / each + 1e-6)) : wanted;
  const count = Math.min(wanted, most);
  if (count < wanted) acc.notes.add(`Chairs per table reduced from ${wanted} to ${count} so adjacent chairs do not overlap.`);
  if (open) acc.notes.add(`${count} chairs at each table: the side facing the stage is left open.`);
  const outer = Math.hypot(radius + chairDepth(plan) / 2, chairWidth(plan) / 2);
  return {
    width: outer * 2,
    depth: outer * 2,
    round: true,
    seats: count,
    table: { turn: 0, width: diameter, depth: diameter },
    chairs: (n) =>
      Array.from({ length: n }, (_, i) => {
        // Measured from straight back; an open side is the one at the stage.
        const bearing = open ? arc * ((i + 0.5) / n - 0.5) : (i * 2 * Math.PI) / n;
        return chairAt(plan, radius * Math.sin(bearing), radius * Math.cos(bearing), -bearing);
      }),
  };
}

function longSet(plan: SeatingPlan, acc: Accumulator): TableSet {
  const { long, deep } = longTable(plan);
  const open = plan.style !== 'banquet' || plan.crescent;
  const wanted = Math.max(1, Math.min(24, plan.seatsPerTable ?? 6));
  const ends = !open && plan.banquet.endChairs > 0 ? 2 : 0;
  const perSide = chairWidth(plan) > 0 ? Math.max(1, Math.floor((long + SLACK) / chairWidth(plan))) : wanted;
  const most = perSide * (open ? 1 : 2) + ends;
  const count = Math.min(wanted, most);
  if (count < wanted) acc.notes.add(`Chairs per table reduced from ${wanted} to ${count} so adjacent chairs do not overlap.`);
  // Chairs tuck to the table edge; a round needs more room for elbows.
  const reach = chairDepth(plan) / 2 + 3 * UNITS_PER_INCH;
  const width = long + (ends ? 2 * (reach + chairDepth(plan) / 2) : 0);
  const depth = deep + (open ? 1 : 2) * (reach + chairDepth(plan) / 2);
  const middle = open ? -(reach + chairDepth(plan) / 2) / 2 : 0;
  const turned = plan.banquet.rotate90 && !open;
  const chairs = (n: number): Piece[] => {
    const atEnds = Math.min(ends, Math.max(0, n - 2));
    const rest = n - atEnds;
    const behind = open ? rest : Math.min(perSide, Math.ceil(rest / 2));
    const spots = [
      ...evenly(behind, long).map((u) => ({ u, v: middle + deep / 2 + reach, turn: 0 })),
      ...evenly(rest - behind, long).map((u) => ({ u, v: middle - deep / 2 - reach, turn: Math.PI })),
      ...(atEnds > 0 ? [{ u: long / 2 + reach, v: middle, turn: -Math.PI / 2 }] : []),
      ...(atEnds > 1 ? [{ u: -long / 2 - reach, v: middle, turn: Math.PI / 2 }] : []),
    ];
    return spots.map((s) => (turned ? chairAt(plan, -s.v, s.u, s.turn + Math.PI / 2) : chairAt(plan, s.u, s.v, s.turn)));
  };
  return {
    width: turned ? depth : width,
    depth: turned ? width : depth,
    round: false,
    seats: count,
    table: { turn: turned ? Math.PI / 2 : 0, width: long, depth: deep },
    chairs,
  };
}

/** Separate tables on a grid: banquet, cabaret, crescent, and standing cocktail tables. */
function solveTables(plan: SeatingPlan, floor: Floor, acc: Accumulator): void {
  const standing = plan.style === 'reception';
  const round = plan.tableShape !== 'long';
  let set: TableSet;
  if (standing) {
    const width = plan.tableWidth ?? 30 * UNITS_PER_INCH;
    const depth = plan.tableDepth ?? width;
    set = { width, depth, round, seats: 0, table: { turn: 0, width, depth }, chairs: () => [] };
  } else {
    set = round ? roundSet(plan, acc) : longSet(plan, acc);
  }

  // Row spacing is table center to table center. Never let the chairs of two
  // tables overlap, even when a smaller number was entered.
  const least = standing ? set.depth + 3 * FT : set.depth;
  const pitch = Math.max(plan.rowSpacing, least);
  if (plan.rowSpacing < least - SLACK) {
    acc.notes.add(`Tables are ${feetInches(least)} center to center: closer and their chairs would touch.`);
  }
  const acrossPitch = Math.max(set.width, set.width + pitch - set.depth);
  // Offset rows of rounds nest between the tables in front of them.
  const rowPitch = plan.stagger && round ? pitch * Math.sqrt(0.75) : pitch;
  const long = !round && plan.style !== 'banquet';
  const limit = plan.block.tablesAcross > 0 ? plan.block.tablesAcross : undefined;

  for (let row = 0; row < MAX_ROWS; row++) {
    const offset = rowOffset(plan, row, rowPitch);
    const v = floor.front + set.depth / 2 + offset;
    if (v + set.depth / 2 > floor.back + SLACK) break;
    const shift = plan.stagger && row % 2 === 1;
    for (const u of across(floor.half, plan.clearances.centreAisle, acrossPitch, set.width, shift, limit)) {
      const seat = (n: number) => set.chairs(n).map((c) => ({ ...c, u: c.u + u, v: c.v + v }));
      const nudge = long ? -(chairDepth(plan) + 3 * UNITS_PER_INCH) / 2 : 0;
      const table: Piece = { ...set.table, u, v: v + nudge };
      const chairs = seat(set.seats);
      // Every chair must land on usable floor too, or the table is in a corner
      // it does not fit into.
      if (![table, ...chairs].every((piece) => floor.fits(piece))) {
        acc.dropped++;
        continue;
      }
      acc.units.push({ row, section: 0, u, v, table, chairs, reseat: seat });
    }
  }
}

/** A finished shape made of long tables: a solid block, a U, or a closed square. */
interface BlockShape {
  tables: Piece[];
  /** Chairs in the order they are given up when fewer are wanted: last goes first. */
  chairs: Array<Piece & { table: number }>;
  width: number;
  depth: number;
}

function blockShape(
  plan: SeatingPlan,
  acc: Accumulator,
  kind: 'conference' | 'u-shape' | 'hollow-square',
  acrossCount: number,
  deepCount: number,
  turned = false,
): BlockShape | null {
  const { long, deep } = longTable(plan);
  const each = chairsAlong(plan, long, acc, plan.seatsPerTable && plan.seatsPerTable > 0 ? plan.seatsPerTable : Math.max(1, Math.floor((long + SLACK) / plan.seatSpacing)));
  const reach = chairDepth(plan) / 2 + 3 * UNITS_PER_INCH;
  const tables: Piece[] = [];
  const chairs: Array<Piece & { table: number; keep: number }> = [];
  /** A run of chairs along one side of table `t`, `nx, nv` pointing away from it. */
  const run = (t: number, count: number, length: number, off: number, nu: number, nv: number, keep: number) => {
    const table = tables[t]!;
    // The chair looks back at the table: zero looks at v = 0, so behind it.
    const turn = Math.atan2(-nu, nv);
    for (const along of evenly(count, length)) {
      chairs.push({
        ...chairAt(plan, table.u + nu * (off + reach) + Math.abs(nv) * along, table.v + nv * (off + reach) + Math.abs(nu) * along, turn),
        table: t,
        keep,
      });
    }
  };

  let width: number;
  let depth: number;
  if (kind === 'conference') {
    // One solid table, `acrossCount` tables wide and `deepCount` long.
    width = acrossCount * deep;
    depth = deepCount * long;
    for (let i = 0; i < acrossCount; i++) {
      for (let j = 0; j < deepCount; j++) {
        tables.push({ u: (i - (acrossCount - 1) / 2) * deep, v: (j + 0.5) * long, turn: Math.PI / 2, width: long, depth: deep });
      }
    }
    for (let j = 0; j < deepCount; j++) {
      run(j, each, long, deep / 2, -1, 0, 0);
      run((acrossCount - 1) * deepCount + j, each, long, deep / 2, 1, 0, 0);
    }
    const heads = Math.max(1, Math.floor((width + SLACK) / Math.max(30 * UNITS_PER_INCH, chairWidth(plan))));
    for (const [v, nv, keep] of [
      [depth, 1, 1],
      [0, -1, 2],
    ] as const) {
      for (const along of evenly(heads, width)) {
        const i = Math.max(0, Math.min(acrossCount - 1, Math.floor((along + width / 2) / deep)));
        chairs.push({ ...chairAt(plan, along, v + nv * reach, nv > 0 ? 0 : Math.PI), table: i * deepCount + (nv > 0 ? deepCount - 1 : 0), keep });
      }
    }
  } else {
    width = acrossCount * long;
    const closed = kind === 'hollow-square';
    depth = deepCount * long + (closed ? 2 : 1) * deep;
    if (width - 2 * deep < 3 * FT) return null;
    const top = closed ? deep : 0;
    const both = plan.block.chairsBothSides;
    const insideWidth = width - 2 * deep;
    const seat = 2 * (reach + chairDepth(plan) / 2);
    if (both && (insideWidth < seat + 2 * FT || (closed && deepCount * long < seat + 2 * FT))) return null;
    for (let i = 0; i < acrossCount; i++) {
      const u = (i - (acrossCount - 1) / 2) * long;
      tables.push({ u, v: depth - deep / 2, turn: 0, width: long, depth: deep });
      run(tables.length - 1, each, long, deep / 2, 0, 1, 0);
      if (both) run(tables.length - 1, each, long, deep / 2, 0, -1, 3);
      if (closed) {
        tables.push({ u, v: deep / 2, turn: 0, width: long, depth: deep });
        run(tables.length - 1, each, long, deep / 2, 0, -1, 2);
        if (both) run(tables.length - 1, each, long, deep / 2, 0, 1, 3);
      }
    }
    for (let j = 0; j < deepCount; j++) {
      for (const side of [-1, 1]) {
        tables.push({ u: side * (width / 2 - deep / 2), v: top + (j + 0.5) * long, turn: Math.PI / 2, width: long, depth: deep });
        run(tables.length - 1, each, long, deep / 2, side, 0, 1);
        if (both) run(tables.length - 1, each, long, deep / 2, -side, 0, 3);
      }
    }
    // Inside a corner the chairs of two sides want the same floor, and a table
    // may be standing on it.
    if (both) {
      const claims = new Claims(2 * FT);
      const solid = tables.map((t) => footprintCorners({ x: t.u, y: t.v }, t.width, t.depth, t.turn));
      for (let i = chairs.length - 1; i >= 0; i--) {
        const c = chairs[i]!;
        const corners = footprintCorners({ x: c.u, y: c.v }, c.width || 1, c.depth || 1, c.turn);
        if (solid.some((t) => outlinesOverlap(corners, t)) || !claims.take(c)) chairs.splice(i, 1);
      }
    }
  }

  // Middle of a side first, so what is left out comes off the corners evenly.
  chairs.sort((a, b) => a.keep - b.keep || Math.abs(a.u) - Math.abs(b.u) || a.v - b.v);
  const pieces = [...tables, ...chairs];
  if (turned) for (const p of pieces) [p.u, p.v, p.turn] = [-p.v, p.u, p.turn + Math.PI / 2];
  const box = boxOf(pieces.flatMap((p) => footprintCorners({ x: p.u, y: p.v }, p.width, p.depth, p.turn)));
  const midU = (box.minU + box.maxU) / 2;
  for (const p of pieces) {
    p.u -= midU;
    p.v -= box.minV;
  }
  return { tables, chairs, width: box.maxU - box.minU, depth: box.maxV - box.minV };
}

/**
 * Conference, U and hollow square: one shape in the middle of the floor.
 *
 * Every size the floor could take is tried. With a number to seat, the smallest
 * shape that seats it wins, the squarer the better; without one, the largest.
 */
function solveBlock(plan: SeatingPlan, floor: Floor, acc: Accumulator, target: number | null): void {
  const kind = plan.style as 'conference' | 'u-shape' | 'hollow-square';
  const { long, deep } = longTable(plan);
  const roomWide = floor.half * 2;
  const roomDeep = floor.back - floor.front;
  const most = (span: number, each: number) => Math.min(60, Math.max(0, Math.floor(span / each)));
  const wanted = plan.block.tablesAcross;
  const options: BlockShape[] = [];
  const consider = (a: number, d: number, turned = false) => {
    const shape = blockShape(plan, acc, kind, a, d, turned);
    if (shape && shape.width <= roomWide + SLACK && shape.depth <= roomDeep + SLACK) options.push(shape);
  };
  if (kind === 'conference') {
    // Two narrow tables side by side make a table people can work across.
    const usual = wanted || Math.max(1, Math.round((4 * FT) / Math.max(deep, 1)));
    for (const turned of [false, true]) {
      const deepest = most(turned ? roomWide : roomDeep, long);
      for (let d = 1; d <= deepest; d++) consider(usual, d, turned);
    }
  } else {
    for (let a = wanted || 1; a <= (wanted || most(roomWide, long)); a++) {
      for (let d = 1; d <= most(roomDeep, long); d++) consider(a, d);
    }
  }

  const enough = target == null ? [] : options.filter((o) => o.chairs.length >= target);
  const long2 = (o: BlockShape) => Math.max(o.width, o.depth) / Math.min(o.width, o.depth);
  // Along the room is how a table is set; across it only when it has to be.
  const order = enough.length
    ? enough.sort((a, b) => a.chairs.length - b.chairs.length || (kind === 'conference' ? 0 : long2(a) - long2(b)))
    : options.sort((a, b) => b.chairs.length - a.chairs.length || long2(a) - long2(b));

  for (const shape of order) {
    const spare = roomDeep - shape.depth;
    // The middle of the floor first, then forward and back of it, for a column
    // or a piece of gear in the way.
    for (const share of [0.5, 0.25, 0.75, 0, 1]) {
      const dv = floor.front + spare * share;
      const move = <T extends Piece>(p: T): T => ({ ...p, v: p.v + dv });
      const tables = shape.tables.map(move);
      const chairs = shape.chairs.map(move);
      if (![...tables, ...chairs].every((p) => floor.fits(p))) continue;
      const kept = target == null ? chairs : chairs.slice(0, target);
      tables.forEach((table, t) => {
        acc.units.push({ row: 0, section: 0, u: table.u, v: table.v, table, chairs: kept.filter((c) => c.table === t) });
      });
      return;
    }
    acc.dropped++;
  }
}

/** One line of chairs round the floor, backs to the walls, looking in. */
function solvePerimeter(plan: SeatingPlan, floor: Floor, acc: Accumulator): void {
  const depth = chairDepth(plan) || 18 * UNITS_PER_INCH;
  const { half, front, back } = floor;
  const put = (row: number, u: number, v: number, turn: number) => {
    const chair = chairAt(plan, u, v, turn);
    if (floor.fits(chair)) acc.units.push({ row, section: 0, u, v, chairs: [chair] });
    else acc.dropped++;
  };
  const line = (span: number) => {
    const n = Math.max(0, Math.floor((span - chairWidth(plan) + SLACK) / plan.seatSpacing) + 1);
    return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * plan.seatSpacing);
  };
  // Knees need floor in the corners.
  const corner = depth + 18 * UNITS_PER_INCH;
  for (const u of line(2 * half)) put(0, u, back - depth / 2, 0);
  for (const v of line(back - front - 2 * corner)) {
    const at = (front + back) / 2 + v;
    put(1, -(half - depth / 2), at, Math.PI / 2);
    put(1, half - depth / 2, at, -Math.PI / 2);
  }
  // The side with its back to the stage is the first to go.
  for (const u of line(2 * half)) put(2, u, front + depth / 2, Math.PI);
}

function feetInches(units: number): string {
  const inches = Math.ceil(units / UNITS_PER_INCH);
  return `${Math.floor(inches / 12)}'${inches % 12 ? ` ${inches % 12}"` : ''}`;
}

/**
 * Keeps as many units as the target asks for, nearest the stage first. The last
 * row is filled from the middle out, and a table that is only part needed is
 * set for the people at it rather than left with a gap.
 */
function takeSeats(units: Unit[], target: number): Unit[] {
  const out: Unit[] = [];
  let left = target;
  const rows = [...new Set(units.map((u) => u.row))].sort((a, b) => a - b);
  for (const row of rows) {
    const inRow = units.filter((u) => u.row === row).sort((a, b) => Math.abs(a.u) - Math.abs(b.u) || a.u - b.u);
    for (const unit of inRow) {
      if (left <= 0) return out;
      if (unit.chairs.length <= left) out.push(unit);
      else out.push({ ...unit, chairs: unit.reseat ? unit.reseat(left) : unit.chairs.slice(0, left) });
      left -= unit.chairs.length;
    }
  }
  return out;
}

/**
 * Works out where every seat goes.
 *
 * Pure: the same plan and room always give the same answer, which is what makes
 * regeneration safe and lets capacity be answered without drawing anything.
 */
export function solveSeating(plan: SeatingPlan, room: RoomModel): SeatingSolution {
  const acc: Accumulator = { units: [], dropped: 0, notes: new Set() };
  if (plan.seatSpacing <= 0 || plan.rowSpacing <= 0) {
    return { seats: [], tables: [], rowCount: 0, dropped: 0, notes: ['Spacing must be more than zero.'] };
  }

  const inRows = plan.style === 'theatre' || plan.style === 'theatre-curved' || plan.style === 'chevron';
  const leastSeat = inRows || plan.style === 'perimeter' ? chairWidth(plan) : 0;
  const leastRow = inRows ? chairDepth(plan) : plan.style === 'schoolroom' ? chairDepth(plan) + longTable(plan).deep : 0;
  if (leastSeat > plan.seatSpacing || leastRow > plan.rowSpacing) {
    const adjusted: string[] = [];
    if (leastSeat > plan.seatSpacing) adjusted.push(`Chairs are ${feetInches(leastSeat)} center to center`);
    if (leastRow > plan.rowSpacing) adjusted.push(`rows are ${feetInches(leastRow)} center to center`);
    plan = { ...plan, seatSpacing: Math.max(plan.seatSpacing, leastSeat), rowSpacing: Math.max(plan.rowSpacing, leastRow) };
    const said = adjusted.join(' and ');
    acc.notes.add(`${said[0]!.toUpperCase()}${said.slice(1)}, increased to prevent this furniture from overlapping.`);
  }
  if (room.walls.length < 3) {
    acc.notes.add('This room has no outline, so seats were not trimmed to it.');
  }

  const asked = plan.maxSeats && plan.maxSeats > 0 ? Math.floor(plan.maxSeats) : null;
  const target = asked == null ? null : Math.min(asked, MAX_SEATS);
  const floor = new Floor(plan, room);

  switch (plan.style) {
    case 'theatre':
    case 'chevron':
      solveRows(plan, floor, acc, chairPlace(plan));
      break;
    case 'schoolroom':
      solveRows(plan, floor, acc, classroomPlace(plan, acc));
      break;
    case 'theatre-curved':
      solveCurvedRows(plan, floor, acc);
      break;
    case 'banquet':
    case 'cabaret':
    case 'crescent':
    case 'reception':
      solveTables(plan, floor, acc);
      break;
    case 'conference':
    case 'u-shape':
    case 'hollow-square':
      solveBlock(plan, floor, acc, target);
      break;
    case 'perimeter':
      solvePerimeter(plan, floor, acc);
      break;
  }

  let units = acc.units;
  const total = units.reduce((n, unit) => n + unit.chairs.length, 0);
  if (plan.style === 'reception') {
    const each = Math.max(1, plan.seatsPerTable ?? 4);
    if (asked != null) {
      const need = Math.ceil(asked / each);
      if (units.length > need) {
        units = takeSeats(units.map((unit) => ({ ...unit, chairs: [chairAt(plan, unit.u, unit.v, 0)] })), need).map((unit) => ({ ...unit, chairs: [] }));
      } else if (units.length < need) {
        acc.notes.add(`${asked.toLocaleString('en-US')} guests need ${need} tables and only ${units.length} fit.`);
      }
    }
    acc.notes.add(`Standing: about ${(units.length * each).toLocaleString('en-US')} guests at ${each} to a table, no chairs.`);
  } else if (target != null && total > target) {
    units = takeSeats(units, target);
  } else if (total > MAX_SEATS) {
    units = takeSeats(units, MAX_SEATS);
    acc.notes.add(`Stopped at ${MAX_SEATS} seats.`);
  } else if (asked != null && total < asked) {
    acc.notes.add(`You asked for ${asked.toLocaleString('en-US')} seats. ${total.toLocaleString('en-US')} fit with this spacing.`);
  }

  units.sort((a, b) => a.row - b.row || a.section - b.section || a.u - b.u || a.v - b.v);
  const seats: SeatPosition[] = [];
  const tables: TablePosition[] = [];
  const seatInRow = new Map<number, number>();
  // A symbol drawn taller than wide has its long side up the page.
  const upright = (plan.tableDepth ?? 0) > (plan.tableWidth ?? Infinity);
  for (const unit of units) {
    let index: number | undefined;
    if (unit.table) {
      index = tables.length;
      const at = floor.toPlan(unit.table.u, unit.table.v);
      const lying = unit.table.width !== unit.table.depth && upright;
      tables.push({
        index,
        ...at,
        rotation: tidyTurn(floor.toPlanTurn(unit.table.turn) + (lying ? Math.PI / 2 : 0)),
        seats: unit.chairs.length,
        width: lying ? unit.table.depth : unit.table.width,
        length: lying ? unit.table.width : unit.table.depth,
      });
    }
    for (const chair of unit.chairs) {
      const seat = seatInRow.get(unit.row) ?? 0;
      seatInRow.set(unit.row, seat + 1);
      seats.push({
        ...floor.toPlan(chair.u, chair.v),
        rotation: floor.toPlanTurn(chair.turn),
        row: unit.row,
        seat,
        section: unit.section,
        ...(index != null ? { table: index } : {}),
      });
    }
  }

  if (acc.dropped > 0) {
    acc.notes.add(
      `${acc.dropped} position${acc.dropped === 1 ? '' : 's'} fell outside the usable floor and ${
        acc.dropped === 1 ? 'was' : 'were'
      } left out.`,
    );
  }

  return { seats, tables, rowCount: new Set(units.map((u) => u.row)).size, dropped: acc.dropped, notes: [...acc.notes] };
}

/** A table looks the same from either end: turn it by the smaller amount. */
function tidyTurn(turn: number): number {
  let t = turn % Math.PI;
  if (t > Math.PI / 2 + 1e-9) t -= Math.PI;
  if (t <= -Math.PI / 2 + 1e-9) t += Math.PI;
  return Math.abs(t) < 1e-9 ? 0 : t;
}

/**
 * Re-solves a plan while keeping rows somebody has adjusted.
 *
 * The locked rows come from the previous solution untouched; everything else is
 * generated afresh. Without this, one hand adjustment means never regenerating
 * again, which is how a parametric layout quietly stops being parametric.
 */
export function resolveSeating(
  plan: SeatingPlan,
  room: RoomModel,
  previous?: SeatingSolution,
): SeatingSolution {
  const fresh = solveSeating(plan, room);
  if (!previous || !plan.lockedRows.length) return fresh;

  const locked = new Set(plan.lockedRows);
  const kept = previous.seats.filter((s) => locked.has(s.row));
  const regenerated = fresh.seats.filter((s) => !locked.has(s.row));

  return {
    ...fresh,
    seats: [...kept, ...regenerated].sort((a, b) => a.row - b.row || a.seat - b.seat),
    notes: [
      ...fresh.notes,
      `${plan.lockedRows.length} locked row${plan.lockedRows.length === 1 ? '' : 's'} kept as ${
        plan.lockedRows.length === 1 ? 'it was' : 'they were'
      }.`,
    ],
  };
}

/** Seats a plan yields, without drawing anything. */
export function seatingCapacity(plan: SeatingPlan, room: RoomModel): number {
  return solveSeating(plan, room).seats.length;
}

/**
 * Solves, searching for the arrangement that seats the most.
 *
 * Only the choices that are a matter of taste are varied — which wall the room
 * faces, and whether alternate rows are offset. The spacings and clearances the
 * user entered are left exactly as entered: an "optimum" that quietly narrowed
 * an aisle would be trading a fire route for a seat count.
 */
export function solveOptimum(plan: SeatingPlan, room: RoomModel): SeatingSolution {
  if (!plan.optimum) return solveSeating(plan, room);

  // With a stage on the floor the room already faces something: turning the
  // chairs to another wall would buy seats that look away from the show.
  const orientations: Orientation[] = plan.showLine ? ['focus'] : ['focus', 'short-wall', 'long-wall'];
  let best: { solution: SeatingSolution; plan: SeatingPlan } | null = null;

  for (const orientation of orientations) {
    for (const stagger of [true, false]) {
      const candidate = { ...plan, orientation, stagger };
      const solution = solveSeating(candidate, room);
      const count = solution.seats.length;
      if (!best || count > best.solution.seats.length) best = { solution, plan: candidate };
    }
  }

  const chosen = best!;
  return {
    ...chosen.solution,
    notes: [
      ...chosen.solution.notes,
      `Best of ${orientations.length * 2} arrangements: facing the ${
        chosen.plan.orientation === 'focus' ? 'stage' : chosen.plan.orientation.replace('-', ' ')
      }, ${chosen.plan.stagger ? 'staggered' : 'square'}.`,
    ],
  };
}

/**
 * Tries every layout against a room and reports what each holds.
 *
 * The question a salesperson is actually asking — "what can we do in here?" —
 * answered from the real boundary rather than from a square-foot rule of thumb.
 */
export function compareLayouts(room: RoomModel, focus: Point): Array<{ style: SeatingStyle; seats: number; tables: number }> {
  const styles = Object.keys(STYLE_DEFAULTS) as SeatingStyle[];
  return styles
    .map((style) => {
      const solution = solveSeating(createSeatingPlan(style, focus), room);
      return { style, seats: solution.seats.length, tables: solution.tables.length };
    })
    .sort((a, b) => b.seats - a.seats);
}
