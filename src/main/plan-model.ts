/**
 * The plan's model, as the window sees it.
 *
 * Everything the format layer learned to do — rooms, curves, parametric
 * seating, stage builds, sightlines, allocation — reaches the UI through here.
 * The renderer never sees a `RoomModel` or a `SeatingPlan`; it sees numbers and
 * text it can put on screen, and sends back intents.
 *
 * Two pieces of state live for as long as the document is open:
 *
 *   - **The companion.** Loaded when a plan opens, written when it saves. A
 *     plan with none gets a room derived from its own wall geometry, so every
 *     one of the files that already exist has area, perimeter and capacity on
 *     first open without anyone redrawing anything.
 *   - **What was last drawn.** The room as it was rendered, and the object ids
 *     the seating produced. Both are what make redrawing replace rather than
 *     accumulate, and neither can be recovered from the `.rv4`, which is why
 *     they are held here and persisted beside it.
 */

import { heightRefusal } from '../format/height-limit.js';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { classify } from '../inventory/classify.js';
import { allocate, summariseAllocation, type Allocation } from '../format/allocation.js';
import { createDimension } from '../format/annotate.js';
import { defaultColor } from './default-colors.js';
import { placeGear } from '../format/place.js';
import {
  checkSightlines,
  recommendImageWidth,
  screensFromItems,
  summariseSightlines,
  type Screen,
  type SightlineSummary,
} from '../format/av.js';
import type { CompanionDocument, CompanionKit, CompanionSeating, PlanBackground } from '../format/companion.js';
import { createCompanion, parsePlanBackground } from '../format/companion.js';
import { parsePins, parseSavedViews, type SavedPin, type SavedView } from '../format/saved-views.js';
import { drawnShapes, instanceKey, namedHeights, resolveInstances, SpecLibrary, type InstanceOverride, type ItemSpec, type PlacedItem } from '../format/definition.js';
import {
  angleDimension,
  arcDimension,
  diameterDimension,
  dimensionCorners,
  radiusDimension,
  type DimensionDrawing,
} from '../format/dimension.js';
import { renderDimensions } from '../format/dimension-render.js';
import { buildLegend, defaultLayers, suggestLayer, summariseLoad, titleBlockFor } from '../format/layers.js';
import { CONFIDENCE_MONITOR } from '../format/display-stand.js';
import { smallGear } from '../format/small-gear.js';
import { ledBaseName, LED_DEPTH, LED_WALL, PANEL_TYPES, arcCentreLine, arcChord, arcSag, ledWallSet, solveWall, wallBuildList, wholeLedWalls, type BuiltLedWall, type LedWallRequest } from '../format/led.js';
import { planIdentity, setPlanIdentity } from '../format/plan-skeleton.js';
import {
  briefFromIdentity,
  identityFromBrief,
  patchShowBrief,
  type ShowBrief,
} from '../format/show-brief.js';
import { cleanSets, itemsToBring } from '../format/sets.js';
import { diffPlans, type PlanDiff } from '../format/versions.js';
import {
  cableSchedule,
  cableSpec,
  classifyCable,
  toStockLength,
  type CableKind,
  type CableRun,
} from '../format/cable.js';
import { buildNewRoom, type NewRoomSpec } from '../format/new-room.js';
import { buildReport, type SeatViews } from '../format/report.js';
import {
  allCapacities,
  arcOf,
  containsPoint,
  circularRoom,
  deriveRoom,
  describeRoom,
  rectangularRoom,
  roomArea,
  roomBounds,
  roomFromPolygon,
  roomPerimeter,
  simplifyCollinear,
  wallLength,
  type RoomModel,
} from '../format/room.js';
import {
  addCorner,
  combineRooms,
  curveWall,
  fitWallThroughPoint,
  isAxisAligned,
  moveCorner,
  rectRoom,
  removeCorner,
  roundAllCorners,
  roomProblems,
  roundCorner,
  setWallLength,
  setWallRadius,
  setWallSagitta,
  setWallAngle,
  setWallArcLength,
  offsetWall,
  type RoomEditResult,
} from '../format/room-edit.js';
import { applyRoom, findDrawnRoom } from '../format/room-render.js';
import {
  clearRoomDimensions,
  followRoom,
  keepRectangleIds,
  keepWallIds,
  redimensionRoom,
  wallDimension,
} from '../format/room-follow.js';
import {
  audienceLimits,
  houseFocus,
  createSeatingPlan,
  type HouseMark,
  solveOptimum,
  solveSeating,
  STYLE_DEFAULTS,
  type SeatingPlan,
  type SeatingSolution,
  type SeatingStyle,
} from '../format/seating-plan.js';
import { estimateLayoutCapacity } from '../format/seating-capacity.js';
import { renderSeating, type SeatingTemplates } from '../format/seating-render.js';
import { isChairName } from '../format/table-ops.js';
import {
  simpleStage,
  solveStage,
  stageBuildList,
  stageWarnings,
  stairDeckOutlines,
  multiLevelStage,
  tieredStage,
  type StageBuild,
} from '../format/stage.js';
import { formatArea, formatLength, inUnits, type UnitSystem } from '../format/units.js';
import { loadBuffer } from '../format/index.js';
import { UNITS_PER_FOOT, walk, type Point, type RVDocument, type RVNode, UNITS_PER_INCH } from '../format/rv.js';
import { addRoot, appendChild, deleteNode, indexDocument, moveNode, nodeCentre, relabelNode, renameNode, rotateNode, clockwiseToPlanRadians, type DocumentIndex, type EditResult } from '../format/edit.js';
import { planBody, planName } from '../format/plan-skeleton.js';
import { createSegment, createShape } from '../format/synthesize.js';
import {
  ELEVATOR_SIZE,
  STAIR_WIDTH,
  elevatorOutline,
  feetText,
  findFloor,
  floorsByHeight,
  mainFloor,
  newFloorId,
  nextFloorElevation,
  nextFloorName,
  floorBases,
  itemFloors,
  parseFloorArea,
  stairOutline,
  stairPlan,
  turnOutline,
  type Floor,
  type FloorItem,
  type FloorsInfo,
} from '../format/floors.js';
import { parseScreenRecord, type ScreenFacts, type ScreenRecord } from '../format/room-show.js';
import { sheetPlanName } from '../format/print-sheet.js';
import { lookKept } from '../renderer/src/keep-look.js';
import { companionPathFor, loadCompanion, readCompanionFile, saveCompanion } from './companion-store.js';
import type { Session } from './session.js';
import { routeKey, routePatchLines, type RouteBounds, type RouteLine, type RoutePath } from '../format/patch-routes.js';
import {
  cablePullLines,
  drawnRunPulls,
  type DrawnRunPull,
  patchColor,
  parsePatchList,
  resolvePatches,
  type CablePullLine,
  type LengthSource,
  type PatchCable,
  type PatchDevice,
  type PatchList,
  type PlanGear,
  type PlanRun,
  type StockItem,
} from '../format/patch.js';
import type { Scene } from '../format/scene.js';

// ---------------------------------------------------------------------------
// State that belongs to the open document
// ---------------------------------------------------------------------------

/** An exported screen and where it was seen last. Undo can hand an item id out again, so the id alone is not proof. */
interface ExportedScreen {
  record: ScreenRecord;
  name: string;
  spot: string;
}

interface PlanModelState {
  companion: CompanionDocument | null;
  /** Screens as they were last exported, by item id: undo must not forget them. */
  exported?: ReadonlyMap<number, ExportedScreen>;
  freshness: 'fresh' | 'stale' | 'missing';
  reason?: string;
  derived: boolean;
  /** The room as it was last drawn, so redrawing can find and move it. */
  rendered: RoomModel | null;
  /**
   * How a room that nobody authored was arrived at.
   *
   * A derived room is put in the companion so everything downstream has one to
   * work with, but it must not then claim to have come from the companion — the
   * difference between "traced off the walls" and "the extent of the drawing"
   * is exactly what the user needs to judge the area by.
   */
  derivedSource: 'walls' | 'region' | 'extent' | 'none';
  /** The stage as last built, for the report. */
  stage: StageBuild | null;
  /** Stage + stairs node ids from the last build (for rebuild / clear). */
  stageIds: number[];
  /** Multi-floor plans: the floor being edited (new items go on it). */
  activeFloor?: string | null;
  /** Hand-set heights, aims, floors, stage sets and the patch list as they are in the file beside the plan. */
  diskHeights?: string;
  /** Any of them were changed since: they wait for Save, and Discard drops them. */
  heightsHeld?: boolean;
}

const EMPTY: PlanModelState = {
  companion: null,
  freshness: 'missing',
  derived: true,
  derivedSource: 'none',
  rendered: null,
  stage: null,
  stageIds: [],
};

let state: PlanModelState = { ...EMPTY };

function heightsOf(companion: CompanionDocument | null): string {
  const rows = (companion?.overrides ?? [])
    .filter((o) => o.elevation != null || o.aim || o.floor || o.toFloor || o.link || o.sets?.length || o.looksLike)
    .map((o) => JSON.stringify([o.key, o.looksLike ?? null, o.elevation ?? null, o.aim ?? null, o.floor ?? null, o.toFloor ?? null, o.link ?? null, o.sets ?? null]));
  return [...rows.sort(), JSON.stringify(companion?.floors ?? []), JSON.stringify(companion?.patches ?? null)].join('\n');
}

/** The whole model is on disk now. */
function heightsSaved(): void {
  state.diskHeights = heightsOf(state.companion);
  state.heightsHeld = false;
}

/** A height, an aim, a floor, a stage set or the patch list was changed: part of the plan, so it is saved and discarded with it. */
export function holdHeights(): void {
  state.heightsHeld = heightsOf(state.companion) !== (state.diskHeights ?? heightsOf(null));
}

/** Whether heights, aims, floors, stage sets or patch list edits wait for the next Save. */
export function heightsHeld(): boolean {
  return !!state.heightsHeld;
}

/** Ceiling entered at New Plan before walls exist (custom / site-plan path). */
let pendingCeilingHeight: number | undefined;

export function resetPlanModel(): void {
  state = { ...EMPTY };
  pendingCeilingHeight = undefined;
}

/** The model's state for the open plan, so a second plan window can park it. */
export interface PlanModelSnapshot {
  state: PlanModelState;
  pendingCeilingHeight: number | undefined;
}

/** Hands back the live model state (not a copy); pair with restorePlanModel. */
export function capturePlanModel(): PlanModelSnapshot {
  return { state, pendingCeilingHeight };
}

/** Makes a parked plan's model state live again. */
export function restorePlanModel(snapshot: PlanModelSnapshot): void {
  state = snapshot.state;
  pendingCeilingHeight = snapshot.pendingCeilingHeight;
}

/** A copy of the model for an undo step; see captureModelForUndo. */
export interface PlanModelUndoState {
  state: PlanModelState;
  pendingCeilingHeight: number | undefined;
  /** The trace image as it was: the same object, never copied (see below). */
  background?: PlanBackground;
}

/**
 * Copies the model so an undo step can put it back.
 *
 * The trace image is kept by reference, not copied: it can be megabytes of
 * data URL. Every change to it makes a new object, so the one held here stays
 * as it was.
 */
export function captureModelForUndo(): PlanModelUndoState {
  const background = state.companion?.background;
  if (!background) return { state: structuredClone(state), pendingCeilingHeight };
  const companion = state.companion!;
  delete companion.background;
  try {
    return { state: structuredClone(state), pendingCeilingHeight, background };
  } finally {
    companion.background = background;
  }
}

/**
 * Puts back a model copied by captureModelForUndo, keeping the ids the Room
 * App was given: an export is not undone. `doc` is the
 * plan as undo has put it back.
 */
export function restoreModelFromUndo(saved: PlanModelUndoState, doc?: RVDocument): boolean {
  const background = saved.background;
  const showId = state.companion?.showId;
  const next = structuredClone(saved.state);
  next.exported = state.exported;
  if (doc && (showId || next.exported?.size)) {
    next.companion ??= createCompanion(doc, 'imperial');
    if (showId) next.companion.showId = showId;
    const seen = new Map(next.exported);
    const records = new Map<number, ScreenRecord>();
    for (const item of seen.size ? placedItems(doc) : []) {
      const was = seen.get(item.nodeId);
      // One step moves or renames an item, never both.
      if (!was || (was.name !== item.name && was.spot !== spotOf(item))) continue;
      records.set(item.nodeId, was.record);
      seen.set(item.nodeId, { record: was.record, name: item.name, spot: spotOf(item) });
    }
    if (records.size) putScreenRecords(next.companion, doc, records);
    next.exported = seen;
  }
  // Undoing the first image of a plan still has to take it out of the sidecar.
  if (doc && state.companion?.background && !next.companion) next.companion = createCompanion(doc, state.companion.units);
  if (next.companion) {
    if (background) next.companion.background = background;
    else delete next.companion.background;
  }
  next.diskHeights = state.diskHeights;
  const changed = !sameModel(state, next) || planBackgroundNow() !== background;
  state = next;
  holdHeights();
  pendingCeilingHeight = saved.pendingCeilingHeight;
  return changed;
}

/** The trace image under the plan now, if there is one. */
export function planBackgroundNow(): PlanBackground | undefined {
  return state.companion?.background;
}

