/**
 * Where a menu goes: beside the button that opened it, never over it, and
 * always whole inside the window. A menu taller than its room scrolls.
 */

export interface MenuRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface MenuPlace {
  left: number;
  top: number;
  maxHeight: number;
}

/** Space kept to the window's edge, and between a button and its menu. */
export const MENU_MARGIN = 8;
export const MENU_GAP = 6;

/** The spot, clamped so the menu's sides stay inside the window. */
const inside = (at: number, size: number, room: number): number =>
  Math.max(MENU_MARGIN, Math.min(at, room - MENU_MARGIN - size));

export function placeMenu(
  menu: { width: number; height: number },
  room: { width: number; height: number },
  by: { button: MenuRect } | { row: MenuRect } | { point: { x: number; y: number } },
): MenuPlace {
  if ('button' in by) {
    const { button } = by;
    const below = room.height - MENU_MARGIN - (button.bottom + MENU_GAP);
    const above = button.top - MENU_GAP - MENU_MARGIN;
    const up = menu.height > below && above > below;
    const maxHeight = Math.max(0, up ? above : below);
    const left = button.left + menu.width > room.width - MENU_MARGIN ? button.right - menu.width : button.left;
    return {
      left: inside(left, menu.width, room.width),
      top: up ? button.top - MENU_GAP - Math.min(menu.height, maxHeight) : button.bottom + MENU_GAP,
      maxHeight,
    };
  }
  const maxHeight = room.height - 2 * MENU_MARGIN;
  const height = Math.min(menu.height, maxHeight);
  let left: number;
  let top: number;
  if ('row' in by) {
    left = by.row.right - 2;
    if (left + menu.width > room.width - MENU_MARGIN) left = by.row.left - menu.width + 2;
    top = by.row.top - 6;
  } else {
    left = by.point.x;
    if (left + menu.width > room.width - MENU_MARGIN) left = by.point.x - menu.width;
    top = by.point.y;
  }
  // Too tall to open downward: slide up just enough to fit, as macOS and
  // Windows do, rather than flipping the whole menu above the pointer.
  return { left: inside(left, menu.width, room.width), top: inside(top, height, room.height), maxHeight };
}

/**
 * For a menu that hangs from its button in CSS: moves it sideways into the
 * window, and lets it scroll where it is taller than the room it has. Use as
 * the menu's `ref`.
 */
export function keepInside(menu: HTMLElement | null): void {
  if (!menu) return;
  const box = menu.getBoundingClientRect();
  menu.style.translate = `${inside(box.left, box.width, window.innerWidth) - box.left}px 0`;
  const upward = box.bottom <= (menu.parentElement?.getBoundingClientRect().top ?? 0);
  menu.style.maxHeight = `${Math.floor(upward ? box.bottom - MENU_MARGIN : window.innerHeight - MENU_MARGIN - box.top)}px`;
  menu.style.overflowY = 'auto';
}
