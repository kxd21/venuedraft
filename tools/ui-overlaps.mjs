#!/usr/bin/env node
/**
 * Nothing on screen may cover anything else.
 *
 *   npm run test:ui                 (part of the gate)
 *   node tools/ui-overlaps.mjs      (against a running app with a plan open)
 *
 * Every bar, panel and message floats over the plan and places itself, so two
 * of them can land in one spot, and a unit test never sees it. This walks the
 * window through its modes (Plan and Present, 2D and 3D, a selection, gear
 * being placed, side-by-side panels) at several window sizes and compares the
 * boxes. It fails when two overlap, one runs off the window, or one hides part
 * of its own buttons with no way to scroll to them.
 *
 * The gate runs without WebGL, so it covers the flat views only. For the 3D half,
 * start the app with WEBGL=1 node tools/agent-cloud.mjs start, open a plan with a
 * few labels close together, and run this by itself.
 *
 * ONLY=flat, 3D, seats, switches or menus runs that part; SHOTS=/some/folder keeps a picture of every state that failed.
 */
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { DEFAULT_CDP, connectCdp, sleep } from './ui-cdp.mjs';

const { ev, send, close, shot } = await connectCdp({ base: process.env.GROUNDPLAN_CDP || DEFAULT_CDP });

/** Everything that floats. A new floating bar belongs in this list. */
const FLOATING = [
  '.rs-tabs', '.rs-steps', '.rs-title', '.rs-options-row > *', '.rs-bottom > *', '.rs-cables', '.rail', '.inspector', '.create-setup-pane',
  '.seat-bar', '.plan-3d-hud', '.seat-banner', '.plan-3d-walk', '.plan-3d-note', '.floors-stack', '.floors-panel',
  '.arming', '.room-outline-banner', '.place-on-banner', '.wall-edit-hud', '.selection-repeat-hud', '.table-quick-hud',
  '.canvas-mode-chip', '.ai-pill-live', '.toast', '.whats-new-banner', '.recovered-plan-banner', '.dimension-warning-banner',
];

const look = (lights) => ev(`(() => {
  const seen = [];
  for (const sel of ${JSON.stringify(FLOATING)}) for (const el of document.querySelectorAll(sel)) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    // Full screen shows the 3D view alone, and the window has no buttons then.
    if (document.fullscreenElement && !document.fullscreenElement.contains(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    seen.push({ el, name: '.' + [...el.classList].join('.'), l: r.left, t: r.top, r: r.right, b: r.bottom });
  }
  if (${lights} && !document.fullscreenElement) seen.push({ el: null, name: 'window buttons', l: 0, t: 0, r: 78 / (window.outerWidth && ${lights} ? ${lights} : 1), b: 36 });
  const bad = [];
  for (let i = 0; i < seen.length; i++) {
    const a = seen[i];
    if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1 || a.b > innerHeight + 1) bad.push(a.name + ' runs off the window');
    if (a.el && a.el.matches('.rs-tabs, .seat-bar, .plan-3d-hud, .rs-options-row > *, .arming, .rs-bottom > *')) {
      const cut = [...a.el.querySelectorAll('button')].find((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && !b.closest('[data-more]') && (q.right > a.r + 2 || q.left < a.l - 2 || q.bottom > a.b + 2); });
      if (cut) bad.push(a.name + ' cuts off "' + (cut.textContent.trim() || cut.getAttribute('aria-label')) + '"');
    }
    for (const b of seen.slice(i + 1)) {
      if (a.el && b.el && (a.el.contains(b.el) || b.el.contains(a.el))) continue;
      const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
      const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
      if (w > 2 && h > 2) bad.push(a.name + ' overlaps ' + b.name);
    }
  }
  // Labels on the 3D view keep off each other.
  const tags = [...document.querySelectorAll('.seat-text-tag:not(.is-dot) > span')].filter((t) => t.checkVisibility({ visibilityProperty: true })).map((t) => ({ text: t.textContent, q: t.getBoundingClientRect() }));
  const line = document.querySelector('.statusbar');
  const bars = line && line.checkVisibility() && !document.fullscreenElement ? [...seen, { name: 'the status line', l: line.getBoundingClientRect().left, t: line.getBoundingClientRect().top, r: line.getBoundingClientRect().right, b: line.getBoundingClientRect().bottom }] : seen;
  for (const { text, q } of tags) for (const s of bars) if (Math.min(q.right, s.r) - Math.max(q.left, s.l) > 1 && Math.min(q.bottom, s.b) - Math.max(q.top, s.t) > 1 && s.name !== '.ai-pill-live' && !/toast/.test(s.name)) bad.push('label "' + text + '" is under ' + s.name);
  tags.forEach((a, i) => tags.slice(i + 1).forEach((b) => {
    if (Math.min(a.q.right, b.q.right) - Math.max(a.q.left, b.q.left) > 1 && Math.min(a.q.bottom, b.q.bottom) - Math.max(a.q.top, b.q.top) > 1) bad.push('label "' + a.text + '" overlaps "' + b.text + '"');
  }));
  return bad;
})()`);

