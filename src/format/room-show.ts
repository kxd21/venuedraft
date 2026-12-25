/**
 * The Room App show folder: show.json beside an optional room.glb.
 *
 * The Room App (a Mac app) plays live video on the screens of a 3D show room.
 * It needs the room's size and, for each screen, where its picture is, how big
 * it is and how many pixels it has. This file is the part of that export with
 * no 3D in it: names, lasting ids, pixels and the JSON itself. The geometry
 * comes from src/renderer/src/room-export.ts.
 *
 * Coordinates are the Room App's: meters, +x house left, +y up, +z upstage,
 * with 0,0,0 on the floor in the middle of the room.
 */

import { PANEL_TYPES, panelSpec, type PanelSpec } from './led.js';

export const ROOM_SHOW_FORMAT = 'venuedraft-room';
export const ROOM_SHOW_VERSION = 1;
export const ROOM_SHOW_FILE = 'show.json';
export const ROOM_MODEL_FILE = 'room.glb';

export type RoomScreenKind = 'led' | 'monitor' | 'projection';
/** Which side of the plan the stage is at ("bottom" is the plan's own front). */
export type StageEnd = 'top' | 'bottom' | 'left' | 'right';
export type Pixels = [number, number];

/** What the plan keeps about a screen, saved with its other hand-set details. */
export interface ScreenRecord {
  /** Lasting id, given the first time the screen is exported. Survives moves and renames. */
  id?: string;
  /** The name it was exported under, and the plan name that came from. */
  name?: string;
  from?: string;
  /** Typed by the user: wins over everything else. */
  pixels?: Pixels;
  /** The typed pixels are a stand-in until the real ones are known. */
  notFinal?: boolean;
  /** The LED panel it is built from. */
  panel?: string;
  columns?: number;
  rows?: number;
  /** Left out of the last export (true), or put in though small ones usually are not (false). */
  skip?: boolean;
}

/** What the plan knows about one item, for the export. */
export interface ScreenFacts {
  nodeId: number;
  record?: ScreenRecord;
  /** The definition's note, where older LED walls keep their pixels. */
  notes?: string;
  /** Somebody marked this item's place as a guess. */
  guessed?: boolean;
}

/** Whether the Room App on this computer can open a show: "old" is before 0.3. */
export interface RoomAppStatus {
  state: 'ready' | 'old' | 'none';
  version?: string;
}

export interface RoomShowInfo {
  show?: string;
  venue?: string;
  screens: ScreenFacts[];
}

/** One screen as the 3D room stands it up. */
export interface ScreenGeometry {
  /** The plan items it is made of (an old curved wall is several). */
  nodeIds: number[];
  /** Its name on the plan. */
  label: string;
  kind: RoomScreenKind;
  role?: 'audience' | 'presenter';
  /** Floor line of the picture, viewer's left to right, [x, z]. */
  path: Array<[number, number]>;
  bottom: number;
  height: number;
  /** Degrees the picture leans back from upright. */
  tilt?: number;
  /** What the 3D room had to guess. */
  assumed: Assumed[];
}

/** Something about a screen nobody measured or typed. */
export type Assumed = 'pixels' | 'place' | 'bottom' | 'height' | 'tilt';

/** In the words the Room App shows its operator, in the order they matter. */
export const ASSUMED_WORDS: Record<Assumed, string> = {
  pixels: 'pixel size',
  place: 'position in the room',
  bottom: 'height off the floor',
  height: 'picture height',
  tilt: 'tilt',
};
export const assumedWords = (assumed: readonly Assumed[]): string[] =>
  (Object.keys(ASSUMED_WORDS) as Assumed[]).filter((k) => assumed.includes(k)).map((k) => ASSUMED_WORDS[k]);

/** A screen ready to export, as the dialog lists it. */
export interface RoomScreen extends ScreenGeometry {
  id: string;
  name: string;
  pixels: Pixels;
  /** Where the pixels came from; "guess" is flagged in the file. */
  pixelsFrom: 'typed' | 'panels' | 'guess';
  tile?: Pixels;
  /** Ticked for export. */
  include: boolean;
}

export interface RoomShowSurface {
  id: string;
  name: string;
  kind: RoomScreenKind;
  role?: 'audience' | 'presenter';
  resolution_px: Pixels;
  path_m: Array<[number, number]>;
  bottom_m: number;
  height_m: number;
  tilt_deg?: number;
  tile_px?: Pixels;
  assumed?: string[];
}

