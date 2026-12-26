/**
 * LED walls, by the panels they are actually built from.
 *
 * Nothing in VenueDraft knew what a pixel pitch was. A wall could be drawn as
 * a rectangle of about the right size, which answers none of the questions a
 * video engineer has to answer before a truck is loaded: how many panels, what
 * resolution does the processor have to drive, does the real aspect match the
 * content, and how many bumpers and cases does that come to.
 *
 * This is the arithmetic. It deliberately works in panels first and dimensions
 * second, because a wall is an integer number of panels and asking for 19.4ft
 * of a 500mm product is how you end up with a wall that is 19.7ft.
 */

import { UNITS_PER_FOOT } from './rv.js';

/** Tenths of an inch in one millimetre — the file's unit is 1/10in. */
const UNITS_PER_MM = 10 / 25.4;

/**
 * Names that mean an LED video wall (not an LED light): "Center LED Wall",
 * "SL LED Wing", "LED video wall", "LED tile". The 3D view and the Front/Side
 * views stand these up at the height their name gives. The boxes tiles travel in
 * ("LED Tile Case") and the racks that feed them are not walls.
 */
export const LED_WALL = /^(?!.*\b(?:cases?|carts?|crates?|racks?|dolly)\b).*(?:\bled\s*(video\s*)?(walls?|wings?|tiles?|screens?|columns?|panels?)\b|\bvideo\s*wall\b)/i;

/** Plan depth of an LED wall: the cabinets plus their frame, 6in, in file units. */
export const LED_DEPTH = 6 * 10;

export interface PanelSpec {
  id: string;
  label: string;
  /** Cabinet size in millimetres. */
  widthMm: number;
  heightMm: number;
  /** Millimetres between pixel centres. */
  pitchMm: number;
  /** Pixels across and down one cabinet. */
  pixelsWide: number;
  pixelsHigh: number;
  /** Cabinet weight in pounds, for the rigging total. */
  weightLb: number;
  /** Cabinet draw in watts, average rather than peak. */
  powerW: number;
}

/**
 * Panels the rental market actually stocks.
 *
 * Sizes are the common 500mm and 500x1000mm cabinet formats, and the 16:9
 * cabinets that tile to an exact 1920×1080 (LG LSBE018 and LSBE025 sheets). Pixel counts
 * follow from the pitch, and are stated rather than derived so an odd product
 * can be added without the maths having to allow for it.
 */
export const PANEL_TYPES: PanelSpec[] = [
  {
    // INFiLED DB 2.3-class: the 500mm indoor tile rental shops stock for
    // general sessions (Prince's Bentley Cesium wall, Dec 2026).
    id: 'p2.3-500',
    label: '2.3mm · 500×500',
    widthMm: 500,
    heightMm: 500,
    pitchMm: 2.3,
    pixelsWide: 216,
    pixelsHigh: 216,
    weightLb: 18,
    powerW: 130,
  },
  {
    id: 'p2.6-500',
    label: '2.6mm · 500×500',
    widthMm: 500,
    heightMm: 500,
    pitchMm: 2.6,
    pixelsWide: 192,
    pixelsHigh: 192,
    weightLb: 17,
    powerW: 130,
  },
  {
    id: 'p2.6-500x1000',
    label: '2.6mm · 500×1000',
    widthMm: 500,
    heightMm: 1000,
    pitchMm: 2.6,
    pixelsWide: 192,
    pixelsHigh: 384,
    weightLb: 33,
    powerW: 260,
  },
  {
    id: 'p3.9-500',
    label: '3.9mm · 500×500',
    widthMm: 500,
    heightMm: 500,
    pitchMm: 3.9,
    pixelsWide: 128,
    pixelsHigh: 128,
    weightLb: 16,
    powerW: 120,
  },
  {
    id: 'p3.9-500x1000',
    label: '3.9mm · 500×1000',
    widthMm: 500,
    heightMm: 1000,
    pitchMm: 3.9,
    pixelsWide: 128,
    pixelsHigh: 256,
    weightLb: 31,
    powerW: 240,
  },
  {
    id: 'p4.8-500x1000',
    label: '4.8mm · 500×1000',
    widthMm: 500,
    heightMm: 1000,
    pitchMm: 4.8,
    pixelsWide: 104,
    pixelsHigh: 208,
    weightLb: 30,
    powerW: 230,
  },
  {
    id: 'p6-500x1000',
    label: '6mm · 500×1000',
    widthMm: 500,
    heightMm: 1000,
    pitchMm: 6,
    pixelsWide: 84,
    pixelsHigh: 168,
    weightLb: 28,
    powerW: 200,
  },
  {
    id: 'p1.9-16x9',
    label: '1.9mm · 600×337 (16:9)',
    widthMm: 600,
    heightMm: 337.5,
    pitchMm: 1.875,
    pixelsWide: 320,
    pixelsHigh: 180,
    weightLb: 14.3,
    powerW: 41,
  },
  {
    id: 'p2.5-16x9',
    label: '2.5mm · 600×337 (16:9)',
    widthMm: 600,
    heightMm: 337.5,
    pitchMm: 2.5,
    pixelsWide: 240,
    pixelsHigh: 135,
    weightLb: 14.3,
    powerW: 36,
  },
];

