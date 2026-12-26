/**
 * The crew packet: one PDF a crew can work a show from.
 *
 * Laid out like the company's show book (WFU Face to Face): a cover with the
 * show, dates and venue; a show info page; then the drawings (plan, Front and
 * Side), Scott-style signal flow, the patch list and the pull sheet in the
 * warehouse's own format. Each part can be left out.
 *
 * Pure HTML text. Main prints it with Chromium; the tests read it.
 */

import { patchColor, type PatchList } from './patch.js';
import { PULL_SHEET_CSS, pullSheetBody, type PullSheetInput } from './pull-sheet-standard.js';
import { sheetPlanName } from './print-sheet.js';
import type { ShowBrief } from './show-brief.js';
import { signalFlowSvg } from './signal-flow.js';

export const PACKET_SECTIONS = ['cover', 'info', 'plan', 'elevations', 'signal-flow', 'patch', 'pull-sheet'] as const;
export type PacketSection = (typeof PACKET_SECTIONS)[number];

export const PACKET_SECTION_LABELS: Record<PacketSection, string> = {
  cover: 'Cover',
  info: 'Show info',
  plan: 'Plan',
  elevations: 'Front and Side',
  'signal-flow': 'Signal flow',
  patch: 'Patch list',
  'pull-sheet': 'Pull sheet',
};

export interface PacketPatchRow {
  type: string;
  label?: string;
  from: string;
  fromPort: string;
  to: string;
  toPort: string;
  /** Needed length in feet, or null when unknown. */
  needFt: number | null;
  /** Stock cable to pull ("SDI HD- 50'"). */
  pull?: string;
  note?: string;
}

export interface CrewPacketInput {
  company?: string;
  /** The plan's file name, used when the show has no name. */
  planName: string;
  brief?: Partial<ShowBrief> | null;
  printedOn: string;
  drawnBy?: string;
  revision?: string;
  sections?: PacketSection[];
  /** The plan drawing (VenueDraft's own SVG). */
  planSvg?: string;
  /** Room size line, like 120' × 80'. */
  roomLine?: string;
  elevations?: Array<{ label: string; dataUrl: string }>;
  patchList?: PatchList;
  patchRows?: PacketPatchRow[];
  pullSheet?: PullSheetInput;
}

export interface CrewPacket {
  html: string;
  sections: PacketSection[];
  /** Parts asked for but left out, and why. */
  skipped: Array<{ section: PacketSection; reason: string }>;
}

const esc = (text: string): string =>
  text.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] ?? c);

/** "2026-02-25" → "Wednesday, February 25, 2026"; anything else as typed. */
export function longDate(value?: string): string {
  if (!value) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value.trim());
  if (!m) return value.trim();
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0));
  if (Number.isNaN(d.getTime())) return value.trim();
  const day = d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  if (!m[4]) return day;
  return `${day} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

/** Fits an SVG drawing to its box: no fixed size, scale to the page. */
function fluidSvg(svg: string): string {
  return svg.replace(/<svg\b([^>]*)>/, (_m, attrs: string) => {
    const kept = String(attrs)
      .replace(/\swidth="[^"]*"/, '')
      .replace(/\sheight="[^"]*"/, '')
      .replace(/\sstyle="[^"]*"/, '');
    return `<svg${kept} preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block">`;
  });
}

