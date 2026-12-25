/**
 * The pull sheet, laid out the way the warehouse already reads them.
 *
 * Modelled on the company's own pull sheet (Job # 2146, WFU Face to Face): a
 * header box with the job, the dates gear leaves and comes back, the venue,
 * the project manager and the truck weight with 30% added for cases; then one
 * table of QTY, S-QTY, Product Name, Part Number and PO#, split into Audio,
 * Video, Lighting, Scenic, Rigging, Power and Misc. S-QTY is what has to be
 * sub-rented: what the plan needs beyond what the shop owns.
 *
 * Pure HTML text, so the crew packet and the standalone PDF print the same
 * sheet, and the tests can read it.
 */

import { gearGroup } from '../inventory/groups.js';
import { patchType } from './patch.js';

export const PULL_DEPARTMENTS = ['Audio', 'Video', 'Lighting', 'Scenic', 'Rigging', 'Power', 'Furniture', 'Misc.'] as const;
export type PullDepartment = (typeof PULL_DEPARTMENTS)[number];

export interface PullSheetRow {
  name: string;
  /** How many to pull. */
  qty: number;
  /** How many to sub-rent (beyond stock). Zero or absent prints blank. */
  sQty?: number;
  /** No stock count on file, so S-QTY prints "?" rather than a blank that reads as covered. */
  stockUnknown?: boolean;
  partNumber?: string;
  po?: string;
  /** An instruction under the line, printed in italics ("Check for windscreen"). */
  note?: string;
  /** Pieces in a package, printed indented under it. */
  children?: Array<{ name: string; qty: number; partNumber?: string }>;
  /** Weight of one, in pounds. */
  weightLb?: number;
  /** True when the weight is a typical one, not from a spec sheet. */
  estimated?: boolean;
  /** Department the row prints under; worked out from the name when absent. */
  department?: PullDepartment;
  /** The inventory's own department, used to work out `department`. */
  sourceDepartment?: string;
  /** True for a patch cable line (its type decides the department). */
  cable?: boolean;
}

export interface PullSheetHeader {
  /** Company name for the top left ("LEMG"). */
  company?: string;
  jobNumber?: string;
  /** Show name, the bar across the header. */
  show: string;
  productUnavailable?: string;
  loadIn?: string;
  showStart?: string;
  loadOut?: string;
  productAvailable?: string;
  venue?: string;
  /** City / address line under the venue. */
  venueLine?: string;
  projectManager?: string;
  updated?: string;
  printed: string;
}

export interface PullSheetInput {
  header: PullSheetHeader;
  rows: PullSheetRow[];
}

const esc = (text: string): string =>
  text.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c] ?? c);

/** Which heading a line prints under. */
export function pullDepartment(row: Pick<PullSheetRow, 'name' | 'sourceDepartment' | 'cable' | 'department'>): PullDepartment {
  if (row.department) return row.department;
  if (row.cable) {
    const t = patchType(row.name)?.id;
    if (t === 'XLR') return 'Audio';
    if (t === 'DMX') return 'Lighting';
    if (t === 'Power') return 'Power';
    return 'Video';
  }
  const lower = row.name.toLowerCase();
  if (/\b(edison|stinger|l21-30|l6-20|cam-?lock|distro|power ?strip|feeder|ups)\b/.test(lower)) return 'Power';
  if (/\b(xlr|nl4|nl8|speakon)\b/.test(lower)) return 'Audio';
  if (/\b(sdi|hdmi|cat ?6|cat ?5e?|fiber|smpte)\b/.test(lower)) return 'Video';
  if (/\bdmx\b/.test(lower)) return 'Lighting';
  const group = gearGroup({ name: row.name, department: row.sourceDepartment }).group;
  switch (group) {
    case 'Audio':
      return 'Audio';
    case 'Video':
      return 'Video';
    case 'Lighting':
      return 'Lighting';
    case 'Staging':
    case 'Drape':
    case 'Décor & games':
      return 'Scenic';
    case 'Rigging & truss':
      return 'Rigging';
    case 'Power & cable':
      return 'Power';
    case 'Tables':
    case 'Seating & furniture':
      return 'Furniture';
    default:
      // Stage decks, risers and stairs the gear groups don't know by name.
      return /\b(stage|deck|riser|stairs?|steps|skirt(ing)?|ramp)\b/.test(lower) ? 'Scenic' : 'Misc.';
  }
}

