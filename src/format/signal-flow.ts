/**
 * The signal flow drawing: the patch list as a block diagram.
 *
 * This follows how Scott draws a show in H2R Gear, which is what the crew
 * already reads: each device is a block with its inputs listed down the left
 * and its outputs down the right, devices sit in tinted areas (Video World,
 * FOH, Stage...), cables are colored by type, and a dark legend in the top
 * right says which color is which. Signal reads left to right: sources first,
 * then switching, then screens and records.
 *
 * Pure SVG text with no DOM, so main (the crew packet), the renderer and the
 * tests all draw the same picture.
 */

import { deviceKey, patchColor, patchDevices, canonicalType, type PatchList } from './patch.js';

export interface SignalFlowOptions {
  title?: string;
  /** Subtitle under the title, like the job number. */
  subtitle?: string;
}

export interface SignalFlowDrawing {
  svg: string;
  width: number;
  height: number;
  devices: number;
  cables: number;
  zones: string[];
}

const BLOCK_W = 176;
const HEADER_H = 22;
const PORT_H = 13;
const COL_GAP = 96;
const ROW_GAP = 18;
const LANE_PAD = 16;
const LANE_HEAD = 22;
const LANE_GAP = 22;
const MARGIN = 28;
const TOP = 70;

/** Soft area tints like Scott's: each area gets its own, with a stronger band on top. */
const ZONE_TINTS: Array<{ fill: string; band: string }> = [
  { fill: '#f6dede', band: '#e58f8f' },
  { fill: '#ebe3f7', band: '#b39ddb' },
  { fill: '#dff1e5', band: '#7cc596' },
  { fill: '#f8e2ec', band: '#e991b5' },
  { fill: '#e9e9e9', band: '#a6a6a6' },
  { fill: '#e1ecf7', band: '#8fb3dd' },
  { fill: '#f7eedb', band: '#dcb468' },
];

const esc = (text: string): string =>
  text.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] ?? c);

