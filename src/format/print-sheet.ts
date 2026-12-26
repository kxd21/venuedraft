/**
 * The printed sheet: where the drawing, the legend and the title block go.
 *
 * One layout for everything that has an opinion about the page. The PDF, the
 * preview in the print window, the "largest scale that fits" choice and the
 * AI's export all read it, so none of them can promise a sheet another one
 * does not make. It used to be four sets of numbers: the window left out the
 * two feet drawn around the plan and the notes beside it, said "fits", and the
 * PDF came out as two pages.
 *
 * Pure: no Electron and no DOM, so tools/print-sheet-test.ts can check it.
 */

import { formatLength, type UnitSystem } from './units.js';
import { DRAWING_BORDER, fitInchesPerFoot, PAPER_SIZES, SHEET_MARGIN, SHEET_TITLE_BLOCK, sheetFrame } from './style.js';

export interface SheetLegendEntry {
  layer: string;
  name: string;
  count: number;
}

export interface PrintSheetInput {
  svg: string;
  /** The plan's name, without its file extension or "VD." prefix. */
  title: string;
  /** The show's name, when it is not simply the plan's name again. */
  show?: string;
  /** A free line typed for this issue ("For approval"). */
  subtitle?: string;
  jobNumber?: string;
  venue?: string;
  contact?: string;
  drawnBy?: string;
  revision?: string;
  legend?: SheetLegendEntry[];
  /** Room size and clear height, in logical units (tenths of an inch). */
  roomWidth?: number;
  roomHeight?: number;
  ceilingHeight?: number;
  /** The units the room size is printed in; feet when not given. */
  units?: UnitSystem;
  scale: string;
  paper: string;
  landscape: boolean;
  printedOn: string;
}

export const PRINT_SCALE_LIST = [
  { id: '1/16', label: '1/16" = 1\'-0"', inchesPerFoot: 1 / 16 },
  { id: '3/32', label: '3/32" = 1\'-0"', inchesPerFoot: 3 / 32 },
  { id: '1/8', label: '1/8" = 1\'-0"', inchesPerFoot: 1 / 8 },
  { id: '3/16', label: '3/16" = 1\'-0"', inchesPerFoot: 3 / 16 },
  { id: '1/4', label: '1/4" = 1\'-0"', inchesPerFoot: 1 / 4 },
  { id: 'fit', label: 'Fit to page', inchesPerFoot: 0 },
] as const;

/** White space kept between the drawing and the frame around it, in inches. */
const PAD = 0.1;
const EPS = 1e-4;

/* ── The legend ──────────────────────────────────────────────────────────── */

const LEGEND_LINE = 0.128;
const LEGEND_COLUMN = 2.15;
const LEGEND_GAP = 0.15;
const LEGEND_HEAD = 0.2;
/** Characters of a name that surely fit one line of a column. */
const LEGEND_CHARS = 32;

type LegendRow = { kind: 'layer' | 'item' | 'more'; text: string; count?: number; lines: number };

function wrappedLines(name: string): number {
  // Counted the way the browser breaks it: whole words, one long word on its own.
  let lines = 1;
  let used = 0;
  for (const word of name.split(/\s+/)) {
    const length = Math.min(word.length, LEGEND_CHARS);
    if (used && used + 1 + length > LEGEND_CHARS) {
      lines++;
      used = length;
    } else used += (used ? 1 : 0) + length;
  }
  return lines;
}

function legendRows(entries: SheetLegendEntry[]): LegendRow[] {
  const rows: LegendRow[] = [];
  let layer: string | null = null;
  for (const entry of entries) {
    if (entry.layer !== layer) {
      layer = entry.layer;
      rows.push({ kind: 'layer', text: layer, lines: 1 });
    }
    rows.push({ kind: 'item', text: entry.name, count: entry.count, lines: wrappedLines(entry.name) });
  }
  return rows;
}