/** Rows grouped under their headings, in the sheet's order. */
export function groupPullRows(rows: PullSheetRow[]): Array<{ department: PullDepartment; rows: PullSheetRow[] }> {
  const groups = new Map<PullDepartment, PullSheetRow[]>();
  for (const row of rows) {
    if (!(row.qty > 0)) continue;
    const dept = pullDepartment(row);
    const list = groups.get(dept) ?? [];
    list.push(row);
    groups.set(dept, list);
  }
  return PULL_DEPARTMENTS.filter((d) => groups.has(d)).map((department) => ({ department, rows: groups.get(department)! }));
}

/** Total weight in pounds, and how much of it is typical rather than published. */
export function pullWeight(rows: PullSheetRow[]): { totalLb: number; withCasesLb: number; unknown: number; estimated: number } {
  let totalLb = 0;
  let unknown = 0;
  let estimated = 0;
  for (const row of rows) {
    if (!(row.qty > 0)) continue;
    if (row.weightLb == null || !(row.weightLb > 0)) {
      unknown += row.qty;
      continue;
    }
    totalLb += row.weightLb * row.qty;
    if (row.estimated) estimated += row.qty;
  }
  return { totalLb, withCasesLb: totalLb * 1.3, unknown, estimated };
}

const lbs = (n: number) => `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} lbs`;

/** The sheet's own styles; the crew packet includes them once. */
export const PULL_SHEET_CSS = `
.ps { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 9.5pt; }
.ps-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 0.14in; }
.ps-company { font-size: 26pt; font-weight: 800; letter-spacing: 0.02em; color: #1f2a6b; }
.ps-title { text-align: right; color: #2b3445; font-weight: 800; font-size: 19pt; line-height: 1.15; }
.ps-head { width: 100%; border-collapse: collapse; background: #eef0f3; border: 1px solid #8c9097; margin-bottom: 0.16in; }
.ps-head td { border: 1px solid #8c9097; padding: 5px 8px; vertical-align: middle; }
.ps-show { text-align: center; font-weight: 700; font-size: 11.5pt; padding: 8px !important; }
.ps-label { text-align: right; font-weight: 700; color: #333; width: 1.45in; white-space: nowrap; }
.ps-value { text-align: center; color: #333; }
.ps-venue { text-align: center; width: 2.7in; }
.ps-venue .vh { font-weight: 700; text-decoration: underline; font-size: 9pt; margin-bottom: 6px; }
.ps-venue .vn { font-weight: 700; font-size: 11pt; margin-bottom: 18px; }
.ps-venue .vl { font-weight: 700; font-size: 10pt; }
.ps-foot td { text-align: center; font-weight: 700; color: #333; }
.ps-foot span { font-weight: 400; }
.ps-table { width: 100%; border-collapse: collapse; }
.ps-table thead { display: table-header-group; }
.ps-table th { text-align: left; font-size: 8.5pt; padding: 2px 4px; border-bottom: 1px solid #222; }
.ps-table th.n, .ps-table td.n { text-align: center; width: 0.4in; }
.ps-table th.pn, .ps-table td.pn { text-align: center; width: 1.5in; }
.ps-table th.po, .ps-table td.po { text-align: center; width: 0.5in; }
.ps-table td { padding: 2px 4px; border-bottom: 1px solid #d7d9dd; font-size: 9pt; }
.ps-table td.n, .ps-table td.pn, .ps-table td.po { border-left: 1px solid #d7d9dd; }
.ps-table tr { break-inside: avoid; }
.ps-dept td { font-weight: 700; font-size: 11pt; color: #2b4d8f; border-bottom: 2px solid #2b4d8f; padding-top: 8px; }
.ps-child td.name { padding-left: 18px; }
.ps-note td { font-style: italic; text-align: center; color: #333; border-bottom: none; }
.ps-short { color: #b3261e; font-weight: 700; }
.ps-unknown { color: #777; }
.ps-est { color: #777; font-size: 8pt; margin-top: 6px; }
`;

