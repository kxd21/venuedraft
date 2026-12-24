/**
 * Named gear models that get their own look in 3D and in the Front/Side
 * views, instead of the generic drawing for their kind.
 *
 * Each entry matches catalog and pull-sheet names, says which kind of gear it
 * is, which look to build, and its real size from the maker's spec sheet
 * (inches: w across the front, d front to back, h tall). The plan footprint
 * still sets width and depth when it is drawn; the height and the parts'
 * proportions come from here, because the plan does not carry a height.
 *
 * Fixture families without a size of their own (any "Spot", "Profile",
 * "Wash") still pick up the matching look through lookFor().
 */

import { isRoadCase } from '../../format/small-gear.js';
import type { Category } from '../../inventory/classify.js';
import { POWER_DISTRO_400 } from '../../inventory/power-distro.js';

export type ModelLook =
  /** Moving head with a long profile/spot head: framing module, zoom tube, front lens. */
  | 'mover-profile'
  /** Moving head with a round wash drum and a face of LED lenses. */
  | 'mover-wash'
  /** Moving head with large pixel lenses over a lit backlight face (MAC Aura style). */
  | 'mover-pixel'
  /** Compact sub with a full-face steel grille, side handles and top coupling bars. */
  | 'sub-compact'
  /** Small active monitor: woofer grille, tweeter horn, controls on the front, mic-stand mount. */
  | 'monitor-compact'
  /** Linear LED batten on trunnion floor feet with square cells along its face. */
  | 'batten-cells'
  /** Digital mixer with fader bays near the operator and a touch screen higher up. */
  | 'mixer-digital'
  /** Lighting console with two big touch screens behind the playback section. */
  | 'console-screens'
  /** Broadcast camera on a fluid head: box lens, studio viewfinder, pan bars. */
  | 'camera-broadcast'
  /** Robotic PTZ camera: base, turning yoke and a round-nosed head on a stand. */
  | 'camera-ptz'
  /** Rolling power distro: breakers and outlets on the front, cam-lock feeders on the back. */
  | 'power-distro';

export interface GearModel {
  id: string;
  match: RegExp;
  kind: Category;
  look: ModelLook;
  /** Spec-sheet size in inches. */
  w: number;
  d: number;
  h: number;
  /** Extra numbers a look needs (LED count, fader count, cells). */
  extra?: Record<string, number>;
  source: string;
}

const mm = (v: number): number => v / 25.4;

