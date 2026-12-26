/**
 * Which room and starting layout suit a headcount?
 *
 * A bundled layout at the size it was drawn for, when one seats about that
 * many people the way they asked for. Fitting a layout to another room only
 * stretches the spacing, never the seat count, so when none is close the seats
 * are worked out instead: a room that holds the number, and that many seats.
 * Before, 200 for theater got a banquet for 120 and 500 for a banquet got an
 * arena with 664 theater chairs.
 */

import { UNITS_PER_FOOT, UNITS_PER_INCH } from './rv.js';
import { rectangularRoom, roomBounds, type RoomModel } from './room.js';
import { createSeatingPlan, seatingCapacity, type SeatingPlan } from './seating-plan.js';
import type { LayoutType } from './show-brief.js';

export type QuickStartStyle = 'theatre' | 'schoolroom' | 'banquet';

export interface QuickStartSuggestion {
  /** Room size in feet. */
  width: number;
  depth: number;
  ceilingFt: number;
  /** The bundled layout to apply. */
  kitId?: string;
  /** Or seats to work out, when no bundled layout is close. */
  fill?: { style: QuickStartStyle; seats: number };
  label: string;
  /** Chairs the layout places. */
  seats: number;
  /** What the seats are: "theater seats", "seats at rounds". */
  kind: string;
}

type Bundled = QuickStartSuggestion & { kitId: string; for: LayoutType[] };

export const QUICK_START_SIZES: readonly Bundled[] = [
  { width: 30, depth: 18, ceilingFt: 10, kitId: 'bundled:boardroom-20', label: 'Boardroom', seats: 20, kind: 'seats round one table', for: [] },
  { width: 60, depth: 56, ceilingFt: 14, kitId: 'bundled:classroom-96', label: 'Classroom', seats: 96, kind: 'classroom seats', for: ['classroom'] },
  { width: 60, depth: 40, ceilingFt: 18, kitId: 'bundled:banquet-120', label: 'Ballroom', seats: 120, kind: 'seats at rounds', for: ['banquet'] },
  { width: 90, depth: 70, ceilingFt: 20, kitId: 'bundled:general-session-300', label: 'General session', seats: 300, kind: 'theater seats', for: ['theatre', 'general-session'] },
  { width: 200, depth: 120, ceilingFt: 40, kitId: 'bundled:arena-floor', label: 'Concert floor', seats: 664, kind: 'theater seats', for: ['theatre', 'general-session'] },
  { width: 245, depth: 131, ceilingFt: 30, kitId: 'bundled:card-party', label: 'Large house', seats: 2234, kind: 'theater seats', for: ['theatre', 'general-session'] },
];

/** The most seats one layout can hold (see MAX_SEATS in the solver). */
const MOST = 5000;

const F = UNITS_PER_FOOT;

/** Round 60s of 8, or three to a 6 ft classroom table: what the seating panel starts with. */
export function quickStartPlan(style: QuickStartStyle, widthFt: number): SeatingPlan {
  const plan = createSeatingPlan(style, { x: (widthFt * F) / 2, y: -6 * F });
  const table = style === 'banquet' ? [60, 60] : [72, 18];
  Object.assign(plan, {
    chairWidth: 20.5 * UNITS_PER_INCH,
    chairDepth: 23.5 * UNITS_PER_INCH,
    tableWidth: table[0]! * UNITS_PER_INCH,
    tableDepth: table[1]! * UNITS_PER_INCH,
    tableDiameter: table[0]! * UNITS_PER_INCH,
    tableShape: style === 'banquet' ? 'round' : 'long',
    seatsPerTable: style === 'banquet' ? 8 : 3,
    stagger: style === 'theatre',
  });
  plan.clearances = { ...plan.clearances, front: 8 * F, side: 4 * F, rear: 4 * F, centreAisle: 5 * F, perimeter: 0 };
  return plan;
}

/** The smallest room, about 4 wide to 3 deep, that holds this many. */
export function roomForSeats(style: QuickStartStyle, seats: number): { width: number; depth: number } {
  const wanted = Math.min(MOST, seats);
  let depth = Math.max(20, Math.floor(Math.sqrt((wanted * 6) / 1.35) / 5) * 5);
  for (; depth < 600; depth += 5) {
    const width = Math.ceil((depth * 1.35) / 5) * 5;
    if (seatingCapacity(quickStartPlan(style, width), rectangularRoom(width * F, depth * F)) >= wanted) return { width, depth };
  }
  return { width: Math.ceil((depth * 1.35) / 5) * 5, depth };
}

const KIND: Record<QuickStartStyle, string> = { theatre: 'theater seats', schoolroom: 'classroom seats', banquet: 'seats at rounds' };
const near = (size: Bundled, n: number) => size.seats >= n && size.seats <= Math.max(20, n * 1.6);
const seatedLayout = (layout?: LayoutType) => (layout && layout !== 'trade-show' && layout !== 'custom' ? layout : null);
const styleOf = (wanted: LayoutType | null): QuickStartStyle =>
  wanted === 'banquet' ? 'banquet' : wanted === 'classroom' ? 'schoolroom' : 'theatre';

/** Map a guest target, and how they will sit when that is known, to a room and what goes in it. */
export function suggestQuickStartForGuests(guests: number, layout?: LayoutType): QuickStartSuggestion {
  const n = Math.max(1, Math.floor(Number.isFinite(guests) ? guests : 1));
  const wanted = seatedLayout(layout);
  const fit = QUICK_START_SIZES.find((size) => near(size, n) && (!wanted || size.for.includes(wanted)));
  if (fit) return fit;
  const style = styleOf(wanted);
  const seats = Math.min(MOST, n);
  const name = { theatre: 'Theater', schoolroom: 'Classroom', banquet: 'Banquet' }[style];
  const room = roomForSeats(style, seats);
  return {
    ...room,
    ceilingFt: seats <= 100 ? 12 : seats <= 400 ? 18 : 25,
    fill: { style, seats },
    label: `${name} for ${seats.toLocaleString('en-US')}`,
    seats,
    kind: KIND[style],
  };
}

/**
 * What goes in a common room somebody picked themselves, once they have also
 * said how people will sit. Its own bundled layout when that is the kind they
 * asked for, about as big; otherwise the seats are worked out for the room.
 * Null leaves the room's own layout alone.
 */
export function seatsForPickedRoom(
  kitId: string,
  room: RoomModel,
  guests: number,
  layout?: LayoutType,
): { style: QuickStartStyle; seats: number; short: boolean; kind: string } | null {
  const wanted = seatedLayout(layout);
  const size = QUICK_START_SIZES.find((one) => one.kitId === kitId);
  if (!wanted || !size) return null;
  const n = guests > 0 ? Math.min(MOST, Math.floor(guests)) : size.seats;
  if (size.for.includes(wanted) && (guests > 0 ? near(size, n) : true)) return null;
  const style = styleOf(wanted);
  const box = roomBounds(room);
  if (!box) return null;
  const plan = quickStartPlan(style, (box.maxX - box.minX) / F);
  plan.focus = { x: (box.minX + box.maxX) / 2, y: box.minY - 6 * F };
  const holds = seatingCapacity(plan, room);
  return { style, seats: Math.min(n, holds), short: holds < n, kind: KIND[style] };
}