const press = (label, inside = '') => ev(`(() => { const want = ${JSON.stringify(label)}; const b = [...document.querySelectorAll('${inside} button, ${inside} [role=tab]')].reverse().find((x) => x.checkVisibility() && !x.disabled && (x.textContent.trim() === want || x.getAttribute('aria-label') === want)); b?.click(); return !!b; })()`);
const keyPress = async (key, code, vk, modifiers = 0) => {
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(250);
};
const escape = () => keyPress('Escape', 'Escape', 27);
const has = (sel) => ev(`!!document.querySelector(${JSON.stringify(sel)})`);

const SIZES = [
  [1440, 900],
  [1200, 760],
  [1024, 680],
  // Half of a laptop screen, where the page is drawn at 75% (side by side).
  [960, 1150, 0.75],
];
let failed = 0;
let checked = 0;
const only = process.env.SHOTS;
if (only) mkdirSync(only, { recursive: true });

/** Bars slide and the labels follow on the next frames, slowly without a graphics card. */
async function settled(lights) {
  let bad = await look(lights);
  for (let i = 0; bad.length && i < 40; i++) {
    await sleep(400);
    bad = await look(lights);
  }
  return bad;
}

async function check(state) {
  for (const [width, height, half] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(450);
    for (const mac of [false, true]) {
      // The Mac keeps its window buttons over the top left corner.
      const was = await ev(`(() => { const a = document.querySelector('.app'); const w = a.dataset.platform; a.dataset.platform = ${mac ? "'darwin'" : "'win32'"}; return w; })()`);
      const asWas = half && (await ev(`(() => { const s = document.querySelector('.app').style; const z = s.getPropertyValue('--page-zoom'); s.setProperty('--page-zoom', '${half}'); return z; })()`));
      await sleep(120);
      const zoom = await ev(`Number(getComputedStyle(document.querySelector('.app')).getPropertyValue('--page-zoom')) || 1`);
      const bad = await settled(mac ? zoom + 1e-6 : 0);
      checked++;
      const id = `${state} ${width}x${height}${mac ? ' mac' : ''}`;
      if (bad.length) {
        failed++;
        console.log(`FAIL  overlap:${id}\n        ${[...new Set(bad)].join('\n        ')}`);
        if (only) await shot(path.join(only, `${id.replace(/[^\w]+/g, '-')}.png`)).catch(() => {});
      }
      await ev(`document.querySelector('.app').dataset.platform = ${JSON.stringify(was)}; true`);
      if (half) await ev(`document.querySelector('.app').style.setProperty('--page-zoom', ${JSON.stringify(asWas)}); true`);
    }
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
}

async function place() {
  if (!(await has('[aria-label="Search items to add"]'))) {
    await press('Gear');
    await sleep(400);
    await press('Add gear');
    await sleep(700);
  }
  const ok = await ev(`(() => { const b = document.querySelector('.rail .palette-place'); b?.click(); return !!b; })()`);
  await sleep(500);
  return ok;
}

async function modes(view) {
  await escape();
  await check(`${view}`);
  await keyPress('a', 'KeyA', 65, 2);
  await check(`${view}, all selected`);
  if (await press('Properties')) {
    await sleep(300);
    await check(`${view}, Properties`);
  }
  if (view === '3D' && (await press('Edit'))) {
    await check(`${view}, editing`);
    await press('Edit');
  }
  await escape();
  if (await place()) await check(`${view}, placing`);
  await escape();
  await escape();
  if (await press('Present')) {
    await sleep(900);
    await check(`${view}, presenting`);
    await escape();
    await sleep(500);
    if (await has('.is-chrome-present')) await press('Esc to show');
  }
}

/** The 3D view's own modes: measuring, picking a seat, sitting in it, walking. */
async function seats() {
  // Edit and the notes both stand over the room bar, one above the other.
  const editing = await ev(`document.querySelector('.plan-3d-edit.is-on') !== null`);
  if (editing || (await press('Edit', '.plan-3d-edit'))) {
    if (await press('Rate seats', '.seat-bar')) {
      await check('3D, editing with the seats rated');
      await press('Rate seats', '.seat-bar');
    }
    if (await press('Measure', '.seat-bar')) {
      await check('3D, editing and measuring');
      await press('Done', '.seat-banner');
    }
    if (!editing) await press('Edit', '.plan-3d-edit');
  }
  if (await press('Measure', '.seat-bar')) {
    await check('3D, measuring');
    await escape();
  }
  await escape();
  await press('Sit in a seat');
  await check('3D, picking a seat');
  await escape();
  await keyPress('a', 'KeyA', 65, 2);
  await press('Sit in a seat');
  await sleep(1500);
  if (await has('.seat-bar.is-seated')) {
    await check('3D, in a seat');
    if (await press('Move', '.seat-bar')) await check('3D, in a seat, moving gear');
    if (await press('Measure', '.seat-bar')) await check('3D, in a seat, measuring');
    await escape();
  }
  await escape();
  await escape();
  if (await press('Walk')) {
    await sleep(1200);
    await check('3D, walking');
    await press('Exit walk');
    await escape();
  }
}

/**
 * Every way from one mode to another. Each mode can be right on its own and
 * wrong after another one, so this goes through all ordered pairs, checks each
 * landing, and wants a mode to look the same however you got there.
 */
async function switches(with3d) {
  const on = (sel) => has(sel);
  const go = {
    plan: async () => press('Top', '.rs-bottom'),
    panels: async () => {
      if (!(await on('.inspector:not([hidden])'))) await press('Show the side panel');
      return true;
    },
    present: async () => press('Present', '.rs-title'),
    hidden: async () => {
      await ev('document.activeElement?.blur(); true');
      await keyPress('Tab', 'Tab', 9);
      return on('.is-chrome-hidden');
    },
    placing: place,
  };
  if (with3d) {
    go['3D'] = () => press('3D', '.rs-bottom');
    go.walk = () => press('Walk', '.plan-3d-hud');
    go.seat = async () => {
      await keyPress('a', 'KeyA', 65, 2);
      if (!(await press('Sit in a seat', '.seat-bar'))) return false;
      await sleep(900);
      return on('.seat-bar.is-seated');
    };
    go['full screen'] = async () => {
      const spot = await ev(`(() => { const b = document.querySelector('.seat-bar button[aria-label*="ull screen"], .seat-bar button[title*="ull screen"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      if (!spot) return false;
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...spot, button: 'left', clickCount: 1 });
      await sleep(900);
      return on('.is-presenting');
    };
  }
  const names = Object.keys(go);
  const seen = new Map();
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev("document.querySelector('.app').dataset.platform = 'darwin'; true");
  const zoom = await ev(`Number(getComputedStyle(document.querySelector('.app')).getPropertyValue('--page-zoom')) || 1`);
  const reset = async () => {
    await ev('document.fullscreenElement && document.exitFullscreen(); true');
    await escape();
    await press('Done', '.seat-bar');
    await press('Stop', '.plan-3d-walk');
    await escape();
    await press('Esc to show');
    await press('Tab to show');
    await escape();
    await sleep(250);
    // A test window with no window manager can miss that it left full screen.
    await ev("delete document.querySelector('.app').dataset.fullscreen; true");
  };
  const base = with3d ? '3D' : 'plan';
  let pairs = 0;
  for (const from of names.filter((n) => !process.env.FROM || process.env.FROM.split(',').includes(n))) {
    for (const to of names) {
      if (from === to) continue;
      await reset();
      await go[base]();
      await sleep(250);
      if (!(await go[from]())) continue;
      await sleep(350);
      if (!(await go[to]())) continue; // that way is not offered from here
      await sleep(500);
      pairs++;
      checked++;
      const bad = await settled(zoom + 1e-6);
      if (bad.length) {
        failed++;
        console.log(`FAIL  switch:${from} to ${to}\n        ${[...new Set(bad)].join('\n        ')}`);
        if (only) await shot(path.join(only, `switch-${from}-${to}.png`.replace(/ /g, '-'))).catch(() => {});
      }
    }
    // Back to the start: nothing of the mode may stay behind.
    await reset();
    await go[base]();
    await sleep(500);
    const layout = () => ev(`JSON.stringify(['.rs-steps', '.rs-title', '.rs-bottom', '.seat-bar', '.plan-3d-hud[role=radiogroup]'].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [s, Math.round(r.left), Math.round(r.top)] : [s, null]; }))`);
    checked++;
    let home = await layout();
    const first = seen.get(base) ?? seen.set(base, home).get(base);
    for (let i = 0; home !== first && i < 40; i++) {
      await sleep(400);
      home = await layout();
    }
    if (home !== first) {
      failed++;
      console.log(`FAIL  switch:back from ${from}\n        was ${first}\n        now ${home}`);
    }
  }
  console.log(`· ${pairs} switches between views`);
}

/**
 * A bar squeezed too narrow still gives up every tool: a plain mouse wheel over
 * it brings the last button in, and the cut-off end is marked.
 */
async function squeezed() {
  await escape();
  await press('Gear');
  await sleep(400);
  for (const sel of ['.rs-steps', '.rs-options', '.rs-view', '.rs-tools > .editor-tool-actions']) {
    checked++;
    const spot = await ev(`(async () => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; b.style.maxWidth = '120px'; await new Promise((r) => setTimeout(r, 250)); const q = b.getBoundingClientRect(); return { x: q.left + 40, y: q.top + q.height / 2, more: b.dataset.more ?? '' }; })()`);
    let end = null;
    if (spot) {
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: spot.x, y: spot.y, deltaX: 0, deltaY: 2000 });
      await sleep(350);
      end = await ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); const last = [...b.querySelectorAll('button')].filter((x) => x.checkVisibility()).at(-1); const q = last.getBoundingClientRect(); const hit = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); const more = b.dataset.more ?? ''; const ok = last.contains(hit); b.style.maxWidth = ''; b.scrollLeft = 0; return { more, ok }; })()`);
    }
    if (spot?.more !== 'right' || end?.more !== 'left' || !end?.ok) {
      failed++;
      console.log(`FAIL  squeezed:${sel} does not scroll to its last button (${JSON.stringify({ spot, end })})`);
    }
  }
}

