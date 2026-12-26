/**
 * Printing a plan at a stated scale.
 *
 * These drawings go to venues, and a venue wants a sheet it can measure: a plan
 * printed "to fit" is worthless if someone needs to check a 10ft clearance with
 * a scale rule. So the page is laid out at a real architectural scale — 1/8in
 * to the foot and friends — with a title block naming the scale it was drawn
 * at, and the sheet is sized to fit rather than the drawing squashed.
 */

import { BrowserWindow } from 'electron';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildSheets, PRINT_SCALE_LIST, type PrintSheetInput } from '../format/print-sheet.js';
import { atomicWriteFile } from './storage.js';

/** The scales a sheet can be printed at, for the print:scales channel. */
export const SCALES = PRINT_SCALE_LIST;

/** What the window sends to print a plan. The page itself is laid out in format/print-sheet.ts. */
export type PrintRequest = PrintSheetInput;

/**
 * Prints a self-contained HTML page (its own @page size) to PDF, for reports
 * the renderer builds, like the seat ratings page.
 */
export async function printHtmlToPdf(html: string, target: string, options: { footer?: string } = {}): Promise<void> {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true, javascript: false } });
  // From a file, not a data: address: a drawing over a photo runs to megabytes,
  // and the address itself ended up as the PDF's title.
  const folder = await mkdtemp(join(tmpdir(), 'venuedraft-print-'));
  try {
    const page = join(folder, 'sheet.html');
    await writeFile(page, html, 'utf8');
    await win.loadFile(page);
    const pdf = await win.webContents.printToPDF({
      preferCSSPageSize: true,
      printBackground: true,
      // A footer ("Page 1 of 14 · Job # 2146") prints in the page's bottom margin.
      ...(options.footer
        ? { displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: options.footer }
        : {}),
    });
    await atomicWriteFile(target, pdf, { backupPath: existsSync(target) ? `${target}.bak` : undefined });
  } finally {
    win.destroy();
    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Renders a plan's sheets to PDF in an offscreen window.
 *
 * A hidden `BrowserWindow` is the only way to get Chromium's PDF engine, which
 * is what makes the vector output print sharply at any size.
 */
export async function printPlanToPdf(
  request: PrintRequest,
  target: string,
): Promise<{ fits: boolean; pages: number }> {
  const { html, layout } = buildSheets(request);
  await printHtmlToPdf(html, target);
  return { fits: layout.drawingFits, pages: layout.pages.length };
}
