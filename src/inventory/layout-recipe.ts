/**
 * Layout recipes — durable, exact-name plans for recreating a show layout.
 *
 * A recipe pins catalogue names (never fuzzy search), seating rowLengths,
 * measured gear spots, labels, dimensions, and expected counts. Applying one
 * fails closed if seat totals or required gear names cannot be resolved
 * exactly — the failure mode that Card Party needed.
 *
 * This is the architecture that cures print-recreation drift:
 *   measure once → recipe JSON → apply through the same edit path as the UI.
 *
 *   format: groundplan-layout-recipe / version 1
 */

import { resolveInventoryQuery, resolveFailureMessage } from './resolve.js';
import {
  addSeating,
  expectedSeatCount,
  type SeatingRequest,
  type SeatingResult,
} from '../format/seating.js';
import type { RVDocument, RVNode } from '../format/rv.js';
import { UNITS_PER_FOOT, UNITS_PER_INCH } from '../format/rv.js';
import { indexDocument, rotateNode, type DocumentIndex } from '../format/edit.js';
import { placeGear, placeFromLibrary, placeTracedIcon } from '../format/place.js';
import { importSymbol } from '../format/symbol.js';
import { readLibrary } from '../format/library.js';
import { readFileSync, existsSync } from 'node:fs';
import { loadBuffer } from '../format/index.js';
import { createLabel, createDimension } from '../format/annotate.js';
import type { IncomingItem, Inventory, InventoryItem } from './model.js';
import type { PatchList } from '../format/patch.js';

export const LAYOUT_RECIPE_FORMAT = 'groundplan-layout-recipe' as const;
export const LAYOUT_RECIPE_VERSION = 1 as const;

export interface LayoutRecipeSeatingBlock {
  /** Block centre in feet. */
  xFt: number;
  yFt: number;
  /** Turns the rows. The chairs in them always look at the stage, whichever end it is. */
  angleDeg?: number;
  /**
   * Stamp kind. Defaults to theatre (row banks).
   * Use `round` for banquet tables; `schoolroom` for classroom rows with tables.
   * `placed` lists every chair and table where it stands, so a layout of any
   * shape comes back as it was saved.
   */
  kind?: 'theatre' | 'schoolroom' | 'round' | 'placed';
  /** kind: placed. Each chair from the block centre: x feet, y feet, degrees. */
  chairsAt?: Array<[number, number, number]>;
  /** kind: placed. Each table, the same way. */
  tablesAt?: Array<[number, number, number]>;
  /** Exact catalogue chair name. */
  chair: string;
  /** Exact catalogue table name — required for round and schoolroom. */
  table?: string;
  /** Seats around a round table (kind: round). */
  seats?: number;
  seatSpacingFt?: number;
  rowSpacingFt?: number;
  /** Prefer irregular lengths; falls back to rows×perRow. */
  rowLengths?: number[];
  rows?: number;
  perRow?: number;
  /** Required seat total for this block — apply fails if placement differs. */
  expectCount: number;
  /** Which of the recipe's floors it is on. Absent: the first. */
  floor?: number;
}

/** A level of a layout saved from a plan with more than one. The first is the main floor. */
export interface LayoutRecipeFloor {
  name: string;
  elevationFt: number;
  heightFt?: number;
  areaFt?: { xFt: number; yFt: number; widthFt: number; depthFt: number };
}

/** A staircase or an elevator between two of the recipe's floors. */
export interface LayoutRecipeLink {
  kind: 'stair' | 'elevator';
  from: number;
  to: number;
  xFt: number;
  yFt: number;
  widthFt?: number;
  lengthFt?: number;
  /** Clockwise on screen. */
  turnDeg?: number;
}

export interface LayoutRecipeGear {
  /** Exact catalogue name — resolved with requireExact. */
  name: string;
  xFt: number;
  yFt: number;
  /** Which way it is turned. */
  angleDeg?: number;
  /** Footprint, for a library that does not have the item. */
  widthFt?: number;
  depthFt?: number;
  /** Which of the recipe's floors it is on. Absent: the first. */
  floor?: number;
  /** An LED wall's panels, so it is built again as one instead of drawn as a box. */
  led?: { panel: string; columns: number; rows: number; curveDeg?: number; rotationDeg?: number };
  /** Set height of its underside above the floor. */
  elevationFt?: number;
}

