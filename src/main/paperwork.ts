/**
 * Gathers what the pull sheet and the crew packet print, from the open plan.
 *
 * The page layouts live in src/format (pure, tested); this file only reads
 * the session, the inventory and the brief and hands them over.
 */

import type { InventoryItem } from '../inventory/model.js';
import { normaliseName } from '../inventory/model.js';
import { weightOf } from '../format/load-check.js';
import type { PacketPatchRow } from '../format/crew-packet.js';
import type { PullSheetHeader, PullSheetInput, PullSheetRow } from '../format/pull-sheet-standard.js';
import { isBlankPatch } from '../format/patch.js';
import { sheetPlanName } from '../format/print-sheet.js';
import type { ShowBrief } from '../format/show-brief.js';
import { longDate } from '../format/crew-packet.js';
import { spatialItems } from './agent-tools.js';
import { planAllocation, planPatchReport, planShowBrief, type PatchReport } from './plan-model.js';
import type { Session } from './session.js';

export interface PaperworkContext {
  inventory: InventoryItem[];
  company?: string;
  printedOn?: string;
}

/** "Feb 23, 2026 2:40 PM", as the pull sheet prints its dates. */
export function printStamp(date = new Date()): string {
  return `${date.toLocaleDateString('en-US')} ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
}

function stock(inventory: InventoryItem[]) {
  return inventory.map((item) => ({ name: item.name, owned: typeof item.quantityOwned === 'number' ? item.quantityOwned : null }));
}

/** Every line to pull: placed gear plus patch cables, with stock shortfalls and weights. */
export function pullSheetRows(session: Session, inventory: InventoryItem[], report?: PatchReport): PullSheetRow[] {
  const owned = inventory
    .filter((item) => typeof item.quantityOwned === 'number')
    .map((item) => ({ name: item.name, quantity: item.quantityOwned as number }));
  const { lines } = planAllocation(session, owned, stock(inventory));
  const cableNames = new Set((report ?? planPatchReport(session, stock(inventory))).pull.map((p) => normaliseName(p.name)));

  // One weight per name: the placed items' own, or a published or typical one.
  const weights = new Map<string, { lb: number; estimated: boolean }>();
  for (const item of spatialItems(session)) {
    const key = normaliseName(item.name);
    if (weights.has(key)) continue;
    const w = weightOf(item);
    if (w.weightLb != null && w.weightLb > 0) weights.set(key, { lb: w.weightLb, estimated: w.estimated });
  }
  const departments = new Map(inventory.map((item) => [normaliseName(item.name), item.department]));

  return lines
    .filter((line) => line.state !== 'conceptual' && line.placed > 0)
    .map((line) => {
      const key = normaliseName(line.name);
      const w = weights.get(key);
      return {
        name: line.name,
        qty: line.placed,
        sQty: line.shortfall || undefined,
        stockUnknown: line.owned == null || undefined,
        weightLb: w?.lb,
        estimated: w?.estimated || line.estimated || undefined,
        sourceDepartment: departments.get(key),
        cable: cableNames.has(key) || undefined,
      } satisfies PullSheetRow;
    });
}

export function pullSheetHeader(brief: Partial<ShowBrief> | null, planName: string, ctx: PaperworkContext): PullSheetHeader {
  const b = brief ?? {};
  return {
    company: ctx.company?.trim() || undefined,
    jobNumber: b.jobNumber,
    show: b.name?.trim() || sheetPlanName(planName),
    productUnavailable: longDate(b.loadIn) || undefined,
    loadIn: longDate(b.loadIn) || undefined,
    showStart: longDate(b.eventStart) || undefined,
    loadOut: longDate(b.loadOut || b.eventEnd) || undefined,
    productAvailable: longDate(b.loadOut) || undefined,
    venue: b.venue,
    venueLine: b.address || b.roomName,
    projectManager: b.productionContact,
    printed: ctx.printedOn ?? printStamp(),
  };
}

export function pullSheetInput(session: Session, ctx: PaperworkContext, report?: PatchReport): PullSheetInput {
  return {
    header: pullSheetHeader(planShowBrief(), session.loaded.name, ctx),
    rows: pullSheetRows(session, ctx.inventory, report),
  };
}

/** Patch rows for the packet's patch list page. */
export function packetPatchRows(report: PatchReport): PacketPatchRow[] {
  const byId = new Map(report.rows.map((r) => [r.id, r]));
  const listed: PacketPatchRow[] = report.cables.filter((c) => !isBlankPatch(c)).map((c) => {
    const row = byId.get(c.id);
    return {
      type: c.type,
      label: c.label,
      from: c.from.item,
      fromPort: c.from.port,
      to: c.to.item,
      toPort: c.to.port,
      needFt: row?.needFt ?? c.lengthFt ?? null,
      pull: row?.pullName,
      note: c.note,
    };
  });
  // A run drawn on the plan is pulled too, so the page and the pull sheet count the same cables.
  const drawn: PacketPatchRow[] = report.runs
    .filter((r) => !r.linked)
    .map((r) => ({ type: r.type, from: r.name, fromPort: '', to: 'Drawn on the plan', toPort: '', needFt: r.lengthFt, pull: r.pullName }));
  return [...listed, ...drawn];
}

export function patchStock(inventory: InventoryItem[]) {
  return stock(inventory);
}