/** The panel that makes an exact 1920×1080 wall, 8 across and 8 down. */
export const HD_PANEL = 'p2.5-16x9';

/** "1920x1080", "1920 by 1080", "1080p" or "4K" as pixels across and down. */
export function parsePixels(text: string): { wide: number; high: number } | null {
  const t = text.trim().toLowerCase();
  if (/^(1080p?|full ?hd|hd)$/.test(t)) return { wide: 1920, high: 1080 };
  if (/^(4k|uhd|2160p?)$/.test(t)) return { wide: 3840, high: 2160 };
  const m = /^(\d{2,5})\s*(?:px)?\s*(?:x|×|by)\s*(\d{2,5})\s*(?:px|pixels?)?$/.exec(t);
  return m ? { wide: Number(m[1]), high: Number(m[2]) } : null;
}

/** The fewest whole panels that show a picture this size pixel for pixel. */
export function panelsForPixels(panelId: string, wide: number, high: number): { columns: number; rows: number } | null {
  const panel = panelSpec(panelId);
  if (!panel || !(wide > 0) || !(high > 0)) return null;
  return { columns: Math.ceil(wide / panel.pixelsWide), rows: Math.ceil(high / panel.pixelsHigh) };
}

export function panelSpec(id: string): PanelSpec | undefined {
  const want = id.trim().toLowerCase();
  // An id ("p2.6-500"), its label ("2.6mm · 500×500"), or a pitch alone ("2.6mm", "2.6").
  return (
    PANEL_TYPES.find((panel) => panel.id === want || panel.label.toLowerCase() === want) ??
    PANEL_TYPES.find((panel) => `${panel.pitchMm}` === want.replace(/\s*mm$/, '') || `${panel.pitchMm}mm` === want)
  );
}

export interface WallRequest {
  panel: string;
  /** Panels across. */
  columns: number;
  /** Panels down. */
  rows: number;
}

export interface WallSolution {
  panel: PanelSpec;
  columns: number;
  rows: number;
  panels: number;
  /** Finished size in logical units. */
  width: number;
  height: number;
  widthMm: number;
  heightMm: number;
  /** Native resolution of the whole wall. */
  pixelsWide: number;
  pixelsHigh: number;
  /** Total pixels, for the processor conversation. */
  pixels: number;
  /** Real aspect as a decimal, and as the nearest common ratio when it is one. */
  aspect: number;
  aspectLabel: string;
  weightLb: number;
  powerW: number;
  ampsAt208V: number;
  /**
   * 4K and HD processor budgets, as a fraction used.
   *
   * A processor is bought by pixel count, and "will this fit on one" is the
   * question that decides whether the order has one box or three.
   */
  fractionOfHd: number;
  fractionOf4k: number;
  warnings: string[];
}

const HD_PIXELS = 1920 * 1080;
const UHD_PIXELS = 3840 * 2160;

/** Common delivery ratios, for naming a wall's real aspect. */
const RATIOS: Array<{ label: string; value: number }> = [
  { label: '16:9', value: 16 / 9 },
  { label: '16:10', value: 16 / 10 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '2:1', value: 2 },
  { label: '21:9', value: 21 / 9 },
  { label: '1:1', value: 1 },
  { label: '3:1', value: 3 },
  { label: '4:1', value: 4 },
];