/**
 * Pours the rows into columns of `lines` lines. A heading never sits alone at
 * the foot of a column. What does not fit is counted on the last line rather
 * than dropped without a word.
 */
function pourLegend(rows: LegendRow[], columns: number, lines: number): { columns: LegendRow[][]; hidden: number } {
  const out: LegendRow[][] = [[]];
  let used = 0;
  let at = 0;
  for (; at < rows.length; at++) {
    const row = rows[at]!;
    const need = row.kind === 'layer' ? row.lines + (rows[at + 1]?.lines ?? 0) : row.lines;
    if (used + need > lines) {
      if (out.length >= columns) break;
      out.push([]);
      used = 0;
      if (need > lines) break;
    }
    out[out.length - 1]!.push(row);
    used += row.lines;
  }
  let hidden = rows.slice(at).filter((row) => row.kind === 'item').length;
  if (hidden) {
    const last = out[out.length - 1]!;
    let filled = last.reduce((sum, row) => sum + row.lines, 0);
    while (last.length && (filled + 1 > lines || last[last.length - 1]!.kind === 'layer')) {
      const dropped = last.pop()!;
      filled -= dropped.lines;
      if (dropped.kind === 'item') hidden++;
    }
    last.push({ kind: 'more', text: `+${hidden} more on the pull sheet`, lines: 1 });
  }
  return { columns: out, hidden };
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PlacedLegend extends Box {
  columns: LegendRow[][];
  hidden: number;
}

const columnsIn = (width: number) => Math.max(0, Math.floor((width + LEGEND_GAP + EPS) / (LEGEND_COLUMN + LEGEND_GAP)));
const linesIn = (height: number) => Math.max(0, Math.floor((height - LEGEND_HEAD + EPS) / LEGEND_LINE));
const legendWidth = (columns: number) => columns * LEGEND_COLUMN + (columns - 1) * LEGEND_GAP;

/** The legend in a box: as few columns as hold it for a side strip, as few lines for a strip below. */
function legendInBox(rows: LegendRow[], box: Box, place: 'side' | 'below'): PlacedLegend | null {
  const most = columnsIn(box.width);
  const lines = linesIn(box.height);
  if (!most || lines < 2) return null;
  let poured = pourLegend(rows, most, lines);
  let tall = lines;
  if (!poured.hidden) {
    if (place === 'side') {
      for (let columns = 1; columns < most; columns++) {
        const fewer = pourLegend(rows, columns, lines);
        if (!fewer.hidden) {
          poured = fewer;
          break;
        }
      }
    } else {
      for (let fewer = 2; fewer < lines; fewer++) {
        const shorter = pourLegend(rows, most, fewer);
        if (!shorter.hidden) {
          poured = shorter;
          tall = fewer;
          break;
        }
      }
    }
  }
  const width = legendWidth(poured.columns.length);
  const usedLines = Math.min(tall, Math.max(...poured.columns.map((column) => column.reduce((n, row) => n + row.lines, 0))));
  const height = LEGEND_HEAD + usedLines * LEGEND_LINE;
  return place === 'side'
    ? { x: box.x + box.width - width, y: box.y, width, height, ...poured }
    : { x: box.x, y: box.y + box.height - height, width, height, ...poured };
}

/* ── The layout ──────────────────────────────────────────────────────────── */

export interface SheetPage {
  /** Where the drawing sits in the frame, in inches from the frame's inner corner. Absent on a legend-only sheet. */
  drawing?: Box;
  /** The part of the drawing on this sheet, as fractions of the whole. */
  part?: Box;
  legend?: PlacedLegend;
  /** Sheets that carry on from this one's edges, by number. */
  joins?: { left?: number; right?: number; top?: number; bottom?: number };
}

export interface SheetLayout {
  pages: SheetPage[];
  /** Real scale of the drawing on paper, in inches per foot. */
  inchesPerFoot: number;
  /** The whole drawing and its legend are on one sheet. */
  onePage: boolean;
  /** The whole drawing is on one sheet; the legend may have one of its own. */
  drawingFits: boolean;
}

/** How far a drawing may run into the space kept inside the frame, in inches a side. */
const BLEED = 0.09;

/**
 * How many sheets one direction takes, and which stretch of the drawing they
 * show. The drawing comes with an empty border around it; when only that border
 * and a hair more hang over the last sheet, the border is left off instead of
 * printing a nearly blank row of sheets. Nothing drawn is ever cut.
 */
function sheetsAlong(length: number, room: number, border: number): { count: number; start: number; end: number } {
  const count = Math.max(1, Math.ceil(length / room - EPS));
  const over = length - (count - 1) * room;
  if (count === 1 || over / 2 > border + BLEED) return { count, start: 0, end: length };
  return { count: count - 1, start: over / 2, end: length - over / 2 };
}

export function layoutSheets(options: {
  /** Drawing size in logical units, margins and notes included (the SVG's viewBox). */
  drawing: { width: number; height: number };
  paper: string;
  landscape: boolean;
  scale: string;
  legend?: SheetLegendEntry[];
}): SheetLayout {
  const frame = sheetFrame(options.paper, options.landscape);
  const rows = legendRows(options.legend ?? []);
  const { drawing } = options;
  const fixed = PRINT_SCALE_LIST.find((scale) => scale.id === options.scale)?.inchesPerFoot ?? 1 / 8;
  const whole: Box = { x: 0, y: 0, width: frame.width, height: frame.height };
  const centered = (box: Box, width: number, height: number): Box => ({
    x: box.x + Math.max(0, (box.width - width) / 2),
    y: box.y + Math.max(0, (box.height - height) / 2),
    width,
    height,
  });
  const all: Box = { x: 0, y: 0, width: 1, height: 1 };

  if (!fixed) {
    // Fit to page: whichever place for the legend leaves the drawing largest.
    const fitIn = (box: Box) => fitInchesPerFoot(drawing, box);
    let best: { box: Box; legend?: PlacedLegend; ipf: number } = { box: whole, ipf: fitIn(whole) };
    if (rows.length) {
      const tries: Array<{ box: Box; legend: PlacedLegend; ipf: number }> = [];
      const consider = (legend: PlacedLegend | null, place: 'side' | 'below') => {
        if (!legend) return;
        const box: Box =
          place === 'side'
            ? { x: 0, y: 0, width: frame.width - legend.width - LEGEND_GAP, height: frame.height }
            : { x: 0, y: 0, width: frame.width, height: frame.height - legend.height - LEGEND_GAP };
        if (box.width > 1 && box.height > 1) tries.push({ box, legend, ipf: fitIn(box) });
      };
      for (let columns = 1; columns <= 3; columns++) {
        const width = legendWidth(columns);
        if (width < frame.width * 0.6) consider(legendInBox(rows, { x: frame.width - width, y: 0, width, height: frame.height }, 'side'), 'side');
      }
      for (const share of [0.25, 0.4, 0.6]) {
        const height = frame.height * share;
        consider(legendInBox(rows, { x: 0, y: frame.height - height, width: frame.width, height }, 'below'), 'below');
      }
      tries.sort((a, b) => b.ipf - a.ipf);
      // A complete legend is worth a somewhat smaller drawing, not a tiny one.
      const complete = tries.find((entry) => !entry.legend.hidden);
      best = (complete && complete.ipf >= tries[0]!.ipf * 0.7 ? complete : tries[0]) ?? best;
    }
    const width = (drawing.width / 120) * best.ipf;
    const height = (drawing.height / 120) * best.ipf;
    return {
      pages: [{ drawing: centered(best.box, width, height), part: all, legend: best.legend }],
      inchesPerFoot: best.ipf,
      onePage: true,
      drawingFits: true,
    };
  }

  const width = (drawing.width / 120) * fixed;
  const height = (drawing.height / 120) * fixed;
  // A shade under the real border: line ends and arrowheads reach into it.
  const border = ((DRAWING_BORDER * 0.95) / 120) * fixed;
  const across = sheetsAlong(width, frame.width, border);
  const down = sheetsAlong(height, frame.height, border);
  // The outer edges take back what they can of the border, up to the frame.
  const slackX = Math.min(BLEED, across.start);
  const slackY = Math.min(BLEED, down.start);
  const legendSheet = (): SheetPage => ({ legend: legendInBox(rows, whole, 'side') ?? undefined });

  /** The legend in the room a drawing pushed to the top left leaves, beside or below it. */
  const beside = (usedWidth: number, usedHeight: number, clipped: boolean): { legend: PlacedLegend; place: 'side' | 'below' } | null => {
    const spareWidth = frame.width - usedWidth - LEGEND_GAP;
    const spareHeight = frame.height - usedHeight - LEGEND_GAP;
    const side = legendInBox(rows, { x: frame.width - spareWidth, y: 0, width: spareWidth, height: frame.height }, 'side');
    if (side && !side.hidden) return { legend: side, place: 'side' };
    const below = legendInBox(rows, { x: 0, y: frame.height - spareHeight, width: frame.width, height: spareHeight }, 'below');
    if (below && !below.hidden) return { legend: below, place: 'below' };
    if (!clipped) return null;
    const items = rows.filter((row) => row.kind === 'item').length;
    const better = [side && { legend: side, place: 'side' as const }, below && { legend: below, place: 'below' as const }]
      .filter((entry) => !!entry)
      .sort((a, b) => a.legend.hidden - b.legend.hidden)[0];
    // Half a legend, with the rest counted, still answers most questions; two lines of it do not.
    return better && better.legend.hidden <= items / 2 ? better : null;
  };

  if (across.count === 1 && down.count === 1) {
    const shownWidth = across.end - across.start;
    const shownHeight = down.end - down.start;
    const placed = rows.length ? beside(shownWidth, shownHeight, true) : null;
    const box: Box = !placed
      ? whole
      : placed.place === 'side'
        ? { ...whole, width: frame.width - placed.legend.width - LEGEND_GAP }
        : { ...whole, height: frame.height - placed.legend.height - LEGEND_GAP };
    const at = centered(box, shownWidth, shownHeight);
    const pages: SheetPage[] = [
      {
        drawing: { x: at.x - slackX, y: at.y - slackY, width: shownWidth + slackX * 2, height: shownHeight + slackY * 2 },
        part: {
          x: (across.start - slackX) / width,
          y: (down.start - slackY) / height,
          width: (shownWidth + slackX * 2) / width,
          height: (shownHeight + slackY * 2) / height,
        },
        legend: placed?.legend,
      },
    ];
    if (rows.length && !placed) pages.push(legendSheet());
    return { pages, inchesPerFoot: fixed, onePage: pages.length === 1, drawingFits: true };
  }

  // Too big for one sheet: tiles, each filled from its top left corner so the
  // sheets butt together, with the joined edges marked.
  const pages: SheetPage[] = [];
  for (let row = 0; row < down.count; row++) {
    for (let column = 0; column < across.count; column++) {
      const left = column === 0 ? slackX : 0;
      const top = row === 0 ? slackY : 0;
      const x = across.start + column * frame.width - left;
      const y = down.start + row * frame.height - top;
      const right = column === across.count - 1 ? across.end + slackX : across.start + (column + 1) * frame.width;
      const bottom = row === down.count - 1 ? down.end + slackY : down.start + (row + 1) * frame.height;
      const tileWidth = right - x;
      const tileHeight = bottom - y;
      const number = row * across.count + column + 1;
      pages.push({
        drawing: { x: 0 - left, y: 0 - top, width: tileWidth, height: tileHeight },
        part: { x: x / width, y: y / height, width: tileWidth / width, height: tileHeight / height },
        joins: {
          left: column > 0 ? number - 1 : undefined,
          right: column < across.count - 1 ? number + 1 : undefined,
          top: row > 0 ? number - across.count : undefined,
          bottom: row < down.count - 1 ? number + across.count : undefined,
        },
      });
    }
  }
  if (rows.length) {
    const last = pages[pages.length - 1]!;
    const placed = beside(last.drawing!.width, last.drawing!.height, false);
    if (placed) last.legend = placed.legend;
    else pages.push(legendSheet());
  }
  return { pages, inchesPerFoot: fixed, onePage: false, drawingFits: false };
}

/** The drawing's own extent, in logical units: the viewBox, which frames the notes too. */
export function svgBox(svg: string): { minX: number; minY: number; width: number; height: number } | null {
  const match = svg.match(/viewBox="\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*"/);
  if (!match) return null;
  const [minX, minY, width, height] = match.slice(1).map(Number) as [number, number, number, number];
  return width > 0 && height > 0 ? { minX, minY, width, height } : null;
}

/* ── The page ────────────────────────────────────────────────────────────── */

function feetInches(units?: number): string {
  if (!units) return '—';
  const total = Math.round(units / 10);
  const feet = Math.floor(total / 12);
  const inches = total - feet * 12;
  return inches === 0 ? `${feet}'` : `${feet}'-${inches}"`;
}

function escapeHtml(text: string): string {
  return text.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] ?? c);
}

