/**
 * Turning the drawing into paperwork.
 *
 * This is the idea worth stealing from Vectorworks: the plan *is* the database.
 * Every placed item already knows what it is and where it is, so the schedules
 * that currently get retyped — item counts, position reports, a hang plot —
 * should fall out of the drawing rather than be maintained beside it.
 *
 * Extra fields (purpose, channel, weight, power) live in a sidecar keyed by
 * what the item is and roughly where it sits, because object ids are only
 * stable within a single parse and the `.rv4` format has nowhere safe to put
 * arbitrary data.
 */

import { walk, UNITS_PER_FOOT, type RVDocument } from './rv.js';
import type { Scene } from './scene.js';

export interface ScheduleEntry {
  /** Stable-ish key: what it is, and where, to the nearest inch. */
  key: string;
  /** The object's id in this parse. */
  id?: number;
  name: string;
  /** Position in logical units. */
  x: number;
  y: number;
  /** Footprint on the sheet, turned as the item is, in logical units. */
  width: number;
  height: number;
  /** Rotation in degrees, normalised to 0–359. */
  rotation: number;
  data?: Record<string, string>;
}

export interface ScheduleGroup {
  name: string;
  count: number;
  entries: ScheduleEntry[];
}

export interface Schedule {
  groups: ScheduleGroup[];
  total: number;
}

/**
 * A key that survives reopening the file.
 *
 * Position is rounded to the inch: enough to tell two chairs apart, coarse
 * enough that a rounding difference on reload does not orphan the data.
 */
export function entryKey(name: string, x: number, y: number): string {
  return `${name.trim().toLowerCase()}@${Math.round(x / 10)},${Math.round(y / 10)}`;
}

/** Builds the schedule from every placed item in a document. */
export function buildSchedule(doc: RVDocument, data?: Record<string, Record<string, string>>): Schedule {
  const groups = new Map<string, ScheduleGroup>();
  let total = 0;
  // Copies at one spot get #2, #3, as placement heights do (definition.ts keyCounter).
  const seen = new Map<string, number>();

  for (const node of walk(doc)) {
    if (node.cls !== 'RVShape') continue;
    const name = node.labels.find(
      (l) => !/^(Arial|Times|Courier|Helvetica|Tahoma|Verdana|Symbol)/i.test(l),
    );
    if (!name) continue;

    const at = node.points[0] ?? {
      x: (node.bounds.left + node.bounds.right) / 2,
      y: (node.bounds.top + node.bounds.bottom) / 2,
    };
    const base = entryKey(name, at.x, at.y);
    const copy = (seen.get(base) ?? 0) + 1;
    seen.set(base, copy);
    const key = copy === 1 ? base : `${base}#${copy}`;
    const degrees = node.angle != null ? Math.round((node.angle * 180) / Math.PI) : 0;

    const entry: ScheduleEntry = {
      key,
      id: node.id,
      name,
      x: at.x,
      y: at.y,
      width: node.bounds.right - node.bounds.left,
      height: node.bounds.bottom - node.bounds.top,
      rotation: ((degrees % 360) + 360) % 360,
      data: data?.[key],
    };

    let group = groups.get(name);
    if (!group) groups.set(name, (group = { name, count: 0, entries: [] }));
    group.count++;
    group.entries.push(entry);
    total++;
  }

  return {
    groups: [...groups.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    total,
  };
}

/** Each turned item's own width and depth, as drawn before its turn. */
export function ownSizes(scene: Scene): Map<number, { width: number; height: number }> {
  const boxes = new Map<number, [number, number, number, number]>();
  for (const prim of scene.primitives) {
    const id = prim.selectId;
    const turn = scene.turns?.[id];
    if (!turn || prim.type === 'text' || prim.type === 'dimension' || !prim.pts) continue;
    const c = Math.cos(-turn);
    const s = Math.sin(-turn);
    const box = boxes.get(id) ?? [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 1 < prim.pts.length; i += 2) {
      const x = prim.pts[i]! * c - prim.pts[i + 1]! * s;
      const y = prim.pts[i]! * s + prim.pts[i + 1]! * c;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    boxes.set(id, box);
  }
  return new Map([...boxes].filter(([, b]) => Number.isFinite(b[0])).map(([id, b]) => [id, { width: b[2] - b[0], height: b[3] - b[1] }]));
}

/** Fields the schedule offers beyond position — the ones this trade uses. */
export const SCHEDULE_FIELDS = ['purpose', 'channel', 'circuit', 'weight', 'power', 'notes'] as const;

/**
 * Where a placed item came from, set by the assistant that placed it
 * (evidence tool): "guess", or "photo: IMG_0586, left of the steps". Kept with
 * the schedule fields so it follows the item, but it is not a schedule column.
 */
export const SOURCE_FIELD = 'source';
export const ITEM_SOURCES = ['user', 'photo', 'pull sheet', 'drawing', 'guess'] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

/**
 * Renders the schedule as CSV.
 *
 * One row per placed item, positions in feet, so it opens straight into the
 * spreadsheet the shop already works from. Optional AFF elevations (same keys
 * as DXF INSERT Z) become an AFF (ft) column for hang / flown work.
 */
export function scheduleToCsv(
  schedule: Schedule,
  elevations?: Map<string, number> | Record<string, number>,
  /** The items' own sizes (ownSizes): without them a turned item shows its box on the sheet. */
  sizes?: Map<number, { width: number; height: number }>,
): string {
  const escape = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const elevOf = (key: string): number | undefined => {
    if (!elevations) return undefined;
    if (elevations instanceof Map) return elevations.get(key);
    return elevations[key];
  };
  const header = [
    'Item',
    'X (ft)',
    'Y (ft)',
    'Width (ft)',
    'Depth (ft)',
    'Rotation',
    'AFF (ft)',
    ...SCHEDULE_FIELDS,
  ];
  const rows = [header.join(',')];

  for (const group of schedule.groups) {
    for (const entry of group.entries) {
      const aff = elevOf(entry.key);
      const size = (entry.id != null ? sizes?.get(entry.id) : undefined) ?? entry;
      rows.push(
        [
          escape(entry.name),
          (entry.x / UNITS_PER_FOOT).toFixed(2),
          (entry.y / UNITS_PER_FOOT).toFixed(2),
          (size.width / UNITS_PER_FOOT).toFixed(2),
          (size.height / UNITS_PER_FOOT).toFixed(2),
          `${entry.rotation}`,
          aff != null && Number.isFinite(aff) ? (aff / UNITS_PER_FOOT).toFixed(2) : '',
          ...SCHEDULE_FIELDS.map((f) => escape(entry.data?.[f] ?? '')),
        ].join(','),
      );
    }
  }

  return rows.join('\n');
}

/** Summary counts, the form a production manager actually reads. */
export function scheduleSummaryCsv(schedule: Schedule): string {
  const escape = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = ['Item,Count'];
  for (const group of schedule.groups) rows.push(`${escape(group.name)},${group.count}`);
  rows.push(`TOTAL,${schedule.total}`);
  return rows.join('\n');
}
