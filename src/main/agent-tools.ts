/**
 * What each assistant tool does inside the running app.
 *
 * Nothing here edits a document directly. Every change goes through the same
 * IPC handler a click in the window uses (`invoke`), so an assistant gets the
 * app's door-to-wall snapping, inventory symbols, seating solver, round-trip
 * gate and Undo for free, and cannot do anything the user could not.
 *
 * The only job of this file is translation: feet measured from the room's
 * top-left corner in, logical units (tenths of an inch, sheet origin) out, and
 * short, plain results back that a model can reason about.
 */

import { suggestQuickStartForGuests } from '../format/quick-start.js';
import { loupedeckLayout } from '../shell/loupedeck-layout.js';
import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import type { Session } from './session.js';
import { UNITS_PER_FOOT, type RVNode } from '../format/rv.js';
import { arcChord, arcLengthFor, HD_PANEL, PANEL_TYPES, panelSpec, panelsForPixels, parsePixels, type LedWingRequest } from '../format/led.js';
import { facingClockwiseDegrees, measureNode, nodeCentre, orientedExtent, separatePieces } from '../format/edit.js';
import { buildSchedule } from '../format/schedule.js';
import { feetToUnits, unitsToFeet, type BridgeCallReply } from '../agent/protocol.js';
import { gearGroup, gearGroupRank } from '../inventory/groups.js';
import { LINE_ARRAY, MAX_LINE_ARRAY_BOXES, lineArrayBoxes, mountingOf, withLineArrayBoxes } from '../inventory/mounting.js';
import { AGENT_GUIDE } from '../agent/guide.js';
import { JOINT_FAMILIES, collectJointItems, connectedRun, nextSectionOffset, joinedJoints } from '../renderer/src/item-joints.js';
import {
  SCREEN_ASPECTS,
  checkScreen,
  footLamberts,
  imageSize,
  minimumImageHeight,
  stockScreenWidth,
  type ViewingRule,
} from '../format/projection.js';
import { PROJECTORS } from '../format/projector-lenses.js';
import { findSavedView, parseSavedViews } from '../format/saved-views.js';
import { seatIssue } from '../format/readiness.js';
import { classifyFurnitureName, countFurniture } from '../renderer/src/furniture-counts.js';
import { readRoom } from '../renderer/src/gear3d/placement.js';
import { showHealth } from '../renderer/src/gear3d/show-health.js';
import { findBackwardDrawings, findDuplicateItems } from '../format/fix-show.js';
import { findShowFixes, fixCount, type ShowFixes } from './fix-plan.js';
import { ITEM_SOURCES, SCHEDULE_FIELDS, SOURCE_FIELD, type ItemSource, type ScheduleEntry } from '../format/schedule.js';
import { mainWallOf, planPerimeter, SIDES, type Side } from '../format/perimeter.js';
import { cleanSets, isInSet, neverTogether, setNames } from '../format/sets.js';
import { focalPxToLens, meetSightLines, mirrorSightLine, photoPointHeight, photoPointToPlan, projectPoint, sightLine, solvePhoto, type PhotoMark, type SightLine } from '../format/photo-match.js';
import { coverHalfTan, photoSvg, type PhotoLayers, type PlanBox } from './photo-overlay.js';
import { scheduleEntriesById, setItemSources } from './schedule-metadata.js';
import { toCsv, walkItems, type GearItem, type GearList } from '../gear/model.js';
import { compareNames, GENERIC_ROW_WORDS, isModelToken, matchScore, searchTokens } from '../gear/match.js';
import { sameGear } from '../gear/same-gear.js';
import { drawnFromAbove } from '../inventory/match.js';
import { compactReconcile, notWorthDrawing, pullRows, type ReconcileReport } from '../gear/reconcile.js';
import { releasesUpTo } from '../update/changelog.js';
import { AI_FEATURES } from '../agent/coverage.js';
import { floorMembership, itemLevels, placedItems, planCeiling } from './plan-model.js';
import { isFlownPipe, pipeName, pipeRating, pipeTrimFt, pipeUndersideFt, pipeWeight, valancePieces } from '../inventory/flown-pipe.js';
import { CATEGORY_LABELS, classify } from '../inventory/classify.js';
import { kindForWords } from '../inventory/classify.js';
import { kindOf, ratingFor, spaceWarnings, spatialCheck, weightOf, type Conflict, type SpatialItem } from '../format/load-check.js';
import { worldAabb } from './overlap-check.js';
import { suggestKit, type KitCandidate } from '../format/kit-fit.js';
import { assumedWords, isPixels, stretchOf, type RoomScreen, type RoomShow } from '../format/room-show.js';
import type { ShowBrief } from '../format/show-brief.js';
import type { FloorsInfo } from '../format/floors.js';
import { showGear } from '../gear/show-gear.js';
import { displayStand } from '../format/display-stand.js';
import { standDisplay } from '../renderer/src/elevation-profiles.js';
import { gearModel } from '../renderer/src/gear-models.js';
import { PHONE_LENS_MM, STANDING_EYE_FT, describePose, lensFovDeg, photoCameraPose, type PhotoLook } from '../renderer/src/photo-camera.js';

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const VIEW_MODES = new Set(['top', 'front', 'side', '3d']);

export interface AgentHostContext {
  /** Runs a registered IPC handler as if the window had called it. */
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  session(): Session | null;
  capturePng(): Promise<Buffer | null>;
  /** Shows a document the handlers returned; `opened` means a different plan. */
  showDoc(doc: unknown, opened: boolean): void;
  /**
   * Opens a plan file the assistant named. The window's own `file:open` only
   * accepts paths the user picked in a dialog, so this is its own door: it
   * still asks before discarding unsaved work, and only opens plan files.
   */
  openPlan(path: string): Promise<{ path?: string } | null>;
  /** Asks the window about state only it holds: layers, selection, view, the drawn sheet. */
  ui?(op: string, args: Record<string, unknown>): Promise<unknown>;
  /** Draws an SVG to a PNG of the given width. */
  rasterize?(svg: string, width: number): Promise<Buffer>;
  /** Checks and normalises a path an assistant wants written, adding the extension. */
  outputPath?(path: unknown, extension: string): string;
  writeFile?(path: string, data: string | Buffer): Promise<void>;
  printPdf?(request: Record<string, unknown>, path: string): Promise<{ fits: boolean; pages: number }>;
  /** Prints a self-contained HTML page to PDF. */
  printHtml?(html: string, path: string): Promise<void>;
  dxf?(): { text: string; blocks?: number; inserts?: number; loose?: number };
  scheduleCsv?(): Promise<string>;
  /** Pull sheet, hang plot (CSV) or plan report (Markdown), counted against the stock the user owns. */
  paperwork?(kind: 'pull-sheet' | 'hang-plot' | 'report', show?: Record<string, string | undefined>): Promise<string>;
  /** Crew packet PDF (cover, info, plan, Front/Side, signal flow, patch list, pull sheet). */
  crewPacket?(request: {
    sections?: string[];
    planSvg?: string;
    elevations?: Array<{ label: string; dataUrl: string }>;
    company?: string;
    path: string;
  }): Promise<{ ok: boolean; reason?: string; path?: string; sections?: string[]; skipped?: Array<{ section: string; reason: string }> }>;
  /** Pull sheet PDF in the company's standard layout. */
  gearListPdf?(path: string, listIndex: number): Promise<string>;
  pullSheetPdf?(path: string, company?: string): Promise<{ ok: boolean; reason?: string; path?: string; lines?: number }>;
  savePlanAs?(path: string): Promise<{ ok: boolean; reason?: string; path?: string; cancelled?: boolean }>;
  /** Drops the open plan's unsaved changes: back to the saved file, with a version kept first. */
  discardChanges?(): Promise<{ ok: boolean; reason?: string; [key: string]: unknown }>;
  commands?(): Array<{ id: string; title: string; section?: string }>;
  runCommand?(id: string): Promise<{ ok: boolean; reason?: string }>;
  /** Lets the handlers read a file the assistant named (they only read files the user picked or allowed). */
  allowFile?(path: string, extensions: string[]): string;
  /**
   * Part of a photo, the right way up, as a JPEG data URL. `region` and the
   * size returned are in the pixels of the whole photo at PHOTO_LONG_SIDE.
   */
  photo?(
    path: string,
    region: { x1: number; y1: number; x2: number; y2: number } | null,
    maxPx: number,
  ): Promise<{ href: string; width: number; height: number; lensMm?: number }>;
  /** Any picture as a smaller JPEG data URL. */
  shrinkPicture?(png: Buffer, maxPx: number): { href: string; width: number; height: number };
  /** The open gear list document (Gear tab), or null. */
  /** What was lost because the file beside the plan is missing or older than it (heights, aims). */
  sidecarWarning?(): string | null;
  /** Undo steps the assistant's last calls take, or why that cannot be said. */
  callSteps?(calls: number): { steps: number; tools: string[] } | { reason: string };
  gearState?(): { path?: string; dirty: boolean; lists: GearList[] } | null;
  /** Objects that travel with this one (stage and its stairs, stacks). */
  linked?(id: number): number[];
}

interface EditReply {
  ok: boolean;
  reason?: string;
  created?: number[];
  placed?: number;
  note?: string;
  text?: string;
  method?: string;
  drawnAs?: string;
  standIn?: boolean;
  warnings?: string[];
  buildList?: unknown;
  path?: string;
  cancelled?: boolean;
  hanging?: number[];
  doc?: unknown;
}

/**
 * The room as the user sees it on screen.
 *
 * Plans store y pointing UP the sheet (the canvas flips it), so the top-left
 * corner on screen is (minX, maxY) and feet "down" are negative logical y.
 */
interface Frame {
  originX: number;
  originY: number;
  widthFt: number | null;
  depthFt: number | null;
}

function frameOf(session: Session | null): Frame {
  const extent = session?.scene.roomExtent;
  if (!extent) return { originX: 0, originY: 0, widthFt: null, depthFt: null };
  return {
    originX: extent.minX,
    originY: extent.maxY,
    widthFt: unitsToFeet(extent.maxX - extent.minX),
    depthFt: unitsToFeet(extent.maxY - extent.minY),
  };
}

const hundredths = (feet: number) => Math.round(feet * 100) / 100;

/** A clash as assistants read plans: feet from the room's top-left corner, never the file's own units. */
const clashInFeet = (frame: Frame) => ({ x, y, sitOn, ...clash }: Conflict) => ({
  ...clash,
  xFt: hundredths(unitsToFeet(x - frame.originX)),
  yFt: hundredths(unitsToFeet(frame.originY - y)),
  ...(sitOn ? { sitOn: { id: sitOn.id, name: sitOn.name, onName: sitOn.onName, heightFt: hundredths(unitsToFeet(sitOn.heightUnits)) } } : {}),
});

/** Where a side of the room really is, feet. Null when no wall runs along that side. */
function roomSide(session: Session, frame: Frame, side: Side): { at: number; from: number; to: number } | null {
  const walls = readRoom(session.scene).walls.map((w) => ({
    x1: unitsToFeet(w.x0 - frame.originX),
    y1: unitsToFeet(frame.originY - w.y0),
    x2: unitsToFeet(w.x1 - frame.originX),
    y2: unitsToFeet(frame.originY - w.y1),
  }));
  return mainWallOf(walls, side, { widthFt: frame.widthFt ?? 0, depthFt: frame.depthFt ?? 0 });
}

/** Files match_photo accepts (HEIC gets a reason of its own). */
const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.dng', '.heic'];

/** Files trace_image accepts. */
const TRACE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.pdf']);

/** set_view arguments that place the photo-match camera. */
const PHOTO_KEYS = ['xFt', 'yFt', 'heightFt', 'lookAtXFt', 'lookAtYFt', 'lookAtHeightFt', 'tiltDeg', 'lensMm', 'fovDeg'];

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function requireNumbers(args: Record<string, unknown>, keys: string[]): void {
  const missing = keys.filter((key) => !finite(args[key]));
  if (missing.length) throw new Error(`${missing.join(', ')} must be numbers (feet)`);
}

/** add_led_wall's wings, checked: columns is the one thing they need. */
function wingsOf(raw: unknown): LedWingRequest | undefined {
  if (raw == null || raw === false) return undefined;
  if (typeof raw !== 'object') throw new Error('wings must be an object, e.g. {"columns": 12, "curveDeg": 20}');
  const w = raw as Record<string, unknown>;
  const known = ['columns', 'rows', 'curveDeg', 'overlapFt', 'walkGapFt', 'angleDeg'];
  const extra = Object.keys(w).filter((key) => !known.includes(key));
  if (extra.length) throw new Error(`wings does not take ${extra.join(', ')} (it takes ${known.join(', ')})`);
  if (!finite(w.columns) || w.columns < 1) throw new Error('wings.columns must be a number of panels across each wing');
  for (const key of known) if (w[key] != null && !finite(w[key])) throw new Error(`wings.${key} must be a number`);
  return {
    columns: Math.floor(w.columns),
    rows: finite(w.rows) ? Math.max(1, Math.floor(w.rows)) : undefined,
    curveDeg: finite(w.curveDeg) ? Math.max(-180, Math.min(180, w.curveDeg)) : undefined,
    overlapFt: finite(w.overlapFt) ? w.overlapFt : undefined,
    walkGapFt: finite(w.walkGapFt) ? Math.max(0, w.walkGapFt) : undefined,
    angleDeg: finite(w.angleDeg) ? Math.max(-90, Math.min(90, w.angleDeg)) : undefined,
  };
}

function idList(raw: unknown): number[] {
  // A lone id is what an assistant most often sends for one object.
  if (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) raw = [raw];
  if (!Array.isArray(raw) || !raw.length) throw new Error('ids must be a non-empty list of object ids from get_plan');
  return raw.map((value) => {
    const id = Number(value);
    if (!Number.isSafeInteger(id)) throw new Error(`not an object id: ${String(value)}`);
    return id;
  });
}

function nameOf(node: RVNode): string | undefined {
  if (node.cls === 'RVLabel' && node.labels.length >= 2) return node.labels[1];
  return node.labels.find((s) => !/^(Arial|Times|Courier|Helvetica|Tahoma|Verdana|Symbol)/i.test(s));
}

const optionalFeet = (value: unknown): number | undefined => (finite(value) ? feetToUnits(value) : undefined);

function roomSpec(args: Record<string, unknown>): Record<string, unknown> {
  const shape = typeof args.shape === 'string' ? args.shape : 'rectangle';
  const spec: Record<string, unknown> = { shape };
  if (shape === 'circle') {
    const diameter = finite(args.diameterFt) ? args.diameterFt : finite(args.widthFt) ? args.widthFt : undefined;
    if (!finite(diameter)) throw new Error('a circle room needs diameterFt');
    spec.diameter = feetToUnits(diameter);
    return spec;
  }
  requireNumbers(args, ['widthFt', 'depthFt']);
  spec.width = feetToUnits(args.widthFt);
  spec.depth = feetToUnits(args.depthFt);
  if (finite(args.cornerRadiusFt)) spec.cornerRadius = feetToUnits(args.cornerRadiusFt);
  if (finite(args.notchWidthFt)) spec.notchWidth = feetToUnits(args.notchWidthFt);
  if (finite(args.notchDepthFt)) spec.notchDepth = feetToUnits(args.notchDepthFt);
  return spec;
}

const KIND_NAMES: Record<string, string> = {
  RVSegmentLine: 'line',
  RVSegmentArc: 'arc',
  RVSegmentRect: 'rectangle',
  RVSegmentPoly: 'polyline',
  RVDimensionLine: 'dimension',
  RVGeometry: 'drawing',
  RVLabel: 'text',
  RVWalls: 'walls',
  RVRoom: 'room',
  RVRegion: 'region',
};

type Box = { minX: number; minY: number; maxX: number; maxY: number };

/**
 * Where each object is DRAWN, by id: the box round its primitives.
 *
 * A node's own bounds can be stale or measured from its insertion corner (a
 * 60" round read 5 ft off its circle), so positions an assistant reads and
 * sets go by what is on screen instead.
 */
function drawnBoxes(session: Session): Map<number, Box> {
  const cached = drawnCache.get(session.scene);
  if (cached) return cached;
  const boxes = new Map<number, Box>();
  for (const p of session.scene.primitives) {
    if (p.type === 'text') continue;
    let box = boxes.get(p.selectId);
    for (let i = 0; i + 1 < p.pts.length; i += 2) {
      const x = p.pts[i]!;
      const y = p.pts[i + 1]!;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (!box) {
        box = { minX: x, minY: y, maxX: x, maxY: y };
        boxes.set(p.selectId, box);
      } else {
        box.minX = Math.min(box.minX, x);
        box.minY = Math.min(box.minY, y);
        box.maxX = Math.max(box.maxX, x);
        box.maxY = Math.max(box.maxY, y);
      }
    }
  }
  drawnCache.set(session.scene, boxes);
  return boxes;
}
const drawnCache = new WeakMap<object, Map<number, Box>>();

/** The centre of an object as drawn, falling back to its stored bounds. */
function drawnCentre(session: Session | null, node: RVNode): { x: number; y: number } {
  const box = session ? drawnBoxes(session).get(node.id) : undefined;
  if (box) return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  return (
    nodeCentre(node) ?? { x: (node.bounds.left + node.bounds.right) / 2, y: (node.bounds.top + node.bounds.bottom) / 2 }
  );
}

let describing: Session | null = null;

/** Which way an item faces, clockwise on screen, 0 to 359. */
function facingDegrees(node: RVNode): number | undefined {
  const facing = facingClockwiseDegrees(node);
  if (facing == null) return undefined;
  return ((Math.round(facing) % 360) + 360) % 360;
}

/** One object as an assistant sees it: where it is and how big, in feet. */
function describeObject(node: RVNode, frame: Frame, layer?: string): Record<string, unknown> {
  const size = measureNode(node);
  const centre = drawnCentre(describing, node);
  const name = nameOf(node);
  return {
    id: node.id,
    name,
    // Unnamed pieces are loose drawing: say what they are instead of nothing.
    kind: name ? undefined : KIND_NAMES[node.cls] ?? node.cls.replace(/^RV/, ''),
    layer,
    xFt: unitsToFeet(centre.x - frame.originX),
    yFt: unitsToFeet(frame.originY - centre.y),
    widthFt: unitsToFeet(size.width),
    depthFt: unitsToFeet(size.height),
    // Clockwise on screen, the same sense place_items and set_object take.
    rotationDeg: facingDegrees(node),
    // One line-array hang: the boxes its name gives (set_object boxes sets them).
    boxes: name ? (lineArrayBoxes(name) ?? undefined) : undefined,
  };
}

/** How many of each named thing the plan holds, by object, not by drawn piece. */
function tally(session: Session): Map<string, number> {
  const counts = new Map<string, number>();
  const seen = new Set<number>();
  for (const primitive of session.scene.primitives) {
    if (seen.has(primitive.selectId)) continue;
    seen.add(primitive.selectId);
    const node = session.index.byId.get(primitive.selectId);
    if (!node) continue;
    const name = nameOf(node) ?? node.cls.replace(/^RV/, '');
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return counts;
}

/**
 * What an edit did, so an assistant need not call get_plan after every step:
 * counts that went up or down by name, and the new objects themselves.
 */
function describeChanges(
  before: Map<string, number>,
  session: Session,
  created: number[] | undefined,
): Record<string, unknown> {
  const after = tally(session);
  const added: Record<string, number> = {};
  const removed: Record<string, number> = {};
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const delta = (after.get(name) ?? 0) - (before.get(name) ?? 0);
    if (delta > 0) added[name] = delta;
    if (delta < 0) removed[name] = -delta;
  }
  const frame = frameOf(session);
  describing = session;
  // Only what is on the plan: a new kind of item also stores its symbol, and
  // that is not a second object sitting in the middle of the room.
  const onPlan = new Set(session.scene.primitives.map((p) => p.selectId));
  const fresh = (created ?? [])
    .filter((id) => onPlan.has(id))
    .map((id) => session.index.byId.get(id))
    .filter((node): node is RVNode => node != null);
  return {
    added: Object.keys(added).length ? added : undefined,
    removed: Object.keys(removed).length ? removed : undefined,
    newObjects: fresh.length && fresh.length <= 20 ? fresh.map((node) => describeObject(node, frame)) : undefined,
    objectsOnPlan: [...after.values()].reduce((sum, n) => sum + n, 0),
    unsavedChanges: session.dirty,
  };
}

/** The plan as an assistant needs to see it: compact, in feet. */
function describePlan(session: Session, args: Record<string, unknown>) {
  describing = session;
  const frame = frameOf(session);
  const needle = typeof args.nameContains === 'string' ? args.nameContains.toLowerCase() : null;
  const limit = finite(args.limit) && args.limit >= 0 ? Math.min(1000, Math.floor(args.limit)) : 150;
  const offset = finite(args.offset) && args.offset > 0 ? Math.floor(args.offset) : 0;
  const near =
    finite(args.nearXFt) && finite(args.nearYFt)
      ? { x: args.nearXFt, y: args.nearYFt, r: finite(args.radiusFt) && args.radiusFt > 0 ? args.radiusFt : 5 }
      : null;

  const seen = new Set<number>();
  const objects: Array<Record<string, unknown>> = [];
  let total = 0;
  let matched = 0;
  for (const primitive of session.scene.primitives) {
    if (seen.has(primitive.selectId)) continue;
    seen.add(primitive.selectId);
    const node = session.index.byId.get(primitive.selectId);
    if (!node) continue;
    total++;
    const name = nameOf(node);
    if (needle && !(name ?? '').toLowerCase().includes(needle)) continue;
    if (!near && (matched >= offset + limit || matched < offset)) {
      matched++;
      continue;
    }
    const described = describeObject(node, frame, String(primitive.discipline ?? primitive.layer));
    if (near && Math.hypot(Number(described.xFt) - near.x, Number(described.yFt) - near.y) > near.r) continue;
    matched++;
    if (matched <= offset || objects.length >= limit) continue;
    objects.push(described);
  }
  const schedule = buildSchedule(session.loaded.document);
  return {
    file: session.path,
    name: session.loaded.name,
    unsavedChanges: session.dirty,
    canUndo: session.canUndo(),
    room:
      frame.widthFt == null
        ? null
        : { widthFt: frame.widthFt, depthFt: frame.depthFt, note: 'bounding box of the walls' },
    coordinates:
      'feet from the top-left corner of the room as drawn on screen; x right, y down. ' +
      'The front of the room (stage end, where seating faces) is the bottom wall, y = room depth.',
    counts: schedule.groups.map((group) => ({ name: group.name, count: group.count })),
    objectsOnPlan: total,
    matching: matched,
    listed: objects.length,
    more:
      matched > offset + objects.length
        ? `${matched - offset - objects.length} more; call get_plan again with offset ${offset + objects.length} (or narrow it with nameContains / nearXFt)`
        : undefined,
    objects,
  };
}


const hexColor = (colorref: number): string => {
  const r = colorref & 0xff;
  const g = (colorref >> 8) & 0xff;
  const b = (colorref >> 16) & 0xff;
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
};

function parseHexColor(value: unknown): number {
  const match = typeof value === 'string' ? /^#?([0-9a-f]{6})$/i.exec(value.trim()) : null;
  if (!match) throw new Error('color must be #rrggbb, e.g. "#d00000"');
  const n = parseInt(match[1]!, 16);
  // COLORREF is 0x00BBGGRR.
  return ((n & 0xff) << 16) | (n & 0xff00) | ((n >> 16) & 0xff);
}

/** Joints of drape/truss items, from the drawn primitives, keyed by object id. */
function jointItems(session: Session) {
  return collectJointItems(session.scene.primitives, JOINT_FAMILIES);
}

/** Everything about one object, for get_object / get_selection. */
function detailObject(
  session: Session,
  id: number,
  frame: Frame,
  linked?: (id: number) => number[],
  joints?: ReturnType<typeof jointItems>,
): Record<string, unknown> {
  const node = session.index.byId.get(id);
  if (!node) return { id, missing: true, note: 'no object with that id; ids can change after undo or reopening, call get_plan' };
  const prims = session.scene.primitives.filter((p) => p.selectId === id);
  describing = session;
  const base = describeObject(node, frame, prims[0]?.discipline);
  const out: Record<string, unknown> = { ...base, kind: base.kind ?? KIND_NAMES[node.cls] ?? node.cls.replace(/^RV/, '') };
  if (prims[0]) out.color = hexColor(prims[0].color);
  const text = prims.find((p) => p.type === 'text');
  if (text?.text) {
    out.text = text.text;
    if (text.textStyle) {
      out.font = {
        sizePt: text.textStyle.size,
        bold: text.textStyle.bold || undefined,
        italic: text.textStyle.italic || undefined,
        underline: text.textStyle.underline || undefined,
        rotationDeg: text.textStyle.angleDegrees || undefined,
      };
    }
  }
  if (node.children?.length) out.parts = node.children.length;
  // Named gear drawn as its real fixture in Front/Side and 3D (gear-models.ts).
  const model = typeof out.name === 'string' ? gearModel(out.name) : null;
  if (model) out.model3d = { id: model.id, look: model.look, specIn: { w: +model.w.toFixed(1), d: +model.d.toFixed(1), h: +model.h.toFixed(1) } };
  const shown = typeof out.name === 'string' ? showGear(out.name) : null;
  if (shown) out.model3d = { id: shown.id, look: shown.id, specIn: { w: shown.w, d: shown.d, h: shown.h } };
  const partners = linked?.(id).filter((other) => other !== id) ?? [];
  if (partners.length) out.linkedWith = partners;
  const item = joints?.get(id);
  if (item && joints) {
    const joined = joinedJoints(joints, id);
    out.joints = item.joints.map((p) => ({
      xFt: unitsToFeet(p.x - frame.originX),
      yFt: unitsToFeet(frame.originY - p.y),
      joined: joined.some((j) => Math.hypot(j.x - p.x, j.y - p.y) <= 2),
    }));
    out.family = item.family;
    const run = connectedRun(joints, id);
    if (run.length > 1) out.run = run;
  }
  return out;
}

