/**
 * Keyboard focus for every dialog, in one place.
 *
 * A dialog says `aria-modal="true"`, which promises that the rest of the
 * window is out of reach. That was only true for the mouse: Tab walked through
 * the plan behind the dialog, and closing one dropped focus to nowhere. This
 * watches for modal dialogs coming and going and keeps the promise for all of
 * them, so a new dialog gets it without doing anything.
 *
 * - Opening: focus moves into the dialog, unless it already put it somewhere.
 * - Tab and Shift+Tab stay inside it.
 * - Closing: focus goes back to whatever opened it.
 */

const MODAL = '[aria-modal="true"]';
const TABBABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]',
].join(',');

let restoring = false;
/** True while focus is being put back, so it does not pop a tooltip. */
export const isRestoringFocus = (): boolean => restoring;

/** Puts focus back without scrolling or tooltips. False when it cannot be focused any more. */
export function restoreFocus(element: Element | null | undefined): boolean {
  if (!(element instanceof HTMLElement) || !element.isConnected || element === document.body) return false;
  restoring = true;
  try {
    element.focus({ preventScroll: true });
  } finally {
    restoring = false;
  }
  return document.activeElement === element;
}

const shown = (element: Element): boolean => element.getClientRects().length > 0;

function tabbable(root: HTMLElement): HTMLElement[] {
  const all = Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      shown(element) &&
      getComputedStyle(element).visibility !== 'hidden' &&
      !element.closest('[inert]'),
  );
  // One radio group is one stop, on the button that is chosen.
  return all.filter((element) => {
    if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || element.checked || !element.name) return true;
    return !all.some((other) => other instanceof HTMLInputElement && other.type === 'radio' && other.name === element.name && other.checked);
  });
}

export function installDialogFocus(): void {
  const open: Array<{ dialog: HTMLElement; opener: Element | null }> = [];
  /** Focus history, newest first: a dialog that focuses itself hides its opener. */
  const recent: Element[] = [];

  const top = (): HTMLElement | null => open[open.length - 1]?.dialog ?? null;
  const nowhere = (): boolean => !document.activeElement || document.activeElement === document.body;

  const sync = (): void => {
    const present = Array.from(document.querySelectorAll<HTMLElement>(MODAL)).filter(shown);
    for (let i = open.length - 1; i >= 0; i--) {
      const entry = open[i]!;
      if (present.includes(entry.dialog)) continue;
      open.splice(i, 1);
      if (nowhere() && !restoreFocus(entry.opener)) top()?.focus({ preventScroll: true });
    }
    for (const dialog of present) {
      if (open.some((entry) => entry.dialog === dialog)) continue;
      const opener = recent.find((element) => element.isConnected && !dialog.contains(element)) ?? null;
      open.push({ dialog, opener });
      if (dialog.contains(document.activeElement)) continue;
      if (!dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
      dialog.focus({ preventScroll: true });
    }
  };

  document.addEventListener(
    'focusin',
    (event) => {
      if (!(event.target instanceof Element)) return;
      const at = recent.indexOf(event.target);
      if (at !== -1) recent.splice(at, 1);
      recent.unshift(event.target);
      recent.length = Math.min(recent.length, 12);
    },
    true,
  );

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    // After React has finished, including fields that focus themselves.
    requestAnimationFrame(() => {
      queued = false;
      sync();
    });
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-modal'] });

  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey) return;
      const dialog = top();
      if (!dialog?.isConnected) return;
      const active = document.activeElement;
      // A dropdown opened from the dialog is drawn outside it and has its own keys.
      if (active && !dialog.contains(active) && active.closest('[role="listbox"], [role="menu"]')) return;
      const stops = tabbable(dialog);
      if (!stops.length) {
        event.preventDefault();
        dialog.focus({ preventScroll: true });
        return;
      }
      const first = stops[0]!;
      const last = stops[stops.length - 1]!;
      const outside = !active || !dialog.contains(active);
      if (event.shiftKey ? outside || active === first || active === dialog : outside || active === last) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    },
    true,
  );
}