function sameModel(a: PlanModelState, b: PlanModelState): boolean {
  const strip = (m: PlanModelState) => ({
    ...m,
    heightsHeld: undefined,
    companion: m.companion ? { ...m.companion, background: undefined } : null,
  });
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

/** A fresh, empty model state for a new plan window. */
export function emptyPlanModel(): PlanModelSnapshot {
  return { state: structuredClone(EMPTY), pendingCeilingHeight: undefined };
}

/** Remember a ceiling height until the first authored room lands. */
export function setPendingCeilingHeight(height: number | undefined): void {
  pendingCeilingHeight =
    typeof height === 'number' && Number.isFinite(height) && height > 0 ? height : undefined;
}

function takePendingCeiling(room: RoomModel): RoomModel {
  if (room.ceilingHeight && room.ceilingHeight > 0) return room;
  if (!pendingCeilingHeight) return room;
  const height = pendingCeilingHeight;
  pendingCeilingHeight = undefined;
  return { ...room, ceilingHeight: height };
}

/** Reads the companion beside a plan, or derives one from the drawing. */
export async function openPlanModel(planPath: string, doc: RVDocument, units: UnitSystem): Promise<void> {
  const loaded = await loadCompanion(planPath, doc, units);
  const saved = loaded.companion;
  for (const [floor, spine] of seatingSpines(saved)) {
    // Another floor's chairs can have the same name: only this floor's count.
    const onFloor = (item: PlacedItem) => (saved.overrides.find((o) => o.key === item.key)?.floor ?? '') === floor;
    const live = new Set(liveSeatingNodeIds(doc, spine.nodeIds, [spine.chairName, spine.tableName], saved.floors?.length ? onFloor : undefined));
    spine.nodeIds = [...live];
    spine.banks = spine.banks.map((bank) => ({ ...bank, ids: bank.ids.filter((id) => live.has(id)) })).filter((bank) => bank.ids.length > 0);
    // Stale ids name other things now; the layout is still all one section.
    if (!spine.banks.length && live.size) spine.banks = [{ id: 'bank-1', label: STYLE_LABELS[spine.style], ids: [...live] }];
  }
  state = {
    companion: loaded.companion,
    freshness: loaded.freshness,
    reason: loaded.reason,
    derived: loaded.derived,
    derivedSource: loaded.derived ? deriveRoom(doc).source : 'none',
    // A companion that is fresh describes what is drawn, so its room is also
    // what was last rendered. A derived one was read back off the drawing,
    // which amounts to the same thing.
    rendered: loaded.companion.rooms[0] ?? null,
    stage: loaded.companion.stage ?? null,
    stageIds: [],
    diskHeights: heightsOf(loaded.companion),
  };
}

/** Keeps only seating node ids that still exist in the open document. */
/**
 * The managed seating's object ids in this parse.
 *
 * Ids follow parse order, so the ids saved beside a plan are the ids the
 * objects had while it was being edited, not the ones they get when it is
 * opened again: after a reopen they can name the room's walls. Re-applying the
 * seating then "replaced" the walls. So an id only counts if it still names a
 * chair or table of the managed kind; when any does not, the ids are stale and
 * the managed seating is found again by name.
 */
function liveSeatingNodeIds(
  doc: RVDocument,
  ids: number[],
  names: Array<string | undefined> = [],
  onFloor: (item: PlacedItem) => boolean = () => true,
): number[] {
  if (!ids.length) return [];
  const wanted = new Set(names.filter((n): n is string => !!n?.trim()).map((n) => n.trim().toLowerCase()));
  if (!wanted.size) {
    const index = indexDocument(doc);
    return ids.filter((id) => index.byId.has(id));
  }
  const byId = new Map(placedItems(doc).filter(onFloor).map((item) => [item.nodeId, item.name.trim().toLowerCase()]));
  if (ids.every((id) => wanted.has(byId.get(id) ?? ''))) return ids;
  return [...byId].filter(([, name]) => wanted.has(name)).map(([id]) => id);
}

/**
 * Writes the companion, if there is anything worth keeping.
 *
 * Takes the archive body that was written rather than the document, because the
 * fingerprint has to describe what reached disk.
 */
export async function savePlanModel(planPath: string, body: Buffer): Promise<void> {
  const companion = state.companion;
  if (!companion) return;
  // Nothing has been authored: the room in there was read off the drawing and
  // can be read off it again, so writing a sidecar would only litter the folder
  // beside a plan the user never touched.
  const worthKeeping =
    !state.derived ||
    !!companion.background ||
    !!companion.stage ||
    !!companion.seating ||
    // The brief is authored, not derived. Without this line a plan whose room
    // was read off the drawing — which is every plan started with "Draw
    // custom" — wrote no sidecar at all, so a show somebody had described in
    // full lost its name, client, venue and headcount on the next save with no
    // warning and nothing in the file to recover it from.
    !!companion.showBrief ||
    !!companion.savedViews?.length ||
    !!companion.seatPins?.length ||
    !!companion.patches?.cables.length ||
    !!companion.patches?.devices?.length ||
    !!companion.floors?.length ||
    !!companion.showId ||
    companion.overrides.length > 0 ||
    companion.library.length > 0;
  // A file already there still says what was just taken out (the last height).
  if (worthKeeping || existsSync(companionPathFor(planPath))) {
    await saveCompanion(planPath, body, companion);
    state.freshness = 'fresh';
  }
  heightsSaved();
}

/**
 * Heights, aims and labels live in the file beside a plan, found by each
 * item's name and spot. Says so when that file is missing or older than the
 * plan, the way a plan copied without it opens: every flown thing then reads
 * as standing on the floor, with nothing on screen to show why.
 */
export function sidecarWarning(session: Session): string | null {
  const beside = 'the .groundplan.json file beside it';
  if (state.freshness === 'missing') {
    return /\.vd$/i.test(session.path)
      ? `This plan came without ${beside}, which holds heights, aims, stage sets and notes: everything reads as standing on the floor. If it is a copy, copy that file too.`
      : null;
  }
  if (state.freshness !== 'stale') return null;
  const keys = new Set(placedItems(session.loaded.document).map((item) => item.key));
  const lost = (state.companion?.overrides ?? []).filter((o) => o.elevation != null && !keys.has(o.key)).length;
  return (
    `The plan is newer than ${beside}, so ` +
    (lost ? `${lost} saved height${lost === 1 ? '' : 's'} no longer match${lost === 1 ? 'es' : ''} an item and those items read as standing on the floor` : 'some saved heights may be out of date') +
    '. Check flown gear with get_object before trusting it, and copy both files together.'
  );
}

/** In-memory companion for crash journals (may include unsaved room/meta). */
export function companionSnapshot(): CompanionDocument | null {
  return state.companion ? structuredClone(state.companion) : null;
}

/** Restores a companion recovered from the crash journal. */
export function adoptCompanionSnapshot(companion: CompanionDocument): void {
  state.companion = companion;
  state.derived = companion.roomIsDerived === true;
  state.freshness = 'fresh';
  state.reason = undefined;
  state.rendered = companion.rooms[0] ?? null;
  state.derivedSource = state.derived ? state.derivedSource : 'none';
  state.stage = companion.stage ?? null;
}

/** Every floor's saved seating, by floor id; the first floor is ''. */
function seatingSpines(companion: CompanionDocument | null): Array<[string, CompanionSeating]> {
  if (!companion) return [];
  return [
    ...(companion.seating ? [['', companion.seating] as [string, CompanionSeating]] : []),
    ...Object.entries(companion.floorSeating ?? {}),
  ];
}

/** Which floor's seating the panel is working on: '' for the first floor and for a plan with one. */
function seatingFloor(): string {
  const active = activeFloorId();
  return !active || active === mainFloor(planFloors())?.id ? '' : active;
}

/** The seating laid out on the floor being edited. */
function currentSeating(): CompanionSeating | null {
  const floor = seatingFloor();
  return (floor ? state.companion?.floorSeating?.[floor] : state.companion?.seating) ?? null;
}

function setSeating(floor: string, spine: CompanionSeating | null): void {
  const companion = state.companion;
  if (!companion) return;
  if (!floor) {
    if (spine) companion.seating = spine;
    else delete companion.seating;
    return;
  }
  const rest = { ...(companion.floorSeating ?? {}) };
  if (spine) rest[floor] = spine;
  else delete rest[floor];
  if (Object.keys(rest).length) companion.floorSeating = rest;
  else delete companion.floorSeating;
}

/** Forgets the managed seating after Clear seating or a kit replaced it: on every floor, or on one. */
export function clearManagedSeating(floor?: string): void {
  for (const [id] of seatingSpines(state.companion)) if (floor === undefined || id === floor) setSeating(id, null);
}

function persistSeatingSpine(
  doc: RVDocument,
  request: SeatingRequestView,
  chair: string,
  table: string | undefined,
  placed: Pick<CompanionSeating, 'nodeIds' | 'banks' | 'chairs' | 'tables' | 'clearances'>,
): void {
  if (!state.companion) state.companion = createCompanion(doc, 'imperial');
  const spine: CompanionSeating = {
    style: request.style,
    chairName: chair,
    ...(table?.trim() ? { tableName: table.trim() } : {}),
    focusX: request.focusX,
    focusY: request.focusY,
    seatSpacing: request.seatSpacing,
    rowSpacing: request.rowSpacing,
    front: request.front,
    perimeter: request.perimeter,
    aisle: request.aisle,
    rowsPerBlock: request.rowsPerBlock,
    centreAisle: request.centreAisle,
    side: request.side,
    wing: request.wing,
    rear: request.rear,
    frontWall: request.frontWall,
    ...(typeof request.stagger === 'boolean' ? { stagger: request.stagger } : {}),
    splay: request.splay,
    seatsPerTable: request.seatsPerTable,
    ...(typeof request.optimum === 'boolean' ? { optimum: request.optimum } : {}),
    ...(typeof request.crescent === 'boolean' ? { crescent: request.crescent } : {}),
    ...(typeof request.banquetEndChairs === 'boolean'
      ? { banquetEndChairs: request.banquetEndChairs }
      : {}),
    ...(typeof request.banquetRotate90 === 'boolean'
      ? { banquetRotate90: request.banquetRotate90 }
      : {}),
    ...(typeof request.chairsBothSides === 'boolean'
      ? { chairsBothSides: request.chairsBothSides }
      : {}),
    tablesAcross: request.tablesAcross,
    sectionCentre: request.sectionCentre,
    sectionWing: request.sectionWing,
    ...(request.maxSeats && request.maxSeats > 0 ? { maxSeats: Math.round(request.maxSeats) } : {}),
    ...placed,
  };
  setSeating(seatingFloor(), spine);
}

/**
 * The room the drawing shows.
 *
 * The saved outline carries more than the lines do (exact arcs, the ceiling),
 * so it is used whenever its walls are really the ones on the plan. When they
 * are not, because the walls were changed in Room Viewer or by hand, the
 * drawing wins: editing the saved copy would draw a second room.
 */
function roomOnPlan(doc: RVDocument): { room: RoomModel; derived?: ReturnType<typeof deriveRoom>['source'] } | null {
  const saved = state.companion?.rooms[0];
  if (saved && saved.walls.length >= 3) {
    if (state.derived && state.freshness !== 'stale') return { room: saved };
    const drawn = findDrawnRoom(doc, saved);
    if (!drawn.missing.length || (!drawn.strays.length && state.freshness !== 'stale')) return { room: saved };
  }
  const derived = deriveRoom(doc);
  if (derived.room.walls.length < 3) return saved && state.freshness !== 'stale' ? { room: saved } : null;
  if (saved && !derived.closed && state.freshness !== 'stale') return { room: saved };
  if (saved?.ceilingHeight && !derived.room.ceilingHeight) derived.room.ceilingHeight = saved.ceilingHeight;
  return { room: derived.room, derived: derived.source };
}

/** The current room, from the companion or derived from the drawing. */
function currentRoom(doc: RVDocument): RoomModel | null {
  return roomOnPlan(doc)?.room ?? null;
}

function setRoom(doc: RVDocument, room: RoomModel, units: UnitSystem): void {
  if (!state.companion) state.companion = createCompanion(doc, units);
  state.companion.rooms = [room];
  state.companion.roomIsDerived = false;
  state.derived = false;
}

/**
 * Marks geometry created by New Plan as authored, preserving its exact arcs in
 * the companion instead of re-deriving only the flattened RV polylines.
 */
export function adoptAuthoredRoom(session: Session, room: RoomModel, units: UnitSystem): void {
  const next = takePendingCeiling(room);
  setRoom(session.loaded.document, next, units);
  state.rendered = next;
  state.derivedSource = 'none';
  state.reason = undefined;
}

/** Uniformly scales the companion underlay about the plan origin (same as RV geometry). */
export function scaleCompanionBackground(factor: number): PlanBackground | null {
  const background = state.companion?.background;
  if (!background) return null;
  if (!Number.isFinite(factor) || factor <= 0) return background;
  const next: PlanBackground = {
    ...background,
    x: background.x * factor,
    y: background.y * factor,
    width: background.width * factor,
    height: background.height * factor,
  };
  state.companion!.background = next;
  return next;
}

/**
 * Sets or removes the raster underlay and persists it without dirtying the RV
 * file. `step` takes the undo step, once the new image is known to be good.
 * `write: false` leaves it for Save, when it is part of a larger edit.
 */
export async function updatePlanBackground(
  session: Session,
  value: unknown,
  units: UnitSystem,
  step?: (change: () => void) => void,
  write = true,
): Promise<{ ok: boolean; reason?: string; background?: PlanBackground | null }> {
  const background = value == null ? null : parsePlanBackground(value);
  if (value != null && !background) return { ok: false, reason: 'that background image is invalid' };
  if (!background && !state.companion?.background) return { ok: true, background };
  const change = () => {
    if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
    state.companion.background = background ?? undefined;
  };
  if (step) step(change);
  else change();
  if (write) await persistSidecar(session);
  return { ok: true, background };
}

/** Renames the room and/or sets ceiling height on the companion model. */
export function updateRoomMeta(
  session: Session,
  patch: { name?: string; ceilingHeight?: number },
  units: UnitSystem,
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room to update yet' };
  const next: RoomModel = { ...room };
  if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name.trim();
  if (patch.ceilingHeight != null) {
    next.ceilingHeight = patch.ceilingHeight > 0 ? patch.ceilingHeight : undefined;
  }
  setRoom(doc, next, units);
  return { ok: true };
}

export interface AvSummaryView {
  screens: number;
  notes: string[];
  recommendWidthText: string;
}

/** The chairs on the plan as seats to rate. */
const seatsOf = (items: PlacedItem[]) =>
  items
    .filter((item) => isChair(item.name))
    .map((item, index) => ({ x: item.x, y: item.y, rotation: item.rotation, row: 0, seat: index, section: 0 }));

/**
 * What the audience watches a picture on: screens, displays and LED walls, and
 * whatever the shape editor marked by hand. Not the stage, a lectern, a stage
 * box or a monitor that faces the presenter. A wall's wings belong to the wall.
 */
function isPicture(item: PlacedItem): boolean {
  if (LED_WALL.test(item.name)) return !/\bled\s*(?:video\s*)?(?:wings?|columns?)\b/i.test(item.name);
  // Plans saved by older versions carry the mark on anything with "stage" in its name.
  if (item.spec.inferred !== true && item.spec.sightTarget && !/\b(stage|stairs|podium|lectern)\b/i.test(item.name)) return true;
  if (CONFIDENCE_MONITOR.test(item.name) || smallGear(item.name)) return false;
  const { category } = classify(item.name);
  return category === 'screen' || category === 'flat-panel';
}

/** The screens on the plan, and how wide one would have to be. Rate seats judges the seats. */
export function avSummary(session: Session, units: UnitSystem): AvSummaryView {
  const items = placedItems(session.loaded.document);
  const screens = screensFromItems(items.filter(isPicture).map((item) => (item.spec.sightTarget ? item : { ...item, spec: { ...item.spec, sightTarget: true } })));
  if (!screens.length) return { screens: 0, notes: ['No screens on the plan yet.'], recommendWidthText: '' };
  // Wide enough for the seat farthest from the screen nearest to it.
  const recommend = Math.max(
    0,
    ...seatsOf(items).map((seat) => Math.min(...screens.map((screen) => recommendImageWidth([seat], screen)))),
  );
  return { screens: screens.length, notes: [], recommendWidthText: recommend > 0 ? formatLength(recommend, units) : '' };
}

// ---------------------------------------------------------------------------
// What the renderer is given
// ---------------------------------------------------------------------------

export interface RoomWallSummary {
  index: number;
  /** The corner that begins this wall, for outline editing controls. */
  startX: number;
  startY: number;
  startXText: string;
  startYText: string;
  /** The corner that ends this wall. */
  endX: number;
  endY: number;
  /** Chord / arc length in logical units. */
  length: number;
  lengthText: string;
  curved: boolean;
  /** Arc radius in logical units when curved; otherwise 0. */
  radius: number;
  radiusText: string;
  /** Signed bulge (0 when straight). Used for mid-wall curve handles. */
  bulge: number;
}

export interface RoomSummary {
  name: string;
  /** Best description of the authored boundary, for safe redraw defaults. */
  shape: 'rectangle' | 'circle' | 'custom';
  /** How the outline was arrived at, so the UI can be honest about it. */
  source: 'companion' | 'walls' | 'region' | 'extent' | 'none';
  closed: boolean;
  walls: number;
  /** Per-wall facts for curve / reshape controls. */
  wallDetails: RoomWallSummary[];
  holes: number;
  curved: number;
  /** True when every wall is axis-aligned and straight — required for Add/Cut rectangle. */
  axisAligned: boolean;
  /** Raw logical units, for anything that needs to compute. */
  area: number;
  perimeter: number;
  width: number;
  height: number;
  /** Ceiling height in logical units, when known. */
  ceilingHeight: number;
  /** Top-left of the room's bounds, so callers can position against it. */
  x: number;
  y: number;
  /** Ready to display in the user's units. */
  areaText: string;
  perimeterText: string;
  sizeText: string;
  ceilingText: string;
  summary: string;
  problems: string[];
  capacities: Array<{ layout: string; low: number; high: number; squareFeetEach: number }>;
}

export interface PlanModelView {
  units: UnitSystem;
  room: RoomSummary | null;
  companion: {
    freshness: 'fresh' | 'stale' | 'missing';
    reason?: string;
    derived: boolean;
    path: string;
  };
  /** Raster site plan or venue image drawn below the plot. */
  background: PlanBackground | null;
  /** Layout styles the seating panel offers. */
  seatingStyles: Array<{ id: SeatingStyle; label: string; needsTable: boolean }>;
  /** Placed items, summarised — what the allocation and legend are built from. */
  itemCount: number;
  /**
   * Everything drawn, including the geometry that carries no inventory
   * identity: lines, rectangles, ellipses, dimensions, cable runs.
   *
   * `itemCount` counts PLACED ITEMS, so it cannot move when somebody draws a
   * line — which made "did the draw tool do anything?" unanswerable from
   * outside the renderer, and left the drawing tools untestable.
   */
  primitiveCount: number;
  /** Last seating clearances / counts for the status bar. */
  seatingStatus: {
    clearances: NonNullable<CompanionSeating['clearances']>;
    chairs: number;
    tables: number;
  } | null;
  /** Managed seating banks for isolation / section work. */
  seatingBanks: Array<{ id: string; label: string; ids: number[]; chairs: number; tables: number }>;
  /** Chairs and tables on the floor being edited that Replace layout takes away. */
  seatingToReplace: { chairs: number; tables: number };
  /** All the seating on the floor being edited: what a template takes. */
  floorSeating: { chairs: number; tables: number };
  /** Where the audience looks on this floor: beyond the wall the stage is at. */
  houseFocus: { x: number; y: number } | null;
  /** The template on the plan, by what is left of it: what the next one takes away. */
  kit: { name: string; stages: number; gear: number; notes: number; cables: number } | null;
  /**
   * Parametric seating spine from the companion — restores planner controls and
   * marks that Update placed seating will replace managed nodes.
   */
  seatingSpine: {
    style: SeatingStyle;
    chairName: string;
    tableName?: string;
    focusX: number;
    focusY: number;
    seatSpacing?: number;
    rowSpacing?: number;
    front?: number;
    perimeter?: number;
    aisle?: number;
    rowsPerBlock?: number;
    centreAisle?: number;
    side?: number;
    wing?: number;
    rear?: number;
    frontWall?: number;
    stagger?: boolean;
    splay?: number;
    seatsPerTable?: number;
    optimum?: boolean;
    crescent?: boolean;
    banquetEndChairs?: boolean;
    banquetRotate90?: boolean;
    chairsBothSides?: boolean;
    tablesAcross?: number;
    sectionCentre?: number;
    sectionWing?: number;
    maxSeats?: number;
    managedIds: number[];
  } | null;
  stage: {
    present: boolean;
    buildList: Array<{ item: string; quantity: number; detail?: string }>;
    warnings: string[];
    /** The largest level's footprint and the highest surface, for the brief. */
    widthFt?: number;
    depthFt?: number;
    heightIn?: number;
    /** Raw build for Edit stage rebuild. */
    build?: StageBuild;
    /** Deck + stairs node ids from last place. */
    nodeIds?: number[];
  } | null;
}

const STYLE_LABELS: Record<SeatingStyle, string> = {
  theatre: 'Theater',
  'theatre-curved': 'Theater, curved',
  chevron: 'Chevron',
  schoolroom: 'Classroom',
  banquet: 'Banquet rounds',
  cabaret: 'Cabaret',
  crescent: 'Crescent rounds',
  conference: 'Conference',
  'u-shape': 'U-shape',
  'hollow-square': 'Hollow square',
  reception: 'Reception',
  perimeter: 'Perimeter',
};

const TABLE_STYLES = new Set<SeatingStyle>([
  'banquet',
  'cabaret',
  'crescent',
  'schoolroom',
  'conference',
  'u-shape',
  'hollow-square',
  'reception',
]);

function summarise(room: RoomModel | null, source: RoomSummary['source'], units: UnitSystem): RoomSummary | null {
  const wholeInches = units === 'metric' ? {} : { precision: 0 };
  if (!room || room.walls.length < 3) return null;
  const bounds = roomBounds(room);
  const width = bounds ? bounds.maxX - bounds.minX : 0;
  const height = bounds ? bounds.maxY - bounds.minY : 0;
  const arcs = room.walls.map((segment) => arcOf(segment));
  const looksCircular =
    room.walls.length === 4 &&
    arcs.every((arc) => !!arc && Math.abs(Math.abs(arc.sweep) - Math.PI / 2) < 1e-6) &&
    arcs.every((arc) => !arc || Math.abs(arc.radius - (arcs[0]?.radius ?? 0)) <= 1);
  const lengths = room.walls.map((segment) => wallLength(segment));
  const looksRectangular =
    room.walls.length === 4 &&
    room.walls.every((segment) => !segment.bulge) &&
    room.walls.every((segment, index) => {
      const next = room.walls[(index + 1) % room.walls.length];
      const ax = segment.end.x - segment.start.x;
      const ay = segment.end.y - segment.start.y;
      const bx = next.end.x - next.start.x;
      const by = next.end.y - next.start.y;
      return Math.abs(ax * bx + ay * by) <= Math.max(1, lengths[index] * lengths[(index + 1) % 4] * 1e-6);
    }) &&
    Math.abs(lengths[0] - lengths[2]) <= 1 &&
    Math.abs(lengths[1] - lengths[3]) <= 1;

  return {
    name: room.name,
    shape: looksCircular ? 'circle' : looksRectangular ? 'rectangle' : 'custom',
    source,
    closed: roomProblems(room).length === 0,
    walls: room.walls.length,
    wallDetails: room.walls.map((segment, index) => {
      const arc = arcOf(segment);
      const length = wallLength(segment);
      return {
        index,
        startX: segment.start.x,
        startY: segment.start.y,
        startXText: formatLength(segment.start.x, units),
        startYText: formatLength(segment.start.y, units),
        endX: segment.end.x,
        endY: segment.end.y,
        length,
        lengthText: formatLength(length, units),
        curved: Boolean(segment.bulge),
        radius: arc?.radius ?? 0,
        radiusText: arc ? formatLength(arc.radius, units) : '',
        bulge: segment.bulge ?? 0,
      };
    }),
    holes: room.holes.length,
    curved: room.walls.filter((w) => w.bulge).length,
    axisAligned: isAxisAligned(room.walls),
    area: roomArea(room),
    perimeter: roomPerimeter(room),
    width,
    height,
    ceilingHeight: room.ceilingHeight && room.ceilingHeight > 0 ? room.ceilingHeight : 0,
    x: bounds ? bounds.minX : 0,
    y: bounds ? bounds.minY : 0,
    areaText: formatArea(roomArea(room), units),
    perimeterText: formatLength(roomPerimeter(room), units),
    // A summary, so whole inches: 69' 0.2" reads as noise.
    sizeText:
      room.ceilingHeight && room.ceilingHeight > 0
        ? `${formatLength(width, units, wholeInches)} × ${formatLength(height, units, wholeInches)} × ${formatLength(room.ceilingHeight, units, wholeInches)} ceiling`
        : `${formatLength(width, units, wholeInches)} × ${formatLength(height, units, wholeInches)}`,
    ceilingText:
      room.ceilingHeight && room.ceilingHeight > 0 ? formatLength(room.ceilingHeight, units) : '',
    summary: describeRoom(room),
    problems: roomProblems(room),
    capacities: allCapacities(room),
  };
}

export function planModelView(session: Session, units: UnitSystem): PlanModelView {
  const doc = session.loaded.document;
  const roomResolved = resolvePlanRoom(doc);
  const room = roomResolved.room;
  const source: RoomSummary['source'] = roomResolved.source;

  const stageSolution = state.stage ? solveStage(state.stage) : null;

  const items = placedItems(doc);
  return {
    units,
    room: summarise(room, source, units),
    companion: {
      freshness: state.freshness,
      reason:
        state.reason ??
        (roomResolved.derivedDetail ? describeSource(roomResolved.derivedDetail) : undefined),
      derived: state.derived,
      path: companionPathFor(session.path),
    },
    background: state.companion?.background ?? null,
    seatingStyles: (Object.keys(STYLE_DEFAULTS) as SeatingStyle[]).map((id) => ({
      id,
      label: STYLE_LABELS[id],
      needsTable: TABLE_STYLES.has(id),
    })),
    itemCount: items.length,
    primitiveCount: session.scene.primitives.length,
    seatingStatus: (() => {
      const spine = currentSeating();
      if (!spine?.clearances) return null;
      const live = seatingCounts(items, spine.nodeIds);
      return live.chairs || live.tables ? { clearances: spine.clearances, ...live } : null;
    })(),
    seatingBanks: (currentSeating()?.banks ?? [])
      .map((bank) => ({ id: bank.id, label: bank.label, ids: [...bank.ids], ...seatingCounts(items, bank.ids) }))
      .filter((bank) => bank.chairs || bank.tables),
    seatingToReplace: seatingCounts(items, seatingToReplace(session, items)),
    floorSeating: seatingCounts(items, floorSeating(session)),
    houseFocus: houseFocusOf(session)?.focus ?? null,
    kit: (() => {
      const kit = kitOnPlan(session);
      return kit && { name: kit.name, stages: kit.ids.stage.length, gear: kit.ids.gear.length, notes: kit.ids.note.length, cables: kit.cables.length };
    })(),
    seatingSpine: (() => {
      const spine = currentSeating();
      if (!spine) return null;
      const placed = new Set(items.map((item) => item.nodeId));
      const managedIds = spine.nodeIds.filter((id) => placed.has(id));
      // Every chair of it deleted by hand: there is nothing left to update.
      if (!managedIds.length) return null;
      return {
        style: spine.style,
        chairName: spine.chairName,
        tableName: spine.tableName,
        focusX: spine.focusX,
        focusY: spine.focusY,
        seatSpacing: spine.seatSpacing,
        rowSpacing: spine.rowSpacing,
        front: spine.front,
        perimeter: spine.perimeter,
        aisle: spine.aisle,
        rowsPerBlock: spine.rowsPerBlock,
        centreAisle: spine.centreAisle,
        side: spine.side,
        wing: spine.wing,
        rear: spine.rear,
        frontWall: spine.frontWall,
        stagger: spine.stagger,
        splay: spine.splay,
        seatsPerTable: spine.seatsPerTable,
        optimum: spine.optimum,
        crescent: spine.crescent,
        banquetEndChairs: spine.banquetEndChairs,
        banquetRotate90: spine.banquetRotate90,
        chairsBothSides: spine.chairsBothSides,
        tablesAcross: spine.tablesAcross,
        sectionCentre: spine.sectionCentre,
        sectionWing: spine.sectionWing,
        maxSeats: spine.maxSeats,
        managedIds,
      };
    })(),
    stage:
      state.stage && stageSolution
        ? {
            present: true,
            buildList: stageBuildList(state.stage, stageSolution),
            warnings: [...stageSolution.notes, ...stageWarnings(state.stage)],
            // The biggest level is the deck somebody means when they say "the
            // stage is forty by twenty-four", and the highest surface is the
            // number the brief asks for. Reported so the readiness check can
            // compare what was ASKED for against what is drawn — a plan with a
            // 12ft riser on it satisfies "a stage exists" and satisfies nothing
            // a general session needs.
            ...stageExtent(state.stage),
            build: structuredClone(state.stage),
            nodeIds: stageNodeIds(session),
          }
        : null,
  };
}

/** The drawn stage's headline dimensions, in the units a brief is written in. */
function stageExtent(build: StageBuild): { widthFt?: number; depthFt?: number; heightIn?: number } {
  let best: { width: number; depth: number } | null = null;
  let highest = 0;
  for (const level of build.levels) {
    const area = level.width * level.depth;
    if (!best || area > best.width * best.depth) best = { width: level.width, depth: level.depth };
    if (level.height > highest) highest = level.height;
  }
  if (!best) return {};
  return {
    widthFt: Math.round((best.width / UNITS_PER_FOOT) * 10) / 10,
    depthFt: Math.round((best.depth / UNITS_PER_FOOT) * 10) / 10,
    heightIn: Math.round(highest / UNITS_PER_INCH),
  };
}

/**
 * Authored companion room when fresh, otherwise the room derived from walls.
 * Shared by seating, wall setback, and the model view.
 */
export function resolvePlanRoom(doc: RVDocument): {
  room: RoomModel;
  source: RoomSummary['source'];
  derivedDetail?: ReturnType<typeof deriveRoom>['source'];
} {
  const found = roomOnPlan(doc);
  if (found && !found.derived) {
    return { room: found.room, source: state.derived ? state.derivedSource : 'companion' };
  }
  const derived = found?.derived ? { room: found.room, source: found.derived } : deriveRoom(doc);
  return {
    room: derived.room,
    source: derived.source,
    derivedDetail: derived.source,
  };
}

function describeSource(source: 'walls' | 'region' | 'extent' | 'none'): string | undefined {
  if (source === 'extent') {
    return 'No wall outline could be traced, so this is the extent of the drawing. Treat the area as an over-estimate.';
  }
  if (source === 'none') return 'This plan has no wall geometry, so it has no room outline yet.';
  return undefined;
}

export function placedItems(doc: RVDocument): PlacedItem[] {
  const library = new SpecLibrary(state.companion?.library ?? []);
  return resolveInstances(doc, library, state.companion?.overrides ?? []);
}

/** Everything that stands on one floor: placed items, and lines and shapes drawn on the plan. */
function floorShapes(doc: RVDocument): Array<{ nodeId: number; key: string; name: string; rotation?: number }> {
  return [...placedItems(doc), ...drawnShapes(doc)];
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export interface ModelEdit {
  ok: boolean;
  reason?: string;
  created?: number[];
  /** Something worth telling the user that is not a failure. */
  note?: string;
}

/** Puts a changed room on the plan, with everything that hangs on its walls. */
function drawRoom(
  session: Session,
  previous: RoomModel | null,
  next: RoomModel,
  units: UnitSystem,
  outlineOnly: boolean,
): ModelEdit {
  const doc = session.loaded.document;
  const drawn = applyRoom(doc, next, previous ?? undefined);
  if (!drawn.ok) return { ok: false, reason: drawn.reason };
  if (previous && outlineOnly) redimensionRoom(doc, previous, next, units);
  else if (previous) followRoom(doc, previous, next, units);
  state.rendered = next;
  setRoom(doc, next, units);
  return { ok: true, created: drawn.createdIds };
}

/** Replaces the authored room, taking out the walls it had. */
function replaceAuthoredRoom(session: Session, room: RoomModel, units: UnitSystem): ModelEdit {
  const doc = session.loaded.document;
  const previous = currentRoom(doc);
  // Keep ceiling / name across redraws unless the new room already sets them.
  let next: RoomModel = takePendingCeiling({
    ...room,
    name: room.name || previous?.name || 'Room',
    ceilingHeight: room.ceilingHeight ?? previous?.ceilingHeight,
  });
  // A rectangle made bigger or smaller is still the same four walls.
  const resized = previous ? keepRectangleIds(previous, next) : next;
  const outlineOnly = resized === next;
  next = resized;
  const lost = previous && !state.derived ? findDrawnRoom(doc, previous).missing.length : 0;
  const drawn = drawRoom(session, previous, next, units, outlineOnly);
  if (drawn.ok && lost > 0) {
    drawn.note = `${lost} wall${lost === 1 ? '' : 's'} from the previous room could not be found and ${
      lost === 1 ? 'was' : 'were'
    } left alone.`;
  }
  return drawn;
}

/** Draws a rectangular room, replacing whatever this drew before. */
export function createRectangularRoom(
  session: Session,
  width: number,
  height: number,
  units: UnitSystem,
): ModelEdit {
  if (!(width > 0) || !(height > 0)) return { ok: false, reason: 'enter a width and a depth' };
  if (width > 2000 * UNITS_PER_FOOT || height > 2000 * UNITS_PER_FOOT) {
    return { ok: false, reason: 'that is larger than any room this format can hold' };
  }

  const here = currentRoom(session.loaded.document);
  const bounds = here ? roomBounds(here) : null;
  const origin = bounds ? { x: bounds.minX, y: bounds.minY } : { x: 0, y: 0 };
  const room = rectangularRoom(width, height, state.rendered?.name ?? planName(session.loaded.document) ?? 'Room', origin);

  return replaceAuthoredRoom(session, room, units);
}

/** Draws a true circular room, replacing the previously authored outline. */
export function createCircularRoom(session: Session, diameter: number, units: UnitSystem): ModelEdit {
  if (!(diameter > 0)) return { ok: false, reason: 'enter a positive diameter' };
  if (diameter > 2000 * UNITS_PER_FOOT) {
    return { ok: false, reason: 'that is larger than any room this format can hold' };
  }

  const here = currentRoom(session.loaded.document);
  const bounds = here ? roomBounds(here) : null;
  const origin = bounds ? { x: bounds.minX, y: bounds.minY } : { x: 0, y: 0 };
  const room = circularRoom(diameter, state.rendered?.name ?? planName(session.loaded.document) ?? 'Room', origin);
  return replaceAuthoredRoom(session, room, units);
}

/** Draws advanced New Plan geometry (L/U/stadium/rounded/curves) onto the open plan. */
export function createRoomFromSpec(session: Session, spec: NewRoomSpec, units: UnitSystem): ModelEdit {
  const name = state.rendered?.name ?? planName(session.loaded.document) ?? 'Room';
  const built = buildNewRoom(spec, name);
  if (!built.ok || !built.room) return { ok: false, reason: built.reason ?? 'that room could not be built' };
  return replaceAuthoredRoom(session, built.room, units);
}

const OUTLINE_TOLERANCE = 1;

function orientation(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a: Point, b: Point, point: Point): boolean {
  return (
    Math.abs(orientation(a, b, point)) <= OUTLINE_TOLERANCE &&
    point.x >= Math.min(a.x, b.x) - OUTLINE_TOLERANCE &&
    point.x <= Math.max(a.x, b.x) + OUTLINE_TOLERANCE &&
    point.y >= Math.min(a.y, b.y) - OUTLINE_TOLERANCE &&
    point.y <= Math.max(a.y, b.y) + OUTLINE_TOLERANCE
  );
}

function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  const abStraddles =
    (abC > OUTLINE_TOLERANCE && abD < -OUTLINE_TOLERANCE) ||
    (abC < -OUTLINE_TOLERANCE && abD > OUTLINE_TOLERANCE);
  const cdStraddles =
    (cdA > OUTLINE_TOLERANCE && cdB < -OUTLINE_TOLERANCE) ||
    (cdA < -OUTLINE_TOLERANCE && cdB > OUTLINE_TOLERANCE);
  if (abStraddles && cdStraddles) return true;
  return (
    onSegment(a, b, c) ||
    onSegment(a, b, d) ||
    onSegment(c, d, a) ||
    onSegment(c, d, b)
  );
}

function outlineCrossesItself(points: Point[]): boolean {
  for (let first = 0; first < points.length; first++) {
    const firstNext = (first + 1) % points.length;
    for (let second = first + 1; second < points.length; second++) {
      const secondNext = (second + 1) % points.length;
      // Neighbouring walls are meant to share one corner.
      if (first === second || firstNext === second || secondNext === first) continue;
      if (segmentsMeet(points[first], points[firstNext], points[second], points[secondNext])) return true;
    }
  }
  return false;
}

/** Draws a closed room from corners clicked in order on the plan. */
export function createPolygonalRoom(session: Session, input: Point[], units: UnitSystem): ModelEdit {
  if (!Array.isArray(input)) return { ok: false, reason: 'the room outline is invalid' };
  if (input.length > 512) return { ok: false, reason: 'this outline has too many corners' };

  const clean: Point[] = [];
  for (const point of input) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
      return { ok: false, reason: 'every room corner needs a valid position' };
    }
    const previous = clean[clean.length - 1];
    if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) > OUTLINE_TOLERANCE) {
      clean.push({ x: point.x, y: point.y });
    }
  }
  if (
    clean.length > 1 &&
    Math.hypot(clean[0].x - clean.at(-1)!.x, clean[0].y - clean.at(-1)!.y) <= OUTLINE_TOLERANCE
  ) {
    clean.pop();
  }

  const corners = simplifyCollinear(clean, OUTLINE_TOLERANCE);
  if (corners.length < 3) return { ok: false, reason: 'click at least three different corners' };
  const xs = corners.map((point) => point.x);
  const ys = corners.map((point) => point.y);
  if (
    Math.max(...xs) - Math.min(...xs) > 2000 * UNITS_PER_FOOT ||
    Math.max(...ys) - Math.min(...ys) > 2000 * UNITS_PER_FOOT
  ) {
    return { ok: false, reason: 'that is larger than any room this format can hold' };
  }
  if (outlineCrossesItself(corners)) {
    return { ok: false, reason: 'the room outline crosses itself. Undo a corner and trace around the edge in order' };
  }

  const room = roomFromPolygon(corners, state.rendered?.name ?? planName(session.loaded.document) ?? 'Room');
  if (roomArea(room) <= 1) return { ok: false, reason: 'the room outline does not enclose any floor' };
  return replaceAuthoredRoom(session, room, units);
}