/** Whatever opens over the plan when a button is pressed. */
const MENUS = '.plan-context-menu, .seat-menu, .rs-pop, .vd-picker, .inventory-more-menu, .floors-panel';
/** The smallest window the app allows, and two everyday ones. */
const MENU_SIZES = [[1440, 900], [1200, 760], [940, 600]];

/** What is wrong with the menus that are open: off the window, over their button, or cut off. */
const menuFaults = () => ev(`(() => {
  const bad = [];
  const opener = document.querySelector('[data-menu-check]')?.getBoundingClientRect();
  const menus = [...document.querySelectorAll('${MENUS}')].filter((m) => m.checkVisibility({ visibilityProperty: true }));
  for (const m of menus) {
    const r = m.getBoundingClientRect();
    const name = (m.getAttribute('aria-label') || m.className) + ' menu';
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push(name + ' runs off the window (' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ' in ' + innerWidth + 'x' + innerHeight + ')');
    if (opener && !(Number(m.dataset.depth) > 0) && Math.min(r.right, opener.right) - Math.max(r.left, opener.left) > 1 && Math.min(r.bottom, opener.bottom) - Math.max(r.top, opener.top) > 1) bad.push(name + ' covers its own button');
    // Every row can be reached: scrolled to, it is what a click there would hit.
    const rows = [...m.querySelectorAll('button, [role=option], input')].filter((b) => b.checkVisibility());
    const was = m.scrollTop;
    for (const row of [rows[0], rows.at(-1)]) {
      if (!row) continue;
      row.scrollIntoView({ block: 'nearest' });
      const q = row.getBoundingClientRect();
      const hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
      if (!hit || !m.contains(hit)) bad.push(name + ' hides "' + row.textContent.trim().slice(0, 40) + '"');
    }
    m.scrollTop = was;
  }
  return { open: menus.length, bad };
})()`);