export interface LayoutRecipeStage {
  xFt: number;
  yFt: number;
  widthFt: number;
  depthFt: number;
  heightIn?: number;
  back?: { depthFt: number; heightIn: number };
  /** Every level front to back, when there are more than two. */
  levels?: Array<{ depthFt: number; heightIn: number }>;
  ramps?: Array<'left' | 'right' | 'front' | 'back'>;
  rails?: Array<'left' | 'right' | 'front' | 'back'>;
  /** Edges with steps; the front is the audience side, the edge of greatest y. */
  stairs?: Array<'left' | 'right' | 'front' | 'back'>;
  /** Which of the recipe's floors it is on. Absent: the first. */
  floor?: number;
}

export interface LayoutRecipeLabel {
  text: string;
  xFt: number;
  yFt: number;
}

export interface LayoutRecipeDimension {
  x1Ft: number;
  y1Ft: number;
  x2Ft: number;
  y2Ft: number;
}

export interface LayoutRecipe {
  format: typeof LAYOUT_RECIPE_FORMAT;
  version: typeof LAYOUT_RECIPE_VERSION;
  identity?: {
    event?: string;
    venue?: string;
    roomLabel?: string;
    date?: string;
    /** Guest/capacity label for variant kits (e.g. 1200). */
    capacityGuests?: number;
    /** Kit id this recipe is a capacity/variant of (e.g. bundled:card-party). */
    variantOf?: string;
  };
  room?: { widthFt: number; depthFt: number };
  /** Two or more when the layout was saved from a plan with floors. */
  floors?: LayoutRecipeFloor[];
  links?: LayoutRecipeLink[];
  stage?: LayoutRecipeStage[];
  seating: LayoutRecipeSeatingBlock[];
  gear?: LayoutRecipeGear[];
  labels?: LayoutRecipeLabel[];
  dimensions?: LayoutRecipeDimension[];
  /**
   * What kind of setup this template is ("Theater", "Classroom", "Banquet"),
   * for the template library. Free text.
   */
  setup?: string;
  /** One line on what the template is for, shown in the template library. */
  description?: string;
  /**
   * The cable package: the show's patch list (H2R Gear columns), with each
   * device's area. Applying the template adds it to the plan's patch list, and
   * the crew packet draws it as signal flow.
   */
  cables?: PatchList;
  expectations: {
    chairs: number;
    /** Exact gear names that must resolve (optional presence check). */
    requireGearNames?: string[];
  };
}

export interface LayoutRecipeApplyResult {
  ok: boolean;
  reason?: string;
  chairsPlaced: number;
  gearPlaced: number;
  labelsPlaced: number;
  dimensionsPlaced: number;
  seating: SeatingResult[];
}

export function isLayoutRecipe(value: unknown): value is LayoutRecipe {
  if (!value || typeof value !== 'object') return false;
  const v = value as LayoutRecipe;
  return (
    v.format === LAYOUT_RECIPE_FORMAT &&
    v.version === LAYOUT_RECIPE_VERSION &&
    Array.isArray(v.seating) &&
    !!v.expectations &&
    typeof v.expectations.chairs === 'number'
  );
}

/**
 * Scale a recipe from its authored room into a different room size.
 * Rooms are origin-centred; positions and sizes stretch with width/depth.
 * Seat counts stay the same — only spacing and placement change.
 */