/**
 * Applies a change to the walls the plan already has.
 *
 * `current` is the outline the change was worked out from, so its walls carry
 * the ids the new outline kept. Refused when the drawing holds walls that are
 * not in that outline and lacks ones that are: moving a wall that cannot be
 * found would draw a second one beside it and save both.
 */
function commitRoomEdit(
  session: Session,
  current: RoomModel,
  edited: RoomEditResult,
  units: UnitSystem,
): ModelEdit {
  if (!edited.ok || !edited.room) return { ok: false, reason: edited.reason && inUnits(edited.reason, units) };
  const drawn = findDrawnRoom(session.loaded.document, current);
  const lost = drawn.missing.filter((wall) => current.walls.includes(wall)).length;
  if (lost && (drawn.strays.length || (state.derived && state.derivedSource === 'extent'))) {
    return {
      ok: false,
      reason:
        state.derived && state.derivedSource === 'extent'
          ? 'This plan has no closed wall outline to edit. Use Redraw the outline first, then change its walls'
          : 'The walls on this plan do not match its saved outline, so nothing was changed. Use Redraw the outline to set them again',
    };
  }
  return drawRoom(session, current, edited.room, units, false);
}

/** Moves one outline corner and stretches its adjoining plot lines. */
export function moveRoomCorner(
  session: Session,
  index: number,
  x: number,
  y: number,
  units: UnitSystem,
): ModelEdit {
  const room = currentRoom(session.loaded.document);
  if (!room) return { ok: false, reason: 'there is no room to adjust yet' };
  return commitRoomEdit(session, room, moveCorner(room, index, { x, y }), units);
}

/** Splits one wall at its midpoint, adding a corner and another plot line. */
export function addRoomCorner(session: Session, wallIndex: number, units: UnitSystem): ModelEdit {
  const room = currentRoom(session.loaded.document);
  if (!room) return { ok: false, reason: 'there is no room to adjust yet' };
  return commitRoomEdit(session, room, addCorner(room, wallIndex), units);
}

/** Removes one corner and joins its neighbouring plot lines. */
export function removeRoomCorner(session: Session, index: number, units: UnitSystem): ModelEdit {
  const room = currentRoom(session.loaded.document);
  if (!room) return { ok: false, reason: 'there is no room to adjust yet' };
  return commitRoomEdit(session, room, removeCorner(room, index), units);
}

/** Trims the adjoining walls and inserts a tangent rounded corner. */
export function roundRoomCorner(session: Session, index: number, radius: number, units: UnitSystem): ModelEdit {
  const room = currentRoom(session.loaded.document);
  if (!room) return { ok: false, reason: 'there is no room to adjust yet' };
  return commitRoomEdit(session, room, roundCorner(room, index, radius), units);
}

/** Applies one consistent radius to every sharp corner in the outline. */
export function roundAllRoomCorners(session: Session, radius: number, units: UnitSystem): ModelEdit {
  const room = currentRoom(session.loaded.document);
  if (!room) return { ok: false, reason: 'there is no room to adjust yet' };
  return commitRoomEdit(session, room, roundAllCorners(room, radius), units);
}

/** Adds or cuts a rectangle from the current room. */
export function reshapeRoom(
  session: Session,
  op: 'union' | 'difference',
  x: number,
  y: number,
  width: number,
  height: number,
  units: UnitSystem,
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room to change yet' };
  if (!(width > 0) || !(height > 0)) return { ok: false, reason: 'enter a width and a depth' };

  const combined = combineRooms(room, rectRoom(x, y, width, height), op);
  if (!combined.ok || !combined.room) return { ok: false, reason: combined.reason };
  if (Math.abs(roomArea(combined.room) - roomArea(room)) < 1) {
    return {
      ok: false,
      reason:
        op === 'union'
          ? 'That area is already part of the room'
          : 'That rectangle is outside the room, so there is nothing to cut',
    };
  }
  return commitRoomEdit(session, room, { ok: true, room: keepWallIds(room, combined.room) }, units);
}

/** How a wall curve is measured when authoring from the Room panel. */
export type RoomCurveMethod = 'radius' | 'sagitta' | 'angle' | 'arc-length';

/** Bows one wall. Pass value 0 (any method) to straighten. */
export function curveRoomWall(
  session: Session,
  wallIndex: number,
  value: number,
  units: UnitSystem,
  options: { major?: boolean; method?: RoomCurveMethod; outward?: boolean } = {},
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room to change yet' };

  let curved;
  if (!value || !Number.isFinite(value)) {
    curved = curveWall(room, wallIndex, 0);
  } else {
    const method = options.method ?? 'radius';
    const direction = options.outward ? 1 : -1;
    if (method === 'radius') {
      curved = setWallRadius(room, wallIndex, direction * Math.abs(value), options.major === true);
    } else if (method === 'sagitta') {
      curved = setWallSagitta(room, wallIndex, direction * Math.abs(value));
    } else if (method === 'angle') {
      curved = setWallAngle(room, wallIndex, direction * Math.abs(value));
    } else {
      curved = setWallArcLength(room, wallIndex, Math.abs(value));
      if (curved.ok && curved.room) {
        const bulge = curved.room.walls[wallIndex]?.bulge ?? 0;
        curved = curveWall(curved.room, wallIndex, direction * Math.abs(bulge));
      }
    }
  }
  return commitRoomEdit(session, room, curved, units);
}

/**
 * Bows a wall so the arc passes through a plan point (canvas drag handle).
 * Direction cannot invert relative to the handle — the curve must hit it.
 */
export function curveRoomWallThrough(
  session: Session,
  wallIndex: number,
  through: { x: number; y: number },
  units: UnitSystem,
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room to change yet' };
  if (!Number.isFinite(through.x) || !Number.isFinite(through.y)) {
    return { ok: false, reason: 'that curve point is not valid' };
  }

  const target = room.walls[wallIndex];
  if (!target) return { ok: false, reason: 'no such wall' };
  // Keep canvas through-points on the minor arc unless the panel asks for major.
  const chord = Math.hypot(target.end.x - target.start.x, target.end.y - target.start.y);
  const mid = { x: (target.start.x + target.end.x) / 2, y: (target.start.y + target.end.y) / 2 };
  const dx = target.end.x - target.start.x;
  const dy = target.end.y - target.start.y;
  const nx = chord > 0 ? dy / chord : 0;
  const ny = chord > 0 ? -dx / chord : 0;
  const sag = (through.x - mid.x) * nx + (through.y - mid.y) * ny;
  const maxSag = Math.max(0, chord / 2 - 1);
  const clamped =
    Math.abs(sag) > maxSag && maxSag > 0
      ? { x: mid.x + nx * Math.sign(sag) * maxSag, y: mid.y + ny * Math.sign(sag) * maxSag }
      : through;

  const curved = fitWallThroughPoint(room, wallIndex, clamped);
  return commitRoomEdit(session, room, curved, units);
}

/** Sets one wall's length, keeping its start corner fixed. */
export function lengthenRoomWall(session: Session, wallIndex: number, length: number, units: UnitSystem): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room to change yet' };

  const next = setWallLength(room, wallIndex, length);
  return commitRoomEdit(session, room, next, units);
}

/**
 * Pushes or pulls one straight wall perpendicular to itself.
 * Positive distance grows the room (outward for a CCW outline).
 */
export function offsetRoomWall(
  session: Session,
  wallIndex: number,
  distance: number,
  units: UnitSystem,
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room to change yet' };

  const next = offsetWall(room, wallIndex, distance);
  return commitRoomEdit(session, room, next, units);
}

/** Dimensions every wall of the room. */
export function dimensionTheRoom(
  session: Session,
  units: UnitSystem,
  options: { corners?: boolean } = {},
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room outline to dimension' };

  const drawings = room.walls
    .map((wall) => wallDimension(doc, wall, units))
    .filter((drawing): drawing is DimensionDrawing => !!drawing);

  /*
   * Corner angles, for a room that is not square.
   *
   * `dimensionCorners` skips the 90-degree corners on its own, because a right
   * angle is the assumption and annotating it is noise. What is left is the
   * information a carpenter actually needs off the drawing: the splay on an
   * angled house, the cut on a canted wall.
   */
  if (options.corners) drawings.push(...dimensionCorners(room));

  if (!drawings.length) return { ok: false, reason: 'this room has no walls to dimension' };

  // The set replaces the one already there. Pressed twice it used to print the
  // new numbers over the old.
  clearRoomDimensions(doc, room, units);

  const drawn = renderDimensions(doc, drawings, defaultColor('measurements'));
  if (!drawn.ok) return { ok: false, reason: drawn.reason, created: drawn.created };
  return { ok: true, created: drawn.created, note: `${drawings.length} dimensions added.` };
}

/** How a single wall can be called out. */
export type WallDimensionKind = 'radius' | 'diameter' | 'arc' | 'length' | 'angle';

/**
 * Dimensions one wall the way a drafter would call it out.
 *
 * A curved wall has three legitimate readings and they are not
 * interchangeable: a rigger wants the radius, a fabricator wants the diameter,
 * and whoever is buying the drape wants the arc length. The room's automatic
 * pass picks radius because it has to pick one; this is how a user asks for
 * the other two, or for the angle at a corner.
 */
export function dimensionOneWall(
  session: Session,
  index: number,
  kind: WallDimensionKind,
  units: UnitSystem,
): ModelEdit {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  if (!room) return { ok: false, reason: 'there is no room outline to dimension' };

  const wall = room.walls[index];
  if (!wall) return { ok: false, reason: 'that wall is no longer part of the room' };

  let drawing: DimensionDrawing | null = null;

  if (kind === 'angle') {
    const incoming = room.walls[(index - 1 + room.walls.length) % room.walls.length];
    if (!incoming) return { ok: false, reason: 'that corner has no incoming wall' };
    if (incoming.bulge || wall.bulge) {
      return { ok: false, reason: 'an angle needs two straight walls meeting at the corner' };
    }
    // Ask for THIS corner rather than filtering the whole-room pass, which
    // would hand back whichever angled corner happened to come first — and
    // which deliberately drops right angles. A user pointing at one corner has
    // said what they want, so a square corner gets its 90 drawn.
    drawing = angleDimension(wall.start, incoming.start, wall.end);
    if (!drawing) return { ok: false, reason: 'that corner has no measurable angle' };
  } else if (kind === 'radius' || kind === 'diameter' || kind === 'arc') {
    if (!wall.bulge) return { ok: false, reason: 'that wall is straight — use a length dimension' };
    drawing =
      kind === 'radius'
        ? radiusDimension(wall, units)
        : kind === 'diameter'
          ? diameterDimension(wall, units)
          : arcDimension(wall, units);
    if (drawing) clearRoomDimensions(doc, room, units, wall, kind);
  } else {
    drawing = wallDimension(doc, wall, units);
    if (drawing) clearRoomDimensions(doc, room, units, wall);
  }

  if (!drawing) return { ok: false, reason: 'that wall could not be dimensioned' };

  const drawn = renderDimensions(doc, [drawing], defaultColor('measurements'));
  if (!drawn.ok) return { ok: false, reason: drawn.reason, created: drawn.created };
  return { ok: true, created: drawn.created, note: `${drawing.text} added.` };
}

// ---------------------------------------------------------------------------
// Seating
// ---------------------------------------------------------------------------

export interface SeatingRequestView {
  style: SeatingStyle;
  focusX: number;
  focusY: number;
  /** Selected catalogue assets, so preview math uses their real footprints. */
  chairName?: string;
  tableName?: string;
  /** Inventory footprints in logical units — beat name parsing and defaults. */
  chairWidth?: number;
  chairDepth?: number;
  tableWidth?: number;
  tableDepth?: number;
  seatSpacing?: number;
  rowSpacing?: number;
  front?: number;
  perimeter?: number;
  aisle?: number;
  rowsPerBlock?: number;
  centreAisle?: number;
  side?: number;
  wing?: number;
  rear?: number;
  frontWall?: number;
  stagger?: boolean;
  splay?: number;
  tableDiameter?: number;
  seatsPerTable?: number;
  maxSeats?: number;
  /** Prefer denser packing within clearances. */
  optimum?: boolean;
  /** Crescent open-side for round layouts (also available as a style). */
  crescent?: boolean;
  banquetEndChairs?: boolean;
  banquetRotate90?: boolean;
  chairsBothSides?: boolean;
  tablesAcross?: number;
  /** Seats/tables across the centre bank when sectioning is on. */
  sectionCentre?: number;
  /** Seats/tables across each wing when sectioning is on. */
  sectionWing?: number;
  /** Keep managed seating and add this solution as another independent bank. */
  append?: boolean;
}

interface FurnitureFootprint {
  width: number;
  depth: number;
}