/** Presses every button that opens a menu, and every submenu in it, at each window size. */
async function menus(where) {
  let opened = 0;
  for (const [width, height] of MENU_SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    const openers = `[...document.querySelectorAll('[aria-haspopup=menu], [aria-haspopup=listbox], [aria-label="More tools"], .inventory-more-actions > summary')].filter((b) => /BUTTON|SUMMARY/.test(b.tagName) && !b.disabled && b.checkVisibility({ visibilityProperty: true }) && !b.closest('${MENUS}') && b.getBoundingClientRect().top < innerHeight && b.getBoundingClientRect().bottom > 0)`;
    // A long list repeats one menu on every row, so the first and the last row do.
    const names = await ev(`(() => { const all = ${openers}; const kinds = new Map(); all.forEach((b, i) => { const k = b.className + b.closest('[class]')?.parentElement?.className; kinds.set(k, [...(kinds.get(k) ?? []), i]); }); return [...kinds.values()].flatMap((l) => (l.length > 4 ? [l[0], l.at(-1)] : l)); })()`);
    for (const index of names) {
      const name = await ev(`(() => { document.querySelector('[data-menu-check]')?.removeAttribute('data-menu-check'); const b = ${openers}[${index}]; if (!b) return null; b.dataset.menuCheck = ''; b.click(); return b.getAttribute('aria-label') || b.textContent.trim(); })()`);
      if (name == null) continue;
      await sleep(220);
      const report = async (what) => {
        const { open, bad } = await menuFaults();
        if (!open) return false;
        checked++;
        opened++;
        if (bad.length) {
          failed++;
          console.log(`FAIL  menu:${where}, ${what} ${width}x${height}\n        ${[...new Set(bad)].join('\n        ')}`);
          if (only) await shot(path.join(only, `menu-${where}-${what}-${width}`.replace(/[^\w]+/g, '-') + '.png')).catch(() => {});
        }
        return true;
      };
      if (await report(name)) {
        const subs = await ev(`document.querySelectorAll('.plan-context-menu[data-depth="0"] > .has-submenu:not(:disabled)').length`);
        for (let i = 0; i < subs; i++) {
          const sub = await ev(`(() => { const b = document.querySelectorAll('.plan-context-menu[data-depth="0"] > .has-submenu:not(:disabled)')[${i}]; b.scrollIntoView({ block: 'nearest' }); return new Promise((r) => setTimeout(() => { b.click(); r(b.querySelector('.plan-context-label').textContent); }, 60)); })()`);
          await sleep(160);
          await report(`${name} > ${sub}`);
        }
      }
      // Shut it the way a person would: Escape, or the button again.
      await escape();
      if (await has(MENUS)) await ev(`document.querySelector('[data-menu-check][aria-expanded=true], details[open] > [data-menu-check]')?.click(); true`);
    }
  }
  await ev(`document.querySelector('[data-menu-check]')?.removeAttribute('data-menu-check'); true`);
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(200);
  console.log(`· ${opened} menus opened: ${where}`);
}

