/**
 * Where things are in space, what they clash with, and what they rest on.
 *
 * Prince (Dec 2026): an AI should be able to put any object anywhere in space,
 * know what each piece of gear is, its size and weight, what it collides
 * with, and when a piece of gear is not rated to carry what sits on it (a
 * projector on a drape upright, three line-array boxes on one Genie lift).
 *
 * This works on boxes: a plan footprint plus a bottom and top height. It is a
 * planning check that points at problems, never a sign-off. Ratings are
 * conservative typical figures for the KIND of thing, stated with their basis,
 * so the answer always says "check the maker's load chart" for the real one.
 * Weights come from the item's definition when it has one; otherwise a
 * typical weight for its kind, marked estimated. Unknown stays unknown rather
 * than counting as zero.
 *
 * Units are the plan's: logical units (tenths of an inch) and pounds.
 */

import { LED_WALL } from './led.js';
import { hoistRatingLb, isChainHoist, smallGear } from './small-gear.js';
import { neverTogether } from './sets.js';
import type { Category } from '../inventory/classify.js';
import { lineArrayBoxes } from '../inventory/mounting.js';
import { isFlownPipe, pipeLengthFt, pipeRating, pipeValanceFt, pipeWeight } from '../inventory/flown-pipe.js';

const FOOT = 120;
const INCH = 10;

export interface SpatialItem {
  id: number;
  name: string;
  category?: Category;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Underside above the floor. */
  bottom: number;
  /** Top above the floor. */
  top: number;
  /** From the item's definition. */
  weightLb?: number;
  /**
   * The item's own turned rectangle, when it is turned off the axes (a drape
   * wing at 30 degrees). Its axis-aligned box above is much bigger and used to
   * catch gear standing clear of it.
   */
  corners?: Array<{ x: number; y: number }>;
  /** The separate pieces it is drawn as, when they stand apart (steps at both ends of a stage). */
  parts?: Array<{ minX: number; minY: number; maxX: number; maxY: number }>;
  /** Stage sets it is there for; absent when it is always there. */
  sets?: string[];
}

export interface Rating {
  /** Total it may carry, when one figure makes sense for the kind. */
  ratedLb?: number;
  /** Uniform load per square foot (stage decks). */
  perSqFtLb?: number;
  /** Carries nothing but its own kind (drape pipe carries drape). */
  onlyCarries?: Category[];
  /** Not meant to carry gear at all (a chair). */
  notASupport?: boolean;
  basis: string;
}

/**
 * Lift ratings from the makers' spec sheets (checked December 2026).
 * Genie Superlift Advantage capacities are at an 18 in load center; a
 * speaker or truss block hung further out from the forks gets less, so the
 * basis says so. Most specific pattern first.
 */
const LIFTS: Array<{ match: RegExp; ratedLb: number; basis: string }> = [
  { match: /\bsla[-\s]?(5|10)\b/i, ratedLb: 1000, basis: 'Genie Superlift Advantage SLA-5/SLA-10: 1,000 lb at an 18 in load center (Genie spec sheet).' },
  { match: /\bsla[-\s]?15\b/i, ratedLb: 800, basis: 'Genie SLA-15: 800 lb at an 18 in load center, 500 lb at 42 in (Genie spec sheet).' },
  { match: /\bsla[-\s]?20\b/i, ratedLb: 800, basis: 'Genie SLA-20: 800 lb at an 18 in load center, 600 lb at 24 in, 350 lb at 42 in (Genie spec sheet).' },
  { match: /\bsla[-\s]?25\b/i, ratedLb: 650, basis: 'Genie SLA-25: 650 lb at an 18 in load center, 450 lb at 24 in, 250 lb at 42 in (Genie spec sheet).' },
  { match: /\b(st[-\s]?2[45]|super ?tower)\b/i, ratedLb: 650, basis: 'Genie ST-25 Super Tower: 650 lb, lifts to 26 ft 6 in (Genie spec).' },
  { match: /\bsumner\b.*\b2010\b|\b2010\b.*\bsumner\b/i, ratedLb: 1000, basis: 'Sumner 2010: 1,000 lb to 11 ft 7 in (Sumner spec).' },
  { match: /\bsumner\b.*\b20(15|20)\b/i, ratedLb: 800, basis: 'Sumner 2015/2020: 800 lb (Sumner spec).' },
  { match: /\bsumner\b.*\b(2025|2112|2118|2124)\b/i, ratedLb: 650, basis: 'Sumner 2025 and 2100 series: 650 lb (Sumner spec).' },
  { match: /\beventer\s*16\b/i, ratedLb: 500, basis: 'Sumner Eventer 16: 500 lb to 16 ft 11 in (Sumner spec).' },
  { match: /\beventer\s*20\b/i, ratedLb: 800, basis: 'Sumner Eventer 20: 800 lb to 20 ft (Sumner spec).' },
  { match: /\beventer\s*25\b/i, ratedLb: 650, basis: 'Sumner Eventer 25: 650 lb to 25 ft (Sumner spec).' },
  { match: /\bsumner\b/i, ratedLb: 650, basis: 'Sumner material lift, taken as its lowest common rating, 650 lb. Check the model plate (2010: 1,000 lb, 2015/2020: 800 lb).' },
];

const LIFT_GENERIC: Rating = {
  ratedLb: 650,
  basis:
    'Genie lift of unknown model, taken as an SLA-25 / ST-25: 650 lb at an 18 in load center, 450 lb at 24 in (Genie spec). Shorter SLA-5/10 carry 1,000 lb, SLA-15/20 800 lb. Name the model to get its own rating.',
};
const LIFT_SCISSOR: Rating = {
  ratedLb: 500,
  basis: 'Genie GS-1930 class scissor lift: 500 lb on the platform, people included (Genie spec). Check the lift’s plate.',
};

/**
 * Truss: total uniformly distributed load by clear span, from makers' load
 * tables (checked December 2026). Spans in feet, loads in pounds, on top of
 * the truss's own weight. Between rows the lower figure is used.
 */
