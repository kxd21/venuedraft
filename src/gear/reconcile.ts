/**
 * Comparing the gear list against the drawing.
 *
 * VenueDraft holds both halves of a job — what was ordered and what was drawn —
 * which nothing else in this workflow does. That makes one question answerable
 * that otherwise gets answered on the loading dock: does the plan match the
 * pull?
 *
 * Three kinds of mismatch matter, and they fail differently:
 *
 *   - **On the list, not on the plan.** Either the drawing is unfinished or the
 *     item is being shipped without a home. Common and usually benign for
 *     cable, serious for a projector.
 *   - **On the plan, not on the list.** The truck will leave without it. This
 *     is the expensive one.
 *   - **Different counts.** Twelve chairs drawn, ten pulled.
 *
 * Matching is by name, because the gear list and the plan are written by
 * different people and agree only loosely (src/gear/match.ts): model numbers
 * count most, brand words are optional, and a different size, light style or
 * model, or an accessory of the thing (its case), never matches.
 *
 * How the plan is counted:
 *
 *   - A multiplier in a plan name is that many units per drawn item: two
 *     "Kiva II array x8" are sixteen boxes. "x8", "(8) boxes" and "8-box hang"
 *     all count. Hangs × boxes must equal the pull sheet total.
 *   - A package whose pieces include the thing itself ("KIVA II Package" × 4
 *     holding 16 Kiva II) is compared by its pieces, never both.
 *   - A pipe dressed with valance ("Perimeter Pipe 40' White Valance 3'")
 *     needs one 10' panel per 10' of pipe (the length in the name, else its
 *     drawn length), matched to the pull sheet's valance rows by drop height.
 *     "Valence" is read as "valance".
 *   - LED tiles are counted from the walls drawn: a 27.9' x 14.8' wall is 17 x 9
 *     tiles of 500 mm. A few spare on the pull sheet still agrees; a wall drawn
 *     as one piece per column that is short of its named width does not.
 *   - Truss dressed with a skirt ("White Wrap 1' Skirt") needs valance of that
 *     drop along its length, when the pull sheet has some.
 *   - A row sold per foot ("DSM Surround - per ft.") is compared in feet.
 *   - A package and its pieces are one thing: when one of them is drawn the
 *     others are not also missing, and when none is, the package is one line.
 *   - A speaker drawn on a sub pole accounts for its pole.
 *   - "Set of Paired Steps" is two step units.
 *   - Cable, consumables, cases, socks, barrels and drape hardware (uprights,
 *     crossbars, bases, pins) are left out when nothing drawn names them: a
 *     pipe-and-drape run is drawn as the drape, never as its hardware.
 *   - A spares department ("OVERPACK") is left out: spares are never drawn.
 *   - Drawn items with no row are reported only when the shop ships them
 *     (audio, video, lighting, rigging, staging, drape). Walls, labels and
 *     house chairs and tables go in the ignoredOnPlan count instead.
 */

import type { Scene } from '../format/scene.js';
import { classify } from '../inventory/classify.js';
import { LED_WALL } from '../format/led.js';
import { gearGroup, type GearGroup } from '../inventory/groups.js';
import { compareNames, modelTokens, pipeLength, unitsPerItem, unitsPerRow, VALANCE, valanceDrop, valancePanelWidth } from './match.js';
import { smallGear, surroundLengthFt } from '../format/small-gear.js';
import { walkItems, type GearItem, type GearList } from './model.js';

export type ReconcileStatus = 'match' | 'missing-on-plan' | 'missing-on-list' | 'count';