/**
 * Names an aspect only when it really is one.
 *
 * A wall of 11 by 6 panels is 1.833:1, which is not 16:9 and should not be
 * called it — content cut for 16:9 will be letterboxed or stretched on it, and
 * the drawing is where somebody should notice.
 */
export function describeAspect(aspect: number): string {
  for (const ratio of RATIOS) {
    if (Math.abs(aspect - ratio.value) / ratio.value < 0.01) return ratio.label;
  }
  return `${aspect.toFixed(2)}:1`;
}

/**
 * Works out everything that follows from a panel count.
 *
 * The wall is exactly `columns × rows` panels, so its size is exact and its
 * resolution is exact. Nothing here rounds a dimension to make a number look
 * tidy.
 */
export function solveWall(request: WallRequest): WallSolution | null {
  const panel = panelSpec(request.panel);
  if (!panel) return null;

  const columns = Math.max(1, Math.floor(request.columns));
  const rows = Math.max(1, Math.floor(request.rows));
  const panels = columns * rows;

  const widthMm = columns * panel.widthMm;
  const heightMm = rows * panel.heightMm;
  const pixelsWide = columns * panel.pixelsWide;
  const pixelsHigh = rows * panel.pixelsHigh;
  const pixels = pixelsWide * pixelsHigh;
  const aspect = pixelsWide / pixelsHigh;

  const weightLb = panels * panel.weightLb;
  const powerW = panels * panel.powerW;

  const warnings: string[] = [];

  // A wall this heavy is a rigging conversation, not a video one.
  if (weightLb > 2000) {
    warnings.push(
      `The wall weighs ${Math.round(weightLb).toLocaleString()} lb. Confirm the rigging points and the roof capacity.`,
    );
  }
  if (pixels > UHD_PIXELS) {
    warnings.push(
      `${pixels.toLocaleString()} pixels is more than a single 4K processor output. Plan for more than one.`,
    );
  }
  const named = describeAspect(aspect);
  if (named.endsWith(':1') && !RATIOS.some((r) => r.label === named)) {
    warnings.push(
      `The wall is ${named}, which is not a standard delivery ratio. Content will need building to size.`,
    );
  }
  // Below about 2.6mm the pitch stops mattering at typical audience distance,
  // and above about 6mm the front row can count the pixels.
  if (panel.pitchMm >= 6) {
    warnings.push(
      `${panel.pitchMm}mm pitch: the nearest comfortable viewing distance is about ${panel.pitchMm.toFixed(0)}m. Check the front row.`,
    );
  }

  return {
    panel,
    columns,
    rows,
    panels,
    width: widthMm * UNITS_PER_MM,
    height: heightMm * UNITS_PER_MM,
    widthMm,
    heightMm,
    pixelsWide,
    pixelsHigh,
    pixels,
    aspect,
    aspectLabel: named,
    weightLb,
    powerW,
    // LED walls are fed three-phase 208V far more often than 120V single phase.
    ampsAt208V: powerW / 208,
    fractionOfHd: pixels / HD_PIXELS,
    fractionOf4k: pixels / UHD_PIXELS,
    warnings,
  };
}

/**
 * The panel count that comes closest to a wanted size without exceeding it.
 *
 * A wall is an integer number of panels, so "20ft wide" is a wish rather than a
 * specification. This answers it honestly and reports what it actually built.
 */
export function fitWall(
  panelId: string,
  targetWidth: number,
  targetHeight: number,
): WallSolution | null {
  const panel = panelSpec(panelId);
  if (!panel) return null;
  const columns = Math.max(1, Math.floor(targetWidth / (panel.widthMm * UNITS_PER_MM)));
  const rows = Math.max(1, Math.floor(targetHeight / (panel.heightMm * UNITS_PER_MM)));
  return solveWall({ panel: panelId, columns, rows });
}