function dimensionToken(token: string): number | null {
  const cleaned = token.trim().toLowerCase();
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (/\b(?:ft|feet|foot)\b|'/.test(cleaned)) return value * UNITS_PER_FOOT;
  if (/\b(?:cm|centimet)/.test(cleaned)) return value * 3.937007874;
  if (/\b(?:mm|millimet)/.test(cleaned)) return value * 0.3937007874;
  if (/\b(?:m|metre|meter)\b/.test(cleaned) && !/mm|cm/.test(cleaned)) return value * 393.7007874;
  return value * UNITS_PER_INCH;
}

/** Best available footprint: the actual plan symbol first, then its trade name. */
function furnitureFootprint(session: Session, name: string | undefined, kind: 'chair' | 'table'): FurnitureFootprint {
  const fallback = kind === 'chair' ? 18 * UNITS_PER_INCH : 60 * UNITS_PER_INCH;
  if (!name?.trim()) return { width: fallback, depth: fallback };

  const actual = placedItems(session.loaded.document).find(
    (item) => item.name.localeCompare(name, undefined, { sensitivity: 'base' }) === 0 && item.width > 0 && item.depth > 0,
  );
  if (actual) return { width: actual.width, depth: actual.depth };

  const pair = name.match(
    /(\d+(?:\.\d+)?\s*(?:ft|feet|foot|in|inch(?:es)?|cm|mm|m|['"])?)[ \t]*[x×][ \t]*(\d+(?:\.\d+)?\s*(?:ft|feet|foot|in|inch(?:es)?|cm|mm|m|['"])?)/i,
  );
  if (pair) {
    const width = dimensionToken(pair[1]!);
    const depth = dimensionToken(pair[2]!);
    if (width && depth) return { width, depth };
  }

  if (kind === 'table' && /\bround\b/i.test(name)) {
    const diameter = name.match(/\bround\s*[-–—:]?\s*(\d+(?:\.\d+)?)\s*(?:in|inch(?:es)?|["”])?/i);
    const parsed = diameter ? dimensionToken(`${diameter[1]}in`) : null;
    if (parsed) return { width: parsed, depth: parsed };
  }
  return { width: fallback, depth: fallback };
}

/** Placed items on the floor being edited (stairs and elevators count on every floor they reach). */
function itemsHere(session: Session, items = placedItems(session.loaded.document)): PlacedItem[] {
  const membership = floorMembership(session);
  if (!membership?.active) return items;
  const active = membership.active;
  return items.filter((item) => membership.floors.get(item.nodeId)?.has(active) ?? true);
}

const seatKinds = new Map<string, 'chair' | 'table' | null>();
/** Chair or table, by name. A plan repeats a few names thousands of times. */
function seatKind(name: string): 'chair' | 'table' | null {
  let kind = seatKinds.get(name);
  if (kind === undefined) {
    const category = classify(name).category;
    kind = category === 'table-round' || category === 'table-rect' ? 'table' : category === 'chair' || isChairName(name) ? 'chair' : null;
    seatKinds.set(name, kind);
  }
  return kind;
}
const isChair = (name: string) => seatKind(name) === 'chair';
const isTable = (name: string) => seatKind(name) === 'table';

function seatingCounts(items: PlacedItem[], ids: number[], chairName = currentSeating()?.chairName): { chairs: number; tables: number } {
  const wanted = new Set(ids);
  let chairs = 0;
  let tables = 0;
  for (const item of items) {
    if (!wanted.has(item.nodeId)) continue;
    if (isTable(item.name) && item.name !== chairName) tables++;
    else chairs++;
  }
  return { chairs, tables };
}

/**
 * What "Replace layout" takes away on the floor being edited.
 *
 * A layout this panel placed is replaced by exactly its own pieces, so a head
 * table set by hand beside it stays. With no such layout, whatever seats the
 * room now (a starting layout, a template, banks, a plan from Room Viewer) is
 * the layout: every chair, and every table with chairs at it. Tables nobody
 * sits at are gear, and so is a chair pulled up to a console.
 */
function seatingToReplace(session: Session, all = placedItems(session.loaded.document)): number[] {
  const items = itemsHere(session, all);
  const spine = currentSeating();
  if (spine) {
    const managed = new Set(spine.nodeIds);
    const live = items.filter((item) => managed.has(item.nodeId)).map((item) => item.nodeId);
    if (live.length) return live;
  }
  return seatsOnFloor(items);
}

/** Every chair among these, but those at a console, and every table with chairs at it. */
function seatsOnFloor(items: PlacedItem[]): number[] {
  const near = (a: PlacedItem, b: PlacedItem, gap: number) =>
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap && Math.abs(a.y - b.y) < (a.depth + b.depth) / 2 + gap;
  const desks = items.filter((item) => ['lighting-console', 'mixer'].includes(classify(item.name).category));
  const every = items.filter((item) => isChair(item.name));
  /** Pulled up to a console: at most a few chairs together. A row of the audience that passes close to one is seating. */
  const crew = (chair: PlacedItem) => {
    if (!desks.some((desk) => near(chair, desk, 3 * UNITS_PER_FOOT))) return false;
    const group = new Set([chair]);
    for (const one of group) {
      for (const other of every) if (Math.hypot(other.x - one.x, other.y - one.y) < 3 * UNITS_PER_FOOT) group.add(other);
      if (group.size > 4) return false;
    }
    return true;
  };
  const chairs = every.filter((chair) => !crew(chair));
  const grid = new Map<string, PlacedItem[]>();
  const cell = 10 * UNITS_PER_FOOT;
  for (const chair of chairs) {
    const key = `${Math.floor(chair.x / cell)}:${Math.floor(chair.y / cell)}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(chair);
    else grid.set(key, [chair]);
  }
  const tables = items.filter((item) => {
    if (!isTable(item.name)) return false;
    const c = Math.floor(item.x / cell);
    const r = Math.floor(item.y / cell);
    for (let i = c - 1; i <= c + 1; i++) {
      for (let j = r - 1; j <= r + 1; j++) if (grid.get(`${i}:${j}`)?.some((chair) => near(item, chair, 1.5 * UNITS_PER_FOOT))) return true;
    }
    return false;
  });
  return [...tables, ...chairs].map((item) => item.nodeId);
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/** All the seating on the floor being edited, wherever it came from. */
export function floorSeating(session: Session): number[] {
  const items = itemsHere(session);
  const managed = new Set(currentSeating()?.nodeIds ?? []);
  return [...new Set([...items.filter((item) => managed.has(item.nodeId)).map((item) => item.nodeId), ...seatsOnFloor(items)])];
}

/** Forgets the seating of the floor being edited: a template or Clear seating took it. */
export function clearFloorSeating(): void {
  clearManagedSeating(seatingFloor());
}

/** Deletes placed objects, indexing the plan once. */
export function removePieces(session: Session, ids: number[]): number {
  const doc = session.loaded.document;
  let removed = 0;
  const keyed = noteKeys(session);
  for (const id of new Set(ids)) {
    // Deleting takes children with it, so the index is stale only for them.
    const live = session.index;
    const node = live.byId.get(id);
    if (!node || !deleteNode(doc, live, node).ok) continue;
    removed++;
  }
  if (removed) session.refresh();
  // The chair upstairs on the same spot takes over the key of the one that
  // went: its floor and height follow it now, not at the end of the edit,
  // or the rest of the edit takes it for a chair downstairs.
  if (removed && keyed) rekeyOverrides(session, keyed);
  if (state.stage && !placedItems(doc).some((item) => BUILT_STAGE.test(item.name))) clearStage();
  return removed;
}

/** The stage pieces on the floor being edited. */
export function stagesHere(session: Session): PlacedItem[] {
  return itemsHere(session).filter((item) => BUILT_STAGE.test(item.name) || classify(item.name).category === 'riser');
}

export type KitPiece = CompanionKit['pieces'][number];

const pieceName = (node: RVNode) => (node.cls === 'RVShape' || node.cls === 'RVLabel' ? labelText(node) : node.cls);

/** Every free-standing object with its name and middle, as a template records it. */
function piecesOf(session: Session, ids?: Set<number>): Array<{ id: number; name: string; x: number; y: number }> {
  const out: Array<{ id: number; name: string; x: number; y: number }> = [];
  for (const node of walk(session.loaded.document)) {
    if (ids && !ids.has(node.id)) continue;
    const at = nodeCentre(node);
    if (at) out.push({ id: node.id, name: pieceName(node), x: at.x, y: at.y });
  }
  return out;
}

/** Remembers what a template placed. */
export function recordKit(session: Session, name: string, placed: Record<KitPiece['kind'], number[]>, cables: string[]): void {
  if (!state.companion) state.companion = createCompanion(session.loaded.document, 'imperial');
  const pieces = (['stage', 'gear', 'note'] as const).flatMap((kind) =>
    placed[kind].length ? piecesOf(session, new Set(placed[kind])).map(({ name: n, x, y }) => ({ kind, name: n, x: Math.round(x), y: Math.round(y) })) : [],
  );
  if (pieces.length || cables.length) state.companion.kit = { name, pieces, cables };
  else delete state.companion.kit;
}

/** Adds the cables a template put on the patch list to its record. */
export function recordKitCables(cables: string[], name = 'Template'): void {
  if (!state.companion) return;
  if (state.companion.kit) state.companion.kit.cables = cables;
  else if (cables.length) state.companion.kit = { name, pieces: [], cables };
}

/** Object ids on the floor being edited; undefined on a plan with one floor. */
export function floorItemIds(session: Session): Set<number> | undefined {
  return floorMembership(session) ? new Set(itemsHere(session).map((item) => item.nodeId)) : undefined;
}

/** The last template's pieces that are still where it put them. */
export function kitOnPlan(session: Session): { name: string; cables: string[]; ids: Record<KitPiece['kind'], number[]> } | null {
  const kit = state.companion?.kit;
  if (!kit) return null;
  const byName = new Map<string, Array<{ id: number; x: number; y: number }>>();
  for (const piece of piecesOf(session)) byName.set(piece.name, [...(byName.get(piece.name) ?? []), piece]);
  const ids: Record<KitPiece['kind'], number[]> = { stage: [], gear: [], note: [] };
  const taken = new Set<number>();
  for (const piece of kit.pieces) {
    const hit = byName.get(piece.name)?.find((p) => !taken.has(p.id) && Math.abs(p.x - piece.x) < UNITS_PER_INCH && Math.abs(p.y - piece.y) < UNITS_PER_INCH);
    if (!hit) continue;
    taken.add(hit.id);
    ids[piece.kind].push(hit.id);
  }
  return { name: kit.name, cables: kit.cables, ids };
}

/** Ground-level objects already on the drawing are unavailable floor. */
function placedObjectReservations(session: Session, append: boolean): SeatingPlan['reserved'] {
  const replacing = append ? new Set<number>() : new Set(seatingToReplace(session));
  return itemsHere(session)
    .filter((item) => !replacing.has(item.nodeId))
    .filter((item) => item.width > 0 && item.depth > 0)
    // Overhead truss and flown fixtures do not consume seating floor.
    .filter((item) => item.spec.obstacle || item.elevation < 7 * UNITS_PER_FOOT)
    .map((item) => {
      const kind = classify(item.name).category;
      // Nobody sits against a projector on the floor, or at the foot of a stair.
      const margin = item.spec.clearance ?? (kind === 'projector' ? 2 * UNITS_PER_FOOT : kind === 'stairs' ? 3 * UNITS_PER_FOOT : 0);
      return {
        x: item.x - item.width / 2 - margin,
        y: item.y - item.depth / 2 - margin,
        width: item.width + margin * 2,
        height: item.depth + margin * 2,
        label: item.name,
      };
    });
}

/** The name this app gives a stage it built. */
const BUILT_STAGE = /^(?:tiered\s+)?stage\s+\d/i;

/** What on this floor marks the stage end and front of house, so chairs stay between them. */
/** Where the audience looks in this room, and the middle of the room it looks from. */
export function houseFocusOf(session: Session): { focus: { x: number; y: number }; from: { x: number; y: number } } | null {
  const area = seatingRoom(session);
  const bounds = area && roomBounds(area);
  if (!bounds) return null;
  return {
    focus: houseFocus(houseMarks(session), bounds),
    from: { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 },
  };
}

function houseMarks(session: Session): HouseMark[] {
  const marks: HouseMark[] = [];
  for (const item of itemsHere(session)) {
    const kind = classify(item.name).category;
    const at = { x: item.x, y: item.y, width: item.width, depth: item.depth };
    if (
      kind === 'riser' ||
      kind === 'screen' ||
      BUILT_STAGE.test(item.name) ||
      /\bLED wall\b/i.test(item.name) ||
      (kind === 'flat-panel' && /\b(dsm|downstage|confidence)\b/i.test(item.name))
    ) {
      marks.push({ kind: 'show', ...at });
    } else if (kind === 'lighting-console' || kind === 'mixer') {
      marks.push({ kind: 'foh', ...at });
    }
  }
  return marks;
}

/** The room as seating uses it: the part a mezzanine or raised area covers, when this floor is one. */
function seatingRoom(session: Session): RoomModel | null {
  const room = currentRoom(session.loaded.document);
  const area = planFloors().find((floor) => floor.id === activeFloorId())?.area;
  return room && area ? rectangularRoom(area.width, area.height, room.name, { x: area.x, y: area.y }) : room;
}

function planFrom(session: Session, request: SeatingRequestView): SeatingPlan {
  const plan = createSeatingPlan(request.style, { x: request.focusX, y: request.focusY });
  const chairFootprint = furnitureFootprint(session, request.chairName, 'chair');
  const tableFootprint = furnitureFootprint(session, request.tableName, 'table');
  // Inventory sizes from the renderer/main enricher win over plan/name guesses.
  plan.chairWidth =
    request.chairWidth && request.chairWidth > 0 ? request.chairWidth : chairFootprint.width;
  plan.chairDepth =
    request.chairDepth && request.chairDepth > 0 ? request.chairDepth : chairFootprint.depth;
  plan.tableWidth =
    request.tableWidth && request.tableWidth > 0 ? request.tableWidth : tableFootprint.width;
  plan.tableDepth =
    request.tableDepth && request.tableDepth > 0 ? request.tableDepth : tableFootprint.depth;
  // A table as deep as it is wide is a round unless it says it is square.
  const lopsided = Math.abs(plan.tableWidth - plan.tableDepth) > Math.max(plan.tableWidth, plan.tableDepth) * 0.1;
  plan.tableShape = lopsided || /\bsquare\b/i.test(request.tableName ?? '') ? 'long' : 'round';
  if (request.seatSpacing && request.seatSpacing > 0) plan.seatSpacing = request.seatSpacing;
  if (request.rowSpacing && request.rowSpacing > 0) plan.rowSpacing = request.rowSpacing;
  if (request.front != null) plan.clearances.front = Math.max(0, request.front);
  // The other clearances are what the person sees and sets. A hidden minimum
  // under them would leave more floor than the panel says.
  plan.clearances.perimeter = request.perimeter != null ? Math.max(0, request.perimeter) : 0;
  if (request.aisle != null) plan.clearances.aisle = Math.max(0, request.aisle);
  if (request.rowsPerBlock != null) plan.clearances.rowsPerBlock = Math.max(0, Math.floor(request.rowsPerBlock));
  if (request.centreAisle != null) plan.clearances.centreAisle = Math.max(0, request.centreAisle);
  if (request.side != null) plan.clearances.side = Math.max(0, request.side);
  if (request.wing != null) plan.clearances.wing = Math.max(0, request.wing);
  if (request.rear != null) plan.clearances.rear = Math.max(0, request.rear);
  if (request.frontWall != null) plan.clearances.frontWall = Math.max(0, request.frontWall);
  if (request.stagger != null) plan.stagger = request.stagger;
  if (request.tableDiameter && request.tableDiameter > 0) plan.tableDiameter = request.tableDiameter;
  else if (request.tableName?.trim()) {
    plan.tableDiameter = Math.max(plan.tableWidth ?? 0, plan.tableDepth ?? 0);
  }
  if (request.seatsPerTable && request.seatsPerTable > 0) plan.seatsPerTable = request.seatsPerTable;
  if (request.maxSeats && request.maxSeats > 0) plan.maxSeats = request.maxSeats;
  if (request.optimum != null) plan.optimum = request.optimum;
  if (request.crescent != null) plan.crescent = request.crescent;
  if (!plan.banquet) plan.banquet = { stagger: 'none', endChairs: 0, rotate90: false };
  if (request.banquetEndChairs != null) plan.banquet.endChairs = request.banquetEndChairs ? 2 : 0;
  if (request.banquetRotate90 != null) plan.banquet.rotate90 = request.banquetRotate90;
  if (!plan.block) plan.block = { chairsBothSides: false, tablesAcross: 0 };
  if (request.chairsBothSides != null) plan.block.chairsBothSides = request.chairsBothSides;
  if (request.tablesAcross != null && request.tablesAcross > 0) {
    plan.block.tablesAcross = Math.floor(request.tablesAcross);
  }
  if ((request.sectionCentre ?? 0) > 0 || (request.sectionWing ?? 0) > 0) {
    plan.sectioning = {
      enabled: true,
      // Left at zero, a bank takes whatever floor the others leave.
      centre: Math.max(0, Math.floor(request.sectionCentre ?? 0)),
      wing: Math.max(0, Math.floor(request.sectionWing ?? 0)),
    };
  }

  if (request.splay && Math.abs(request.splay) > 0.5) {
    plan.sections = [
      { splay: -Math.abs(request.splay), gap: plan.clearances.wing },
      { splay: 0, gap: 0 },
      { splay: Math.abs(request.splay), gap: plan.clearances.wing },
    ];
  }

  // A stage and every other ground-level object already on the drawing take
  // their real footprints out of the available seating floor.
  plan.reserved = placedObjectReservations(session, request.append === true);
  const room = seatingRoom(session);
  const bounds = room && roomBounds(room);
  if (bounds) {
    const gap = plan.clearances.front;
    const limits = audienceLimits(houseMarks(session), bounds, plan.focus, gap);
    plan.reserved.push(...limits);
    // Rows start the asked distance from the stage itself, not from the first
    // row that happens to clear it.
    const show = limits.find((area) => area.label === 'Stage area');
    if (show) {
      const acrossX = show.height === bounds.maxY - bounds.minY && show.width !== bounds.maxX - bounds.minX;
      plan.showLine = (acrossX ? show.width : show.height) - gap;
    }
  }
  return plan;
}

export interface SeatingPreview {
  seats: number;
  tables: number;
  rows: number;
  dropped: number;
  notes: string[];
  /** Room ceiling at current clearances (solver without maxSeats cap). */
  capacity?: {
    maxTables: number;
    maxSeats: number;
    summary: string | null;
  };
  clearances: {
    front: number;
    side: number;
    wing: number;
    rear: number;
    centreAisle: number;
    perimeter: number;
    aisle: number;
    frontWall: number;
  };
}

/** Solves without drawing, so the panel can show the count as sliders move. */
export function previewSeating(session: Session, request: SeatingRequestView, units: UnitSystem = 'imperial'): SeatingPreview {
  const room = seatingRoom(session);
  const emptyClearances = {
    front: 0,
    side: 0,
    wing: 0,
    rear: 0,
    centreAisle: 0,
    perimeter: 0,
    aisle: 0,
    frontWall: 0,
  };
  if (!room) {
    return {
      seats: 0,
      tables: 0,
      rows: 0,
      dropped: 0,
      notes: ['This plan has no room outline yet.'],
      clearances: emptyClearances,
    };
  }

  const plan = planFrom(session, request);
  const solution = plan.optimum ? solveOptimum(plan, room) : solveSeating(plan, room);
  const capacity = estimateLayoutCapacity(plan, room, {
    seats: solution.seats.length,
    tables: solution.tables.length,
    dropped: solution.dropped,
  });
  // Preview must not write shared plan-model state — rapid slider updates would
  // race applySeating / planModelView seatingStatus. Return clearances locally.
  const clearances = {
    front: plan.clearances.front,
    side: plan.clearances.side,
    wing: plan.clearances.wing,
    rear: plan.clearances.rear,
    centreAisle: plan.clearances.centreAisle,
    perimeter: plan.clearances.perimeter,
    aisle: plan.clearances.aisle,
    frontWall: plan.clearances.frontWall,
  };
  return {
    seats: solution.seats.length,
    tables: solution.tables.length,
    rows: solution.rowCount,
    dropped: solution.dropped,
    notes: solution.notes.map((note) => inUnits(note, units)),
    capacity: {
      maxTables: capacity.maxTables,
      maxSeats: capacity.maxSeats,
      summary: capacity.summary,
    },
    clearances,
  };
}

/** Draws a seating layout, replacing the layout on this floor or adding another bank. */
export function applySeating(
  session: Session,
  request: SeatingRequestView,
  chair: string,
  table?: string,
  /** Library drawings to copy, parked off the plan, when it has none of its own. */
  templates?: SeatingTemplates,
): ModelEdit {
  const doc = session.loaded.document;
  const room = seatingRoom(session);
  if (!room) return { ok: false, reason: 'draw or trace a room outline first' };
  if (!chair.trim()) return { ok: false, reason: 'choose a chair to place' };

  const plan = planFrom(session, { ...request, chairName: chair, tableName: table ?? request.tableName });
  const solution: SeatingSolution = plan.optimum ? solveOptimum(plan, room) : solveSeating(plan, room);
  if (!solution.seats.length && !solution.tables.length) {
    return { ok: false, reason: 'that layout does not fit in this room' };
  }
  if (solution.tables.length && !table?.trim()) {
    return { ok: false, reason: 'this layout needs a table as well as a chair' };
  }

  const append = request.append === true;
  const replacing = append ? [] : seatingToReplace(session);
  const before = placedItems(doc);
  const old = seatingCounts(before, replacing);
  const numbers = replacing.length ? tableLabels(doc, before, new Set(replacing)) : [];
  const names = replacing.length ? seatingNames(session) : [];
  const drawn = renderSeating(
    doc,
    indexDocument(doc),
    solution,
    {
      chair,
      table,
      chairWidth: plan.chairWidth,
      chairDepth: plan.chairDepth,
    },
    replacing,
    templates,
  );
  if (!drawn.ok) return { ok: false, reason: drawn.reason, created: drawn.created };

  for (const id of [...numbers, ...names]) {
    const live = indexDocument(doc);
    const node = live.byId.get(id);
    if (node) deleteNode(doc, live, node);
  }
  // A layout's own "300 Chairs" note follows the count it was written for.
  if (old.chairs > 0 && old.chairs !== drawn.chairs) {
    for (const node of [...walk(doc)]) {
      if (node.cls !== 'RVLabel') continue;
      const text = labelText(node);
      const said = /^\s*([\d,]+)(\s+(?:chairs|seats)\s*)$/i.exec(text);
      if (said && Number(said[1]!.replace(/,/g, '')) === old.chairs) relabelNode(doc, node, `${drawn.chairs.toLocaleString('en-US')}${said[2]}`);
    }
  }

  const spine = append ? currentSeating() : null;
  const banks = spine?.banks ?? [];
  const label = STYLE_LABELS[request.style] ?? request.style ?? 'Seating';
  const bank = {
    id: `bank-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: append ? `${label} ${banks.length + 1}` : label,
    ids: [...drawn.created],
  };
  persistSeatingSpine(doc, request, chair, table, {
    nodeIds: [...(spine?.nodeIds ?? []), ...drawn.created],
    banks: [...banks, bank],
    chairs: (spine?.chairs ?? 0) + drawn.chairs,
    tables: (spine?.tables ?? 0) + drawn.tables,
    clearances: {
      front: plan.clearances.front,
      side: plan.clearances.side,
      wing: plan.clearances.wing,
      rear: plan.clearances.rear,
      centreAisle: plan.clearances.centreAisle,
      perimeter: plan.clearances.perimeter,
      aisle: plan.clearances.aisle,
      frontWall: plan.clearances.frontWall,
    },
  });
  const said = (n: { chairs: number; tables: number }) =>
    [n.tables && `${n.tables.toLocaleString('en-US')} table${n.tables === 1 ? '' : 's'}`, n.chairs && `${n.chairs.toLocaleString('en-US')} chair${n.chairs === 1 ? '' : 's'}`]
      .filter(Boolean)
      .join(' and ');
  const notes = [append ? `Added a section: ${said(drawn)}.` : drawn.removed ? `${said(drawn)} placed. Replaced ${said(old)}.` : `${said(drawn)} placed.`];
  if (numbers.length) notes.push(`${numbers.length} table number${numbers.length === 1 ? '' : 's'} went with the old tables.`);
  notes.push(...solution.notes.filter((note) => /asked for|guests need/.test(note)));
  return { ok: true, created: drawn.created, note: notes.join(' ') };
}

function labelText(node: RVNode): string {
  return node.labels.find((l) => !/^(Arial|Times|Courier|Helvetica|Tahoma|Verdana|Symbol)/i.test(l)) ?? '';
}

/** What a template wrote about its own seats ("BANQUET"): wrong once those seats go. */
function seatingNames(session: Session): number[] {
  const index = indexDocument(session.loaded.document);
  return (kitOnPlan(session)?.ids.note ?? []).filter((id) => {
    const node = index.byId.get(id);
    return !!node && /^(banquet|theater|classroom|boardroom|reception)$/i.test(labelText(node).trim());
  });
}

/** Labels standing on tables that are about to go: their numbers. */
export function tableLabels(doc: RVDocument, items: PlacedItem[], going: Set<number>): number[] {
  const tables = items.filter((item) => going.has(item.nodeId) && isTable(item.name));
  if (!tables.length) return [];
  const out: number[] = [];
  for (const node of walk(doc)) {
    if (node.cls !== 'RVLabel' || !/\d/.test(labelText(node))) continue;
    const at = nodeCentre(node);
    if (at && tables.some((t) => Math.abs(t.x - at.x) < t.width / 4 && Math.abs(t.y - at.y) < t.depth / 4)) out.push(node.id);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Stage
// ---------------------------------------------------------------------------

export function addStage(
  session: Session,
  x: number,
  y: number,
  width: number,
  depth: number,
  height: number,
  options?: {
    /** Second tier behind the front deck (tiered house-riser builds). */
    back?: { depth: number; height: number };
    /** Which edges get stair units. Default: front for single, left+right for tiered. */
    stairs?: Array<'front' | 'back' | 'left' | 'right'>;
    /**
     * Every level front to back, when there are more than two.
     *
     * Supersedes `depth`/`height`/`back` when given. Those stay because a
     * single deck and a house-riser pair are still the two commonest builds
     * and neither should have to be described as a list.
     */
    levels?: Array<{ depth: number; height: number; label?: string }>;
    /** Edges that get an accessible ramp. */
    ramps?: Array<'front' | 'back' | 'left' | 'right'>;
    /** Edges that get a guardrail. */
    rails?: Array<'front' | 'back' | 'left' | 'right'>;
    /** Force a stock deck size, by its label in `DECK_SIZES`. */
    deckSize?: string;
    /** Skirt the visible edges. Defaults on. */
    skirted?: boolean;
  },
): ModelEdit & { buildList?: Array<{ item: string; quantity: number; detail?: string }>; warnings?: string[] } {
  const levelSpecs = options?.levels?.filter((l) => l.depth > 0) ?? [];
  if (!(width > 0)) return { ok: false, reason: 'enter a stage width' };
  if (!levelSpecs.length && !(depth > 0)) return { ok: false, reason: 'enter a stage width and depth' };

  const doc = session.loaded.document;
  const stairEdges =
    options?.stairs ??
    (options?.back ? (['left', 'right'] as const) : (['front'] as const));

  const build = levelSpecs.length
    ? multiLevelStage(x, y, width, levelSpecs, {
        stairEdges: [...stairEdges],
        rampEdges: options?.ramps ?? [],
        railEdges: options?.rails ?? [],
        preferredDeck: options?.deckSize,
        skirted: options?.skirted,
      })
    : options?.back
      ? tieredStage(
          x,
          y,
          width,
          { depth, height },
          { depth: options.back.depth, height: options.back.height },
          [...stairEdges],
        )
      : simpleStage(x, y, width, depth, height, 'Stage', [...stairEdges]);

  // The single- and two-level builders predate ramps, rails and forced deck
  // sizes, so those are applied on top rather than duplicated into each.
  if (!levelSpecs.length) {
    if (options?.deckSize) build.preferredDeck = options.deckSize;
    if (options?.skirted === false) build.skirted = false;
    const tallest = build.levels.reduce(
      (best, level, index) => (level.height > (build.levels[best]?.height ?? 0) ? index : best),
      0,
    );
    const target = build.levels[tallest];
    if (target) {
      const along = (edge: 'front' | 'back' | 'left' | 'right') =>
        edge === 'left' || edge === 'right' ? target.depth : target.width;
      for (const edge of options?.ramps ?? []) {
        build.ramps.push({
          id: `ramp-${edge}-${build.ramps.length}`,
          level: tallest,
          edge,
          offset: Math.max(0, along(edge) / 2 - 2 * UNITS_PER_FOOT),
          width: 4 * UNITS_PER_FOOT,
          slope: 12,
          handrail: target.height > 30 * UNITS_PER_INCH,
        });
      }
      for (const edge of options?.rails ?? []) {
        build.rails.push({
          id: `rail-${edge}-${build.rails.length}`,
          level: tallest,
          edge,
          length: 0,
          offset: 0,
        });
      }
    }
  }
  const solution = solveStage(build);
  if (!solution.decks.length) return { ok: false, reason: 'no stock deck fits a stage that size' };

  // Drawn as one placed shape whose outline is the footprint plus every deck
  // and stair tread, so the crew can see the build while the stage stays a
  // single object that can be selected, moved and counted like anything else.
  const levels = build.levels;
  const minX = Math.min(...levels.map((l) => l.x));
  const minY = Math.min(...levels.map((l) => l.y));
  const maxX = Math.max(...levels.map((l) => l.x + l.width));
  const maxY = Math.max(...levels.map((l) => l.y + l.depth));
  const centre = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const rect = (rx: number, ry: number, rw: number, rd: number) => [
    { x: rx - centre.x, y: ry - centre.y },
    { x: rx + rw - centre.x, y: ry - centre.y },
    { x: rx + rw - centre.x, y: ry + rd - centre.y },
    { x: rx - centre.x, y: ry + rd - centre.y },
    { x: rx - centre.x, y: ry - centre.y },
  ];

  const footprint = levels.map((l) => rect(l.x, l.y, l.width, l.depth));
  const decks = solution.decks.map((d) => rect(d.x, d.y, d.width, d.depth));
  const outline = [...footprint, ...decks];
  const totalDepth = maxY - minY;
  const name = options?.back
    ? `Tiered stage ${(width / UNITS_PER_FOOT).toFixed(0)}' x ${(totalDepth / UNITS_PER_FOOT).toFixed(0)}'`
    : `Stage ${(width / UNITS_PER_FOOT).toFixed(0)}' x ${(depth / UNITS_PER_FOOT).toFixed(0)}' x ${(height / 10).toFixed(0)}"`;

  const shape = createShape(doc, { name, x: centre.x, y: centre.y, outline });
  if (!shape.ok || !shape.node) return { ok: false, reason: shape.reason };

  const host = planBody(doc);
  const added = host ? appendChild(doc, host, shape.node) : addRoot(doc, shape.node);
  if (!added.ok) return { ok: false, reason: added.reason };

  const created = [shape.node.id];

  // Stairs stay a sibling so the stage still measures as its deck footprint
  // (resize / inventory counts stay honest). They are linked in the editor so
  // move / delete / duplicate keep the pair together.
  // Each flight is its own piece, drawn facing up the page and then turned, so
  // the 3D, Front and Side views know which way it climbs.
  for (const flight of build.stairs) {
    const polys = stairDeckOutlines({ ...build, stairs: [flight] });
    if (!polys.length) continue;
    const xs = polys.flatMap((poly) => poly.map((p) => p.x));
    const ys = polys.flatMap((poly) => poly.map((p) => p.y));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const turn = { front: 0, left: Math.PI / 2, back: Math.PI, right: -Math.PI / 2 }[flight.edge];
    const cos = Math.round(Math.cos(turn));
    const sin = Math.round(Math.sin(turn));
    const local = polys.map((poly) =>
      poly.map((p) => ({
        x: (p.x - cx) * cos + (p.y - cy) * sin,
        y: (p.y - cy) * cos - (p.x - cx) * sin,
      })),
    );
    const stair = createShape(doc, { name: `Stairs · ${name}`, x: cx, y: cy, outline: local });
    if (!stair.ok || !stair.node) continue;
    const placed = host ? appendChild(doc, host, stair.node) : addRoot(doc, stair.node);
    if (!placed.ok) continue;
    if (turn) rotateNode(doc, stair.node, turn);
    created.push(stair.node.id);
  }

  state.stage = build;
  state.stageIds = [...created];
  if (!state.companion) state.companion = createCompanion(doc, 'imperial');
  state.companion.stage = structuredClone(build);
  return {
    ok: true,
    created,
    buildList: stageBuildList(build, solution),
    warnings: [...solution.notes, ...stageWarnings(build)],
    note: `${solution.decks.length} decks${build.stairs.length ? `, ${build.stairs.length} stair unit${build.stairs.length === 1 ? '' : 's'}` : ''}.`,
  };
}

export function clearStage(): void {
  state.stage = null;
  state.stageIds = [];
  if (state.companion) delete state.companion.stage;
}

/**
 * Ids of the last built stage and its stairs, the deck first (empty if none).
 *
 * Only the build is saved with a plan, not its ids: after reopening, the deck is
 * the one of the build's size nearest to where it was built, with the stairs
 * named after it that stand at it. Another stage on the plan is left alone.
 */
export function stageNodeIds(session: Session): number[] {
  const items = placedItems(session.loaded.document);
  const live = new Map(items.map((item) => [item.nodeId, item]));
  const known = state.stageIds.filter((id) => live.has(id));
  if (known.length && BUILT_STAGE.test(live.get(known[0]!)!.name)) return known;
  if (!state.stage?.levels.length) return [];
  const levels = state.stage.levels;
  const minX = Math.min(...levels.map((l) => l.x));
  const maxX = Math.max(...levels.map((l) => l.x + l.width));
  const minY = Math.min(...levels.map((l) => l.y));
  const maxY = Math.max(...levels.map((l) => l.y + l.depth));
  const feet = (units: number) => (units / UNITS_PER_FOOT).toFixed(0);
  const size = `${feet(maxX - minX)}' x ${feet(maxY - minY)}'`;
  const far = (item: PlacedItem) => Math.hypot(item.x - (minX + maxX) / 2, item.y - (minY + maxY) / 2);
  const deck = items
    .filter((item) => BUILT_STAGE.test(item.name) && item.name.replace(/^(?:tiered\s+)?stage\s+/i, '').startsWith(size))
    .sort((a, b) => far(a) - far(b))[0];
  if (!deck) return [];
  const reach = 8 * UNITS_PER_FOOT;
  const stairs = items.filter(
    (item) =>
      item.name === `Stairs · ${deck.name}` &&
      Math.abs(item.x - deck.x) < deck.width / 2 + reach &&
      Math.abs(item.y - deck.y) < deck.depth / 2 + reach,
  );
  return [deck.nodeId, ...stairs.map((item) => item.nodeId)];
}

/** The floor an item stands on by itself, on a plan with floors. */
export function floorOfItem(session: Session, id: number): string | null {
  return floorsInfo(session).items.find((item) => item.id === id)?.floor ?? null;
}

/** Current stage build for Edit stage, if any. */
export function currentStageBuild(): StageBuild | null {
  return state.stage ? structuredClone(state.stage) : null;
}

/**
 * Elevations for DXF INSERT Z — companion overrides / inferred specs, with
 * stage deck height applied to stage / stair shapes.
 */
export function placementElevations(session: Session): Map<string, number> {
  const items = placedItems(session.loaded.document);
  const map = new Map<string, number>();
  const stageTop = state.stage
    ? Math.max(0, ...state.stage.levels.map((level) => level.height))
    : 0;
  for (const item of items) {
    let elev = item.elevation;
    if (stageTop > 0 && /\b(stage|riser|deck|platform|stair)/i.test(item.name)) {
      elev = Math.max(elev, stageTop);
    }
    if (elev > 0) map.set(item.key, elev);
  }
  return map;
}

/** Writes a per-placement elevation (AFF) into the companion overrides. */
export function setInstanceElevation(
  session: Session,
  key: string,
  elevation: number | null,
  units: UnitSystem,
): ModelEdit {
  const doc = session.loaded.document;
  if (!state.companion) state.companion = createCompanion(doc, units);
  const trimmed = key.trim();
  if (!trimmed) return { ok: false, reason: 'no placement selected' };
  // Keep the item's other overrides (label, layer, aim); change only the height.
  const prior = state.companion.overrides.find((o) => o.key === trimmed);
  const next = state.companion.overrides.filter((o) => o.key !== trimmed);
  const merged: InstanceOverride = { ...(prior ?? {}), key: trimmed };
  if (elevation != null && elevation >= 0) merged.elevation = elevation;
  else delete merged.elevation;
  if (Object.keys(merged).some((k) => k !== 'key' && merged[k as keyof InstanceOverride] != null)) next.push(merged);
  state.companion.overrides = next;
  return {
    ok: true,
    note:
      elevation != null && elevation >= 0
        ? `Height set to ${formatLength(elevation, units)} off the floor`
        : 'Height cleared',
  };
}

/**
 * Heights the user set by hand (the companion overrides), by item id. The 3D
 * view lifts these items to the height; items without one keep standing on
 * the floor or on the deck under them.
 */
export function elevationOverrides(session: Session): Array<{ id: number; elevation: number }> {
  const overrides = state.companion?.overrides ?? [];
  if (!overrides.length) return [];
  const byKey = new Map<string, number>();
  for (const o of overrides) if (o.elevation != null && o.elevation >= 0) byKey.set(o.key, o.elevation);
  if (!byKey.size) return [];
  const out: Array<{ id: number; elevation: number }> = [];
  for (const item of placedItems(session.loaded.document)) {
    const elevation = byKey.get(item.key);
    if (elevation != null) out.push({ id: item.nodeId, elevation });
  }
  return out;
}

/** Why a height typed by hand (or sent by an assistant) is too high for this room, or null. */
export function heightTooHigh(session: Session, elevation: number | null, units: UnitSystem): string | null {
  return elevation == null ? null : heightRefusal(elevation, planCeiling(session), floorMembership(session) != null, units);
}

/**
 * Sets one height (above floor) on several placed items at once, so a lift in
 * the 3D view is one undo step however many items are selected. `null`
 * clears the hand-set height.
 */
export function setElevations(
  session: Session,
  ids: number[],
  elevation: number | null,
  units: UnitSystem,
): ModelEdit {
  const wanted = new Set(ids);
  const keys = placedItems(session.loaded.document)
    .filter((item) => wanted.has(item.nodeId))
    .map((item) => item.key);
  if (!keys.length) return { ok: false, reason: 'nothing selected can take a height' };
  const refused = heightTooHigh(session, elevation, units);
  if (refused) return { ok: false, reason: refused };
  let last: ModelEdit = { ok: true };
  for (const key of keys) {
    last = setInstanceElevation(session, key, elevation, units);
    if (!last.ok) return last;
  }
  return keys.length === 1 ? last : { ok: true, note: `${last.note ?? 'Height set'} · ${keys.length} items` };
}

/**
 * Hand-set overrides (height, aim, label) are keyed by an item's name and
 * position, so moving it would strand them. Note each overridden item's key
 * before an edit and call rekeyOverrides after it, so they follow the item.
 */
export function overrideKeysById(session: Session): Map<number, string> | null {
  noted.clear();
  editKeys = noteKeys(session);
  return editKeys;
}

/** The keys noted when the edit began. */
let editKeys: Map<number, string> | null = null;
/** Every set of keys noted and not yet settled: a step inside an edit that moves a key moves it in these too. */
const noted = new Set<Map<number, string>>();

/** The same for one step inside an edit, so the rest of the edit reads each item's own floor and height. */
export function noteKeys(session: Session): Map<number, string> | null {
  const keys = new Set((state.companion?.overrides ?? []).map((o) => o.key));
  // Patch cables pinned to an item, or to a drawn run, follow it too.
  for (const c of state.companion?.patches?.cables ?? []) {
    if (c.from.key) keys.add(c.from.key);
    if (c.to.key) keys.add(c.to.key);
    if (c.runKey) keys.add(c.runKey);
  }
  for (const d of state.companion?.patches?.devices ?? []) if (d.planKey) keys.add(d.planKey);
  if (!keys.size) return null;
  const out = new Map<number, string>();
  // Every item's, not only those with something saved: one with nothing of its
  // own must not pick up what a deleted copy on its spot had.
  let any = false;
  for (const item of floorShapes(session.loaded.document)) {
    out.set(item.nodeId, item.key);
    any ||= keys.has(item.key);
  }
  if (!any) return null;
  noted.add(out);
  return out;
}

export function rekeyOverrides(session: Session, before: Map<number, string>): number {
  noted.delete(before);
  const companion = state.companion;
  if (!companion) return 0;
  const now = new Map(floorShapes(session.loaded.document).map((item) => [item.nodeId, item.key] as const));
  // All at once: copies on one spot swap keys among themselves (#2 becomes #3,
  // the first becomes #2), and one at a time each would land on the next.
  const moves = new Map<string, string>();
  for (const [id, oldKey] of before) {
    const newKey = now.get(id);
    if (!newKey || newKey === oldKey) continue;
    moves.set(oldKey, newKey);
    for (const other of noted) if (other.has(id)) other.set(id, newKey);
  }
  let moved = 0;
  if (moves.size) {
    for (const c of companion.patches?.cables ?? []) {
      if (c.from.key) c.from.key = moves.get(c.from.key) ?? c.from.key;
      if (c.to.key) c.to.key = moves.get(c.to.key) ?? c.to.key;
      if (c.runKey) c.runKey = moves.get(c.runKey) ?? c.runKey;
    }
    for (const d of companion.patches?.devices ?? []) if (d.planKey) d.planKey = moves.get(d.planKey) ?? d.planKey;
    const taken = new Set(moves.values());
    companion.overrides = companion.overrides.filter((o) => moves.has(o.key) || !taken.has(o.key));
    for (const o of companion.overrides) {
      const newKey = moves.get(o.key);
      if (!newKey) continue;
      o.key = newKey;
      moved++;
    }
  }
  // What was saved for an item the edit took away goes with it. Left behind,
  // the floor of a deleted chair caught the next chair set on that spot.
  if (before === editKeys) {
    const used = new Set(now.values());
    const gone = new Set([...before].filter(([id, key]) => !now.has(id) && !used.has(key)).map(([, key]) => key));
    if (gone.size) companion.overrides = companion.overrides.filter((o) => !gone.has(o.key));
  }
  return moved;
}

/** What is saved beside each of `doc`'s items (height, layer, aim and so on), by item id. */
export function overridesById(doc: RVDocument): Map<number, InstanceOverride> {
  const byKey = new Map((state.companion?.overrides ?? []).map((o) => [o.key, o] as const));
  const out = new Map<number, InstanceOverride>();
  if (!byKey.size) return out;
  for (const item of placedItems(doc)) {
    const override = byKey.get(item.key);
    if (override) out.set(item.nodeId, override);
  }
  return out;
}

/**
 * Gives copies what was saved beside the items they were made from, so a copy
 * of a truss at 20 ft hangs at 20 ft. `copies` maps a copy's id to its source's.
 */
export function carryOverrides(session: Session, copies: ReadonlyMap<number, InstanceOverride>, units: UnitSystem): number {
  if (!copies.size) return 0;
  const doc = session.loaded.document;
  if (!state.companion) state.companion = createCompanion(doc, units);
  const companion = state.companion;
  let carried = 0;
  for (const item of placedItems(doc)) {
    const from = copies.get(item.nodeId);
    if (!from) continue;
    const own = companion.overrides.find((o) => o.key === item.key);
    companion.overrides = companion.overrides.filter((o) => o.key !== item.key);
    // A copy goes on the floor being edited (tagNewItemsWithFloor), not its source's.
    const { floor: _floor, toFloor: _toFloor, link: _link, ...rest } = structuredClone(from);
    // A copied screen keeps its pixels and panels, but is a new screen to the Room App.
    if (rest.screen) {
      const { id: _id, name: _name, from: _from, ...screen } = rest.screen;
      if (Object.keys(screen).length) rest.screen = screen;
      else delete rest.screen;
    }
    companion.overrides.push({ ...rest, ...own, key: item.key });
    carried++;
  }
  return carried;
}

/** What the plan itself knows of these items by name: weight, power and size of an LED wall, say. */
export function specsOf(session: Session, ids: Set<number>): ItemSpec[] {
  const names = new Set(placedItems(session.loaded.document).filter((item) => ids.has(item.nodeId)).map((item) => item.name.toLowerCase()));
  return structuredClone((state.companion?.library ?? []).filter((spec) => names.has(spec.name.toLowerCase())));
}

/** Tells this plan what another one knew of the items that came from it. Its own word on a name stands. */
export function addSpecs(session: Session, specs: ItemSpec[], units: UnitSystem): void {
  if (!specs.length) return;
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  const known = new Set(state.companion.library.map((spec) => spec.name.toLowerCase()));
  state.companion.library.push(...structuredClone(specs.filter((spec) => !known.has(spec.name.toLowerCase()))));
}

/** Where lights are pointed, by item id (plan units; z is height above the floor). */
export function aimOverrides(session: Session): Array<{ id: number; x: number; y: number; z: number }> {
  const byKey = new Map<string, { x: number; y: number; z: number }>();
  for (const o of state.companion?.overrides ?? []) if (o.aim) byKey.set(o.key, o.aim);
  if (!byKey.size) return [];
  const out: Array<{ id: number; x: number; y: number; z: number }> = [];
  for (const item of placedItems(session.loaded.document)) {
    const aim = byKey.get(item.key);
    if (aim) out.push({ id: item.nodeId, ...aim });
  }
  return out;
}

/** Heights along each cable run that leaves the floor (id → z per point, plan units). */
export function cableRises(session: Session): Array<{ id: number; z: number[] }> {
  const byKey = new Map<string, number[]>();
  for (const o of state.companion?.overrides ?? []) if (o.rise?.length) byKey.set(o.key, o.rise);
  if (!byKey.size) return [];
  const out: Array<{ id: number; z: number[] }> = [];
  for (const item of placedItems(session.loaded.document)) {
    const z = byKey.get(item.key);
    if (z) out.push({ id: item.nodeId, z });
  }
  return out;
}

/** Point lights at one spot (plan units, z above the floor), or clear their aim with null. */
export function setAim(
  session: Session,
  ids: number[],
  target: { x: number; y: number; z: number } | null,
  units: UnitSystem,
): ModelEdit {
  const wanted = new Set(ids);
  const keys = placedItems(session.loaded.document)
    .filter((item) => wanted.has(item.nodeId))
    .map((item) => item.key);
  if (!keys.length) return { ok: false, reason: 'Nothing selected can be aimed. Select a light first.' };
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  for (const key of keys) {
    const prior = state.companion.overrides.find((o) => o.key === key);
    const rest = state.companion.overrides.filter((o) => o.key !== key);
    const merged: InstanceOverride = { ...(prior ?? {}), key };
    if (target) merged.aim = { x: target.x, y: target.y, z: Math.max(0, target.z) };
    else delete merged.aim;
    if (Object.keys(merged).some((k) => k !== 'key' && merged[k as keyof InstanceOverride] != null)) rest.push(merged);
    state.companion.overrides = rest;
  }
  return { ok: true, note: target ? `Aimed ${keys.length === 1 ? 'the light' : `${keys.length} lights`}` : 'Aim cleared' };
}

/** Selection helper — elevation for the inspector. */
export function selectionElevation(
  session: Session,
  nodeId: number,
): { key: string; elevation: number; inferred: boolean } | null {
  const item = placedItems(session.loaded.document).find((p) => p.nodeId === nodeId);
  if (!item) return null;
  const override = state.companion?.overrides.find((o) => o.key === item.key);
  return {
    key: item.key,
    elevation: item.elevation,
    inferred: item.estimated && override?.elevation == null,
  };
}

/**
 * Places a named open polyline (power / data run) that counts on the schedule.
 */
export function addCablePath(
  session: Session,
  name: string,
  /** Plan points; z (height above the floor) counts rises up a truss or a wall in the length. */
  points: Array<{ x: number; y: number; z?: number }>,
  kind?: CableKind,
): ModelEdit {
  if (points.length < 2) return { ok: false, reason: 'click at least two points for a cable run' };
  const rawLabel = name.trim() || 'Power run';
  // The kind is either stated or read out of the name. Either way it ends up in
  // the label, so the drawing says what the run is without a legend and the
  // schedule can group it without guessing twice.
  const runKind = kind ?? classifyCable(rawLabel);
  const spec = cableSpec(runKind);
  const label = new RegExp(`\\b${spec.shortLabel}\\b`, 'i').test(rawLabel)
    ? rawLabel
    : `${rawLabel} (${spec.shortLabel})`;
  const doc = session.loaded.document;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const local = points.map((p) => ({ x: p.x - cx, y: p.y - cy }));
  // Open polyline: do not close back to start.
  const shape = createShape(doc, {
    name: label,
    x: cx,
    y: cy,
    outline: [local],
  });
  if (!shape.ok || !shape.node) return { ok: false, reason: shape.reason };
  const host = planBody(doc);
  const added = host ? appendChild(doc, host, shape.node) : addRoot(doc, shape.node);
  if (!added.ok) return { ok: false, reason: added.reason };

  // Length note on companion library for the schedule.
  const length = points.slice(1).reduce((sum, p, i) => {
    const prev = points[i]!;
    return sum + Math.hypot(p.x - prev.x, p.y - prev.y, (p.z ?? 0) - (prev.z ?? 0));
  }, 0);
  if (!state.companion) state.companion = createCompanion(doc, 'imperial');
  const existing = state.companion.library.find((s) => s.name.toLowerCase() === label.toLowerCase());
  if (!existing) {
    state.companion.library.push({
      id: `path:${label.toLowerCase().replace(/\s+/g, '-')}`,
      name: label,
      category: 'power',
      height: 0,
      elevation: 0,
      notes: `${spec.label} run, ~${(length / UNITS_PER_FOOT).toFixed(1)} ft as drawn`,
    });
  }
  state.companion.overrides = [
    ...state.companion.overrides.filter((o) => o.key !== instanceKey(label, cx, cy)),
    {
      key: instanceKey(label, cx, cy),
      layer: 'power',
      label: `${(length / UNITS_PER_FOOT).toFixed(1)} ft`,
      ...(points.some((p) => (p.z ?? 0) > 0) ? { rise: points.map((p) => Math.max(0, p.z ?? 0)) } : {}),
    },
  ];

  return {
    ok: true,
    created: [shape.node.id],
    note:
      `Placed ${label} · ${(length / UNITS_PER_FOOT).toFixed(1)} ft as drawn · ` +
      `order ${toStockLength(length / UNITS_PER_FOOT)} ft`,
  };
}

/**
 * Places a Fastfold-style screen and a projector at a typical throw distance,
 * then a throw dimension between them.
 */
export function placeScreenProjectorPair(
  session: Session,
  at: { x: number; y: number },
  screenName = 'Fastfold Screen',
  projectorName = 'Projector',
): ModelEdit {
  const doc = session.loaded.document;
  const index = indexDocument(doc);
  const imageWidth = 16 * UNITS_PER_FOOT;
  const throwDist = 1.5 * imageWidth;
  const screen = placeGear(doc, index, screenName, at.x, at.y);
  if (!screen.ok) return { ok: false, reason: screen.reason ?? 'could not place the screen' };
  const nextIndex = indexDocument(doc);
  const projector = placeGear(doc, nextIndex, projectorName, at.x, at.y + throwDist);
  if (!projector.ok) {
    return {
      ok: true,
      created: screen.created,
      note: 'Screen placed: no projector match in inventory; place one and set throw manually',
    };
  }
  const created = [...(screen.created ?? []), ...(projector.created ?? [])];
  const dimIndex = indexDocument(doc);
  const dim = createDimension(doc, dimIndex, at.x, at.y, at.x, at.y + throwDist, undefined, {
    color: defaultColor('measurements'),
  });
  if (dim.ok && dim.created?.length) created.push(...dim.created);
  return {
    ok: true,
    created,
    note: `Placed ${screenName} + ${projectorName} with throw dimension`,
  };
}

export interface ProjectionRequest {
  /** The selected item, used as the screen when it looks like one. */
  screenNodeId?: number | null;
  projectorName: string;
  /** Projector footprint in logical units. */
  body: { width: number; depth: number };
  /** Lens to screen surface, logical units. */
  throwDistance: number;
  screenWidth: number;
  screenHeight: number;
  aspectLabel?: string;
}

const SCREEN_LIKE = /screen|fast\s*fold|e-?z\s*fold|projection|led\s*wall|monitor|display/i;

/**
 * Puts a projector at a computed throw distance in front of a screen, with a
 * throw dimension between them, as one undo step.
 *
 * The screen is the selected item when it looks like a screen; otherwise a
 * screen of the calculated width goes at the head of the room. The projector's
 * lens faces the screen: like all library gear, an unrotated one looks up the
 * page, so one below its screen stays as drawn. `placeProjector`
 * lets the caller use the gear library's real symbol when it has one.
 */
export function placeProjection(
  session: Session,
  request: ProjectionRequest,
  placeProjector?: (doc: RVDocument, index: DocumentIndex, x: number, y: number) => ModelEdit,
  units: UnitSystem = 'imperial',
): ModelEdit & { primary?: number[]; outside?: string } {
  const doc = session.loaded.document;
  const throwDistance = Number(request.throwDistance);
  if (!Number.isFinite(throwDistance) || throwDistance <= 0) return { ok: false, reason: 'the throw distance is not set' };
  const created: number[] = [];

  const room = currentRoom(doc);
  const bounds = room ? roomBounds(room) : null;
  const roomCentre = bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : { x: 0, y: 0 };

  // Which way the image throws: perpendicular to the screen's long side, into
  // the room. Read from the drawn outline rather than the stored rotation,
  // which depends on how the symbol was drawn in its library.
  let screen: { x: number; y: number; name: string; facing: { x: number; y: number } } | null = null;
  if (request.screenNodeId != null) {
    const item = placedItems(doc).find((p) => p.nodeId === request.screenNodeId);
    const node = indexDocument(doc).byId.get(Number(request.screenNodeId));
    if (item && node && (SCREEN_LIKE.test(item.name) || item.aspect)) {
      const b = node.bounds;
      const cx = (b.left + b.right) / 2;
      const cy = (b.top + b.bottom) / 2;
      const alongX = Math.abs(b.right - b.left) >= Math.abs(b.bottom - b.top);
      const facing = alongX
        ? { x: 0, y: roomCentre.y >= cy ? 1 : -1 }
        : { x: roomCentre.x >= cx ? 1 : -1, y: 0 };
      screen = { x: cx, y: cy, name: item.name, facing };
    }
  }

  if (!screen) {
    // Head of the room: the bottom of the drawing, facing up the page, which is
    // how an unrotated screen faces in the sightline checks.
    const x = roomCentre.x;
    const y = bounds ? bounds.minY + 3 * UNITS_PER_FOOT : 0;
    const w = request.screenWidth;
    const h = request.screenHeight;
    const ft = (v: number) => {
      const inches = Math.round(v / UNITS_PER_INCH);
      const feet = Math.floor(inches / 12);
      const rest = inches - feet * 12;
      return rest ? `${feet}' ${rest}"` : `${feet}'`;
    };
    const name = `Screen ${ft(h)} x ${ft(w)}${request.aspectLabel ? ` ${request.aspectLabel}` : ''}`;
    const placed = placeGear(doc, indexDocument(doc), name, x, y, { width: w + 8 * UNITS_PER_INCH, height: 30 });
    if (!placed.ok) return { ok: false, reason: placed.reason ?? 'could not place the screen' };
    created.push(...(placed.created ?? []));
    screen = { x, y, name, facing: { x: 0, y: 1 } };
  }

  const facing = screen.facing;
  const lens = { x: screen.x + facing.x * throwDistance, y: screen.y + facing.y * throwDistance };
  const centre = {
    x: lens.x + facing.x * (request.body.depth / 2),
    y: lens.y + facing.y * (request.body.depth / 2),
  };
  // Turn the lens to look back at the screen.
  const radians = facing.x > 0 ? Math.PI / 2 : facing.x < 0 ? -Math.PI / 2 : facing.y > 0 ? Math.PI : 0;

  const index = indexDocument(doc);
  const projector = placeProjector
    ? placeProjector(doc, index, centre.x, centre.y)
    : placeGear(doc, index, request.projectorName, centre.x, centre.y, { width: request.body.width, height: request.body.depth });
  if (!projector.ok || !projector.created?.length) {
    return { ok: false, reason: projector.reason ?? 'could not place the projector' };
  }
  created.push(...projector.created);
  if (radians) {
    const node = indexDocument(doc).byId.get(projector.created[0]!);
    if (node) rotateNode(doc, node, radians);
  }

  const dim = createDimension(doc, indexDocument(doc), screen.x, screen.y, lens.x, lens.y, undefined, {
    color: defaultColor('measurements'),
  });
  if (dim.ok && dim.created?.length) created.push(...dim.created);

  const feet = (throwDistance / UNITS_PER_FOOT).toFixed(1);
  // The far end of the body, past the wall behind it.
  const back = { x: lens.x + facing.x * request.body.depth, y: lens.y + facing.y * request.body.depth };
  const past = bounds
    ? Math.max(bounds.minX - back.x, back.x - bounds.maxX, bounds.minY - back.y, back.y - bounds.maxY)
    : 0;
  const outside =
    past > UNITS_PER_INCH
      ? `The projector sticks out ${formatLength(past, units)} past the wall. Pick a wider lens or a smaller image, or move the screen.`
      : undefined;
  return {
    ok: true,
    created,
    primary: projector.created,
    note: `Placed ${request.projectorName} ${units === 'metric' ? formatLength(throwDistance, units) : `${feet} ft`} from ${screen.name} (lens to screen)${outside ? `. ${outside}` : ''}`,
    outside,
  };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

export type DrawTool = 'line' | 'rect' | 'ellipse';

/** How finely an ellipse is drawn, in segments around the full turn. */
const ELLIPSE_SEGMENTS = 64;

/**
 * Draws a line, rectangle or ellipse from two corners.
 *
 * The synthesis layer has been able to write all three since the spike; what
 * was missing was any way for a person to ask for one. An ellipse becomes a
 * closed polyline, because Room Viewer's own arc class carries four points of
 * construction data whose meaning was never recovered — a polyline is certainly
 * right where a half-guessed arc would only probably be.
 */
export function drawShape(
  session: Session,
  tool: DrawTool,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): ModelEdit {
  if (![x1, y1, x2, y2].every((n) => Number.isFinite(n))) {
    return { ok: false, reason: 'those points are not on the plan' };
  }

  const doc = session.loaded.document;
  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);

  if (tool !== 'line' && (right - left < 1 || bottom - top < 1)) {
    return { ok: false, reason: 'drag out a shape with some size to it' };
  }
  if (tool === 'line' && Math.hypot(x2 - x1, y2 - y1) < 1) {
    return { ok: false, reason: 'those two points are the same' };
  }

  let built;
  if (tool === 'line') {
    built = createSegment(doc, {
      cls: 'RVSegmentLine',
      points: [{ x: x1, y: y1 }, { x: x2, y: y2 }],
      color: defaultColor('lines'),
    });
  } else if (tool === 'rect') {
    built = createSegment(doc, {
      cls: 'RVSegmentRect',
      points: [
        { x: left, y: top },
        { x: right, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom },
      ],
      color: defaultColor('lines'),
    });
  } else {
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const rx = (right - left) / 2;
    const ry = (bottom - top) / 2;
    const points = [];
    for (let i = 0; i <= ELLIPSE_SEGMENTS; i++) {
      const angle = (i / ELLIPSE_SEGMENTS) * 2 * Math.PI;
      points.push({ x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) });
    }
    built = createSegment(doc, { cls: 'RVSegmentPoly', points, color: defaultColor('lines') });
  }

  if (!built.ok || !built.node) return { ok: false, reason: built.reason };

  const host = planBody(doc);
  const added = host ? appendChild(doc, host, built.node) : addRoot(doc, built.node);
  if (!added.ok) return { ok: false, reason: added.reason };

  return { ok: true, created: [built.node.id] };
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

export interface ReportOptions {
  units: UnitSystem;
  scale: string;
  venue?: string;
  client?: string;
  event?: string;
  date?: string;
  drawnBy?: string;
  revision?: string;
  /** Stock levels by item name, for the allocation section. */
  owned?: Array<{ name: string; quantity: number }>;
  /** The shop's inventory names, so patch cables count as its own cables. */
  stock?: StockItem[];
  /** A screen to check sightlines against. */
  screen?: {
    x: number;
    y: number;
    facing: number;
    imageWidth: number;
    aspectW: number;
    aspectH: number;
    bottomHeight: number;
  };
  seating?: SeatingRequestView;
  /** Rate seats' verdict on every chair, from the window that draws the room. */
  seatViews?: SeatViews;
}

/** Builds the plan report as Markdown. */
export function planReport(session: Session, options: ReportOptions): string {
  const doc = session.loaded.document;
  const room = currentRoom(doc);
  const items = placedItems(doc);

  let allocation: Allocation[] | undefined;
  if (options.owned?.length) {
    allocation = planAllocation(session, options.owned, options.stock ?? []).lines;
  }

  let seating: SeatingSolution | undefined;
  if (options.seating && room) seating = solveSeating(planFrom(session, options.seating), room);

  let sightlines: SightlineSummary | undefined;
  if (options.screen && seating?.seats.length) {
    const screen: Screen = {
      id: 'screen',
      x: options.screen.x,
      y: options.screen.y,
      facing: options.screen.facing,
      imageWidth: options.screen.imageWidth,
      aspect: { w: options.screen.aspectW, h: options.screen.aspectH },
      bottomHeight: options.screen.bottomHeight,
    };
    sightlines = summariseSightlines(checkSightlines(seating.seats, screen, items));
  }

  const stageSolution = state.stage ? solveStage(state.stage) : null;

  return buildReport({
    title: titleBlockFor(session.scene.title ?? sheetPlanName(session.loaded.name), options.scale, {
      venue: options.venue,
      client: options.client,
      event: options.event,
      date: options.date,
      drawnBy: options.drawnBy,
      revision: options.revision,
    }),
    units: options.units,
    room: room ?? undefined,
    items,
    seating,
    stage: state.stage && stageSolution ? { build: state.stage, solution: stageSolution } : undefined,
    allocation,
    sightlines,
    seatViews: options.seatViews,
    legend: buildLegend(items, defaultLayers(), {}),
    load: summariseLoad(items, defaultLayers(), {}),
    cable: planCableSchedule(session),
    warnings: [
      ...(state.freshness === 'stale' && state.reason ? [state.reason] : []),
      ...(room ? roomProblems(room) : []),
    ],
  });
}

/**
 * The sheet legend: what is drawn, by layer, with counts.
 *
 * Built here rather than passed in from the window, because the drawing is the
 * source and the main process is the one holding it. The report has had this
 * for a while; the printed sheet went without.
 */
export function planLegend(
  session: Session,
  /** Only what this sheet shows: the layers printed on it, less what is hidden one by one. */
  shown: { layers?: string[]; hiddenIds?: number[] } = {},
): Array<{ layer: string; name: string; count: number }> {
  const layers = shown.layers ? new Set(shown.layers) : null;
  const hidden = new Set(shown.hiddenIds ?? []);
  const items = placedItems(session.loaded.document).filter(
    (item) => !hidden.has(item.nodeId) && (!layers || layers.has(suggestLayer(item.name))),
  );
  return buildLegend(items, defaultLayers(), {}).map(({ layer, name, count }) => ({
    layer,
    name,
    count,
  }));
}

/**
 * Every cable run on the plan, with its kind and its drawn length.
 *
 * Runs are recognised by the note the placement wrote into the companion
 * library, which is where the length has always been kept. Reading it back is
 * what turns a set of lines on a drawing into something the warehouse can pull
 * against.
 */
export function planCableRuns(session: Session): CableRun[] {
  return drawnRuns(session).map((run) => ({
    name: run.name,
    kind: classifyCable(run.name),
    length: run.lengthFt * UNITS_PER_FOOT,
  }));
}

/** Only placements the cable tool made carry a run note; anything else with a cable-ish name is equipment. */
const RUN_NOTE = /~([\d.]+) ft as drawn/;
const isDrawnRun = (item: PlacedItem): boolean => RUN_NOTE.test(item.spec.notes ?? '');

/**
 * The runs drawn by hand, each with its own length. The note is shared by every
 * run of one name (it holds the first one's length), so a run's own length is
 * read from the label it was placed with.
 */
function drawnRuns(session: Session, items = placedItems(session.loaded.document)): PlanRun[] {
  const labels = new Map((state.companion?.overrides ?? []).map((o) => [o.key, o.label] as const));
  const runs: PlanRun[] = [];
  for (const item of items) {
    const note = RUN_NOTE.exec(item.spec.notes ?? '');
    if (!note) continue;
    const own = /^([\d.]+) ft$/.exec(labels.get(item.key) ?? '');
    runs.push({ key: item.key, nodeId: item.nodeId, name: item.name, lengthFt: Number((own ?? note)[1]) });
  }
  return runs;
}

/** The patch list type a drawn run is pulled as. */
const RUN_TYPE: Record<CableKind, string> = {
  power: 'Power',
  signal: 'Signal',
  audio: 'XLR',
  video: 'SDI',
  network: 'Ethernet',
  fiber: 'Fiber',
  dmx: 'DMX',
};

/** How many cables the plan has: the patch list, and runs drawn by hand that no patch cable stands for. */
export function planCableCount(session: Session): number {
  const cables = planPatchList().cables;
  const linked = new Set(cables.map((c) => c.runKey).filter(Boolean));
  return cables.length + drawnRuns(session).filter((run) => !linked.has(run.key)).length;
}

/** The cable schedule: how much of what goes on the truck. */
export function planCableSchedule(session: Session): ReturnType<typeof cableSchedule> {
  return cableSchedule(planCableRuns(session));
}

/**
 * Places an LED wall as the panels it is built from.
 *
 * Drawn as a grid of cabinets rather than one rectangle, because that is what
 * is on the truck and what the crew counts on site. The outline is the wall;
 * the divisions are the panels.
 */
/**
 * Reads a wall this app built back into what it was built from; null for
 * anything else. A part of a wall with wings gives the whole of it: the center
 * wall, with its wings.
 */
export function builtLedWall(session: Session, nodeId: number): BuiltLedWall | null {
  const walls = builtLedWalls(session);
  const own = walls.find((wall) => wall.nodeId === nodeId);
  if (!own) return null;
  const set = ledWallSet(walls, nodeId);
  const { nodeId: _id, ...wall } = set?.center ?? own;
  return set ? { ...wall, wings: set.wings } : wall;
}

/** Every LED wall and wing on the plan that was built from panels. */
export function builtLedWalls(session: Session): Array<BuiltLedWall & { nodeId: number }> {
  const screens = new Map((state.companion?.overrides ?? []).flatMap((o) => (o.screen?.panel && o.screen.columns && o.screen.rows ? [[o.key, o.screen] as const] : [])));
  if (!screens.size) return [];
  return placedItems(session.loaded.document).flatMap((item) => {
    const screen = screens.get(item.key);
    const wall = screen && readLedWall(session, item, screen.panel!, screen.columns!, screen.rows!);
    return wall ? [{ ...wall, nodeId: item.nodeId }] : [];
  });
}

/** One wall's panels, bend, spot and turn, from the band it is drawn as. */
function readLedWall(session: Session, item: { nodeId: number; name: string }, panel: string, columns: number, rows: number): BuiltLedWall | null {
  // Its outline, as addLedWall draws it: the front from left to right, then the back from right to left.
  const n = columns;
  const band = session.scene.primitives.find((p) => p.selectId === item.nodeId && p.pts.length / 2 === 2 * (n + 1) + 1)?.pts;
  if (!band) return null;
  const at = (i: number) => ({ x: band[i * 2]!, y: band[i * 2 + 1]! });
  const face = (i: number) => {
    const front = at(i);
    const back = at(2 * n + 1 - i);
    return { x: (front.x + back.x) / 2, y: (front.y + back.y) / 2, angle: Math.atan2(front.y - back.y, front.x - back.x) };
  };
  const first = face(0);
  const last = face(n);
  let bend = last.angle - first.angle;
  while (bend > Math.PI) bend -= 2 * Math.PI;
  while (bend <= -Math.PI) bend += 2 * Math.PI;
  const turn = first.angle + bend / 2 - Math.PI / 2;
  // Mirrored, its left end is on its right: the bend reads the other way round.
  const mirrored = (last.x - first.x) * Math.cos(turn) + (last.y - first.y) * Math.sin(turn) < 0;
  const degrees = (rad: number) => Math.round((rad * 1800) / Math.PI) / 10;
  return {
    name: ledBaseName(item.name),
    panel,
    columns: n,
    rows,
    curveDeg: degrees(mirrored ? -bend : bend),
    x: (first.x + last.x) / 2,
    y: (first.y + last.y) / 2,
    rotationDeg: degrees(-turn),
  };
}

/** Builds a wall in place of one that stands, wings and all: same spot, same height off the floor. One edit. */
export function replaceLedWall(session: Session, request: LedWallRequest): ReturnType<typeof addLedWall> {
  const id = Number(request.replace);
  const old = builtLedWall(session, id);
  if (!old) return { ok: false, reason: 'that wall was not built here, so it cannot be rebuilt' };
  const set = ledWallSet(builtLedWalls(session), id);
  const parts = set ? [set.center.nodeId, set.left.nodeId, set.right.nodeId] : [id];
  const heights = new Map(elevationOverrides(session).map((row) => [row.id, row.elevation]));
  const stood = parts.map((part) => heights.get(part) ?? null);
  if (!removePieces(session, parts)) return { ok: false, reason: 'the old wall could not be taken away' };
  const built = addLedWall(session, old.x, old.y, { ...request, rotationDeg: old.rotationDeg });
  if (built.ok && built.created?.length) {
    session.refresh();
    built.created.forEach((made, i) => {
      // Wings it did not have stand as high as the wall they are added to.
      const height = stood[i] ?? (i >= stood.length ? stood[0] : null);
      if (height != null) setElevations(session, [made], height, 'imperial');
    });
  }
  return built;
}

/** An LED wall of a saved layout: built from its panels again, under its own name, its middle at `x`, `y`. */
export function placeSavedLedWall(
  session: Session,
  x: number,
  y: number,
  name: string,
  wall: { panel: string; columns: number; rows: number; curveDeg?: number; rotationDeg?: number },
): ModelEdit {
  const built = addLedWall(session, x, y, { ...wall, name });
  const id = built.created?.[0];
  if (!built.ok || id == null) return built;
  session.refresh();
  const item = placedItems(session.loaded.document).find((one) => one.nodeId === id);
  const node = session.index.byId.get(id);
  if (!item || !node) return built;
  const keyed = noteKeys(session);
  // A curved wall is placed by the line between its ends, a layout keeps the middle of the box.
  moveNode(session.loaded.document, node, x - item.x, y - item.y);
  if (item.name !== name) renameNode(session.loaded.document, node, name);
  session.refresh();
  if (keyed) rekeyOverrides(session, keyed);
  return built;
}

export function addLedWall(
  session: Session,
  x: number,
  y: number,
  request: LedWallRequest,
): ModelEdit & {
  wall?: ReturnType<typeof solveWall>;
  buildList?: Array<{ item: string; quantity: number; detail?: string }>;
  warnings?: string[];
} {
  const wall = solveWall(request);
  if (!wall) return { ok: false, reason: `choose an LED panel type: ${PANEL_TYPES.map((p) => p.id).join(', ')}` };

  const doc = session.loaded.document;
  const turn = (-(Number(request.rotationDeg) || 0) * Math.PI) / 180; // clockwise on screen = negative in plan
  const rotate = (px: number, py: number, a: number) => ({
    x: px * Math.cos(a) - py * Math.sin(a),
    y: px * Math.sin(a) + py * Math.cos(a),
  });
  const clampCurve = (deg: unknown) => Math.max(-180, Math.min(180, Number(deg) || 0));

  // One wall's pieces in the centre wall's own frame (audience +y), before
  // the whole set is turned and moved into place.
  interface Piece {
    solved: NonNullable<ReturnType<typeof solveWall>>;
    label: string;
    curveDeg: number;
    /** Middle of the line between the wall's ends, and its own turn, in the set's frame. */
    at: { x: number; y: number };
    angle: number;
  }

  const labelFor = (solved: NonNullable<ReturnType<typeof solveWall>>, base: string, curveDeg: number) => {
    // The name carries the wall's height so the 3D view and the Front/Side
    // views stand it up at its real size ("Center LED Wall 19.7' W x 13.1' H"),
    // and a curve tag so they bend it ("… Curved 40°").
    const sizeTag = `${(solved.widthMm / 304.8).toFixed(1)}' W x ${(solved.heightMm / 304.8).toFixed(1)}' H`;
    const curveTag = Math.abs(curveDeg) >= 0.5 ? ` Curved ${Math.round(curveDeg * 10) / 10}°` : '';
    return (LED_WALL.test(base) ? `${base} ${sizeTag}` : `${base} LED Wall ${sizeTag}`) + curveTag;
  };

  const centreCurve = clampCurve(request.curveDeg);
  const pieces: Piece[] = [
    {
      solved: wall,
      label: labelFor(wall, ledBaseName(request.name ?? '') || `LED wall ${wall.columns}×${wall.rows}`, centreCurve),
      curveDeg: centreCurve,
      at: { x: 0, y: 0 },
      angle: 0,
    },
  ];

  const warnings = [...wall.warnings];
  if (request.wings && Number(request.wings.columns) >= 1) {
    // Wings stand IN FRONT of the centre wall's edges, overlapping them, with
    // a walk-on gap behind (Prince, Dec 19: never butt them side by side).
    const wingReq = request.wings;
    const wing = solveWall({
      panel: request.panel,
      columns: Math.max(1, Math.floor(Number(wingReq.columns))),
      rows: Math.max(1, Math.floor(Number(wingReq.rows) || wall.rows)),
    });
    if (!wing) return { ok: false, reason: 'the wings need a panel type' };
    const wingCurve = clampCurve(wingReq.curveDeg);
    const overlap = (Number.isFinite(Number(wingReq.overlapFt)) ? Number(wingReq.overlapFt) : 1) * UNITS_PER_FOOT;
    const gap = Math.max(0, Number.isFinite(Number(wingReq.walkGapFt)) ? Number(wingReq.walkGapFt) : 3) * UNITS_PER_FOOT;
    const toe = ((Number(wingReq.angleDeg) || 0) * Math.PI) / 180;
    if (gap < 2 * UNITS_PER_FOOT) warnings.push(`walk-on gap behind the wings is under 2 ft (${(gap / UNITS_PER_FOOT).toFixed(1)} ft)`);

    const centreRad = (centreCurve * Math.PI) / 180;
    const centreHalf = arcChord(wall.width, centreRad) / 2;
    // The face at the centre wall's ends: the ends are frontmost on a
    // positive curve, and the middle is on a negative one.
    const centreFront = LED_DEPTH / 2 + (centreCurve < 0 ? arcSag(wall.width, centreRad) : 0);
    const wingRad = (wingCurve * Math.PI) / 180;
    const wingHalf = arcChord(wing.width, wingRad) / 2;
    // The wing's back face at its inner end sits the gap in front of the
    // centre wall's face; on a negative wing curve its ends sit behind its middle.
    const innerY = centreFront + gap + LED_DEPTH / 2 + (wingCurve < 0 ? arcSag(wing.width, wingRad) : 0);
    for (const side of [-1, 1] as const) {
      const inner = { x: side * (centreHalf - overlap), y: innerY };
      // Each wing runs outward from its inner end, toed in toward the audience.
      const angle = side * toe;
      const along = rotate(side * wingHalf, 0, angle);
      pieces.push({
        solved: wing,
        label: labelFor(wing, ledBaseName(wingReq.names?.[side < 0 ? 0 : 1] ?? '') || (side < 0 ? 'SL LED Wing' : 'SR LED Wing'), wingCurve),
        curveDeg: wingCurve,
        at: { x: inner.x + along.x, y: inner.y + along.y },
        angle,
      });
    }
    // Named as the wings' own: said of "the wall", a wing's shape reads as the center's.
    warnings.push(...wing.warnings.filter((w) => !warnings.includes(w)).map((w) => w.replace(/^The wall /, 'Each wing ')));
  }

  const host = planBody(doc);
  const created: number[] = [];
  if (!state.companion) state.companion = createCompanion(doc, 'imperial');
  for (const piece of pieces) {
    const { solved } = piece;
    const curve = (piece.curveDeg * Math.PI) / 180;
    // One piece, however much it bends: from above, a thin band of cabinets
    // (6in deep) with a tick at every column. A curved wall is one continuous
    // band rather than a column per piece, so it moves, turns and counts as
    // one wall.
    const line = arcCentreLine(solved.width, curve, solved.columns);
    const a = turn + piece.angle;
    const origin = rotate(piece.at.x, piece.at.y, turn);
    // The outline is drawn relative to the shape's insertion point.
    const toPlan = (px: number, py: number) => rotate(px, py, a);
    const face = (p: { x: number; y: number; angle: number }, side: 1 | -1) =>
      toPlan(p.x - side * Math.sin(p.angle) * (LED_DEPTH / 2), p.y + side * Math.cos(p.angle) * (LED_DEPTH / 2));
    const band = [...line.map((p) => face(p, 1)), ...[...line].reverse().map((p) => face(p, -1))];
    band.push(band[0]!);
    const outline: Array<Array<{ x: number; y: number }>> = [band];
    for (let col = 1; col < solved.columns; col++) outline.push([face(line[col]!, -1), face(line[col]!, 1)]);
    const shape = createShape(doc, { name: piece.label, x: x + origin.x, y: y + origin.y, outline });
    if (!shape.ok || !shape.node) return { ok: false, reason: shape.reason };
    const added = host ? appendChild(doc, host, shape.node) : addRoot(doc, shape.node);
    if (!added.ok) return { ok: false, reason: added.reason };
    created.push(shape.node.id);

    // The wall's real numbers go on the definition, so the weight and power
    // rollups pick it up without anybody retyping them.
    const spec = {
      id: `led:${piece.label.toLowerCase().replace(/\s+/g, '-')}`,
      name: piece.label,
      category: 'video',
      width: arcChord(solved.width, curve),
      depth: LED_DEPTH + arcSag(solved.width, curve),
      height: solved.height,
      elevation: 0,
      weightLb: solved.weightLb,
      powerW: solved.powerW,
      notes:
        `${solved.panels} × ${solved.panel.label} · ${solved.pixelsWide}×${solved.pixelsHigh} px · ` +
        `${solved.aspectLabel} · ${(solved.widthMm / 304.8).toFixed(1)}×${(solved.heightMm / 304.8).toFixed(1)} ft` +
        (Math.abs(piece.curveDeg) >= 0.5 ? ` · curved through ${Math.round(Math.abs(piece.curveDeg))}°` : '') +
        ' · ground support: 12" box-truss towers behind, about every 8 ft',
    };
    const existing = state.companion.library.findIndex((item) => item.name.toLowerCase() === piece.label.toLowerCase());
    if (existing >= 0) state.companion.library[existing] = spec;
    else state.companion.library.push(spec);
  }

  // The panels each wall is built from, kept on the wall itself: a rename or a
  // second wall of the same name must not lose its pixels (Room App export).
  const keys = new Map(placedItems(doc).map((item) => [item.nodeId, item.key] as const));
  pieces.forEach(({ solved }, i) => {
    const key = keys.get(created[i]!);
    if (!key) return;
    const companion = state.companion!;
    companion.overrides = [
      ...companion.overrides.filter((o) => o.key !== key),
      { key, screen: { panel: solved.panel.id, columns: solved.columns, rows: solved.rows } },
    ];
  });

  const wings = pieces.length > 1 ? pieces[1]!.solved : null;
  const buildList = wallBuildList(wall);
  if (wings) {
    for (const line of wallBuildList(wings)) {
      const same = buildList.find((b) => b.item === line.item);
      if (same) {
        same.quantity += line.quantity * 2;
        if (same.detail && line.detail) same.detail = `${same.detail}, plus 2 wings of ${line.detail}`;
      }
      else buildList.push({ ...line, quantity: line.quantity * 2 });
    }
  }
  return {
    ok: true,
    created,
    wall,
    buildList,
    warnings,
    note:
      `${pieces[0]!.label} · ${wall.panels} panels · ${wall.pixelsWide}×${wall.pixelsHigh} px · ${wall.aspectLabel}` +
      (wings ? ` · wings ${wings.panels} panels each, in front of its edges with a walk-on gap` : ''),
  };
}

/**
 * Compares the open plan against a snapshot.
 *
 * Both sides are read as PLACEMENTS rather than bytes, so the answer is about
 * furniture and equipment rather than about the file. Two saves of an untouched
 * drawing differ in ways nobody cares about; this reports the ones somebody
 * does.
 */
export function comparePlanWith(session: Session, snapshot: Buffer): PlanDiff {
  const before = loadBuffer(snapshot, session.path);
  return diffPlans(placedItems(before.document), placedItems(session.loaded.document));
}

/* ── Saved 3D views ──────────────────────────────────────────────────────── */

/** The plan's saved 3D views, in order. */
export function planSavedViews(): SavedView[] {
  return state.companion?.savedViews ?? [];
}

/** Replaces the plan's saved views (the caller runs this inside applyEdit). */
export function setSavedViews(session: Session, views: unknown, units: UnitSystem): ModelEdit & { views?: SavedView[] } {
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  const next = parseSavedViews(views);
  if (next.length) state.companion.savedViews = next;
  else delete state.companion.savedViews;
  return { ok: true, views: next };
}

/** Measurements kept in the 3D view. */
export function planSeatPins(): SavedPin[] {
  return state.companion?.seatPins ?? [];
}

/**
 * Keeps the 3D view's measurements with the plan. Not an undo step: the 3D
 * view owns them (Backspace and Clear all take them off), this only remembers.
 */
export async function setSeatPins(session: Session, pins: unknown, units: UnitSystem): Promise<SavedPin[]> {
  const next = parsePins(pins);
  if (!state.companion) {
    if (!next.length) return next;
    state.companion = createCompanion(session.loaded.document, units);
  }
  if (next.length) state.companion.seatPins = next;
  else delete state.companion.seatPins;
  await persistSavedViews(session);
  return next;
}

/**
 * Writes the views to the sidecar now, like the show brief: they live only
 * there, and a view saved in a meeting must not wait for a plan save.
 */
export async function persistSavedViews(session: Session): Promise<void> {
  if (!state.companion) return;
  try {
    await persistSidecar(session);
  } catch {
    // Kept in memory; the next save tries again.
  }
}

/** Sidecar details that do not depend on where anything stands on the plan. */
const SIDECAR_ONLY = ['units', 'background', 'showBrief', 'savedViews', 'seatPins', 'world3d', 'showId'] as const;

/**
 * Writes the sidecar between plan saves.
 *
 * Heights, floors and the like are kept by each item's name and position. With
 * unsaved moves in the plan those positions are not the ones in the file on
 * disk, so writing them now would strand every hand-set height of a moved item
 * if the user then closed without saving. While the plan has unsaved changes
 * (or heights waiting for Save)
 * only the details that stand on their own go to disk; the rest go with the
 * next save. The fingerprint is always the last saved plan's.
 */
async function persistSidecar(session: Session): Promise<void> {
  const companion = state.companion;
  if (!companion) return;
  companion.roomIsDerived = state.derived;
  let next = companion;
  const partly = session.dirty || heightsHeld();
  if (partly) {
    const saved = await readCompanionFile(session.path);
    next = saved ?? { ...companion, overrides: [], stage: undefined, seating: undefined };
    for (const key of SIDECAR_ONLY) {
      if (companion[key] === undefined) delete next[key];
      else Object.assign(next, { [key]: companion[key] });
    }
  }
  await saveCompanion(session.path, session.savedArchiveBody(), next);
  state.freshness = 'fresh';
  if (!partly) heightsSaved();
}

/* ── Screens for the Room App export ─────────────────────────────────────── */

/** What the plan knows about its placed items that the export asks for: saved record and LED note. */
export function planScreenFacts(session: Session): ScreenFacts[] {
  const records = new Map((state.companion?.overrides ?? []).flatMap((o) => (o.screen ? [[o.key, o.screen] as const] : [])));
  const notes = new Map((state.companion?.library ?? []).flatMap((spec) => (spec.notes ? [[spec.name.toLowerCase(), spec.notes] as const] : [])));
  return placedItems(session.loaded.document).map((item) => {
    const record = records.get(item.key);
    const note = notes.get(item.name.toLowerCase());
    return { nodeId: item.nodeId, ...(record ? { record } : {}), ...(note ? { notes: note } : {}) };
  });
}

/**
 * Keeps the ids, names and typed pixels screens were exported with, so the
 * next export calls them the same. Like the 3D pins this only remembers: it is
 * not an undo step. With unsaved plan changes they go to disk with the save.
 */
export async function keepScreenRecords(
  session: Session,
  records: Array<{ nodeIds: number[]; record: ScreenRecord }>,
  units: UnitSystem,
): Promise<void> {
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  const companion = state.companion;
  const byId = new Map(records.flatMap(({ nodeIds, record }) => nodeIds.map((id) => [id, record] as const)));
  const exported = new Map(state.exported);
  for (const item of placedItems(session.loaded.document)) {
    const record = byId.get(item.nodeId);
    if (record) exported.set(item.nodeId, { record, name: item.name, spot: spotOf(item) });
  }
  state.exported = exported;
  const changed = putScreenRecords(companion, session.loaded.document, byId);
  if (changed && !session.dirty) await persistSavedViews(session);
}

const spotOf = (item: { x: number; y: number }): string => `${Math.round(item.x)},${Math.round(item.y)}`;

/** Writes screen records beside their items. The panels a wall is built from stay as the plan has them. */
function putScreenRecords(companion: CompanionDocument, doc: RVDocument, records: ReadonlyMap<number, ScreenRecord>): boolean {
  let changed = false;
  for (const { nodeId, key } of placedItems(doc)) {
    const record = records.get(nodeId);
    if (!record) continue;
    const prior = companion.overrides.find((o) => o.key === key);
    const { panel, columns, rows } = prior?.screen ?? {};
    const screen = parseScreenRecord({ panel, columns, rows, ...record });
    if (JSON.stringify(screen) === JSON.stringify(prior?.screen)) continue;
    changed = true;
    const next: InstanceOverride = { ...(prior ?? {}), key };
    if (screen) next.screen = screen;
    else delete next.screen;
    companion.overrides = [...companion.overrides.filter((o) => o.key !== key), next];
  }
  return changed;
}

/** The id the Room App knows this show by. Made once, at the first export, and written beside the plan. */
export async function roomShowId(session: Session, units: UnitSystem): Promise<string> {
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  if (!state.companion.showId) {
    state.companion.showId = randomUUID();
    await persistSavedViews(session);
  }
  return state.companion.showId;
}

/** A plan saved as a copy is another show; the original keeps the id. */
export function forgetRoomShowId(): void {
  if (state.companion) delete state.companion.showId;
}

/* ── The show brief ──────────────────────────────────────────────────────── */

/** The brief this plan carries, or null when it has never had one. */
export function planShowBrief(): ShowBrief | null {
  return state.companion?.showBrief ?? null;
}

/**
 * Writes a patch to the brief and keeps the legacy trailer in step.
 *
 * The trailer is the only place the original Room Viewer and the title block
 * can read a show's identity from, so the brief cannot be the sole record. The
 * sync runs one way — brief to trailer — so there is a single author and the
 * two can never disagree about which is right.
 *
 * Failing to write the trailer does NOT fail the edit: the brief is the record
 * that matters, and a plan whose geometry is too damaged for a strict trailer
 * write should still be describable.
 */
export function setShowBrief(
  session: Session,
  patch: Partial<ShowBrief>,
  units: UnitSystem,
): ModelEdit & { brief?: ShowBrief } {
  const doc = session.loaded.document;
  if (!state.companion) state.companion = createCompanion(doc, units);

  const next = patchShowBrief(state.companion.showBrief ?? null, patch);
  state.companion.showBrief = next;

  const identity = identityFromBrief(next);
  if (Object.keys(identity).length) {
    const written = setPlanIdentity(doc, identity);
    if (!written.ok) {
      return { ok: true, brief: next, note: `Saved. ${written.reason ?? 'Title block not updated.'}` };
    }
  }

  return { ok: true, brief: next };
}

/**
 * Flushes the brief to the sidecar now, without waiting for a plan save.
 *
 * The brief is sidecar data — the .rv4 does not hold it — and every other
 * sidecar-only write in this file (`updatePlanBackground`) persists on the
 * spot for the same reason. Leaving it in memory until somebody saves the
 * document meant a brief typed into New Plan lived only in RAM: the plan was
 * autosaved BEFORE the brief was written, so a force quit, a crash, or simply
 * closing without saving left an autosaved plan on disk with no record of the
 * show at all, and nothing to warn the user it had gone.
 *
 * Fingerprints the last body that reached disk, never the dirty in-memory one,
 * so a brief-only write cannot claim the sidecar matches unsaved geometry.
 */
export async function persistShowBrief(session: Session): Promise<void> {
  if (!state.companion?.showBrief) return;
  try {
    await persistSidecar(session);
  } catch {
    // A sidecar that cannot be written must not fail the edit — the brief is
    // still in memory and the next save will try again.
  }
}

/**
 * Seeds a brief from what a legacy plan already carries.
 *
 * Only ever called for a plan that has no brief, and only writes one when the
 * trailer actually holds something — opening an old file must not start
 * inventing sidecars for plans nobody has described.
 */
export function seedBriefFromPlan(session: Session, units: UnitSystem): ShowBrief | null {
  if (state.companion?.showBrief) return state.companion.showBrief;
  const identity = planIdentity(session.loaded.document);
  const seeded = briefFromIdentity(identity ?? {});
  if (!seeded) return null;
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  state.companion.showBrief = seeded;
  return seeded;
}

/** Weight and power by layer, for the panel and the rigging conversation. */
export function planLoad(session: Session): ReturnType<typeof summariseLoad> {
  return summariseLoad(placedItems(session.loaded.document), defaultLayers(), {});
}

/** The allocation table on its own, for the equipment panel. */
export function planAllocation(
  session: Session,
  owned: Array<{ name: string; quantity: number }>,
  /** The shop's inventory, so patch cables count as its own cable names (SDI HD- 50'). */
  stock: StockItem[] = [],
): { lines: Allocation[]; summary: ReturnType<typeof summariseAllocation> } {
  const cables = patchPullItems(session, stock);
  // Runs drawn by hand are on the list as the cable to pull, not as gear.
  // Doors belong to the house and people walk in by themselves: neither is pulled.
  const placed = wholeLedWalls(placedItems(session.loaded.document).filter((item) => !isDrawnRun(item) && !notPulled(item.name)));
  const items = [...itemsToBring(placed), ...cables];
  // A cable is never "an area", whatever its name says.
  const lines = allocate(items, new Map(owned.map((o) => [o.name, o.quantity])), { literal: cables.map((i) => i.name) });
  return { lines, summary: summariseAllocation(lines) };
}

function notPulled(name: string): boolean {
  const { category } = classify(name);
  return category === 'person' || (category === 'door' && suggestLayer(name) === 'architecture');
}

/* ── Cable mode: the patch list ──────────────────────────────────────────── */

/** One patch cable as the panel and the plan overlay show it. */
export interface PatchRow {
  id: string;
  /** Placed items each end landed on (ids in this parse), when they are on the plan. */
  fromId: number | null;
  toId: number | null;
  fromKey: string | null;
  toKey: string | null;
  needFt: number | null;
  source: LengthSource;
  stockFt: number | null;
  pullName: string;
  guessed: boolean;
  /** The run drawn in Cable mode: flat [x0, y0, x1, y1, …] in plan units. */
  route: number[] | null;
}

export interface PatchReport {
  cables: PatchCable[];
  devices: PatchDevice[];
  rows: PatchRow[];
  pull: CablePullLine[];
  /** Names of things placed on the plan, for linking a device by hand. */
  planNames: string[];
  /** Each placed piece, for linking a device to one of several alike. */
  planItems: Array<{ id: number; key: string; name: string }>;
  /** Drawn cable runs a cable can take its length from. */
  runs: Array<{ key: string; id: number; name: string; lengthFt: number } & DrawnRunPull>;
  /** Lengths along the drawn runs ('route', the default) or straight-line estimates. */
  measure: 'route' | 'direct';
}

/**
 * Where Cable mode draws each cable: square runs round gear and seating,
 * bundled (format/patch-routes.ts). Kept until the plan or the set of
 * cable pairs changes, since a pass over a big room takes a moment.
 */
/**
 * How much each discipline is in a cable's way, per 2 ft crossed (plain
 * floor is 1; anything else is 8). Truss and lights hang overhead; cable
 * runs under drape and under or along a stage; it should not cross the
 * audience.
 */
const PATCH_ROUTE_WEIGHTS: Record<string, number> = {
  rigging: 0,
  lighting: 0,
  // Cable runs under drape and pipe along a wall.
  drape: 0.5,
  power: 2,
  staging: 2,
  seating: 12,
};

let patchRouteCache: { scene: unknown; signature: string; routes: Map<string, RoutePath> } | null = null;

function patchRoutes(session: Session, lines: RouteLine[]): Map<string, RoutePath> {
  const signature = lines.map(routeKey).sort().join(',');
  if (patchRouteCache && patchRouteCache.scene === session.scene && patchRouteCache.signature === signature) {
    return patchRouteCache.routes;
  }
  const bounds = new Map<number, RouteBounds>();
  const walls = new Set<number>();
  const weights = new Map<number, number>();
  const overhead = new Set<number>();
  for (const p of session.scene.primitives) {
    // Labels and dimensions are not in a cable's way.
    if (p.type === 'text' || p.type === 'dimension' || p.discipline === 'annotation' || p.discipline === 'measurements') continue;
    if (p.pts.length < 2) continue;
    let b = bounds.get(p.selectId);
    for (let i = 0; i + 1 < p.pts.length; i += 2) {
      const x = p.pts[i]!;
      const y = p.pts[i + 1]!;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (!b) bounds.set(p.selectId, (b = { minX: x, minY: y, maxX: x, maxY: y }));
      else {
        b.minX = Math.min(b.minX, x);
        b.minY = Math.min(b.minY, y);
        b.maxX = Math.max(b.maxX, x);
        b.maxY = Math.max(b.maxY, y);
      }
    }
    if (p.discipline === 'architecture' && (p.type === 'line' || p.type === 'polyline')) walls.add(p.selectId);
    // Cable runs under a table, not through the rows of chairs.
    const weight =
      p.discipline === 'seating' && !/chair|stool|bench|sofa|couch|lounge|seat/i.test(p.owner ?? '')
        ? PATCH_ROUTE_WEIGHTS.staging
        : PATCH_ROUTE_WEIGHTS[p.discipline];
    if (weight != null) weights.set(p.selectId, weight);
    if (p.discipline === 'lighting' || p.discipline === 'rigging') overhead.add(p.selectId);
  }
  // Truss to truss and light to light: the cable runs along the rig, over
  // everything on the floor, square to the room.
  const flown = lines.filter((l) => overhead.has(l.fromId) && overhead.has(l.toId));
  const routes = routePatchLines(
    lines.filter((l) => !flown.includes(l)),
    bounds,
    UNITS_PER_FOOT,
    walls,
    weights,
  );
  const centre = (id: number) => {
    const b = bounds.get(id);
    return b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : null;
  };
  for (const l of flown) {
    const a = centre(l.fromId);
    const b = centre(l.toId);
    if (a && b) routes.set(routeKey(l), [a, { x: b.x, y: a.y }, b]);
  }
  patchRouteCache = { scene: session.scene, signature, routes };
  return routes;
}

const routeFeet = (path: RoutePath): number => {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.abs(path[i]!.x - path[i - 1]!.x) + Math.abs(path[i]!.y - path[i - 1]!.y);
  return total / UNITS_PER_FOOT;
};

/** Placed gear and drawn runs, in feet, for the patch resolver. */
function patchPlanInputs(session: Session): { gear: PlanGear[]; runs: PlanRun[] } {
  const gear: PlanGear[] = [];
  const items = placedItems(session.loaded.document);
  const runs = drawnRuns(session, items);
  // Heights set by hand (flown arrays, lifted gear) win over the shape's own.
  const lifted = new Map<string, number>();
  for (const o of state.companion?.overrides ?? []) if (o.elevation != null && o.elevation >= 0) lifted.set(o.key, o.elevation);
  for (const item of items) {
    if (isDrawnRun(item)) continue;
    const elevation = lifted.get(item.key) ?? item.elevation;
    const elevFt = elevation > 0 ? elevation / UNITS_PER_FOOT : 0;
    gear.push({ key: item.key, nodeId: item.nodeId, name: item.name, xFt: item.x / UNITS_PER_FOOT, yFt: item.y / UNITS_PER_FOOT, elevFt });
  }
  return { gear, runs };
}

export function planPatchList(): PatchList {
  return state.companion?.patches ?? { cables: [] };
}

/** Every patch cable matched to the plan, with its length and the stock cable to pull. */
export function planPatchReport(session: Session, inventory: StockItem[] = []): PatchReport {
  const list = planPatchList();
  const { gear, runs } = patchPlanInputs(session);
  // Pass 1 matches the ends; pass 2 measures each pair along its drawn run.
  const first = resolvePatches(list, gear, runs, inventory);
  const pairs = new Map<string, RouteLine>();
  for (const r of first) {
    if (!r.fromGear || !r.toGear) continue;
    const line = { fromId: r.fromGear.nodeId, toId: r.toGear.nodeId, color: patchColor(r.cable.type) };
    pairs.set(routeKey(line), line);
  }
  const routes = pairs.size ? patchRoutes(session, [...pairs.values()]) : new Map<string, RoutePath>();
  const measure = list.measure === 'direct' ? 'direct' : 'route';
  const resolved =
    measure === 'route' && routes.size
      ? resolvePatches(list, gear, runs, inventory, (a, b, type) => {
          const path = routes.get(routeKey({ fromId: a.nodeId, toId: b.nodeId, color: patchColor(type) }));
          return path && path.length > 1 ? routeFeet(path) : null;
        })
      : first;
  const drawn = drawnRunPulls(
    runs.map((r) => ({ ...r, type: RUN_TYPE[classifyCable(r.name)] })),
    list.cables,
    inventory,
  );
  return {
    cables: list.cables,
    devices: list.devices ?? [],
    rows: resolved.map((r) => {
      const path =
        r.fromGear && r.toGear
          ? routes.get(routeKey({ fromId: r.fromGear.nodeId, toId: r.toGear.nodeId, color: patchColor(r.cable.type) }))
          : undefined;
      return {
        id: r.cable.id,
        fromId: r.fromGear?.nodeId ?? null,
        toId: r.toGear?.nodeId ?? null,
        fromKey: r.fromGear?.key ?? null,
        toKey: r.toGear?.key ?? null,
        needFt: r.needFt,
        source: r.source,
        stockFt: r.stockFt,
        pullName: r.pullName,
        guessed: r.guessed,
        route: path ? path.flatMap((p) => [p.x, p.y]) : null,
      };
    }),
    pull: cablePullLines(resolved, drawn),
    planItems: gear.map((g) => ({ id: g.nodeId, key: g.key, name: g.name })),
    planNames: [...new Set(gear.map((g) => g.name))].sort((a, b) => a.localeCompare(b)),
    runs: drawn.map((r) => ({
      key: r.key,
      id: r.nodeId,
      name: r.name,
      lengthFt: r.lengthFt,
      type: r.type,
      stockFt: r.stockFt,
      pullName: r.pullName,
      linked: r.linked,
    })),
    measure,
  };
}

/** Replaces the plan's patch list (the caller runs this inside applyEdit, sidecar only). */
export function setPatchList(session: Session, value: unknown, units: UnitSystem): ModelEdit & { list?: PatchList } {
  // Edits that leave measure out keep the plan's choice.
  const keep = state.companion?.patches?.measure;
  const given = value && typeof value === 'object' && 'measure' in value;
  const next = parsePatchList(given || !keep ? value : { ...(value as object), measure: keep });
  if (!state.companion) {
    if (!next) return { ok: true, list: { cables: [] } };
    state.companion = createCompanion(session.loaded.document, units);
  }
  if (next) state.companion.patches = next;
  else delete state.companion.patches;
  return { ok: true, list: next ?? { cables: [] } };
}

/** Cable lines for the pull sheet, as pseudo-placements allocate() can count. */
export function patchPullItems(session: Session, inventory: StockItem[]): Array<{ name: string; estimated: boolean }> {
  if (!planCableCount(session)) return [];
  const out: Array<{ name: string; estimated: boolean }> = [];
  for (const line of planPatchReport(session, inventory).pull) {
    for (let i = 0; i < line.count; i++) out.push({ name: line.name, estimated: i < line.estimated || line.stockFt == null });
  }
  return out;
}

/* ── Floors (multi-level plans) ──────────────────────────────────────────── */

export function planCeiling(session: Session): number {
  const room = resolvePlanRoom(session.loaded.document).room;
  return room.ceilingHeight && room.ceilingHeight > 0 ? room.ceilingHeight : 0;
}

/** The plan's floors as entered (first = the floor unassigned items stand on). */
export function planFloors(): Floor[] {
  return state.companion?.floors ?? [];
}

/** The floor being edited, when the plan has more than one. */
export function activeFloorId(): string | null {
  const floors = planFloors();
  if (floors.length < 2) return null;
  const id = state.activeFloor;
  return id && floors.some((f) => f.id === id) ? id : mainFloor(floors)!.id;
}

/** Floors, the active one, and which floor every placed item is on. */
export function floorsInfo(session: Session): FloorsInfo {
  const floors = planFloors();
  if (floors.length < 2) return { floors: floorsByHeight(floors), active: null, items: [] };
  const main = mainFloor(floors)!.id;
  const known = new Set(floors.map((f) => f.id));
  const byKey = new Map<string, InstanceOverride>();
  for (const o of state.companion?.overrides ?? []) if (o.floor || o.toFloor || o.link) byKey.set(o.key, o);
  const items: FloorItem[] = [];
  for (const item of floorShapes(session.loaded.document)) {
    const o = byKey.get(item.key);
    const floor = o?.floor && known.has(o.floor) ? o.floor : main;
    const row: FloorItem = { id: item.nodeId, floor };
    if (o?.toFloor && known.has(o.toFloor) && o.toFloor !== floor) {
      row.toFloor = o.toFloor;
      row.link = o.link ?? 'stair';
      // Stairs climb along their own +x: the drawn arrow (elevators: the door is
      // on their −y). Room Viewer stores the turn with the opposite sign (see rotateNode).
      row.climb = (-(item.rotation ?? 0) * Math.PI) / 180;
    }
    items.push(row);
  }
  return { floors: floorsByHeight(floors), active: activeFloorId(), items };
}

/**
 * Which floors each item stands on (stairs and elevators: every floor they
 * reach), and how high its floor is. Null on a one-floor plan. Clash checks use
 * this so a balcony table never collides with the chairs below it.
 */
export function floorMembership(session: Session): { floors: Map<number, Set<string>>; base: Map<number, number>; active: string | null } | null {
  const info = floorsInfo(session);
  if (info.floors.length < 2) return null;
  const floors = new Map<number, Set<string>>();
  for (const it of info.items) floors.set(it.id, itemFloors(it, info.floors));
  return { floors, base: floorBases(info), active: info.active };
}

/** How high each item stands above the ground floor, its floor and its own height together. */
export function itemLevels(session: Session): Map<number, number> {
  const levels = new Map(floorMembership(session)?.base ?? []);
  for (const row of elevationOverrides(session)) levels.set(row.id, (levels.get(row.id) ?? 0) + row.elevation);
  return levels;
}

function mergeOverride(key: string, patch: Partial<InstanceOverride>): void {
  const companion = state.companion!;
  const prior = companion.overrides.find((o) => o.key === key);
  const rest = companion.overrides.filter((o) => o.key !== key);
  const merged: InstanceOverride = { ...(prior ?? {}), ...patch, key };
  for (const k of Object.keys(merged) as Array<keyof InstanceOverride>) if (merged[k] == null) delete merged[k];
  if (Object.keys(merged).some((k) => k !== 'key')) rest.push(merged);
  companion.overrides = rest;
}

/** Renames an item, keeping the look and the height it had unless the new name says another (keep-look.ts). */
export function renameItem(session: Session, node: RVNode, text: string, units: UnitSystem): EditResult {
  const was = placedItems(session.loaded.document).find((item) => item.nodeId === node.id);
  const doc = session.loaded.document;
  if (!was) return renameNode(doc, node, text);
  const before = state.companion?.overrides.find((o) => o.key === was.key)?.looksLike;
  const looksLike = lookKept(before ?? was.name, text, namedHeights) ?? undefined;
  if (looksLike === before) return renameNode(doc, node, text);
  if (!state.companion) state.companion = createCompanion(doc, units);
  mergeOverride(was.key, { looksLike });
  // Noted after the look is on it, so it moves to the new name's key with everything else saved for the item.
  const keys = noteKeys(session);
  const result = renameNode(doc, node, text);
  if (keys) rekeyOverrides(session, keys);
  return result;
}

/** New items of a renamed library item look as it did. */
export function giveLooks(session: Session, before: ReadonlySet<number>, looksOf: (name: string) => string | undefined, units: UnitSystem): boolean {
  let given = false;
  for (const item of placedItems(session.loaded.document)) {
    if (before.has(item.nodeId)) continue;
    const looksLike = looksOf(item.name);
    if (!looksLike) continue;
    if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
    if (state.companion.overrides.some((o) => o.key === item.key && o.looksLike)) continue;
    mergeOverride(item.key, { looksLike });
    given = true;
  }
  return given;
}

/** Renamed items and the name each is still drawn as, by item id. */
export function itemLooks(session: Session): Record<number, string> | undefined {
  const byKey = new Map((state.companion?.overrides ?? []).flatMap((o) => (o.looksLike ? [[o.key, o.looksLike] as const] : [])));
  if (!byKey.size) return undefined;
  return Object.fromEntries(placedItems(session.loaded.document).flatMap((item) => (byKey.has(item.key) ? [[item.nodeId, byKey.get(item.key)!]] : [])));
}

/** Switches the floor being edited. Not an undo step: it is a view choice. */
export function setActiveFloor(key: unknown): ModelEdit & { active?: string } {
  const floor = findFloor(planFloors(), key);
  if (!floor) return { ok: false, reason: 'No such floor. Add a floor first.' };
  state.activeFloor = floor.id;
  return { ok: true, active: floor.id, note: `Editing ${floor.name}` };
}

export interface FloorEdit {
  op: 'add' | 'update' | 'remove';
  /** update / remove: id, name or number. */
  floor?: string | number;
  name?: string;
  /** Above the ground floor, plan units. */
  elevation?: number;
  /** Floor to ceiling, plan units; 0 clears it. */
  height?: number;
  /** Part of the room it covers; null makes it the whole room. */
  area?: unknown;
  /** remove: delete what stands on the floor too, instead of moving it to the main floor. */
  withItems?: boolean;
}

/**
 * Adds, changes or removes a floor (run inside applyEdit, sidecar only).
 * The first floor added to a plain plan also makes "Floor 1" for what is
 * already drawn, so a plan goes from one floor to two in one step.
 */
export function editFloors(session: Session, edit: FloorEdit, units: UnitSystem): ModelEdit & { floor?: Floor } {
  const doc = session.loaded.document;
  if (!state.companion) state.companion = createCompanion(doc, units);
  const companion = state.companion;
  const floors = [...(companion.floors ?? [])];
  if (edit.op === 'add') {
    if (!floors.length) floors.push({ id: 'floor-1', name: 'Floor 1', elevation: 0 });
    if (floors.length >= 20) return { ok: false, reason: 'A plan can have 20 floors at most.' };
    const elevation = Number.isFinite(edit.elevation) ? Number(edit.elevation) : nextFloorElevation(floors, planCeiling(session));
    const floor: Floor = { id: newFloorId(floors), name: edit.name?.trim().slice(0, 60) || nextFloorName(floors), elevation };
    if (edit.height && edit.height > 0) floor.height = edit.height;
    const area = parseFloorArea(edit.area);
    if (area) floor.area = area;
    const level = sameLevel(floor, floors);
    if (level) return { ok: false, reason: level };
    floors.push(floor);
    companion.floors = floors;
    state.activeFloor = floor.id;
    return { ok: true, floor, note: `Added ${floor.name} at ${units === 'metric' ? formatLength(floor.elevation, units) : feetText(floor.elevation)}` };
  }
  const floor = findFloor(floors, edit.floor);
  if (!floor) return { ok: false, reason: 'No such floor.' };
  const at = floors.findIndex((f) => f.id === floor.id);
  if (edit.op === 'remove') {
    if (floors.length <= 1) return { ok: false, reason: 'A plan keeps at least one floor.' };
    // Stairs and elevators to it lead nowhere now.
    const info = floorsInfo(session);
    const links = info.items.filter((it) => it.link && (it.floor === floor.id || it.toFloor === floor.id));
    const linked = new Set(links.map((it) => it.id));
    const own = edit.withItems ? info.items.filter((it) => it.floor === floor.id && !linked.has(it.id)) : [];
    const gone = [...linked, ...own.map((it) => it.id)];
    if (gone.length) {
      const names = new Set(floorShapes(doc).filter((item) => gone.includes(item.nodeId)).map((item) => item.key));
      removePieces(session, gone);
      const left = new Set(floorShapes(doc).map((item) => item.key));
      companion.overrides = companion.overrides.filter((o) => !names.has(o.key) || left.has(o.key));
    }
    // Items on it are not deleted unless asked: they go to the floor that takes over.
    floors.splice(at, 1);
    // Unassigned items stand on the first floor, so items on the removed
    // floor (and on the new first floor) simply lose their floor.
    const fallback = mainFloor(floors)!.id;
    let moved = 0;
    for (const o of companion.overrides) {
      if (o.floor === floor.id) moved++;
      if (o.floor === floor.id || o.floor === fallback) delete o.floor;
      if (o.toFloor === floor.id) {
        delete o.toFloor;
        delete o.link;
      }
    }
    companion.overrides = companion.overrides.filter((o) => Object.keys(o).some((k) => k !== 'key' && o[k as keyof InstanceOverride] != null));
    // One floor left is a plain plan again.
    if (floors.length === 1 && floors[0]!.elevation === 0 && !floors[0]!.area) {
      delete companion.floors;
      for (const o of companion.overrides) delete o.floor;
    } else companion.floors = floors;
    if (state.activeFloor === floor.id) state.activeFloor = null;
    // The seating of the floor that is gone is loose furniture now. The floor
    // that takes its place as the first keeps its own.
    if (at === 0) {
      delete companion.seating;
      const heir = companion.floorSeating?.[fallback];
      if (heir) companion.seating = heir;
      setSeating(fallback, null);
    } else setSeating(floor.id, null);
    const s1 = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
    return {
      ok: true,
      note: `Removed ${[floor.name, own.length ? `its ${s1(own.length, 'item')}` : '', links.length ? (links.length === 1 ? 'the way up to it' : `${links.length} ways up to it`) : ''].filter(Boolean).join(', ')}${
        moved ? `; ${s1(moved, 'item')} moved to ${mainFloor(floors)?.name ?? 'the floor below'}` : ''
      }`,
    };
  }
  const next: Floor = { ...floor };
  if (typeof edit.name === 'string' && edit.name.trim()) next.name = edit.name.trim().slice(0, 60);
  if (edit.elevation != null && Number.isFinite(Number(edit.elevation))) next.elevation = Number(edit.elevation);
  if (edit.height != null && Number.isFinite(Number(edit.height))) {
    if (Number(edit.height) > 0) next.height = Number(edit.height);
    else delete next.height;
  }
  if (edit.area === null) delete next.area;
  else if (edit.area !== undefined) {
    const area = parseFloorArea(edit.area);
    if (!area) return { ok: false, reason: 'That area is too small. Use at least 1 ft by 1 ft.' };
    next.area = area;
  }
  const level = next.elevation !== floor.elevation || (floor.area && !next.area) ? sameLevel(next, floors) : null;
  if (level) return { ok: false, reason: level };
  floors[at] = next;
  companion.floors = floors;
  const stairs = next.elevation !== floor.elevation ? refitStairs(session, floors, next.id, floor.elevation, units) : 0;
  return { ok: true, floor: next, note: `${next.name} updated${stairs ? `; ${stairs === 1 ? 'its stairs' : `${stairs} stairs`} drawn for the new height` : ''}` };
}

/** Two whole-room floors at one height are one floor: what stands on them would share the same space. */
function sameLevel(floor: Floor, floors: readonly Floor[]): string | null {
  if (floor.area) return null;
  const twin = floors.find((f) => f.id !== floor.id && !f.area && Math.abs(f.elevation - floor.elevation) < 6 * UNITS_PER_INCH);
  return twin ? `${twin.name} is already at that height. Give ${floor.name} another height, or make it cover part of the room.` : null;
}

/** The size in the name this app gives its staircases: "Staircase 4' x 27'6\" (31 steps)". */
const STAIRCASE = /^Staircase (\d+)'(?:(\d+)")? x (\d+)'(?:(\d+)")? \(/;

/** Draws the staircases at a floor again for its new height, where they stand. */
function refitStairs(session: Session, floors: Floor[], id: string, was: number, units: UnitSystem): number {
  const main = mainFloor(floors)!.id;
  const level = (floor: string) => floors.find((f) => f.id === floor)?.elevation ?? 0;
  const before = (floor: string) => (floor === id ? was : level(floor));
  let redrawn = 0;
  for (const item of placedItems(session.loaded.document)) {
    const o = state.companion?.overrides.find((row) => row.key === item.key);
    const size = STAIRCASE.exec(item.name);
    const from = o?.floor ?? main;
    if (!size || o?.link !== 'stair' || !o.toFloor || (from !== id && o.toFloor !== id)) continue;
    const inches = (feet: string, rest?: string) => (Number(feet) * 12 + Number(rest ?? 0)) * UNITS_PER_INCH;
    const run = inches(size[3]!, size[4]);
    // A flight somebody gave a length of its own keeps it.
    const standard = Math.abs(run - stairPlan(before(o.toFloor) - before(from)).run) < UNITS_PER_INCH;
    const drawn = addFloorLink(
      session,
      { kind: 'stair', from, to: o.toFloor, x: item.x, y: item.y, width: inches(size[1]!, size[2]), ...(standard ? {} : { length: run }), rotationDeg: item.rotation },
      units,
    );
    if (!drawn.ok) continue;
    removePieces(session, [item.nodeId]);
    if (!placedItems(session.loaded.document).some((other) => other.key === item.key)) {
      state.companion!.overrides = state.companion!.overrides.filter((row) => row.key !== item.key);
    }
    redrawn++;
  }
  return redrawn;
}

/** Whether a floor edit also changes the drawing (stairs to refit, or that lead nowhere now), not only the floor list. */
export function floorEditDraws(edit: FloorEdit): boolean {
  if (edit.op === 'add') return false;
  if (edit.op === 'update' && edit.elevation == null) return false;
  return edit.withItems === true || (state.companion?.overrides ?? []).some((o) => o.link);
}

/** Puts items on a floor (one undo step). */
/** Says which stage sets items are there for; none means always there. */
export function assignSets(session: Session, change: Map<number, string[]>, units: UnitSystem): ModelEdit {
  const items = placedItems(session.loaded.document).filter((item) => change.has(item.nodeId));
  if (!items.length) return { ok: false, reason: 'None of those are placed items: labels, walls and lines are in every set.' };
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  for (const item of items) {
    const sets = cleanSets(change.get(item.nodeId));
    mergeOverride(item.key, { sets: sets.length ? sets : undefined });
  }
  return { ok: true, note: `${items.length} item${items.length === 1 ? '' : 's'} changed` };
}

/** What the plan draws, less second copies of things that move between sets. */
export function sceneToBring(session: Session): Scene {
  const items = placedItems(session.loaded.document);
  const bring = itemsToBring(items);
  if (bring.length === items.length) return session.scene;
  const spare = new Map<string, number>();
  for (const item of items) spare.set(item.name, (spare.get(item.name) ?? 0) + 1);
  for (const item of bring) spare.set(item.name, spare.get(item.name)! - 1);
  return { ...session.scene, inventory: session.scene.inventory.map((row) => ({ ...row, count: row.count - (spare.get(row.name) ?? 0) })) };
}

export function assignFloor(session: Session, ids: number[], key: unknown, units: UnitSystem): ModelEdit {
  const floors = planFloors();
  const floor = findFloor(floors, key);
  if (!floor) return { ok: false, reason: 'No such floor.' };
  const wanted = new Set(ids);
  const items = floorShapes(session.loaded.document).filter((item) => wanted.has(item.nodeId));
  if (!items.length) return { ok: false, reason: 'Nothing selected can go on a floor. Walls belong to every floor.' };
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  const main = mainFloor(floors)!.id;
  for (const item of items) {
    const prior = state.companion.overrides.find((o) => o.key === item.key);
    // A stair keeps its rise: moving it moves both ends.
    let toFloor = prior?.toFloor;
    if (toFloor && prior?.floor !== floor.id) {
      const from = floors.find((f) => f.id === (prior?.floor ?? main));
      const to = floors.find((f) => f.id === toFloor);
      if (from && to) {
        const want = floor.elevation + (to.elevation - from.elevation);
        toFloor = floorsByHeight(floors).find((f) => f.id !== floor.id && Math.abs(f.elevation - want) < UNITS_PER_INCH)?.id ?? toFloor;
      }
    }
    mergeOverride(item.key, { floor: floor.id === main ? undefined : floor.id, toFloor: toFloor === floor.id ? undefined : toFloor });
  }
  return { ok: true, note: `${items.length === 1 ? items[0]!.name : `${items.length} items`} on ${floor.name}` };
}

/**
 * New items go on the floor being edited. applyEdit passes the ids that
 * existed before the edit; anything new gets the active floor.
 */
export function placedIdsForFloors(session: Session): Set<number> | null {
  const active = activeFloorId();
  if (!active || active === mainFloor(planFloors())?.id) return null;
  return new Set(floorShapes(session.loaded.document).map((item) => item.nodeId));
}

export function tagNewItemsWithFloor(session: Session, before: Set<number>): number {
  const active = activeFloorId();
  if (!active || !state.companion) return 0;
  let tagged = 0;
  for (const item of floorShapes(session.loaded.document)) {
    if (before.has(item.nodeId)) continue;
    const prior = state.companion.overrides.find((o) => o.key === item.key);
    if (prior?.floor || prior?.toFloor) continue;
    mergeOverride(item.key, { floor: active });
    tagged++;
  }
  return tagged;
}

export interface FloorLinkSpec {
  kind: 'stair' | 'elevator';
  /** Bottom and top floor (id, name or number). Defaults: the active floor and the one above it. */
  from?: unknown;
  to?: unknown;
  /** Centre, plan units. */
  x: number;
  y: number;
  /** Stair: width across the treads; elevator: shaft width. Plan units. */
  width?: number;
  /** Elevator: shaft depth. Stair: length of the flight (default from the rise). */
  length?: number;
  /** Plan direction of travel going up (stair) or of the door (elevator), degrees clockwise on screen from +x. */
  rotationDeg?: number;
  /** x and y are only a wish: take the nearest spot that is free on both floors. */
  findRoom?: boolean;
}

/**
 * The free spot for a box nearest to a point, turned as asked or, when only
 * that fits, a quarter round. A full room gives the spot that covers least.
 */
function freeSpot(
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  inside: (p: { x: number; y: number }) => boolean,
  taken: Array<{ x: number; y: number; width: number; depth: number }>,
  size: { width: number; depth: number },
  wish: { x: number; y: number },
): { x: number; y: number; quarter: boolean } {
  const step = 1 * UNITS_PER_FOOT;
  let best: { x: number; y: number; quarter: boolean; cover: number; far: number } | null = null;
  for (const quarter of [false, true]) {
    // Asked-for turn first: a quarter turn is only for a room that has no spot without it.
    if (best?.cover === 0) break;
    const [w, d] = quarter ? [size.depth, size.width] : [size.width, size.depth];
    for (let x = bounds.minX + w / 2; x <= bounds.maxX - w / 2 + 1; x += step) {
      for (let y = bounds.minY + d / 2; y <= bounds.maxY - d / 2 + 1; y += step) {
        const far = Math.hypot(x - wish.x, y - wish.y);
        if (best?.cover === 0 && far >= best.far) continue;
        let cover = 0;
        for (const t of taken) {
          const over = Math.min((t.width + w) / 2 - Math.abs(t.x - x), t.width, w);
          const deep = Math.min((t.depth + d) / 2 - Math.abs(t.y - y), t.depth, d);
          if (over <= 0 || deep <= 0) continue;
          cover += over * deep;
          if (best && cover > best.cover) break;
        }
        if (best && (cover > best.cover || (cover === best.cover && far >= best.far))) continue;
        const edge = 1;
        if (![-1, 0, 1].every((u) => [-1, 0, 1].every((v) => inside({ x: x + u * (w / 2 - edge), y: y + v * (d / 2 - edge) })))) continue;
        best = { x, y, quarter, cover, far };
      }
    }
  }
  return best ?? { ...wish, quarter: false };
}

/** Draws a stair or an elevator between two floors and links it to them. */
export function addFloorLink(session: Session, spec: FloorLinkSpec, units: UnitSystem): ModelEdit {
  const doc = session.loaded.document;
  const floors = planFloors();
  if (floors.length < 2) return { ok: false, reason: 'Add a second floor first.' };
  const sorted = floorsByHeight(floors);
  const fromFloor = findFloor(floors, spec.from) ?? floors.find((f) => f.id === activeFloorId()) ?? sorted[0]!;
  const above = sorted.filter((f) => f.elevation > fromFloor.elevation);
  const below = sorted.filter((f) => f.elevation < fromFloor.elevation);
  const toFloor = findFloor(floors, spec.to) ?? above[0] ?? below[below.length - 1];
  if (!toFloor || toFloor.id === fromFloor.id) return { ok: false, reason: 'Pick two different floors.' };
  // Always store bottom to top.
  const [lo, hi] = fromFloor.elevation <= toFloor.elevation ? [fromFloor, toFloor] : [toFloor, fromFloor];
  const rise = hi.elevation - lo.elevation;
  if (!(spec.x === spec.x && spec.y === spec.y)) return { ok: false, reason: 'Say where it goes.' };
  // The same turn as set_object's rotationDeg, so get_object reads it back unchanged.
  // rotationDeg is clockwise on screen; turnOutline turns in plan terms.
  let turn = clockwiseToPlanRadians(Number(spec.rotationDeg) || 0);
  let outline: Array<Array<{ x: number; y: number }>>;
  let name: string;
  if (spec.kind === 'stair') {
    if (rise < 6 * UNITS_PER_INCH) return { ok: false, reason: `Those floors are less than ${units === 'metric' ? '15 cm' : '6"'} apart. Use a ramp or a step instead.` };
    const plan = stairPlan(rise);
    const width = spec.width && spec.width > 0 ? spec.width : STAIR_WIDTH;
    const run = spec.length && spec.length > 0 ? spec.length : plan.run;
    outline = turnOutline(stairOutline(width, run, plan.steps), turn);
    name = `Staircase ${feetText(width)} x ${feetText(run)} (${plan.steps} steps)`;
  } else {
    const width = spec.width && spec.width > 0 ? spec.width : ELEVATOR_SIZE;
    const depth = spec.length && spec.length > 0 ? spec.length : width;
    outline = turnOutline(elevatorOutline(width, depth), turn);
    name = `Elevator ${feetText(width)} x ${feetText(depth)}`;
  }
  let at = { x: spec.x, y: spec.y };
  const room = spec.findRoom ? resolvePlanRoom(doc).room : null;
  const bounds = room && roomBounds(room);
  if (room && bounds) {
    const xs = outline.flat().map((p) => p.x);
    const ys = outline.flat().map((p) => p.y);
    const size = { width: Math.max(...xs) - Math.min(...xs), depth: Math.max(...ys) - Math.min(...ys) };
    const membership = floorMembership(session);
    const taken = placedItems(doc).filter((item) => {
      const on = membership?.floors.get(item.nodeId);
      return !on || on.has(lo.id) || on.has(hi.id);
    });
    // It has to come out on the upper floor, which can be a balcony over part of the room.
    const reach = [lo.area, hi.area].reduce(
      (box, a) => (a ? { minX: Math.max(box.minX, a.x), minY: Math.max(box.minY, a.y), maxX: Math.min(box.maxX, a.x + a.width), maxY: Math.min(box.maxY, a.y + a.height) } : box),
      bounds,
    );
    const fits = (b: typeof bounds) => Math.min(b.maxX - b.minX, b.maxY - b.minY) >= Math.min(size.width, size.depth) && Math.max(b.maxX - b.minX, b.maxY - b.minY) >= Math.max(size.width, size.depth);
    const spot = freeSpot(fits(reach) ? reach : bounds, (p) => containsPoint(room, p), taken, size, at);
    at = spot;
    if (spot.quarter) {
      outline = turnOutline(outline, Math.PI / 2);
      turn += Math.PI / 2;
    }
  }
  const shape = createShape(doc, { name, x: at.x, y: at.y, outline, angle: -turn });
  if (!shape.ok || !shape.node) return { ok: false, reason: shape.reason };
  const host = planBody(doc);
  const added = host ? appendChild(doc, host, shape.node) : addRoot(doc, shape.node);
  if (!added.ok) return { ok: false, reason: added.reason };
  if (!state.companion) state.companion = createCompanion(doc, units);
  const item = placedItems(doc).find((p) => p.nodeId === shape.node!.id);
  if (item) {
    mergeOverride(item.key, {
      floor: lo.id === mainFloor(floors)!.id ? undefined : lo.id,
      toFloor: hi.id,
      link: spec.kind,
    });
  }
  return {
    ok: true,
    created: [shape.node.id],
    note: `${spec.kind === 'stair' ? 'Stairs' : 'Elevator'} from ${lo.name} to ${hi.name} (${units === 'metric' ? formatLength(rise, units) : feetText(rise)})`,
  };
}

/** Joins an item that is already drawn (a stair symbol, a lift) to two floors, or unlinks it with to = null. */
export function linkFloors(session: Session, id: number, kind: 'stair' | 'elevator', from: unknown, to: unknown, units: UnitSystem): ModelEdit {
  const floors = planFloors();
  const item = placedItems(session.loaded.document).find((p) => p.nodeId === id);
  if (!item) return { ok: false, reason: 'Select one stair or elevator.' };
  if (!state.companion) state.companion = createCompanion(session.loaded.document, units);
  if (to === null) {
    mergeOverride(item.key, { toFloor: undefined, link: undefined });
    return { ok: true, note: `${item.name} no longer joins floors` };
  }
  const a = findFloor(floors, from);
  const b = findFloor(floors, to);
  if (!a || !b || a.id === b.id) return { ok: false, reason: 'Pick two different floors.' };
  const [lo, hi] = a.elevation <= b.elevation ? [a, b] : [b, a];
  mergeOverride(item.key, { floor: lo.id === mainFloor(floors)!.id ? undefined : lo.id, toFloor: hi.id, link: kind });
  return { ok: true, note: `${item.name} joins ${lo.name} and ${hi.name}` };
}