export interface ReconcileRow {
  name: string;
  status: ReconcileStatus;
  /** Quantity on the gear list, summed across departments. */
  listed: number;
  /** How many are drawn on the plan. */
  drawn: number;
  department?: string;
  /**
   * One plain sentence on how the numbers were reached, e.g. "pull sheet 16
   * L-Acoustics Kiva II Passive Speaker; plan draws 2 × Kiva II array x8 = 16".
   */
  reason?: string;
  /** Plan item names counted toward this row. */
  planNames?: string[];
  /** Pull sheet descriptions counted toward this row. */
  listNames?: string[];
  /**
   * "valance": panels counted from dressed pipes on the plan by drop height.
   * "led": tiles counted from the LED walls' sizes; the pull sheet may carry a few spare.
   */
  kind?: 'valance' | 'led';
}

export interface ReconcileReport {
  /**
   * Immutable snapshot identity. Consumers can compare it with the active
   * pair before presenting or acting on a cached report.
   */
  identity: ReconcileIdentity;
  rows: ReconcileRow[];
  matched: number;
  missingOnPlan: number;
  missingOnList: number;
  countMismatch: number;
  /**
   * Items ignored because they are never drawn: cable, adapters, batteries and
   * the like. Counting those as "missing from the plan" would bury the real
   * findings under hundreds of rows.
   */
  ignored: number;
  /**
   * Drawn items left out because the shop does not ship them: room
   * architecture, labels, house chairs and tables. Counted in items.
   */
  ignoredOnPlan?: number;
  /** A few of those names, so a reader can see what was left out. */
  ignoredOnPlanNames?: string[];
  /** Package rows compared by their pieces instead of the package count. */
  packages?: number;
}

export interface ReconcileContext {
  planId?: string;
  planRevision?: number;
  planPath?: string;
  comparedAt?: string;
}

export interface ReconcileIdentity {
  gear: {
    id?: string;
    revision: number;
    jobNumber?: string;
    title: string;
    fingerprint: string;
  };
  plan: {
    id?: string;
    revision?: number;
    path?: string;
    title?: string;
    fingerprint: string;
  };
  comparedAt: string;
}

/** Consumables and cable that no one puts on a floor plan. */
const NOT_DRAWN =
  /\b(cable|jumper|xlr|sdi|hdmi|cat\s*6|cat6|dmx|soca|edison|feeder|adapter|adaptor|battery|batteries|barrel|coupler|shackle|clamp|tape|clip|bolt|sandbag|case|bag|strap|spanset|zipties?|screw|pin|whip|breakout|snake|loom|power supply|ac adapter|remote|stand|drive|thumb drive|adapter)\b/i;

/**
 * Pull sheet rows the plan never draws even though they ship: cases, pipe
 * socks and speaker barrels, and drape hardware. A pipe-and-drape run is drawn
 * as the drape itself (or a dressed pipe), never as its uprights, crossbars,
 * bases and pins, so those rows are left out unless the plan happens to draw
 * one by name, in which case they are compared like anything else.
 */
const NEVER_DRAWN =
  /\b(cases?|socks?|barrels?|uprights?|crossbars?|cross ?bases?|base ?plates?|base ?pins?|base ?weights?|rubber base|skirt clamps?|schedule 40|kiet|kibu|legs?|leg\/riser|markers?|cards?|tools?|desk light|lamps?|stream deck|processing rack|output card|sq\.? ?ft\.?)(?=$|[^a-z])/i;

/** Gear-like words in a name the classifier does not recognise. */
const GEARISH =
  /\b(tables?|chairs?|stools?|sofas?|led|tile|wall|screen|projector|truss|motor|hoist|drape|valance|stage|deck|riser|speaker|sub|subwoofer|array|hang|light|wash|spot|beam|camera|tv|monitor|display|lift|podium|lectern|console|mixer|fixture)\b/i;

/** Departments of spares that ride along: never compared with the plan. */
const SPARES_DEPARTMENT = /\b(overpack|over-pack|spares?|back ?stock)\b/i;

/** Groups of gear that ship from the shop, so a drawn one with no row matters. */
const SHIPPING_GROUPS = new Set<GearGroup>(['Audio', 'Video', 'Lighting', 'Rigging & truss', 'Staging', 'Drape']);

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/[”“]/g, '"')
    .replace(/[’‘]/g, "'")
    .replace(/\bvalence\b/g, 'valance')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True for a list row nobody draws (cable, consumables, cases, drape hardware). */
