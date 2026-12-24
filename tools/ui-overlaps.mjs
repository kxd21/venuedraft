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
 * of its own buttons.
 *
 * The gate runs without WebGL, so it covers the flat views only. For the 3D half,
 * start the app with WEBGL=1 node tools/agent-cloud.mjs start, open a plan with a
 * few labels close together, and run this by itself.
 *
 * ONLY=3D or ONLY=seats runs that part; SHOTS=/some/folder keeps a picture of every state that failed.
 */
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { DEFAULT_CDP, connectCdp, sleep } from './ui-cdp.mjs';

const { ev, send, close, shot } = await connectCdp({ base: process.env.GROUNDPLAN_CDP || DEFAULT_CDP });

/** Everything that floats. A new floating bar belongs in this list. */
const FLOATING = [
  '.rs-steps', '.rs-title', '.rs-options-row > *', '.rs-bottom > *', '.rs-cables', '.rail', '.inspector', '.create-setup-pane',
  '.seat-bar', '.plan-3d-hud', '.seat-banner', '.plan-3d-walk', '.plan-3d-note', '.floors-stack', '.floors-panel',
  '.arming', '.room-outline-banner', '.place-on-banner', '.wall-edit-hud', '.selection-repeat-hud', '.table-quick-hud',
  '.canvas-mode-chip', '.ai-pill-live', '.toast', '.whats-new-banner', '.recovered-plan-banner', '.dimension-warning-banner',
];

const look = (lights) => ev(`(() => {
  const seen = [];
  for (const sel of ${JSON.stringify(FLOATING)}) for (const el of document.querySelectorAll(sel)) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    seen.push({ el, name: '.' + [...el.classList].join('.'), l: r.left, t: r.top, r: r.right, b: r.bottom });
  }
  if (${lights}) seen.push({ el: null, name: 'window buttons', l: 0, t: 0, r: 78 / (window.outerWidth && ${lights} > 1 ? ${lights} : 1), b: 36 });
  const bad = [];
  for (let i = 0; i < seen.length; i++) {
    const a = seen[i];
    if (a.l < -1 || a.t < -1 || a.r > innerWidth + 1 || a.b > innerHeight + 1) bad.push(a.name + ' runs off the window');
    if (a.el && a.el.matches('.seat-bar, .plan-3d-hud, .rs-options-row > *, .arming, .rs-bottom > *')) {
      const cut = [...a.el.querySelectorAll('button')].find((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && (q.right > a.r + 2 || q.left < a.l - 2 || q.bottom > a.b + 2); });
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
];
let failed = 0;
let checked = 0;
const only = process.env.SHOTS;
if (only) mkdirSync(only, { recursive: true });

async function check(state) {
  for (const [width, height] of SIZES) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(450);
    for (const mac of [false, true]) {
      // The Mac keeps its window buttons over the top left corner.
      const was = await ev(`(() => { const a = document.querySelector('.app'); const w = a.dataset.platform; a.dataset.platform = ${mac ? "'darwin'" : "'win32'"}; return w; })()`);
      await sleep(120);
      const zoom = await ev(`Number(getComputedStyle(document.querySelector('.app')).getPropertyValue('--page-zoom')) || 1`);
      const bad = await look(mac ? zoom + 1e-6 : 0);
      checked++;
      const id = `${state} ${width}x${height}${mac ? ' mac' : ''}`;
      if (bad.length) {
        failed++;
        console.log(`FAIL  overlap:${id}\n        ${[...new Set(bad)].join('\n        ')}`);
        if (only) await shot(path.join(only, `${id.replace(/[^\w]+/g, '-')}.png`)).catch(() => {});
      }
      await ev(`document.querySelector('.app').dataset.platform = ${JSON.stringify(was)}; true`);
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

if (!(await has('.plan-canvas-host'))) {
  console.error('ui-overlaps: open a plan first');
  await close?.();
  process.exit(2);
}
await press('Top', '.rs-bottom');
await sleep(400);
if (!['3D', 'seats'].includes(process.env.ONLY)) await modes('plan');
for (const side of process.env.ONLY ? [] : ['Front', 'Side']) {
  if (!(await press(side, '.rs-bottom'))) continue;
  await sleep(600);
  await check(side);
}
if (await press('3D', '.rs-bottom')) {
  // Software 3D takes a while to draw its first picture.
  for (let i = 0; i < 60 && !(await has('.seat-bar.is-top, .plan-3d-note')); i++) await sleep(500);
  await sleep(process.env.CI ? 1500 : 4000);
  if (await has('.seat-bar.is-top')) {
    if (process.env.ONLY !== 'seats') await modes('3D');
    await seats();
  }
  if (await has('.plan-3d-note')) console.log('SKIP  3D: no WebGL here');
  await press('Top', '.rs-bottom');
}
await send('Emulation.clearDeviceMetricsOverride', {});
console.log(`\n${checked - failed} of ${checked} window states clear`);
await close?.();
process.exit(failed ? 1 : 0);
