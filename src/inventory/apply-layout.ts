/**
 * Full layout-recipe apply — one path for CLI, Electron IPC, and MCP agents.
 *
 * Mutates an open Session through the same edit helpers the UI uses
 * (room / stage / seating / gear / labels). Fails closed on seat totals and
 * exact catalogue names.
 */

import { indexDocument, deleteNode } from '../format/edit.js';
import { placeGear, placeFromLibrary, placeTracedIcon } from '../format/place.js';
import { importSymbol } from '../format/symbol.js';
import { isLibrary } from '../format/library.js';
import { seedChairOutline } from './layout-recipe.js';
import { setPlanIdentity } from '../format/plan-skeleton.js';
import { buildSchedule } from '../format/schedule.js';
import { verifyWritable } from '../format/write.js';
import { UNITS_PER_FOOT, UNITS_PER_INCH, walk, type RVNode } from '../format/rv.js';
import type { Session } from '../main/session.js';
import {
  addFloorLink,
  addStage,
  builtLedWalls,
  createRectangularRoom,
  currentStageBuild,
  editFloors,
  elevationOverrides,
  floorItemIds,
  floorsInfo,
  placedIdsForFloors,
  planFloors,
  setActiveFloor,
  tagNewItemsWithFloor,
  floorSeating,
  kitOnPlan,
  placedItems,
  recordKit,
  removePieces,
  noteKeys,
  placeSavedLedWall,
  setElevations,
  rekeyOverrides,
  resolvePlanRoom,
  stagesHere,
  tableLabels,
} from '../main/plan-model.js';
import type { UnitSystem } from '../format/units.js';
import { classify } from './classify.js';
import { containsPoint, deriveRoom, roomArea, roomBounds, type RoomModel } from '../format/room.js';
import type { Inventory } from './model.js';
import {
  applyLayoutRecipeAnnotations,
  applyLayoutRecipeGear,
  applyLayoutRecipeSeating,
  isLayoutRecipe,
  layoutRecipeFitsRoom,
  moveLayoutRecipe,
  scaleLayoutRecipeToRoom,
  stageRequestFromRecipe,
  validateLayoutRecipe,
  type LayoutRecipe,
  type LayoutRecipeApplyResult,
  type LayoutRecipeFloor,
  type LayoutRecipeGear,
} from './layout-recipe.js';
import { exportLayoutRecipe, type GearExtras } from './export-layout-recipe.js';

export interface ApplyFullLayoutOptions {
  /** When the plan already has chairs, refuse unless true — and clear seating first. */
  replaceExistingSeating?: boolean;
  /** Also clear ALL other gear on the plan (LED walls, screens, sound) first. */
  replaceExistingGear?: boolean;
  /** What to call the template when a later one replaces it. */
  name?: string;
  /** Inventory for exact gear/chair name checks. Optional for hermetic stubs. */
  inventory?: Inventory;
  units?: UnitSystem;
  /** Skip writing room when one already exists. Default true. */
  createRoomIfMissing?: boolean;
  /** Replace/recreate rectangular room from recipe even if one exists (CLI rebuild). */
  forceRoom?: boolean;
  /**
   * When the plan already has a room, scale recipe coordinates into that room.
   * Default true. Ignored when forceRoom creates the recipe’s own room size.
   */
  fitToExistingRoom?: boolean;
  /** Apply identity fields from the recipe. Default true. */
  applyIdentity?: boolean;
  includeStage?: boolean;
  includeSeating?: boolean;
  includeGear?: boolean;
  includeAnnotations?: boolean;
}

export interface ApplyFullLayoutResult {
  ok: boolean;
  reason?: string;
  status?: string;
  chairsPlaced: number;
  gearPlaced: number;
  labelsPlaced: number;
  dimensionsPlaced: number;
  stagesPlaced: number;
  created: number[];
  seating?: LayoutRecipeApplyResult['seating'];
  /** Gear the recipe named that is not on the plan. Reported, never fatal. */
  missingGear?: string[];
  /** What the status adds after the counts. */
  notes?: string[];
  /** Ids of the cables the replaced template had put on the patch list. */
  retiredCables?: string[];
}

const CHAIR_NAME_RE = /chair|seat|stool|chiavari/i;
const TABLE_NAME_RE = /table|banquet|cabaret|cocktail|schoolroom|serpentine|high.?top/i;

function shapeCatalogueName(node: RVNode): string {
  return (
    node.labels.find(
      (l) => !/^(Arial|Times|Courier|Helvetica|Tahoma|Verdana|Symbol)/i.test(l),
    ) ?? ''
  );
}

