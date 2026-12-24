#!/usr/bin/env node
/**
 * The app has to work without a mouse.
 *
 *   npm run test:ui                 (part of the gate)
 *   node tools/ui-keyboard.mjs      (against a running app with a plan open)
 *
 * For every dialog reachable from the steps: focus moves in when it opens, Tab
 * stays inside, Escape closes it and focus returns to the button. The same
 * return for menus, and a way out of the plan with Tab.
 */
import { DEFAULT_CDP, connectCdp, sleep } from './ui-cdp.mjs';

const { ev, send, close } = await connectCdp({ base: process.env.GROUNDPLAN_CDP || DEFAULT_CDP });
let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'pass' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
  if (!ok) failed++;
};

const key = async (name, vk, modifiers = 0) => {
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, code: name, windowsVirtualKeyCode: vk, modifiers });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: vk, modifiers });
};
/** Focuses and clicks a button by its words, as Enter on it would. */
const press = (label, within = '') =>
  ev(`(() => { const b = [...document.querySelectorAll('${within} button')].find((x) => x.checkVisibility() && !x.disabled && (x.getAttribute('aria-label') === ${JSON.stringify(label)} || x.textContent.trim() === ${JSON.stringify(label)} || (x.querySelector('span')?.textContent.trim() === ${JSON.stringify(label)}))); if (!b) return false; b.focus(); window.__opener = b; b.click(); return true; })()`);
const until = async (expression, ms = 4000) => {
  for (let waited = 0; waited < ms; waited += 100) {
    if (await ev(expression)) return true;
    await sleep(100);
  }
  return false;
};
const MODAL = `[...document.querySelectorAll('[aria-modal="true"]')].filter((d) => d.getClientRects().length).pop()`;
const step = async (name) => {
  const on = await ev(`!!document.querySelector('.rs-steps .is-on, .rs-steps [aria-pressed="true"], .rs-steps [aria-current]')?.textContent.includes(${JSON.stringify(name)})`);
  if (!on || !(await ev(`!!document.querySelector('.rs-options-row button')`))) await press(name, '.rs-steps');
  await sleep(350);
};

console.log('Dialogs');
for (const [tile, option] of [['Seating', 'Stage'], ['Seating', 'LED wall'], ['Seating', 'Templates'], ['Paperwork', 'Crew packet']]) {
  await step(tile);
  if (!(await press(option, '.rs-options-row')) && !(await press(option, '.rs-panel'))) {
    check(`${option} opens`, false, 'no such button');
    continue;
  }
  if (!(await until(`!!${MODAL}`))) {
    check(`${option} opens`, false);
    continue;
  }
  check(`${option}: focus moves in`, await until(`${MODAL}.contains(document.activeElement)`));
  let out = 0;
  for (let i = 0; i < 45; i++) {
    await key('Tab', 9, i > 35 ? 8 : 0);
    if (!(await ev(`${MODAL}?.contains(document.activeElement) ?? false`))) out++;
  }
  check(`${option}: Tab stays inside`, out === 0, `${out} of 45 landed outside`);
  await key('Escape', 27);
  check(`${option}: Escape closes it`, await until(`!${MODAL}`));
  check(`${option}: focus returns to its button`, await until(`document.activeElement === window.__opener`));
}

console.log('Menus');
for (const [name, selector] of [['Plan menu', '.rs-name'], ['App menu', '.gp-guide-launcher']]) {
  await ev(`(() => { const b = document.querySelector('${selector}'); b.focus(); window.__opener = b; b.click(); })()`);
  check(`${name}: focus moves in`, await until(`!!document.activeElement.closest('.plan-context-menu')`));
  await key('Escape', 27);
  check(`${name}: focus returns to its button`, await until(`document.activeElement === window.__opener`));
}

console.log('The plan');
// However the mouse was used before, Tab gets out within three presses.
await ev(`document.querySelector('.plan-canvas-host canvas, canvas')?.focus()`);
let left = false;
for (let i = 0; i < 3 && !left; i++) {
  await key('Tab', 9);
  await sleep(120);
  left = await ev(`document.activeElement !== document.body && document.activeElement.tagName !== 'CANVAS' && !document.activeElement.closest('.plan-canvas-host')`);
}
check('Tab leaves the plan', left);
check('the panels are still there', await ev(`!document.querySelector('.app').classList.contains('is-chrome-hidden')`));

console.log(failed ? `\n${failed} failed` : '\nkeyboard: ok');
close();
process.exit(failed ? 1 : 0);