const inches = (value: number) => `${Math.round(value * 10_000) / 10_000}in`;

function cell(label: string, value: string | undefined, className = ''): string {
  if (!value?.trim()) return '';
  return `<div class="${className}"><span class="k">${label}</span><span class="v">${escapeHtml(value.trim())}</span></div>`;
}

/**
 * Two rows, so everything a crew cites is on the sheet at every size. One row
 * ran off the right of a portrait page and squeezed the plan's name to nothing.
 */
function titleBlockHtml(request: PrintSheetInput, drawnAt: string, sheetLabel: string): string {
  const same = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const size = (units?: number) => (request.units === 'metric' && units ? formatLength(units, 'metric') : feetInches(units));
  const room =
    `${size(request.roomWidth)} × ${size(request.roomHeight)}` +
    (request.ceilingHeight ? ` × ${size(request.ceilingHeight)} ceiling` : '');
  return `<div class="title">
      <div class="row names">
        ${cell('Plan', request.title, 'plan')}
        ${same(request.show, request.title) ? '' : cell('Show', request.show)}
        ${cell('Venue', request.venue)}
        ${cell('Note', request.subtitle)}
        ${cell('Contact', request.contact)}
      </div>
      <div class="row facts">
        ${cell('Room', room)}
        ${cell('Scale', drawnAt)}
        ${cell('Job #', request.jobNumber)}
        ${cell('Drawn by', request.drawnBy, 'long')}
        ${cell('Rev', request.revision)}
        ${cell('Sheet', sheetLabel)}
        ${cell('Printed', request.printedOn)}
      </div>
    </div>`;
}

