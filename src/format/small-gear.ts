/**
 * Gear that no department's classifier covers: stanchions, laptops, desk monitors, road
 * cases, DSM surrounds, cable ramps and the chain hoists truss hangs from. One place says what a
 * name is and how tall it stands, so 3D, Front/Side and the clearance checks
 * agree.
 */

import { catalogSpec } from './catalog-specs.js';
import { UNITS_PER_INCH } from './units.js';

export type SmallGearKind = 'stanchion' | 'stanchion-rope' | 'laptop' | 'desk-monitor' | 'road-case' | 'surround' | 'cable-ramp' | 'chain-hoist';

const ROPE = /\b(stanchion|velvet|barrier)\s+ropes?\b/i;
const POST = /\bstanchions?\b|\bcrowd[\s-]*control\s+posts?\b/i;
const LAPTOP = /\blap\s*tops?\b|\bmac\s*books?\b/i;
const LAPTOP_FURNITURE = /\b(stand|table|cart|podium|lectern|desk)\b/i;
/** A computer monitor on its own foot, by its size: 17 to 34 in. Bigger ones and stage monitors stand on the floor. */
const SIZED_MONITOR = /\b(\d{2}(?:\.\d+)?)\s*-?\s*(?:"|”|″|inch\b|in\b).*\bmonitors?\b/i;
const FLOOR_MONITOR = /\b(stand|stage|dsm|confidence|comfort|prompter|floor|wedge|fold\s*-?back|speakers?|powered|studio|production|audio|sub(woofer)?|pole|cart|mount|arm|tv|package)\b/i;
export function deskMonitorInches(name: string): number | null {
  const size = Number(SIZED_MONITOR.exec(name)?.[1] ?? 0);
  return size >= 17 && size <= 34 && !FLOOR_MONITOR.test(name) ? size : null;
}

/** Feet, for drape set lower than its cloth on adjustable uprights: "8'H x 5'W hung at 5'". */
export function drapeHungAt(name: string): number | null {
  const m = /\b(?:hung|set)\s+at\s+(\d+(?:\.\d+)?)\s*(?:['’′]|ft\b)/i.exec(name);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

const CASE = /\b(road|flight|ata|work|tile)\s*-?\s*(case|box|trunk)s?\b|\bcases?\s*(\([^)]*\)|x\s*\d+)?\s*(#?\d+|[a-z])?\s*$/i;
const NOT_A_CASE = /\b(book|display|show|brief|suit|pillow|stair|glass|back)\s*-?\s*cases?\b/i;
const CABLE_RAMP = /\bcable\s*-?\s*(ramp|protector|crossover|bridge)s?\b|\byellow\s*jackets?\b/i;
/** The hard panels round a monitor or stage front, not the stage itself. */
const SURROUND = /\bsurround\b|\bfascia\b|\bhard\s*-?\s*set\b/i;
const DECK = /\bstage\b|\briser\b|\bdeck\b|\bplatform\b/i;

const HOIST = /\bchain\s*-?\s*(hoist|motor)s?\b|\b(ton|electric)\s+(hoist|motor)s?\b|\blodestar\b/i;
const HOIST_PART = /\b(cables?|control(ler)?s?|distro|remote|pickle|bag)\b/i;

export const isChainHoist = (name: string): boolean => HOIST.test(name) && !HOIST_PART.test(name) && !isRoadCase(name);

/** What a hoist lifts, in pounds, from "1 Ton", "1/2 Ton" or "500 kg" in its name. */
export function hoistRatingLb(name: string): number | undefined {
  const ton = /(\d+)\s*\/\s*(\d+)\s*-?\s*ton\b|(\d+(?:\.\d+)?)\s*-?\s*ton\b/i.exec(name);
  if (ton) return 2000 * (ton[1] ? Number(ton[1]) / Number(ton[2]) : Number(ton[3]));
  const kg = /(\d+(?:\.\d+)?)\s*kg\b/i.exec(name);
  return kg ? Math.round(Number(kg[1]) * 2.2046) : undefined;
}

export function isRoadCase(name: string): boolean {
  return CASE.test(name) && !NOT_A_CASE.test(name);
}

export function smallGear(name: string): SmallGearKind | null {
  if (isRoadCase(name)) return 'road-case';
  if (isChainHoist(name)) return 'chain-hoist';
  if (ROPE.test(name)) return 'stanchion-rope';
  if (POST.test(name)) return 'stanchion';
  if (LAPTOP.test(name) && !LAPTOP_FURNITURE.test(name)) return 'laptop';
  if (deskMonitorInches(name)) return 'desk-monitor';
  if (CABLE_RAMP.test(name)) return 'cable-ramp';
  if (SURROUND.test(name) && !DECK.test(name.replace(/\bstage\s+(skirt|fascia|surround)\b/i, ''))) return 'surround';
  return null;
}

/** Inches tall when neither the name nor the library says. */
const HEIGHT_IN: Record<SmallGearKind, number> = {
  // Uline H-4488 posts: 38" tall, 2" tube, 14" base.
  // https://www.uline.com/Product/Detail/H-4488/Crowd-Control/Stainless-Steel-Crowd-Control-Posts
  stanchion: 38,
  // Ropes hook on just under the ball top and sag between posts.
  'stanchion-rope': 36,
  laptop: 9.5,
  'desk-monitor': 18,
  'road-case': 30,
  surround: 30,
  'cable-ramp': 2,
  // The motor body and its hook; the chain above it is drawn to the ceiling.
  'chain-hoist': 18,
};

/** The height in a surround's name: "12' x 30\"H", "16\" Stage Skirt". */
function surroundHeight(name: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*(?:"|”|in\b)/i.exec(name);
  const inches = m ? Number(m[1]) : 0;
  return inches >= 4 && inches <= 96 ? inches : null;
}

/** How tall it stands, in inches. */
export function smallGearHeight(kind: SmallGearKind, name: string): number {
  // A laptop's spec sheet gives it closed; on a show it stands open.
  const real = kind === 'laptop' ? undefined : catalogSpec(name)?.height;
  if (real) return real / UNITS_PER_INCH;
  if (kind === 'surround') return surroundHeight(name) ?? HEIGHT_IN.surround;
  // A 16:9 panel is half as tall as its size, on a low foot.
  if (kind === 'desk-monitor') return Math.round((deskMonitorInches(name) ?? 27) * 0.66 * 10) / 10;
  if (kind === 'cable-ramp' && /\blow\s*-?\s*profile\b/i.test(name)) return 1.25;
  return HEIGHT_IN[kind];
}

/**
 * Feet along and front to back for a deck or surround whose name says its size:
 * "White Riser 29.5' x 1.5' x 36\"" and "White DSM Hardset Surround 12' x 30\"H"
 * (a panel an inch and a half thick). Null when the name gives none.
 */
export function namedFootprintFt(name: string): { widthFt: number; depthFt: number } | null {
  const text = name.replace(/[’‘′]/g, "'").replace(/[”“″]/g, '"');
  if (smallGear(name) === 'surround') {
    const long = surroundLengthFt(text);
    return long ? { widthFt: long, depthFt: 0.125 } : null;
  }
  if (!/\b(riser|deck|platform)\b/i.test(name)) return null;
  const m = /(\d+(?:\.\d+)?)\s*'\s*[x×]\s*(\d+(?:\.\d+)?)\s*'/i.exec(text);
  return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? { widthFt: Number(m[1]), depthFt: Number(m[2]) } : null;
}

/** Feet of panel in a surround's name, the unit a pull sheet counts it in. */
export function surroundLengthFt(name: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*['’′]/.exec(name);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}