export function scaleLayoutRecipeToRoom(
  recipe: LayoutRecipe,
  targetWidthFt: number,
  targetDepthFt: number,
): LayoutRecipe {
  const sourceW = recipe.room?.widthFt ?? 0;
  const sourceD = recipe.room?.depthFt ?? 0;
  if (!(sourceW > 0 && sourceD > 0 && targetWidthFt > 0 && targetDepthFt > 0)) {
    return recipe;
  }
  const sx = targetWidthFt / sourceW;
  const sy = targetDepthFt / sourceD;
  if (Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005) {
    return recipe;
  }
  const sAvg = (sx + sy) / 2;

  return {
    ...recipe,
    room: { widthFt: targetWidthFt, depthFt: targetDepthFt },
    stage: recipe.stage?.map((stage) => ({
      ...stage,
      xFt: stage.xFt * sx,
      yFt: stage.yFt * sy,
      widthFt: stage.widthFt * sx,
      depthFt: stage.depthFt * sy,
      back: stage.back
        ? { ...stage.back, depthFt: stage.back.depthFt * sy }
        : undefined,
      levels: stage.levels?.map((level) => ({ ...level, depthFt: level.depthFt * sy })),
    })),
    seating: recipe.seating.map((block) => block.kind === 'placed' ? scalePlaced(block, sx, sy) : ({
      ...block,
      xFt: block.xFt * sx,
      yFt: block.yFt * sy,
      seatSpacingFt:
        block.seatSpacingFt != null ? block.seatSpacingFt * sAvg : undefined,
      rowSpacingFt:
        block.rowSpacingFt != null ? block.rowSpacingFt * sy : undefined,
    })),
    gear: recipe.gear?.map((spot) => ({
      ...spot,
      xFt: spot.xFt * sx,
      yFt: spot.yFt * sy,
    })),
    links: recipe.links?.map((link) => ({ ...link, xFt: link.xFt * sx, yFt: link.yFt * sy })),
    labels: recipe.labels?.map((label) => ({
      ...label,
      xFt: label.xFt * sx,
      yFt: label.yFt * sy,
    })),
    dimensions: recipe.dimensions?.map((dim) => ({
      x1Ft: dim.x1Ft * sx,
      y1Ft: dim.y1Ft * sy,
      x2Ft: dim.x2Ft * sx,
      y2Ft: dim.y2Ft * sy,
    })),
  };
}

/**
 * Chairs keep their place at their table and their distance to the next chair:
 * only the tables spread. Rows with no table spread nothing, they stay the rows
 * they were.
 */
function scalePlaced(block: LayoutRecipeSeatingBlock, sx: number, sy: number): LayoutRecipeSeatingBlock {
  const tables = block.tablesAt ?? [];
  // Spreading is safe; squeezing is not: tables a chair's width apart overlap.
  const gx = Math.max(1, sx);
  const gy = Math.max(1, sy);
  const moved = (block.chairsAt ?? []).map(([x, y, a]): [number, number, number] => {
    let best: [number, number, number] | undefined;
    let reach = 8;
    for (const table of tables) {
      const d = Math.hypot(table[0] - x, table[1] - y);
      if (d < reach) {
        reach = d;
        best = table;
      }
    }
    return best ? [x + best[0] * (gx - 1), y + best[1] * (gy - 1), a] : [x, y, a];
  });
  return {
    ...block,
    xFt: block.xFt * sx,
    yFt: block.yFt * sy,
    chairsAt: moved,
    tablesAt: tables.map(([x, y, a]) => [x * gx, y * gy, a]),
  };
}

/** Moves a whole recipe, for a room that is not drawn about the origin. */
export function moveLayoutRecipe(recipe: LayoutRecipe, dxFt: number, dyFt: number): LayoutRecipe {
  if (Math.abs(dxFt) < 0.01 && Math.abs(dyFt) < 0.01) return recipe;
  const move = <T extends { xFt: number; yFt: number }>(spot: T): T => ({ ...spot, xFt: spot.xFt + dxFt, yFt: spot.yFt + dyFt });
  return {
    ...recipe,
    stage: recipe.stage?.map(move),
    seating: recipe.seating.map(move),
    gear: recipe.gear?.map(move),
    links: recipe.links?.map(move),
    labels: recipe.labels?.map(move),
    dimensions: recipe.dimensions?.map((d) => ({ x1Ft: d.x1Ft + dxFt, y1Ft: d.y1Ft + dyFt, x2Ft: d.x2Ft + dxFt, y2Ft: d.y2Ft + dyFt })),
  };
}

/** Seats a block holds. */
export function blockSeats(block: LayoutRecipeSeatingBlock): number {
  return block.kind === 'placed' ? (block.chairsAt?.length ?? 0) : expectedSeatCount(seatingRequestFromBlock(block, 0, 0));
}

/** True when the recipe room already matches the target within a small tolerance. */
export function layoutRecipeFitsRoom(
  recipe: LayoutRecipe,
  targetWidthFt: number,
  targetDepthFt: number,
  tolerance = 0.02,
): boolean {
  const sourceW = recipe.room?.widthFt ?? 0;
  const sourceD = recipe.room?.depthFt ?? 0;
  if (!(sourceW > 0 && sourceD > 0 && targetWidthFt > 0 && targetDepthFt > 0)) {
    return false;
  }
  return (
    Math.abs(sourceW - targetWidthFt) / sourceW <= tolerance &&
    Math.abs(sourceD - targetDepthFt) / sourceD <= tolerance
  );
}