function legendHtml(legend: PlacedLegend): string {
  const columns = legend.columns
    .map(
      (rows) =>
        `<div class="lg-col">${rows
          .map((row) =>
            row.kind === 'item'
              ? `<div class="lg-row" style="height:${inches(row.lines * LEGEND_LINE)}"><b>${row.count}</b><span>${escapeHtml(row.text)}</span></div>`
              : `<div class="lg-${row.kind}">${escapeHtml(row.text)}</div>`,
          )
          .join('')}</div>`,
    )
    .join('');
  return (
    `<div class="legend" style="left:${inches(PAD + legend.x)};top:${inches(PAD + legend.y)};` +
    `width:${inches(legend.width)};height:${inches(legend.height)}">` +
    `<div class="lg-head">Legend</div><div class="lg-cols">${columns}</div></div>`
  );
}

function joinsHtml(page: SheetPage): string {
  const { joins, drawing } = page;
  if (!joins || !drawing) return '';
  const edge = (side: 'left' | 'right' | 'top' | 'bottom', sheet?: number) => {
    if (!sheet) return '';
    const upright = side === 'left' || side === 'right';
    const at = upright
      ? `left:${inches(PAD + drawing.x + (side === 'right' ? drawing.width : 0))};top:${inches(PAD + drawing.y)};height:${inches(drawing.height)}`
      : `top:${inches(PAD + drawing.y + (side === 'bottom' ? drawing.height : 0))};left:${inches(PAD + drawing.x)};width:${inches(drawing.width)}`;
    return `<div class="join ${side}" style="${at}"><span>Joins sheet ${sheet}</span></div>`;
  };
  return edge('left', joins.left) + edge('right', joins.right) + edge('top', joins.top) + edge('bottom', joins.bottom);
}

