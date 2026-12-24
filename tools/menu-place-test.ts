/** Menus stand beside their button and stay whole inside the window. */
import assert from 'node:assert/strict';
import { MENU_GAP, MENU_MARGIN, placeMenu, type MenuRect } from '../src/renderer/src/menu-place.js';

const room = { width: 1000, height: 660 };
const button = (left: number, top: number): MenuRect => ({ left, top, right: left + 60, bottom: top + 32 });

for (const height of [80, 300, 640, 1200])
  for (const width of [180, 290])
    for (const x of [0, 400, 940])
      for (const y of [12, 300, 616]) {
        const b = button(x, y);
        const at = placeMenu({ width, height }, room, { button: b });
        const tall = Math.min(height, at.maxHeight);
        const name = `${width}x${height} menu from a button at ${x},${y}`;
        assert.ok(at.left >= MENU_MARGIN && at.left + width <= room.width - MENU_MARGIN, `${name}: sides inside`);
        assert.ok(at.top >= MENU_MARGIN && at.top + tall <= room.height - MENU_MARGIN, `${name}: top and bottom inside`);
        assert.ok(at.top >= b.bottom + MENU_GAP || at.top + tall <= b.top - MENU_GAP, `${name}: clear of its button`);
      }

// The View menu on the bottom bar opens upward and ends just above it.
const view = placeMenu({ width: 290, height: 560 }, room, { button: button(700, 600) });
assert.equal(view.top + 560, 600 - MENU_GAP);

// A right-click opens at the pointer, and slides up near the bottom.
assert.deepEqual(placeMenu({ width: 200, height: 100 }, room, { point: { x: 50, y: 60 } }), { left: 50, top: 60, maxHeight: 644 });
assert.equal(placeMenu({ width: 200, height: 300 }, room, { point: { x: 50, y: 600 } }).top, 660 - MENU_MARGIN - 300);

// A submenu goes to the left of its row when the right has no room.
const row = { left: 700, top: 200, right: 980, bottom: 232 };
assert.equal(placeMenu({ width: 240, height: 200 }, room, { row }).left, 700 - 240 + 2);

console.log('menu-place: ok');