/** Crops an exported SVG to a region of the room and tags objects with their ids. */
function frameSvg(
  svg: string,
  session: Session,
  frame: Frame,
  region: { x1Ft: number; y1Ft: number; x2Ft: number; y2Ft: number } | null,
  labelIds: number[] | 'all' | null,
): string {
  let out = svg;
  const box = /viewBox="([-\d.e]+) ([-\d.e]+) ([\d.e]+) ([\d.e]+)"/.exec(out);
  let view = box ? { x: Number(box[1]), y: Number(box[2]), w: Number(box[3]), h: Number(box[4]) } : null;
  if (region) {
    // SVG y is the plan's y flipped: svgY = -planY.
    const xs = [region.x1Ft, region.x2Ft].map((ft) => frame.originX + feetToUnits(ft));
    const ys = [region.y1Ft, region.y2Ft].map((ft) => -(frame.originY - feetToUnits(ft)));
    view = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      w: Math.max(12, Math.abs(xs[1]! - xs[0]!)),
      h: Math.max(12, Math.abs(ys[1]! - ys[0]!)),
    };
    out = out.replace(/viewBox="[^"]*"/, `viewBox="${view.x} ${view.y} ${view.w} ${view.h}"`);
  }
  if (labelIds && view) {
    const wanted = labelIds === 'all' ? null : new Set(labelIds);
    const size = Math.max(view.w, view.h) / 90;
    const tags: string[] = [];
    const seen = new Set<number>();
    for (const primitive of session.scene.primitives) {
      const id = primitive.selectId;
      if (seen.has(id) || (wanted && !wanted.has(id))) continue;
      seen.add(id);
      if (primitive.layer === 'walls' || primitive.layer === 'region') continue;
      const node = session.index.byId.get(id);
      if (!node) continue;
      const centre = drawnCentre(session, node);
      const x = centre.x;
      const y = -centre.y;
      if (x < view.x || x > view.x + view.w || y < view.y || y > view.y + view.h) continue;
      tags.push(
        `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size.toFixed(1)}" font-family="Helvetica,Arial" ` +
          `font-weight="700" fill="#d0021b" stroke="#fff" stroke-width="${(size / 6).toFixed(1)}" paint-order="stroke" ` +
          `text-anchor="middle" dominant-baseline="central">${id}</text>`,
      );
      if (tags.length >= 600) break;
    }
    out = out.replace(/<\/svg>\s*$/, `<g id="agent-id-tags">${tags.join('')}</g></svg>`);
  }
  return out;
}

/**
 * The seating solver counts a crescent or cabaret table by the chairs a full
 * round would hold and then leaves the stage side open (about 60% / 70% of the
 * ring). People say "crescent rounds of 6", meaning six chairs, so convert.
 */
function seatsForTable(style: string, args: Record<string, unknown>): number | undefined {
  const n = finite(args.seatsPerTable) ? Math.round(args.seatsPerTable) : undefined;
  if (n === undefined || (style !== 'crescent' && style !== 'cabaret')) return n;
  const share = style === 'cabaret' ? 0.7 : 0.6;
  for (let full = n; full <= 24; full++) if (Math.max(1, Math.round(full * share)) === n) return full;
  return Math.min(24, Math.ceil(n / share));
}

const ALIGN_MODES: Record<string, string> = {
  left: 'align-left',
  center: 'align-center',
  right: 'align-right',
  // Screen up is plan +y, so the top of the screen is the plan's maximum y.
  top: 'align-top',
  middle: 'align-middle',
  bottom: 'align-bottom',
  'distribute-horizontal': 'distribute-horizontal',
  'distribute-vertical': 'distribute-vertical',
};

/** Every placed item as a box in space, for clash and load checks. */
/** The turned rectangle of an item set at an angle off the axes; none when it is square to them. */
function turnedCorners(node: RVNode, box: { minX: number; minY: number; maxX: number; maxY: number }): Array<{ x: number; y: number }> | undefined {
  const own = orientedExtent(node);
  if (!own || Math.abs(Math.sin(2 * own.angleRadians)) < 0.05) return undefined;
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const c = Math.cos(own.angleRadians);
  const s = Math.sin(own.angleRadians);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const x = (u! * own.width) / 2;
    const y = (v! * own.height) / 2;
    return { x: cx + x * c - y * s, y: cy + x * s + y * c };
  });
}

/** Steps at both ends of a stage are one item: each flight, where it stands. */
function stairFlights(node: RVNode, box: { minX: number; minY: number; maxX: number; maxY: number }): SpatialItem['parts'] {
  const pieces = separatePieces(node, feetToUnits(2));
  if (!pieces) return undefined;
  const minX = Math.min(...pieces.map((p) => p.minX));
  const minY = Math.min(...pieces.map((p) => p.minY));
  return pieces.map((p) => ({
    minX: p.minX - minX + box.minX,
    maxX: p.maxX - minX + box.minX,
    minY: p.minY - minY + box.minY,
    maxY: p.maxY - minY + box.minY,
  }));
}

export function spatialItems(session: Session): SpatialItem[] {
  const out: SpatialItem[] = [];
  // Items on an upper floor stand that much higher, so they never clash with the floor below.
  const base = floorMembership(session)?.base;
  const placed = placedItems(session.loaded.document);
  const decks = placed.filter((item) => classify(item.name).category === 'riser');
  /** A display's height counts to its picture, so its top is the picture's, not a whole stand above that. */
  const topOf = (item: (typeof placed)[number]): number => {
    if (item.elevation <= 0 || standDisplay(item.name) !== 'flat-panel') return item.top;
    const floor = base?.get(item.nodeId) ?? 0;
    const deck = Math.max(0, ...decks
      .filter((d) => (base?.get(d.nodeId) ?? 0) === floor && Math.abs(d.x - item.x) < d.width / 2 && Math.abs(d.y - item.y) < d.depth / 2)
      .map((d) => d.top));
    const held = displayStand(item.name, 'flat-panel', item.elevation, deck);
    return held.base + held.bottom > item.elevation ? item.top : Math.min(item.top, item.elevation + (Math.max(item.width, item.depth) * 9) / 16);
  };
  for (const item of placed) {
    const node = session.index.byId.get(item.nodeId);
    const box = node ? worldAabb(node) : null;
    if (!box) continue;
    const category = kindOf(item.name, classify(item.name).category);
    out.push({
      id: item.nodeId,
      name: item.name,
      category,
      minX: box.minX,
      minY: box.minY,
      maxX: box.maxX,
      maxY: box.maxY,
      bottom: item.elevation + (base?.get(item.nodeId) ?? 0),
      top: Math.max(topOf(item), item.elevation) + (base?.get(item.nodeId) ?? 0),
      weightLb: item.spec.weightLb ?? undefined,
      corners: node ? turnedCorners(node, box) : undefined,
      parts: node && category === 'stairs' ? stairFlights(node, box) : undefined,
      sets: item.sets,
    });
  }
  return out;
}

/** What a placed item is, how big it is in 3D, what it weighs and carries, and what it hits. */
function spaceFacts(items: SpatialItem[], id: number): Record<string, unknown> | null {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) return null;
  const report = spatialCheck(items, new Set([id]));
  const weight = weightOf(item);
  const rating = ratingFor(item.name, item.category);
  const load = report.loads.find((l) => l.id === id);
  const restsOn = report.loads.filter((l) => l.carries.some((c) => c.id === id)).map((l) => ({ id: l.id, name: l.name }));
  return {
    whatItIs: item.category && item.category !== 'not-drawn' ? CATEGORY_LABELS[item.category] : undefined,
    heightFt: unitsToFeet(item.top - item.bottom) || undefined,
    topFt: unitsToFeet(item.top),
    weightLb: weight.weightLb,
    weightEstimated: weight.estimated || undefined,
    rated: rating
      ? {
          loadLb: rating.ratedLb,
          perSqFtLb: rating.perSqFtLb,
          carriesOnly: rating.onlyCarries ? 'drape' : undefined,
          notASupport: rating.notASupport || undefined,
          basis: rating.basis,
        }
      : undefined,
    restsOn: restsOn.length ? restsOn : undefined,
    carrying: load ? { loadLb: load.loadLb, status: load.status, note: load.note, items: load.carries } : undefined,
    clashesWith: report.conflicts.length
      ? report.conflicts.map((c) => ({ id: c.a === id ? c.b : c.a, name: c.a === id ? c.bName : c.aName, hint: c.hint }))
      : undefined,
  };
}

const LENGTH_NOTE = 'Lengths in settings (snapStep, nudgeStep, fineNudgeStep) are in tenths of an inch: 120 = 1 ft. Changing units also moves a standard snapStep to the matching one in the new units (1 in to 1 cm).';