const CSS = `
  html, body { margin: 0; padding: 0; background: #fff; -webkit-print-color-adjust: exact; }
  .sheet {
    padding: ${SHEET_MARGIN}in; box-sizing: border-box; overflow: hidden;
    font: 9pt -apple-system, "Segoe UI", system-ui, sans-serif; color: #111;
  }
  .sheet.break { break-after: page; }
  .frame { position: relative; box-sizing: border-box; border: 0.5pt solid #999; overflow: hidden; }
  .frame > * { margin: -0.5pt 0 0 -0.5pt; }
  .frame > svg { position: absolute; display: block; }
  .title { height: ${SHEET_TITLE_BLOCK}in; border: 0.5pt solid #999; border-top: none; box-sizing: border-box; }
  .row { display: flex; height: 50%; box-sizing: border-box; }
  .row + .row { border-top: 0.5pt solid #ccc; }
  .row > div {
    display: flex; flex-direction: column; justify-content: center; box-sizing: border-box;
    min-width: 0; padding: 0 0.09in; border-right: 0.5pt solid #ccc; overflow: hidden;
  }
  .row > div:last-child { border-right: none; }
  .names > div { flex: 1 1 auto; max-width: 60%; }
  .names > .plan { flex: 1.5 1 auto; }
  .names > .plan .v { font-size: 9pt; font-weight: 700; }
  .facts > div { flex: 1 0 auto; }
  .facts > .long { flex: 1 1 0; min-width: 0.7in; }
  .k { font-size: 5.5pt; line-height: 1.2; letter-spacing: 0.07em; text-transform: uppercase; color: #777; white-space: nowrap; }
  .v {
    font-size: 7.5pt; line-height: 1.15; font-weight: 500; overflow: hidden; overflow-wrap: anywhere;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  }
  .legend { position: absolute; font-size: 7pt; line-height: ${LEGEND_LINE}in; background: #fff; }
  .lg-head {
    height: ${LEGEND_HEAD}in; box-sizing: border-box; border-bottom: 0.5pt solid #999; line-height: 0.15in;
    font-size: 6pt; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #555;
  }
  .lg-cols { display: flex; gap: ${LEGEND_GAP}in; }
  .lg-col { flex: none; width: ${LEGEND_COLUMN}in; }
  .lg-layer, .lg-more { height: ${LEGEND_LINE}in; color: #777; font-size: 6pt; white-space: nowrap; }
  .lg-row { display: flex; gap: 0.06in; overflow: hidden; }
  .lg-row b { flex: none; width: 0.26in; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
  .lg-row span { min-width: 0; overflow-wrap: anywhere; }
  .join { position: absolute; font-size: 5.5pt; color: #555; }
  .join span { position: absolute; line-height: 0.09in; white-space: nowrap; background: #fff; padding: 0 0.04in; }
  .join.left, .join.right { border-left: 0.5pt dashed #777; }
  .join.top, .join.bottom { border-top: 0.5pt dashed #777; }
  .join.left span, .join.right span { top: 50%; writing-mode: vertical-rl; transform: translateY(-50%); }
  .join.left span { right: 0.01in; } .join.right span { left: 0; }
  .join.top span, .join.bottom span { left: 50%; transform: translateX(-50%); }
  .join.top span { bottom: 0.01in; } .join.bottom span { top: 0; }
`;