export const GEAR_MODELS: GearModel[] = [
  {
    id: 'l-acoustics-sb15m',
    match: /\bsb\s?-?15\s?m\b/i,
    kind: 'subwoofer',
    look: 'sub-compact',
    w: mm(580),
    d: mm(520),
    h: mm(429),
    source: 'https://l-acoustics.com/products/sb15m',
  },
  {
    id: 'behringer-b205d',
    match: /\bb\s?-?205\s?-?d\b/i,
    kind: 'speaker',
    look: 'monitor-compact',
    w: mm(290),
    d: mm(185),
    h: mm(220),
    source: 'https://www.thomann.co.uk/behringer_b_205d.htm',
  },
  {
    id: 'martin-mac-aura-pxl',
    match: /\baura\s*-?\s*pxl\b/i,
    kind: 'moving-light',
    look: 'mover-pixel',
    w: mm(410),
    d: mm(232),
    h: mm(516),
    extra: { lenses: 19 },
    source: 'https://soundtech.co.uk/professional-lighting/martin/mac-series/mac-aura/mac-aura-pxl',
  },
  {
    id: 'martin-era-800',
    match: /\bera\s*-?\s*800\b/i,
    kind: 'moving-light',
    look: 'mover-profile',
    w: mm(431),
    d: mm(290),
    h: mm(800),
    source: 'https://www.soundtech.co.uk/professional-lighting/martin/era-series/era-performance/era-performance-800',
  },
  {
    id: 'chauvet-maverick-mk3-wash',
    match: /\bmaverick\s*mk\s?-?(3|iii)\s*wash\b|\bmk\s?3\s*wash\b/i,
    kind: 'moving-light',
    look: 'mover-wash',
    w: mm(459),
    d: mm(292),
    h: mm(583),
    extra: { lenses: 27 },
    source: 'https://chauvetprofessional.com/product/maverick-mk3-wash/',
  },
  {
    id: 'hes-solaframe-1500',
    match: /\bsola\s*-?\s*frame\s*-?\s*1500\b/i,
    kind: 'moving-light',
    look: 'mover-profile',
    w: mm(389),
    d: mm(320),
    h: mm(838.5),
    source: 'https://preworks.at/produkte/high-end-systems/ausgelaufene-modelle/solaframe-1500/',
  },
  {
    id: 'chroma-q-color-force-ii-72',
    match: /\bcolou?r\s*-?\s*force\b(?=.*\b72\b)|\bcf\s*-?\s*(ii\s*)?72\b/i,
    kind: 'light-batten',
    look: 'batten-cells',
    w: mm(1759),
    d: mm(165),
    h: mm(191),
    extra: { cells: 24 },
    source: 'https://acamericas.com/products/color-force-ii-72/',
  },
  {
    id: 'yamaha-ql5',
    match: /\bql\s?-?5\b/i,
    kind: 'mixer',
    look: 'mixer-digital',
    w: mm(828),
    d: mm(563),
    h: mm(272),
    extra: { faders: 34, bays: 4 },
    source: 'https://www.rentex.com/wp-content/uploads/2017/09/QL5_datasheet.pdf',
  },
  {
    id: 'hes-road-hog-4',
    match: /\broad\s*-?\s*hog\s*-?\s*(4|iv)\b|\bhog\s*-?\s*4\b/i,
    kind: 'lighting-console',
    look: 'console-screens',
    w: 26.7,
    d: 27.61,
    h: 8.1,
    extra: { faders: 10, screens: 2 },
    source: 'https://www.etcconnect.com/webdocs/Controls/HOG/HTML/en/sect-RH4_tech_spec.htm',
  },
  {
    // Body with B4 box lens and studio viewfinder, as rigged for live events.
    // Blackmagic publishes the body size only as a drawing; these are measured
    // from that drawing and typical B4 lenses (approximate).
    id: 'blackmagic-ursa-broadcast',
    match: /\bursa\b/i,
    kind: 'camera',
    look: 'camera-broadcast',
    w: 8,
    d: 22,
    h: 12,
    source: 'https://blackmagicdesign.com/products/blackmagicursabroadcast/techspecs',
  },
  {
    // Typical 1080p/4K PTZ head (Panasonic AW-UE, Datavideo PTC, BirdDog P
    // class): about 7" x 7" footprint, 8" tall.
    id: 'ptz-camera',
    match: /\bptz\b|\bptc\s?-?\d{2,3}\b|\baw\s?-?u[ex]\s?\d{2,3}\b|\bbirddog\s*p\d{3}\b/i,
    kind: 'camera',
    look: 'camera-ptz',
    w: 7,
    d: 7.5,
    h: 8,
    source: 'typical PTZ size, no single model',
  },
  {
    // A shop's "400A Power Distro" names no maker, so this is a typical
    // rolling 400A three-phase rack: cam-lock in and through, 16 six-circuit
    // multipins (120V and 208V), 6 L21-30, 6 duplex Edison, 60 branch breakers.
    // The classifier has no power kind; the kind stays 'not-drawn' and
    // gearKind() files it with racks.
    id: 'power-distro-400a',
    match: POWER_DISTRO_400,
    kind: 'not-drawn',
    look: 'power-distro',
    w: 24,
    d: 26,
    h: 39.5,
    source: 'https://filmandvideolighting.com/lex-presidential-rolling-powerrack-400-amp-with-48-120vac-circuits.html',
  },
];

/** The named model for a gear name, or null. */
export function gearModel(name: string): GearModel | null {
  // "SB15m Case" is the case, not the sub.
  if (isRoadCase(name)) return null;
  for (const m of GEAR_MODELS) if (m.match.test(name)) return m;
  return null;
}

/**
 * The look for a moving light by family when it has no model entry:
 * spots and profiles get the long head, washes the drum, "Aura" the pixel face.
 */
export function moverLook(name: string): ModelLook | null {
  const m = gearModel(name);
  if (m && m.look.startsWith('mover-')) return m.look;
  if (/\baura\b|\bpxl\b/i.test(name)) return 'mover-pixel';
  if (/\bwash\b|\bbeam\s*wash\b/i.test(name)) return 'mover-wash';
  if (/\bspot\b|\bprofile\b|\bsola\s*-?\s*frame\b|\bbmfl\b|\bera\s*\d{3}\b|\bframing\b/i.test(name)) return 'mover-profile';
  return null;
}

/** Kind for names the classifier misses (ERA 800, Color Force, QL5, URSA). */
export function modelKind(name: string): Category | null {
  return gearModel(name)?.kind ?? null;
}