/** Delete RVShape objects whose catalogue name matches. Returns how many were removed. */
export function clearMatchingShapes(
  session: Session,
  match: (name: string) => boolean,
  /** Only these objects: the ones on the floor being edited. */
  within?: Set<number>,
): number {
  let deleted = 0;
  for (let pass = 0; pass < 40; pass++) {
    const index = indexDocument(session.loaded.document);
    const targets: RVNode[] = [];
    for (const node of walk(session.loaded.document)) {
      if (node.cls !== 'RVShape' || (within && !within.has(node.id))) continue;
      if (match(shapeCatalogueName(node))) targets.push(node);
    }
    if (!targets.length) break;
    const depthOf = (node: RVNode): number => {
      let depth = 0;
      let current: RVNode | undefined = node;
      while (current) {
        const parent = index.parentOf.get(current);
        if (!parent) break;
        depth++;
        current = parent;
      }
      return depth;
    };
    targets.sort((a, b) => depthOf(b) - depthOf(a));
    let removedThisPass = 0;
    for (const node of targets) {
      const live = indexDocument(session.loaded.document);
      const current = live.byId.get(node.id);
      if (!current) continue;
      const result = deleteNode(session.loaded.document, live, current);
      if (result.ok) {
        deleted++;
        removedThisPass++;
      }
    }
    if (removedThisPass) session.refresh();
    else break;
  }
  return deleted;
}

export function clearSeatingShapes(session: Session, within?: Set<number>): number {
  return clearMatchingShapes(
    session,
    (name) => CHAIR_NAME_RE.test(name) || TABLE_NAME_RE.test(name),
    within,
  );
}

/** True of a plain rectangular room. */
function fillsItsBox(room: RoomModel): boolean {
  const box = roomBounds(room);
  return !!box && !room.holes.length && roomArea(room) > 0.99 * (box.maxX - box.minX) * (box.maxY - box.minY);
}

/** How far a chair can stand from the table it belongs to. */
const AT_TABLE = 2 * UNITS_PER_FOOT;

/**
 * Takes out the seats a template would put through a wall or onto a stage. A
 * table that has to go takes its chairs along: half a table is no table.
 */
function trimSeating(
  session: Session,
  created: number[],
  room: RoomModel | null,
  blocked: Array<{ x: number; y: number; width: number; depth: number }>,
): { chairs: number; tables: number } {
  const mine = new Set(created);
  const items = placedItems(session.loaded.document).filter((item) => mine.has(item.nodeId));
  type Item = (typeof items)[number];
  const slack = 2 * UNITS_PER_INCH;
  const isTable = (name: string) => !CHAIR_NAME_RE.test(name);
  const bad = (item: Item) => {
    // The box round an angled chair is bigger than the chair.
    const angled = !isTable(item.name) && item.rotation % 90 !== 0;
    const w = angled ? item.width / 3 : item.width / 2 - slack;
    const d = angled ? item.depth / 3 : item.depth / 2 - slack;
    if (blocked.some((b) => Math.abs(b.x - item.x) < b.width / 2 + w && Math.abs(b.y - item.y) < b.depth / 2 + d)) return true;
    if (!room) return false;
    // The corners and the middle of each side, so a wall corner poking in counts too.
    for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) if (!containsPoint(room, { x: item.x + u * w, y: item.y + v * d })) return true;
    return false;
  };
  const tables = items.filter((item) => isTable(item.name));
  const chairs = items.filter((item) => !isTable(item.name));
  const seats = new Map(
    chairs.map(
      (chair) =>
        [chair, tables.find((t) => Math.abs(t.x - chair.x) < t.width / 2 + AT_TABLE && Math.abs(t.y - chair.y) < t.depth / 2 + AT_TABLE)] as const,
    ),
  );
  const gone = new Set(tables.filter(bad));
  for (const [chair, table] of seats) if (table && bad(chair)) gone.add(table);
  const out = chairs.filter((chair) => {
    const table = seats.get(chair);
    return table ? gone.has(table) : bad(chair);
  });
  if (out.length || gone.size) removePieces(session, [...gone, ...out].map((item) => item.nodeId));
  return { chairs: out.length, tables: gone.size };
}

export function clearGearShapes(session: Session): number {
  return clearMatchingShapes(
    session,
    (name) =>
      Boolean(name) && !CHAIR_NAME_RE.test(name) && !TABLE_NAME_RE.test(name) && !/stage/i.test(name),
  );
}

function gearNamesOnPlan(session: Session): Set<string> {
  const schedule = buildSchedule(session.loaded.document);
  return new Set(schedule.groups.map((g) => g.name));
}

/**
 * Applies a validated layout recipe onto an already-open Session.
 * Caller owns checkpoint/undo policy for IPC; CLI may wrap with its own.
 */