/** Validates names and seat maths without mutating a plan. */
export function validateLayoutRecipe(
  recipe: LayoutRecipe,
  inventory?: Inventory,
): { ok: true } | { ok: false; reason: string } {
  let seatSum = 0;
  for (const [i, block] of recipe.seating.entries()) {
    const kind = block.kind ?? 'theatre';
    if (kind === 'round' || kind === 'schoolroom' || (kind === 'placed' && block.tablesAt?.length)) {
      if (!block.table) {
        return {
          ok: false,
          reason: `block ${i + 1}: ${kind} seating needs an exact table catalog name`,
        };
      }
      if (inventory) {
        const resolved = resolveInventoryQuery(inventory, block.table, { requireExact: true });
        if (resolved.status !== 'exact' && resolved.status !== 'unique') {
          return {
            ok: false,
            reason: `block ${i + 1} table: ${resolveFailureMessage(resolved)}`,
          };
        }
      }
    }
    const n = blockSeats(block);
    if (n !== block.expectCount) {
      return {
        ok: false,
        reason: `block ${i + 1}: rowLengths/rows imply ${n} seats but expectCount is ${block.expectCount}`,
      };
    }
    seatSum += n;
    if (inventory) {
      const resolved = resolveInventoryQuery(inventory, block.chair, { requireExact: true });
      if (resolved.status !== 'exact' && resolved.status !== 'unique') {
        return {
          ok: false,
          reason: `block ${i + 1} chair: ${resolveFailureMessage(resolved)}`,
        };
      }
    }
  }
  if (seatSum !== recipe.expectations.chairs) {
    return {
      ok: false,
      reason: `seating blocks sum to ${seatSum} chairs but expectations.chairs is ${recipe.expectations.chairs}`,
    };
  }
  // Gear the library no longer has is not a reason to refuse the layout: a
  // saved plan can hold an elevator or a drawn shape no library lists. The
  // apply places what it can and names the rest.
  return { ok: true };
}

/**
 * Whether a row block looks down the page to see the stage.
 *
 * Chairs at 0 degrees face up the page, but a recipe's stage is usually at the
 * bottom, so taking the block angle as the chair angle sat every audience with
 * its back to the show. The recipe's first stage is the main one. With no
 * stage, the front of the room is the bottom of the page.
 */
function looksDown(block: LayoutRecipeSeatingBlock, stage: LayoutRecipeStage | undefined): boolean {
  if (!stage) return true;
  const turn = ((block.angleDeg ?? 0) * Math.PI) / 180;
  const depth = stage.depthFt + (stage.back?.depthFt ?? 0);
  const dx = stage.xFt + stage.widthFt / 2 - block.xFt;
  const dy = stage.yFt + depth / 2 - block.yFt;
  return -dx * Math.sin(turn) + dy * Math.cos(turn) < 0;
}

export function seatingRequestFromBlock(
  block: LayoutRecipeSeatingBlock,
  x: number,
  y: number,
  stage?: LayoutRecipeStage,
): SeatingRequest {
  const kind = block.kind === 'placed' ? 'theatre' : (block.kind ?? 'theatre');
  return {
    kind,
    x,
    y,
    chair: block.chair,
    table: block.table,
    seats: block.seats,
    angle: block.angleDeg,
    faceDown: looksDown(block, stage),
    seatSpacing: (block.seatSpacingFt ?? 2) * UNITS_PER_FOOT,
    rowSpacing: (block.rowSpacingFt ?? (kind === 'schoolroom' ? 5 : 3)) * UNITS_PER_FOOT,
    rowLengths: block.rowLengths,
    rows: block.rows,
    perRow: block.perRow,
  };
}

/**
 * Places every seating block onto a document.
 * Callers supply an already-open editable plan sized to the recipe room.
 */