export interface RoomShow {
  format: typeof ROOM_SHOW_FORMAT;
  version: typeof ROOM_SHOW_VERSION;
  /** Lasting id of the show, whatever it is called (CompanionDocument.showId). */
  show_id?: string;
  show?: string;
  venue?: string;
  room: { glb?: string; width_m: number; depth_m: number };
  surfaces: RoomShowSurface[];
}

/** Millimeters are as fine as a plan goes. */
const mm = (v: number): number => {
  const r = Math.round(v * 1000) / 1000;
  return r === 0 ? 0 : r;
};

/**
 * A screen's name without its size and bend, so the name stays the same when
 * the wall grows by a column: "SL LED Wing 13.1' W x 14.8' H Curved -68°" is
 * "SL LED Wing".
 */
export function plainScreenName(label: string): string {
  const length = String.raw`\d+(?:\.\d+)?\s*(?:['’"”″′]|ft\b|feet\b|in\b|mm\b|m\b)?`;
  const plain = label
    .replace(/\bcurved?\s*-?\d+(?:\.\d+)?\s*(?:°|deg\b|degrees?\b)/gi, ' ')
    .replace(new RegExp(String.raw`${length}\s*w?\s*[x×]\s*${length}\s*h?(?![\w])`, 'gi'), ' ')
    .replace(/\s*\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s·,-]+|[\s·,-]+$/g, '');
  return plain || label.trim() || 'Screen';
}

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/"/g, 'in')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'screen';

function freeName(base: string, taken: Set<string>, join: string): string {
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}${join}${n}`;
  taken.add(name.toLowerCase());
  return name;
}

/** "3672×1944 px" in an LED wall's note, and the panel beside it. */
function noteFacts(notes: string | undefined): { pixels?: Pixels; panel?: PanelSpec } {
  if (!notes) return {};
  const px = /(\d{2,5})\s*[x×]\s*(\d{2,5})\s*px\b/i.exec(notes);
  const panel = PANEL_TYPES.find((p) => notes.includes(p.label));
  return { ...(px ? { pixels: [Number(px[1]), Number(px[2])] as Pixels } : {}), ...(panel ? { panel } : {}) };
}

export const isPixels = (v: unknown): v is Pixels =>
  Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 1 && n <= 100_000);

export function pathLength(path: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  for (let i = 1; i < path.length; i++) sum += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  return sum;
}

function pixelsOf(
  geo: ScreenGeometry,
  facts: ScreenFacts | undefined,
  usual: PanelSpec | undefined,
): Pick<RoomScreen, 'pixels' | 'pixelsFrom' | 'tile'> {
  const record = facts?.record;
  const note = noteFacts(facts?.notes);
  const panel = (record?.panel ? panelSpec(record.panel) : undefined) ?? note.panel;
  const tile: Pixels | undefined = panel ? [panel.pixelsWide, panel.pixelsHigh] : undefined;
  if (record?.pixels) {
    // Typed pixels that are not whole panels mean it is not that panel after all.
    const fits = tile && record.pixels[0] % tile[0] === 0 && record.pixels[1] % tile[1] === 0;
    return { pixels: record.pixels, pixelsFrom: 'typed', ...(fits ? { tile } : {}) };
  }
  if (panel && record?.columns && record.rows) {
    return { pixels: [record.columns * panel.pixelsWide, record.rows * panel.pixelsHigh], pixelsFrom: 'panels', tile };
  }
  if (note.pixels) return { pixels: note.pixels, pixelsFrom: 'panels', ...(tile ? { tile } : {}) };
  const width = pathLength(geo.path);
  if (geo.kind === 'led') {
    // Most likely the same panel as the plan's other walls.
    const like = panel ?? usual ?? PANEL_TYPES[0]!;
    const columns = Math.max(1, Math.round((width * 1000) / like.widthMm));
    const rows = Math.max(1, Math.round((geo.height * 1000) / like.heightMm));
    return { pixels: [columns * like.pixelsWide, rows * like.pixelsHigh], pixelsFrom: 'guess' };
  }
  const high = geo.height > 0 && width > 0 ? Math.round((1920 * geo.height) / width / 2) * 2 : 1080;
  // A 16:9 picture less its frame is still 1080 lines.
  return { pixels: [1920, Math.abs(high - 1080) <= 60 ? 1080 : Math.max(2, high)], pixelsFrom: 'guess' };
}

/** A wall drawn as several pieces side by side: each knows only its own pixels. */
function piecesPixels(geo: ScreenGeometry, pieces: Array<ScreenFacts | undefined>, usual: PanelSpec | undefined): ReturnType<typeof pixelsOf> {
  const typed = pieces.find((p) => p?.record?.pixels);
  if (typed) return pixelsOf(geo, typed, usual);
  const each = pieces.map((p) => pixelsOf(geo, p, usual));
  const first = each[0]!;
  if (each.some((p) => p.pixelsFrom === 'guess' || p.pixels[1] !== first.pixels[1])) return pixelsOf(geo, undefined, usual);
  const together: Pixels = [each.reduce((sum, p) => sum + p.pixels[0], 0), first.pixels[1]];
  // Some plans note the whole wall's pixels on every piece. The wall's own
  // shape says which it is: LED pixels are square.
  const shape = pathLength(geo.path) / geo.height;
  const off = (px: Pixels) => Math.abs(Math.log((px[0] / px[1]) / shape));
  return { ...first, pixels: off(first.pixels) < off(together) ? first.pixels : together };
}

/** Monitors on desks and in racks are the crew's: left out unless somebody ticks them. */
const DESK_MONITOR_M = 0.8;
const isDeskMonitor = (geo: ScreenGeometry): boolean => geo.kind === 'monitor' && geo.role !== 'presenter' && pathLength(geo.path) < DESK_MONITOR_M;

/** Changes to one screen before it is exported. */
export interface ScreenChoice {
  /** Its id or name in the export, or the id of the item on the plan. */
  screen: string | number;
  include?: boolean;
  pixels?: Pixels;
  /** false: these pixels are a stand-in, and the Room App says so. */
  final?: boolean;
}

export function applyChoices(screens: RoomScreen[], choices: ScreenChoice[]): RoomScreen[] {
  const next = screens.map((s) => ({ ...s }));
  for (const choice of choices) {
    const want = String(choice.screen).trim().toLowerCase();
    const hit =
      typeof choice.screen === 'number'
        ? next.find((s) => s.nodeIds.includes(choice.screen as number))
        : (next.find((s) => s.id.toLowerCase() === want) ?? next.find((s) => s.name.toLowerCase() === want));
    if (!hit) throw new Error(`no screen "${choice.screen}": the plan's screens are ${next.map((s) => s.name).join(', ') || 'none'}`);
    if (choice.include != null) hit.include = choice.include;
    // In place of the old one: a tile size the new pixels do not fit has to go.
    if (choice.pixels || choice.final != null) next[next.indexOf(hit)] = withPixels(hit, choice.pixels ?? hit.pixels, choice.final);
  }
  return next;
}