export interface BuiltSheets {
  /** The whole document, one page per sheet. */
  html: string;
  /** The same document cut to one sheet, for the preview. */
  page: (index: number) => string;
  layout: SheetLayout;
  pageWidth: number;
  pageHeight: number;
}

export function buildSheets(request: PrintSheetInput): BuiltSheets {
  const paper = PAPER_SIZES[request.paper] ?? PAPER_SIZES.Letter!;
  const pageWidth = request.landscape ? paper.height : paper.width;
  const pageHeight = request.landscape ? paper.width : paper.height;
  const scale = PRINT_SCALE_LIST.find((entry) => entry.id === request.scale) ?? PRINT_SCALE_LIST[2];
  const drawnAt = scale.inchesPerFoot ? scale.label : 'Fit to page: not to scale';
  const box = svgBox(request.svg) ?? {
    minX: 0,
    minY: 0,
    width: request.roomWidth || 1200,
    height: request.roomHeight || 1200,
  };
  const layout = layoutSheets({
    drawing: box,
    paper: request.paper,
    landscape: request.landscape,
    scale: scale.id,
    legend: request.legend,
  });
  const total = layout.pages.length;
  const frameHeight = pageHeight - SHEET_MARGIN * 2 - SHEET_TITLE_BLOCK;

  const drawing = (page: SheetPage): string => {
    if (!page.drawing || !page.part) return '';
    const { part } = page;
    const view = [box.minX + part.x * box.width, box.minY + part.y * box.height, part.width * box.width, part.height * box.height]
      .map((value) => Math.round(value * 100) / 100)
      .join(' ');
    const style =
      `left:${inches(PAD + page.drawing.x)};top:${inches(PAD + page.drawing.y)};` +
      `width:${inches(page.drawing.width)};height:${inches(page.drawing.height)}`;
    return request.svg.replace(/<svg\b[^>]*>/, (open) => {
      const kept = open.replace(/\s(width|height|viewBox|style|preserveAspectRatio)="[^"]*"/g, '').replace(/>$/, '');
      return `${kept} viewBox="${view}" preserveAspectRatio="xMinYMin meet" style="${style}">`;
    });
  };

  const sheets = layout.pages.map((page, index) => {
    const label = total > 1 ? `${index + 1} of ${total}` : '1 of 1';
    return `<div class="sheet${index < total - 1 ? ' break' : ''}" style="width:${inches(pageWidth)};height:${inches(pageHeight - 0.005)}">
    <div class="frame" style="height:${inches(frameHeight)}">${drawing(page)}${joinsHtml(page)}${page.legend ? legendHtml(page.legend) : ''}</div>
    ${titleBlockHtml(request, page.drawing ? drawnAt : 'Legend only', `${label} · ${request.paper}`)}
  </div>`;
  });

  const wrap = (body: string) => `<!doctype html>
<html><head><meta charset="utf-8"><title>${escapeHtml(request.title)}</title><style>
  @page { size: ${pageWidth}in ${pageHeight}in; margin: 0; }${CSS}</style></head><body>
${body}
</body></html>`;

  return {
    html: wrap(sheets.join('\n')),
    page: (index) => wrap(sheets[Math.max(0, Math.min(total - 1, index))]!.replace('class="sheet break"', 'class="sheet"')),
    layout,
    pageWidth,
    pageHeight,
  };
}

/** A plan's name as it prints: no extension, no "VD." prefix. */
export function sheetPlanName(fileName: string): string {
  return fileName.replace(/\.(vd|rv4|rs4|se4|ds4|rsd)$/i, '').replace(/^(VD\.)+/i, '').trim() || fileName;
}
