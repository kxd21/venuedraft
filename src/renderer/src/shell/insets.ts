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

/** The bars sit this far in from the window's edge (--rm-edge-gap, --rm-top). */
export const SHELL_EDGE = 12;
/** Step tiles. */
export const SHELL_TILES = 52;
/** The row of open plans over the tiles, when there is one (--rm-tabs). */
export const SHELL_TABS = 36;
/** The options row under them, and the bar along the bottom. */
export const SHELL_ROW = 44;
export const SHELL_GAP = 10;
/** The one-line status under the bottom bar. */
export const SHELL_STATUS = 24;
/** Width of the panel on the left (gear library, files, show setup). */
export const SHELL_LEFT = 300;
/** The Draw panel in its compact size: icons only. */
export const SHELL_DRAW_COMPACT = 172;

export interface ShellPanels {
  /** Bars and panels are hidden (Tab, Present, sitting in a seat). */
  clear: boolean;
  leftOpen: boolean;
  /** Width of the left panel when it is not the usual one. */
  leftWidth?: number;
  /** A second panel beside the block on the right (the Draw panel docked there), 0 while closed. */
  besideRight?: number;
  /** Width of the block on the right, 0 while closed. */
  rightWidth: number;
  /** The row of open plans is showing. */
  tabs?: boolean;
  /** Height of the patch list along the bottom, 0 while closed. */
  dock?: number;
}

export function shellInsets({ clear, leftOpen, leftWidth = SHELL_LEFT, besideRight = 0, rightWidth, tabs = false, dock = 0 }: ShellPanels): ViewInsets {
  if (clear) return NO_INSETS;
  return {
    top: SHELL_EDGE + (tabs ? SHELL_TABS + SHELL_GAP : 0) + SHELL_TILES + SHELL_GAP + SHELL_ROW + SHELL_GAP,
    right: rightWidth || besideRight ? SHELL_EDGE + rightWidth + (rightWidth && besideRight ? SHELL_GAP : 0) + besideRight : 0,
    bottom: SHELL_STATUS + SHELL_ROW + SHELL_GAP + (dock ? dock + SHELL_GAP : 0),
    left: leftOpen ? SHELL_EDGE + leftWidth : 0,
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
  const down = h >= 110;
  // The bars on top are always there, so only what is along the bottom (the
  // patch list on a small window) gives way first.
  const under = !down && height - insets.top >= 160;
  return {
    x: across ? insets.left : 0,
    y: down || under ? insets.top : 0,
    width: across ? w : width,
    height: down ? h : under ? height - insets.top : height,
  };
}

/**
 * Where the plan's rulers run: under the bars and beside the open panels, so
 * they frame the part of the plan you can see and nothing covers them.
 */
export function rulerFrame(width: number, height: number, insets: ViewInsets): { x: number; y: number; right: number; bottom: number } {
  const area = clearArea(width, height, insets);
  const covered = (inset: number) => (inset ? SHELL_GAP : 0);
  const across = area.width < width;
  return {
    x: area.x + (across ? covered(insets.left) : 0),
    y: area.y,
    right: area.x + area.width - (across ? covered(insets.right) : 0),
    bottom: area.y + area.height,
  };
}
