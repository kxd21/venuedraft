/**
 * How much of the plan the floating bars and panels cover, in CSS pixels.
 *
 * The plan runs edge to edge under the glass, so "fit" and "centre" mean the
 * part of the sheet that is still clear. App works the insets out from what is
 * open and hands them to whichever view is showing (plan, Front/Side, 3D).
 */
export interface ViewInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_INSETS: ViewInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** The plan's rulers run along the top and left edge; the bars start inside them. */
export const SHELL_EDGE = 34;
/** Step tiles. */
export const SHELL_TILES = 52;
/** The options row under them, and the bar along the bottom. */
export const SHELL_ROW = 44;
export const SHELL_GAP = 10;
/** The one-line status under the bottom bar. */
export const SHELL_STATUS = 24;
/** Width of the panel on the left (gear library, files, show setup). */
export const SHELL_LEFT = 300;

export interface ShellPanels {
  /** Bars and panels are hidden (Tab, Present, sitting in a seat). */
  clear: boolean;
  leftOpen: boolean;
  /** Width of the block on the right, 0 while closed. */
  rightWidth: number;
  /** Height of the patch list along the bottom, 0 while closed. */
  dock?: number;
}

export function shellInsets({ clear, leftOpen, rightWidth, dock = 0 }: ShellPanels): ViewInsets {
  if (clear) return NO_INSETS;
  return {
    top: SHELL_EDGE + SHELL_TILES + SHELL_GAP + SHELL_ROW + SHELL_GAP,
    right: rightWidth ? SHELL_EDGE + rightWidth : 0,
    bottom: SHELL_STATUS + SHELL_ROW + SHELL_GAP + (dock ? dock + SHELL_GAP : 0),
    left: leftOpen ? SHELL_EDGE + SHELL_LEFT : 0,
  };
}

/**
 * The clear part of a view. A window too small to leave a useful area falls
 * back to the whole view: a plan under glass beats a plan the size of a stamp.
 */
export function clearArea(width: number, height: number, insets: ViewInsets): { x: number; y: number; width: number; height: number } {
  const w = width - insets.left - insets.right;
  const h = height - insets.top - insets.bottom;
  const across = w >= 220;
  const down = h >= 160;
  return {
    x: across ? insets.left : 0,
    y: down ? insets.top : 0,
    width: across ? w : width,
    height: down ? h : height,
  };
}
