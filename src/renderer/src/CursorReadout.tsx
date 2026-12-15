// The status bar's pointer X/Y. It reads a small store of its own so that a
// mouse move redraws two numbers, not the whole window.
import { useSyncExternalStore } from 'react';
import { formatLength } from '../../format/units.js';

export type CursorPosition = { x: number; y: number } | null;

export interface CursorStore {
  set: (next: CursorPosition) => void;
  get: () => CursorPosition;
  subscribe: (fn: () => void) => () => void;
}

export function createCursorStore(): CursorStore {
  let value: CursorPosition = null;
  const listeners = new Set<() => void>();
  return {
    set: (next) => {
      if (next === value || (next && value && next.x === value.x && next.y === value.y)) return;
      value = next;
      for (const fn of listeners) fn();
    },
    get: () => value,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

export function CursorReadout({ store, units }: { store: CursorStore; units: 'imperial' | 'metric' }) {
  const cursor = useSyncExternalStore(store.subscribe, store.get);
  return (
    <span className="status-coords num" aria-label="Pointer position">
      <span>X {cursor ? formatLength(cursor.x, units) : '—'}</span>
      <span>Y {cursor ? formatLength(cursor.y, units) : '—'}</span>
    </span>
  );
}
