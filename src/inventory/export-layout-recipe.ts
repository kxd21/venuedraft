/**
 * An open plan as a layout recipe: every chair and table where it stands, the
 * stages, the gear and the labels. Places are measured from the middle of the
 * room, so the layout lands right in a room drawn anywhere on the sheet.
 */

import type { RVDocument, RVNode } from '../format/rv.js';
import { UNITS_PER_FOOT, UNITS_PER_INCH, walk } from '../format/rv.js';
import { planIdentity } from '../format/plan-skeleton.js';
import { deriveRoom, roomBounds } from '../format/room.js';
import type { PlacedItem } from '../format/definition.js';
import { frontFromTurn, minAreaRect } from '../format/footprint.js';
import { classify } from './classify.js';
import { isChairName } from '../format/table-ops.js';
import type { StageBuild } from '../format/stage.js';
import {
  LAYOUT_RECIPE_FORMAT,
  LAYOUT_RECIPE_VERSION,
  type LayoutRecipe,
  type LayoutRecipeGear,
  type LayoutRecipeLabel,
  type LayoutRecipeSeatingBlock,
  type LayoutRecipeStage,
} from './layout-recipe.js';

const FONT = /^(Arial|Times|Courier|Helvetica|Tahoma|Verdana|Symbol)/i;
/** The text of a dimension line: 60' 0", 60 ft 0 in, 18.3 m. */
const MEASURE = /^\d+(?:\.\d+)?\s*(?:'|′|ft|m|cm|mm)(?:[\s-]*\d+(?:[\s.\/]\d+)*\s*(?:"|″|in))?$/i;
/** Names this app gives the stages and stairs it builds. */
const STAGE_PIECE = /^(?:Stairs · )?(?:Tiered stage|Stage) (\d+)' x (\d+)'(?: x (\d+)")?$/;

const ft = (units: number) => Math.round((units / UNITS_PER_FOOT) * 1000) / 1000;
type Spot = [number, number, number];
/** Plans keep a clockwise turn; recipes turn the way angles do on paper. */
const turnOf = (item: PlacedItem) => (Math.round((360 - item.rotation) * 10) / 10) % 360;

/**
 * Pieces drawn at another angle than their saved turn says: plans built by AI
 * before 1.4 kept the turn mirrored. The layout goes by the drawing, or chairs
 * set round a table come back facing away from it. Chairs drawn at a table
 * face the table.
 */
function drawnTurns(doc: RVDocument, items: PlacedItem[]): PlacedItem[] {
  const nodes = new Map<number, RVNode>();
  for (const node of walk(doc)) nodes.set(node.id, node);
  const tables = items.filter((item) => kindOf(item.name) === 'table');
  return items.map((item) => {
    if (Math.round(item.rotation * 10) % 900 === 0) return item;
    const node = nodes.get(item.nodeId);
    const points: Array<[number, number]> = [];
    for (const part of node ? walk({ ...doc, roots: [node] }) : []) {
      if (part === node) continue;
      for (const q of part.cls === 'RVSegmentArc' ? part.points.slice(-4) : part.points) points.push([q.x, q.y]);
    }
    if (points.length < 4) return item;
    const along = minAreaRect(points).angle;
    const turn = (-item.rotation * Math.PI) / 180;
    if (frontFromTurn(turn, along, 0) != null || frontFromTurn(-turn, along, 0) == null) return item;
    let rotation = 360 - item.rotation;
    if (kindOf(item.name) === 'chair') {
      const near = tables
        .map((t) => ({ dx: t.x - item.x, dy: t.y - item.y, gap: Math.hypot(t.x - item.x, t.y - item.y) - Math.max(t.width, t.depth) / 2 }))
        .sort((a, b) => a.gap - b.gap)[0];
      const facing = (rotation * Math.PI) / 180;
      if (near && near.gap < 3 * UNITS_PER_FOOT && Math.sin(facing) * near.dx + Math.cos(facing) * near.dy < 0) rotation = (rotation + 180) % 360;
    }
    return { ...item, rotation };
  });
}

/** What kind of piece a name is, as far as seating goes. */
function kindOf(name: string): 'chair' | 'table' | 'other' {
  const category = classify(name).category;
  if (category === 'table-round' || category === 'table-rect') return 'table';
  return category === 'chair' || isChairName(name) ? 'chair' : 'other';
}

/** Splits the seating into blocks: each table kind with the chairs at it, then the loose chairs. */
function seatingBlocks(items: PlacedItem[], centre: { x: number; y: number }): { blocks: LayoutRecipeSeatingBlock[]; bare: PlacedItem[] } {
  const kinds = new Map<string, ReturnType<typeof kindOf>>();
  const kind = (name: string) => {
    if (!kinds.has(name)) kinds.set(name, kindOf(name));
    return kinds.get(name)!;
  };
  const chairs = items.filter((item) => kind(item.name) === 'chair');
  const tables = items.filter((item) => kind(item.name) === 'table');
  const spot = (item: PlacedItem): Spot => [ft(item.x - centre.x), ft(item.y - centre.y), turnOf(item)];
  const atTable = new Map<PlacedItem, PlacedItem[]>();
  const loose: PlacedItem[] = [];
  for (const chair of chairs) {
    let best: PlacedItem | undefined;
    let reach = 2 * UNITS_PER_FOOT;
    for (const table of tables) {
      const dx = Math.max(0, Math.abs(chair.x - table.x) - table.width / 2);
      const dy = Math.max(0, Math.abs(chair.y - table.y) - table.depth / 2);
      const gap = Math.hypot(dx, dy);
      if (gap < reach) {
        reach = gap;
        best = table;
      }
    }
    if (best) atTable.set(best, [...(atTable.get(best) ?? []), chair]);
    else loose.push(chair);
  }
  const blocks = new Map<string, LayoutRecipeSeatingBlock>();
  const block = (chair: string, table?: string): LayoutRecipeSeatingBlock => {
    const key = `${table ?? ''}|${chair}`;
    let made = blocks.get(key);
    if (!made) {
      made = { kind: 'placed', xFt: 0, yFt: 0, chair, ...(table ? { table, tablesAt: [] } : {}), chairsAt: [], expectCount: 0 };
      blocks.set(key, made);
    }
    return made;
  };
  for (const [table, seats] of atTable) {
    block(seats[0]!.name, table.name).tablesAt!.push(spot(table));
    for (const chair of seats) block(chair.name, table.name).chairsAt!.push(spot(chair));
  }
  for (const chair of loose) block(chair.name).chairsAt!.push(spot(chair));
  for (const made of blocks.values()) made.expectCount = made.chairsAt!.length;
  return { blocks: [...blocks.values()], bare: tables.filter((t) => !atTable.has(t)) };
}

/** Stages by their drawn footprint; the levels and stairs come from the last build when it is that stage. */
function stagesOf(items: PlacedItem[], centre: { x: number; y: number }, build: StageBuild | null | undefined): LayoutRecipeStage[] {
  const decks = items.filter((item) => STAGE_PIECE.test(item.name) && !item.name.startsWith('Stairs'));
  const flights = items.filter((item) => item.name.startsWith('Stairs · '));
  const span = build?.levels.length
    ? {
        width: Math.max(...build.levels.map((l) => l.x + l.width)) - Math.min(...build.levels.map((l) => l.x)),
        depth: Math.max(...build.levels.map((l) => l.y + l.depth)) - Math.min(...build.levels.map((l) => l.y)),
      }
    : null;
  return decks.map((deck) => {
    const [, , , height] = STAGE_PIECE.exec(deck.name)!;
    const at = { xFt: ft(deck.x - deck.width / 2 - centre.x), yFt: ft(deck.y - deck.depth / 2 - centre.y), widthFt: ft(deck.width), depthFt: ft(deck.depth) };
    const same = span && Math.abs(span.width - deck.width) < 6 * UNITS_PER_INCH && Math.abs(span.depth - deck.depth) < 6 * UNITS_PER_INCH;
    const edges = new Set<'left' | 'right' | 'front' | 'back'>();
    for (const f of flights) {
      const dx = f.x - deck.x;
      const dy = f.y - deck.y;
      if (Math.abs(dx) > deck.width / 2 + 6 * UNITS_PER_FOOT || Math.abs(dy) > deck.depth / 2 + 6 * UNITS_PER_FOOT) continue;
      if (Math.abs(dx) > deck.width / 2) edges.add(dx < 0 ? 'left' : 'right');
      // The builder's front is the audience side, up the page.
      else edges.add(dy > 0 ? 'front' : 'back');
    }
    const levels = same ? build!.levels.map((l) => ({ depthFt: ft(l.depth), heightIn: Math.round(l.height / UNITS_PER_INCH) })) : [];
    // Turned half way round, what was its front level is now at the back.
    if (Math.round(deck.rotation / 90) % 4 === 2) levels.reverse();
    return {
      ...at,
      heightIn: levels[0]?.heightIn ?? (height ? Number(height) : 24),
      ...(levels.length === 2 ? { depthFt: levels[0]!.depthFt, back: levels[1]! } : levels.length > 2 ? { levels } : {}),
      ...(same && build!.ramps.length ? { ramps: [...new Set(build!.ramps.map((r) => r.edge))] } : {}),
      ...(same && build!.rails.length ? { rails: [...new Set(build!.rails.map((r) => r.edge))] } : {}),
      stairs: [...edges],
    };
  });
}

/** What a saved layout is filed under in the template library. */
function setupOf(blocks: LayoutRecipeSeatingBlock[]): string | undefined {
  const seated = [...blocks].sort((a, b) => b.expectCount - a.expectCount)[0];
  if (!seated) return undefined;
  if (!seated.tablesAt?.length) return 'Theater';
  if (classify(seated.table!).category === 'table-round') return 'Banquet';
  // Round a boardroom table people face each other; in a classroom, the front.
  return new Set(seated.chairsAt!.map(([, , turn]) => Math.round(turn / 45) % 8)).size > 1 ? 'Boardroom' : 'Classroom';
}

/** What is kept beside a piece of gear on the plan and goes along with a layout. */
export type GearExtras = Pick<LayoutRecipeGear, 'led' | 'elevationFt'>;

export function exportLayoutRecipe(doc: RVDocument, items: PlacedItem[], build?: StageBuild | null, extras?: Map<number, GearExtras>): LayoutRecipe {
  items = drawnTurns(doc, items);
  const identity = planIdentity(doc) ?? { event: '', venue: '', date: '', contact: '' };
  const derived = deriveRoom(doc);
  const bounds = derived.source !== 'none' ? roomBounds(derived.room) : null;
  const centre = bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : { x: 0, y: 0 };
  const { blocks: seating, bare } = seatingBlocks(items, centre);
  const chairTotal = seating.reduce((n, block) => n + block.expectCount, 0);

  const gear: LayoutRecipeGear[] = [...bare, ...items.filter((item) => kindOf(item.name) === 'other' && !STAGE_PIECE.test(item.name))].map((item) => {
    const turned = Math.round(item.rotation / 90) % 2 !== 0;
    return {
      name: item.name,
      xFt: ft(item.x - centre.x),
      yFt: ft(item.y - centre.y),
      ...(item.rotation ? { angleDeg: turnOf(item) } : {}),
      // Sized as it lies unturned, for a library that does not have the item.
      ...(item.width > 0 && item.depth > 0 ? { widthFt: ft(turned ? item.depth : item.width), depthFt: ft(turned ? item.width : item.depth) } : {}),
      ...extras?.get(item.nodeId),
    };
  });

  const labels: LayoutRecipeLabel[] = [];
  for (const node of walk(doc)) {
    if (node.cls !== 'RVLabel') continue;
    const text = (node.labels.find((l) => l && !FONT.test(l)) ?? '').trim();
    // The room's own dimensions are drawn again with the room.
    if (!text || MEASURE.test(text)) continue;
    const at = node.points[0] ?? {
      x: (node.bounds.left + node.bounds.right) / 2,
      y: (node.bounds.top + node.bounds.bottom) / 2,
    };
    labels.push({ text, xFt: ft(at.x - centre.x), yFt: ft(at.y - centre.y) });
  }

  return {
    format: LAYOUT_RECIPE_FORMAT,
    version: LAYOUT_RECIPE_VERSION,
    setup: setupOf(seating),
    identity: {
      event: identity.event || undefined,
      venue: identity.venue || undefined,
      date: identity.date || undefined,
      roomLabel: derived.room.name || undefined,
      capacityGuests: chairTotal > 0 ? chairTotal : undefined,
    },
    room: bounds ? { widthFt: ft(bounds.maxX - bounds.minX), depthFt: ft(bounds.maxY - bounds.minY) } : undefined,
    stage: stagesOf(items, centre, build),
    seating,
    gear: gear.slice(0, 2000),
    labels: labels.slice(0, 1000),
    expectations: { chairs: chairTotal },
  };
}