/** The sheet's body (header box and table), for the crew packet or a page of its own. */
export function pullSheetBody(input: PullSheetInput): string {
  const h = input.header;
  const weight = pullWeight(input.rows);
  const v = (text?: string) => esc(text?.trim() || '—');
  const dateRows: Array<[string, string | undefined]> = [
    ['Product Unavailable:', h.productUnavailable],
    ['Load in:', h.loadIn],
    ['Show Start:', h.showStart],
    ['Load Out:', h.loadOut],
    ['Product Available:', h.productAvailable],
  ];
  const head = `
<div class="ps-top">
  <div class="ps-company">${esc(h.company?.trim() || '')}</div>
  <div class="ps-title">PULL SHEET${h.jobNumber ? `<br>Job # ${esc(h.jobNumber)}` : ''}</div>
</div>
<table class="ps-head">
  <tr><td class="ps-show" colspan="3">${esc(h.show || 'Untitled show')}</td></tr>
  ${dateRows
    .map(
      ([label, value], i) =>
        `<tr><td class="ps-label">${label}</td><td class="ps-value">${v(value)}</td>${
          i === 0
            ? `<td class="ps-venue" rowspan="${dateRows.length}"><div class="vh">VENUE INFORMATION</div><div class="vn">${v(h.venue)}</div><div class="vl">${esc(h.venueLine ?? '')}</div></td>`
            : ''
        }</tr>`,
    )
    .join('')}
  <tr class="ps-foot"><td colspan="2">Project Manager: <span>${v(h.projectManager)}</span></td><td>Total Weight = <span>(${lbs(weight.totalLb)})</span></td></tr>
  <tr class="ps-foot"><td colspan="2">${h.updated ? `Updated: <span>${esc(h.updated)}</span> &nbsp;-&nbsp; ` : ''}Printed: <span>${esc(h.printed)}</span></td><td>Total Weight +30% = <span>(${lbs(weight.withCasesLb)})</span></td></tr>
</table>`;

  const body: string[] = [];
  for (const group of groupPullRows(input.rows)) {
    body.push(`<tr class="ps-dept"><td colspan="5">${esc(group.department)}</td></tr>`);
    for (const row of group.rows) {
      const short = row.sQty && row.sQty > 0 ? row.sQty : 0;
      body.push(
        `<tr><td class="n">${row.qty}</td><td class="n${short ? ' ps-short' : row.stockUnknown ? ' ps-unknown' : ''}">${short || (row.stockUnknown ? '?' : '')}</td><td class="name">${esc(row.name)}</td><td class="pn">${esc(row.partNumber ?? '')}</td><td class="po">${esc(row.po ?? '')}</td></tr>`,
      );
      if (row.note) body.push(`<tr class="ps-note"><td colspan="5">${esc(row.note)}</td></tr>`);
      for (const child of row.children ?? []) {
        body.push(
          `<tr class="ps-child"><td class="n">${child.qty}</td><td class="n"></td><td class="name">${esc(child.name)}</td><td class="pn">${esc(child.partNumber ?? '')}</td><td class="po"></td></tr>`,
        );
      }
    }
  }
  if (!body.length) body.push('<tr><td colspan="5">Nothing to pull yet: place gear or add a patch list.</td></tr>');

  const notes: string[] = [];
  if (weight.estimated) notes.push(`${weight.estimated} piece${weight.estimated === 1 ? '' : 's'} use a typical weight`);
  if (weight.unknown) notes.push(`${weight.unknown} piece${weight.unknown === 1 ? '' : 's'} have no weight on file and are left out`);

  return `<div class="ps">${head}
<table class="ps-table">
  <thead><tr><th class="n">QTY</th><th class="n">S-QTY</th><th>Product Name</th><th class="pn">Part Number</th><th class="po">PO#</th></tr></thead>
  <tbody>${body.join('')}</tbody>
</table>
<p class="ps-est">S-QTY: how many to sub-rent.${input.rows.some((row) => row.stockUnknown && !row.sQty) ? ' ? means no stock count on file.' : ''}</p>
${notes.length ? `<p class="ps-est">Total weight: ${esc(notes.join('; '))}.</p>` : ''}
</div>`;
}

/** Footer printed on every page: "Page 1 of 14 · Job # 2146 · Print Date ...". */
export function pullSheetFooter(header: Pick<PullSheetHeader, 'jobNumber' | 'printed'>): string {
  return `<div style="font-family:Arial,sans-serif;font-size:8px;width:100%;padding:0 0.5in;display:flex;justify-content:space-between;color:#222">
<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
<span>${header.jobNumber ? `Job # ${esc(header.jobNumber)}` : ''}</span>
<span>Print Date ${esc(header.printed)}</span></div>`;
}

/** A whole printable page for the pull sheet alone. */
export function pullSheetHtml(input: PullSheetInput): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Pull sheet</title><style>
@page { size: letter portrait; margin: 0.45in 0.45in 0.6in 0.45in; }
body { margin: 0; }
${PULL_SHEET_CSS}
</style></head><body>${pullSheetBody(input)}</body></html>`;
}