/** Right-clicks near each corner of the plan: the menu stays in the window. */
async function rightClicks() {
  for (const [width, height] of MENU_SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    const spots = await ev(`(() => { const r = document.querySelector('.plan-canvas-host').getBoundingClientRect(); const out = []; for (let x = r.left + 30; x < r.right; x += r.width / 5) for (let y = r.top + 30; y < r.bottom; y += r.height / 6) if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') out.push({ x, y }); return out; })()`);
    for (const spot of [spots[0], spots.at(-1)]) {
      if (!spot) continue;
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, ...spot, button: 'right', clickCount: 1 });
      await sleep(250);
      const { open, bad } = await menuFaults();
      if (open) checked++;
      if (bad.length) {
        failed++;
        console.log(`FAIL  menu:right-click at ${Math.round(spot.x)},${Math.round(spot.y)} ${width}x${height}\n        ${bad.join('\n        ')}`);
      }
      await escape();
    }
  }
}

if (!(await has('.plan-canvas-host'))) {
  console.error('ui-overlaps: open a plan first');
  await close?.();
  process.exit(2);
}
await press('Top', '.rs-bottom');
await sleep(400);
if (!process.env.ONLY || process.env.ONLY === 'flat') {
  await modes('plan');
  await squeezed();
  await switches(false);
}
if (!process.env.ONLY || process.env.ONLY === 'menus') {
  await rightClicks();
  for (const step of ['Room', 'Seating', 'Cables', 'Check', 'Paperwork', 'Plans', 'Gear']) {
    if (!(await press(step, '.rs-steps'))) continue;
    await sleep(400);
    await menus(step);
  }
  if ((await press('Inventory', '.rs-options-row')) || (await press('Inventory'))) {
    await sleep(900);
    await menus('Inventory');
    await press('Gear', '.rs-steps');
    await sleep(600);
    if (!(await has('.plan-canvas-host'))) await press('Plan', '.rs-title');
    await sleep(600);
  }
}
for (const side of process.env.ONLY && process.env.ONLY !== 'flat' ? [] : ['Front', 'Side']) {
  if (!(await press(side, '.rs-bottom'))) continue;
  await sleep(600);
  await check(side);
}
if (process.env.ONLY !== 'flat' && (await press('3D', '.rs-bottom'))) {
  // Software 3D takes a while to draw its first picture.
  for (let i = 0; i < 60 && !(await has('.seat-bar.is-top, .plan-3d-note')); i++) await sleep(500);
  await sleep(process.env.CI ? 1500 : 4000);
  if (await has('.seat-bar.is-top')) {
    const part = process.env.ONLY;
    if (!part || part === 'menus') await menus('3D');
    if (!part || part === '3D') await modes('3D');
    if (!part || part === '3D' || part === 'seats') await seats();
    if (!part || part === 'switches') await switches(true);
  }
  if (await has('.plan-3d-note')) console.log('SKIP  3D: no WebGL here');
  await press('Top', '.rs-bottom');
}
await send('Emulation.clearDeviceMetricsOverride', {});
console.log(`\n${checked - failed} of ${checked} window states clear`);
await close?.();
process.exit(failed ? 1 : 0);
