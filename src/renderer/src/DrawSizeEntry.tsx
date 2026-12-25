/**
 * Typed sizes while a line, rectangle or ellipse is being drawn.
 *
 * The first click sets where it starts. From there the size follows the
 * pointer, and typing a number says it exactly: digits typed over the plan land
 * in the first box, Tab goes to the next one, and Enter draws it on the side
 * the pointer is on.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { formatLength, parseLength, type UnitSystem } from '../../format/units.js';
import type { CursorStore } from './CursorReadout.js';
import type { DrawShape } from './tool/machine.js';
import { typedSpanEnd } from './typed-span.js';

interface Props {
  shape: DrawShape;
  from: { x: number; y: number };
  cursor: CursorStore;
  units: UnitSystem;
  onPlace: (to: { x: number; y: number }) => void;
  onCancel: () => void;
}

export default function DrawSizeEntry({ shape, from, cursor, units, onPlace, onCancel }: Props) {
  const live = useSyncExternalStore(cursor.subscribe, cursor.get);
  // Leaving the plan for this card empties the store; the last place still says which way.
  const last = useRef(live);
  if (live) last.current = live;
  const at = live ?? last.current;
  const dx = at ? at.x - from.x : 0;
  const dy = at ? at.y - from.y : 0;
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const firstRef = useRef<HTMLInputElement>(null);
  const isLine = shape === 'line';

  // A digit typed over the plan starts the size.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !/^[0-9.]$/.test(e.key)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      e.stopPropagation();
      firstRef.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const liveFirst = isLine ? Math.hypot(dx, dy) : Math.abs(dx);
  const liveSecond = isLine ? null : Math.abs(dy);
  const liveAngle = Math.round(((Math.atan2(dy, dx) * 1800) / Math.PI + 3600) % 3600) / 10;
  const to = typedSpanEnd(shape, from, at, {
    first: first.trim() ? parseLength(first, units) : undefined,
    second: second.trim() ? (isLine ? Number(second.replace('°', '')) : parseLength(second, units)) : undefined,
  });
  const typed = first.trim() !== '' || second.trim() !== '';

  return (
    <form
      className="arc-entry draw-size-entry"
      aria-label="Exact size"
      onSubmit={(e) => {
        e.preventDefault();
        if (to) onPlace(to);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
    >
      <label>
        {isLine ? 'Length' : 'Width'}
        <input
          ref={firstRef}
          type="text"
          value={first}
          placeholder={formatLength(liveFirst, units)}
          aria-invalid={first.trim() !== '' && !((parseLength(first, units) ?? 0) > 0)}
          onChange={(e) => setFirst(e.target.value)}
        />
      </label>
      <label>
        {isLine ? 'Angle (°)' : 'Depth'}
        <input
          type="text"
          value={second}
          placeholder={liveSecond == null ? String(liveAngle) : formatLength(liveSecond, units)}
          onChange={(e) => setSecond(e.target.value)}
        />
      </label>
      <button type="submit" className="btn-primary" disabled={!to || !typed}>
        Draw
      </button>
    </form>
  );
}