const CSS = `
@page { size: letter portrait; margin: 0.45in 0.45in 0.6in 0.45in; }
@page wide { size: letter landscape; margin: 0.35in 0.35in 0.55in 0.35in; }
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, 'Helvetica Neue', Arial, sans-serif; color: #111; }
.sheet { break-after: page; }
.sheet:last-child { break-after: auto; }
.wide { page: wide; }
h1.sec { font-size: 22pt; font-weight: 400; margin: 0 0 0.12in; }
h2.sub { font-size: 11pt; font-weight: 400; color: #555; margin: -0.06in 0 0.16in; }
.cover { height: 9.7in; display: flex; flex-direction: column; justify-content: center; text-align: center; }
.cover .co { font-size: 14pt; letter-spacing: 0.18em; text-transform: uppercase; color: #555; margin-bottom: 0.6in; }
.cover .show { font-size: 34pt; font-weight: 700; line-height: 1.15; margin: 0 0.4in; }
.cover .when { font-size: 15pt; font-weight: 700; margin-top: 0.35in; }
.cover .where { font-size: 13pt; margin-top: 0.12in; color: #333; }
.cover .kind { font-size: 28pt; font-weight: 700; margin-top: 0.6in; }
.cover .job { font-size: 11pt; color: #555; margin-top: 0.2in; }
table.info { width: 100%; border-collapse: collapse; margin-bottom: 0.25in; font-size: 10pt; }
table.info th, table.info td { border: 1px solid #222; padding: 6px 8px; text-align: left; vertical-align: top; }
table.info th { width: 1.9in; background: #f2f3f5; font-weight: 700; }
.notes h3 { font-size: 12pt; margin: 0.2in 0 0.04in; text-decoration: underline; }
.notes p { margin: 0 0 0.08in; white-space: pre-wrap; font-size: 10pt; }
.drawing { height: 6.9in; border: 1px solid #222; padding: 0.08in; }
.titleblock { display: flex; border: 1px solid #222; border-top: none; font-size: 8pt; }
.titleblock div { padding: 4px 8px; border-right: 1px solid #222; }
.titleblock div:last-child { border-right: none; margin-left: auto; }
.titleblock b { display: block; font-size: 10pt; }
.elev { display: grid; grid-template-rows: 1fr 1fr; gap: 0.12in; height: 7.1in; }
.elev figure { margin: 0; border: 1px solid #222; display: flex; flex-direction: column; min-height: 0; }
.elev figcaption { font-size: 9pt; font-weight: 700; padding: 3px 8px; border-bottom: 1px solid #222; }
.elev img { flex: 1; min-height: 0; width: 100%; object-fit: contain; }
.flow { height: 7.2in; }
table.patch { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
table.patch thead { display: table-header-group; }
table.patch th { text-align: left; border-bottom: 1.5px solid #111; padding: 3px 4px; }
table.patch td { border-bottom: 1px solid #d7d9dd; padding: 3px 4px; }
table.patch tr { break-inside: avoid; }
table.patch td.num { text-align: right; white-space: nowrap; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: 0; }
.arrow { color: #888; }
.muted { color: #777; }
${PULL_SHEET_CSS}
`;

function infoRows(brief: Partial<ShowBrief>): Array<[string, string]> {
  const rows: Array<[string, string | undefined]> = [
    ['Show', brief.name],
    ['Client', brief.client],
    ['Job #', brief.jobNumber],
    ['Load in', longDate(brief.loadIn)],
    ['Show start', longDate(brief.eventStart)],
    ['Show end', longDate(brief.eventEnd)],
    ['Load out', longDate(brief.loadOut)],
    ['Venue', [brief.venue, brief.roomName].filter(Boolean).join(' · ')],
    ['Address', brief.address],
    ['Venue contact', brief.venueContact],
    ['Project manager', brief.productionContact],
    ['Guests', brief.targetAttendance ? brief.targetAttendance.toLocaleString('en-US') : undefined],
  ];
  return rows.filter((r): r is [string, string] => !!r[1] && !!String(r[1]).trim());
}

