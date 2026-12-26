/**
 * Who a key press belongs to: a field, a control, a dialog or the plan.
 *
 * The plan's shortcuts listen on the whole window, so they have to know when
 * the key was meant for something else. Checking only for INPUT and TEXTAREA
 * let Delete pressed in Settings delete the item selected behind it, and let a
 * checkbox that had been clicked swallow every shortcut.
 */

import type { CommandId } from '../../shell/command-ids.js';

/** The parts of an element these rules read, so they can be tested without a page. */
export interface KeyTarget {
  tagName: string;
  type?: string;
  isContentEditable?: boolean;
}

const TEXT_INPUTS = new Set([
  '', 'text', 'search', 'number', 'email', 'url', 'tel', 'password', 'date', 'time', 'datetime-local', 'month', 'week',
]);

/** True for anything you type into. Letters, Delete and arrows all stay there. */
export function isTypingTarget(target: KeyTarget | null | undefined): boolean {
  if (!target) return false;
  if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  return target.tagName === 'INPUT' && TEXT_INPUTS.has((target.type ?? '').toLowerCase());
}

const CONTROL_KEYS = new Set([
  ' ', 'Enter', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
]);

/** True for the keys a checkbox, radio button or slider uses itself. */
export function controlUsesKey(target: KeyTarget | null | undefined, key: string): boolean {
  return target?.tagName === 'INPUT' && !isTypingTarget(target) && CONTROL_KEYS.has(key);
}

/** The open dialog that puts the rest of the window out of reach, if there is one. */
export function openModal(doc: Document = document): Element | null {
  return Array.from(doc.querySelectorAll('[aria-modal="true"]')).find((el) => el.getClientRects().length > 0) ?? null;
}

/** True for the plan shortcuts that change or pick up something, which wait while presenting. */
export function changesPlan(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  if (e.metaKey || e.ctrlKey) return /^[adgxyz]$/i.test(e.key);
  if (e.altKey) return /^Arrow/.test(e.key);
  return /^(Delete|Backspace|Arrow.*|\[|\]|[adeglmrstvw])$/i.test(e.key);
}

/**
 * True for the commands that change the plan, or open something made for
 * changing it. They wait while presenting, whichever menu, key or button sent
 * them: presenting shows the plan to someone.
 */
export function commandChangesPlan(id: CommandId): boolean {
  if (id.startsWith('edit.')) return id !== 'edit.copy';
  if (/^(room|wall|seating|stage|led|insert|shape)\./.test(id)) return true;
  if (id.startsWith('tool.')) return id !== 'tool.select' && id !== 'tool.hand' && id !== 'tool.measure';
  if (id.startsWith('floors.')) return id !== 'floors.up' && id !== 'floors.down';
  return id === 'plan.fix-show' || id === 'plan.dimension-room' || id === 'plan.dimension-room-corners' || id === 'view.snap';
}