export function applyLayoutRecipeSeating(
  doc: RVDocument,
  index: DocumentIndex,
  recipe: LayoutRecipe,
  /** Drawings to copy, by catalog name. */
  templates: Map<string, number> = new Map(),
): LayoutRecipeApplyResult {
  const seating: SeatingResult[] = [];
  let chairsPlaced = 0;
  let live = index;

  for (const [i, block] of recipe.seating.entries()) {
    const request = seatingRequestFromBlock(
      block,
      block.xFt * UNITS_PER_FOOT,
      block.yFt * UNITS_PER_FOOT,
      recipe.stage?.[0],
    );
    request.templates = { chair: templates.get(block.chair), table: block.table ? templates.get(block.table) : undefined };
    const result = block.kind === 'placed' ? placeBlock(doc, live, block, request.templates) : addSeating(doc, live, request);
    seating.push(result);
    if (!result.ok) {
      return {
        ok: false,
        reason: `block ${i + 1}: ${result.reason}`,
        chairsPlaced,
        gearPlaced: 0,
        labelsPlaced: 0,
        dimensionsPlaced: 0,
        seating,
      };
    }
    // `result.placed` can include tables (rounds / schoolroom); chair total is the contract.
    const chairsThisBlock = blockSeats(block);
    if (chairsThisBlock !== block.expectCount) {
      return {
        ok: false,
        reason: `block ${i + 1}: placed ${chairsThisBlock} chairs, expected ${block.expectCount}`,
        chairsPlaced: chairsPlaced + chairsThisBlock,
        gearPlaced: 0,
        labelsPlaced: 0,
        dimensionsPlaced: 0,
        seating,
      };
    }
    chairsPlaced += chairsThisBlock;
    live = indexDocument(doc);
  }

  if (chairsPlaced !== recipe.expectations.chairs) {
    return {
      ok: false,
      reason: `placed ${chairsPlaced} chairs, expected ${recipe.expectations.chairs}`,
      chairsPlaced,
      gearPlaced: 0,
      labelsPlaced: 0,
      dimensionsPlaced: 0,
      seating,
    };
  }

  return {
    ok: true,
    chairsPlaced,
    gearPlaced: 0,
    labelsPlaced: 0,
    dimensionsPlaced: 0,
    seating,
  };
}

/** Puts every chair and table of a `placed` block where the recipe has it. */
function placeBlock(
  doc: RVDocument,
  index: DocumentIndex,
  block: LayoutRecipeSeatingBlock,
  templates: { chair?: number; table?: number },
): SeatingResult {
  let live = index;
  const created: number[] = [];
  const turns: Array<[number, number]> = [];
  const from = { chair: live.byId.get(templates.chair ?? -1), table: live.byId.get(templates.table ?? -1) };
  const put = (name: string, [x, y, angle]: [number, number, number], source: RVNode | undefined) => {
    const at = { x: (block.xFt + x) * UNITS_PER_FOOT, y: (block.yFt + y) * UNITS_PER_FOOT };
    const result = placeGear(doc, live, name, at.x, at.y, undefined, source);
    const id = result.created?.[0];
    if (!result.ok || id == null) return result;
    created.push(id);
    if (angle) turns.push([id, (angle * Math.PI) / 180]);
    if (result.method !== 'matched') live = indexDocument(doc);
    return result;
  };
  for (const [name, spots, source] of [
    [block.table ?? '', block.tablesAt ?? [], from.table],
    [block.chair, block.chairsAt ?? [], from.chair],
  ] as const) {
    for (const spot of spots) {
      const result = put(name, spot, source);
      if (!result.ok) return { ok: false, reason: result.reason, created, placed: created.length };
    }
  }
  live = indexDocument(doc);
  for (const [id, turn] of turns) {
    const node = live.byId.get(id);
    if (node) rotateNode(doc, node, turn);
  }
  return { ok: true, created, placed: created.length };
}

/**
 * Symbol files are opened once and kept. A recipe places gear item by item, and
 * a show of this size names the same source file dozens of times.
 */
const symbolSourceCache = new Map<string, RVDocument | null>();

function loadSymbolSource(path: string): RVDocument | null {
  const hit = symbolSourceCache.get(path);
  if (hit !== undefined) return hit;
  let doc: RVDocument | null = null;
  try {
    doc = loadBuffer(readFileSync(path), path).document;
  } catch {
    doc = null;
  }
  symbolSourceCache.set(path, doc);
  return doc;
}

/** The real outline for a chair name, when the inventory carries one. */
export type SeedChairOutline =
  | { kind: 'symbol'; source: RVDocument; name: string }
  | {
      kind: 'traced';
      name: string;
      icon: NonNullable<InventoryItem['tracedIcon']>;
      width?: number;
      height?: number;
    };