export function applyFullLayoutRecipe(
  session: Session,
  recipe: LayoutRecipe,
  options: ApplyFullLayoutOptions = {},
): ApplyFullLayoutResult {
  if (isLayoutRecipe(recipe) && (recipe.floors?.length ?? 0) > 1) return applyByFloor(session, recipe, options);
  return applyOneFloor(session, recipe, options);
}

type KitIds = { stage: number[]; gear: number[]; note: number[] };

/** The recipe's floors on this plan, main floor first: the ones it has, by name and then by height, or new ones. */
function floorsFor(session: Session, floors: LayoutRecipeFloor[], units: UnitSystem): string[] | string {
  const taken = new Set<string>();
  const out: string[] = [];
  const area = (f: LayoutRecipeFloor) =>
    f.areaFt && {
      x: f.areaFt.xFt * UNITS_PER_FOOT,
      y: f.areaFt.yFt * UNITS_PER_FOOT,
      width: f.areaFt.widthFt * UNITS_PER_FOOT,
      height: f.areaFt.depthFt * UNITS_PER_FOOT,
    };
  const plain = planFloors().length < 2;
  for (const [i, f] of floors.entries()) {
    const elevation = f.elevationFt * UNITS_PER_FOOT;
    const here = planFloors().filter((p) => !taken.has(p.id));
    let hit =
      i === 0
        ? here[0]
        : here.find((p) => p.name.toLowerCase() === f.name.toLowerCase()) ??
          here.find((p) => p !== here[0] && Math.abs(p.elevation - elevation) < UNITS_PER_FOOT / 2);
    if (!hit && i > 0) {
      const added = editFloors(session, { op: 'add', name: f.name, elevation, height: (f.heightFt ?? 0) * UNITS_PER_FOOT, area: area(f) }, units);
      if (!added.ok || !added.floor) return added.reason ?? `could not add ${f.name}`;
      hit = added.floor;
      if (i === 1 && plain) {
        // The plan had one unnamed floor: it is the layout's first one.
        const main = planFloors()[0]!;
        out[0] = main.id;
        taken.add(main.id);
        const first = floors[0]!;
        editFloors(session, { op: 'update', floor: main.id, name: first.name, height: (first.heightFt ?? 0) * UNITS_PER_FOOT, area: area(first) }, units);
      }
    }
    out[i] = hit?.id ?? '';
    if (hit) taken.add(hit.id);
  }
  return out;
}

/** A layout of several floors: each floor's part goes on its own floor, then what joins them. */
function applyByFloor(session: Session, recipe: LayoutRecipe, options: ApplyFullLayoutOptions): ApplyFullLayoutResult {
  const units = options.units ?? 'imperial';
  const none: ApplyFullLayoutResult = { ok: false, chairsPlaced: 0, gearPlaced: 0, labelsPlaced: 0, dimensionsPlaced: 0, stagesPlaced: 0, created: [] };
  const floors = recipe.floors!;
  const on = <T extends { floor?: number }>(rows: T[] | undefined, floor: number) => (rows ?? []).filter((row) => (row.floor ?? 0) === floor);
  const placed: KitIds = { stage: [], gear: [], note: [] };
  const kit = { placed, first: true };
  const total = { ...none, ok: true };
  const notes: string[] = [];
  let ids: string[] = [];
  for (let i = 0; i < floors.length; i++) {
    if (i === 1) {
      const found = floorsFor(session, floors, units);
      if (typeof found === 'string') return { ...none, reason: found };
      ids = found;
    } else if (i === 0 && planFloors().length > 1) setActiveFloor(planFloors()[0]!.id);
    if (i > 0) setActiveFloor(ids[i]!);
    const seating = on(recipe.seating, i);
    const part: LayoutRecipe = {
      ...recipe,
      floors: undefined,
      links: undefined,
      stage: on(recipe.stage, i),
      seating,
      gear: on(recipe.gear, i),
      labels: i === 0 ? recipe.labels : [],
      dimensions: i === 0 ? recipe.dimensions : [],
      expectations: { chairs: seating.reduce((n, block) => n + block.expectCount, 0) },
    };
    const before = placedIdsForFloors(session);
    const keyed = noteKeys(session);
    const reply = applyOneFloor(session, part, { ...options, forceRoom: i === 0 && options.forceRoom }, kit);
    if (!reply.ok) return reply;
    // A chair set where another floor has one can take its key.
    if (keyed) rekeyOverrides(session, keyed);
    if (before) tagNewItemsWithFloor(session, before);
    kit.first = false;
    total.chairsPlaced += reply.chairsPlaced;
    total.gearPlaced += reply.gearPlaced;
    total.labelsPlaced += reply.labelsPlaced;
    total.dimensionsPlaced += reply.dimensionsPlaced;
    total.stagesPlaced += reply.stagesPlaced;
    total.created.push(...reply.created);
    total.missingGear = [...(total.missingGear ?? []), ...(reply.missingGear ?? [])];
    if (i === 0) total.retiredCables = reply.retiredCables;
    notes.push(...(reply.notes ?? []));
  }
  if (options.includeGear !== false) {
    for (const link of fitRecipe(session, recipe, options).working.links ?? []) {
      const x = link.xFt * UNITS_PER_FOOT;
      const y = link.yFt * UNITS_PER_FOOT;
      if (linkAt(session, link.kind, x, y)) continue;
      const drawn = addFloorLink(
        session,
        {
          kind: link.kind,
          from: ids[link.from],
          to: ids[link.to],
          x,
          y,
          width: link.widthFt ? link.widthFt * UNITS_PER_FOOT : undefined,
          length: link.lengthFt ? link.lengthFt * UNITS_PER_FOOT : undefined,
          rotationDeg: link.turnDeg,
        },
        units,
      );
      if (!drawn.ok) continue;
      placed.gear.push(...(drawn.created ?? []));
      total.gearPlaced++;
      session.refresh();
    }
  }
  // Shown from the main floor, so nothing the caller adds next lands upstairs.
  if (planFloors()[0]) setActiveFloor(planFloors()[0]!.id);
  recordKit(session, options.name ?? recipe.identity?.event ?? 'Template', placed, []);
  if (!total.missingGear?.length) total.missingGear = undefined;
  total.status = [
    `Layout added on ${floors.length} floors: ${[
      options.includeSeating !== false ? count(total.chairsPlaced, 'chair') : '',
      options.includeGear !== false ? `${count(total.gearPlaced, 'piece')} of gear` : '',
      total.stagesPlaced ? count(total.stagesPlaced, 'stage') : '',
    ].filter(Boolean).join(', ')}.`,
    ...new Set(notes),
  ].join(' ');
  return total;
}