/** Typed pixels that are only a stand-in for now. */
export const isNotFinal = (screen: RoomScreen): boolean => screen.pixelsFrom === 'typed' && screen.assumed.includes('pixels');

/**
 * How much wider (or, below 0, narrower) than its pixels a wall shows its
 * picture, in percent. LED pixels are square, so anything else means the
 * pixels or the wall's size are not the real ones. 0 when they agree.
 */
export function stretchOf(screen: RoomScreen): number {
  if (screen.kind !== 'led' || screen.pixelsFrom === 'guess' || !(screen.height > 0)) return 0;
  const percent = Math.round(((pathLength(screen.path) / screen.height) * (screen.pixels[1] / screen.pixels[0]) - 1) * 100);
  return Math.abs(percent) < 4 ? 0 : percent;
}

/** The screen with pixels somebody typed. */
export function withPixels(screen: RoomScreen, pixels: Pixels, final = true): RoomScreen {
  const same = screen.pixels[0] === pixels[0] && screen.pixels[1] === pixels[1];
  if (same && final && screen.pixelsFrom !== 'guess' && !isNotFinal(screen)) return screen;
  const { tile, ...rest } = screen;
  const fits = tile && pixels[0] % tile[0] === 0 && pixels[1] % tile[1] === 0;
  return { ...rest, ...(fits ? { tile } : {}), pixels, pixelsFrom: 'typed', assumed: [...screen.assumed.filter((f) => f !== 'pixels'), ...(final ? [] : (['pixels'] as const))] };
}

/**
 * Gives every screen its name, id and pixels. Screens exported before keep the
 * id they had, and keep their name unless the plan's name for them changed.
 */