export function createAgentDispatcher(ctx: AgentHostContext) {
  const call = async (channel: string, ...args: unknown[]): Promise<EditReply> => {
    try {
      const reply = (await ctx.invoke(channel, ...args)) as EditReply | null | undefined;
      return reply ?? { ok: false, reason: 'nothing changed' };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  };

  /** Feet from the on-screen top-left of the room → logical units on the sheet. */
  const at = (xFt: unknown, yFt: unknown) => {
    const frame = frameOf(ctx.session());
    return { x: frame.originX + feetToUnits(xFt), y: frame.originY - feetToUnits(yFt) };
  };

  /**
   * set_view's photo-match camera: the eye where the photographer stood (plan
   * feet, eye height), what they aimed at (a point, or clockwise turn and
   * tilt; by default the stage) and their lens.
   */
  const photoCamera = (args: Record<string, unknown>) => {
    if (!finite(args.xFt) || !finite(args.yFt)) {
      throw new Error('give xFt and yFt (where the photographer stood, feet from the top-left of the room)');
    }
    if (args.camera !== undefined || args.zoom !== undefined) throw new Error('camera and zoom do not mix with xFt/yFt; use lensMm or fovDeg');
    const range = (key: string, min: number, max: number, fallback: number): number => {
      const v = args[key];
      if (v === undefined) return fallback;
      if (!finite(v) || v < min || v > max) throw new Error(`${key} must be a number from ${min} to ${max}`);
      return v;
    };
    const heightFt = range('heightFt', 0.5, 300, STANDING_EYE_FT);
    if (args.lensMm !== undefined && args.fovDeg !== undefined) throw new Error('give lensMm or fovDeg, not both');
    const lensMm = range('lensMm', 8, 600, PHONE_LENS_MM);
    const fovDeg = args.fovDeg !== undefined ? range('fovDeg', 3, 120, 0) : lensFovDeg(lensMm);
    const eye = at(args.xFt, args.yFt);
    let look: PhotoLook;
    if (args.lookAtXFt !== undefined || args.lookAtYFt !== undefined) {
      if (!finite(args.lookAtXFt) || !finite(args.lookAtYFt)) throw new Error('give both lookAtXFt and lookAtYFt');
      if (args.turnDeg !== undefined || args.tiltDeg !== undefined) throw new Error('give lookAtXFt/lookAtYFt or turnDeg/tiltDeg, not both');
      const p = at(args.lookAtXFt, args.lookAtYFt);
      look = { x: p.x, y: p.y, heightFt: range('lookAtHeightFt', -50, 300, 4) };
    } else if (args.turnDeg !== undefined || args.tiltDeg !== undefined) {
      if (args.turnDeg !== undefined && !finite(args.turnDeg)) throw new Error('turnDeg must be a number');
      look = { turnDeg: finite(args.turnDeg) ? args.turnDeg : 0, tiltDeg: range('tiltDeg', -89, 89, 0) };
    } else {
      // Nothing to aim at: the stage (or the middle of the room), 4 ft up.
      const session = ctx.session();
      const room = session ? readRoom(session.scene) : null;
      const [x, y] = room?.stage ?? (room ? [(room.minX + room.maxX) / 2, (room.minY + room.maxY) / 2] : [eye.x, eye.y + 1]);
      look = { x, y, heightFt: range('lookAtHeightFt', -50, 300, 4) };
    }
    if ('x' in look && Math.hypot(look.x - eye.x, look.y - eye.y) < 1 && Math.abs(look.heightFt - heightFt) < 0.1) {
      throw new Error('the camera and the point it looks at are the same spot');
    }
    const pose = photoCameraPose({ x: eye.x, y: eye.y, heightFt, look, fovDeg });
    const seen = describePose(pose);
    return {
      pose,
      report: {
        xFt: args.xFt,
        yFt: args.yFt,
        heightFt: seen.heightFt,
        turnDeg: seen.turnDeg,
        tiltDeg: seen.tiltDeg,
        fovDeg: seen.fovDeg,
        ...(args.fovDeg === undefined ? { lensMm } : {}),
      },
    };
  };

  const finish = (reply: EditReply, extra?: Record<string, unknown>): BridgeCallReply => {
    if (reply.doc) ctx.showDoc(reply.doc, false);
    if (!reply.ok) return { ok: false, reason: reply.reason ?? (reply.cancelled ? 'the user cancelled' : 'refused') };
    return {
      ok: true,
      result: {
        ok: true,
        // A seating fill creates hundreds of ids; the count is what matters.
        created: reply.created && reply.created.length > 20 ? undefined : reply.created,
        createdCount: reply.created?.length,
        note: reply.note ?? reply.text,
        warnings: reply.warnings,
        ...extra,
      },
    };
  };

  /** What the shop owns, by name: the stock pull sheets count against. */
  const ownedStock = async (): Promise<Array<{ name: string; quantity: number }>> => {
    const state = (await ctx.invoke('inventory:list', '', null, null).catch(() => null)) as {
      items?: Array<{ name: string; quantityOwned?: number | null }>;
    } | null;
    return (state?.items ?? [])
      .filter((item) => typeof item.quantityOwned === 'number')
      .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
  };

  /** Sets a placed line array's box count through its name ("Kiva array x4" → "x8"). The caller shows `doc`. */
  const setBoxes = async (id: number, boxes: unknown): Promise<{ ok: boolean; reason?: string; name?: string; doc?: unknown }> => {
    if (!finite(boxes) || !Number.isInteger(boxes) || boxes < 1 || boxes > MAX_LINE_ARRAY_BOXES) {
      return { ok: false, reason: `boxes must be a whole number from 1 to ${MAX_LINE_ARRAY_BOXES}` };
    }
    const node = ctx.session()?.index.byId.get(id);
    const name = node ? nameOf(node) : undefined;
    if (!name || !LINE_ARRAY.test(name)) return { ok: false, reason: `${name ?? `object ${id}`} is not a line array` };
    const next = withLineArrayBoxes(name, boxes);
    if (next === name) return { ok: true, name };
    const renamed = await call('edit:relabel', id, next);
    return renamed.ok ? { ok: true, name: next, doc: renamed.doc } : { ok: false, reason: renamed.reason ?? 'refused', doc: renamed.doc };
  };

  /** Schedule rows of placed items, by object id: the rows have ids of their own. */
  const scheduleRows = (session: Session): Promise<Map<number, ScheduleEntry>> =>
    scheduleEntriesById(session.loaded.document, session.path, placedItems(session.loaded.document));

  /** Notes where items came from. Returns the ids that have no schedule row. */
  const markSource = async (list: number[], source: ItemSource | 'clear', note: string): Promise<number[]> => {
    const session = needPlan();
    const rows = await scheduleRows(session);
    const keys = list.flatMap((id) => rows.get(id)?.key ?? []);
    const value = source === 'clear' ? '' : note ? `${source}: ${note}` : source;
    if (keys.length) await setItemSources(session.loaded.document, session.path, keys, value);
    return list.filter((id) => !rows.has(id));
  };

  /** Items by where they came from. */
  const sources = async (session: Session): Promise<Array<{ id: number; name: string; source: ItemSource; note: string }>> =>
    [...(await scheduleRows(session))].flatMap(([id, row]) => {
      const said = row.data?.[SOURCE_FIELD];
      const source = ITEM_SOURCES.find((s) => said === s || said?.startsWith(`${s}: `));
      return said && source ? [{ id, name: row.name, source, note: said.slice(source.length + 2) }] : [];
    });

  /** Puts placed items at a height above the floor (null: back to their usual height). */
  const setHeights = async (list: number[], height: number | null): Promise<BridgeCallReply> => {
    const info = (await ctx.invoke('plan:selection-elevations', list)) as Array<{ id: number; key: string }>;
    const done: number[] = [];
    const refused: Array<{ id: number; reason: string }> = [];
    let last: EditReply | null = null;
    for (const row of info ?? []) {
      if (!row.key) {
        refused.push({ id: row.id, reason: 'not a placed item (labels, walls and lines have no height)' });
        continue;
      }
      const reply = (await ctx.invoke('plan:set-elevation', row.key, height === null ? null : feetToUnits(height))) as EditReply;
      if (reply.ok) {
        done.push(row.id);
        last = reply;
      } else refused.push({ id: row.id, reason: reply.reason ?? 'refused' });
    }
    if (last?.doc) ctx.showDoc(last.doc, false);
    if (!done.length) return { ok: false, reason: refused[0]?.reason ?? 'nothing to change' };
    return { ok: true, result: { ok: true, set: done.length, heightFt: height, refused: refused.length ? refused : undefined } };
  };

  /** Heights above the floor for get_object, keyed by id (placed items only). */
  const elevationsOf = async (list: number[]): Promise<Map<number, { elevationFt: number; elevationGuessed?: boolean }>> => {
    const out = new Map<number, { elevationFt: number; elevationGuessed?: boolean }>();
    const rows = (await ctx.invoke('plan:selection-elevations', list).catch(() => [])) as Array<{
      id: number;
      key: string;
      elevation: number;
      inferred: boolean;
    }>;
    for (const row of rows ?? []) {
      if (!row?.key || !finite(row.elevation)) continue;
      out.set(row.id, { elevationFt: unitsToFeet(row.elevation), elevationGuessed: row.inferred || undefined });
    }
    return out;
  };

  /** Up to 40 rows of a photo tool's list argument. */
  const photoRows = (value: unknown, what: string): Array<Record<string, unknown>> => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > 40) throw new Error(`${what} must be a list of at most 40`);
    return value as Array<Record<string, unknown>>;
  };
  const rowName = (row: Record<string, unknown>, i: number) => (typeof row.name === 'string' && row.name.trim() ? row.name.trim() : String(i + 1));
  const photoMarks = (value: unknown): PhotoMark[] =>
    photoRows(value, 'marks').map((row, i) => {
      requireNumbers(row, ['px', 'py', 'xFt', 'yFt']);
      if (row.heightFt !== undefined && !finite(row.heightFt)) throw new Error('heightFt must be a number of feet');
      return { name: rowName(row, i), px: Number(row.px), py: Number(row.py), xFt: Number(row.xFt), yFt: Number(row.yFt), heightFt: Number(row.heightFt ?? 0) };
    });
  const photoLens = (asked: unknown, fromFile: number | undefined): { lensMm: number; known: boolean } => {
    if (asked !== undefined && (!finite(asked) || asked < 8 || asked > 600)) throw new Error('lensMm must be a number from 8 to 600');
    const lens = finite(asked) ? asked : fromFile;
    return { lensMm: lens ?? PHONE_LENS_MM, known: lens !== undefined };
  };

  /** Changes which stage sets items are there for, as one undo step. */
  const changeSets = async (changes: Array<[number, string[]]>): Promise<EditReply> => {
    const reply = await call('plan:sets-assign', changes);
    if (reply.doc) ctx.showDoc(reply.doc, false);
    return reply;
  };

  const needPlan = (): Session => {
    const session = ctx.session();
    if (!session) throw new Error('no plan is open. Use new_plan or open_plan first');
    return session;
  };

  /** Tools that read or switch plans; everything else edits and reports its changes. */
  const READ_ONLY = new Set([
    'check_clearance',
    // Inventory tools change the company library, never the open plan.
    'list_inventory',
    'get_inventory_item',
    'update_inventory_item',
    'get_plan',
    'get_plan_image',
    'match_photo',
    'measure_photos',
    'evidence',
    'get_object',
    'get_selection',
    'select_objects',
    'get_report',
    'show_health',
    'plan_check',
    'list_layers',
    'set_layer',
    'set_object_state',
    'set_view',
    'search_library',
    'copy_objects',
    'new_plan',
    'open_plan',
    'rename_plan',
    'calculate_projection',
    'export_plan',
    'list_recent_plans',
    'run_command',
    'get_settings',
    'set_settings',
    'get_app_info',
    'control_surfaces',
    'help',
    // The patch list lives beside the drawing; it never changes what is placed.
    'patch_list',
  ]);

  const ui = async (op: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
    if (!ctx.ui) throw new Error('this needs the VenueDraft window');
    return ((await ctx.ui(op, args)) ?? {}) as Record<string, unknown>;
  };

  /** Runs a batch edit and shows the result; refusals come back as a reason. */
  const batch = async (kind: string, list: number[], a = 0, b = 0, options?: Record<string, unknown>) =>
    finish(options ? await call('edit:batch', kind, list, a, b, options) : await call('edit:batch', kind, list, a, b));

  async function dispatch(tool: string, args: Record<string, unknown>): Promise<BridgeCallReply> {
    const session = READ_ONLY.has(tool) ? null : ctx.session();
    const before = session ? tally(session) : null;
    const reply = await run(tool, args);
    const after = ctx.session();
    if (!before || !after || !reply.ok) return reply;
    const result = (reply.result ?? { ok: true }) as Record<string, unknown>;
    const created = Array.isArray(result.created)
      ? (result.created as number[])
      : Array.isArray(result.results)
        ? (result.results as Array<{ id?: number }>).map((r) => r.id).filter((id): id is number => finite(id))
        : finite(result.id)
          ? [result.id]
          : undefined;
    return { ...reply, result: { ...result, changes: describeChanges(before, after, created) } };
  }

  async function run(tool: string, args: Record<string, unknown>): Promise<BridgeCallReply> {
    // "id": 12 where the tool wants "ids": [12] is the commonest slip; take it.
    if (args.ids === undefined && args.id !== undefined) args = { ...args, ids: [args.id] };
    try {
      switch (tool) {
        case 'get_plan': {
          const session = ctx.session();
          if (!session) return { ok: true, result: { open: false, note: 'no plan is open; use new_plan or open_plan' } };
          return { ok: true, result: describePlan(session, args) };
        }

        case 'get_plan_image': {
          if (typeof args.view === 'string' && args.view !== 'top') {
            if (!VIEW_MODES.has(args.view)) throw new Error('view must be top, front, side or 3d');
            needPlan();
            const before = await ui('view.set', {});
            await ui('view.set', { mode: args.view });
            // Elevations draw at once; 3D builds its scene and eases the camera.
            // 3D opens where the person was working. A picture for you shows the
            // whole room, and leaves their spot on the plan as it was.
            if (args.view === '3d' && before.mode !== '3d') {
              await pause(300);
              await ui('view.camera', { camera: 'fit', peek: true });
            }
            await pause(args.view === '3d' ? 1500 : 600);
            const png = await ctx.capturePng();
            if (args.keepView !== true && before.mode && before.mode !== args.view) await ui('view.set', { mode: before.mode });
            if (!png) return { ok: false, reason: 'the VenueDraft window is not showing' };
            return {
              ok: true,
              imagePng: png.toString('base64'),
              result: {
                ok: true,
                what: `the ${args.view === '3d' ? '3D view' : `${args.view} elevation`} (a screenshot of the window)`,
                note: args.view === '3d' ? 'Aim the camera with set_view camera / turnDeg / zoom, then look again.' : undefined,
              },
            };
          }
          if (args.what === 'window' || !ctx.ui || !ctx.rasterize) {
            const png = await ctx.capturePng();
            if (!png) return { ok: false, reason: 'the VenueDraft window is not showing' };
            return { ok: true, imagePng: png.toString('base64'), result: { ok: true, what: 'window' } };
          }
          const session = needPlan();
          const frame = frameOf(session);
          const drawn = await ui('drawing.svg', { sheet: false });
          const region =
            args.region && typeof args.region === 'object'
              ? (args.region as { x1Ft: number; y1Ft: number; x2Ft: number; y2Ft: number })
              : null;
          if (region) requireNumbers(region as unknown as Record<string, unknown>, ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft']);
          const labels =
            args.labelIds === true ? ('all' as const) : Array.isArray(args.labelIds) ? idList(args.labelIds) : null;
          const svg = frameSvg(String(drawn.svg ?? ''), session, frame, region, labels);
          const width = finite(args.widthPx) ? Math.max(400, Math.min(2400, Math.round(args.widthPx))) : 1600;
          const png = await ctx.rasterize(svg, width);
          return {
            ok: true,
            imagePng: png.toString('base64'),
            result: {
              ok: true,
              what: region ? 'part of the plan' : 'the plan',
              layersShown: drawn.layers,
              note: 'North of the page is the top wall; the front of the room is the bottom wall.',
            },
          };
        }

        case 'match_photo': {
          if (!ctx.photo || !ctx.rasterize || !ctx.allowFile) throw new Error('matching photos needs the VenueDraft app');
          const path = ctx.allowFile(String(args.path ?? ''), PHOTO_EXTENSIONS);
          const whole = await ctx.photo(path, null, 1600);
          const [width, height] = [whole.width, whole.height];
          let region = { x1: 0, y1: 0, x2: width, y2: height };
          let photo = whole;
          if (args.region !== undefined) {
            const ask = (args.region ?? {}) as Record<string, unknown>;
            requireNumbers(ask, ['x1', 'y1', 'x2', 'y2']);
            const within = (n: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(n))));
            region = { x1: within(ask.x1, width), y1: within(ask.y1, height), x2: within(ask.x2, width), y2: within(ask.y2, height) };
            if (region.x2 - region.x1 < 20 || region.y2 - region.y1 < 20) {
              throw new Error(`region must be at least 20 pixels each way inside the ${width} x ${height} photo, x1 < x2 and y1 < y2`);
            }
            photo = await ctx.photo(path, region, 1600);
          }
          const picture = { href: photo.href, width, height, region };
          const size = { photo: { widthPx: width, heightPx: height, lensMm: whole.lensMm } };
          const marks = photoMarks(args.marks);
          const measure = photoRows(args.measure, 'measure').map((row, i) => {
            requireNumbers(row, ['px', 'py']);
            if (row.heightFt !== undefined && !finite(row.heightFt)) throw new Error('heightFt must be a number of feet');
            const over = row.xFt !== undefined || row.yFt !== undefined;
            if (over) requireNumbers(row, ['xFt', 'yFt']);
            if (over && row.heightFt !== undefined) throw new Error('to measure, give heightFt (to get the spot) or xFt and yFt (to get the height), not both');
            return {
              name: rowName(row, i),
              px: Number(row.px),
              py: Number(row.py),
              heightFt: Number(row.heightFt ?? 0),
              spot: over ? { xFt: Number(row.xFt), yFt: Number(row.yFt) } : null,
            };
          });
          if (!marks.length) {
            if (measure.length || args.ids !== undefined) throw new Error('give marks first: measuring and outlines need to know where the photographer stood');
            const png = await ctx.rasterize(photoSvg(picture, {}), 1600);
            return {
              ok: true,
              imagePng: png.toString('base64'),
              result: { ok: true, ...size, note: 'Read marks off the grid (zoom with region for a finer one), then call again with marks.' },
            };
          }

          const session = needPlan();
          const frame = frameOf(session);
          const fit = solvePhoto(marks, width, height, photoLens(args.lensMm, whole.lensMm));
          const camera = fit.camera;
          const tenth = (n: number) => Math.round(n * 10) / 10;

          const boxes: PlanBox[] = [];
          if (args.ids !== undefined) {
            const wanted = new Set(idList(args.ids));
            for (const item of spatialItems(session)) {
              if (!wanted.has(item.id)) continue;
              const corners = item.corners ?? [
                { x: item.minX, y: item.minY },
                { x: item.maxX, y: item.minY },
                { x: item.maxX, y: item.maxY },
                { x: item.minX, y: item.maxY },
              ];
              boxes.push({
                label: `${item.id} ${item.name.length > 28 ? `${item.name.slice(0, 27)}…` : item.name}`,
                corners: corners.map((c) => ({ xFt: unitsToFeet(c.x - frame.originX), yFt: unitsToFeet(frame.originY - c.y) })),
                bottomFt: unitsToFeet(item.bottom),
                topFt: unitsToFeet(item.top),
              });
            }
          }

          const layers: PhotoLayers = {
            camera,
            boxes,
            marks: marks.map((m, i) => {
              const lands = projectPoint(camera, m, width, height);
              return { label: m.name!, px: m.px, py: m.py, landsPx: lands?.px, landsPy: lands?.py, suspect: fit.suspect === i };
            }),
            measured: measure.map((m) => ({ label: m.name, px: m.px, py: m.py })),
          };
          let noRender: string | undefined;
          if (args.compare !== false && ctx.shrinkPicture) {
            const before = await ui('view.set', {});
            try {
              if (before.mode !== '3d') {
                await ui('view.set', { mode: '3d' });
                await pause(1200);
              }
              const halfTan = coverHalfTan(camera, width, height);
              const eye = at(camera.xFt, camera.yFt);
              const pose = photoCameraPose({
                ...eye,
                heightFt: camera.heightFt,
                look: { turnDeg: camera.turnDeg, tiltDeg: camera.tiltDeg },
                fovDeg: (2 * Math.atan(halfTan) * 180) / Math.PI,
              });
              await ui('view.camera', { pose, now: true, peek: before.mode !== '3d' });
              await pause(300);
              const shot = await ui('seat.export', { what: 'picture' });
              layers.render = { ...ctx.shrinkPicture(Buffer.from(String(shot.base64 ?? ''), 'base64'), 1600), halfTan };
            } catch (error) {
              // The numbers still stand without the 3D picture.
              noRender = error instanceof Error ? error.message : String(error);
            } finally {
              if (before.mode && before.mode !== '3d') await ui('view.set', { mode: before.mode });
            }
          }
          const png = await ctx.rasterize(photoSvg(picture, layers), layers.render ? 2400 : 1600);
          const suspect = fit.suspect === null ? undefined : marks[fit.suspect]!;
          // A pixel is worth this much where the marks are, roughly.
          const farAway = marks.reduce((sum, m) => sum + Math.hypot(m.xFt - camera.xFt, m.yFt - camera.yFt), 0) / marks.length;
          return {
            ok: true,
            imagePng: png.toString('base64'),
            result: {
              ok: true,
              ...size,
              camera: {
                xFt: tenth(camera.xFt),
                yFt: tenth(camera.yFt),
                heightFt: tenth(camera.heightFt),
                turnDeg: tenth(camera.turnDeg),
                tiltDeg: tenth(camera.tiltDeg),
                leanDeg: tenth(camera.rollDeg),
                lensMm: tenth(focalPxToLens(camera.focalPx, width, height)),
              },
              averageErrorPx: tenth(fit.rmsPx),
              averageErrorFt: tenth((fit.rmsPx * farAway) / camera.focalPx),
              marks: marks.map((m, i) => ({ name: m.name, offPx: tenth(fit.errorsPx[i]!) })),
              disagrees: suspect && `"${suspect.name}" does not fit the others: either it was marked wrong, or the plan has it in the wrong place. The camera was worked out without it.`,
              measured: measure.length
                ? measure.map((m) => {
                    if (m.spot) {
                      const up = photoPointHeight(camera, { ...m.spot, px: m.px, py: m.py }, width, height);
                      return up
                        ? { name: m.name, ...m.spot, heightFt: tenth(up.heightFt), offPx: tenth(up.offPx) }
                        : { name: m.name, reason: 'that spot is behind the camera' };
                    }
                    const spot = photoPointToPlan(camera, m, width, height);
                    return spot
                      ? { name: m.name, xFt: tenth(spot.xFt), yFt: tenth(spot.yFt), heightFt: m.heightFt, feetPerPixel: Math.round(spot.feetPerPixel * 1000) / 1000 }
                      : { name: m.name, reason: `that point is not on anything ${m.heightFt} ft high` };
                  })
                : undefined,
              no3d: noRender,
              note:
                fit.rmsPx > 12
                  ? 'The marks do not agree well. Zoom in with region and read them again before you trust the measurements.'
                  : marks.length < 6
                    ? 'With fewer than 6 marks a wrong one cannot be spotted. Add more.'
                    : 'Yellow: your marks. Green: measured points. Cyan: plan items. Things that sit apart in the two pictures are in the wrong place on the plan.',
            },
          };
        }

        case 'measure_photos': {
          if (!ctx.photo || !ctx.allowFile) throw new Error('matching photos needs the VenueDraft app');
          const shots = photoRows(args.photos, 'photos');
          if (shots.length < 2 || shots.length > 6) throw new Error('photos must list 2 to 6 photos');
          const points = photoRows(args.points, 'points');
          if (!points.length) throw new Error('points must list at least one thing to locate');
          const tenth = (n: number) => Math.round(n * 10) / 10;
          const solved: Array<{ width: number; height: number; fit: ReturnType<typeof solvePhoto>; marks: PhotoMark[] }> = [];
          for (const [i, shot] of shots.entries()) {
            const marks = photoMarks(shot.marks);
            const picture = await ctx.photo(ctx.allowFile(String(shot.path ?? ''), PHOTO_EXTENSIONS), null, 1600);
            try {
              solved.push({ ...picture, marks, fit: solvePhoto(marks, picture.width, picture.height, photoLens(shot.lensMm, picture.lensMm)) });
            } catch (error) {
              throw new Error(`photo ${i + 1}: ${error instanceof Error ? error.message : String(error)}`);
            }
          }
          const { widthFt } = frameOf(ctx.session());
          if (args.mirrorXFt !== undefined && !finite(args.mirrorXFt)) throw new Error('mirrorXFt must be a number of feet');
          const middle = finite(args.mirrorXFt) ? args.mirrorXFt : widthFt == null ? null : widthFt / 2;
          return {
            ok: true,
            result: {
              ok: true,
              photos: solved.map(({ fit, marks }) => ({
                camera: { xFt: tenth(fit.camera.xFt), yFt: tenth(fit.camera.yFt), heightFt: tenth(fit.camera.heightFt) },
                averageErrorPx: tenth(fit.rmsPx),
                disagrees: fit.suspect === null ? undefined : marks[fit.suspect]!.name,
              })),
              points: points.map((point, i) => {
                const name = rowName(point, i);
                const seen = photoRows(point.seen, 'seen');
                if (seen.length < 2) throw new Error(`"${name}" must be seen in at least 2 photos`);
                const lines = seen.map((row): SightLine => {
                  requireNumbers(row, ['photo', 'px', 'py']);
                  const shot = solved[Number(row.photo) - 1];
                  if (!shot) throw new Error(`"${name}": photo is 1 to ${solved.length}, in the order you listed them`);
                  const line = sightLine(shot.fit.camera, { px: Number(row.px), py: Number(row.py) }, shot.width, shot.height);
                  if (row.twin !== true) return line;
                  if (middle === null) throw new Error('twin needs mirrorXFt, the center line of the show');
                  return mirrorSightLine(line, middle);
                });
                const spot = meetSightLines(lines);
                if (!spot) return { name, reason: 'the lines of sight do not meet: pick photos taken from further apart, and check the pixels' };
                const { apartFt, angleDeg } = spot;
                return {
                  name,
                  xFt: tenth(spot.xFt),
                  yFt: tenth(spot.yFt),
                  heightFt: tenth(spot.heightFt),
                  apartFt: tenth(apartFt),
                  warning:
                    apartFt > 2
                      ? 'The photos disagree. Check that it is the same point in each one, and the marks.'
                      : angleDeg < 10
                        ? 'The photos look from nearly the same direction, so the distance is weak. Use one from further round.'
                        : undefined,
                };
              }),
            },
          };
        }

        case 'evidence': {
          const session = needPlan();
          if (args.ids === undefined) {
            if (args.source !== undefined) throw new Error('ids is required to set a source');
            const known = await sources(session);
            const count = (source: ItemSource) => known.filter((k) => k.source === source).length;
            return {
              ok: true,
              result: {
                bySource: Object.fromEntries(ITEM_SOURCES.map((s) => [s, count(s)])),
                unmarked: placedItems(session.loaded.document).length - known.length,
                guesses: known.filter((k) => k.source === 'guess').map(({ id, name, note }) => ({ id, name, note: note || undefined })),
              },
            };
          }
          const source = args.source === 'clear' ? 'clear' : ITEM_SOURCES.find((s) => s === args.source);
          if (!source) throw new Error(`source must be one of ${ITEM_SOURCES.join(', ')}, clear`);
          const list = idList(args.ids);
          const missed = await markSource(list, source, typeof args.note === 'string' ? args.note.trim().slice(0, 300) : '');
          if (missed.length === list.length) return { ok: false, reason: 'none of those are placed items: labels, walls and lines have no source' };
          return { ok: true, result: { ok: true, marked: list.length - missed.length, notPlacedItems: missed.length ? missed : undefined } };
        }

        case 'get_object': {
          const session = needPlan();
          const frame = frameOf(session);
          const joints = jointItems(session);
          const list = idList(args.ids).slice(0, 100);
          const heights = await elevationsOf(list);
          const space = spatialItems(session);
          const sets = new Map(space.map((item) => [item.id, item.sets]));
          return {
            ok: true,
            result: {
              objects: list.map((id) => ({
                ...detailObject(session, id, frame, ctx.linked, joints),
                sets: sets.get(id),
                ...heights.get(id),
                ...spaceFacts(space, id),
              })),
            },
          };
        }

        case 'get_selection': {
          const session = needPlan();
          const picked = await ui('selection.get');
          const list = Array.isArray(picked.ids) ? (picked.ids as number[]) : [];
          const frame = frameOf(session);
          const joints = jointItems(session);
          return {
            ok: true,
            result: {
              selected: list.length,
              objects: list.slice(0, 100).map((id) => detailObject(session, id, frame, ctx.linked, joints)),
              note: list.length ? undefined : 'nothing is selected in the window',
            },
          };
        }

        case 'select_objects': {
          const session = needPlan();
          const list = Array.isArray(args.ids) ? args.ids.map(Number).filter((id) => session.index.byId.has(id)) : [];
          const shown = await ui('selection.set', { ids: list, zoom: args.zoom === true });
          return {
            ok: true,
            result: { ok: true, selected: list.length, ...(args.zoom === true ? { framed: shown.framed === true } : {}) },
          };
        }

        case 'get_report': {
          const session = needPlan();
          switch (args.kind) {
            case 'counts': {
              const schedule = buildSchedule(session.loaded.document);
              return {
                ok: true,
                result: {
                  kind: 'counts',
                  groups: schedule.groups.map((group) => ({ name: group.name, count: group.count })),
                },
              };
            }
            case 'seating': {
              // The same counts as the status bar: the scene knows which pieces
              // of a Room Viewer table set are chairs, whatever they are named.
              const inventory = (session.scene as { inventory?: Array<{ name: string; count?: number; category?: string }> })
                .inventory ?? [];
              const { chairs, tables } = countFurniture(inventory);
              const brief = await showBrief(ctx);
              return {
                ok: true,
                result: {
                  kind: 'seating',
                  chairs,
                  tables,
                  targetAttendance: brief?.targetAttendance,
                  byName: inventory
                    .filter((row) => row.category === 'chair' || row.category === 'table' || classifyFurnitureName(row.name) !== 'gear')
                    .map((row) => ({ name: row.name, count: row.count ?? 1 })),
                },
              };
            }
            case 'load':
              return { ok: true, result: { kind: 'load', ...(((await ctx.invoke('plan:load-summary')) ?? {}) as object) } };
            case 'cables':
              return { ok: true, result: { kind: 'cables', runs: (await ctx.invoke('plan:cable-schedule')) ?? [] } };
            case 'av':
              return { ok: true, result: { kind: 'av', ...(((await ctx.invoke('plan:av-summary')) ?? {}) as object), seats: (await ctx.ui?.('seat.views', {}).catch(() => null)) ?? null } };
            case 'brief':
              return { ok: true, result: { kind: 'brief', ...(((await ctx.invoke('plan:show-brief')) ?? {}) as object) } };
            case 'allocation':
              return {
                ok: true,
                result: { kind: 'allocation', ...(((await ctx.invoke('plan:allocation', await ownedStock())) ?? {}) as object) },
              };
            default:
              throw new Error('kind must be counts, seating, load, cables, av, brief or allocation');
          }
        }

        case 'set_show_info': {
          needPlan();
          const fields = [
            'name',
            'client',
            'jobNumber',
            'venue',
            'roomName',
            'address',
            'eventStart',
            'eventEnd',
            'loadIn',
            'loadOut',
            'venueContact',
            'productionContact',
            'sheetNote',
            'drawnBy',
            'revision',
            'notes',
          ];
          const patch: Record<string, unknown> = {};
          for (const key of fields) if (typeof args[key] === 'string') patch[key] = args[key];
          if (finite(args.targetAttendance)) patch.targetAttendance = Math.round(args.targetAttendance);
          if (!Object.keys(patch).length) throw new Error('give at least one field to set');
          const reply = (await ctx.invoke('plan:show-brief-set', patch)) as EditReply & { brief?: unknown };
          if (reply?.doc) ctx.showDoc(reply.doc, false);
          if (!reply?.ok) return { ok: false, reason: reply?.reason ?? 'the brief could not be saved' };
          return { ok: true, result: { ok: true, set: Object.keys(patch), brief: reply.brief } };
        }

        case 'list_layers': {
          needPlan();
          return { ok: true, result: await ui('layers.get') };
        }

        case 'set_layer': {
          needPlan();
          if (typeof args.layer !== 'string' || !args.layer) throw new Error('layer is required (see list_layers)');
          await ui('layers.set', args);
          const layers = await ui('layers.get');
          const id = args.layer;
          const now = (layers.layers as Array<Record<string, unknown>>).find(
            (l) => l.id === id || String(l.name).toLowerCase() === id.toLowerCase(),
          );
          return { ok: true, result: { ok: true, layer: now ?? layers.layers } };
        }

        case 'set_object_state': {
          needPlan();
          const list = idList(args.ids);
          if (typeof args.hidden !== 'boolean' && typeof args.locked !== 'boolean') {
            throw new Error('give hidden and/or locked (true or false)');
          }
          await ui('objects.state', { ids: list, hidden: args.hidden, locked: args.locked });
          return { ok: true, result: { ok: true, ids: list } };
        }

        case 'set_view': {
          const sizeOnly = (args.interfaceSize != null || args.graphics != null) && args.fit !== true && !finite(args.rotationDeg) && args.mode === undefined && args.present === undefined && !PHOTO_KEYS.some((key) => args[key] !== undefined);
          if (!sizeOnly) needPlan();
          const photo = PHOTO_KEYS.some((key) => args[key] !== undefined) ? photoCamera(args) : null;
          const camera = photo != null || ['camera', 'turnDeg', 'zoom', 'walls3d'].some((key) => args[key] !== undefined);
          const any = args.fit === true || finite(args.rotationDeg) || typeof args.mode === 'string' || typeof args.present === 'boolean' || args.interfaceSize != null || args.graphics != null || camera;
          if (!any) throw new Error('give at least one of fit, rotationDeg, interfaceSize, graphics, mode, camera, turnDeg, zoom, walls3d, present, xFt/yFt');
          if (args.graphics != null && !['auto', 'high', 'fast'].includes(String(args.graphics))) throw new Error('graphics must be auto, high or fast');
          if (typeof args.mode === 'string' && !VIEW_MODES.has(args.mode)) throw new Error('mode must be top, front, side or 3d');
          const { camera: cam, turnDeg, zoom, walls3d, ...rest } = args;
          for (const key of PHOTO_KEYS) delete rest[key];
          let view = await ui('view.set', rest);
          if (camera) {
            if (view.mode !== '3d') {
              view = await ui('view.set', { mode: '3d' });
              await pause(1200);
            }
            view = photo
              ? await ui('view.camera', { pose: photo.pose, walls3d })
              : await ui('view.camera', { camera: cam, turnDeg, zoom, walls3d });
          }
          return { ok: true, result: { ok: true, ...view, ...(photo ? { photoCamera: photo.report } : {}) } };
        }

        case 'trace_image': {
          needPlan();
          const frame = frameOf(ctx.session());
          const ask: Record<string, unknown> = {};
          if (args.remove === true) {
            await ui('trace.set', { remove: true });
            return { ok: true, result: { ok: true, removed: true } };
          }
          if (typeof args.path === 'string' && args.path) {
            const path = args.path.replace(/^~(?=$|[\\/])/, process.env.HOME ?? process.env.USERPROFILE ?? '~');
            if (!TRACE_EXTENSIONS.has(extname(path).toLowerCase())) {
              throw new Error('path must be a PNG, JPEG, WebP, SVG or PDF file');
            }
            const info = await stat(path).catch(() => null);
            if (!info?.isFile()) throw new Error('no file at that path');
            if (info.size > 25 * 1024 * 1024) throw new Error('choose a file smaller than 25 MB');
            ask.name = basename(path);
            ask.bytes = new Uint8Array(await readFile(path));
          }
          if (args.widthFt !== undefined) {
            if (!finite(args.widthFt) || args.widthFt <= 0) throw new Error('widthFt must be a positive number of feet');
            ask.width = feetToUnits(args.widthFt);
          }
          if (args.xFt !== undefined || args.yFt !== undefined) {
            requireNumbers(args, ['xFt', 'yFt']);
            const corner = at(args.xFt, args.yFt);
            ask.left = corner.x;
            ask.top = corner.y;
          }
          if (args.scale !== undefined) {
            const scale = (args.scale ?? {}) as Record<string, unknown>;
            const from = (scale.from ?? {}) as Record<string, unknown>;
            const to = (scale.to ?? {}) as Record<string, unknown>;
            requireNumbers(from, ['xFt', 'yFt']);
            requireNumbers(to, ['xFt', 'yFt']);
            if (!finite(scale.lengthFt) || scale.lengthFt <= 0) throw new Error('scale.lengthFt must be a positive number of feet');
            ask.scale = { a: at(from.xFt, from.yFt), b: at(to.xFt, to.yFt), length: feetToUnits(scale.lengthFt) };
          }
          for (const key of ['opacity', 'locked', 'visible', 'includeInExport'] as const) {
            if (args[key] !== undefined) ask[key] = args[key];
          }
          // The window prepares the file and saves it through 'plan:background-set',
          // exactly as the New plan dialog and Background Studio do.
          const placed = await ui('trace.set', ask);
          const n = (value: unknown) => (finite(value) ? value : 0);
          const round = (feet: number) => Math.round(feet * 100) / 100;
          return {
            ok: true,
            result: {
              ok: true,
              name: placed.name,
              xFt: round(unitsToFeet(n(placed.x) - frame.originX)),
              yFt: round(unitsToFeet(frame.originY - (n(placed.y) + n(placed.height)))),
              widthFt: round(unitsToFeet(n(placed.width))),
              depthFt: round(unitsToFeet(n(placed.height))),
              opacity: placed.opacity,
              locked: placed.locked,
              visible: placed.visible,
              includeInExport: placed.includeInExport,
              note: 'xFt/yFt is the image\'s top-left corner. Look with get_plan_image, then trace with set_room_outline.',
            },
          };
        }

        case 'seat_view': {
          needPlan();
          const action = String(args.action ?? 'status');
          const ask: Record<string, unknown> = {
            action,
            distances: args.distances,
            turnRightDeg: args.turnRightDeg,
            turnUpDeg: args.turnUpDeg,
            show: args.show,
            ratings: args.ratings,
            edit: args.edit,
            textTool: args.textTool,
          };
          if (action === 'measure') {
            if (Array.isArray(args.ids) && args.ids.length === 2) ask.ids = idList(args.ids);
            else if (Array.isArray(args.points) && args.points.length === 2) {
              const pts = args.points as Array<Record<string, unknown>>;
              pts.forEach((pt) => requireNumbers(pt, ['xFt', 'yFt']));
              ask.points = pts.map((pt) => at(pt.xFt, pt.yFt));
            } else throw new Error('measure needs ids (two objects) or points (two {xFt, yFt})');
          }
          if (action === 'sit') {
            if (finite(args.id)) ask.id = Number(args.id);
            else if (finite(args.seat)) ask.seat = Number(args.seat);
            else if (finite(args.xFt) && finite(args.yFt)) Object.assign(ask, at(args.xFt, args.yFt));
            else throw new Error('sit needs id, seat, or xFt and yFt');
          }
          const seen = await ui('seat.set', ask);
          // Distances come back in metres from the 3D view; the bridge speaks feet.
          const measurements = Array.isArray(seen.measurements)
            ? (seen.measurements as Array<{ label: string; metres: number }>).map((m) => ({
                label: m.label,
                distanceFt: Math.round((m.metres / 0.3048) * 100) / 100,
              }))
            : [];
          return { ok: true, result: { ok: true, ...seen, measurements } };
        }

        case 'export_3d': {
          needPlan();
          if (!ctx.outputPath || !ctx.writeFile) throw new Error('exporting needs the VenueDraft app');
          const what = String(args.what ?? '');
          if (!['picture', 'video', 'ratings'].includes(what)) throw new Error('what must be picture, video or ratings');
          const made = (await ui('seat.export', { what, views: args.views, holdSeconds: args.holdSeconds })) as Record<string, unknown>;
          const ext = String(made.ext ?? 'png');
          const path = ctx.outputPath(args.path, ext);
          if (typeof made.html === 'string') {
            if (!ctx.printHtml) throw new Error('printing needs the VenueDraft app');
            await ctx.printHtml(made.html, path);
          } else await ctx.writeFile(path, Buffer.from(String(made.base64 ?? ''), 'base64'));
          return { ok: true, result: { ok: true, path, ...(made.views ? { views: made.views } : {}) } };
        }

        case 'export_room_app': {
          needPlan();
          const preview = args.preview === true;
          const open = args.open === true;
          if (open && args.path !== undefined) throw new Error('give path or open: true, not both (open uses the Room App\'s own folder)');
          if (!preview && !open && (typeof args.path !== 'string' || !args.path.trim())) {
            throw new Error('path is required: the full path of the folder to write, e.g. /Users/name/Desktop/Show Room App (or open: true to open it in the Room App, or preview: true)');
          }
          const choices = (Array.isArray(args.screens) ? args.screens : []).map((row: Record<string, unknown>) => {
            const screen = finite(row?.objectId) ? row.objectId : typeof row?.screen === 'string' ? row.screen.trim() : '';
            if (screen === '') throw new Error('each entry in screens needs screen (its id or name) or objectId');
            if (row.pixels !== undefined && !isPixels(row.pixels)) throw new Error('pixels must be two whole numbers: [wide, high]');
            return {
              screen,
              ...(typeof row.include === 'boolean' ? { include: row.include } : {}),
              ...(row.pixels ? { pixels: row.pixels } : {}),
              ...(typeof row.final === 'boolean' ? { final: row.final } : {}),
            };
          });
          const made = (await ui('room.export', { stageEnd: args.stageEnd, room3d: args.room3d, screens: choices, preview })) as {
            show: RoomShow;
            stageEnd: string;
            screens: RoomScreen[];
            records: unknown;
            base64?: string;
          };
          const out = {
            show: made.show.show,
            roomM: { width: made.show.room.width_m, depth: made.show.room.depth_m },
            stageEnd: made.stageEnd,
            screens: made.screens.map((s) => ({
              id: s.id,
              name: s.name,
              objectIds: s.nodeIds,
              kind: s.kind,
              included: s.include,
              pixels: s.pixels,
              pixelsFrom: s.pixelsFrom,
              stretchedPercent: stretchOf(s) || undefined,
              notMeasured: s.assumed.length ? assumedWords(s.assumed) : undefined,
            })),
          };
          if (preview) return { ok: true, result: { ok: true, preview: true, ...out } };
          if (!made.show.surfaces.length) return { ok: false, reason: 'no screens to export: add an LED wall, screen or monitor first' };
          const reply = (await ctx.invoke('plan:room-show-save', {
            show: made.show,
            glb: made.base64 ? new Uint8Array(Buffer.from(made.base64, 'base64')) : null,
            records: made.records,
            ...(open ? { open } : { path: args.path }),
          })) as { ok: boolean; reason?: string; path?: string; files?: string[]; opened?: boolean };
          if (!reply.ok) return { ok: false, reason: reply.reason ?? 'could not export' };
          return { ok: true, result: { ok: true, path: reply.path, files: reply.files, openedInRoomApp: reply.opened, ...out } };
        }

        case 'list_views': {
          needPlan();
          const views = parseSavedViews(await ctx.invoke('plan:saved-views'));
          return { ok: true, result: { views: views.map((v) => ({ id: v.id, name: v.name, fromSeat: v.seatId ?? null })) } };
        }

        case 'save_view': {
          needPlan();
          const name = typeof args.name === 'string' ? args.name : undefined;
          return { ok: true, result: { ok: true, ...(await ui('views.save', { name })) } };
        }

        case 'go_to_view':
        case 'delete_view': {
          needPlan();
          const key = String(args.name ?? args.id ?? '').trim();
          if (!key) throw new Error('give the view name or id (list_views shows them)');
          const views = parseSavedViews(await ctx.invoke('plan:saved-views'));
          const view = findSavedView(views, key);
          if (!view) throw new Error(`no saved view "${key}" (list_views shows them)`);
          if (tool === 'go_to_view') return { ok: true, result: { ok: true, ...(await ui('views.go', { view })) } };
          const reply = await call('plan:set-saved-views', views.filter((v) => v.id !== view.id));
          if (reply.ok) await ui('views.reload').catch(() => undefined);
          return finish(reply);
        }

        case 'set_elevation': {
          needPlan();
          const list = idList(args.ids);
          const height = args.heightFt === null ? null : finite(args.heightFt) ? args.heightFt : undefined;
          if (height === undefined) throw new Error('heightFt must be a number of feet, or null to clear it');
          if (height !== null && height < 0) throw new Error('heightFt cannot be below the floor');
          return setHeights(list, height);
        }

        case 'check_space': {
          const session = needPlan();
          let items = spatialItems(session);
          if (args.set !== undefined) {
            const known = setNames(items);
            const [set] = cleanSets([args.set]);
            if (!set || !known.some((k) => k.toLowerCase() === set.toLowerCase())) throw new Error(`set must be one of: ${known.join(', ') || 'none yet, use stage_sets'}`);
            items = items.filter((item) => isInSet(item, set));
          }
          const focus = Array.isArray(args.ids) && args.ids.length ? new Set(idList(args.ids)) : undefined;
          const report = spatialCheck(items, focus);
          const problems = report.loads.filter((l) => l.status !== 'ok');
          const limit = finite(args.limit) && args.limit > 0 ? Math.min(500, Math.floor(args.limit)) : 100;
          return {
            ok: true,
            result: {
              checked: focus ? focus.size : items.length,
              clashes: report.conflicts.slice(0, limit).map(clashInFeet(frameOf(session))),
              moreClashes: report.conflicts.length > limit ? report.conflicts.length - limit : undefined,
              loadProblems: problems.slice(0, limit),
              loadsOk: report.loads.filter((l) => l.status === 'ok').map((l) => ({ id: l.id, name: l.name, note: l.note })),
              note:
                'Planning check, not a rigging sign-off. Weights marked estimated are typical for the kind of item; ratings are conservative typical figures with their basis.',
            },
          };
        }

        case 'clear_plan': {
          needPlan();
          if (args.what === 'stage') return finish(await call('plan:stage-clear'));
          if (args.what !== 'seating' && args.what !== 'gear' && args.what !== 'all') {
            throw new Error('what must be seating, gear, all or stage');
          }
          return finish(await call('plan:clear-furniture', args.what));
        }

        case 'plan_versions': {
          needPlan();
          if (args.action === 'list') {
            const list = ((await ctx.invoke('versions:list')) ?? []) as Array<Record<string, unknown>>;
            return { ok: true, result: { versions: list } };
          }
          if (args.action === 'save') {
            const name = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : 'Saved by AI assistant';
            const reply = (await ctx.invoke('versions:save', name)) as EditReply & { version?: unknown };
            return reply.ok ? { ok: true, result: { ok: true, saved: reply.version } } : finish(reply);
          }
          if (args.action === 'restore') {
            if (typeof args.id !== 'string' || !args.id) throw new Error('id is required: call plan_versions list first');
            return finish(await call('versions:restore', args.id));
          }
          if (args.action === 'rename' || args.action === 'delete') {
            if (typeof args.id !== 'string' || !args.id) throw new Error('id is required: call plan_versions list first');
            if (args.action === 'rename') {
              const name = typeof args.name === 'string' ? args.name.trim() : '';
              if (!name) throw new Error('name is required to rename a version');
              const done = await ctx.invoke('versions:rename', args.id, name);
              return done ? { ok: true, result: { ok: true } } : { ok: false, reason: 'no version with that id' };
            }
            const done = await ctx.invoke('versions:delete', args.id);
            return done ? { ok: true, result: { ok: true } } : { ok: false, reason: 'no version with that id' };
          }
          throw new Error('action must be list, save, restore, rename or delete');
        }

        case 'patch_list': {
          const session = needPlan();
          type Report = {
            cables: Array<{ id: string; type: string; label?: string; lengthFt?: number; from: { item: string; port: string; key?: string }; to: { item: string; port: string; key?: string }; runKey?: string }>;
            devices: Array<{ name: string; planName?: string; planKey?: string; zone?: string; inputs?: string[]; outputs?: string[] }>;
            rows: Array<{ id: string; fromId: number | null; toId: number | null; needFt: number | null; source: string; stockFt: number | null; pullName: string; guessed: boolean }>;
            pull: Array<{ name: string; type: string; stockFt: number | null; count: number; estimated: number }>;
            runs: Array<{ key: string; id: number; name: string; lengthFt: number }>;
            measure?: 'route' | 'direct';
          };
          const read = async () => ((await ctx.invoke('plan:patches')) ?? { cables: [], devices: [], rows: [], pull: [], runs: [] }) as Report;
          const text = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
          const write = async (cables: Report['cables'], devices: Report['devices'], extra?: Record<string, unknown>) => {
            const reply = (await ctx.invoke('plan:set-patches', { cables, devices })) as EditReply & { report?: Report };
            if (reply.doc) ctx.showDoc(reply.doc, false);
            if (!reply.ok) return { ok: false, reason: reply.reason ?? 'could not change the patch list' } as BridgeCallReply;
            const r = reply.report;
            return {
              ok: true,
              result: { ok: true, cables: r?.cables.length ?? cables.length, pull: r?.pull, ...extra },
            } as BridgeCallReply;
          };
          const rowView = (r: Report, filter = '') => {
            const rows = new Map(r.rows.map((x) => [x.id, x] as const));
            const q = filter.toLowerCase();
            return r.cables
              .filter((c) => !q || [c.type, c.label ?? '', c.from.item, c.from.port, c.to.item, c.to.port].join(' ').toLowerCase().includes(q))
              .map((c) => {
                const row = rows.get(c.id);
                return {
                  id: c.id,
                  type: c.type,
                  label: c.label || undefined,
                  from: `${c.from.item}${c.from.port ? ` · ${c.from.port}` : ''}`,
                  to: `${c.to.item}${c.to.port ? ` · ${c.to.port}` : ''}`,
                  fromObjectId: row?.fromId ?? undefined,
                  toObjectId: row?.toId ?? undefined,
                  pinned: c.from.key || c.to.key ? true : undefined,
                  typedFt: c.lengthFt,
                  needFt: row?.needFt ?? undefined,
                  lengthFrom: row?.source,
                  pull: row?.pullName,
                };
              });
          };
          const action = args.action;
          if (action === 'show') {
            await ui('cable.show');
            return { ok: true, result: { ok: true, note: 'Cable mode is open under the plan' } };
          }
          const r = await read();
          if (action === 'list' || action == null) {
            const rows = rowView(r, text(args.filter));
            return {
              ok: true,
              result: {
                count: rows.length,
                cables: rows.slice(0, 500),
                truncated: rows.length > 500 || undefined,
                notOnPlan: r.rows.filter((x) => x.source === 'unknown').length,
                measure: r.measure ?? 'route',
                note:
                  r.measure === 'direct'
                    ? 'lengthFrom: typed, run (a drawn cable run), plan (straight-line estimate from where the gear sits), unknown (an end is not placed)'
                    : 'lengthFrom: typed, run (a drawn cable run), plan (measured along the run Cable mode draws, round gear and seating), unknown (an end is not placed)',
              },
            };
          }
          if (action === 'set_measure') {
            const measure = args.measure === 'direct' ? 'direct' : args.measure === 'route' ? 'route' : null;
            if (!measure) return { ok: false, reason: 'set_measure needs measure: "route" or "direct"' };
            const reply = (await ctx.invoke('plan:set-patches', { cables: r.cables, devices: r.devices, measure })) as EditReply & { report?: Report };
            if (reply.doc) ctx.showDoc(reply.doc, false);
            if (!reply.ok) return { ok: false, reason: reply.reason ?? 'could not change the patch list' };
            return { ok: true, result: { ok: true, measure, pull: reply.report?.pull } };
          }
          if (action === 'pull') return { ok: true, result: { lines: r.pull, total: r.pull.reduce((n, l) => n + l.count, 0) } };
          if (action === 'devices') {
            const { patchDevices } = await import('../format/patch.js');
            const { suggestPorts } = await import('../format/patch-ports.js');
            const devices = patchDevices({ cables: r.cables, devices: r.devices }).map((d) => {
              const own = r.devices.find((x) => x.name.toLowerCase() === d.name.toLowerCase());
              const sug = suggestPorts(d.name);
              return {
                name: d.name,
                planName: own?.planName,
                onePiece: own?.planKey ? true : undefined,
                zone: own?.zone,
                usedOutputs: d.outputs,
                usedInputs: d.inputs,
                suggestedOutputs: sug.outputs.length ? sug.outputs : undefined,
                suggestedInputs: sug.inputs.length ? sug.inputs : undefined,
              };
            });
            return { ok: true, result: { devices } };
          }
          if (action === 'add') {
            const list = Array.isArray(args.cables) ? (args.cables as Array<Record<string, unknown>>).slice(0, 500) : [];
            if (!list.length) throw new Error('cables is required: [{type, fromItem, fromPort, toItem, toPort}]');
            const { newPatchId, canonicalType } = await import('../format/patch.js');
            const added = list.map((c) => ({
              id: newPatchId(),
              type: canonicalType(text(c.type)) || 'Other',
              ...(text(c.label) ? { label: text(c.label) } : {}),
              ...(finite(c.lengthFt) && (c.lengthFt as number) > 0 ? { lengthFt: c.lengthFt as number } : {}),
              from: { item: text(c.fromItem), port: text(c.fromPort) },
              to: { item: text(c.toItem), port: text(c.toPort) },
            }));
            return write([...r.cables, ...added], r.devices, { added: added.map((a) => a.id) });
          }
          if (action === 'update') {
            const id = text(args.id);
            const cable = r.cables.find((c) => c.id === id);
            if (!cable) throw new Error('no cable with that id: call patch_list list first');
            const next = structuredClone(cable);
            const { canonicalType } = await import('../format/patch.js');
            if (args.type != null) next.type = canonicalType(text(args.type)) || 'Other';
            if (args.label != null) next.label = text(args.label) || undefined;
            if (args.lengthFt != null) next.lengthFt = finite(args.lengthFt) && (args.lengthFt as number) > 0 ? (args.lengthFt as number) : undefined;
            if (args.fromItem != null) next.from = { item: text(args.fromItem), port: next.from.port };
            if (args.fromPort != null) next.from.port = text(args.fromPort);
            if (args.toItem != null) next.to = { item: text(args.toItem), port: next.to.port };
            if (args.toPort != null) next.to.port = text(args.toPort);
            const keyOf = (objectId: unknown) => {
              const item = placedItems(session.loaded.document).find((p) => p.nodeId === Number(objectId));
              if (!item) throw new Error(`no placed object with id ${String(objectId)}: call get_plan for ids`);
              return item;
            };
            if (args.fromObjectId != null) {
              const item = keyOf(args.fromObjectId);
              next.from = { item: next.from.item || item.name, port: next.from.port, key: item.key };
            }
            if (args.toObjectId != null) {
              const item = keyOf(args.toObjectId);
              next.to = { item: next.to.item || item.name, port: next.to.port, key: item.key };
            }
            if (args.runId != null) {
              if (Number(args.runId) === 0) delete next.runKey;
              else {
                const run = r.runs.find((x) => x.id === Number(args.runId));
                if (!run) throw new Error('that id is not a drawn cable run (draw one with add_cable_run)');
                next.runKey = run.key;
              }
            }
            return write(r.cables.map((c) => (c.id === id ? next : c)), r.devices);
          }
          if (action === 'remove') {
            const ids = new Set(Array.isArray(args.ids) ? args.ids.map(String) : []);
            if (!ids.size) throw new Error('ids is required');
            const kept = r.cables.filter((c) => !ids.has(c.id));
            return write(kept, r.devices, { removed: r.cables.length - kept.length });
          }
          if (action === 'clear') return write([], r.devices, { removed: r.cables.length });
          if (action === 'set_device') {
            const name = text(args.name);
            if (!name) throw new Error('name is required');
            const k = name.toLowerCase();
            const own = r.devices.find((d) => d.name.toLowerCase() === k) ?? { name };
            const listOf = (v: unknown) => (Array.isArray(v) ? v.map(text).filter(Boolean) : undefined);
            const one = args.objectId != null ? placedItems(session.loaded.document).find((p) => p.nodeId === Number(args.objectId)) : undefined;
            if (args.objectId != null && !one) throw new Error(`no placed object with id ${String(args.objectId)}: call get_plan for ids`);
            const next = {
              name: own.name,
              planName: one ? one.name : args.planName != null ? text(args.planName) || undefined : own.planName,
              planKey: one ? one.key : args.planName != null ? undefined : own.planKey,
              zone: args.zone != null ? text(args.zone) || undefined : own.zone,
              inputs: listOf(args.inputs) ?? own.inputs,
              outputs: listOf(args.outputs) ?? own.outputs,
            };
            return write(r.cables, [...r.devices.filter((d) => d.name.toLowerCase() !== k), next]);
          }
          if (action === 'import') {
            const csv = typeof args.csv === 'string' ? args.csv : '';
            const path = text(args.path);
            if (!csv && !path) throw new Error('give csv (the text) or path (a .csv file)');
            const reply = (await ctx.invoke('plan:patches-import', {
              ...(csv ? { text: csv } : { path }),
              mode: args.mode === 'replace' ? 'replace' : 'add',
            })) as EditReply & { imported?: number; skipped?: number; warnings?: string[]; report?: Report };
            if (reply.doc) ctx.showDoc(reply.doc, false);
            if (!reply.ok) return { ok: false, reason: reply.reason ?? 'could not read that patch list' };
            return {
              ok: true,
              result: {
                ok: true,
                imported: reply.imported,
                skipped: reply.skipped || undefined,
                warnings: reply.warnings?.length ? reply.warnings : undefined,
                cables: reply.report?.cables.length,
                pull: reply.report?.pull,
              },
            };
          }
          if (action === 'export') {
            const path = text(args.path);
            const reply = (await ctx.invoke('plan:patches-export', path ? { path } : { returnText: true })) as {
              ok: boolean;
              path?: string;
              csv?: string;
              reason?: string;
            };
            if (!reply.ok) return { ok: false, reason: reply.reason ?? 'could not export' };
            return { ok: true, result: path ? { ok: true, path: reply.path } : { ok: true, csv: reply.csv } };
          }
          throw new Error('action must be list, add, update, remove, clear, import, export, pull, devices, set_device or show');
        }

        case 'fix_show': {
          const session = needPlan();
          const found = findShowFixes(session.scene, itemLevels(session));
          const listed = { duplicates: found.removed, drawnBackwards: found.turnedRound, stepsBackwards: found.stepsTurned };
          if (args.apply !== true || !fixCount(found)) {
            return { ok: true, result: { ...listed, note: fixCount(found) ? 'call again with apply true to fix them' : 'nothing to fix' } };
          }
          const reply = (await call('plan:fix-show')) as Parameters<typeof finish>[0] & { fixes?: ShowFixes; left?: number };
          return finish(reply, { ...reply.fixes, stillNeedsALook: reply.left });
        }

        case 'gear_list': {
          const state = () => ctx.gearState?.() ?? null;
          const summary = (gear: ReturnType<typeof state>) => {
            if (!gear) return { open: false, note: 'no gear list is open; action "new" starts one' };
            const rows = (items: GearItem[]): unknown[] =>
              items.map((item) => ({
                id: item.id,
                quantity: item.quantity,
                description: item.description,
                checked: item.checked || undefined,
                note: item.note || undefined,
                package: item.children.length ? rows(item.children) : undefined,
              }));
            return {
              open: true,
              path: gear.path,
              unsaved: gear.dirty,
              lists: gear.lists.map((list, listIndex) => ({
                listIndex,
                title: list.title,
                departments: list.departments.map((d) => ({ id: d.id, name: d.name, items: rows(d.items) })),
              })),
            };
          };
          const listIndex = finite(args.listIndex) ? Math.max(0, Math.floor(args.listIndex)) : 0;
          const show = async (reply: { ok?: boolean; reason?: string; gear?: unknown; createdId?: string } | null) => {
            if (!reply) return { ok: false, reason: 'the user cancelled' } as BridgeCallReply;
            if (reply.ok === false) return { ok: false, reason: reply.reason ?? 'refused' } as BridgeCallReply;
            const gear = (reply.gear ?? reply) as unknown;
            await ctx.ui?.('gear.set', { gear }).catch(() => undefined);
            return { ok: true, result: { ok: true, createdId: reply.createdId, ...summary(state()) } } as BridgeCallReply;
          };
          switch (args.action) {
            case 'status':
              return { ok: true, result: summary(state()) };
            case 'new':
              return show((await ctx.invoke('gear:new')) as never);
            case 'add-department':
              if (typeof args.name !== 'string' || !args.name.trim()) throw new Error('name is required');
              return show((await ctx.invoke('gear:add-department', listIndex, args.name)) as never);
            case 'add': {
              const gear = state();
              const list = gear?.lists[listIndex];
              if (!list) throw new Error('no gear list is open; action "new" starts one');
              const wanted = typeof args.department === 'string' ? args.department.trim().toLowerCase() : '';
              const dept = list.departments.find((d) => d.id === args.department || d.name.toLowerCase() === wanted) ?? (!wanted ? list.departments[0] : undefined);
              if (!dept) throw new Error(`no department "${String(args.department)}"; add it with action "add-department"`);
              if (typeof args.description !== 'string' || !args.description.trim()) throw new Error('description is required');
              const qty = finite(args.quantity) ? Math.max(0, Math.floor(args.quantity)) : 1;
              const parent = typeof args.parentId === 'string' && args.parentId ? args.parentId : null;
              return show((await ctx.invoke('gear:add', listIndex, dept.id, parent, args.description, qty)) as never);
            }
            case 'update': {
              if (typeof args.itemId !== 'string' || !args.itemId) throw new Error('itemId is required: call status first');
              const patch: Record<string, unknown> = {};
              if (finite(args.quantity)) patch.quantity = Math.max(0, Math.floor(args.quantity));
              if (typeof args.description === 'string') patch.description = args.description;
              if (typeof args.checked === 'boolean') patch.checked = args.checked;
              if (args.remove === true) patch.remove = true;
              if (!Object.keys(patch).length) throw new Error('give quantity, description, checked or remove');
              return show((await ctx.invoke('gear:update', listIndex, args.itemId, patch)) as never);
            }
            case 'duplicate':
              if (typeof args.itemId !== 'string' || !args.itemId) throw new Error('itemId is required');
              return show((await ctx.invoke('gear:duplicate', listIndex, args.itemId)) as never);
            case 'open':
            case 'import': {
              if (!ctx.allowFile) throw new Error('opening files needs the VenueDraft app');
              const path = ctx.allowFile(String(args.path ?? ''), args.action === 'open' ? ['.json'] : ['.pdf']);
              const opened = await show((await ctx.invoke(args.action === 'open' ? 'gear:open-path' : 'gear:import-path', path)) as never);
              if (!opened.ok) return opened;
              // A real pull sheet is hundreds of rows: say what is in it, not all of it.
              const read = state();
              return {
                ok: true,
                result: {
                  ok: true,
                  open: true,
                  path: read?.path,
                  lists: (read?.lists ?? []).map((list, i) => ({
                    listIndex: i,
                    title: list.title,
                    departments: list.departments.map((d) => ({ id: d.id, name: d.name, rows: walkItems({ ...list, departments: [d] }).length })),
                  })),
                  next: 'match gives the short list of gear to draw; status gives every row with its id',
                },
              };
            }
            case 'restore':
              return show((await ctx.invoke('gear:restore-last')) as never);
            case 'undo':
              return show((await ctx.invoke('gear:undo')) as never);
            case 'redo':
              return show((await ctx.invoke('gear:redo')) as never);
            case 'link': {
              const reply = (await ctx.invoke('show:link-current', listIndex)) as { ok?: boolean; reason?: string } | null;
              return reply?.ok === false ? { ok: false, reason: reply.reason ?? 'refused' } : { ok: true, result: { ok: true, linked: true } };
            }
            case 'compare': {
              // With a path, the pull sheet is read in memory and checked
              // against the open plan; the Gear tab's own list is untouched.
              needPlan();
              const fromPdf = typeof args.path === 'string' && args.path.trim() !== '';
              let report: ReconcileReport | null;
              if (fromPdf) {
                if (!ctx.allowFile) throw new Error('reading a pull sheet needs the VenueDraft app');
                const path = ctx.allowFile(String(args.path), ['.pdf']);
                report = ((await ctx.invoke('gear:reconcile-path', path, listIndex)) as ReconcileReport | null) ?? null;
              } else {
                report = ((await ctx.invoke('gear:reconcile', listIndex)) as ReconcileReport | null) ?? null;
              }
              if (!report) {
                return {
                  ok: false,
                  reason: fromPdf
                    ? 'that pull sheet has no list at that listIndex'
                    : 'no gear list is open: pass path (a pull sheet PDF) or import one first',
                };
              }
              return { ok: true, result: compactReconcile(report) };
            }
            case 'match': {
              // Each pull sheet row against the library, so an assistant knows
              // at once which gear it can place by name and which is missing,
              // instead of a search_library call per row.
              const gear = state();
              const list = gear?.lists[listIndex];
              if (!list) throw new Error('no gear list is open; import a pull sheet first (action "import")');
              const inventory = (await ctx.invoke('inventory:list', '', null, null)) as {
                items?: Array<{ name: string; department?: string; category?: string; view?: string; width?: number; height?: number }>;
              };
              const library = (inventory?.items ?? [])
                .filter(drawnFromAbove)
                .map((item) => ({ ...item, tokens: searchTokens(`${item.name} ${item.category ?? ''}`) }));
              // Rows the plan never draws (cable, cases, drape hardware) are only
              // counted: on a real pull sheet they are most of it.
              const matched: unknown[] = [];
              const unsure: unknown[] = [];
              const missing: unknown[] = [];
              let notDrawn = 0;
              const { listed } = pullRows(list);
              const weight = (t: string) => (isModelToken(t) ? 3 : /\d/.test(t) ? 1 : 1.5);
              const size = (units: number | undefined) => (finite(units) ? hundredths(unitsToFeet(units)) : undefined);
              for (const { name: description, quantity, department } of listed.values()) {
                const words = searchTokens(description);
                if (!words.length || words.every((w) => GENERIC_ROW_WORDS.has(w))) continue;
                const row = { quantity, description, department };
                const same = sameGear(library, description);
                if (same) {
                  matched.push({ ...row, library: same.name, widthFt: size(same.width), depthFt: size(same.height) });
                  continue;
                }
                if (notWorthDrawing(description)) {
                  notDrawn++;
                  continue;
                }
                // Close guesses: at least half the words that matter, and nothing
                // that makes it other gear (a size, a wash for a spot, a case).
                const total = words.reduce((sum, w) => sum + weight(w), 0);
                const close = library
                  .map((lib) => ({ lib, share: words.reduce((sum, w) => sum + (matchScore([w], lib.tokens) > 0 ? weight(w) : 0), 0) / total }))
                  .filter((r) => r.share >= 0.5 && words.length > 1 && !compareNames(description, r.lib.name).clash)
                  .sort((x, y) => y.share - x.share || x.lib.name.length - y.lib.name.length);
                if (close.length) unsure.push({ ...row, candidates: close.slice(0, 3).map((r) => r.lib.name) });
                else missing.push(row);
              }
              return {
                ok: true,
                result: {
                  rows: listed.size,
                  matched,
                  unsure,
                  missing,
                  notDrawn,
                  note:
                    'This is the list to draw. matched: place by the library name. unsure: check the candidates with ' +
                    'search_library. missing: not in the library; place it by its own name (it draws by kind or as a box) or add it ' +
                    'with edit_gear. notDrawn: cable, cases and hardware nobody draws, only counted.',
                },
              };
            }
            case 'save': {
              const reply = (await ctx.invoke('gear:save', false)) as { ok?: boolean; reason?: string; path?: string; cancelled?: boolean } | null;
              if (!reply || reply.cancelled) return { ok: false, reason: 'the user cancelled' };
              return reply.ok === false ? { ok: false, reason: reply.reason ?? 'refused' } : { ok: true, result: { ok: true, path: reply.path } };
            }
            case 'export-csv': {
              const list = state()?.lists[listIndex];
              if (!list) throw new Error('no gear list is open');
              if (!ctx.outputPath || !ctx.writeFile) throw new Error('exporting needs the VenueDraft app');
              const path = ctx.outputPath(args.path, 'csv');
              await ctx.writeFile(path, toCsv(list));
              return { ok: true, result: { ok: true, path } };
            }
            case 'export-pdf': {
              if (!ctx.outputPath || !ctx.gearListPdf) throw new Error('exporting needs the VenueDraft app');
              return { ok: true, result: { ok: true, path: await ctx.gearListPdf(ctx.outputPath(args.path, 'pdf'), listIndex) } };
            }
            default:
              throw new Error('action must be status, new, open, import, add-department, add, update, duplicate, restore, undo, redo, compare, match, link, save, export-csv or export-pdf');
          }
        }

        case 'scale_plan': {
          needPlan();
          if (!finite(args.dimensionId) || !finite(args.lengthFt) || args.lengthFt <= 0) {
            throw new Error('dimensionId (a dimension line id from get_plan) and lengthFt (its real length) are required');
          }
          return finish(await call('edit:scale-to-dimension', args.dimensionId, feetToUnits(args.lengthFt)));
        }

        case 'seating_presets': {
          if (args.action === 'list') return { ok: true, result: { presets: (await ctx.invoke('plan:list-bank-presets')) ?? [] } };
          if (args.action === 'delete') {
            if (typeof args.id !== 'string' || !args.id) throw new Error('id is required: call list first');
            await ctx.invoke('plan:delete-bank-preset', args.id);
            return { ok: true, result: { ok: true } };
          }
          throw new Error('action must be list or delete');
        }

        case 'stacks': {
          needPlan();
          if (args.action === 'attach' || args.action === 'attach-stairs') {
            if (!finite(args.parentId) || !finite(args.childId)) throw new Error('parentId and childId are object ids from get_plan');
            const channel = args.action === 'attach' ? 'edit:attach-stack' : 'edit:attach-stairs';
            return finish(await call(channel, args.parentId, args.childId));
          }
          if (args.action === 'detach') return finish(await call('edit:detach-stack', idList(args.ids)));
          throw new Error('action must be attach, attach-stairs or detach');
        }

        case 'schedule_field': {
          needPlan();
          if (!finite(args.id)) throw new Error('id is an object id from get_plan');
          if (typeof args.field !== 'string' || !args.field.trim()) throw new Error('field is required, e.g. "purpose", "channel"');
          const session = needPlan();
          const field = args.field.trim().toLowerCase();
          if (!(SCHEDULE_FIELDS as readonly string[]).includes(field)) {
            throw new Error(`field must be one of ${SCHEDULE_FIELDS.join(', ')}`);
          }
          const row = (await scheduleRows(session)).get(args.id);
          if (!row) return { ok: false, reason: 'not a placed item: labels, walls and lines have no schedule row' };
          const reply = (await ctx.invoke('schedule:set-field', row.key, field, String(args.value ?? ''))) as EditReply;
          return reply?.ok === false ? { ok: false, reason: reply.reason ?? 'refused' } : { ok: true, result: { ok: true } };
        }

        case 'layout_kits': {
          if (args.action === 'list') {
            const kits = ((await ctx.invoke('plan:list-layout-kits')) ?? []) as KitCandidate[];
            // The same pick Show Setup offers: the brief's headcount and layout
            // first, else the biggest kit that fits the room as drawn.
            const frame = frameOf(ctx.session());
            const suggestion = suggestKit(kits, ctx.session() ? await showBrief(ctx) : null, {
              widthFt: frame.widthFt ?? undefined,
              depthFt: frame.depthFt ?? undefined,
            });
            return {
              ok: true,
              result: {
                kits,
                ...(suggestion ? { suggested: { id: suggestion.kitId, why: suggestion.reason, oversize: suggestion.oversize } } : {}),
              },
            };
          }
          if (args.action === 'delete') {
            if (typeof args.id !== 'string' || !args.id) throw new Error('id is required: call layout_kits list first');
            const reply = (await ctx.invoke('plan:delete-layout-kit', args.id)) as { ok: boolean; reason?: string };
            if (!reply?.ok) throw new Error(reply?.reason ?? 'could not delete the template');
            return { ok: true, result: { ok: true, deleted: args.id } };
          }
          needPlan();
          if (args.action === 'save') {
            const name = typeof args.name === 'string' ? args.name.trim() : '';
            if (!name) throw new Error('name is required to save a kit');
            const reply = (await ctx.invoke('plan:save-open-as-kit', name)) as EditReply & { id?: string };
            return reply && reply.ok !== false ? { ok: true, result: { ok: true, saved: reply } } : finish(reply);
          }
          if (args.action === 'apply') {
            if (typeof args.id !== 'string' || !args.id) throw new Error('id is required: call layout_kits list first');
            const include = Array.isArray(args.include) ? (args.include as string[]) : null;
            const has = (part: string) => (include ? include.includes(part) : undefined);
            return finish(
              await call('plan:apply-layout-recipe', args.id, {
                kitId: args.id,
                replaceExistingSeating: args.replaceSeating === true,
                replaceExistingGear: args.replaceGear === true,
                includeStage: has('stage'),
                includeSeating: has('seating'),
                includeGear: has('gear'),
                includeAnnotations: has('notes'),
                includeCables: has('cables'),
              }),
            );
          }
          throw new Error('action must be list, apply, save or delete');
        }

        case 'edit_gear': {
          const id = typeof args.id === 'string' ? args.id : '';
          const needId = () => {
            if (!id) throw new Error('id is required: find it with search_library');
          };
          let reply: EditReply & { id?: string; changed?: boolean };
          if (args.action === 'add') {
            const name = typeof args.name === 'string' ? args.name.trim() : '';
            if (!name) throw new Error('name is required');
            reply = (await ctx.invoke('inventory:add', name, typeof args.department === 'string' ? args.department : undefined)) as typeof reply;
          } else if (args.action === 'update') {
            needId();
            const patch: Record<string, unknown> = {};
            if (typeof args.name === 'string' && args.name.trim()) patch.name = args.name.trim();
            if (typeof args.department === 'string') patch.department = args.department;
            if (typeof args.notes === 'string') patch.notes = args.notes;
            // Inventory sizes are in plan units: tenths of an inch.
            if (finite(args.widthIn) && args.widthIn > 0) patch.width = args.widthIn * 10;
            if (finite(args.depthIn) && args.depthIn > 0) patch.height = args.depthIn * 10;
            if (args.quantityOwned === null || finite(args.quantityOwned)) patch.quantityOwned = args.quantityOwned;
            if (!Object.keys(patch).length) throw new Error('give at least one of name, department, widthIn, depthIn, notes, quantityOwned');
            reply = (await ctx.invoke('inventory:update', id, patch)) as typeof reply;
          } else if (args.action === 'duplicate') {
            needId();
            reply = (await ctx.invoke('inventory:duplicate', id, typeof args.name === 'string' ? args.name : undefined)) as typeof reply;
          } else if (args.action === 'remove') {
            needId();
            reply = (await ctx.invoke('inventory:remove', id)) as typeof reply;
          } else if (args.action === 'restore') {
            reply = (await ctx.invoke('inventory:restore-last')) as typeof reply;
          } else {
            throw new Error('action must be add, update, duplicate, remove or restore');
          }
          if (!reply?.ok) return { ok: false, reason: reply?.reason ?? 'refused' };
          await ctx.ui?.('inventory.reload', {}).catch(() => undefined);
          return { ok: true, result: { ok: true, id: reply.id ?? id, changed: reply.changed } };
        }

        case 'plan_folders': {
          const id = typeof args.id === 'string' ? args.id : '';
          const needId = () => {
            if (!id) throw new Error('id is required: call plan_folders list first');
          };
          const parent = typeof args.parentId === 'string' && args.parentId ? args.parentId : null;
          let reply: unknown;
          switch (args.action) {
            case 'list':
              return { ok: true, result: (await ctx.invoke('plan-folders:list')) as object };
            case 'create': {
              const name = typeof args.name === 'string' ? args.name.trim() : '';
              if (!name) throw new Error('name is required');
              reply = await ctx.invoke('plan-folders:create', name, parent);
              break;
            }
            case 'rename':
              needId();
              if (typeof args.name !== 'string' || !args.name.trim()) throw new Error('name is required');
              reply = await ctx.invoke('plan-folders:rename', id, args.name.trim());
              break;
            case 'move':
              needId();
              reply = await ctx.invoke('plan-folders:move', id, parent);
              break;
            case 'remove':
              needId();
              reply = await ctx.invoke('plan-folders:remove', id);
              break;
            case 'add-current':
              needId();
              reply = await ctx.invoke('plan-folders:add-current', id);
              break;
            case 'cleanup-missing':
              reply = await ctx.invoke('plan-folders:cleanup-missing', id || null);
              break;
            case 'remove-plan':
              needId();
              if (typeof args.path !== 'string' || !args.path) throw new Error('path is required');
              reply = await ctx.invoke('plan-folders:remove-plan', id, args.path);
              break;
            default:
              throw new Error('action must be list, create, rename, move, remove, add-current, remove-plan or cleanup-missing');
          }
          await ctx.ui?.('folders.reload', {}).catch(() => undefined);
          const out = (reply ?? {}) as Record<string, unknown>;
          if (out.ok === false) return { ok: false, reason: String(out.reason ?? 'refused') };
          return { ok: true, result: { ok: true, ...out } };
        }

        case 'get_settings': {
          const all = ((await ctx.invoke('settings:get')) ?? {}) as Record<string, unknown>;
          const section = typeof args.section === 'string' ? args.section.trim() : '';
          if (section) {
            if (!(section in all)) throw new Error(`no settings section "${section}"; sections are ${Object.keys(all).join(', ')}`);
            return { ok: true, result: { [section]: all[section], note: LENGTH_NOTE } };
          }
          return { ok: true, result: { ...all, note: LENGTH_NOTE } };
        }

        case 'set_settings': {
          const patch = args.patch;
          if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('patch must be an object of sections');
          const current = ((await ctx.invoke('settings:get')) ?? {}) as Record<string, unknown>;
          for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
            if (key === 'assistants') throw new Error('only the user can change the AI assistants settings');
            if (!(key in current)) throw new Error(`no settings section "${key}"; sections are ${Object.keys(current).join(', ')}`);
            if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${key} must be an object of fields`);
          }
          const reply = (await ctx.invoke('settings:patch', patch)) as { ok?: boolean; settings?: Record<string, unknown> };
          await ui('settings.reload').catch(() => undefined);
          const changed = Object.fromEntries(Object.keys(patch as object).map((key) => [key, reply?.settings?.[key]]));
          return { ok: true, result: { ok: true, changed } };
        }

        case 'get_app_info': {
          const version = String((await ctx.invoke('app:version').catch(() => '')) ?? '');
          if (args.checkForUpdate === true) await ctx.invoke('app:check-update').catch(() => undefined);
          const count = finite(args.releases) && args.releases > 0 ? Math.min(20, Math.floor(args.releases)) : 3;
          return {
            ok: true,
            result: {
              version,
              platform: process.platform,
              checkedForUpdate: args.checkForUpdate === true ? 'asked; if one is available the app shows its update prompt' : undefined,
              releases: (version ? releasesUpTo(version) : []).slice(0, count),
              forAssistants: AI_FEATURES,
            },
          };
        }

        case 'control_surfaces': {
          if (args.action === 'loupedeck-layout') return { ok: true, result: loupedeckLayout() };
          const channel = {
            status: 'control-surface:status',
            'install-stream-deck': 'control-surface:install-stream-deck',
            'save-loupedeck': 'control-surface:save-loupedeck-profile',
            'save-profiles': 'control-surface:save-deck-profiles',
          }[String(args.action)];
          if (!channel) throw new Error('action must be status, install-stream-deck, save-loupedeck, save-profiles or loupedeck-layout');
          const reply = (await ctx.invoke(channel)) as Record<string, unknown> | null;
          if (reply && reply.ok === false) return { ok: false, reason: String(reply.reason ?? 'refused') };
          return { ok: true, result: reply ?? { ok: true } };
        }

        case 'group_objects':
          needPlan();
          return finish(await call('edit:group', idList(args.ids)));

        case 'ungroup_objects':
          needPlan();
          return finish(await call('edit:ungroup', idList(args.ids)));

        case 'align_objects': {
          needPlan();
          const mode = ALIGN_MODES[String(args.mode)];
          if (!mode) throw new Error(`mode must be one of ${Object.keys(ALIGN_MODES).join(', ')}`);
          return finish(await call('edit:arrange', mode, idList(args.ids)));
        }

        case 'flip_objects':
          needPlan();
          if (args.axis !== 'horizontal' && args.axis !== 'vertical') throw new Error('axis must be horizontal or vertical');
          return batch(args.axis === 'horizontal' ? 'flip-horizontal' : 'flip-vertical', idList(args.ids), 0, 0, {
            withChairs: true,
            each: args.each === true,
          });

        case 'set_stacking':
          needPlan();
          if (args.order !== 'front' && args.order !== 'back') throw new Error('order must be front or back');
          return batch(args.order === 'front' ? 'bring-to-front' : 'send-to-back', idList(args.ids));

        case 'set_color':
          needPlan();
          return batch('recolor', idList(args.ids), parseHexColor(args.color));

        case 'set_wall_distance': {
          needPlan();
          requireNumbers(args, ['distanceFt']);
          return finish(
            await call('edit:setback-from-wall', idList(args.ids), feetToUnits(args.distanceFt), {
              mode: args.mode === 'group' ? 'group' : 'each',
              faceWall: args.faceWall === true,
            }),
          );
        }

        case 'add_section': {
          const session = needPlan();
          requireNumbers(args, ['id']);
          let id = Number(args.id);
          const count = finite(args.count) ? Math.max(1, Math.min(40, Math.floor(args.count))) : 1;
          const made: number[] = [];
          const frame = frameOf(session);
          // Which way the run goes from a section joined at neither end: as
          // asked, else to the side with more room, never blindly to the left.
          const ways: Record<string, { x: number; y: number }> = { left: { x: -1, y: 0 }, right: { x: 1, y: 0 }, up: { x: 0, y: 1 }, down: { x: 0, y: -1 } };
          const toward = args.toward === undefined ? undefined : ways[String(args.toward)];
          if (args.toward !== undefined && !toward) throw new Error('toward must be left, right, up or down (on screen)');
          const inRoom = (x: number, y: number) =>
            frame.widthFt == null || frame.depthFt == null ||
            (x >= frame.originX - 12 && x <= frame.originX + feetToUnits(frame.widthFt) + 12 && y <= frame.originY + 12 && y >= frame.originY - feetToUnits(frame.depthFt) - 12);
          const outside: number[] = [];
          for (let i = 0; i < count; i++) {
            const live = ctx.session() ?? session;
            const items = jointItems(live);
            if (!items.has(id)) {
              throw new Error(
                `object ${id} is not a drape or truss section with joints (get_object shows joints); place a section first`,
              );
            }
            const [j0, j1] = items.get(id)!.joints;
            const open = j0 && j1 && frame.widthFt != null && frame.depthFt != null
              ? { x: frame.originX + feetToUnits(frame.widthFt) / 2 - (j0.x + j1.x) / 2, y: frame.originY - feetToUnits(frame.depthFt) / 2 - (j0.y + j1.y) / 2 }
              : undefined;
            const offset = nextSectionOffset(items, id, toward ?? open);
            if (!offset) return { ok: false, reason: `section ${id} is joined at both ends; add from the section at the end of the run` };
            if (i === 0 && toward && offset.dx * toward.x + offset.dy * toward.y < 0) {
              return { ok: false, reason: `section ${id}'s free end points the other way; name the section at the ${String(args.toward)} end of the run` };
            }
            const copied = await call(
              'edit:batch',
              'duplicate',
              [id],
              offset.dx,
              offset.dy,
              offset.mirrorAt ? { mirrorAt: offset.mirrorAt } : undefined,
            );
            if (copied.doc) ctx.showDoc(copied.doc, false);
            const fresh = copied.created?.[0];
            if (!copied.ok || fresh == null) return { ok: false, reason: copied.reason ?? 'the section could not be added' };
            made.push(fresh);
            if (i === 0 && finite(args.turnDeg) && args.turnDeg % 360 !== 0) {
              const after = ctx.session() ?? live;
              const near = jointItems(after).get(fresh);
              const shared = near?.joints.find((p) =>
                (items.get(id)?.joints ?? []).some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= 2),
              );
              if (shared) {
                const turned = await call('edit:batch', 'rotate', [fresh], args.turnDeg, 0, { pivot: shared });
                if (turned.doc) ctx.showDoc(turned.doc, false);
                if (!turned.ok) return { ok: false, reason: `added, but could not turn it: ${turned.reason ?? 'refused'}` };
              }
            }
            id = fresh;
            const ends = jointItems(ctx.session() ?? live).get(fresh)?.joints ?? [];
            if (ends.some((p) => !inRoom(p.x, p.y))) outside.push(fresh);
          }
          const last = jointItems(ctx.session() ?? session).get(id)?.joints ?? [];
          const feetAt = (p: { x: number; y: number }) => ({
            xFt: Math.round(unitsToFeet(p.x - frame.originX) * 100) / 100,
            yFt: Math.round(unitsToFeet(frame.originY - p.y) * 100) / 100,
          });
          return {
            ok: true,
            result: {
              ok: true,
              created: made,
              lastSection: id,
              lastSectionEnds: last.map(feetAt),
              ...(outside.length ? { outsideRoom: outside, warning: `${outside.length} of ${made.length} sections reach past the room walls. If that is wrong, undo {calls: 1} and give toward.` } : {}),
            },
          };
        }

        case 'draw_arc': {
          needPlan();
          requireNumbers(args, ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft', 'throughXFt', 'throughYFt']);
          return finish(
            await call('plan:draw-arc', at(args.x1Ft, args.y1Ft), at(args.x2Ft, args.y2Ft), at(args.throughXFt, args.throughYFt), null),
          );
        }

        case 'add_columns': {
          needPlan();
          requireNumbers(args, ['xFt', 'yFt']);
          const shape = args.shape === 'round' ? 'round' : args.shape === 'polygon' ? 'polygon' : 'rect';
          const width = feetToUnits(finite(args.widthFt) ? args.widthFt : 2);
          const depth = finite(args.depthFt) ? feetToUnits(args.depthFt) : width;
          const point = at(args.xFt, args.yFt);
          const columns = finite(args.columns) ? Math.max(1, Math.floor(args.columns)) : 1;
          const rows = finite(args.rows) ? Math.max(1, Math.floor(args.rows)) : 1;
          const spec = { shape, width, depth, sides: shape === 'polygon' ? 8 : undefined, x: point.x, y: point.y };
          if (columns === 1 && rows === 1) return finish(await call('plan:column-add', spec));
          requireNumbers(args, columns > 1 && rows > 1 ? ['spacingXFt', 'spacingYFt'] : columns > 1 ? ['spacingXFt'] : ['spacingYFt']);
          return finish(
            await call('plan:column-grid', {
              ...spec,
              columns,
              rows,
              spacingX: optionalFeet(args.spacingXFt) ?? 0,
              // Down the screen is -y on the sheet.
              spacingY: -(optionalFeet(args.spacingYFt) ?? 0),
            }),
          );
        }

        case 'dimension_room':
          needPlan();
          return finish(await call('plan:room-dimension', { corners: args.corners === true }));

        case 'set_table_seats': {
          needPlan();
          requireNumbers(args, ['seats']);
          return finish(
            await call('plan:set-table-seats', {
              tableIds: idList(args.tableIds),
              seats: Math.max(0, Math.floor(Number(args.seats))),
              chair: typeof args.chair === 'string' && args.chair.trim() ? args.chair.trim() : undefined,
            }),
          );
        }

        case 'number_tables': {
          needPlan();
          const order = ['left-right', 'top-bottom', 'right-left', 'bottom-top'].includes(String(args.order))
            ? args.order
            : 'left-right';
          return finish(
            await call('plan:auto-number-tables', {
              tableIds: idList(args.tableIds),
              start: finite(args.start) ? Math.floor(args.start) : 1,
              order,
            }),
          );
        }

        case 'calculate_projection':
          return { ok: true, result: projectionAnswer(args) };

        case 'place_projector': {
          const session = needPlan();
          requireNumbers(args, ['throwFt']);
          const screenNodeId = finite(args.screenId) ? Number(args.screenId) : null;
          if (screenNodeId != null && !session.index.byId.has(screenNodeId)) throw new Error(`no object with id ${screenNodeId}`);
          const widthFt = finite(args.screenWidthFt) ? args.screenWidthFt : finite(args.screenHeightFt) ? (args.screenHeightFt * 16) / 9 : 16;
          const heightFt = finite(args.screenHeightFt) ? args.screenHeightFt : (widthFt * 9) / 16;
          const projector = typeof args.projector === 'string' && args.projector.trim() ? args.projector.trim() : 'Projector';
          const model = PROJECTORS.find((p) => p.name.toLowerCase() === projector.toLowerCase() || p.id === projector);
          return finish(
            await call('plan:place-projection', {
              screenNodeId,
              projectorName: model?.name ?? projector,
              body: model?.body ?? { width: 240, depth: 300 },
              throwDistance: feetToUnits(args.throwFt),
              screenWidth: feetToUnits(widthFt),
              screenHeight: feetToUnits(heightFt),
            }),
          );
        }

        case 'add_led_wall': {
          needPlan();
          const ledEnds = ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft'].some((k) => args[k] !== undefined);
          if (ledEnds) {
            // From end to end, as walls are measured off a drawing.
            if (args.xFt !== undefined || args.yFt !== undefined || args.rotationDeg !== undefined || args.columns !== undefined || args.pixels !== undefined) {
              throw new Error('give the two ends (x1Ft, y1Ft, x2Ft, y2Ft) or xFt, yFt, columns and rotationDeg, not both: the ends set all of those');
            }
            requireNumbers(args, ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft', 'rows']);
          } else if (args.replaceId === undefined) requireNumbers(args, ['xFt', 'yFt']);
          const picture = typeof args.pixels === 'string' ? parsePixels(args.pixels) : null;
          if (args.pixels != null && !picture) throw new Error('pixels must look like "1920x1080"');
          if (!picture && !ledEnds) requireNumbers(args, ['columns', 'rows']);
          const panel = typeof args.panel === 'string' && args.panel.trim() ? args.panel.trim() : picture ? HD_PANEL : '';
          if (!panel) throw new Error('panel is required');
          const curveDeg = finite(args.curveDeg) ? Math.max(-180, Math.min(180, args.curveDeg)) : undefined;
          let fit: { xFt: number; yFt: number; rotationDeg: number; askedFt: number; drawnFt: number } | null = null;
          if (ledEnds) {
            const spec = panelSpec(panel);
            if (!spec) throw new Error(`no panel called ${panel}; panels are ${PANEL_TYPES.map((p) => p.id).join(', ')}`);
            const [x1, y1, x2, y2] = [Number(args.x1Ft), Number(args.y1Ft), Number(args.x2Ft), Number(args.y2Ft)];
            const askedFt = Math.hypot(x2 - x1, y2 - y1);
            const bend = ((curveDeg ?? 0) * Math.PI) / 180;
            const columnFt = spec.widthMm / 304.8;
            const columns = Math.max(1, Math.round(arcLengthFor(askedFt, bend) / columnFt));
            args = { ...args, columns };
            fit = {
              xFt: (x1 + x2) / 2,
              yFt: (y1 + y2) / 2,
              rotationDeg: Math.round(((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI) * 100) / 100,
              askedFt: Math.round(askedFt * 100) / 100,
              drawnFt: Math.round(arcChord(columns * columnFt, bend) * 100) / 100,
            };
          }
          const counts = picture ? panelsForPixels(panel, picture.wide, picture.high) : { columns: Number(args.columns), rows: Number(args.rows) };
          if (!counts) throw new Error(`no panel called ${panel}; panels are ${PANEL_TYPES.map((p) => p.id).join(', ')}`);
          // A wall built over an old one stands where that one stood.
          const point = args.replaceId !== undefined ? { x: 0, y: 0 } : fit ? at(fit.xFt, fit.yFt) : at(args.xFt, args.yFt);
          const reply = (await call('plan:led-wall', point.x, point.y, {
            panel,
            columns: Math.max(1, Math.floor(counts.columns)),
            rows: Math.max(1, Math.floor(counts.rows)),
            name: typeof args.name === 'string' ? args.name : undefined,
            rotationDeg: fit ? fit.rotationDeg : finite(args.rotationDeg) ? args.rotationDeg : undefined,
            curveDeg,
            wings: wingsOf(args.wings),
            ...(finite(args.replaceId) ? { replace: args.replaceId } : {}),
          })) as EditReply & { wall?: unknown };
          if (!reply.ok) return finish(reply);
          // One piece per wall, curved or not; wings are their own walls.
          const made = Array.isArray(reply.created) ? (reply.created as number[]) : [];
          if (finite(args.elevationFt) && args.elevationFt > 0 && made.length) await setHeights(made, args.elevationFt);
          return finish(reply, {
            wall: reply.wall,
            buildList: reply.buildList,
            ids: made,
            ...(fit ? { endToEndFt: { asked: fit.askedFt, drawn: fit.drawnFt }, columns: args.columns } : {}),
            ...(made.length > 1 ? { wingIds: { stageLeft: made[1], stageRight: made[2] } } : {}),
          });
        }

        case 'add_perimeter_pipe': {
          const session = needPlan();
          const frame = frameOf(session);
          const round = (v: number, step = 100) => Math.round(v * step) / step;
          const ends = ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft'] as const;
          const given = ends.filter((k) => args[k] !== undefined);
          let x1: number;
          let y1: number;
          let x2: number;
          let y2: number;
          if (given.length) {
            if (args.wall !== undefined) throw new Error('give wall or the ends x1Ft, y1Ft, x2Ft, y2Ft, not both');
            requireNumbers(args, [...ends]);
            [x1, y1, x2, y2] = ends.map((k) => Number(args[k])) as [number, number, number, number];
          } else {
            const wall = args.wall;
            if (wall !== 'left' && wall !== 'right' && wall !== 'top' && wall !== 'bottom') {
              throw new Error('give wall ("left", "right", "top" or "bottom") or the ends x1Ft, y1Ft, x2Ft, y2Ft');
            }
            if (frame.widthFt == null || frame.depthFt == null) throw new Error('the plan has no room walls yet; give the ends x1Ft, y1Ft, x2Ft, y2Ft');
            const offset = finite(args.offsetFt) ? Math.max(0, args.offsetFt) : 1.5;
            const across = wall === 'left' || wall === 'right';
            const found = roomSide(session, frame, wall);
            const from = found?.from ?? 0;
            const wallLength = found ? found.to - found.from : across ? frame.depthFt : frame.widthFt;
            // Clear of the walls at each end by as much as it stands off its own.
            const clear = Math.max(1, offset);
            const length = finite(args.lengthFt) ? args.lengthFt : wallLength - 2 * clear;
            if (!(length > 0)) throw new Error(`the ${wall} wall is too short for a pipe; give lengthFt`);
            const start = from + (finite(args.startFt) ? args.startFt : (wallLength - length) / 2);
            const inward = wall === 'left' || wall === 'top' ? offset : -offset;
            const line = (found?.at ?? (wall === 'left' || wall === 'top' ? 0 : wall === 'right' ? frame.widthFt : frame.depthFt)) + inward;
            if (across) [x1, y1, x2, y2] = [line, start, line, start + length];
            else [x1, y1, x2, y2] = [start, line, start + length, line];
          }
          const lengthFt = Math.hypot(x2 - x1, y2 - y1);
          if (lengthFt < 1) throw new Error('the pipe must be at least 1 ft long');
          if (lengthFt > 200) throw new Error('a pipe over 200 ft is more than one run; split it into several calls');
          const valanceFt = finite(args.valanceFt) ? Math.max(0, Math.min(8, args.valanceFt)) : 3;
          const color = args.valanceColor === 'black' ? 'black' : 'white';
          if (args.valanceColor !== undefined && args.valanceColor !== 'white' && args.valanceColor !== 'black') {
            throw new Error('valanceColor is "white" or "black"');
          }
          let name = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : pipeName(round(lengthFt, 10), valanceFt, color);
          // A name the app would not read as a flown pipe would be drawn as something else.
          if (!isFlownPipe(name)) name = `${name} Perimeter Pipe`;
          const ceilingFt = unitsToFeet(planCeiling(session)) || null;
          const trimFt = finite(args.heightFt) ? args.heightFt : pipeTrimFt(ceilingFt);
          if (!(trimFt > 0)) throw new Error('heightFt must be above the floor');
          // Turned so its front (where the valance hangs and the lights point)
          // faces into the room.
          const cx = (x1 + x2) / 2;
          const cy = (y1 + y2) / 2;
          let nx = -(y2 - y1) / lengthFt;
          let ny = (x2 - x1) / lengthFt;
          const midX = frame.widthFt != null ? frame.widthFt / 2 : cx + nx;
          const midY = frame.depthFt != null ? frame.depthFt / 2 : cy + ny;
          if (nx * (midX - cx) + ny * (midY - cy) < 0) [nx, ny] = [-nx, -ny];
          const turn = round(((Math.atan2(nx, -ny) * 180) / Math.PI + 360) % 360);
          // A set height is an item's underside: for a pipe, the valance hem.
          const undersideFt = round(trimFt - pipeUndersideFt(name), 1000);
          const pipeReply = await run('place_items', {
            items: [{ name, xFt: round(cx, 1000), yFt: round(cy, 1000), widthFt: lengthFt, depthFt: 2 / 12, rotationDeg: turn, elevationFt: Math.max(0, undersideFt) }],
            allowOverlap: true,
          });
          const pipeRow = ((pipeReply.result as { results?: Array<Record<string, unknown>> } | undefined)?.results ?? [])[0];
          const pipeId = pipeRow && finite(pipeRow.id) ? pipeRow.id : undefined;
          if (!pipeReply.ok || pipeId == null) return { ok: false, reason: pipeReply.reason ?? `the pipe could not be placed: ${JSON.stringify(pipeRow ?? {})}` };

          // Fixtures, evenly under the pipe at trim.
          const fixture = typeof args.fixture === 'string' ? args.fixture.trim() : '';
          let fixtureIds: number[] = [];
          let fixtureNote: string | undefined;
          let fixtureElevationFt: number | undefined;
          let spacingFt: number | undefined;
          let fixturesLb = 0;
          let fixturesEstimated = false;
          if (!fixture && (args.fixtureCount !== undefined || args.fixtureSpacingFt !== undefined)) {
            throw new Error('fixtureCount and fixtureSpacingFt need fixture (a library name from search_library)');
          }
          if (fixture) {
            let ts: number[];
            if (finite(args.fixtureCount) && args.fixtureCount >= 1) {
              const n = Math.min(100, Math.floor(args.fixtureCount));
              ts = Array.from({ length: n }, (_, i) => (i + 0.5) / n);
              spacingFt = round(lengthFt / n);
            } else {
              const spacing = finite(args.fixtureSpacingFt) && args.fixtureSpacingFt > 0 ? args.fixtureSpacingFt : 10;
              const n = Math.max(1, Math.min(100, Math.floor(lengthFt / spacing + 1e-6)));
              const lead = (lengthFt - (n - 1) * spacing) / 2;
              ts = Array.from({ length: n }, (_, i) => Math.min(1, Math.max(0, (lead + i * spacing) / lengthFt)));
              spacingFt = n > 1 ? spacing : undefined;
            }
            const placed = await run('place_items', {
              items: ts.map((t) => ({ name: fixture, xFt: round(x1 + (x2 - x1) * t, 1000), yFt: round(y1 + (y2 - y1) * t, 1000), rotationDeg: turn })),
              allowOverlap: true,
            });
            const rows = ((placed.result as { results?: Array<Record<string, unknown>> } | undefined)?.results ?? []);
            fixtureIds = rows.map((r) => r.id).filter((id): id is number => finite(id));
            if (!fixtureIds.length) fixtureNote = placed.reason ?? 'no fixtures were placed';
            else {
              // Each hangs with its top at the pipe's underside (2 in under trim).
              const items = spatialItems(ctx.session() ?? session);
              const byHeight = new Map<number, number[]>();
              for (const id of fixtureIds) {
                const it = items.find((c) => c.id === id);
                const tall = it ? unitsToFeet(it.top - it.bottom) : 1.5;
                const at = round(Math.max(0, trimFt - 2 / 12 - (tall > 0 ? tall : 1.5)), 1000);
                byHeight.set(at, [...(byHeight.get(at) ?? []), id]);
                if (it) {
                  const w = weightOf(it);
                  fixturesLb += w.weightLb ?? 0;
                  fixturesEstimated ||= w.estimated || w.weightLb == null;
                }
              }
              for (const [at, ids] of byHeight) {
                const raised = await setHeights(ids, at);
                if (!raised.ok) fixtureNote = raised.reason;
                fixtureElevationFt = at;
              }
              if (fixtureIds.length < ts.length) fixtureNote = `${ts.length - fixtureIds.length} of ${ts.length} fixtures could not be placed`;
            }
          }

          const weight = pipeWeight(lengthFt, valanceFt);
          const rating = pipeRating(lengthFt);
          const totalLb = round(weight.totalLb + fixturesLb, 10);
          const pieces = valancePieces(lengthFt, valanceFt);
          const created = [pipeId, ...fixtureIds];
          return {
            ok: true,
            result: {
              ok: true,
              created,
              pipe: {
                id: pipeId,
                name,
                lengthFt: round(lengthFt),
                from: { xFt: round(x1), yFt: round(y1) },
                to: { xFt: round(x2), yFt: round(y2) },
                trimFt: round(trimFt),
                elevationFt: undersideFt,
                note: 'elevationFt is its underside (the valance hem); the pipe itself is at trimFt. One item for the whole run.',
              },
              valance: valanceFt > 0
                ? { dropFt: valanceFt, color, pieces, pieceSize: `${valanceFt}'H x 10'W`, note: `${pieces} tie-on valance pieces, 10 ft wide each` }
                : { pieces: 0 },
              fixtures: fixture
                ? { name: fixture, count: fixtureIds.length, ids: fixtureIds, spacingFt, elevationFt: fixtureElevationFt, note: fixtureNote }
                : undefined,
              picks: rating.picks,
              weight: {
                pipeLb: weight.pipeLb,
                valanceLb: weight.valanceLb,
                fixturesLb: round(fixturesLb, 10),
                totalLb,
                estimated: weight.estimated || fixturesEstimated || undefined,
              },
              rating: {
                ratedLb: rating.ratedLb,
                status: fixturesLb > rating.ratedLb ? 'over' : 'ok',
                basis: rating.basis,
              },
            },
          };
        }

        case 'export_plan': {
          const session = needPlan();
          if (!ctx.outputPath || !ctx.writeFile) throw new Error('exporting needs the VenueDraft app');
          const format = String(args.format ?? '');
          const PAPERWORK: Record<string, 'csv' | 'md'> = { 'pull-sheet': 'csv', 'hang-plot': 'csv', report: 'md' };
          if (format in PAPERWORK) {
            if (!ctx.paperwork) throw new Error('exporting needs the VenueDraft app');
            const kind = format as 'pull-sheet' | 'hang-plot' | 'report';
            const path = ctx.outputPath(args.path, PAPERWORK[kind]);
            let show: Record<string, string | undefined> | undefined;
            if (kind === 'report') {
              const brief = await showBrief(ctx);
              show = { event: brief?.name || undefined, client: brief?.client, venue: brief?.venue, date: brief?.eventStart };
            }
            await ctx.writeFile(path, await ctx.paperwork(kind, show));
            return { ok: true, result: { ok: true, path } };
          }
          if (format === 'pull-sheet-pdf') {
            if (!ctx.pullSheetPdf) throw new Error('exporting needs the VenueDraft app');
            const company = typeof args.company === 'string' ? args.company : undefined;
            const reply = await ctx.pullSheetPdf(ctx.outputPath(args.path, 'pdf'), company);
            if (!reply.ok) throw new Error(reply.reason ?? 'could not write the pull sheet');
            return { ok: true, result: reply };
          }
          if (format === 'crew-packet') {
            if (!ctx.crewPacket) throw new Error('exporting needs the VenueDraft app');
            const path = ctx.outputPath(args.path, 'pdf');
            const sections = Array.isArray(args.sections) ? args.sections.map(String) : undefined;
            const want = (s: string) => !sections || sections.includes(s);
            const drawn = want('plan') ? await ui('drawing.svg', { sheet: true, scale: 'fit' }).catch(() => ({}) as Record<string, unknown>) : {};
            const elev = want('elevations')
              ? await ui('elevations.png', {}).catch(() => ({}) as Record<string, unknown>)
              : {};
            const reply = await ctx.crewPacket({
              sections,
              planSvg: typeof drawn.svg === 'string' ? drawn.svg : undefined,
              elevations: Array.isArray(elev.views) ? (elev.views as Array<{ label: string; dataUrl: string }>) : undefined,
              company: typeof args.company === 'string' ? args.company : undefined,
              path,
            });
            if (!reply.ok) throw new Error(reply.reason ?? 'could not write the crew packet');
            return { ok: true, result: reply };
          }
          if (!['pdf', 'svg', 'dxf', 'png', 'csv'].includes(format)) {
            throw new Error('format must be pdf, svg, dxf, png, csv, pull-sheet, pull-sheet-pdf, crew-packet, hang-plot or report');
          }
          const path = ctx.outputPath(args.path, format);
          if (format === 'dxf') {
            const dxf = ctx.dxf!();
            await ctx.writeFile(path, dxf.text);
            return { ok: true, result: { ok: true, path, blocks: dxf.blocks, inserts: dxf.inserts } };
          }
          if (format === 'csv') {
            await ctx.writeFile(path, await ctx.scheduleCsv!());
            return { ok: true, result: { ok: true, path } };
          }
          const drawn = await ui('drawing.svg', {
            sheet: true,
            scale: typeof args.scale === 'string' ? args.scale : undefined,
            paper: typeof args.paper === 'string' ? args.paper : undefined,
            landscape: typeof args.landscape === 'boolean' ? args.landscape : undefined,
          });
          const svg = String(drawn.svg ?? '');
          if (format === 'svg') {
            await ctx.writeFile(path, svg);
            return { ok: true, result: { ok: true, path, layers: drawn.layers } };
          }
          if (format === 'png') {
            const png = await ctx.rasterize!(frameSvg(svg, session, frameOf(session), null, null), 2400);
            await ctx.writeFile(path, png);
            return { ok: true, result: { ok: true, path, layers: drawn.layers } };
          }
          const sheet = (drawn.sheet ?? {}) as Record<string, unknown>;
          const fit = await ctx.printPdf!({ ...sheet, svg }, path);
          return {
            ok: true,
            result: {
              ok: true,
              path,
              pages: fit.pages,
              layers: drawn.layers,
              warning: fit.fits ? undefined : `the drawing is larger than one sheet at this scale, so it is split over ${fit.pages} sheets with the joining edges marked; use a smaller scale, "largest" or "fit" for one sheet`,
            },
          };
        }

        case 'list_recent_plans': {
          const recent = ((await ctx.invoke('app:recent').catch(() => [])) ?? []) as Array<Record<string, unknown>>;
          const unsaved = new Set((await unsavedPlans(ctx)).map((entry) => entry.sourcePath));
          return {
            ok: true,
            result: {
              plans: recent.slice(0, 30).map((r) => ({
                name: r.name,
                path: r.path,
                folder: r.folder,
                modified: r.modified,
                ...(unsaved.has(r.path as string) ? { unsavedWork: true } : {}),
              })),
            },
          };
        }

        case 'run_command': {
          const id = typeof args.id === 'string' ? args.id.trim() : '';
          if (!id || id === 'list') return { ok: true, result: { commands: ctx.commands?.() ?? [] } };
          if (!ctx.runCommand) throw new Error('commands need the VenueDraft window');
          const reply = await ctx.runCommand(id);
          return reply.ok ? { ok: true, result: { ok: true, ran: id } } : { ok: false, reason: reply.reason ?? 'refused' };
        }

        case 'help':
          return { ok: true, result: { guide: AGENT_GUIDE } };

        case 'new_plan': {
          const name = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : 'Untitled plan';
          const people = finite(args.people) && args.people >= 1 ? Math.floor(args.people) : null;
          const sized = finite(args.widthFt) || finite(args.depthFt) || finite(args.diameterFt);
          const pick = people ? suggestQuickStartForGuests(people) : null;
          const reply = await call('file:new', {
            name,
            room: roomSpec(pick && !sized ? { ...args, widthFt: pick.width, depthFt: pick.depth } : args),
            ceilingHeight: optionalFeet(args.ceilingFt ?? (pick && !sized ? pick.ceilingFt : undefined)),
            autosave: true,
          });
          if (reply.ok && reply.doc) ctx.showDoc(reply.doc, true);
          if (!reply.ok) return finish(reply);
          const file = (reply.doc as { path?: string })?.path;
          if (people) {
            const brief = await call('plan:show-brief-set', { targetAttendance: people });
            if (brief.ok && brief.doc) ctx.showDoc(brief.doc, false);
          }
          return {
            ok: true,
            result: {
              ok: true,
              file,
              ...describeRoom(ctx),
              ...(pick?.kitId
                ? { suggestedLayout: { id: pick.kitId, name: pick.label, seats: pick.seats, seating: pick.kind, add: 'layout_kits apply with this id' } }
                : pick?.fill
                  ? { suggestedLayout: { name: pick.label, seats: pick.seats, seating: pick.kind, add: `fill_seating with style ${pick.fill.style} and ${pick.fill.seats} seats` } }
                  : {}),
            },
          };
        }

        case 'open_plan': {
          if (typeof args.path !== 'string' || !args.path) throw new Error('path is required');
          if (args.recover === true) {
            const waiting = (await unsavedPlans(ctx)).find((entry) => entry.sourcePath === args.path);
            if (!waiting) throw new Error('there is no unsaved work kept for that plan');
            const back = (await ctx.invoke('recovery:open', waiting.id)) as { doc?: Parameters<typeof ctx.showDoc>[0] } | null;
            if (!back?.doc) return { ok: false, reason: 'the user kept the open plan' };
            ctx.showDoc(back.doc, true);
            return { ok: true, result: { ok: true, file: args.path, ...describeRoom(ctx), note: 'This is the unsaved work. save_plan keeps it.' } };
          }
          const doc = await ctx.openPlan(args.path);
          if (!doc) return { ok: false, reason: 'that file could not be opened' };
          ctx.showDoc(doc, true);
          const warning = ctx.sidecarWarning?.();
          const waiting = (await unsavedPlans(ctx)).find((entry) => entry.sourcePath === doc.path);
          return {
            ok: true,
            result: {
              ok: true,
              file: doc.path,
              ...describeRoom(ctx),
              ...(warning ? { warning } : {}),
              ...(waiting
                ? {
                    unsavedWork: {
                      from: waiting.updatedAt,
                      note: 'The app closed before these changes were saved. Ask the user before editing: open_plan with recover true brings them back; an edit to this saved copy replaces them.',
                    },
                  }
                : {}),
            },
          };
        }

        case 'rename_plan': {
          const from = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : ctx.session()?.path;
          if (!from) throw new Error('no plan is open, so give path');
          if (typeof args.name !== 'string' || !args.name.trim()) throw new Error('name is required');
          const reply = await call('file:rename', from, args.name.trim());
          if (reply.ok && reply.doc) ctx.showDoc(reply.doc, false);
          return finish(reply, { file: reply.path });
        }

        case 'set_room': {
          needPlan();
          const reply = await call('plan:room-create-from-spec', roomSpec(args));
          return finish(reply, reply.ok ? describeRoom(ctx) : undefined);
        }

        case 'set_room_outline': {
          needPlan();
          const raw = Array.isArray(args.points) ? (args.points as Array<Record<string, unknown>>) : [];
          if (raw.length < 3) throw new Error('give at least three corners');
          raw.forEach((point) => requireNumbers(point, ['xFt', 'yFt']));
          const xs = raw.map((p) => Number(p.xFt));
          const ys = raw.map((p) => Number(p.yFt));
          const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
          const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
          const points = raw.map((p) => ({ x: feetToUnits(Number(p.xFt) - cx), y: feetToUnits(cy - Number(p.yFt)) }));
          const reply = await call('plan:room-create-polygon', points);
          return finish(reply, reply.ok ? describeRoom(ctx) : undefined);
        }

        case 'list_inventory':
        case 'get_inventory_item':
        case 'update_inventory_item': {
          type Row = {
            id: string;
            name: string;
            department?: string;
            category?: string;
            view?: string;
            width?: number;
            height?: number;
            quantityOwned?: number | null;
            notes?: string;
            timesSeen?: number;
            symbolPath?: string;
            tracedIcon?: unknown;
          };
          type State = {
            items?: Row[];
            total?: number;
            departmentGroups?: Array<{ group: string; departments: Array<{ name: string; count: number }> }>;
            groups?: Array<{ label: string; categories: Array<{ id: string; label: string; count: number }> }>;
          };
          const state = ((await ctx.invoke('inventory:list', '', null, null)) ?? {}) as State;
          const rows = state.items ?? [];
          const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
          const brief = (item: Row) => ({
            name: item.name,
            department: item.department,
            category: item.category,
            widthFt: finite(item.width) ? unitsToFeet(item.width) : undefined,
            depthFt: finite(item.height) ? unitsToFeet(item.height) : undefined,
            owned: item.quantityOwned ?? undefined,
            mounting: mountingOf(item) ?? undefined,
          });

          if (tool === 'list_inventory') {
            const by = args.by === 'category' ? 'category' : 'department';
            const group = typeof args.group === 'string' ? args.group : '';
            const department = typeof args.department === 'string' ? args.department : '';
            const mounting = args.mounting === 'ground' || args.mounting === 'flown' ? args.mounting : '';
            const limit = finite(args.limit) && args.limit > 0 ? Math.min(500, Math.floor(args.limit)) : 100;
            if (args.needsALook === true) {
              // The Inventory view's "Needs a look" filter: no size, no shape, or a lost symbol file.
              const health = ((await ctx.invoke('inventory:health')) ?? {}) as {
                needsLook?: Array<{ id: string; reasons: string[] }>;
              };
              const why = new Map((health.needsLook ?? []).map((row) => [row.id, row.reasons] as const));
              const flagged = rows.filter((item) => why.has(item.id));
              return {
                ok: true,
                result: {
                  found: flagged.length,
                  items: flagged.slice(0, limit).map((item) => ({ ...brief(item), needs: why.get(item.id) })),
                  note: flagged.length
                    ? 'update_inventory_item sets a size; a shape comes from the starter library or the item editor in the app.'
                    : 'nothing in the inventory needs a look',
                },
              };
            }
            if (group || department || mounting) {
              const picked = rows
                .filter((item) => !mounting || mountingOf(item) === mounting)
                .filter((item) => !department || same(item.department ?? 'Unfiled', department))
                .filter((item) => !group || same(gearGroup(item).group, group))
                .sort(
                  (a, b) =>
                    gearGroupRank(gearGroup(a).group) - gearGroupRank(gearGroup(b).group) ||
                    (a.department ?? '').localeCompare(b.department ?? '') ||
                    a.name.localeCompare(b.name, undefined, { numeric: true }),
                );
              return {
                ok: true,
                result: {
                  group: group || undefined,
                  department: department || undefined,
                  mounting: mounting || undefined,
                  found: picked.length,
                  items: picked.slice(0, limit).map(brief),
                  note: picked.length ? undefined : 'nothing there; call list_inventory with no arguments for the groups and departments',
                },
              };
            }
            const groups =
              by === 'department'
                ? (state.departmentGroups ?? []).map((g) => ({ group: g.group, departments: g.departments }))
                : (state.groups ?? []).map((g) => ({
                    group: g.label,
                    categories: g.categories.map((c) => ({ id: c.id, name: c.label, count: c.count })),
                  }));
            return { ok: true, result: { by, total: state.total ?? rows.length, groups } };
          }

          const wanted = typeof args.name === 'string' ? args.name : typeof args.id === 'string' ? args.id : '';
          const item = rows.find((row) => row.id === wanted) ?? rows.find((row) => same(row.name, wanted));
          if (!item) {
            return { ok: false, reason: `no inventory item called "${wanted}"; find the exact name with search_library or list_inventory` };
          }

          if (tool === 'get_inventory_item') {
            const base = item.name.replace(/\s*\((FV|SV|FV-SV|FV & SV|FV\/SV|R|RV|FV-RV)\)\s*$/i, '').trim();
            const siblings = rows.filter((row) => row.name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase() === base.toLowerCase());
            const views = [...new Set(siblings.map((row) => row.view ?? 'plan'))];
            return {
              ok: true,
              result: {
                ...brief(item),
                id: item.id,
                group: gearGroup(item).group,
                notes: item.notes,
                usedOnJobs: item.timesSeen,
                hasPlanSymbol: Boolean(item.symbolPath || item.tracedIcon),
                views,
                note: 'the app shows this item with Top, Front, Side and 3D views on its details page (Inventory, click the item)',
              },
            };
          }

          const patch: Record<string, unknown> = {};
          if (typeof args.newName === 'string' && args.newName.trim()) patch.name = args.newName.trim();
          if (typeof args.department === 'string' && args.department.trim()) patch.department = args.department.trim();
          if (typeof args.notes === 'string') patch.notes = args.notes;
          if (finite(args.owned)) {
            if (args.owned < 0) patch.quantityOwned = null;
            else if (Number.isInteger(args.owned)) patch.quantityOwned = args.owned;
            else return { ok: false, reason: 'owned must be a whole number (or -1 to clear it)' };
          }
          if (args.widthFt !== undefined || args.depthFt !== undefined) {
            if (!finite(args.widthFt) || !finite(args.depthFt) || args.widthFt <= 0 || args.depthFt <= 0) {
              return { ok: false, reason: 'give both widthFt and depthFt, as positive numbers of feet' };
            }
            patch.width = feetToUnits(args.widthFt);
            patch.height = feetToUnits(args.depthFt);
          }
          if (!Object.keys(patch).length) {
            return { ok: false, reason: 'nothing to change; give newName, department, widthFt + depthFt, owned or notes' };
          }
          const reply = (await ctx.invoke('inventory:update', item.id, patch)) as { ok: boolean; reason?: string; changed?: boolean };
          if (!reply?.ok) return { ok: false, reason: reply?.reason ?? 'could not update that item' };
          ui('inventory.refresh').catch(() => undefined);
          return { ok: true, result: { ok: true, changed: Boolean(reply.changed), item: brief({ ...item, ...patch } as Row) } };
        }

        case 'search_library': {
          const query = typeof args.query === 'string' ? args.query : '';
          const limit = finite(args.limit) && args.limit > 0 ? Math.min(100, Math.floor(args.limit)) : 25;
          type Item = {
            id: string;
            name: string;
            department?: string;
            category?: string;
            view?: string;
            width?: number;
            height?: number;
            quantityOwned?: number | null;
          };
          const state = (await ctx.invoke('inventory:list', '', null, null)) as { items?: Item[]; total?: number };
          // Elevations are drawings of the side of a thing; a top-down plan wants the plan view.
          const all = (state?.items ?? []).filter((item) => !item.view || item.view === 'plan' || item.view === 'top');
          const wanted = searchTokens(query);
          const ranked = wanted.length
            ? all
                .map((item) => ({ item, score: matchScore(wanted, searchTokens(`${item.name} ${item.category ?? ''} ${item.department ?? ''}`)) }))
                .filter((r) => r.score > 0)
                .sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length)
            : all.map((item) => ({ item, score: 1 }));
          const best = ranked[0]?.score ?? 0;
          // "uplight", "DSM" or "line array" is in no item's name: answer with
          // that kind of gear, not with nothing or with a buffet line.
          const kind = best < wanted.length ? kindForWords(query) : null;
          const ofKind = kind ? all.filter((item) => item.category === kind) : [];
          const partial = kind ? ranked.filter((r) => r.item.category === kind) : ranked;
          const items = [...partial, ...ofKind.filter((item) => !partial.some((r) => r.item === item)).map((item) => ({ item, score: wanted.length }))]
            // Everything that matched every word; failing that, the closest partial matches.
            .filter((r) => kind || r.score >= Math.min(best, wanted.length))
            .slice(0, limit)
            .map(({ item }) => ({
              id: item.id,
              name: item.name,
              department: item.department,
              quantityOwned: typeof item.quantityOwned === 'number' ? item.quantityOwned : undefined,
              category: item.category,
              widthFt: finite(item.width) ? unitsToFeet(item.width) : undefined,
              depthFt: finite(item.height) ? unitsToFeet(item.height) : undefined,
            }));
          return {
            ok: true,
            result: {
              query,
              found: items.length,
              exact: best >= wanted.length,
              libraryTotal: state?.total,
              items,
              note: items.length ? (kind ? `nothing is named "${query}"; these are the library's ${CATEGORY_LABELS[kind].toLowerCase()}` : undefined) : 'nothing matched; try one word, e.g. "round", "door", "riser", "truss"',
            },
          };
        }

        case 'place_items': {
          needPlan();
          const list = Array.isArray(args.items) ? (args.items as Array<Record<string, unknown>>) : [];
          if (!list.length) throw new Error('items must list at least one thing to place');
          if (list.length > 200) throw new Error('place at most 200 items per call');
          const results: Array<Record<string, unknown>> = [];
          let lastDoc: unknown;
          for (const item of list) {
            const name = typeof item.name === 'string' ? item.name.trim() : '';
            if (!name || !finite(item.xFt) || !finite(item.yFt)) {
              results.push({ name, ok: false, reason: 'needs name, xFt and yFt' });
              continue;
            }
            const point = at(item.xFt, item.yFt);
            // Up in the air or on top of something: the floor-plan overlap check
            // does not apply; check_space below looks at it in 3D instead.
            let height: number | undefined = finite(item.elevationFt) && item.elevationFt >= 0 ? item.elevationFt : undefined;
            if (finite(item.onTopOf)) {
              const base = spatialItems(needPlan()).find((candidate) => candidate.id === item.onTopOf);
              if (!base) {
                results.push({ name, ok: false, reason: `onTopOf ${item.onTopOf} is not a placed item; use get_plan` });
                continue;
              }
              height = unitsToFeet(base.top);
            }
            const overlap = item.allowOverlap === true || args.allowOverlap === true || (height ?? 0) > 0;
            const placed = overlap
              ? await call('plan:place-gear', name, point.x, point.y, { allowOverlap: true })
              : await call('plan:place-gear', name, point.x, point.y);
            if (placed.doc) lastDoc = placed.doc;
            if (!placed.ok) {
              results.push({ name, ok: false, reason: placed.reason });
              continue;
            }
            const id = placed.created?.[0];
            // A line array's box count is in its name: set it before anything keys off the name.
            const extra: Record<string, unknown> = {};
            if (placed.drawnAs) extra.drawnAs = placed.drawnAs;
            if (placed.standIn) extra.note = `the library has no "${name}": the plan borrows the drawing of "${placed.drawnAs}". Check it, or place a closer item`;
            if (placed.method === 'box') extra.note = `the library has no "${name}": drawn as a plain box`;
            if (placed.text) extra.placed = placed.text;
            if (id != null && item.boxes != null) {
              if (lastDoc) ctx.showDoc(lastDoc, false);
              const set = await setBoxes(id, item.boxes);
              if (set.doc) lastDoc = set.doc;
              if (set.ok) Object.assign(extra, { name: set.name, boxes: item.boxes });
              else extra.boxesNote = set.reason;
            }
            if (id != null && (finite(item.widthFt) || finite(item.depthFt))) {
              // A size of its own (a 30 ft drape panel, a custom riser): resize,
              // then put its centre back on the spot asked for.
              if (!finite(item.widthFt) || !finite(item.depthFt) || item.widthFt <= 0 || item.depthFt <= 0) {
                results.push({ name, ok: true, id, how: placed.method, sizeNote: 'give both widthFt and depthFt to size it', ...extra });
                continue;
              }
              if (lastDoc) ctx.showDoc(lastDoc, false);
              const sized = await call('plan:resize', id, feetToUnits(item.widthFt), feetToUnits(item.depthFt));
              if (sized.doc) lastDoc = sized.doc;
              if (sized.ok) {
                if (lastDoc) ctx.showDoc(lastDoc, false);
                const live = ctx.session();
                const node = live?.index.byId.get(id);
                if (live && node) {
                  const now = drawnCentre(live, node);
                  const moved = await call('edit:batch', 'move', [id], point.x - now.x, point.y - now.y, { allowOverlap: true });
                  if (moved.doc) lastDoc = moved.doc;
                }
              }
            }
            if (id != null && finite(item.rotationDeg) && item.rotationDeg % 360 !== 0) {
              const turned = await call('plan:rotate', id, item.rotationDeg);
              if (turned.doc) lastDoc = turned.doc;
            }
            if (id != null && height != null && height > 0) {
              if (lastDoc) ctx.showDoc(lastDoc, false);
              const raised = await setHeights([id], height);
              if (!raised.ok) results.push({ name, ok: true, id, how: placed.method, heightNote: raised.reason, ...extra });
              else results.push({ name, ok: true, id, how: placed.method, elevationFt: height, ...extra });
              continue;
            }
            results.push({ name, ok: true, id, how: placed.method, ...extra });
          }
          if (lastDoc) ctx.showDoc(lastDoc, false);
          // Where each spot came from, in as few saves as there are sources.
          const said = new Map<string, { source: ItemSource; note: string; ids: number[] }>();
          list.forEach((item, i) => {
            const id = results[i]?.id;
            const source = ITEM_SOURCES.find((s) => s === item.source);
            if (!finite(id) || !source) return;
            const note = typeof item.sourceNote === 'string' ? item.sourceNote.trim().slice(0, 300) : '';
            const key = `${source}: ${note}`;
            said.set(key, { source, note, ids: [...(said.get(key)?.ids ?? []), id] });
          });
          for (const { source, note, ids } of said.values()) await markSource(ids, source, note);
          const inSets = list.flatMap((item, i): Array<[number, string[]]> => {
            const id = results[i]?.id;
            const sets = cleanSets(item.sets);
            return finite(id) && sets.length ? [[id, sets]] : [];
          });
          const tagged = inSets.length ? await changeSets(inSets) : null;
          const placedCount = results.filter((r) => r.ok).length;
          // What the new items hit in 3D, and anything now carrying too much.
          const newIds = results.map((r) => r.id).filter((id): id is number => finite(id));
          const session = ctx.session();
          const report = session && newIds.length ? spatialCheck(spatialItems(session), new Set(newIds)) : null;
          const loadProblems = report?.loads.filter((l) => l.status !== 'ok' && l.status !== 'weights-unknown');
          return {
            ok: placedCount > 0,
            reason: placedCount ? undefined : 'nothing was placed: ' + JSON.stringify(results),
            result: {
              placed: placedCount,
              of: list.length,
              results,
              setsNote: tagged && !tagged.ok ? tagged.reason : undefined,
              clashes: report?.conflicts.length ? report.conflicts.map(clashInFeet(frameOf(session))) : undefined,
              loadProblems: loadProblems?.length ? loadProblems : undefined,
            },
          };
        }

        case 'place_along': {
          needPlan();
          const name = typeof args.name === 'string' ? args.name.trim() : '';
          if (!name) throw new Error('name is required (a library name from search_library)');
          const arc = args.arc && typeof args.arc === 'object' ? (args.arc as Record<string, unknown>) : null;
          const from = args.from && typeof args.from === 'object' ? (args.from as Record<string, unknown>) : null;
          const to = args.to && typeof args.to === 'object' ? (args.to as Record<string, unknown>) : null;
          let length: number;
          let pointAt: (t: number) => { x: number; y: number; dir: number };
          if (arc) {
            requireNumbers(arc, ['centerXFt', 'centerYFt', 'radiusFt', 'startDeg', 'endDeg']);
            const cx = Number(arc.centerXFt);
            const cy = Number(arc.centerYFt);
            const r = Number(arc.radiusFt);
            const a0 = Number(arc.startDeg);
            const a1 = Number(arc.endDeg);
            if (!(r > 0)) throw new Error('arc.radiusFt must be more than 0');
            length = (Math.abs(a1 - a0) * Math.PI * r) / 180;
            const sense = a1 >= a0 ? 1 : -1;
            pointAt = (t) => {
              const a = ((a0 + (a1 - a0) * t) * Math.PI) / 180;
              return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), dir: a0 + (a1 - a0) * t + 90 * sense };
            };
          } else if (from && to) {
            requireNumbers(from, ['xFt', 'yFt']);
            requireNumbers(to, ['xFt', 'yFt']);
            const x0 = Number(from.xFt);
            const y0 = Number(from.yFt);
            const x1 = Number(to.xFt);
            const y1 = Number(to.yFt);
            length = Math.hypot(x1 - x0, y1 - y0);
            const dir = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
            pointAt = (t) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, dir });
          } else {
            throw new Error('give from and to (a straight line) or arc (centerXFt, centerYFt, radiusFt, startDeg, endDeg)');
          }
          let ts: number[];
          if (finite(args.count) && args.count >= 1) {
            const n = Math.min(200, Math.floor(args.count));
            ts = n === 1 ? [0.5] : Array.from({ length: n }, (_, i) => i / (n - 1));
          } else if (finite(args.spacingFt) && args.spacingFt > 0) {
            const spacing = args.spacingFt;
            if (length / spacing > 200) throw new Error('that spacing gives more than 200 items; space them wider or split the run');
            const n = Math.floor(length / spacing + 1e-6) + 1;
            ts = Array.from({ length: n }, (_, i) => (length ? (i * spacing) / length : 0));
          } else {
            throw new Error('give count (items, ends included) or spacingFt (center to center)');
          }
          const turnWith = args.turnWithPath !== false;
          const offset = finite(args.rotationOffsetDeg) ? args.rotationOffsetDeg : 0;
          const items = ts.map((t) => {
            const p = pointAt(t);
            return {
              name,
              xFt: Math.round(p.x * 1000) / 1000,
              yFt: Math.round(p.y * 1000) / 1000,
              rotationDeg: Math.round(((turnWith ? p.dir : 0) + offset) * 100) / 100,
              ...(finite(args.widthFt) ? { widthFt: args.widthFt } : {}),
              ...(finite(args.depthFt) ? { depthFt: args.depthFt } : {}),
              ...(finite(args.elevationFt) ? { elevationFt: args.elevationFt } : {}),
            };
          });
          return run('place_items', { items, allowOverlap: args.allowOverlap !== false });
        }

        case 'place_perimeter': {
          const session = needPlan();
          const frame = frameOf(session);
          const name = typeof args.name === 'string' ? args.name.trim() : '';
          if (!name) throw new Error('name is required (a library name from search_library)');
          const count = finite(args.count) ? Math.floor(args.count) : undefined;
          const spacingFt = finite(args.spacingFt) ? args.spacingFt : undefined;
          if ((count === undefined) === (spacingFt === undefined)) throw new Error('give count (how many) or spacingFt (center to center), not both');
          if (count !== undefined && (count < 1 || count > 200)) throw new Error('count must be 1 to 200');
          if (spacingFt !== undefined && spacingFt <= 0) throw new Error('spacingFt must be more than 0');
          const asked = args.walls === undefined ? [...SIDES] : Array.isArray(args.walls) ? args.walls : [args.walls];
          const sides = asked.filter((side): side is Side => SIDES.includes(side as Side));
          if (!sides.length || sides.length !== asked.length) throw new Error('walls must be from top, right, bottom, left');
          const facing = args.facing ?? 'room';
          if (facing !== 'room' && facing !== 'wall') throw new Error('facing must be "room" or "wall"');
          const feet = (key: string, fallback: number): number => {
            const v = args[key];
            if (v === undefined) return fallback;
            if (!finite(v) || v < 0) throw new Error(`${key} must be 0 or more feet`);
            return v;
          };
          const elevationFt = feet('elevationFt', 0);
          if ((args.widthFt === undefined) !== (args.depthFt === undefined)) throw new Error('give both widthFt and depthFt to size it');
          // How much floor one takes: the size asked for, else the library's.
          let widthFt = feet('widthFt', 0);
          let depthFt = feet('depthFt', 0);
          if (!widthFt) {
            const library = (await ctx.invoke('inventory:list', '', null, null)) as { items?: Array<{ name: string; width?: number; height?: number; view?: string }> } | null;
            const found = (library?.items ?? []).filter((item) => item.name.toLowerCase() === name.toLowerCase());
            const item = found.find((i) => !i.view || i.view === 'plan' || i.view === 'top') ?? found[0];
            widthFt = finite(item?.width) ? unitsToFeet(item.width) : 1;
            depthFt = finite(item?.height) ? unitsToFeet(item.height) : 1;
          }
          const sets = cleanSets(args.sets);
          const [low, high] = [feetToUnits(elevationFt), feetToUnits(elevationFt + 3)];
          const obstacles = spatialItems(session)
            // Carpet and marks on the floor are stood on; what hangs higher or belongs to another set is not in the way.
            .filter((item) => item.top - item.bottom > 12 && item.top > low && item.bottom < high && !neverTogether(item, { sets }))
            .map((item) => ({
              id: item.id,
              name: item.name,
              corners: (item.corners ?? [
                { x: item.minX, y: item.minY },
                { x: item.maxX, y: item.minY },
                { x: item.maxX, y: item.maxY },
                { x: item.minX, y: item.maxY },
              ]).map((c) => ({ x: (c.x - frame.originX) / UNITS_PER_FOOT, y: (frame.originY - c.y) / UNITS_PER_FOOT })),
            }));
          const walls = readRoom(session.scene).walls.map((w) => ({
            x1: (w.x0 - frame.originX) / UNITS_PER_FOOT,
            y1: (frame.originY - w.y0) / UNITS_PER_FOOT,
            x2: (w.x1 - frame.originX) / UNITS_PER_FOOT,
            y2: (frame.originY - w.y1) / UNITS_PER_FOOT,
            gaps: w.gaps,
          }));
          if (!walls.length) throw new Error('the plan has no room walls yet; draw them with set_room');
          const plan = planPerimeter({
            walls,
            obstacles,
            count,
            spacingFt,
            offsetFt: feet('offsetFt', Math.max(1, Math.max(widthFt, depthFt) / 2 + 0.5)),
            radiusFt: Math.max(widthFt, depthFt) / 2,
            // Hung above a door, it is not in anyone's way.
            doorClearFt: elevationFt >= 8 ? -Infinity : 1,
            sides,
          });
          const evenly = {
            spacingFt: plan.spacingFt,
            perWall: Object.fromEntries(SIDES.map((side) => [side, plan.spots.filter((s) => s.side === side).length]).filter(([, n]) => n)),
            moved: plan.spots.filter((s) => s.movedFt).map(({ xFt, yFt, movedFt }) => ({ xFt, yFt, movedFt })),
            skipped: plan.skipped.length ? plan.skipped : undefined,
          };
          if (!plan.spots.length) return { ok: false, reason: `nothing fits along those walls: ${JSON.stringify(plan.skipped.slice(0, 5))}` };
          if (plan.spots.length > 200) throw new Error('that spacing gives more than 200 items; space them wider or do fewer walls');
          if (args.preview === true) return { ok: true, result: { ok: true, ...evenly, spots: plan.spots } };
          const extra = finite(args.rotationOffsetDeg) ? args.rotationOffsetDeg : 0;
          const reply = await run('place_items', {
            items: plan.spots.map((spot) => ({
              name,
              xFt: spot.xFt,
              yFt: spot.yFt,
              rotationDeg: (Math.round((spot.inwardDeg + (facing === 'wall' ? 180 : 0) + extra) * 100) / 100) % 360,
              ...(args.widthFt !== undefined ? { widthFt, depthFt } : {}),
              ...(elevationFt ? { elevationFt } : {}),
              ...(args.source !== undefined ? { source: args.source, sourceNote: args.sourceNote } : {}),
              ...(sets.length ? { sets } : {}),
            })),
            // Already kept clear of gear above; the flat check would also refuse what hangs overhead.
            allowOverlap: true,
          });
          if (!reply.ok) return reply;
          const done = reply.result as Record<string, unknown>;
          const short = count !== undefined && Number(done.placed) < count ? count - Number(done.placed) : 0;
          return {
            ...reply,
            result: {
              ...done,
              ...(count !== undefined ? { of: count } : {}),
              ...(short ? { short, warning: `${short} of ${count} did not fit (see skipped). Place ${short === 1 ? 'it' : 'them'} by hand, or give a smaller offsetFt or more walls.` } : {}),
              ...evenly,
            },
          };
        }

        case 'stage_sets': {
          const session = needPlan();
          const items = placedItems(session.loaded.document);
          const known = setNames(items);
          const summary = (now: typeof items) => ({
            sets: setNames(now).map((set) => ({
              set,
              items: now.filter((i) => i.sets?.length && isInSet(i, set)).slice(0, 100).map((i) => ({ id: i.nodeId, name: i.name })),
            })),
            alwaysThere: now.filter((i) => !i.sets?.length).length,
          });
          const named = (value: unknown): string => {
            const [set] = cleanSets([value]);
            const match = known.find((k) => k.toLowerCase() === set?.toLowerCase());
            if (!match) throw new Error(`set must be one of: ${known.join(', ') || 'none yet, use assign first'}`);
            return match;
          };
          const save = async (changes: Array<[number, string[]]>): Promise<BridgeCallReply> => {
            const reply = await changeSets(changes);
            if (!reply.ok) return { ok: false, reason: reply.reason };
            return { ok: true, result: { ok: true, changed: changes.length, ...summary(placedItems(needPlan().loaded.document)) } };
          };
          switch (args.action) {
            case 'list':
              return { ok: true, result: summary(items) };
            case 'assign': {
              const wanted = new Set(idList(args.ids));
              const picked = items.filter((i) => wanted.has(i.nodeId));
              if (!picked.length) throw new Error('none of those are placed items: labels, walls and lines are in every set');
              if (!Array.isArray(args.sets)) throw new Error('sets must be a list of names; [] means always there');
              // A name already in use keeps its spelling.
              const sets = cleanSets(args.sets).map((s) => known.find((k) => k.toLowerCase() === s.toLowerCase()) ?? s);
              return save(picked.map((i) => [i.nodeId, args.add === true ? cleanSets([...(i.sets ?? []), ...sets]) : sets]));
            }
            case 'show': {
              const all = args.set === undefined || args.set === 'all';
              const set = all ? null : named(args.set);
              const tagged = items.filter((i) => i.sets?.length);
              const on = tagged.filter((i) => set === null || isInSet(i, set)).map((i) => i.nodeId);
              const off = tagged.filter((i) => set !== null && !isInSet(i, set)).map((i) => i.nodeId);
              if (on.length) await ui('objects.state', { ids: on, hidden: false });
              if (off.length) await ui('objects.state', { ids: off, hidden: true });
              return { ok: true, result: { ok: true, showing: set ?? 'all sets', shown: on, hidden: off } };
            }
            case 'rename':
            case 'remove': {
              const set = named(args.set);
              const [to] = args.action === 'rename' ? cleanSets([args.to]) : [];
              if (args.action === 'rename' && !to) throw new Error('to is the new name');
              const members = items.filter((i) => i.sets?.length && isInSet(i, set));
              // Items only there for a removed set would turn into always there: say which.
              const only = args.action === 'remove' ? members.filter((i) => i.sets!.length === 1).map((i) => i.nodeId) : [];
              const reply = await save(members.map((i) => [i.nodeId, cleanSets(i.sets!.flatMap((s) => (s.toLowerCase() === set.toLowerCase() ? (to ? [to] : []) : [s])))]));
              if (reply.ok && only.length) (reply.result as Record<string, unknown>).nowAlwaysThere = only;
              return reply;
            }
            default:
              throw new Error('action must be list, assign, show, rename or remove');
          }
        }

        case 'fill_seating': {
          const session = needPlan();
          if (typeof args.chair !== 'string' || !args.chair.trim()) throw new Error('chair is required (use search_library)');
          const extent = session.scene.roomExtent;
          if (!extent) return { ok: false, reason: 'draw a room first (set_room)' };
          // As the Room panel: everyone faces a point just beyond the front
          // wall, the bottom of the room on screen (lowest stored y) unless the
          // assistant names another wall or a point to face.
          const midX = (extent.minX + extent.maxX) / 2;
          const midY = (extent.minY + extent.maxY) / 2;
          const beyond = 6 * 120;
          const focus =
            finite(args.faceXFt) && finite(args.faceYFt)
              ? at(args.faceXFt, args.faceYFt)
              : args.front === 'top'
                ? { x: midX, y: extent.maxY + beyond }
                : args.front === 'left'
                  ? { x: extent.minX - beyond, y: midY }
                  : args.front === 'right'
                    ? { x: extent.maxX + beyond, y: midY }
                    : { x: midX, y: extent.minY - beyond };
          const request = {
            style: typeof args.style === 'string' ? args.style : 'theatre',
            focusX: focus.x,
            focusY: focus.y,
            crescent: args.style === 'crescent' || args.crescent === true ? true : undefined,
            stagger: typeof args.stagger === 'boolean' ? args.stagger : undefined,
            tablesAcross: finite(args.tablesAcross) ? Math.floor(args.tablesAcross) : undefined,
            tableDiameter: optionalFeet(args.tableDiameterFt),
            chairName: args.chair,
            tableName: typeof args.table === 'string' ? args.table : undefined,
            seatsPerTable: seatsForTable(String(args.style ?? ''), args),
            maxSeats: finite(args.maxSeats) ? args.maxSeats : undefined,
            front: optionalFeet(args.frontClearanceFt),
            side: optionalFeet(args.sideClearanceFt),
            rear: optionalFeet(args.rearClearanceFt),
            aisle: optionalFeet(args.aisleFt),
            centreAisle: optionalFeet(args.centreAisleFt) ?? 0,
            append: args.add === true,
          };
          const reply = await call(
            'plan:seating-apply',
            request,
            args.chair,
            typeof args.table === 'string' && args.table.trim() ? args.table : undefined,
          );
          return finish(reply, { placed: reply.placed });
        }

        case 'add_stage': {
          needPlan();
          requireNumbers(args, ['xFt', 'yFt', 'widthFt', 'depthFt']);
          // The builder takes the stage's lower-left corner on the sheet and
          // calls the +y edge (up the screen) its front. Assistants give the
          // centre and which way the audience is, so turn that into the corner
          // and, for an audience below the stage, swap front and back stairs.
          const centre = at(args.xFt, args.yFt);
          const width = feetToUnits(args.widthFt);
          const depth = feetToUnits(args.depthFt);
          const audienceBelow = args.facing === 'bottom';
          const height = finite(args.heightIn) ? Math.round(args.heightIn * 10) : 240;
          const sides = Array.isArray(args.stairs)
            ? args.stairs.filter((side): side is 'front' | 'back' | 'left' | 'right' =>
                ['front', 'back', 'left', 'right'].includes(String(side)),
              )
            : (['front'] as const);
          const stairs = sides.map((side) =>
            audienceBelow && (side === 'front' || side === 'back') ? (side === 'front' ? 'back' : 'front') : side,
          );
          const reply = await call(
            'plan:stage-add',
            centre.x - width / 2,
            centre.y - depth / 2,
            width,
            depth,
            height,
            undefined,
            stairs,
          );
          return finish(reply, { buildList: reply.buildList });
        }

        case 'add_label': {
          needPlan();
          requireNumbers(args, ['xFt', 'yFt']);
          if (typeof args.text !== 'string' || !args.text.trim()) throw new Error('text is required');
          const point = at(args.xFt, args.yFt);
          return finish(await call('plan:add-label', args.text, point.x, point.y));
        }

        case 'draw': {
          needPlan();
          requireNumbers(args, ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft']);
          const shape = args.shape === 'rect' || args.shape === 'ellipse' ? args.shape : 'line';
          const a = at(args.x1Ft, args.y1Ft);
          const b = at(args.x2Ft, args.y2Ft);
          return finish(await call('plan:draw', shape, a.x, a.y, b.x, b.y));
        }

        case 'add_dimension': {
          needPlan();
          requireNumbers(args, ['x1Ft', 'y1Ft', 'x2Ft', 'y2Ft']);
          const a = at(args.x1Ft, args.y1Ft);
          const b = at(args.x2Ft, args.y2Ft);
          return finish(await call('plan:add-dimension', a.x, a.y, b.x, b.y));
        }

        case 'set_object': {
          const session = needPlan();
          requireNumbers(args, ['id']);
          const id = Number(args.id);
          if (!session.index.byId.has(id)) throw new Error(`no object with id ${id}; use get_plan`);
          // An id from inside an object (its outline, a part) would take the
          // size change and then refuse the name, leaving half an edit behind.
          if (!session.scene.primitives.some((p) => p.selectId === id)) {
            throw new Error(`id ${id} is part of an object, not an object; use the object's id from get_plan`);
          }
          const steps: string[] = [];
          if (finite(args.widthFt) || finite(args.depthFt)) {
            requireNumbers(args, ['widthFt', 'depthFt']);
            const sized = await call('plan:resize', id, feetToUnits(args.widthFt), feetToUnits(args.depthFt), { withChairs: args.withChairs !== false });
            if (sized.doc) ctx.showDoc(sized.doc, false);
            if (!sized.ok) return { ok: false, reason: `size: ${sized.reason ?? 'refused'}` };
            steps.push('size');
          }
          const drawn = session.index.byId.get(id)!;
          const straightLine = drawn.cls === 'RVSegmentLine' && drawn.points.length === 2;
          const look: Record<string, number> = {};
          if (finite(args.lengthFt)) look.length = feetToUnits(args.lengthFt);
          if (straightLine && finite(args.rotationDeg)) look.angleDegrees = -args.rotationDeg;
          if (finite(args.lineWeightIn)) look.weight = Math.round(args.lineWeightIn * 10);
          if (typeof args.lineStyle === 'string') {
            look.dash = ['solid', 'dashed', 'dotted', 'dash-dot', 'dash-dot-dot'].indexOf(args.lineStyle);
          }
          if (Object.keys(look).length) {
            const set = await call('edit:line-look', id, look);
            if (set.doc) ctx.showDoc(set.doc, false);
            if (!set.ok) return { ok: false, reason: `line: ${set.reason ?? 'refused'}` };
            steps.push('line');
          }
          if (finite(args.rotationDeg) && !straightLine) {
            const turned = await call('edit:batch', 'orient', [id], args.rotationDeg, 0, { withChairs: args.withChairs !== false });
            if (turned.doc) ctx.showDoc(turned.doc, false);
            if (!turned.ok) return { ok: false, reason: `rotation: ${turned.reason ?? 'refused'}` };
            steps.push('rotation');
          }
          if (finite(args.xFt) || finite(args.yFt)) {
            // Move by the gap between where it is drawn and where it should be,
            // so the centre get_plan reported is the centre that lands there.
            const live = ctx.session() ?? session;
            const node = live.index.byId.get(id)!;
            const now = drawnCentre(live, node);
            const point = at(finite(args.xFt) ? args.xFt : 0, finite(args.yFt) ? args.yFt : 0);
            const dx = finite(args.xFt) ? point.x - now.x : 0;
            const dy = finite(args.yFt) ? point.y - now.y : 0;
            const moved = await call('edit:batch', 'move', [id], dx, dy, { allowOverlap: true, withChairs: args.withChairs !== false });
            if (moved.doc) ctx.showDoc(moved.doc, false);
            if (!moved.ok) return { ok: false, reason: `position: ${moved.reason ?? 'refused'}` };
            steps.push('position');
          }
          if (typeof args.name === 'string' && args.name.trim()) {
            const renamed = await call('edit:relabel', id, args.name.trim());
            if (renamed.doc) ctx.showDoc(renamed.doc, false);
            if (!renamed.ok) return { ok: false, reason: `name: ${renamed.reason ?? 'refused'}` };
            steps.push('name');
          }
          if (args.boxes != null) {
            const set = await setBoxes(id, args.boxes);
            if (set.doc) ctx.showDoc(set.doc, false);
            if (!set.ok) return { ok: false, reason: `boxes: ${set.reason}` };
            steps.push('boxes');
          }
          if (!steps.length) throw new Error('give at least one of xFt, yFt, rotationDeg, widthFt+depthFt, name, boxes, lengthFt, lineWeightIn or lineStyle');
          const now = ctx.session()?.index.byId.get(id);
          describing = ctx.session();
          return {
            ok: true,
            result: { ok: true, changed: steps, object: now ? describeObject(now, frameOf(ctx.session())) : undefined },
          };
        }

        case 'edit_text': {
          const session = needPlan();
          requireNumbers(args, ['id']);
          const id = Number(args.id);
          const node = session.index.byId.get(id);
          if (!node || node.cls !== 'RVLabel') throw new Error(`object ${id} is not a text label; use get_plan`);
          const steps: string[] = [];
          if (typeof args.text === 'string' && args.text.trim()) {
            const renamed = await call('edit:relabel', id, args.text);
            if (renamed.doc) ctx.showDoc(renamed.doc, false);
            if (!renamed.ok) return { ok: false, reason: `text: ${renamed.reason ?? 'refused'}` };
            steps.push('text');
          }
          const patch: Record<string, unknown> = {};
          if (finite(args.sizePt)) patch.size = args.sizePt;
          if (typeof args.bold === 'boolean') patch.bold = args.bold;
          if (typeof args.italic === 'boolean') patch.italic = args.italic;
          if (typeof args.underline === 'boolean') patch.underline = args.underline;
          if (finite(args.rotationDeg)) patch.angleDegrees = args.rotationDeg;
          if (Object.keys(patch).length) {
            const styled = await call('edit:text-style', id, patch);
            if (styled.doc) ctx.showDoc(styled.doc, false);
            if (!styled.ok) return { ok: false, reason: `style: ${styled.reason ?? 'refused'}` };
            steps.push(...Object.keys(patch));
          }
          if (!steps.length) throw new Error('give text, sizePt, bold, italic, underline or rotationDeg');
          return { ok: true, result: { ok: true, changed: steps } };
        }

        case 'add_cable_run': {
          needPlan();
          const raw = Array.isArray(args.points) ? (args.points as Array<Record<string, unknown>>) : [];
          if (raw.length < 2) throw new Error('a run needs at least two points');
          raw.forEach((point) => requireNumbers(point, ['xFt', 'yFt']));
          const kinds = ['power', 'signal', 'audio', 'video', 'network', 'fiber', 'dmx'];
          const kind = typeof args.kind === 'string' && kinds.includes(args.kind) ? args.kind : 'power';
          const name =
            typeof args.name === 'string' && args.name.trim()
              ? args.name.trim()
              : kind === 'power'
                ? 'Power run'
                : 'Signal run';
          return finish(
            await call(
              'plan:add-cable-path',
              name,
              raw.map((p) => ({ ...at(p.xFt, p.yFt), ...(finite(p.heightFt) && p.heightFt > 0 ? { z: feetToUnits(p.heightFt) } : {}) })),
              kind,
            ),
          );
        }

        case 'move_objects': {
          needPlan();
          requireNumbers(args, ['dxFt', 'dyFt']);
          return finish(
            await call('edit:batch', 'move', idList(args.ids), feetToUnits(args.dxFt), -feetToUnits(args.dyFt), {
              withChairs: args.withChairs !== false,
            }),
          );
        }

        case 'rotate_objects': {
          needPlan();
          requireNumbers(args, ['degrees']);
          return finish(await call('edit:batch', 'rotate-each', idList(args.ids), args.degrees, 0, { withChairs: args.withChairs !== false }));
        }

        case 'set_height': {
          needPlan();
          if (args.clear !== true) requireNumbers(args, ['heightFt']);
          if (args.clear !== true && (args.heightFt as number) < 0) throw new Error('heightFt must be 0 or more');
          return finish(
            await call('plan:set-elevations', idList(args.ids), args.clear === true ? null : feetToUnits(args.heightFt as number)),
          );
        }

        case 'duplicate_objects': {
          needPlan();
          requireNumbers(args, ['dxFt', 'dyFt']);
          return finish(
            await call('edit:batch', 'duplicate', idList(args.ids), feetToUnits(args.dxFt), -feetToUnits(args.dyFt), {
              withChairs: args.withChairs !== false,
            }),
          );
        }

        case 'floors': {
          needPlan();
          const action = String(args.action ?? 'list');
          const frame = frameOf(ctx.session());
          const floorKey = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? v : undefined);
          const areaOf = (raw: unknown) => {
            if (!raw || typeof raw !== 'object') return undefined;
            const a = raw as Record<string, unknown>;
            requireNumbers(a, ['xFt', 'yFt', 'widthFt', 'depthFt']);
            const width = feetToUnits(a.widthFt);
            const height = feetToUnits(a.depthFt);
            return { x: frame.originX + feetToUnits(a.xFt), y: frame.originY - feetToUnits(a.yFt) - height, width, height };
          };
          const list = async () => {
            const info = (await call('plan:floors')) as unknown as FloorsInfo;
            const named = new Map(info.floors.map((f) => [f.id, f.name]));
            const count = new Map<string, number>();
            for (const it of info.items) count.set(it.floor, (count.get(it.floor) ?? 0) + 1);
            const busiest = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
            return {
              floors: info.floors.map((f, i) => ({
                number: i + 1,
                id: f.id,
                name: f.name,
                heightFt: unitsToFeet(f.elevation),
                ceilingFt: f.height ? unitsToFeet(f.height) : null,
                area: f.area
                  ? {
                      xFt: unitsToFeet(f.area.x - frame.originX),
                      yFt: unitsToFeet(frame.originY - (f.area.y + f.area.height)),
                      widthFt: unitsToFeet(f.area.width),
                      depthFt: unitsToFeet(f.area.height),
                    }
                  : 'whole room',
                active: f.id === info.active,
              })),
              // The main floor holds most of the plan: list only what is elsewhere or links floors.
              itemsPerFloor: Object.fromEntries(info.floors.map((f) => [f.name, count.get(f.id) ?? 0])),
              items: info.items
                .filter((it) => it.link || it.floor !== busiest)
                .map((it) => ({
                  id: it.id,
                  floor: named.get(it.floor) ?? it.floor,
                  ...(it.link ? { link: it.link, to: named.get(it.toFloor ?? '') ?? it.toFloor } : {}),
                })),
            };
          };
          if (action === 'list') return { ok: true, result: await list() };
          const withList = async (reply: EditReply) => {
            const done = finish(reply);
            if (!done.ok) return done;
            return { ok: true, result: { ...(done.result as Record<string, unknown>), ...(await list()) } };
          };
          if (action === 'add' || action === 'update' || action === 'remove') {
            const edit: Record<string, unknown> = { op: action, floor: floorKey(args.floor) };
            if (typeof args.name === 'string') edit.name = args.name;
            if (finite(args.heightFt)) edit.elevation = feetToUnits(args.heightFt);
            if (finite(args.ceilingFt)) edit.height = Math.max(0, feetToUnits(args.ceilingFt));
            if (args.wholeRoom === true) edit.area = null;
            else if (args.area != null) edit.area = areaOf(args.area);
            if (action === 'remove' && args.deleteItems === true) edit.withItems = true;
            if (action !== 'add' && edit.floor == null) throw new Error(`${action} needs floor`);
            return withList(await call('plan:floors-edit', edit));
          }
          if (action === 'switch') {
            const key = floorKey(args.floor);
            if (key == null) throw new Error('switch needs floor');
            if (ctx.ui) await ui('floors.switch', { floor: key });
            else {
              const reply = await call('plan:floor-active', key);
              if (!reply.ok) return { ok: false, reason: reply.reason ?? 'no such floor' };
            }
            return { ok: true, result: await list() };
          }
          if (action === 'move_items') {
            if (floorKey(args.floor) == null) throw new Error('move_items needs floor');
            return withList(await call('plan:floor-assign', idList(args.ids), floorKey(args.floor)));
          }
          if (action === 'add_stairs' || action === 'add_elevator') {
            requireNumbers(args, ['xFt', 'yFt']);
            const p = at(args.xFt, args.yFt);
            const reply = await call('plan:floor-link-add', {
              kind: action === 'add_stairs' ? 'stair' : 'elevator',
              from: floorKey(args.from),
              to: floorKey(args.to),
              x: p.x,
              y: p.y,
              width: optionalFeet(args.widthFt),
              length: optionalFeet(args.lengthFt),
              rotationDeg: finite(args.rotationDeg) ? Number(args.rotationDeg) : undefined,
            });
            return withList(reply);
          }
          if (action === 'link') {
            requireNumbers(args, ['id']);
            const kind = args.kind === 'elevator' ? 'elevator' : 'stair';
            const to = args.unlink === true ? null : floorKey(args.to);
            return withList(await call('plan:floor-link', Number(args.id), kind, floorKey(args.from), to));
          }
          throw new Error('action must be list, add, update, remove, switch, move_items, add_stairs, add_elevator or link');
        }

        case 'walk_3d': {
          needPlan();
          const action = String(args.action ?? 'status');
          const ask: Record<string, unknown> = { action, turnRightDeg: args.turnRightDeg, turnUpDeg: args.turnUpDeg };
          if (typeof args.floor === 'string' || typeof args.floor === 'number') ask.floor = args.floor;
          if (finite(args.xFt) && finite(args.yFt)) Object.assign(ask, at(args.xFt, args.yFt));
          else if (action === 'walk_to' || (action === 'start' && (args.xFt != null || args.yFt != null)))
            throw new Error(`${action} needs both xFt and yFt`);
          const seen = await ui('walk.set', ask);
          const frame = frameOf(ctx.session());
          const out: Record<string, unknown> = { ...seen };
          if (finite(seen.x) && finite(seen.y)) {
            out.xFt = Math.round(unitsToFeet(Number(seen.x) - frame.originX) * 10) / 10;
            out.yFt = Math.round(unitsToFeet(frame.originY - Number(seen.y)) * 10) / 10;
          }
          if (Array.isArray(seen.waypoints)) {
            // World +z runs down the plan. The agent measures from the top left.
            out.waypoints = seen.waypoints.map(({ x, z, ...link }) => ({
              ...link,
              xFt: Math.round((Number(x) / 0.3048 - unitsToFeet(frame.originX)) * 100) / 100,
              yFt: Math.round((Number(z) / 0.3048 + unitsToFeet(frame.originY)) * 100) / 100,
            }));
          }
          if (finite(seen.heightM)) out.eyeFloorFt = Math.round((Number(seen.heightM) / 0.3048) * 10) / 10;
          delete out.x;
          delete out.y;
          delete out.z;
          delete out.heightM;
          return { ok: true, result: out };
        }

        case 'aim_lights': {
          needPlan();
          if (args.clear === true) return finish(await call('plan:set-aim', idList(args.ids), null));
          if (args.xFt == null && args.yFt == null) {
            // No target: report where these lights point now.
            const frame = frameOf(ctx.session());
            const wanted = new Set(idList(args.ids));
            const aims = (await call('plan:aims')) as unknown as Array<{ id: number; x: number; y: number; z: number }>;
            return {
              ok: true,
              result: {
                aims: aims
                  .filter((a) => wanted.has(a.id))
                  .map((a) => ({ id: a.id, xFt: unitsToFeet(a.x - frame.originX), yFt: unitsToFeet(frame.originY - a.y), heightFt: unitsToFeet(a.z) })),
              },
            };
          }
          requireNumbers(args, ['xFt', 'yFt']);
          const point = at(args.xFt, args.yFt);
          const z = finite(args.heightFt) ? Math.max(0, feetToUnits(args.heightFt)) : 0;
          return finish(await call('plan:set-aim', idList(args.ids), { x: point.x, y: point.y, z }));
        }

        case 'check_clearance': {
          needPlan();
          const ids = args.ids == null ? undefined : idList(args.ids);
          const issues = (await call('plan:check-clearance', ids)) as unknown as Array<{ id: number; name: string; overlaps: string[]; blocksExit: string | null }>;
          return { ok: true, result: { clear: issues.length === 0, issues } };
        }

        case 'array_grid': {
          needPlan();
          requireNumbers(args, ['id', 'columns', 'rows']);
          return finish(
            await call(
              'edit:array-grid',
              Number(args.id),
              Math.max(1, Math.floor(Number(args.columns))),
              Math.max(1, Math.floor(Number(args.rows))),
              finite(args.gapXFt) ? feetToUnits(args.gapXFt) : null,
              finite(args.gapYFt) ? feetToUnits(args.gapYFt) : null,
              typeof args.toward === 'string' ? args.toward : undefined,
            ),
          );
        }

        case 'copy_objects': {
          needPlan();
          const reply = await call('edit:clipboard-copy', idList(args.ids), args.withChairs !== false);
          return finish(reply, reply.ok ? { copied: (reply as { count?: number }).count } : undefined);
        }

        case 'paste_objects': {
          needPlan();
          const point = finite(args.xFt) && finite(args.yFt) ? at(args.xFt, args.yFt) : undefined;
          return finish(point ? await call('edit:clipboard-paste', point) : await call('edit:clipboard-paste'));
        }

        case 'delete_objects': {
          needPlan();
          const reply = await call('edit:batch', 'delete', idList(args.ids), 0, 0, { withChairs: args.withChairs !== false, withLights: args.withLights === true });
          return finish(reply, reply.hanging?.length ? { lightsLeftHanging: reply.hanging } : undefined);
        }

        case 'undo':
        case 'redo': {
          needPlan();
          let steps = tool === 'undo' && finite(args.steps) ? Math.max(1, Math.min(50, Math.floor(args.steps))) : 1;
          let undid: string[] | undefined;
          if (tool === 'undo' && args.calls !== undefined) {
            if (args.steps !== undefined) throw new Error('give calls or steps, not both');
            if (!finite(args.calls) || args.calls < 1) throw new Error('calls must be 1 or more');
            const found = ctx.callSteps?.(Math.floor(args.calls)) ?? { reason: 'calls cannot be counted here; use steps' };
            if ('reason' in found) return { ok: false, reason: found.reason };
            steps = found.steps;
            undid = found.tools;
          }
          let done = 0;
          let doc: unknown = null;
          for (let i = 0; i < steps; i++) {
            const next = await ctx.invoke(tool === 'undo' ? 'edit:undo' : 'edit:redo');
            if (!next) break;
            doc = next;
            done++;
          }
          if (doc) ctx.showDoc(doc, false);
          return done
            ? { ok: true, result: { ok: true, steps: done, undid } }
            : { ok: false, reason: `nothing to ${tool}` };
        }

        case 'show_health': {
          const session = needPlan();
          const frame = frameOf(session);
          const levels = itemLevels(session);
          const health = showHealth(readRoom(session.scene), findDuplicateItems(session.scene, levels), findBackwardDrawings(session.scene), levels);
          const ft = (u: number) => Math.round(unitsToFeet(u) * 10) / 10;
          const guesses = (await sources(session)).filter((s) => s.source === 'guess');
          return {
            ok: true,
            result: {
              score: health.score,
              guesses: guesses.length ? guesses.map(({ id, name, note }) => ({ id, name, note: note || undefined })) : undefined,
              tellTheUser: guesses.length ? 'These were placed on a guess. Say so, and ask.' : undefined,
              checks: health.checks.filter((c) => c.total > 0).map((c) => ({ check: c.id, label: c.label, ok: c.ok, of: c.total })),
              needsALook: health.issues.slice(0, 200).map((i) => ({
                check: i.check,
                ids: i.ids,
                name: i.name,
                note: i.note,
                xFt: ft(i.x - frame.originX),
                yFt: ft(frame.originY - i.y),
              })),
              more: Math.max(0, health.issues.length - 200),
            },
          };
        }

        case 'plan_check': {
          const session = needPlan();
          const frame = frameOf(session);
          const ft = (u: number) => Math.round(unitsToFeet(u) * 10) / 10;
          const where = (x?: number, y?: number) =>
            x == null || y == null ? {} : { xFt: ft(x - frame.originX), yFt: ft(frame.originY - y) };
          const items = spatialItems(session);
          const warnings = spaceWarnings(spatialCheck(items), 200, items);
          const levels = itemLevels(session);
          const health = showHealth(readRoom(session.scene), findDuplicateItems(session.scene, levels), findBackwardDrawings(session.scene), levels);
          const rows: Array<Record<string, unknown>> = [];
          const seats = countFurniture(
            (session.scene as { inventory?: Array<{ name: string; count?: number; category?: string }> }).inventory ?? [],
          ).chairs;
          const seating = seats > 0 ? seatIssue(seats, (await showBrief(ctx))?.targetAttendance) : null;
          if (seating) rows.push({ kind: 'seats', ids: [], text: `${seating.title}. ${seating.detail}` });
          for (const w of warnings) {
            rows.push({
              kind: w.kind,
              ids: w.ids,
              text: w.text,
              ...where(w.x, w.y),
              fix: w.fix
                ? { label: w.fix.label, tool: 'set_height', args: { ids: w.fix.ids, heightFt: ft(w.fix.heightUnits) } }
                : undefined,
            });
          }
          for (const i of health.issues.slice(0, 200)) {
            rows.push({
              kind: i.check,
              ids: i.ids,
              text: `${i.name}: ${i.note}`,
              ...where(i.x, i.y),
              fix:
                i.check === 'stacked'
                  ? { label: 'Remove the copy', tool: 'fix_show', args: { apply: true } }
                  : i.check === 'drawings' || i.turnAround
                    ? { label: 'Turn it around', tool: 'fix_show', args: { apply: true } }
                    : undefined,
            });
          }
          if (typeof args.open === 'boolean') await ui('plancheck.open', { open: args.open });
          return {
            ok: true,
            result: {
              clean: rows.length === 0,
              needsALook: rows,
              more: Math.max(0, health.issues.length - 200) || undefined,
              note: 'Planning check, not a rigging sign-off. select_objects the ids to show the user a row.',
            },
          };
        }

        case 'save_plan': {
          needPlan();
          if (typeof args.path === 'string' && args.path.trim()) {
            if (!ctx.savePlanAs || !ctx.outputPath) throw new Error('Save As needs the VenueDraft app');
            // .vd is VenueDraft's own type; a path ending .rv4 saves for Room Viewer.
            const target = ctx.outputPath(args.path, /\.rv4\s*$/i.test(args.path) ? 'rv4' : 'vd');
            const reply = await ctx.savePlanAs(target);
            if (!reply.ok) return { ok: false, reason: reply.reason ?? 'the plan could not be saved there' };
            return { ok: true, result: { ok: true, file: reply.path ?? target, note: 'The window now edits this copy.' } };
          }
          const reply = await call('file:save', false);
          return finish(reply, { file: reply.path });
        }

        case 'discard_changes': {
          needPlan();
          if (!ctx.discardChanges) throw new Error('discarding needs the VenueDraft app');
          const reply = await ctx.discardChanges();
          return reply.ok ? { ok: true, result: reply } : { ok: false, reason: reply.reason };
        }

        default:
          return { ok: false, reason: `unknown tool: ${tool}` };
      }
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  }

  return dispatch;
}