/** The build list for a wall: panels, bumpers, cases and spares. */
export function wallBuildList(
  solution: WallSolution,
): Array<{ item: string; quantity: number; detail?: string }> {
  const lines: Array<{ item: string; quantity: number; detail?: string }> = [
    {
      item: `LED panel ${solution.panel.label}`,
      quantity: solution.panels,
      detail: `${solution.columns} across × ${solution.rows} down`,
    },
  ];

  // One bumper per column for a hung wall; ground support is a different order.
  lines.push({
    item: 'Hanging bumper',
    quantity: solution.columns,
    detail: 'one per column, if flown',
  });

  // Spares are counted in panels, not percentages: half a panel is no use.
  const spares = Math.max(1, Math.ceil(solution.panels * 0.03));
  lines.push({ item: 'Spare panels', quantity: spares, detail: '3% of the wall, rounded up' });

  // Road cases hold six 500×1000 cabinets, or twelve 500×500.
  const perCase = solution.panel.heightMm >= 1000 ? 6 : 12;
  lines.push({
    item: 'Panel case',
    quantity: Math.ceil((solution.panels + spares) / perCase),
    detail: `${perCase} panels per case`,
  });

  lines.push({
    item: 'Processor',
    quantity: Math.max(1, Math.ceil(solution.fractionOf4k)),
    detail: `${solution.pixelsWide}×${solution.pixelsHigh} = ${solution.pixels.toLocaleString()} px`,
  });

  return lines;
}

/** Feet, for a readout. */
export function unitsToFeet(units: number): number {
  return units / UNITS_PER_FOOT;
}

/**
 * A curved wall's bend, as its name records it: "SL LED Wing 19.7' W x 13.1' H
 * Curved 40°". Positive wraps the ends toward the audience (the face is
 * concave), negative bows the middle toward them. The name carries it so the
 * crew reads it on the plan, Room Viewer keeps it, and the 3D and Front/Side
 * views draw one continuous curve from a single item.
 */
export const LED_CURVE = /\bcurved?\s*(-?\d+(?:\.\d+)?)\s*(?:°|deg\b|degrees?\b)/i;

export function ledCurveFromName(name: string): number | null {
  const m = LED_CURVE.exec(name);
  if (!m) return null;
  const deg = Number(m[1]);
  return Number.isFinite(deg) && Math.abs(deg) >= 0.5 ? Math.max(-180, Math.min(180, deg)) : null;
}

export interface ArcPoint {
  x: number;
  y: number;
  /** Turn of the wall's face here, radians, plan frame (0 = runs along +x). */
  angle: number;
}

/**
 * Points along a curved wall's centre line, in the wall's own frame before it
 * is turned: x runs end to end, the audience is +y. `length` is the panel
 * width measured along the curve; `curveRad` is the bend end to end. The
 * ends sit on y = 0, centred on x = 0. For a positive curve the middle lies
 * furthest back (−y), so the ends wrap toward the audience.
 *
 * `count + 1` evenly spaced points, from the left end (seen from the
 * audience) to the right.
 */
export function arcCentreLine(length: number, curveRad: number, count: number): ArcPoint[] {
  const n = Math.max(1, Math.round(count));
  if (Math.abs(curveRad) < 1e-6) {
    return Array.from({ length: n + 1 }, (_, i) => ({ x: -length / 2 + (length * i) / n, y: 0, angle: 0 }));
  }
  const radius = length / Math.abs(curveRad);
  const half = Math.abs(curveRad) / 2;
  const sign = Math.sign(curveRad);
  const out: ArcPoint[] = [];
  for (let i = 0; i <= n; i++) {
    const phi = -half + (2 * half * i) / n;
    // Ends at y = 0, the middle lies back by the sagitta (positive curve).
    out.push({ x: radius * Math.sin(phi), y: -sign * (radius * Math.cos(phi) - radius * Math.cos(half)), angle: sign * phi });
  }
  return out;
}

/** Straight-line distance between a curved wall's two ends. */
export function arcChord(length: number, curveRad: number): number {
  if (Math.abs(curveRad) < 1e-6) return length;
  const radius = length / Math.abs(curveRad);
  return 2 * radius * Math.sin(Math.abs(curveRad) / 2);
}

/** How far a curved wall's middle sits behind (or before) the line between its ends. */
export function arcSag(length: number, curveRad: number): number {
  if (Math.abs(curveRad) < 1e-6) return 0;
  const radius = length / Math.abs(curveRad);
  return radius * (1 - Math.cos(Math.abs(curveRad) / 2));
}

/**
 * A wall's own name without the size and curve the app writes after it, so a
 * wall named "Center LED Wall 26.2' W x 14.8' H" is not given its size twice.
 */