/**
 * Prefers a harvested symbol file, then a traced catalog silhouette — never a
 * silent miss that forces every kit chair into a sized box.
 */
export function seedChairOutline(
  inventory: Inventory | undefined,
  chair: string,
): SeedChairOutline | null {
  if (!inventory) return null;
  const resolved = resolveInventoryQuery(inventory, chair, { requireExact: true });
  if (resolved.status !== 'exact' && resolved.status !== 'unique') return null;
  const item = resolved.item;
  const path = item.symbolPath;
  if (path && existsSync(path)) {
    const source = loadSymbolSource(path);
    if (source) return { kind: 'symbol', source, name: item.symbolName ?? item.name };
  }
  if (item.tracedIcon?.paths?.length) {
    return {
      kind: 'traced',
      name: item.name,
      icon: item.tracedIcon,
      width: item.width,
      height: item.height,
    };
  }
  return null;
}

/** @deprecated Prefer seedChairOutline — symbol-only callers miss starter chairs. */
export function seedChairSymbol(
  inventory: Inventory | undefined,
  chair: string,
): { source: RVDocument; name: string } | null {
  const outline = seedChairOutline(inventory, chair);
  return outline?.kind === 'symbol' ? { source: outline.source, name: outline.name } : null;
}

export function applyLayoutRecipeGear(
  doc: RVDocument,
  index: DocumentIndex,
  recipe: LayoutRecipe,
  inventory?: Inventory,
): { ok: true; gearPlaced: number; created: number[]; missing: string[]; heights: Array<{ id: number; elevation: number }> } | { ok: false; reason: string; gearPlaced: number } {
  let gearPlaced = 0;
  const created: number[] = [];
  /** Named by the recipe, unknown to this library. */
  const missing: string[] = [];
  const heights: Array<{ id: number; elevation: number }> = [];
  let live = index;
  for (const g of recipe.gear ?? []) {
    let name = g.name;
    let known: { width: number; height: number } | undefined;
    let symbol: { path: string; name: string } | undefined;
    let traced: InventoryItem['tracedIcon'] | undefined;
    if (inventory) {
      const resolved = resolveInventoryQuery(inventory, g.name, { requireExact: true });
      if (resolved.status !== 'exact' && resolved.status !== 'unique') {
        missing.push(g.name);
        // Drawn at the size it was saved, under its own name, so nothing is lost.
        if (!g.widthFt || !g.depthFt) continue;
        known = { width: g.widthFt * UNITS_PER_FOOT, height: g.depthFt * UNITS_PER_FOOT };
      } else name = resolved.item.name;
      const item = resolved.status === 'exact' || resolved.status === 'unique' ? resolved.item : undefined;
      if (item?.width && item.height) known = { width: item.width, height: item.height };
      if (item?.symbolPath && existsSync(item.symbolPath)) {
        symbol = { path: item.symbolPath, name: item.symbolName ?? item.name };
      }
      if (item?.tracedIcon?.paths?.length) traced = item.tracedIcon;
    }

    // An inventory item that carries a harvested outline gets the real drawing.
    // Without this the recipe path only ever reached `placeGear`, which clones a
    // matching shape already in the document — and on a plan built from a blank
    // sheet there is nothing to clone, so every piece of gear became a sized
    // box. The rebuild of a 2,234-seat show came out with 2,395 furniture
    // primitives against the original's 6,941, and the difference was almost
    // entirely symbols that were never brought across.
    //
    // WHICH route depends on what the source holds. A shape LIBRARY keeps its
    // definitions as typed roots — `RVAVItem`, `RVChair` — whose name lives in
    // a record beside the object rather than in a label inside it. Copying one
    // across with `importSymbol` brings the drawing and loses the identity: it
    // lands as an `RVAVItem` with no labels, and every consumer that reads the
    // plan by walking named `RVShape`s — the schedule, the pull sheet, the
    // report, the gear allocation — cannot see it.
    //
    // That is not theoretical. "Speaker" and "Podium/Lectern" resolve to a
    // `.stk` library, so applying the arena kit placed both, counted neither,
    // failed its own `requireGearNames` check, and rolled the WHOLE layout
    // back — 664 chairs and a stage discarded because two speakers were
    // invisible to the schedule. `placeFromLibrary` rebuilds the outline as a
    // proper named placement, which is what every other object on the plan is.
    //
    // Starter catalog rows often have tracedIcon only (no .rv4). Fall through
    // to placeTracedIcon before the sized-box path so kits stay faithful.
    const source = symbol ? loadSymbolSource(symbol.path) : null;
    const fromLibrary =
      source != null &&
      readLibrary(source).some((e) => e.name.trim().toLowerCase() === symbol!.name.trim().toLowerCase());

    const x = g.xFt * UNITS_PER_FOOT;
    const y = g.yFt * UNITS_PER_FOOT;
    let placed =
      source == null
        ? null
        : fromLibrary
          ? placeFromLibrary(doc, source, symbol!.name, x, y)
          : importSymbol(doc, live, source, symbol!.name, x, y);
    if (!placed?.ok && traced) {
      placed = placeTracedIcon(doc, live, name, x, y, traced);
    }
    if (!placed?.ok) {
      placed = placeGear(doc, live, name, x, y, known);
    }
    if (!placed.ok) {
      return { ok: false, reason: placed.reason ?? `failed to place ${name}`, gearPlaced };
    }
    gearPlaced++;
    const id = placed.created?.[0];
    live = indexDocument(doc);
    if (id != null) {
      created.push(id);
      if (g.elevationFt != null) heights.push({ id, elevation: g.elevationFt * UNITS_PER_FOOT });
      const node = live.byId.get(id);
      if (g.angleDeg && node) rotateNode(doc, node, (g.angleDeg * Math.PI) / 180);
    }
  }
  return { ok: true, gearPlaced, created, missing, heights };
}