interface TrussTable {
  label: string;
  match: RegExp;
  rows: Array<[spanFt: number, udlLb: number, centerPointLb: number]>;
  source: string;
}
const TRUSS_TABLES: TrussTable[] = [
  {
    label: '20.5 in box truss',
    match: /\b20(\.5)?\s*("|”|in\b|inch)|\b20\.5\b/i,
    rows: [
      [20, 5741, 2870],
      [30, 3715, 1858],
      [40, 2643, 1322],
      [50, 1911, 957],
    ],
    source: 'James Thomas GP 20.5 x 20.5 load table',
  },
  {
    label: '12 in triangle truss',
    match: /\btriangle\b|\bf[23]3\b/i,
    rows: [
      [6.56, 3300, 1323],
      [13.12, 1456, 915],
      [19.68, 1299, 540],
      [26.24, 987, 452],
      [32.8, 771, 353],
      [39.36, 611, 298],
    ],
    source: 'Global Truss F33 load table',
  },
  {
    label: '12 in box truss',
    match: /.*/,
    rows: [
      [6.56, 5747, 4585],
      [13.12, 3861, 2204],
      [19.68, 2564, 1499],
      [26.24, 2044, 1102],
      [32.8, 1548, 882],
      [39.36, 1326, 705],
    ],
    source: 'Global Truss F34 load table',
  },
];

/** The allowed uniform load for a truss of this name over this clear span. */
export function trussCapacity(name: string, spanFt: number): { udlLb?: number; centerPointLb?: number; basis: string } {
  const table = TRUSS_TABLES.find((t) => t.match.test(name))!;
  const assumed = table.match.source === '.*' && !/\b(12|f34)\b/i.test(name) ? ' (size not in its name, so taken as 12 in box)' : '';
  const last = table.rows[table.rows.length - 1]!;
  if (spanFt > last[0] + 1) {
    return {
      basis: `${table.label}${assumed}: ${spanFt.toFixed(0)} ft is longer than the ${table.source} goes (${last[0]} ft). Add a support or check with the maker.`,
    };
  }
  const row = table.rows.find(([span]) => span >= spanFt - 1) ?? last;
  return {
    udlLb: row[1],
    centerPointLb: row[2],
    basis: `${table.label}${assumed} over a ${spanFt.toFixed(0)} ft span: ${row[1].toLocaleString('en-US')} lb spread evenly, ${row[2].toLocaleString('en-US')} lb at the center (${table.source}, row for ${row[0]} ft). The span is the run's length between supports; hoists or lifts must carry it too.`,
  };
}

/**
 * The fewest evenly spaced picks (hoists or lifts) that keep every bay of a
 * run inside its load table, with a quarter in hand because gear is never
 * spread evenly. Null when no spacing down to 10 ft does.
 */
export function suggestPicks(name: string, spanFt: number, loadLb: number): { picks: number; bayFt: number } | null {
  for (let bays = 1; spanFt / bays >= 10 || bays === 1; bays++) {
    const bayFt = spanFt / bays;
    const rated = trussCapacity(name, bayFt).udlLb;
    if (rated != null && rated >= (loadLb / bays) * 1.25) return { picks: bays + 1, bayFt };
  }
  return null;
}

/** What a kind of thing is rated to carry, by name first, then category. */
export function ratingFor(name: string, category?: Category): Rating | null {
  const n = name.toLowerCase();
  if (category === 'screen' || category === 'flat-panel') return { notASupport: true, basis: 'Not made to carry gear.' };
  if (/scissor|personnel lift|\bgs[-\s]?\d{4}\b|\bawp\b/.test(n)) return LIFT_SCISSOR;
  const lift = LIFTS.find((l) => l.match.test(name));
  if (lift) return { ratedLb: lift.ratedLb, basis: `${lift.basis} Check the lift’s own load chart.` };
  if (category === 'lift' || /genie|superlift|material lift/.test(n)) return LIFT_GENERIC;
  if (/\b(tripod|speaker stand|speaker pole|pole mount|ultimate stand|ts-?80|ts-?100)\b/.test(n)) {
    return { ratedLb: 150, basis: 'Tripod speaker stand, Ultimate Support TS-80B class: 150 lb (maker’s manual). Sandbag it.' };
  }
  if (category === 'riser' || category === 'stairs') {
    return {
      perSqFtLb: 150,
      basis:
        'Portable stage deck: 150 lb per square foot spread evenly, the building-code minimum for portable stages (Wenger StageTek is rated 200). Heavy point loads need spreading.',
    };
  }
  if (isFlownPipe(name)) {
    const r = pipeRating(pipeLengthFt(name) ?? 10);
    return { ratedLb: r.ratedLb, basis: r.basis };
  }
  if (category === 'truss' || category === 'truss-base') {
    return { basis: trussCapacity(name, 10).basis };
  }
  if (category === 'drape' || category === 'drape-upright') {
    return { onlyCarries: ['drape', 'drape-upright'], basis: 'Pipe and drape carries fabric only, never gear.' };
  }
  if (category === 'light-tree') {
    return { ratedLb: 100, basis: 'Light tree with no model named: kept to 100 lb of fixtures. Check the stand’s rating.' };
  }
  if (category === 'table-rect' || category === 'table-round' || category === 'desk') {
    return { ratedLb: 150, basis: 'Folding banquet table: keep gear to about 150 lb as a planning figure. Heavy gear goes on a deck.' };
  }
  if (category === 'chair' || category === 'podium' || category === 'door') {
    return { notASupport: true, basis: 'Not made to carry gear.' };
  }
  return null;
}

/** A typical weight for a kind of thing, when its definition has none. */
export function typicalWeightLb(item: Pick<SpatialItem, 'name' | 'category' | 'minX' | 'maxX' | 'minY' | 'maxY'>): number | undefined {
  const n = item.name.toLowerCase();
  const lengthFt = Math.max(item.maxX - item.minX, item.maxY - item.minY) / FOOT;
  switch (item.category) {
    case 'projector':
      return /\b(20k|30k|31k|udx|e2|large venue)\b/.test(n) ? 220 : 60;
    case 'screen':
      return 60;
    case 'flat-panel':
      return 60;
    case 'camera':
      return 25;
    case 'moving-light':
      return 70;
    case 'par-light':
      return 15;
    case 'ellipsoidal':
      return 20;
    case 'light-batten':
      return 30;
    case 'speaker': {
      // Published box weights for common line arrays, times the boxes a
      // named hang holds ("Kiva x8"); other speakers about 60 lb.
      const boxes = lineArrayBoxes(item.name) ?? 1;
      if (/\bkiva\b/.test(n)) return 31 * boxes;
      if (/\bk1\b/.test(n)) return 234 * boxes;
      if (/\bk2\b/.test(n)) return 123 * boxes;
      if (/\bk3\b/.test(n)) return 95 * boxes;
      if (/\bleopard\b/.test(n)) return 79 * boxes;
      if (/\blyon\b/.test(n)) return 150;
      return 60;
    }
    case 'subwoofer':
      return 130;
    case 'mixer':
    case 'lighting-console':
      return 50;
    case 'podium':
      return 80;
    case 'truss':
      // Box truss runs 4-9 lb a foot; publishedWeightLb knows the common sizes.
      return Math.round(lengthFt * 6);
    case 'person':
      return 180;
    case 'chair':
      return 10;
    case 'table-rect':
    case 'table-round':
      return 40;
    case 'ladder':
      return 40;
    default:
      return undefined;
  }
}

export interface Weighed {
  weightLb?: number;
  estimated: boolean;
}

/** Truss weight a foot, from makers' sheets. */
const TRUSS_LB_PER_FT: Array<[RegExp, number]> = [
  // James Thomas GP 20.5 box: 88 lb per 10 ft section.
  [/\b20(\.5)?\s*("|in|inch)?\s*(x\s*20(\.5)?\s*("|in)?\s*)?(box\s*|circle\s*)?truss|\bgp\s*20/i, 8.8],
  // Global Truss F34 (12 in box): 12.5 kg per 2 m section.
  [/\bf34\b|\b12\s*("|in|inch)?\s*(box\s*|circle\s*)?truss/i, 4.2],
];

/**
 * Da-Lite Fast-Fold Deluxe 16:9 kits (screen, frame, legs, case) by picture
 * height in inches, from Da-Lite's spec sheet shipping weights.
 */
const FASTFOLD_16_9: Array<[number, number]> = [
  [52, 63],
  [58, 71],
  [65, 75],
  [79, 90],
  [92, 94],
  // Heavy Duty Fast-Fold Deluxe (9' x 16' and up), Da-Lite spec sheet.
  [108, 178],
  [126, 195],
  [135, 212],
  [144, 240],
  [162, 261],
];

const feetInches = (text: string): number | undefined => {
  const m = /(\d+)'\s*(?:(\d+)")?/.exec(text);
  return m ? Number(m[1]) * 12 + Number(m[2] ?? 0) : undefined;
};

/**
 * Weights published by the maker, for gear whose library row has none.
 * Returns undefined when the name is not one we have a sheet for.
 */
export function publishedWeightLb(
  item: Pick<SpatialItem, 'name' | 'category' | 'minX' | 'maxX' | 'minY' | 'maxY'>,
): number | undefined {
  const n = item.name;
  const lower = n.toLowerCase();
  // Global Truss Base Plate 3.3S (36 in steel): 96 lb. A tower or tree is its truss plus that plate.
  if (/\b36\s*("|in|inch)\s*(truss\s*)?base(\s*plate)?\b/i.test(n)) {
    if (/\btower\b/i.test(n) && /\b20(\.5)?\s*("|in)/i.test(n)) return Math.round(8 * 8.8 + 96); // 8 ft of 20.5 in box
    if (!/truss\b.*\b(tower|tree)\b/i.test(n)) return 96;
  }
  const tree = /\b12\s*("|in)\s*box\s*truss\s*light\s*tree\s*(\d+)'/i.exec(n);
  if (tree) return Math.round(Number(tree[2]) * 4.2 + 96);
  // Corner blocks: Global Truss F34 corner box 5.6 kg; DuraTruss GP 20.5 6-way block 35 lb.
  if (/truss/.test(lower) && /\b(corner|block)\b/.test(lower) && !/\b(base|tower|tree|lift)\b/.test(lower)) {
    if (/\b20(\.5)?\s*("|in|inch)/i.test(n) || /\bgp\s*20/i.test(n)) return 35;
    if (/\bf34\b|\b12\s*("|in|inch)/i.test(n)) return 12.3;
    return undefined;
  }
  // Velour drape: 16 oz per linear yard on 54 in goods, so 1 lb per 13.5 sq ft, hung flat.
  if (/velour/i.test(n)) {
    const size = /(\d+)'\s*(?:(\d+)")?\s*H\s*x\s*(\d+)'\s*(?:(\d+)")?\s*W/i.exec(n);
    if (size) {
      const h = Number(size[1]) + Number(size[2] ?? 0) / 12;
      const w = Number(size[3]) + Number(size[4] ?? 0) / 12;
      return Math.round(((h * w) / 13.5) * 10) / 10;
    }
  }
  if (/truss/.test(lower) && !/\b(corner|block|base|tower|tree|plate|lift)\b/.test(lower)) {
    const rate = TRUSS_LB_PER_FT.find(([re]) => re.test(n))?.[1];
    if (!rate) return undefined;
    const circle = /(\d+(?:\.\d+)?)\s*ft\s+(full circle|half circle|quarter arc)/i.exec(n);
    if (circle) {
      const share = /full/i.test(circle[2]) ? 1 : /half/i.test(circle[2]) ? 0.5 : 0.25;
      return Math.round(Math.PI * Number(circle[1]) * share * rate);
    }
    const named = /(\d+(?:\.\d+)?)\s*(?:ft|')(?![\w"])/i.exec(n.replace(/^.*?truss/i, ''));
    const lengthFt = named ? Number(named[1]) : Math.max(item.maxX - item.minX, item.maxY - item.minY) / FOOT;
    return lengthFt > 0 ? Math.round(lengthFt * rate) : undefined;
  }
  if (/fast\s*-?fold/i.test(n) && /16:9/.test(n)) {
    const height = feetInches(n.replace(/^.*16:9/, ''));
    if (height == null) return undefined;
    const row = FASTFOLD_16_9.find(([h]) => Math.abs(h - height) <= 2);
    return row?.[1];
  }
  // Chauvet Freedom Flex H4 IP battery uplight: 8.8 lb (Chauvet spec).
  if (/freedom\s*flex\s*h4/i.test(n)) return 8.8;
  return undefined;
}

/** A flown pipe's length: its plan length, else the name's. */
function pipeLengthOf(item: Pick<SpatialItem, 'name' | 'minX' | 'maxX' | 'minY' | 'maxY'>): number {
  const drawn = Math.max(item.maxX - item.minX, item.maxY - item.minY) / FOOT;
  return drawn > 0.5 ? drawn : pipeLengthFt(item.name) ?? 10;
}

export function weightOf(item: SpatialItem): Weighed {
  if (item.weightLb != null && item.weightLb > 0) return { weightLb: item.weightLb, estimated: false };
  // Schedule 40 pipe from published tables; the valance on it is estimated.
  if (isFlownPipe(item.name)) {
    const w = pipeWeight(pipeLengthOf(item), pipeValanceFt(item.name) ?? 0);
    return { weightLb: w.totalLb, estimated: w.estimated };
  }
  const published = publishedWeightLb(item);
  if (published != null) return { weightLb: published, estimated: false };
  const typical = typicalWeightLb(item);
  return typical == null ? { estimated: false } : { weightLb: typical, estimated: true };
}

function footprintOverlap(a: SpatialItem, b: SpatialItem): number {
  // Only what is drawn takes up floor, not the gap between the pieces.
  if (a.parts) return a.parts.reduce((sum, part) => sum + footprintOverlap({ ...a, ...part, parts: undefined, corners: undefined }, b), 0);
  if (b.parts) return footprintOverlap(b, a);
  // Shrink by half an inch so items that only touch do not count.
  const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) - INCH / 2;
  const h = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) - INCH / 2;
  if (!(w > 0 && h > 0)) return 0;
  if (!a.corners && !b.corners) return w * h;
  // A turned item: overlap of the real rectangles, less the same touching margin.
  const area = convexIntersectionArea(outlineOf(a), outlineOf(b));
  return area > INCH * INCH ? area : 0;
}

function outlineOf(item: SpatialItem): Array<{ x: number; y: number }> {
  return (
    item.corners ?? [
      { x: item.minX, y: item.minY },
      { x: item.maxX, y: item.minY },
      { x: item.maxX, y: item.maxY },
      { x: item.minX, y: item.maxY },
    ]
  );
}

/** Area shared by two convex polygons (Sutherland-Hodgman clip, then shoelace). */
export function convexIntersectionArea(subject: Array<{ x: number; y: number }>, clip: Array<{ x: number; y: number }>): number {
  const signed = (poly: Array<{ x: number; y: number }>) =>
    poly.reduce((sum, p, i) => {
      const q = poly[(i + 1) % poly.length]!;
      return sum + p.x * q.y - q.x * p.y;
    }, 0) / 2;
  // Clip against a counter-clockwise outline.
  const ccw = signed(clip) < 0 ? [...clip].reverse() : clip;
  let out = subject;
  for (let i = 0; i < ccw.length && out.length; i++) {
    const a = ccw[i]!;
    const b = ccw[(i + 1) % ccw.length]!;
    const inside = (p: { x: number; y: number }) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
    const cross = (p: { x: number; y: number }, q: { x: number; y: number }) => {
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const ex = b.x - a.x;
      const ey = b.y - a.y;
      const t = (ex * (a.y - p.y) - ey * (a.x - p.x)) / (ex * dy - ey * dx);
      return { x: p.x + t * dx, y: p.y + t * dy };
    };
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!;
      const q = input[(j + 1) % input.length]!;
      if (inside(q)) {
        if (!inside(p)) out.push(cross(p, q));
        out.push(q);
      } else if (inside(p)) out.push(cross(p, q));
    }
  }
  return out.length >= 3 ? Math.abs(signed(out)) : 0;
}

/** Front/side/rear drawings of an object are not the object in the room. */
const ELEVATION_SYMBOL = /\((sv|fv|rv)\)\s*$/i;

/**
 * The kind of thing, for ratings and weights. Library rows file some gear as
 * "not drawn" (Room Viewer's own stages and projectors), so the name decides
 * where the classifier could not.
 */
export function kindOf(name: string, category?: Category): Category | undefined {
  if (category && category !== 'not-drawn') return category;
  const n = name.toLowerCase();
  // Room Viewer's "Tripod 6'x6'" is a tripod screen, not a stand.
  if (/\btripod\s+\d+'\s*x\s*\d+'/.test(n)) return 'screen';
  if (/\b(stage|deck|riser|platform)\b/.test(n)) return 'riser';
  if (/\b(projector|overhead|lcd panel|35 ?mm)\b/.test(n)) return 'projector';
  if (/\b(speaker|kiva|line array|sub)\b/.test(n)) return 'speaker';
  if (/\b(screen|fastfold)\b/.test(n)) return 'screen';
  if (/\b(truss)\b/.test(n)) return 'truss';
  // Room Viewer's stock chair is named by its footprint: `Standard 18"x18"`.
  if (/^\s*(standard\s+)?\d+\s*["”]?\s*x\s*\d+\s*["”]\s*(-\s*no detail)?\s*$/.test(n)) return 'chair';
  return category;
}

/** Floor covering: carpet, dance floor vinyl, turf. */
const CARPET = /\b(carpet|rug|runner|marley|turf)\b(?!\s*kicker)/i;

/** Pairs that share space on purpose. */
function sharesSpaceOnPurpose(a: SpatialItem, b: SpatialItem): boolean {
  const pair = new Set([a.category, b.category]);
  const both = (x: Category, y: Category) => pair.has(x) && pair.has(y);
  if (pair.size === 1 && (a.category === 'riser' || a.category === 'drape' || a.category === 'truss')) return true;
  // Banquet chairs tuck into each other's footprint round a table.
  if (pair.size === 1 && a.category === 'chair') return true;
  // Boxes of one model stacked or hung together are a line array, not a clash.
  if (pair.size === 1 && (a.category === 'speaker' || a.category === 'subwoofer') && a.name === b.name) return true;
  // A top on its pole stands in the sub it is named for.
  if (both('speaker', 'subwoofer') && /\b(sub pole|on sub|pole ?mount(ed)?|on pole)\b/i.test(`${a.name} ${b.name}`)) return true;
  // LED walls butt into each other: a curved wing's columns, and a wing
  // meeting a flat wall, are one band of tiles.
  if (LED_WALL.test(a.name) && LED_WALL.test(b.name)) return true;
  // Carpet lies flat under everything that stands on it.
  if (CARPET.test(a.name) || CARPET.test(b.name)) return true;
  // A stanchion rope hooks onto the posts at its ends.
  if (new Set([smallGear(a.name), smallGear(b.name)]).size === 2 && [a, b].every((item) => /^stanchion/.test(smallGear(item.name) ?? ''))) return true;
  // A hoist hooks into the truss it holds.
  if ((isChainHoist(a.name) && b.category === 'truss') || (isChainHoist(b.name) && a.category === 'truss')) return true;
  return (
    both('chair', 'table-round') ||
    both('chair', 'table-rect') ||
    both('chair', 'desk') ||
    both('drape', 'drape-upright') ||
    both('drape', 'screen') ||
    both('truss', 'truss-base') ||
    both('riser', 'stairs') ||
    // A backdrop runs along the stage's upstage edge and often laps over it.
    both('riser', 'drape') ||
    both('riser', 'drape-upright') ||
    a.category === 'door' ||
    b.category === 'door' ||
    ELEVATION_SYMBOL.test(a.name) ||
    ELEVATION_SYMBOL.test(b.name)
  );
}

const TABLE_LIKE = new Set<SpatialItem['category']>(['table-round', 'table-rect', 'desk', 'riser']);

export type Relation = 'rests-on' | 'hangs-from';

const centerInside = (inner: SpatialItem, outer: SpatialItem): boolean => {
  const cx = (inner.minX + inner.maxX) / 2;
  const cy = (inner.minY + inner.maxY) / 2;
  return cx >= outer.minX && cx <= outer.maxX && cy >= outer.minY && cy <= outer.maxY;
};

/** Does `upper` sit on, or hang from, `support`? */
export function supportRelation(upper: SpatialItem, support: SpatialItem): Relation | null {
  // A chain hoist holds the truss under it, it does not sit on it (picksOf).
  if (isChainHoist(upper.name) || isChainHoist(support.name)) return null;
  if (upper.id === support.id || !footprintOverlap(upper, support)) return null;
  const tolerance = 6 * INCH;
  // Gear over a lift rides its forks, whatever height it was given (the 3D view draws it so).
  if (support.category === 'lift' && upper.category !== 'lift') return 'rests-on';
  // Something on a deck, a lift's forks, a table, a stand. Truss only stands
  // on lifts, towers and decks: a light hung under it is not holding it up.
  const trussHolder = support.category === 'lift' || support.category === 'truss-base' || support.category === 'riser';
  if (upper.category === 'truss' && !trussHolder) return null;
  // Gear drawn on a stage with no height of its own stands on the deck (the
  // podium on the stage), as long as most of it is over the deck.
  if (
    support.category === 'riser' &&
    upper.category !== 'riser' &&
    upper.category !== 'stairs' &&
    upper.bottom <= INCH &&
    support.top > INCH &&
    centerInside(upper, support)
  ) {
    return 'rests-on';
  }
  if (Math.abs(upper.bottom - support.top) <= tolerance && support.top > INCH) return 'rests-on';
  // A fixture or speaker hung under truss.
  if ((support.category === 'truss' || support.category === 'light-batten') && Math.abs(upper.top - support.bottom) <= tolerance) {
    return 'hangs-from';
  }
  // Under a flown pipe: the valance hangs below it, so lights hang from the
  // pipe (2 in under its top), not from the valance's hem.
  if (isFlownPipe(support.name) && Math.abs(upper.top - (support.top - 2 * INCH)) <= tolerance && upper.top < support.top) {
    return 'hangs-from';
  }
  return null;
}

export interface Conflict {
  a: number;
  b: number;
  aName: string;
  bName: string;
  /** Overlap in plan, square feet. */
  overlapSqFt: number;
  /** How far their heights overlap, feet. */
  verticalFt: number;
  hint: string;
  /** Where the overlap is, plan units, to jump the view to it. */
  x: number;
  y: number;
  /** When one item is inside a deck or table: the height that would set it on top. */
  sitOn?: { id: number; name: string; onName: string; heightUnits: number };
}

export interface LoadReport {
  id: number;
  name: string;
  carries: Array<{ id: number; name: string; how: Relation; weightLb?: number; estimated?: boolean }>;
  loadLb: number;
  /** Items on it whose weight is unknown. */
  unknownWeights: number;
  ratedLb?: number;
  status: 'ok' | 'over' | 'not-rated-for-this' | 'not-a-support' | 'check-chart' | 'weights-unknown';
  note: string;
}

export interface SpatialReport {
  conflicts: Conflict[];
  loads: LoadReport[];
}

const ft = (units: number) => Math.round((units / FOOT) * 100) / 100;

/**
 * Clashes in 3D and loads on supports. Give `focus` to report only on those
 * items (and what touches them); the rest of the plan is still looked at.
 */
export function spatialCheck(items: SpatialItem[], focus?: Set<number>): SpatialReport {
  const conflicts: Conflict[] = [];
  const carried = new Map<number, Array<{ item: SpatialItem; how: Relation }>>();
  const involved = (x: SpatialItem, y: SpatialItem) => !focus || focus.has(x.id) || focus.has(y.id);
  const sorted = [...items].sort((p, q) => p.minX - q.minX);

  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      if (b.minX >= a.maxX) break;
      if (neverTogether(a, b)) continue;
      const area = footprintOverlap(a, b);
      if (!area) continue;
      const aOnB = supportRelation(a, b);
      const bOnA = supportRelation(b, a);
      if (aOnB) (carried.get(b.id) ?? carried.set(b.id, []).get(b.id)!).push({ item: a, how: aOnB });
      if (bOnA) (carried.get(a.id) ?? carried.set(a.id, []).get(a.id)!).push({ item: b, how: bOnA });
      if (aOnB || bOnA || sharesSpaceOnPurpose(a, b) || !involved(a, b)) continue;
      const vertical = Math.min(a.top, b.top) - Math.max(a.bottom, b.bottom);
      if (vertical <= 2 * INCH) continue;
      // Which of the two is something gear gets set on (a deck, a table, a lift)?
      const isDeck = (item: SpatialItem) =>
        item.category === 'riser' || item.category === 'table-rect' || item.category === 'table-round' || item.category === 'lift';
      const [lower, upper] =
        isDeck(a) !== isDeck(b) ? (isDeck(a) ? [a, b] : [b, a]) : a.bottom <= b.bottom ? [a, b] : [b, a];
      const deck = isDeck(lower) && !isDeck(upper) && upper.category !== 'chair' && centerInside(upper, lower);
      conflicts.push({
        a: a.id,
        b: b.id,
        aName: a.name,
        bName: b.name,
        overlapSqFt: Math.round((area / (FOOT * FOOT)) * 10) / 10,
        verticalFt: ft(vertical),
        x: (Math.max(a.minX, b.minX) + Math.min(a.maxX, b.maxX)) / 2,
        y: (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2,
        sitOn: deck ? { id: upper.id, name: upper.name, onName: lower.name, heightUnits: lower.top } : undefined,
        hint: deck
          ? `${upper.name} is inside ${lower.name}. If it sits on it, set its height to ${ft(lower.top)} ft (set_elevation).`
          : `Move one of them, or set a height so they pass over each other.`,
      });
    }
  }

  // A stage's steps are one item, so with steps at both ends their box covers
  // the whole deck. Gear standing on that deck is not in the steps.
  const onDeckOf = (stairs: SpatialItem, id: number): boolean =>
    items.some(
      (deck) =>
        deck.category === 'riser' &&
        stairs.name === `Stairs · ${deck.name}` &&
        carried.get(deck.id)?.some(({ item }) => item.id === id),
    );
  /** Set across the joint of two decks: on the one, so not inside the other. */
  const acrossDecks = (deck: SpatialItem, id: number): boolean =>
    deck.category === 'riser' &&
    items.some(
      (other) =>
        other.id !== deck.id &&
        other.category === 'riser' &&
        Math.abs(other.top - deck.top) <= INCH &&
        carried.get(other.id)?.some(({ item }) => item.id === id),
    );
  const byId = new Map(items.map((item) => [item.id, item]));
  for (let i = conflicts.length - 1; i >= 0; i--) {
    const a = byId.get(conflicts[i]!.a)!;
    const b = byId.get(conflicts[i]!.b)!;
    if (onDeckOf(a, b.id) || onDeckOf(b, a.id) || acrossDecks(a, b.id) || acrossDecks(b, a.id)) conflicts.splice(i, 1);
  }

  // A laptop on a desk is not on the chair pushed under it.
  const onTables = new Set<number>();
  for (const table of items) {
    if (!TABLE_LIKE.has(table.category)) continue;
    for (const { item } of carried.get(table.id) ?? []) onTables.add(item.id);
  }
  for (const chair of items) {
    const list = chair.category === 'chair' ? carried.get(chair.id) : undefined;
    if (list) carried.set(chair.id, list.filter(({ item }) => !onTables.has(item.id)));
  }

  // Gear hung from truss is held by the truss, not by a lift it happens to be
  // over, or an LED wall whose top comes up to the lights (Bentley's center wall).
  const onTruss = new Set<number>();
  for (const support of items) {
    if (support.category !== 'truss') continue;
    for (const { item } of carried.get(support.id) ?? []) onTruss.add(item.id);
  }
  for (const support of items) {
    if (support.category !== 'lift' && !LED_WALL.test(support.name)) continue;
    const list = carried.get(support.id);
    if (list) carried.set(support.id, list.filter(({ item }) => !onTruss.has(item.id)));
  }

  // Truss sections that touch form one run: its span is the run's length and
  // everything hung on any section loads the run.
  const trusses = items.filter((item) => item.category === 'truss');
  const parent = new Map<number, number>(trusses.map((t) => [t.id, t.id]));
  const root = (id: number): number => {
    let r = id;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(id, r);
    return r;
  };
  for (let i = 0; i < trusses.length; i++) {
    for (let j = i + 1; j < trusses.length; j++) {
      const a = trusses[i]!;
      const b = trusses[j]!;
      const gap = 2 * INCH;
      const touch = a.minX <= b.maxX + gap && b.minX <= a.maxX + gap && a.minY <= b.maxY + gap && b.minY <= a.maxY + gap;
      if (touch && Math.abs(a.bottom - b.bottom) <= 6 * INCH) parent.set(root(a.id), root(b.id));
    }
  }
  const runs = new Map<number, SpatialItem[]>();
  for (const t of trusses) (runs.get(root(t.id)) ?? runs.set(root(t.id), []).get(root(t.id))!).push(t);

  /** Hoists on a run: over one of its sections, hooked in at the top chord. */
  const hoists = items.filter((item) => isChainHoist(item.name));
  const hoistsOn = (members: SpatialItem[]) =>
    hoists.filter((h) => members.some((m) => footprintOverlap(h, m) > 0 && h.bottom >= m.bottom - 6 * INCH && h.bottom <= m.top + 12 * INCH));

  /** What a run holds, each item once: a light under a joint touches both sections. */
  const heldBy = (members: SpatialItem[]) => {
    const seen = new Set<number>();
    return members.flatMap((m) => carried.get(m.id) ?? []).filter(({ item }) => !seen.has(item.id) && !!seen.add(item.id));
  };

  /** The weight an item puts on whatever holds it: itself, plus what it carries if it is truss. */
  const runLoad = new Map<number, { loadLb: number; supports: number }>();
  const supportsOf = (id: number) => items.filter((other) => carried.get(other.id)?.some(({ item }) => item.id === id)).length;
  for (const [key, members] of runs) {
    let load = 0;
    let holders = 0;
    for (const member of members) {
      load += weightOf(member).weightLb ?? 0;
      holders += supportsOf(member.id);
    }
    for (const { item } of heldBy(members)) load += weightOf(item).weightLb ?? 0;
    holders += hoistsOn(members).length;
    runLoad.set(key, { loadLb: load, supports: Math.max(1, holders) });
  }

  /** Of an item standing across several decks of one height, the part this deck takes. */
  const deckShare = (item: SpatialItem, deck: SpatialItem): number => {
    const decks = items.filter(
      (other) =>
        other.category === 'riser' &&
        Math.abs(other.top - deck.top) <= 6 * INCH &&
        carried.get(other.id)?.some((c) => c.item.id === item.id && c.how === 'rests-on'),
    );
    const total = decks.reduce((sum, other) => sum + footprintOverlap(item, other), 0);
    return decks.length > 1 && total > 0 ? footprintOverlap(item, deck) / total : 1;
  };

  const loads: LoadReport[] = [];
  const reportedRuns = new Set<number>();
  for (const support of items) {
    const isTruss = support.category === 'truss';
    const members = isTruss ? runs.get(root(support.id)) ?? [support] : [support];
    if (isTruss && reportedRuns.has(root(support.id))) continue;
    const on = heldBy(members);
    if (!on.length) continue;
    if (focus && !members.some((m) => focus.has(m.id)) && !on.some(({ item }) => focus.has(item.id))) continue;
    if (isTruss) reportedRuns.add(root(support.id));
    const rating = ratingFor(support.name, support.category);
    let loadLb = 0;
    let unknownWeights = 0;
    const carries = on.map(({ item, how }) => {
      let w = weightOf(item);
      // Truss resting on a lift or tower brings its share of everything hung on its run.
      if (item.category === 'truss' && !isTruss) {
        const share = runLoad.get(root(item.id));
        if (share) w = { weightLb: Math.round(share.loadLb / share.supports), estimated: true };
      } else if (support.category === 'riser' && w.weightLb != null) {
        w = { ...w, weightLb: Math.round(w.weightLb * deckShare(item, support)) };
      }
      if (w.weightLb == null) unknownWeights++;
      else loadLb += w.weightLb;
      return { id: item.id, name: item.name, how, weightLb: w.weightLb, estimated: w.estimated || undefined };
    });
    let ratedLb = rating?.ratedLb;
    let basis = rating?.basis ?? '';
    if (rating?.perSqFtLb) {
      const area = ((support.maxX - support.minX) * (support.maxY - support.minY)) / (FOOT * FOOT);
      ratedLb = Math.round(rating.perSqFtLb * area);
    }
    let name = support.name;
    let busiestLb: number | undefined;
    if (isTruss) {
      const span =
        Math.max(
          Math.max(...members.map((m) => m.maxX)) - Math.min(...members.map((m) => m.minX)),
          Math.max(...members.map((m) => m.maxY)) - Math.min(...members.map((m) => m.minY)),
        ) / FOOT;
      // A pipe hangs on picks every 10 ft, so its rating goes with its length, not one span.
      const capacity = isFlownPipe(support.name) ? (() => { const r = pipeRating(span); return { udlLb: r.ratedLb, basis: r.basis }; })() : trussCapacity(support.name, span);
      ratedLb = capacity.udlLb;
      basis = capacity.basis;
      if (!isFlownPipe(support.name)) {
        const bays = baysOf(members, hoistsOn(members), on.map(({ item }) => item));
        if (bays) {
          ratedLb = bays.ratedLb;
          busiestLb = bays.loadLb;
          basis = bays.basis;
          loads.push(...bays.hoists.filter(({ id }) => !focus || focus.has(id) || members.some((m) => focus.has(m.id))));
        } else if (ratedLb == null || loadLb > ratedLb) {
          const plan = suggestPicks(support.name, span, loadLb);
          if (plan) basis += ` ${plan.picks} chain hoists, evenly spaced about ${Math.round(plan.bayFt)} ft apart, would carry it: place them on top of the truss and check again. A rigger must confirm the points.`;
        }
      }
      if (members.length > 1) name = `${support.name} (run of ${members.length}, ${Math.round(span)} ft)`;
    }
    let status: LoadReport['status'];
    let note: string;
    const wrongKind = rating?.onlyCarries ? on.filter(({ item }) => !rating.onlyCarries!.includes(item.category as Category)) : [];
    if (rating?.notASupport) {
      status = 'not-a-support';
      note = `${support.name} is not made to carry gear: ${on.map(({ item }) => item.name).join(', ')}.`;
    } else if (wrongKind.length) {
      status = 'not-rated-for-this';
      note = `${basis} It has ${wrongKind.map(({ item }) => item.name).join(', ')} on it.`;
    } else if (ratedLb != null && (busiestLb ?? loadLb) > ratedLb) {
      status = 'over';
      note = `${Math.round(busiestLb ?? loadLb)} lb ${busiestLb == null ? 'on it' : 'between two hoists'}, over its ${ratedLb.toLocaleString('en-US')} lb. ${basis}`;
    } else if (ratedLb == null && rating) {
      status = 'check-chart';
      note = `${Math.round(loadLb)} lb on it. ${basis}`;
    } else if (unknownWeights) {
      status = 'weights-unknown';
      note = `${unknownWeights} item(s) on it have no known weight${ratedLb != null ? `; the known ${Math.round(loadLb)} lb is within ${ratedLb} lb` : ''}.`;
    } else {
      status = 'ok';
      note = busiestLb != null ? `${Math.round(loadLb)} lb on it. ${basis}` : ratedLb != null ? `${Math.round(loadLb)} lb of ${ratedLb.toLocaleString('en-US')} lb. ${basis}` : `${Math.round(loadLb)} lb on it; no rating known for this kind.`;
    }
    loads.push({ id: support.id, name, carries, loadLb: Math.round(loadLb), unknownWeights, ratedLb, status, note });
  }
  const order = { over: 0, 'not-rated-for-this': 1, 'not-a-support': 2, 'check-chart': 3, 'weights-unknown': 4, ok: 5 };
  loads.sort((p, q) => order[p.status] - order[q.status]);
  return { conflicts, loads };
}

/**
 * A truss run hung from two or more hoists, bay by bay: the one closest to its
 * limit, and what each hoist lifts. Null when fewer than two hold it.
 */
function baysOf(
  members: SpatialItem[],
  hoists: SpatialItem[],
  gear: SpatialItem[],
): { loadLb: number; ratedLb?: number; basis: string; hoists: LoadReport[] } | null {
  const minX = Math.min(...members.map((m) => m.minX));
  const maxX = Math.max(...members.map((m) => m.maxX));
  const minY = Math.min(...members.map((m) => m.minY));
  const maxY = Math.max(...members.map((m) => m.maxY));
  const wide = maxX - minX >= maxY - minY;
  const at = (item: SpatialItem) => (wide ? item.minX + item.maxX : item.minY + item.maxY) / 2 / FOOT;
  const start = (wide ? minX : minY) / FOOT;
  const end = (wide ? maxX : maxY) / FOOT;
  // Hoists within a foot of each other share one pick.
  const picks: Array<{ at: number; hoists: SpatialItem[] }> = [];
  for (const hoist of [...hoists].sort((p, q) => at(p) - at(q))) {
    const last = picks[picks.length - 1];
    if (last && at(hoist) - last.at < 1) last.hoists.push(hoist);
    else picks.push({ at: at(hoist), hoists: [hoist] });
  }
  if (picks.length < 2) return null;

  const name = members[0]!.name;
  const trussLbPerFt = members.reduce((sum, m) => sum + (weightOf(m).weightLb ?? 0), 0) / (end - start);
  const between = (from: number, to: number) => gear.filter((item) => at(item) >= from && at(item) < to).reduce((sum, item) => sum + (weightOf(item).weightLb ?? 0), 0);
  let worst: { loadLb: number; ratedLb: number | undefined; spanFt: number } | null = null;
  for (let i = 0; i + 1 < picks.length; i++) {
    // Gear out past the end hoists bends the bay next to it.
    const from = i === 0 ? start - 1 : picks[i]!.at;
    const to = i === picks.length - 2 ? end + 1 : picks[i + 1]!.at;
    const spanFt = picks[i + 1]!.at - picks[i]!.at;
    const bay = { loadLb: between(from, to), ratedLb: trussCapacity(name, spanFt).udlLb, spanFt };
    const use = (b: typeof bay) => (b.ratedLb == null ? Infinity : b.loadLb / b.ratedLb);
    if (!worst || use(bay) > use(worst)) worst = bay;
  }
  const overhang = Math.max(picks[0]!.at - start, end - picks[picks.length - 1]!.at);
  const reports = picks.flatMap(({ at: x, hoists: here }, i): LoadReport[] => {
    const from = i === 0 ? start - 1 : (picks[i - 1]!.at + x) / 2;
    const to = i === picks.length - 1 ? end + 1 : (x + picks[i + 1]!.at) / 2;
    // A run over three or more picks loads its inner ones by up to a quarter more.
    const inner = i > 0 && i < picks.length - 1 ? 1.25 : 1;
    const lb = Math.round(((between(from, to) + trussLbPerFt * (Math.min(to, end) - Math.max(from, start))) * inner) / here.length);
    return here.map((hoist) => {
      const ratedLb = hoistRatingLb(hoist.name);
      const status = ratedLb == null ? 'check-chart' : lb > ratedLb ? 'over' : 'ok';
      return {
        id: hoist.id,
        name: hoist.name,
        carries: [{ id: members[0]!.id, name, how: 'hangs-from', weightLb: lb, estimated: true }],
        loadLb: lb,
        unknownWeights: 0,
        ratedLb,
        status,
        note: ratedLb == null ? `About ${lb} lb on it. Name its rating ("Chain Hoist 1 Ton") to check it.` : `About ${lb} lb of ${ratedLb.toLocaleString('en-US')} lb, truss included. The ceiling point above it must hold this too: a rigger confirms it.`,
      };
    });
  });
  const table = trussCapacity(name, worst!.spanFt);
  // An end may hang out a quarter of the bay beside it.
  const mostOut = Math.max(5, worst!.spanFt / 4);
  const basis =
    `Held by ${picks.length} picks, the busiest bay ${Math.round(worst!.spanFt)} ft with ${Math.round(worst!.loadLb)} lb. ${table.basis}` +
    (overhang > mostOut ? ` An end hangs ${Math.round(overhang)} ft past its last hoist: move that hoist out.` : '');
  return { loadLb: worst!.loadLb, ratedLb: worst!.ratedLb, basis, hoists: reports };
}

/** One line for the plan's warning list: what's wrong, then the fix. */
export interface SpaceWarning {
  kind: 'load' | 'clash';
  /** Items to select when the user clicks the warning. */
  ids: number[];
  text: string;
  /** Where to look, plan units (the centre of what is wrong). */
  x?: number;
  y?: number;
  /** A one-click fix, when a safe one exists: give these items this height. */
  fix?: { label: string; ids: number[]; heightUnits: number };
}

const list = (names: string[]): string => {
  const unique = [...new Set(names)];
  return unique.length > 2 ? `${unique.slice(0, 2).join(', ')} and ${unique.length - 2} more` : unique.join(' and ');
};

/**
 * Warnings worth showing in the app: overloads, gear on something not made
 * for it, and 3D clashes. Charts to check and unknown weights stay with the
 * AI's check_space, where the detail is.
 */
export function spaceWarnings(report: SpatialReport, limit = 50, items: SpatialItem[] = []): SpaceWarning[] {
  const out: SpaceWarning[] = [];
  const byId = new Map(items.map((item) => [item.id, item]));
  const centre = (id: number): { x?: number; y?: number } => {
    const item = byId.get(id);
    return item ? { x: (item.minX + item.maxX) / 2, y: (item.minY + item.maxY) / 2 } : {};
  };
  for (const load of report.loads) {
    const ids = [load.id, ...load.carries.map((c) => c.id)];
    const carried = list(load.carries.map((c) => c.name));
    if (load.status === 'over') {
      out.push({
        kind: 'load',
        ids,
        ...centre(load.id),
        text: `${load.name} holds ${load.loadLb.toLocaleString('en-US')} lb, over its ${load.ratedLb?.toLocaleString('en-US')} lb rating. Lighten it or use a stronger support.`,
      });
    } else if (load.status === 'not-rated-for-this') {
      out.push({ kind: 'load', ids, ...centre(load.id), text: `${load.name} isn't made to hold ${carried}. Put it on a stand or truss.` });
    } else if (load.status === 'not-a-support') {
      out.push({ kind: 'load', ids, ...centre(load.id), text: `${carried} sits on ${load.name}, which can't hold gear. Give it its own stand.` });
    }
  }
  for (const clash of report.conflicts) {
    out.push({
      kind: 'clash',
      ids: [clash.a, clash.b],
      x: clash.x,
      y: clash.y,
      text: clash.sitOn
        ? `${clash.sitOn.name} is inside ${clash.sitOn.onName}. Set it on top, or move it.`
        : `${clash.aName} runs into ${clash.bName}. Move one, or set a height so one passes over the other.`,
      fix: clash.sitOn
        ? { label: 'Set on top', ids: [clash.sitOn.id], heightUnits: clash.sitOn.heightUnits }
        : undefined,
    });
  }
  return out.slice(0, limit);
}