const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

/** A staircase or elevator that already stands at a spot. */
function linkAt(session: Session, kind: 'stair' | 'elevator', x: number, y: number): boolean {
  const name = kind === 'stair' ? /^Staircase /i : /^Elevator /i;
  return placedItems(session.loaded.document).some((item) => name.test(item.name) && Math.hypot(item.x - x, item.y - y) < UNITS_PER_FOOT);
}

/** The open plan as a layout: on a plan with floors, every piece remembers its own. */
export function layoutOfPlan(session: Session): LayoutRecipe {
  const doc = session.loaded.document;
  const items = placedItems(doc);
  const build = currentStageBuild();
  const floors = planFloors();
  const extras = gearExtras(session, items);
  if (floors.length < 2) return exportLayoutRecipe(doc, items, build, extras);
  const at = new Map(floorsInfo(session).items.map((item) => [item.id, item]));
  const link = (item: { nodeId: number; name: string }) => {
    const row = at.get(item.nodeId);
    return row?.link && row.toFloor && /^(Staircase|Elevator) /.test(item.name) ? row : null;
  };
  const place = (id: string) => Math.max(0, floors.findIndex((f) => f.id === id));
  const parts = floors.map((f) => exportLayoutRecipe(doc, items.filter((item) => !link(item) && (at.get(item.nodeId)?.floor ?? floors[0]!.id) === f.id), build, extras));
  const main = parts[0]!;
  const chairs = parts.reduce((n, part) => n + part.expectations.chairs, 0);
  const bounds = roomBounds(deriveRoom(doc).room);
  const mid = bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : { x: 0, y: 0 };
  const feet = (n: number) => Math.round((n / UNITS_PER_FOOT) * 1000) / 1000;
  const tag = <T extends object>(rows: T[] | undefined, floor: number) => (rows ?? []).map((row) => (floor ? { ...row, floor } : row));
  return {
    ...main,
    setup: [...parts].sort((a, b) => b.expectations.chairs - a.expectations.chairs)[0]!.setup,
    identity: { ...main.identity, capacityGuests: chairs || undefined },
    floors: floors.map((f) => ({
      name: f.name,
      elevationFt: feet(f.elevation),
      ...(f.height ? { heightFt: feet(f.height) } : {}),
      ...(f.area ? { areaFt: { xFt: feet(f.area.x), yFt: feet(f.area.y), widthFt: feet(f.area.width), depthFt: feet(f.area.height) } } : {}),
    })),
    links: items.flatMap((item) => {
      const row = link(item);
      if (!row) return [];
      const size = /(\d+)'(?:(\d+)")? x (\d+)'(?:(\d+)")?/.exec(item.name);
      const ft = (a?: string, b?: string) => Number(a ?? 0) + Number(b ?? 0) / 12;
      return [{
        kind: row.link!,
        from: place(row.floor),
        to: place(row.toFloor!),
        xFt: feet(item.x - mid.x),
        yFt: feet(item.y - mid.y),
        ...(size ? { widthFt: ft(size[1], size[2]), lengthFt: ft(size[3], size[4]) } : {}),
        ...(item.rotation ? { turnDeg: item.rotation } : {}),
      }];
    }),
    stage: parts.flatMap((part, i) => tag(part.stage, i)),
    seating: parts.flatMap((part, i) => tag(part.seating, i)),
    gear: parts.flatMap((part, i) => tag(part.gear, i)).slice(0, 2000),
    expectations: { chairs },
  };
}

/** The panels of the LED walls built here, and the heights set by hand, for a layout to keep. */
function gearExtras(session: Session, items: ReturnType<typeof placedItems>): Map<number, GearExtras> {
  const out = new Map<number, GearExtras>();
  const heights = new Map(elevationOverrides(session).map((row) => [row.id, row.elevation]));
  const walls = new Map(builtLedWalls(session).map((wall) => [wall.nodeId, wall]));
  for (const item of items) {
    const wall = walls.get(item.nodeId);
    const height = heights.get(item.nodeId);
    if (!wall && height == null) continue;
    out.set(item.nodeId, {
      ...(wall
        ? { led: { panel: wall.panel, columns: wall.columns, rows: wall.rows, ...(wall.curveDeg ? { curveDeg: wall.curveDeg } : {}), ...(wall.rotationDeg ? { rotationDeg: wall.rotationDeg } : {}) } }
        : {}),
      ...(height != null ? { elevationFt: Math.round((height / UNITS_PER_FOOT) * 1000) / 1000 } : {}),
    });
  }
  return out;
}

/** The layout less what belongs to the room it was drawn in: its doors, and the names written on or outside its walls. */
function withoutRoom(recipe: LayoutRecipe, widthFt: number, depthFt: number): LayoutRecipe {
  const inside = (at: { xFt: number; yFt: number }) => Math.abs(at.xFt) < widthFt / 2 - 1 && Math.abs(at.yFt) < depthFt / 2 - 1;
  return {
    ...recipe,
    ...(recipe.gear ? { gear: recipe.gear.filter((item) => classify(item.name).category !== 'door') } : {}),
    ...(recipe.labels ? { labels: recipe.labels.filter(inside) } : {}),
  };
}

/** The recipe sized and moved to the room it goes in. */
function fitRecipe(session: Session, recipe: LayoutRecipe, options: ApplyFullLayoutOptions): { working: LayoutRecipe; fitted: boolean } {
  let working = recipe;
  let fitted = false;
  if (options.fitToExistingRoom === false || !recipe.room) return { working, fitted };
  const derived = deriveRoom(session.loaded.document);
  const bounds = derived.source === 'none' ? null : roomBounds(derived.room);
  if (!bounds) return { working, fitted };
  const widthFt = (bounds.maxX - bounds.minX) / UNITS_PER_FOOT;
  const depthFt = (bounds.maxY - bounds.minY) / UNITS_PER_FOOT;
  if (!layoutRecipeFitsRoom(recipe, widthFt, depthFt)) {
    working = withoutRoom(scaleLayoutRecipeToRoom(recipe, widthFt, depthFt), widthFt, depthFt);
    fitted = true;
  }
  // A recipe is measured from the middle of its room; this room may be
  // drawn anywhere on the sheet.
  working = moveLayoutRecipe(working, (bounds.minX + bounds.maxX) / 2 / UNITS_PER_FOOT, (bounds.minY + bounds.maxY) / 2 / UNITS_PER_FOOT);
  return { working, fitted };
}

/**
 * The recipe's gear less what already stands there: a layout put back on the
 * plan it was saved from, or on one that kept its own LED walls, does not
 * bring a second copy of each.
 */
function notHereYet(session: Session, recipe: LayoutRecipe): { gear: LayoutRecipeGear[]; already: number } {
  const here = floorItemIds(session);
  const standing = placedItems(session.loaded.document)
    .filter((item) => !here || here.has(item.nodeId))
    .map((item) => ({ name: item.name.trim().toLowerCase(), x: item.x / UNITS_PER_FOOT, y: item.y / UNITS_PER_FOOT }));
  const gear = (recipe.gear ?? []).filter((spot) => {
    const name = spot.name.trim().toLowerCase();
    const hit = standing.findIndex((item) => item.name === name && Math.abs(item.x - spot.xFt) < 0.5 && Math.abs(item.y - spot.yFt) < 0.5);
    if (hit >= 0) standing.splice(hit, 1);
    return hit < 0;
  });
  return { gear, already: (recipe.gear?.length ?? 0) - gear.length };
}

function applyOneFloor(
  session: Session,
  recipe: LayoutRecipe,
  options: ApplyFullLayoutOptions,
  /** One of several floors of a layout: what it places is recorded with the rest. */
  kit?: { placed: KitIds; first: boolean },
): ApplyFullLayoutResult {
  const empty: ApplyFullLayoutResult = {
    ok: false,
    chairsPlaced: 0,
    gearPlaced: 0,
    labelsPlaced: 0,
    dimensionsPlaced: 0,
    stagesPlaced: 0,
    created: [],
  };

  if (!isLayoutRecipe(recipe)) {
    return { ...empty, reason: 'not a groundplan-layout-recipe v1' };
  }

  const validated = validateLayoutRecipe(recipe, options.inventory);
  if (!validated.ok) {
    return { ...empty, reason: validated.reason };
  }

  const oldSeating = floorSeating(session);
  const names = new Map(placedItems(session.loaded.document).map((item) => [item.nodeId, item.name]));
  const existingChairs = options.includeSeating === false ? 0 : oldSeating.filter((id) => CHAIR_NAME_RE.test(names.get(id) ?? '')).length;
  if (options.includeSeating !== false && oldSeating.length && !options.replaceExistingSeating) {
    const has = existingChairs
      ? `${existingChairs.toLocaleString()} chairs`
      : `a layout of ${oldSeating.length.toLocaleString()} table${oldSeating.length === 1 ? '' : 's'}`;
    // Said in the user's terms, not the caller's. The old wording — "Pass
    // replaceExistingSeating to rebuild seating" — reached a real toast on a
    // freshly created plan and told the person at the keyboard to change an
    // argument they have never heard of.
    return {
      ...empty,
      reason: `This plan already has ${has}. Clear the seating first, or choose Replace seating.`,
    };
  }

  const created: number[] = [];
  const units = options.units ?? 'imperial';
  let stagesPlaced = 0;

  if (options.applyIdentity !== false && recipe.identity) {
    const patch: Partial<{ date: string; venue: string; event: string }> = {};
    if (recipe.identity.date) patch.date = recipe.identity.date;
    if (recipe.identity.venue) patch.venue = recipe.identity.venue;
    if (recipe.identity.event) patch.event = recipe.identity.event;
    if (Object.keys(patch).length) {
      const id = setPlanIdentity(session.loaded.document, patch);
      if (!id.ok) return { ...empty, reason: id.reason ?? 'could not set show identity' };
      session.refresh();
    }
  }

  const hasRoom = deriveRoom(session.loaded.document).source !== 'none';
  let working: LayoutRecipe = recipe;
  let fittedToRoom = false;

  if (recipe.room && (options.forceRoom || (!hasRoom && options.createRoomIfMissing !== false))) {
    const width = recipe.room.widthFt * UNITS_PER_FOOT;
    const depth = recipe.room.depthFt * UNITS_PER_FOOT;
    const room = createRectangularRoom(session, width, depth, units);
    if (!room.ok) return { ...empty, reason: room.reason ?? 'could not create room' };
    if (room.created) created.push(...room.created);
    session.refresh();
  } else if (!hasRoom && recipe.room) {
    return { ...empty, reason: 'plan has no room. Draw or create one before applying this kit' };
  } else if (hasRoom && !options.forceRoom) {
    ({ working, fitted: fittedToRoom } = fitRecipe(session, recipe, options));
  }

  const includeStage = options.includeStage !== false;
  const includeSeating = options.includeSeating !== false;
  const includeGear = options.includeGear !== false;
  const includeAnnotations = options.includeAnnotations !== false;
  const placed: KitIds = kit?.placed ?? { stage: [], gear: [], note: [] };

  // The template this one takes over from goes with everything it brought.
  // What the user added, moved or renamed is theirs and stays.
  const last = kit && !kit.first ? null : kitOnPlan(session);
  if (last) {
    removePieces(session, [
      ...(includeStage ? last.ids.stage : []),
      ...(includeGear ? last.ids.gear : []),
      ...(includeAnnotations ? last.ids.note : []),
    ]);
    if (!includeStage) placed.stage.push(...last.ids.stage);
    if (!includeGear) placed.gear.push(...last.ids.gear);
    if (!includeAnnotations) placed.note.push(...last.ids.note);
  }
  if (options.replaceExistingSeating && includeSeating) {
    // The numbers standing on the old tables go with them.
    const doc = session.loaded.document;
    removePieces(session, [...oldSeating, ...tableLabels(doc, placedItems(doc), new Set(oldSeating))]);
  }
  if (options.replaceExistingGear && includeGear) clearGearShapes(session);

  const kept = stagesHere(session);
  const keepsStage = kept.length > 0 && (working.stage?.length ?? 0) > 0;

  if (includeStage && !keepsStage) {
    for (const [i, stage] of (working.stage ?? []).entries()) {
      const req = stageRequestFromRecipe(stage);
      const built = addStage(session, req.x, req.y, req.width, req.depth, req.height, {
        back: req.back,
        stairs: req.stairs,
        levels: req.levels,
        ramps: req.ramps,
        rails: req.rails,
      });
      if (!built.ok) {
        return { ...empty, reason: `stage ${i + 1}: ${built.reason}`, created };
      }
      if (built.created) {
        created.push(...built.created);
        placed.stage.push(...built.created);
      }
      stagesPlaced++;
      session.refresh();
    }
  }

  let seated: LayoutRecipeApplyResult = {
    ok: true,
    chairsPlaced: 0,
    gearPlaced: 0,
    labelsPlaced: 0,
    dimensionsPlaced: 0,
    seating: [],
  };

  let trimmed = { chairs: 0, tables: 0 };
  if (includeSeating && working.seating.length) {
    // Every chair and table is a copy of one seed, so the seed decides what all
    // 2,234 of them look like: the library's own outline when it has one, not a
    // sized box. A table left unseeded came out as a 2 ft square under the
    // name of a 6 ft classroom table.
    const templates = new Map<string, number>();
    const seeds: number[] = [];
    for (const block of working.seating) {
      for (const [name, fallback] of [
        [block.chair, { width: 20.5 * UNITS_PER_INCH, height: 23.23 * UNITS_PER_INCH }],
        [block.table, undefined],
      ] as const) {
        if (!name || templates.has(name)) continue;
        const outline = seedChairOutline(options.inventory, name);
        const park = 500 * UNITS_PER_FOOT;
        const doc = session.loaded.document;
        const seed =
          outline?.kind === 'symbol'
            ? // A shape library's own chair has no name once copied: nothing on the
              // plan could count it, replace it or sit in it.
              isLibrary(outline.source)
              ? placeFromLibrary(doc, outline.source, outline.name, park, park)
              : importSymbol(doc, session.index, outline.source, outline.name, park, park)
            : outline?.kind === 'traced'
              ? placeTracedIcon(doc, session.index, outline.name, park, park, outline.icon)
              : placeGear(doc, session.index, name, park, park, fallback);
        const id = seed.ok ? seed.created?.[0] : undefined;
        if (id == null) continue;
        templates.set(name, id);
        seeds.push(id);
        session.refresh();
      }
    }

    seated = applyLayoutRecipeSeating(
      session.loaded.document,
      indexDocument(session.loaded.document),
      working,
      templates,
    );
    if (!seated.ok) {
      return {
        ...empty,
        reason: seated.reason,
        chairsPlaced: seated.chairsPlaced,
        created,
        seating: seated.seating,
      };
    }
    session.refresh();

    removePieces(session, seeds);
    const room = resolvePlanRoom(session.loaded.document);
    trimmed = trimSeating(
      session,
      seated.seating.flatMap((block) => block.created ?? []),
      // In the plain room it was drawn for, a layout stands as it was drawn.
      room.source === 'none' || (!fittedToRoom && fillsItsBox(room.room)) ? null : room.room,
      keepsStage ? kept.map((item) => ({ x: item.x, y: item.y, width: item.width, depth: item.depth })) : [],
    );
    seated = { ...seated, chairsPlaced: seated.chairsPlaced - trimmed.chairs };
  }

  let gearPlaced = 0;
  let already = 0;
  /** Named by the template, and not in this library. */
  const missingGear: string[] = [];
  if (includeGear) {
    const rest = notHereYet(session, working);
    already = rest.already;
    const walls = rest.gear.filter((g) => g.led);
    working = { ...working, gear: rest.gear.filter((g) => !g.led) };
    const geared = applyLayoutRecipeGear(
      session.loaded.document,
      indexDocument(session.loaded.document),
      working,
      options.inventory,
    );
    if (!geared.ok) {
      return {
        ...empty,
        reason: geared.reason,
        chairsPlaced: seated.chairsPlaced,
        gearPlaced: geared.gearPlaced,
        created,
        seating: seated.seating,
      };
    }
    gearPlaced = geared.gearPlaced;
    placed.gear.push(...geared.created);
    missingGear.push(...geared.missing);
    session.refresh();
    const heights = geared.heights;
    for (const g of walls) {
      const wall = placeSavedLedWall(session, g.xFt * UNITS_PER_FOOT, g.yFt * UNITS_PER_FOOT, g.name, g.led!);
      const id = wall.created?.[0];
      if (!wall.ok || id == null) return { ...empty, reason: wall.reason, chairsPlaced: seated.chairsPlaced, gearPlaced, created, seating: seated.seating };
      gearPlaced++;
      placed.gear.push(id);
      if (g.elevationFt != null) heights.push({ id, elevation: g.elevationFt * UNITS_PER_FOOT });
    }
    // One too high for this room stays where it lands.
    for (const { id, elevation } of heights) setElevations(session, [id], elevation, units);
  }

  let labelsPlaced = 0;
  let dimensionsPlaced = 0;
  if (includeAnnotations) {
    const notes = applyLayoutRecipeAnnotations(
      session.loaded.document,
      indexDocument(session.loaded.document),
      working,
    );
    if (!notes.ok) {
      return {
        ...empty,
        reason: notes.reason,
        chairsPlaced: seated.chairsPlaced,
        gearPlaced,
        created,
        seating: seated.seating,
      };
    }
    labelsPlaced = notes.labelsPlaced ?? 0;
    dimensionsPlaced = notes.dimensionsPlaced ?? 0;
    placed.note.push(...notes.created);
    session.refresh();
  }

  /*
   * Gear the recipe expected to see by name.
   *
   * This USED TO throw the whole apply away. A recipe naming four pieces of
   * gear could place 664 chairs, two stages and every stair unit, and one
   * unrecognised speaker rolled all of it back — the user clicked "Apply
   * complete layout", waited two seconds, and got an empty room and a sentence
   * about a Barco projector.
   *
   * It is a sanity check on the RECIPE, not a correctness gate on the user's
   * plan. Everything that landed is real and wanted; what is missing is worth
   * saying, and worth saying by name, but not worth destroying the rest of the
   * work to say it.
   */
  if (includeGear) {
    const plain = (name: string) => name.toLowerCase().replace(/[′’]/g, "'").replace(/[″”]/g, '"').replace(/\s+/g, ' ').trim();
    const onPlan = [...gearNamesOnPlan(session)].map(plain);
    const seats = new Set(recipe.seating.flatMap((block) => [plain(block.chair), plain(block.table ?? '')]));
    for (const name of recipe.expectations.requireGearNames ?? []) {
      // Seats left out for want of room are said as seats.
      if (missingGear.includes(name) || seats.has(plain(name)) || onPlan.some((n) => n.includes(plain(name)))) continue;
      missingGear.push(name);
    }
  }

  const writable = verifyWritable(session.loaded.document);
  if (!writable.ok) {
    return {
      ...empty,
      reason: writable.reason ?? 'plan is not writable after apply',
      chairsPlaced: seated.chairsPlaced,
      gearPlaced,
      labelsPlaced,
      dimensionsPlaced,
      stagesPlaced,
      created,
      seating: seated.seating,
    };
  }

  if (!kit) recordKit(session, options.name ?? recipe.identity?.event ?? 'Template', placed, []);

  const n = count;
  const parts = [
    includeSeating ? n(seated.chairsPlaced, 'chair') : null,
    includeGear ? n(gearPlaced, 'piece') + ' of gear' : null,
    includeStage && stagesPlaced ? n(stagesPlaced, 'stage') : null,
  ].filter(Boolean);
  const absent = [...new Set(missingGear)];
  const notes = [
    keepsStage && includeStage ? 'Kept your stage.' : '',
    already ? `${n(already, 'piece')} of gear already there.` : '',
    trimmed.chairs ? `${n(trimmed.chairs, 'chair')} left out: no room for ${trimmed.chairs === 1 ? 'it' : 'them'} here.` : '',
    absent.length ? `Not in your library: ${absent.slice(0, 3).join(', ')}${absent.length > 3 ? '…' : ''}.` : '',
  ].filter(Boolean);
  const said = `Layout added${fittedToRoom ? ', fitted to the room' : ''}: ${parts.join(', ')}.`;
  return {
    ok: true,
    missingGear: missingGear.length ? missingGear : undefined,
    status: [said, ...notes].join(' '),
    notes,
    retiredCables: last?.cables,
    chairsPlaced: seated.chairsPlaced,
    gearPlaced,
    labelsPlaced,
    dimensionsPlaced,
    stagesPlaced,
    created,
    seating: seated.seating,
  };
}

/** Headless: create blank file bytes from recipe identity/room, then apply. */
export function recipeBlankPlanArgs(recipe: LayoutRecipe) {
  const F = UNITS_PER_FOOT;
  const roomW = (recipe.room?.widthFt ?? 100) * F;
  const roomD = (recipe.room?.depthFt ?? 60) * F;
  return {
    room: { width: roomW, depth: roomD },
    roomName: recipe.identity?.event ?? recipe.identity?.roomLabel ?? 'Untitled plan',
    identity: {
      event: recipe.identity?.event,
      venue: recipe.identity?.venue,
      date: recipe.identity?.date,
    },
    autoDimensions: 'imperial' as const,
  };
}