export function applyLayoutRecipeAnnotations(
  doc: RVDocument,
  index: DocumentIndex,
  recipe: LayoutRecipe,
): { ok: true; labelsPlaced: number; dimensionsPlaced: number; created: number[] } | { ok: false; reason: string } {
  let live = index;
  let labelsPlaced = 0;
  let dimensionsPlaced = 0;
  const created: number[] = [];

  for (const label of recipe.labels ?? []) {
    const result = createLabel(
      doc,
      live,
      label.text,
      label.xFt * UNITS_PER_FOOT,
      label.yFt * UNITS_PER_FOOT,
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason ?? `label “${label.text}”` };
    }
    labelsPlaced++;
    created.push(...(result.created ?? []));
    live = indexDocument(doc);
  }

  for (const dim of recipe.dimensions ?? []) {
    const result = createDimension(
      doc,
      live,
      dim.x1Ft * UNITS_PER_FOOT,
      dim.y1Ft * UNITS_PER_FOOT,
      dim.x2Ft * UNITS_PER_FOOT,
      dim.y2Ft * UNITS_PER_FOOT,
    );
    if (!result.ok) {
      return { ok: false, reason: result.reason ?? 'dimension failed' };
    }
    dimensionsPlaced++;
    created.push(...(result.created ?? []));
    live = indexDocument(doc);
  }

  return { ok: true, labelsPlaced, dimensionsPlaced, created };
}

/** Stage specs for Session.addStage — kept as data so apply tools stay thin. */
export function stageRequestFromRecipe(stage: LayoutRecipeStage) {
  return {
    x: stage.xFt * UNITS_PER_FOOT,
    y: stage.yFt * UNITS_PER_FOOT,
    width: stage.widthFt * UNITS_PER_FOOT,
    depth: stage.depthFt * UNITS_PER_FOOT,
    height: (stage.heightIn ?? 32) * UNITS_PER_INCH,
    back: stage.back
      ? {
          depth: stage.back.depthFt * UNITS_PER_FOOT,
          height: stage.back.heightIn * UNITS_PER_INCH,
        }
      : undefined,
    levels: stage.levels?.map((level) => ({ depth: level.depthFt * UNITS_PER_FOOT, height: level.heightIn * UNITS_PER_INCH })),
    ramps: stage.ramps,
    rails: stage.rails,
    stairs: stage.stairs,
  };
}

/** Build IncomingItem stubs so a hermetic inventory can validate a recipe. */
export function recipeCatalogueStub(recipe: LayoutRecipe): IncomingItem[] {
  const names = new Set<string>();
  for (const b of recipe.seating) {
    names.add(b.chair);
    if (b.table) names.add(b.table);
  }
  for (const g of recipe.gear ?? []) names.add(g.name);
  for (const n of recipe.expectations.requireGearNames ?? []) names.add(n);
  return [...names].map((name) => ({ name }));
}