export function nameScreens(geometry: ScreenGeometry[], facts: ScreenFacts[]): RoomScreen[] {
  const byNode = new Map(facts.map((f) => [f.nodeId, f] as const));
  const rows = geometry.map((geo) => {
    const own = geo.nodeIds.map((id) => byNode.get(id)).filter((f): f is ScreenFacts => !!f);
    const record = own.find((f) => f.record?.id)?.record ?? own.find((f) => f.record)?.record;
    const lead = own.find((f) => f.record === record) ?? own[0];
    return { geo, own, lead, plain: plainScreenName(geo.label), record };
  });
  const names = new Set<string>();
  const ids = new Set<string>();
  // Screens exported before go first, so a new one never takes their name or id.
  // A copy made outside the app can carry its source's id: the first keeps it.
  const kept = rows.map(({ plain, record }) => {
    const id = record?.id && !ids.has(record.id.toLowerCase()) ? record.id : undefined;
    if (id) ids.add(id.toLowerCase());
    const name = id && record?.name && record.from === plain && !names.has(record.name.toLowerCase()) ? record.name : undefined;
    if (name) names.add(name.toLowerCase());
    return { id, name };
  });
  const usual = rows.map((r) => (r.lead?.record?.panel ? panelSpec(r.lead.record.panel) : noteFacts(r.lead?.notes).panel)).find(Boolean);
  return rows.map(({ geo, own, lead, plain }, i) => {
    const name = kept[i]!.name ?? freeName(plain, names, ' ');
    const id = kept[i]!.id ?? freeName(slug(name), ids, '-');
    const px = geo.nodeIds.length > 1 ? piecesPixels(geo, geo.nodeIds.map((n) => byNode.get(n)), usual) : pixelsOf(geo, lead, usual);
    const assumed = new Set(geo.assumed);
    if (own.some((f) => f.guessed)) for (const field of ['place', 'bottom', 'height'] as const) assumed.add(field);
    if (px.pixelsFrom === 'guess' || (px.pixelsFrom === 'typed' && own.some((f) => f.record?.notFinal))) assumed.add('pixels');
    const skip = own.find((f) => f.record?.skip != null)?.record?.skip;
    return { ...geo, ...px, id, name, assumed: [...assumed], include: skip == null ? !isDeskMonitor(geo) : !skip };
  });
}

/** The record to keep on the plan for an exported screen. */
export function recordFor(screen: RoomScreen): ScreenRecord {
  const usual = !isDeskMonitor(screen);
  return {
    ...(screen.include === usual ? {} : { skip: !screen.include }),
    id: screen.id,
    name: screen.name,
    from: plainScreenName(screen.label),
    ...(screen.pixelsFrom === 'typed' ? { pixels: screen.pixels } : {}),
    ...(isNotFinal(screen) ? { notFinal: true } : {}),
  };
}

export function buildRoomShow(input: {
  show?: string;
  venue?: string;
  width: number;
  depth: number;
  model: boolean;
  screens: RoomScreen[];
}): RoomShow {
  return {
    format: ROOM_SHOW_FORMAT,
    version: ROOM_SHOW_VERSION,
    ...(input.show ? { show: input.show } : {}),
    ...(input.venue ? { venue: input.venue } : {}),
    room: { ...(input.model ? { glb: ROOM_MODEL_FILE } : {}), width_m: mm(input.width), depth_m: mm(input.depth) },
    surfaces: input.screens.filter((s) => s.include).map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      ...(s.role ? { role: s.role } : {}),
      resolution_px: s.pixels,
      path_m: s.path.map(([x, z]) => [mm(x), mm(z)] as [number, number]),
      bottom_m: mm(s.bottom),
      height_m: mm(s.height),
      ...(s.tilt ? { tilt_deg: Math.round(s.tilt * 10) / 10 } : {}),
      ...(s.tile ? { tile_px: s.tile } : {}),
      ...(s.assumed.length ? { assumed: assumedWords(s.assumed) } : {}),
    })),
  };
}

/** Reads a saved or sent screen record, dropping anything that is not one. */
export function parseScreenRecord(value: unknown): ScreenRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const out: ScreenRecord = {};
  for (const key of ['id', 'name', 'from', 'panel'] as const) {
    const text = raw[key];
    if (typeof text === 'string' && text.trim() && text.length <= 200) out[key] = text;
  }
  for (const key of ['columns', 'rows'] as const) {
    const n = raw[key];
    if (typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 10_000) out[key] = n;
  }
  if (typeof raw.skip === 'boolean') out.skip = raw.skip;
  if (raw.notFinal === true) out.notFinal = true;
  if (isPixels(raw.pixels)) out.pixels = [raw.pixels[0], raw.pixels[1]];
  return Object.keys(out).length ? out : undefined;
}