/** Fits a label to a width in px at roughly 0.56 em per character. */
function clip(text: string, widthPx: number, fontPx: number): string {
  const max = Math.max(3, Math.floor(widthPx / (fontPx * 0.56)));
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

interface Block {
  key: string;
  name: string;
  zone: string;
  inputs: string[];
  outputs: string[];
  rank: number;
  x: number;
  y: number;
  h: number;
}

interface Edge {
  from: string;
  out: string;
  to: string;
  in: string;
  type: string;
  count: number;
}

/**
 * How far along the chain each device sits: sources 0, then one more than the
 * furthest device feeding it. Loops are common (a monitor feeds a converter
 * that feeds the switcher that feeds the monitor), so the cables that close a
 * loop are found first with a walk from the sources and left out of the count;
 * they are still drawn, just routed back around.
 */
function ranks(keys: string[], edges: Edge[]): { rank: Map<string, number>; back: Set<Edge> } {
  const outs = new Map<string, Edge[]>(keys.map((k) => [k, []]));
  const fed = new Set<string>();
  for (const e of edges) {
    if (e.from === e.to) continue;
    outs.get(e.from)?.push(e);
    fed.add(e.to);
  }
  const back = new Set<Edge>();
  const state = new Map<string, 1 | 2>();
  const visit = (k: string) => {
    state.set(k, 1);
    for (const e of outs.get(k) ?? []) {
      const s = state.get(e.to);
      if (s === 1) back.add(e);
      else if (!s) visit(e.to);
    }
    state.set(k, 2);
  };
  for (const k of keys.filter((k) => !fed.has(k))) if (!state.get(k)) visit(k);
  for (const k of keys) if (!state.get(k)) visit(k);

  const rank = new Map(keys.map((k) => [k, 0]));
  const forward = edges.filter((e) => e.from !== e.to && !back.has(e));
  for (let pass = 0; pass < keys.length; pass++) {
    let changed = false;
    for (const e of forward) {
      const next = (rank.get(e.from) ?? 0) + 1;
      if (next > (rank.get(e.to) ?? 0)) {
        rank.set(e.to, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  // Pull each device as far right as its first output allows, so a source
  // that only feeds the last column doesn't leave a long empty cable.
  for (let pass = 0; pass < keys.length; pass++) {
    let changed = false;
    for (const k of keys) {
      const targets = forward.filter((e) => e.from === k).map((e) => rank.get(e.to) ?? 0);
      if (!targets.length) continue;
      const want = Math.min(...targets) - 1;
      if (want > (rank.get(k) ?? 0)) {
        rank.set(k, want);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return { rank, back };
}

export function signalFlowSvg(list: PatchList, options: SignalFlowOptions = {}): SignalFlowDrawing {
  const devices = patchDevices(list);
  const zoneOf = new Map<string, string>();
  for (const d of list.devices ?? []) {
    const zone = d.zone?.trim();
    if (zone) zoneOf.set(deviceKey(d.name), zone);
  }

  const edgeMap = new Map<string, Edge>();
  for (const c of list.cables) {
    const from = deviceKey(c.from.item);
    const to = deviceKey(c.to.item);
    if (!from || !to) continue;
    const type = canonicalType(c.type) || 'Other';
    const id = [from, c.from.port.trim(), to, c.to.port.trim(), type].join('\u0000');
    const known = edgeMap.get(id);
    if (known) known.count++;
    else edgeMap.set(id, { from, out: c.from.port.trim(), to, in: c.to.port.trim(), type, count: 1 });
  }
  const edges = [...edgeMap.values()];

  const keys = devices.map((d) => deviceKey(d.name));
  const { rank, back } = ranks(keys, edges);
  const anyZone = zoneOf.size > 0;
  const blocks: Block[] = devices.map((d) => {
    const key = deviceKey(d.name);
    const rows = Math.max(1, d.inputs.length, d.outputs.length);
    return {
      key,
      name: d.name,
      zone: zoneOf.get(key) ?? (anyZone ? 'Other' : ''),
      inputs: d.inputs,
      outputs: d.outputs,
      rank: rank.get(key) ?? 0,
      x: 0,
      y: 0,
      h: HEADER_H + rows * PORT_H + 11,
    };
  });

  // Areas, in the order their signal first appears; "Other" always last.
  const zoneRank = new Map<string, number>();
  for (const b of blocks) zoneRank.set(b.zone, Math.min(zoneRank.get(b.zone) ?? Infinity, b.rank));
  const zones = [...zoneRank.keys()].sort((a, b) => {
    if (a === 'Other') return 1;
    if (b === 'Other') return -1;
    return (zoneRank.get(a)! - zoneRank.get(b)!) || a.localeCompare(b);
  });

  const columns = Math.max(1, ...blocks.map((b) => b.rank + 1));
  const types = [...new Set(edges.map((e) => e.type))];
  const legendH = 18 + types.length * 18;
  const LEGEND_TOP = 16;
  const lanes: Array<{ zone: string; y: number; h: number; tint: (typeof ZONE_TINTS)[number] }> = [];
  // The legend sits in the top right corner; the areas start below it.
  let y = types.length ? Math.max(TOP, LEGEND_TOP + legendH + 14) : TOP;
  zones.forEach((zone, zi) => {
    const members = blocks.filter((b) => b.zone === zone);
    const head = zone ? LANE_HEAD : 0;
    let laneH = 0;
    for (let col = 0; col < columns; col++) {
      let cy = y + head + LANE_PAD;
      const inCol = members
        .filter((b) => b.rank === col)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      for (const b of inCol) {
        b.x = MARGIN + LANE_PAD + col * (BLOCK_W + COL_GAP);
        // On one grid in every column, so an input line and an output line never share a height.
        b.y = Math.ceil(cy / PORT_H) * PORT_H;
        cy = b.y + b.h + ROW_GAP;
      }
      laneH = Math.max(laneH, cy - y);
    }
    laneH = Math.max(laneH + LANE_PAD - ROW_GAP, head + 60);
    lanes.push({ zone, y, h: laneH, tint: ZONE_TINTS[zi % ZONE_TINTS.length]! });
    y += laneH + LANE_GAP;
  });

  const width = MARGIN * 2 + LANE_PAD * 2 + columns * BLOCK_W + (columns - 1) * COL_GAP + 80;
  const height = Math.max(y - LANE_GAP + MARGIN, TOP + legendH + MARGIN);

  const byKey = new Map(blocks.map((b) => [b.key, b]));
  const inY = (b: Block, i: number) => b.y + HEADER_H + 4 + Math.max(0, i) * PORT_H + PORT_H / 2;
  // Half a row lower than the inputs, see the grid above.
  const outY = (b: Block, i: number) => inY(b, i) + PORT_H / 2;

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="-apple-system, 'Helvetica Neue', Arial, sans-serif">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#f7f8fa"/>`,
  );
  if (options.title) {
    out.push(`<text x="${MARGIN}" y="34" font-size="20" font-weight="700" fill="#111">${esc(options.title)}</text>`);
  }
  if (options.subtitle) {
    out.push(`<text x="${MARGIN}" y="54" font-size="12" fill="#555">${esc(options.subtitle)}</text>`);
  }

  // Areas.
  for (const lane of lanes) {
    if (!lane.zone) continue;
    const lw = width - MARGIN * 2;
    out.push(
      `<rect x="${MARGIN}" y="${lane.y}" width="${lw}" height="${lane.h}" rx="3" fill="${lane.tint.fill}"/>`,
      `<rect x="${MARGIN}" y="${lane.y}" width="${lw}" height="5" rx="2" fill="${lane.tint.band}"/>`,
      `<text x="${MARGIN + 10}" y="${lane.y + 18}" font-size="11" font-weight="600" fill="#333">${esc(lane.zone)}</text>`,
    );
  }

  // Cables first, so blocks sit on top of them. Each column gap gets its own
  // set of vertical tracks so parallel cables don't draw on top of each other.
  const tracks = new Map<number, number>();
  const rows = blocks.flatMap((b) => [...b.inputs.map((_, i) => inY(b, i)), ...b.outputs.map((_, i) => outY(b, i))]);
  const channels: Array<{ y: number; from: number; to: number }> = [];
  /** A height a cable can pass the columns between two devices at, clear of their blocks and of other cables. */
  const channelFor = (from: number, to: number, near: number): number => {
    const between = blocks.filter((b) => b.rank > from && b.rank < to);
    const clear = (at: number) =>
      at > TOP &&
      !between.some((b) => at > b.y - 5 && at < b.y + b.h + 5) &&
      !rows.some((r) => Math.abs(r - at) < 2) &&
      !channels.some((c) => Math.abs(c.y - at) < 4 && c.from < to && c.to > from);
    for (let step = 0; step < height; step += 2) {
      for (const at of [near + step, near - step]) {
        if (!clear(at)) continue;
        channels.push({ y: at, from, to });
        return at;
      }
    }
    return near;
  };
  edges.forEach((e) => {
    const a = byKey.get(e.from);
    const b = byKey.get(e.to);
    if (!a || !b) return;
    const color = patchColor(e.type);
    const x1 = a.x + BLOCK_W;
    const y1 = outY(a, a.outputs.indexOf(e.out));
    const x2 = b.x;
    const y2 = inY(b, b.inputs.indexOf(e.in));
    const gap = Math.round(x1);
    const n = tracks.get(gap) ?? 0;
    tracks.set(gap, n + 1);
    const lane = 8 + (n % 10) * 7;
    let d: string;
    if (!back.has(e) && b.rank > a.rank + 1) {
      // Past other columns: between their blocks, then down to the port in the last gap.
      const last = b.x - COL_GAP;
      const m = tracks.get(Math.round(last)) ?? 0;
      tracks.set(Math.round(last), m + 1);
      const at = channelFor(a.rank, b.rank, y1);
      d = `M${x1} ${y1} H${x1 + lane} V${at} H${last + 8 + (m % 10) * 7} V${y2} H${x2}`;
    } else if (!back.has(e) && x2 > x1 + 4) {
      const mx = Math.min(x1 + lane, x2 - 6);
      d = `M${x1} ${y1} H${mx} V${y2} H${x2}`;
    } else {
      // Feeding back to an earlier column: go out, round below, and come in from the left.
      const below = Math.max(a.y + a.h, b.y + b.h) + 6 + (n % 6) * 4;
      d = `M${x1} ${y1} H${x1 + lane} V${below} H${x2 - lane} V${y2} H${x2}`;
    }
    const w = e.count > 1 ? 2 : 1.3;
    out.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round"/>`);
    if (e.count > 1) {
      out.push(
        `<text x="${x2 - 4}" y="${y2 - 3}" font-size="8" text-anchor="end" fill="${color}" font-weight="700">×${e.count}</text>`,
      );
    }
  });

  // Device blocks.
  for (const b of blocks) {
    out.push(
      `<g>`,
      `<rect x="${b.x}" y="${b.y}" width="${BLOCK_W}" height="${b.h}" rx="3" fill="#ffffff" stroke="#9aa0a6" stroke-width="0.8"/>`,
      `<rect x="${b.x}" y="${b.y}" width="${BLOCK_W}" height="${HEADER_H}" rx="3" fill="#1d1d1f"/>`,
      `<rect x="${b.x}" y="${b.y + HEADER_H - 3}" width="${BLOCK_W}" height="3" fill="#1d1d1f"/>`,
      `<text x="${b.x + BLOCK_W / 2}" y="${b.y + 15}" font-size="10" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(clip(b.name.toUpperCase(), BLOCK_W - 10, 10))}</text>`,
    );
    b.inputs.forEach((port, i) => {
      const py = inY(b, i);
      out.push(
        `<circle cx="${b.x}" cy="${py}" r="2" fill="#5f6368"/>`,
        `<text x="${b.x + 6}" y="${py + 3}" font-size="8" fill="#333">${esc(clip(port, BLOCK_W / 2 - 10, 8))}</text>`,
      );
    });
    b.outputs.forEach((port, i) => {
      const py = outY(b, i);
      out.push(
        `<circle cx="${b.x + BLOCK_W}" cy="${py}" r="2" fill="#5f6368"/>`,
        `<text x="${b.x + BLOCK_W - 6}" y="${py + 3}" font-size="8" fill="#333" text-anchor="end">${esc(clip(port, BLOCK_W / 2 - 10, 8))}</text>`,
      );
    });
    out.push(`</g>`);
  }

  // Legend, top right, dark like H2R's.
  if (types.length) {
    const lw = 128;
    const lx = width - MARGIN - lw;
    const ly = LEGEND_TOP;
    out.push(`<rect x="${lx}" y="${ly}" width="${lw}" height="${legendH}" rx="6" fill="#1d1d1f"/>`);
    types.forEach((t, i) => {
      const yy = ly + 18 + i * 18;
      out.push(
        `<line x1="${lx + 12}" y1="${yy - 4}" x2="${lx + 34}" y2="${yy - 4}" stroke="${patchColor(t)}" stroke-width="2.5"/>`,
        `<text x="${lx + 42}" y="${yy}" font-size="11" fill="#ffffff">${esc(t)}</text>`,
      );
    });
  }

  out.push('</svg>');
  return {
    svg: out.join(''),
    width,
    height,
    devices: blocks.length,
    cables: list.cables.length,
    zones: zones.filter(Boolean),
  };
}
