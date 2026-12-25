/**
 * The scale and orientation a print opens at.
 *
 * Export used to open at 1/8″ landscape whatever the plan, so a long ballroom
 * opened cropped by 91% and the first thing anyone saw was a warning. Now the
 * dialog keeps the saved choice when it fits, and otherwise turns the sheet
 * and steps down to the largest measurable scale that shows the whole plan.
 * Only when no fixed scale fits does it fall back to Fit to page.
 *
 * Pure, so tools/print-fit-test.ts can check it without a renderer.
 */

import { layoutSheets, type SheetLegendEntry } from '../../format/print-sheet.js';

export type PrintScaleChoice = { id: string; inchesPerFoot: number };

interface PrintSetupOptions {
  /** Room the drawing needs at a scale. Notes keep a readable size, so a smaller scale needs more of it. */
  drawing: (scaleId: string, landscape: boolean) => { width: number; height: number };
  /** Paper id, as in PAPER_SIZES. */
  paper: string;
  legend?: SheetLegendEntry[];
  scales: readonly PrintScaleChoice[];
  landscape: boolean;
}

/** Whether the whole drawing and its legend come out on one sheet: the same layout the PDF is made with. */
export function printFits(options: Omit<PrintSetupOptions, 'scales'>, scaleId: string): boolean {
  const { drawing, paper, legend, landscape } = options;
  return layoutSheets({ drawing: drawing(scaleId, landscape), paper, landscape, scale: scaleId, legend }).onePage;
}

export function fittingPrintSetup(options: PrintSetupOptions & { scaleId: string }): { scaleId: string; landscape: boolean } {
  const { scales, scaleId, landscape } = options;
  const fits = (id: string, turned: boolean) => printFits({ ...options, landscape: turned }, id);
  const chosen = scales.find((scale) => scale.id === scaleId);
  // Fit to page always fits; a saved scale that fits is the user's to keep.
  if (!chosen || !chosen.inchesPerFoot) return { scaleId, landscape };
  if (fits(scaleId, landscape)) {
    return { scaleId, landscape };
  }
  // The same scale on the sheet turned the other way keeps the drawing measurable at the size they chose.
  if (fits(scaleId, !landscape)) {
    return { scaleId, landscape: !landscape };
  }
  // Otherwise the largest fixed scale that fits, preferring the orientation that matches the drawing's shape.
  const size = options.drawing(scaleId, landscape);
  const wide = size.width >= size.height;
  const orientations = wide === landscape ? [landscape, !landscape] : [!landscape, landscape];
  const fixed = scales
    .filter((scale) => scale.inchesPerFoot > 0 && scale.inchesPerFoot < chosen.inchesPerFoot)
    .sort((a, b) => b.inchesPerFoot - a.inchesPerFoot);
  for (const scale of fixed) {
    for (const turned of orientations) {
      if (fits(scale.id, turned)) {
        return { scaleId: scale.id, landscape: turned };
      }
    }
  }
  const fit = scales.find((scale) => !scale.inchesPerFoot);
  return { scaleId: fit?.id ?? scaleId, landscape: wide };
}

/**
 * The largest fixed scale that shows the whole plan on this paper, turning
 * the sheet if that lets a bigger scale fit. Export opens here, so a small
 * room fills its sheet instead of sitting on 40% of it. Null when no fixed
 * scale fits (Fit to page is the answer then).
 */
export function largestPrintSetup(options: PrintSetupOptions): { scaleId: string; landscape: boolean } | null {
  const { scales, landscape } = options;
  const size = options.drawing('1/8', landscape);
  const wide = size.width >= size.height;
  // Same scale either way: the sheet that matches the drawing's shape, then the one already chosen.
  const orientations = wide === landscape ? [landscape, !landscape] : [wide, landscape];
  const fixed = scales.filter((scale) => scale.inchesPerFoot > 0).sort((a, b) => b.inchesPerFoot - a.inchesPerFoot);
  for (const scale of fixed) {
    for (const turned of orientations) {
      if (printFits({ ...options, landscape: turned }, scale.id)) {
        return { scaleId: scale.id, landscape: turned };
      }
    }
  }
  return null;
}
