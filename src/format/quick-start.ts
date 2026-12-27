/**
 * Which room and ready-made layout suit a headcount?
 *
 * Each step is a bundled layout at the size it was drawn for, and holds
 * exactly as many people as that layout seats. Fitting a layout to another
 * room only stretches the spacing, never the seat count, so sizing the room by
 * a rule of thumb gave 300 people an arena with 664 chairs.
 */

export interface QuickStartSuggestion {
  /** Room size in feet. */
  width: number;
  depth: number;
  ceilingFt: number;
  kitId: string;
  label: string;
  /** Chairs the layout places. */
  seats: number;
}

export const QUICK_START_SIZES: readonly QuickStartSuggestion[] = [
  { width: 20, depth: 16, ceilingFt: 10, kitId: 'bundled:boardroom-20', label: 'Boardroom', seats: 18 },
  { width: 60, depth: 56, ceilingFt: 14, kitId: 'bundled:classroom-96', label: 'Classroom', seats: 96 },
  { width: 60, depth: 40, ceilingFt: 18, kitId: 'bundled:banquet-120', label: 'Ballroom', seats: 120 },
  { width: 90, depth: 70, ceilingFt: 20, kitId: 'bundled:general-session-300', label: 'General session', seats: 300 },
  { width: 200, depth: 120, ceilingFt: 40, kitId: 'bundled:arena-floor', label: 'Concert floor', seats: 664 },
  { width: 245, depth: 131, ceilingFt: 30, kitId: 'bundled:lantern-party', label: 'Large house', seats: 2234 },
];

/** Map a guest target to a room and the ready-made layout that fills it. */
export function suggestQuickStartForGuests(guests: number): QuickStartSuggestion {
  const n = Math.max(1, Math.floor(Number.isFinite(guests) ? guests : 1));
  const fit = QUICK_START_SIZES.find((size) => size.seats >= n);
  if (fit) return fit;
  // Past the largest layout, keep its floor area per person so there is room
  // to add the seats it does not have.
  const largest = QUICK_START_SIZES[QUICK_START_SIZES.length - 1]!;
  const scale = Math.sqrt(n / largest.seats);
  const round = (feet: number): number => Math.ceil((feet * scale) / 5) * 5;
  return { ...largest, width: round(largest.width), depth: round(largest.depth) };
}