export function buildCrewPacket(input: CrewPacketInput): CrewPacket {
  const want = new Set(input.sections?.length ? input.sections : PACKET_SECTIONS);
  const brief = input.brief ?? {};
  const show = brief.name?.trim() || sheetPlanName(input.planName);
  const skipped: CrewPacket['skipped'] = [];
  const used: PacketSection[] = [];
  const pages: string[] = [];
  const titleBlock = (what: string, scale?: string) => `<div class="titleblock">
  <div><span class="muted">Show</span><b>${esc(show)}</b></div>
  <div><span class="muted">Sheet</span><b>${esc(what)}</b></div>
  ${scale ? `<div><span class="muted">Scale</span><b>${esc(scale)}</b></div>` : ''}
  ${input.roomLine ? `<div><span class="muted">Room</span><b>${esc(input.roomLine)}</b></div>` : ''}
  ${input.drawnBy ? `<div><span class="muted">Drawn by</span><b>${esc(input.drawnBy)}</b></div>` : ''}
  ${input.revision ? `<div><span class="muted">Rev</span><b>${esc(input.revision)}</b></div>` : ''}
  <div><span class="muted">Printed</span><b>${esc(input.printedOn)}</b></div>
</div>`;

  if (want.has('cover')) {
    const when = [longDate(brief.eventStart), brief.eventEnd && brief.eventEnd !== brief.eventStart ? longDate(brief.eventEnd) : '']
      .filter(Boolean)
      .join(' – ');
    pages.push(`<section class="sheet cover">
  ${input.company ? `<div class="co">${esc(input.company)}</div>` : ''}
  <div class="show">${esc(show)}</div>
  ${when ? `<div class="when">${esc(when)}</div>` : ''}
  ${brief.venue ? `<div class="where">${esc([brief.venue, brief.roomName].filter(Boolean).join(' · '))}</div>` : ''}
  <div class="kind">Crew Packet</div>
  ${brief.jobNumber ? `<div class="job">Job # ${esc(brief.jobNumber)}</div>` : ''}
</section>`);
    used.push('cover');
  }

  if (want.has('info')) {
    const rows = infoRows({ ...brief, name: show });
    const notes: Array<[string, string | undefined]> = [
      ['Access and parking', brief.accessNotes],
      ['Power', brief.powerNotes],
      ['Rigging', brief.riggingNotes],
      ['Egress', brief.egressNotes],
      ['Production notes', brief.productionNotes],
    ];
    pages.push(`<section class="sheet">
  <h1 class="sec">General Show Info</h1>
  <table class="info">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
  <div class="notes">${notes
    .filter((n) => n[1]?.trim())
    .map(([k, v]) => `<h3>${esc(k)}</h3><p>${esc(v!)}</p>`)
    .join('')}</div>
</section>`);
    used.push('info');
  }

  if (want.has('plan')) {
    if (input.planSvg) {
      pages.push(`<section class="sheet wide">
  <div class="drawing">${fluidSvg(input.planSvg)}</div>
  ${titleBlock('Floor plan', 'Not to scale')}
</section>`);
      used.push('plan');
    } else skipped.push({ section: 'plan', reason: 'no plan drawing' });
  }

  if (want.has('elevations')) {
    const views = (input.elevations ?? []).filter((e) => e.dataUrl.startsWith('data:image/'));
    if (views.length) {
      pages.push(`<section class="sheet wide">
  <div class="elev">${views
    .slice(0, 2)
    .map((e) => `<figure><figcaption>${esc(e.label)}</figcaption><img src="${e.dataUrl}" alt=""></figure>`)
    .join('')}</div>
  ${titleBlock('Front and Side')}
</section>`);
      used.push('elevations');
    } else skipped.push({ section: 'elevations', reason: 'no Front or Side view' });
  }

  const cables = input.patchList?.cables.length ?? 0;
  if (want.has('signal-flow')) {
    if (cables) {
      const flow = signalFlowSvg(input.patchList!, { title: `${show} · Signal flow`, subtitle: brief.jobNumber ? `Job # ${brief.jobNumber}` : undefined });
      pages.push(`<section class="sheet wide"><div class="flow">${fluidSvg(flow.svg)}</div></section>`);
      used.push('signal-flow');
    } else skipped.push({ section: 'signal-flow', reason: 'no patch list' });
  }

  if (want.has('patch')) {
    const rows = input.patchRows ?? [];
    if (rows.length) {
      const sorted = [...rows].sort((a, b) => a.type.localeCompare(b.type) || a.from.localeCompare(b.from, undefined, { numeric: true }));
      pages.push(`<section class="sheet">
  <h1 class="sec">Patch List</h1>
  <h2 class="sub">${rows.length} cable${rows.length === 1 ? '' : 's'}. Lengths are measured on the plan unless typed.</h2>
  <table class="patch">
    <thead><tr><th>#</th><th>Type</th><th>From</th><th></th><th>To</th><th class="num">Need</th><th>Pull</th></tr></thead>
    <tbody>${sorted
      .map(
        (r, i) => `<tr><td>${i + 1}</td><td><span class="dot" style="background:${patchColor(r.type)}"></span>${esc(r.type)}${r.label ? ` <span class="muted">${esc(r.label)}</span>` : ''}</td><td>${esc(r.from)}${r.fromPort ? ` <span class="muted">${esc(r.fromPort)}</span>` : ''}</td><td class="arrow">→</td><td>${esc(r.to)}${r.toPort ? ` <span class="muted">${esc(r.toPort)}</span>` : ''}</td><td class="num">${r.needFt != null ? `${Math.ceil(r.needFt)}'` : '—'}</td><td>${esc(r.pull ?? '')}</td></tr>`,
      )
      .join('')}</tbody>
  </table>
</section>`);
      used.push('patch');
    } else skipped.push({ section: 'patch', reason: 'no patch list' });
  }

  if (want.has('pull-sheet')) {
    if (input.pullSheet) {
      pages.push(`<section class="sheet">${pullSheetBody(input.pullSheet)}</section>`);
      used.push('pull-sheet');
    } else skipped.push({ section: 'pull-sheet', reason: 'nothing to pull' });
  }

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(show)} crew packet</title><style>${CSS}</style></head><body>${pages.join('\n')}</body></html>`;
  return { html, sections: used, skipped };
}

/** Footer on every page of the packet. */
export function crewPacketFooter(show: string, printedOn: string): string {
  return `<div style="font-family:Arial,sans-serif;font-size:8px;width:100%;padding:0 0.45in;display:flex;justify-content:space-between;color:#333">
<span>${esc(show)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span><span>Printed ${esc(printedOn)}</span></div>`;
}
