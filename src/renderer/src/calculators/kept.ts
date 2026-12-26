/**
 * What is typed in the calculator, kept by name. The panel sends it along when
 * it moves into its own window, so the tab, the values and the history go too.
 */

import { useState, type Dispatch, type SetStateAction } from 'react';

import type { UnitSystem } from '../../../format/units.js';

const kept = new Map<string, unknown>();

/** useState that starts from what was kept under this name, when anything was. */
export function useKept<T>(name: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() =>
    kept.has(name) ? (kept.get(name) as T) : typeof initial === 'function' ? (initial as () => T)() : initial,
  );
  kept.set(name, value);
  return [value, setValue];
}

export const isKept = (name: string): boolean => kept.has(name);
export const forgetKept = (...names: string[]): void => names.forEach((name) => kept.delete(name));

/** The kept values as address-safe text (letters, digits, - and _). */
export function packKept(): string {
  const bytes = new TextEncoder().encode(JSON.stringify([...kept]));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unpackKept(text: string): void {
  try {
    const raw = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const pairs: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    if (!Array.isArray(pairs)) return;
    kept.clear();
    for (const pair of pairs) if (Array.isArray(pair) && typeof pair[0] === 'string') kept.set(pair[0], pair[1]);
  } catch {
    // Not readable: the calculator starts fresh.
  }
}

/** Query text the plan window sends: units, room size in plan units, theme, and what is typed when the panel is open. */
export function calculatorQuery(
  units: UnitSystem,
  roomWidth: number | undefined,
  roomHeight: number | undefined,
  theme: 'dark' | 'light',
  more: { roomCeiling?: number; canPlace?: boolean; withTyped?: boolean } = {},
): string {
  const params = new URLSearchParams({ units, theme });
  if (roomWidth && roomWidth > 0) params.set('w', String(Math.round(roomWidth)));
  if (roomHeight && roomHeight > 0) params.set('h', String(Math.round(roomHeight)));
  if (more.roomCeiling && more.roomCeiling > 0) params.set('c', String(Math.round(more.roomCeiling)));
  if (more.canPlace) params.set('place', '1');
  if (more.withTyped) params.set('kept', packKept());
  return params.toString();
}
