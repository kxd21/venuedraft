/**
 * How a piece of gear is held up: standing on the floor (a stack, a stand, a
 * tripod, a Genie lift, a tower) or flown (hung from truss, a bumper or a
 * motor). A crew thinks of a ground-stacked Kiva and a flown Kiva as two
 * different jobs, with different hardware and different people, so the
 * inventory and the Gear tab keep them apart.
 *
 * The name decides, because the name is what reaches the plan: the elevation
 * and 3D views read the same words to draw a stack on the floor or a hang at
 * trim. Where the name says nothing, each kind of gear has the usual answer:
 * line arrays fly and other speakers stand on the floor; fast-folds and
 * tripod screens, displays on stands, cameras, uplights, light trees,
 * pipe-and-drape, lifts and towers stand on the floor; truss flies. Gear
 * that is just as often either (moving lights, lekos, projectors) is left
 * unsaid until its name says.
 */

import { classify, type Category } from './classify.js';

export type Mounting = 'ground' | 'flown';

export const MOUNTING_LABELS: Record<Mounting, string> = {
  ground: 'Ground supported',
  flown: 'Flown',
};

/** Line-array PA (L-Acoustics Kiva, K2, Kara, VTX, LEOPARD…): flown unless the name says otherwise. */
export const LINE_ARRAY = /\bkiva\b|\bkara\b|\bk[123]\b|\bvtx\b|\bleopard\b|\bhdl\b|line\s*array/i;

/** Most boxes one hang can hold. */
export const MAX_LINE_ARRAY_BOXES = 24;

/** Where a line array's name gives its box count: "x 8", "(8)", "8 box". */
function boxCountMatch(name: string): { at: number; text: string; digits: string } | null {
  const m = /(?:\bx\s*|\(|\b)(\d{1,2})\s*(?:\)|\s*-?\s*(?:box|boxes|cab|cabs|elements?|deep)\b)/i.exec(name) ?? /\bx\s*(\d{1,2})\b/i.exec(name);
  return m ? { at: m.index, text: m[0], digits: m[1]! } : null;
}

/**
 * Boxes in one line-array hang, from its name, or null when the name gives
 * none. One placed line array is one hang, so a show that flew 2 hangs of 8
 * Kiva is two items named "... x8" (16 boxes on the pull sheet).
 */
export function lineArrayBoxes(name: string): number | null {
  if (!LINE_ARRAY.test(name)) return null;
  const m = boxCountMatch(name);
  return m ? Math.min(Math.max(Number(m.digits), 1), MAX_LINE_ARRAY_BOXES) : null;
}

/** The name with its box count set to `boxes` ("Kiva array x4" → "Kiva array x8"); a name with none gets " x8". */
export function withLineArrayBoxes(name: string, boxes: number): string {
  const n = Math.min(Math.max(Math.round(boxes), 1), MAX_LINE_ARRAY_BOXES);
  const m = boxCountMatch(name);
  if (!m) return `${name.trim()} x${n}`;
  const at = m.at + m.text.indexOf(m.digits);
  return name.slice(0, at) + n + name.slice(at + m.digits.length);
}

/** The name without its box count, so "Kiva array x8" finds the "Kiva array x4" shape and one box's specs. */
export function lineArrayFamily(name: string): string {
  const m = LINE_ARRAY.test(name) ? boxCountMatch(name) : null;
  if (!m) return name.trim();
  return (name.slice(0, m.at) + name.slice(m.at + m.text.length)).replace(/\s+/g, ' ').replace(/[\s,–-]+$/, '').trim();
}

/** Words that put gear on the floor. */
const GROUND =
  /\bground[\s-]*(stack(ed)?|support(ed)?)?\b|\bstack(ed)?\b|\bfloor\b|\bon\s+(a\s+)?(stand|sticks?|sub(woofer)?s?|tripod|lift|deck|stage)\b|\btripod\b|\bpole[\s-]*mount(ed)?\b|\bspeaker\s*stand\b|\btotem\b|\bgenie\b|\blift\b|\btower\b|\bbase\b/i;

/** Words that hang it. */
const FLOWN =
  /\bon\s+(the\s+|a\s+)?(truss|pipe|grid|batten)\b|\bkabuki\b|\bwall[\s-]*mount(ed)?\b|\bceiling[\s-]*mount(ed)?\b|\bflown\b|\bfly(ing)?\b|\brigged\b|\bhung\b|\bhang(ing)?\b|\btruss[\s-]*mount(ed)?\b|\bc[\s-]*clamp\b|\bclamp(ed)?\b|\byoke[\s-]*mount(ed)?\b|\bbumper\b|\bfly[\s-]*bar\b|\bmotor\b|\bhoist\b|\bbridle\b|\bpipe[\s-]*mount(ed)?\b/i;

/** Gear for which floor versus flown is a real question. */
const APPLIES = new Set<Category>([
  'screen',
  'flat-panel',
  'camera',
  'drape',
  'drape-upright',
  'speaker',
  'subwoofer',
  'moving-light',
  'ellipsoidal',
  'par-light',
  'light-batten',
  'light-tree',
  'projector',
  'truss',
  'truss-base',
  'lift',
]);

/** The usual answer when the name says nothing. */
const DEFAULT: Partial<Record<Category, Mounting>> = {
  // Fast-folds and tripod screens stand on legs; a flown screen says so.
  screen: 'ground',
  'flat-panel': 'ground',
  camera: 'ground',
  drape: 'ground',
  'drape-upright': 'ground',
  'par-light': 'ground',
  subwoofer: 'ground',
  'light-tree': 'ground',
  'truss-base': 'ground',
  lift: 'ground',
  truss: 'flown',
};

/**
 * Ground supported or flown, or null where the question doesn't apply (a
 * chair) or the name doesn't say and either is usual (a moving light).
 */
export function mountingOf(item: { name: string; category?: Category | string | null }): Mounting | null {
  let category = item.category as Category | undefined | null;
  if (!category || category === 'not-drawn') category = classify(item.name).category;
  // A rigging motor or a bumper is itself flying hardware, whatever it is filed as.
  const name = item.name;
  // Room Viewer files tripod screens and projection stands with no drawing category.
  if ((!category || category === 'not-drawn') && /\btripod\b|\bscreen\b|\bprojection\s+stand\b/i.test(name)) category = 'screen';
  if (!category || !APPLIES.has(category)) {
    if (/\b(chain\s*)?motor\b|\bhoist\b|\bbumper\b|\bfly[\s-]*bar\b/i.test(name)) return 'flown';
    return null;
  }
  // "Ground stack" beats "Kiva": the name said so on purpose.
  if (GROUND.test(name) && !/\bflown\b|\brigged\b|\bhung\b/i.test(name)) return 'ground';
  if (FLOWN.test(name)) return 'flown';
  if (category === 'speaker') return LINE_ARRAY.test(name) ? 'flown' : 'ground';
  return DEFAULT[category] ?? null;
}

/** Sort key: ground first (it goes in first), then flown, then unsaid. */
export function mountingRank(mounting: Mounting | null): number {
  return mounting === 'ground' ? 0 : mounting === 'flown' ? 1 : 2;
}