/** The open show's details, or null when none are set. The app answers with the brief itself. */
async function showBrief(ctx: AgentHostContext): Promise<ShowBrief | null> {
  return (await ctx.invoke('plan:show-brief').catch(() => null)) as ShowBrief | null;
}

/** Plans whose last changes were never saved because the app closed first. */
async function unsavedPlans(ctx: AgentHostContext): Promise<Array<{ id: string; sourcePath?: string; updatedAt: string }>> {
  const kept = (await ctx.invoke('recovery:list').catch(() => [])) as
    | Array<{ id: string; kind: string; sourcePath?: string; updatedAt: string }>
    | null;
  return (kept ?? []).filter((entry) => entry.kind === 'plan');
}

function describeRoom(ctx: AgentHostContext): Record<string, unknown> {
  const frame = frameOf(ctx.session());
  return frame.widthFt == null
    ? { room: null }
    : { room: { widthFt: frame.widthFt, depthFt: frame.depthFt } };
}

/** The Lens and Screen calculators as one answer, in feet. */
function projectionAnswer(args: Record<string, unknown>): Record<string, unknown> {
  const projectors = PROJECTORS.map((p) => ({
    id: p.id,
    name: p.name,
    lumens: p.lumens,
    resolution: p.resolution,
    lenses: p.lenses.map((l) => `${l.name} (${l.min}–${l.max}:1)`),
  }));
  const aspect = SCREEN_ASPECTS.find((a) => a.id === args.aspect)?.ratio ?? { w: 16, h: 9 };
  const rule = (
    ['rule-4', 'rule-6', 'rule-8', 'discas-bdm', 'discas-adm'].includes(String(args.rule)) ? args.rule : 'rule-6'
  ) as ViewingRule;
  const farthest = finite(args.farthestSeatFt) ? feetToUnits(args.farthestSeatFt) : 0;
  let size;
  if (finite(args.screenWidthFt)) size = imageSize('width', feetToUnits(args.screenWidthFt), aspect);
  else if (finite(args.screenHeightFt)) size = imageSize('height', feetToUnits(args.screenHeightFt), aspect);
  else if (farthest > 0) size = imageSize('height', minimumImageHeight(farthest, rule), aspect);
  else return { projectors, note: 'give screenWidthFt, screenHeightFt or farthestSeatFt to calculate' };

  const stock = stockScreenWidth(size.width);
  const ft = (u: number) => unitsToFeet(u);
  const out: Record<string, unknown> = {
    image: { widthFt: ft(size.width), heightFt: ft(size.height), diagonalFt: ft(size.diagonal) },
    stockScreenWidthFt: ft(stock),
    rule,
  };
  if (farthest > 0 || finite(args.closestSeatFt)) {
    const check = checkScreen({
      image: size,
      closest: finite(args.closestSeatFt) ? feetToUnits(args.closestSeatFt) : 0,
      farthest,
      bottom: feetToUnits(finite(args.bottomFt) ? args.bottomFt : 5),
      ceiling: finite(args.ceilingFt) ? feetToUnits(args.ceilingFt) : 0,
      rule,
    });
    out.sightLines = {
      minimumImageHeightFt: ft(check.minimumHeight),
      servesSeatsUpToFt: ft(check.servesTo),
      lowestBottomEdgeFt: ft(check.minimumBottom),
      topOfImageFt: ft(check.top),
      warnings: check.warnings,
    };
  }
  const projector =
    typeof args.projector === 'string'
      ? PROJECTORS.find(
          (p) => p.id === args.projector || p.name.toLowerCase().includes(String(args.projector).toLowerCase()),
        )
      : undefined;
  if (finite(args.throwRatio)) {
    out.throwFt = ft(size.width * args.throwRatio);
  } else if (projector) {
    out.projector = projector.name;
    out.footLamberts = Math.round(footLamberts(projector.lumens, size));
    out.lenses = projector.lenses.map((lens) => ({
      lens: lens.name,
      ratio: `${lens.min}–${lens.max}:1`,
      throwFt: { nearest: ft(size.width * lens.min), farthest: ft(size.width * lens.max) },
    }));
  } else {
    out.projectors = projectors;
    out.note = 'name a projector (or give throwRatio) for throw distances';
  }
  return out;
}