function neverDrawn(name: string): boolean {
  if (VALANCE.test(name)) return false;
  if (NOT_DRAWN.test(name) || NEVER_DRAWN.test(name)) return true;
  const { category, reason } = classify(name);
  if (category !== 'not-drawn') return false;
  // "Nothing recognisable" is a name the classifier does not know, which for
  // a pull sheet is sometimes real gear (an LED tile, a line array box).
  return reason !== 'nothing recognisable to draw' || !GEARISH.test(name);
}

/**
 * True for a list row to leave off a list of what to draw: never drawn, unless
 * it names a model the classifier does not know, which may be real gear.
 */
export function notWorthDrawing(name: string): boolean {
  return neverDrawn(name) && (NOT_DRAWN.test(name) || NEVER_DRAWN.test(name) || !modelTokens(name).length);
}

/** True for a drawn item that ships, so one missing from the pull sheet matters. */
function shipsFromShop(name: string, role?: string): boolean {
  if (role === 'table' || role === 'chair') return false;
  const { group } = gearGroup({ name });
  if (SHIPPING_GROUPS.has(group)) return true;
  if (group !== 'Other') return false;
  const { category, reason } = classify(name);
  if (category !== 'not-drawn') return false;
  if (reason !== 'nothing recognisable to draw') return false;
  return GEARISH.test(name) || modelTokens(name).length > 0;
}

/** "4 × Kiva II array x4 + 2 × Kiva II delay x2 = 20". */
function describeDrawn(parts: Array<{ name: string; count: number; units: number }>, unit = ''): string {
  const total = parts.reduce((sum, p) => sum + p.count * p.units, 0);
  const text = parts.map((p) => `${p.count} × ${p.name}`).join(' + ');
  const sum = parts.length > 1 || parts.some((p) => p.units > 1) ? ` = ${total}${unit}` : '';
  return `${text}${sum}`;
}

function differs(listed: number, drawn: number): string {
  if (listed === drawn) return '';
  return drawn > listed ? ` (${drawn - listed} more on the plan)` : ` (${listed - drawn} short on the plan)`;
}

const feet = (n: number) => `${Math.round(n * 100) / 100}'`;

/** Sold by length: "White DSM Hardset Surround - per ft.". */
const PER_FOOT = /\bper\s*-?\s*(ft|foot|linear)\b/i;
const STAGE_SURROUND = /\bstage\b.*\bsurround\b/i;
const SPEAKER_POLE = /\b(speaker|sub)\s*poles?\b|\bpoles?\s+for\b.*\bspeakers?\b/i;
/** The risers the app puts under an LED wall, from its name for them. */
const LED_BASE = /\(led base\)/i;