export function ledBaseName(name: string): string {
  return name
    .replace(/[′’‘]/g, "'")
    .replace(/\s*\d+(?:\.\d+)?\s*'\s*W?\s*[x×]\s*\d+(?:\.\d+)?\s*'\s*H?(?=\s|$)/gi, '')
    .replace(LED_CURVE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Length along an arc whose ends are `chord` apart and which bends `curveRad` end to end. */
export function arcLengthFor(chord: number, curveRad: number): number {
  const half = Math.abs(curveRad) / 2;
  return half < 1e-6 ? chord : (chord * half) / Math.sin(half);
}

/** Wings built either side of a centre wall. */
export interface LedWingRequest {
  /** Panels across each wing. */
  columns: number;
  /** Panels down (default: the centre wall's rows). */
  rows?: number;
  /** Bend of each wing end to end, degrees (default 0, flat). Wraps toward the audience when positive. */
  curveDeg?: number;
  /** How far each wing's inner end runs past the centre wall's edge, in front of it, feet (default 1). */
  overlapFt?: number;
  /** Walk-on gap between the centre wall's face and the back of each wing, feet (default 3). */
  walkGapFt?: number;
  /** Each wing toes in toward the audience by this many degrees (default 0). */
  angleDeg?: number;
  /** What to call the stage-left and stage-right wings (default "SL LED Wing", "SR LED Wing"). */
  names?: [string, string];
}

/** What the LED wall tool (dialog and AI) asks for. */
export interface LedWallRequest {
  panel: string;
  columns: number;
  rows: number;
  name?: string;
  /** Clockwise on screen, degrees; 0 runs left to right with the face toward the top of the plan. */
  rotationDeg?: number;
  /** Bend end to end, degrees: one continuous curved piece. */
  curveDeg?: number;
  /**
   * The wall this one takes the place of, or any part of a wall with wings: the
   * whole set goes, and the new one stands at the height it stood at.
   */
  replace?: number;
  /** Stage-left and stage-right wings that overlap this wall's edges in front, with a walk-on gap behind. */
  wings?: LedWingRequest;
}

/** What a built wall was built from, enough to build it again where it stands. */
export interface BuiltLedWall {
  name: string;
  panel: string;
  columns: number;
  rows: number;
  curveDeg: number;
  /** Middle of the line between its ends. */
  x: number;
  y: number;
  /** Clockwise on screen, degrees. */
  rotationDeg: number;
  /** Its wings as they stand, when it has a matching pair in front of its edges. */
  wings?: LedWingRequest;
}

/** Where a wing stands against a center wall, read back into the numbers it was asked for with; null when it is not beside it. */
function wingAgainst(center: BuiltLedWall, wing: BuiltLedWall): { side: -1 | 1; overlap: number; gap: number; toe: number } | null {
  const centerPanel = panelSpec(center.panel);
  const wingPanel = panelSpec(wing.panel);
  if (!centerPanel || !wingPanel) return null;
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const centerWidth = center.columns * centerPanel.widthMm * UNITS_PER_MM;
  const wingWidth = wing.columns * wingPanel.widthMm * UNITS_PER_MM;
  const half = arcChord(centerWidth, rad(center.curveDeg)) / 2;
  const wingHalf = arcChord(wingWidth, rad(wing.curveDeg)) / 2;
  // Into the center wall's own frame, the audience at +y.
  const turn = rad(center.rotationDeg);
  const dx = wing.x - center.x;
  const dy = wing.y - center.y;
  const px = dx * Math.cos(turn) - dy * Math.sin(turn);
  const py = dx * Math.sin(turn) + dy * Math.cos(turn);
  const side = px < 0 ? -1 : 1;
  let angle = center.rotationDeg - wing.rotationDeg;
  while (angle > 180) angle -= 360;
  while (angle <= -180) angle += 360;
  if (Math.abs(angle) > 90) return null;
  const inner = { x: px - side * wingHalf * Math.cos(rad(angle)), y: py - side * wingHalf * Math.sin(rad(angle)) };
  const overlap = half - side * inner.x;
  const gap =
    inner.y - LED_DEPTH - (center.curveDeg < 0 ? arcSag(centerWidth, rad(center.curveDeg)) : 0) - (wing.curveDeg < 0 ? arcSag(wingWidth, rad(wing.curveDeg)) : 0);
  if (overlap < -10 * UNITS_PER_FOOT || overlap > half || gap < -UNITS_PER_FOOT / 4 || gap > 20 * UNITS_PER_FOOT) return null;
  return { side, overlap, gap, toe: side * angle };
}

/**
 * The whole wall `id` is part of: the center wall with its two wings, when a
 * matching pair stands in front of its edges the way the LED wall tool sets
 * them. Read from where they stand, so it holds for a copy, a saved layout and
 * a plan drawn before; a wing moved by hand is a wall of its own again.
 */
export function ledWallSet<T extends BuiltLedWall & { nodeId: number }>(
  walls: T[],
  id: number,
): { center: T; wings: LedWingRequest; left: T; right: T } | null {
  const close = 3 * 10;
  let best: { center: T; wings: LedWingRequest; left: T; right: T } | null = null;
  let bestOff = Infinity;
  for (const center of walls) {
    const beside = walls.flatMap((wall) => {
      const at = wall === center ? null : wingAgainst(center, wall);
      return at ? [{ wall, at }] : [];
    });
    for (const l of beside) {
      if (l.at.side !== -1) continue;
      for (const r of beside) {
        if (r.at.side !== 1 || ![center.nodeId, l.wall.nodeId, r.wall.nodeId].includes(id)) continue;
        const [a, b] = [l.wall, r.wall];
        if (a.panel !== b.panel || a.panel !== center.panel || a.columns !== b.columns || a.rows !== b.rows) continue;
        if (Math.abs(a.curveDeg - b.curveDeg) > 0.3 || Math.abs(l.at.toe - r.at.toe) > 0.5) continue;
        const off = Math.max(Math.abs(l.at.overlap - r.at.overlap), Math.abs(l.at.gap - r.at.gap));
        if (off > close || off >= bestOff) continue;
        bestOff = off;
        const feet = (n: number) => Math.round((n / UNITS_PER_FOOT) * 20) / 20;
        const toe = Math.round((l.at.toe + r.at.toe) * 5) / 10;
        best = {
          center,
          left: a,
          right: b,
          wings: {
            columns: a.columns,
            rows: a.rows,
            curveDeg: a.curveDeg,
            overlapFt: feet((l.at.overlap + r.at.overlap) / 2),
            walkGapFt: Math.max(0, feet((l.at.gap + r.at.gap) / 2)),
            ...(toe ? { angleDeg: toe } : {}),
            names: [a.name, b.name],
          },
        };
      }
    }
  }
  return best;
}

/**
 * Leaves one item per wall where a wall is drawn as one piece per column.
 *
 * Older plans draw a curved wall that way, every piece named for the whole wall
 * ("SL LED Wing 13.1' W x 14.8' H", eight times), so counting pieces counted
 * eight wings. A piece much narrower than the width in its own name is a column.
 */
export function wholeLedWalls<T extends { name: string; width: number; depth: number }>(items: T[]): T[] {
  const pieces = new Map<string, { columns: number; count: number }>();
  for (const item of items) {
    const columns = ledColumnPiece(item);
    if (!columns) continue;
    const entry = pieces.get(item.name) ?? { columns, count: 0 };
    entry.count++;
    pieces.set(item.name, entry);
  }
  if (!pieces.size) return items;
  // Two wings can share one name.
  const left = new Map([...pieces].map(([name, p]) => [name, Math.max(1, Math.round(p.count / p.columns))] as const));
  return items.filter((item) => {
    if (!ledColumnPiece(item)) return true;
    const n = left.get(item.name)!;
    left.set(item.name, n - 1);
    return n > 0;
  });
}

/** How many such pieces make the wall this one is named for; 0 when it is a whole wall. */
function ledColumnPiece(item: { name: string; width: number; depth: number }): number {
  if (!LED_WALL.test(item.name)) return 0;
  const wide = /(\d+(?:\.\d+)?)\s*['’′]\s*W?\s*[x×]/i.exec(item.name);
  if (!wide) return 0;
  const whole = Number(wide[1]) * UNITS_PER_FOOT;
  const own = Math.hypot(item.width, item.depth);
  const columns = Math.round((whole / UNITS_PER_FOOT) * 0.6096);
  return columns >= 3 && own < whole / 2 && own < 4 * UNITS_PER_FOOT ? columns : 0;
}