/** The skirt hanging under dressed truss, in feet ("12\" Box Truss 5 ft White Wrap 1' Skirt"). */
function trussSkirtFt(name: string): number | undefined {
  const m = /\btruss\b.*?(\d+(?:\.\d+)?)\s*(?:'|’|ft)\s*(?:white\s+|black\s+)?skirt\b/i.exec(name);
  return m ? Number(m[1]) : undefined;
}

/** Pull sheet rows for the tiles an LED wall is built from. */
const LED_TILE = /\bled\b.*\b(tiles?|cabinets?)\b/i;
/** Spare tiles a pull sheet carries beyond the walls, as a share of the total. */
const LED_SPARE = 0.05;
const TILE_FT = 500 / 304.8;

/**
 * 500 mm tiles in the LED walls of one name, from the size in it
 * ("SL LED Wall 27.9' W x 14.8' H"). Older plans drew a curved wall as one
 * item per column, all named for the whole wall: there the items are columns,
 * and too few of them means one went missing.
 */
export function ledTiles(name: string, count: number): { tiles: number; columnsShort: number } | null {
  const text = name.replace(/[′’‘]/g, "'");
  const m = text.match(/(\d+(?:\.\d+)?)\s*'\s*W?\s*[x×]\s*(\d+(?:\.\d+)?)\s*'/i);
  if (!m) return null;
  const columns = Math.round(Number(m[1]) / TILE_FT);
  const high = Math.round(Number(m[2]) / TILE_FT);
  if (columns < 1 || high < 1) return null;
  const perColumn = count >= 3 && count > columns / 2;
  if (!perColumn) return { tiles: columns * high * count, columnsShort: 0 };
  // Two wings can share one name.
  const wholeWalls = Math.max(1, Math.round(count / columns));
  return { tiles: count * high, columnsShort: Math.max(0, wholeWalls * columns - count) };
}

function fingerprint(parts: string[]): string {
  let hash = 0x811c9dc5;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      hash ^= part.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    hash ^= 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

export function gearFingerprint(list: GearList): string {
  const parts = [list.id ?? '', list.jobNumber ?? '', list.title, list.location ?? ''];
  for (const department of list.departments) {
    parts.push(department.id, department.name);
    const visit = (items: ReturnType<typeof walkItems>) => {
      for (const item of items) {
        parts.push(
          item.id,
          String(item.quantity),
          item.description,
          item.note ? 'note' : 'item',
          item.checked ? 'checked' : 'open',
        );
      }
    };
    visit(walkItems({ ...list, departments: [department] }));
  }
  return fingerprint(parts);
}

export function planInventoryFingerprint(scene: Scene): string {
  const parts = scene.inventory
    .map((item) => `${normalise(item.name)}\u0000${item.count}`)
    .sort();
  return fingerprint([scene.title ?? '', ...parts]);
}

export function reconcileIdentity(
  list: GearList,
  scene: Scene,
  context: ReconcileContext = {},
): ReconcileIdentity {
  return {
    gear: {
      id: list.id,
      revision: Number.isSafeInteger(list.revision) ? list.revision! : 0,
      jobNumber: list.jobNumber,
      title: list.title,
      fingerprint: gearFingerprint(list),
    },
    plan: {
      id: context.planId,
      revision: context.planRevision,
      path: context.planPath,
      title: scene.title,
      fingerprint: planInventoryFingerprint(scene),
    },
    comparedAt: context.comparedAt ?? new Date().toISOString(),
  };
}

/** True only while both inputs still represent the snapshot in the report. */
export function isReconcileReportCurrent(
  report: ReconcileReport,
  list: GearList,
  scene: Scene,
  context: ReconcileContext = {},
): boolean {
  const current = reconcileIdentity(list, scene, { ...context, comparedAt: report.identity.comparedAt });
  return (
    report.identity.gear.id === current.gear.id &&
    report.identity.gear.revision === current.gear.revision &&
    report.identity.gear.fingerprint === current.gear.fingerprint &&
    report.identity.plan.id === current.plan.id &&
    report.identity.plan.revision === current.plan.revision &&
    report.identity.plan.path === current.plan.path &&
    report.identity.plan.fingerprint === current.plan.fingerprint
  );
}

export interface ListEntry {
  name: string;
  quantity: number;
  department?: string;
  names: string[];
  /** The package row this is a piece of. */
  parent?: string;
}

interface DrawnEntry {
  name: string;
  count: number;
  units: number;
  role?: string;
  widthsFt?: number[];
}

/**
 * A pull sheet's rows by name, quantities added up: package rows whose pieces
 * are the thing itself, spares departments and notes left out.
 */
export function pullRows(list: GearList): { listed: Map<string, ListEntry>; packages: number; ignored: number } {
  const listed = new Map<string, ListEntry>();
  let packages = 0;
  let ignored = 0;

  const add = (item: GearItem, department: string, parent?: string) => {
    if (item.quantity <= 0) return;
    const key = normalise(item.description);
    const quantity = item.quantity * unitsPerRow(item.description);
    const existing = listed.get(key);
    if (existing) existing.quantity += quantity;
    else listed.set(key, { name: item.description, quantity, department, names: [item.description], ...(parent ? { parent } : {}) });
  };

  // A package row ("KIVA II Package" × 4) whose pieces include the thing
  // itself (16 Kiva II) is a box of pieces: compare the pieces, never both.
  // A package with no such piece ("Chief TV Stand" with its upright and base)
  // is the thing, and stays.
  const visit = (items: GearItem[], department: string, parent?: string) => {
    for (const item of items) {
      if (item.note) continue;
      const pieces = item.children.filter((c) => !c.note && c.quantity > 0);
      const subject = item.description.replace(/\b(package|pkg|kit|pack)\b/gi, ' ');
      const container = pieces.length > 0 && pieces.some((c) => compareNames(c.description, subject).score > 0);
      if (container) packages++;
      else add(item, department, parent);
      visit(item.children, department, container ? parent : normalise(item.description));
    }
  };
  for (const department of list.departments) {
    if (SPARES_DEPARTMENT.test(department.name)) {
      ignored += walkItems({ ...list, departments: [department] }).filter((i) => !i.note && i.quantity > 0).length;
      continue;
    }
    visit(department.items, department.name);
  }
  return { listed, packages, ignored };
}

export function reconcile(
  list: GearList,
  scene: Scene,
  context: ReconcileContext = {},
): ReconcileReport {
  const { listed, packages, ignored: spares } = pullRows(list);
  let ignored = spares;
  let pieces = 0;

  // --- the plan, as units ----------------------------------------------------
  const drawn: DrawnEntry[] = [];
  const dressed: DrawnEntry[] = [];
  const builtOnSite: DrawnEntry[] = [];
  for (const item of scene.inventory) {
    const entry: DrawnEntry = {
      name: item.name,
      count: item.count,
      units: unitsPerItem(item.name),
      role: item.category,
      widthsFt: item.widthsFt,
    };
    (VALANCE.test(item.name) ? dressed : drawn).push(entry);
  }

  // Set dressing the app itself puts under LED walls, built on site.
  for (let i = drawn.length - 1; i >= 0; i--) if (LED_BASE.test(drawn[i]!.name)) builtOnSite.push(...drawn.splice(i, 1));

  const rows: ReconcileRow[] = [];

  // --- valances: pull sheet rows by drop against dressed pipes on the plan --
  const valanceRows = [...listed.entries()].filter(([, e]) => VALANCE.test(e.name));
  for (const [key] of valanceRows) listed.delete(key);
  const drops = new Map<number, { list: ListEntry[]; pipes: DrawnEntry[] }>();
  const dropOf = (n: number | undefined) => Math.round((n ?? 3) * 100) / 100;
  for (const [, entry] of valanceRows) {
    const drop = dropOf(valanceDrop(entry.name));
    const group = drops.get(drop) ?? { list: [], pipes: [] };
    group.list.push(entry);
    drops.set(drop, group);
  }
  for (const pipe of dressed) {
    const drop = dropOf(valanceDrop(pipe.name));
    const group = drops.get(drop) ?? { list: [], pipes: [] };
    group.pipes.push(pipe);
    drops.set(drop, group);
  }
  for (const truss of drawn) {
    const drop = trussSkirtFt(truss.name);
    const group = drop == null ? undefined : drops.get(dropOf(drop));
    const lengthFt = (truss.widthsFt ?? []).reduce((sum, w) => sum + w, 0);
    if (group?.list.length && lengthFt > 0) group.pipes.push({ ...truss, count: 1, widthsFt: [lengthFt] });
  }
  for (const [drop, group] of [...drops.entries()].sort((a, b) => b[0] - a[0])) {
    const panel = group.list.map((e) => valancePanelWidth(e.name)).find((w) => w && w > 0) ?? 10;
    const listedQty = group.list.reduce((sum, e) => sum + e.quantity, 0);
    const parts: Array<{ name: string; count: number; units: number }> = [];
    for (const pipe of group.pipes) {
      const length = trussSkirtFt(pipe.name) == null ? pipeLength(pipe.name) : undefined;
      if (length) {
        const units = Math.ceil(length / panel - 1e-6);
        parts.push({ name: `${pipe.name} (${units} each)`, count: pipe.count, units });
      } else if (pipe.widthsFt?.length) {
        // No length in the name: each drawn pipe needs panels for its own length.
        const pieces = pipe.widthsFt.reduce((sum, w) => sum + Math.ceil(w / panel - 1e-6), 0);
        parts.push({ name: `${pipe.name} (drawn ${pipe.widthsFt.map(feet).join(', ')})`, count: 1, units: pieces });
      } else {
        parts.push({ name: pipe.name, count: pipe.count, units: 1 });
      }
    }
    const drawnQty = parts.reduce((sum, p) => sum + p.count * p.units, 0);
    const label = `${feet(drop)} valance`;
    const name = group.list[0]?.name ?? `Valance ${feet(drop)} (on plan pipes)`;
    const planNames = group.pipes.map((p) => p.name);
    const listNames = group.list.map((e) => e.name);
    const department = group.list[0]?.department;
    if (!parts.length) {
      rows.push({
        name, status: 'missing-on-plan', listed: listedQty, drawn: 0, department, listNames, kind: 'valance',
        reason: `pull sheet ${listedQty} × ${label}; no plan pipe carries a ${label}`,
      });
    } else if (!group.list.length) {
      rows.push({
        name, status: 'missing-on-list', listed: 0, drawn: drawnQty, planNames, kind: 'valance',
        reason: `plan dresses pipe with ${describeDrawn(parts)} × ${feet(panel)} panels of ${label}; the pull sheet has none`,
      });
    } else {
      rows.push({
        name,
        status: listedQty === drawnQty ? 'match' : 'count',
        listed: listedQty,
        drawn: drawnQty,
        department,
        listNames,
        planNames,
        kind: 'valance',
        reason:
          `pull sheet ${listedQty} × ${label}; plan pipes need ${describeDrawn(parts)} ` +
          `panels of ${feet(panel)}${differs(listedQty, drawnQty)}`,
      });
    }
  }

  // --- LED: tiles on the pull sheet against the walls drawn ------------------
  const tileRow = [...listed.entries()].find(([, e]) => LED_TILE.test(e.name) && !neverDrawn(e.name));
  const walls = drawn.filter((d) => LED_WALL.test(d.name) && ledTiles(d.name, d.count));
  if (tileRow && walls.length) {
    const [key, entry] = tileRow;
    listed.delete(key);
    for (const wall of walls) drawn.splice(drawn.indexOf(wall), 1);
    const counted = walls.map((d) => ({ name: d.name, ...ledTiles(d.name, d.count)! }));
    const drawnQty = counted.reduce((sum, c) => sum + c.tiles, 0);
    const short = counted.filter((c) => c.columnsShort > 0);
    const spare = entry.quantity - drawnQty;
    const agrees = !short.length && spare >= 0 && spare <= Math.max(4, entry.quantity * LED_SPARE);
    rows.push({
      name: entry.name,
      status: agrees ? 'match' : 'count',
      listed: entry.quantity,
      drawn: drawnQty,
      department: entry.department,
      listNames: entry.names,
      planNames: walls.map((d) => d.name),
      kind: 'led',
      reason:
        `pull sheet ${entry.quantity} ${entry.name}; the walls drawn use ` +
        `${counted.map((c) => `${c.tiles} (${c.name})`).join(' + ')} = ${drawnQty}` +
        (agrees ? (spare ? `, ${spare} spare` : '') : differs(entry.quantity, drawnQty)) +
        short.map((c) => `; ${c.name} is drawn ${c.columnsShort} column${c.columnsShort === 1 ? '' : 's'} narrower than its name says`).join(''),
    });
  }

  // --- sold by the foot: a surround's length, not its number of pieces --------
  for (const [key, entry] of [...listed.entries()]) {
    if (!PER_FOOT.test(entry.name) || smallGear(entry.name) !== 'surround') continue;
    const panels = drawn.filter((d) => smallGear(d.name) === 'surround' && surroundLengthFt(d.name));
    if (!panels.length) continue;
    listed.delete(key);
    for (const panel of panels) drawn.splice(drawn.indexOf(panel), 1);
    const drawnFt = panels.reduce((sum, d) => sum + d.count * surroundLengthFt(d.name)!, 0);
    rows.push({
      name: entry.name,
      status: entry.quantity === drawnFt ? 'match' : 'count',
      listed: entry.quantity,
      drawn: drawnFt,
      department: entry.department,
      listNames: entry.names,
      planNames: panels.map((d) => d.name),
      reason: `pull sheet ${entry.quantity} ft of ${entry.name}; plan draws ${panels.map((d) => `${d.count} × ${d.name}`).join(' + ')} = ${drawnFt} ft${differs(entry.quantity, drawnFt)}`,
    });
  }

  // --- everything else: each drawn item goes to the row that names it best --
  const entries = [...listed.values()];
  const claims = new Map<ListEntry, DrawnEntry[]>();
  for (const d of drawn) {
    let best: { entry: ListEntry; score: number } | null = null;
    for (const entry of entries) {
      const { score } = compareNames(entry.name, d.name);
      if (score > 0 && (!best || score > best.score)) best = { entry, score };
    }
    if (!best) continue;
    const claimed = claims.get(best.entry) ?? [];
    claimed.push(d);
    claims.set(best.entry, claimed);
  }

  // A stage named with its surround, and a speaker on a sub pole, each account
  // for a second row.
  for (const entry of entries) {
    if (claims.has(entry)) continue;
    const also = STAGE_SURROUND.test(entry.name)
      ? drawn.filter((d) => /\bstage\b/i.test(d.name) && /\bsurround\b/i.test(d.name))
      : SPEAKER_POLE.test(entry.name)
        ? drawn.filter((d) => /\bon\s+(a\s+|the\s+)?(sub\s+)?pole\b/i.test(d.name))
        : [];
    if (also.length) claims.set(entry, also);
  }

  // Which package each row belongs to, and which packages have a piece drawn.
  const family = (entry: ListEntry): string => entry.parent ?? normalise(entry.name);
  const drawnFamilies = new Set([...claims.keys()].map(family));
  const missingFamilies = new Set(entries.filter((e) => !claims.has(e) && !e.parent && !neverDrawn(e.name)).map((e) => normalise(e.name)));

  for (const entry of entries) {
    const mine = claims.get(entry) ?? [];
    if (!mine.length) {
      // Cable and consumables are never drawn; saying so every time is noise.
      if (neverDrawn(entry.name)) {
        ignored++;
        continue;
      }
      // Its package, or a piece of it, already answers for this row.
      if (drawnFamilies.has(family(entry)) || (entry.parent && missingFamilies.has(entry.parent))) {
        pieces++;
        continue;
      }
      rows.push({
        name: entry.name,
        status: 'missing-on-plan',
        listed: entry.quantity,
        drawn: 0,
        department: entry.department,
        listNames: entry.names,
        reason: `pull sheet ${entry.quantity} ${entry.name}; nothing on the plan matches`,
      });
      continue;
    }
    const drawnQty = mine.reduce((sum, d) => sum + d.count * d.units, 0);
    rows.push({
      name: entry.name,
      status: entry.quantity === drawnQty ? 'match' : 'count',
      listed: entry.quantity,
      drawn: drawnQty,
      department: entry.department,
      listNames: entry.names,
      planNames: mine.map((d) => d.name),
      reason: `pull sheet ${entry.quantity} ${entry.name}; plan draws ${describeDrawn(mine)}${differs(entry.quantity, drawnQty)}`,
    });
  }

  // --- drawn with no row: the truck leaves without it -----------------------
  const claimedDrawn = new Set([...claims.values()].flat());
  let ignoredOnPlan = builtOnSite.reduce((sum, d) => sum + d.count, 0);
  const ignoredOnPlanNames: string[] = builtOnSite.map((d) => d.name).slice(0, 3);
  for (const d of drawn) {
    if (claimedDrawn.has(d)) continue;
    if (!shipsFromShop(d.name, d.role)) {
      // Room architecture, labels and house chairs and tables: not the shop's to ship.
      ignoredOnPlan += d.count;
      if (ignoredOnPlanNames.length < 12) ignoredOnPlanNames.push(d.name);
      continue;
    }
    rows.push({
      name: d.name,
      status: 'missing-on-list',
      listed: 0,
      drawn: d.count * d.units,
      planNames: [d.name],
      reason: `plan draws ${describeDrawn([d])}; nothing on the pull sheet matches`,
    });
  }

  // Problems first, then the biggest discrepancies.
  const rank: Record<ReconcileStatus, number> = {
    'missing-on-list': 0,
    'count': 1,
    'missing-on-plan': 2,
    match: 3,
  };
  rows.sort(
    (a, b) => rank[a.status] - rank[b.status] || Math.abs(b.listed - b.drawn) - Math.abs(a.listed - a.drawn),
  );

  return {
    identity: reconcileIdentity(list, scene, context),
    rows,
    matched: rows.filter((r) => r.status === 'match').length,
    missingOnPlan: rows.filter((r) => r.status === 'missing-on-plan').length,
    missingOnList: rows.filter((r) => r.status === 'missing-on-list').length,
    countMismatch: rows.filter((r) => r.status === 'count').length,
    ignored,
    ignoredOnPlan,
    ignoredOnPlanNames,
    packages: packages + pieces,
  };
}

const STATUS_WORDS: Record<ReconcileStatus, string> = {
  'missing-on-list': 'extra on plan (not on the pull sheet)',
  count: 'count differs',
  'missing-on-plan': 'missing on plan',
  match: 'agrees',
};

/**
 * The report in the shape an assistant reads best: every problem first, each
 * with its reason, then what agrees, then the totals. Short on purpose.
 */
export function compactReconcile(report: ReconcileReport, limit = 80) {
  const problems = report.rows.filter((r) => r.status !== 'match');
  const agree = report.rows.filter((r) => r.status === 'match');
  const row = (r: ReconcileRow) => ({
    status: r.status,
    problem: STATUS_WORDS[r.status],
    name: r.name,
    listed: r.listed,
    drawn: r.drawn,
    reason: r.reason,
  });
  const totals = {
    agree: report.matched,
    countDiffers: report.countMismatch,
    extraOnPlan: report.missingOnList,
    missingOnPlan: report.missingOnPlan,
    listRowsLeftOut: report.ignored,
    planItemsLeftOut: report.ignoredOnPlan ?? 0,
    packagesComparedByPieces: report.packages ?? 0,
  };
  return {
    verdict: problems.length
      ? `${problems.length} problem${problems.length === 1 ? '' : 's'}: fix the plan or explain each one`
      : 'the plan agrees with the pull sheet',
    problems: problems.slice(0, limit).map(row),
    moreProblems: problems.length > limit ? problems.length - limit : undefined,
    agree: agree.slice(0, limit).map((r) => r.reason ?? `${r.listed} ${r.name}`),
    totals,
    leftOut:
      `${report.ignored} pull sheet rows nobody draws (cable, consumables, cases, drape hardware, spares) and ` +
      `${report.ignoredOnPlan ?? 0} plan items the shop does not ship (walls, labels, house chairs and tables)` +
      (report.ignoredOnPlanNames?.length ? `, e.g. ${report.ignoredOnPlanNames.slice(0, 5).join(', ')}` : ''),
    planTitle: report.identity.plan.title,
    listTitle: report.identity.gear.title,
  };
}
