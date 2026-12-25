import { useEffect, useState, type KeyboardEvent } from 'react';

import { formatLength, parseLength, type UnitSystem } from '../../format/units.js';
import type { WallEditGesture } from './wall-edit.js';
import { IconDrawPolygon, IconRuler } from './icons.js';

interface Props {
  focus: 'walls' | 'room';
  onFocus: (focus: 'walls' | 'room') => void;
  gesture: WallEditGesture;
  onGesture: (gesture: WallEditGesture) => void;
  wallLabel: string | null;
  /** The picked wall's length along the wall, or null with none picked. */
  wallLength: number | null;
  units: UnitSystem;
  curved: boolean;
  editable: boolean;
  /** Slim chip beside Arrange — hides Walls/Room focus toggle. */
  compact?: boolean;
  onNudgeIn: () => void;
  onNudgeOut: () => void;
  onStraighten: () => void;
  onAddCorner: () => void;
  onRemoveCorner: () => void;
  onSetLength: (length: number) => void;
  onRoundCorner: (radius: number) => void;
  onDone: () => void;
}

/** Typing stays in the box. Undo and redo go on to the app, which takes back the wall once the length is entered. */
function keepTyping(e: KeyboardEvent): void {
  if ((e.metaKey || e.ctrlKey) && /^[zy]$/i.test(e.key)) return;
  e.stopPropagation();
}

/**
 * Top-ribbon wall tools while wall-edit is armed — gestures that change walls.
 * Compact mode sits beside the Arrange strip instead of replacing it.
 */
export default function WallEditToolbar({
  focus,
  onFocus,
  gesture,
  onGesture,
  wallLabel,
  wallLength,
  units,
  curved,
  editable,
  compact = false,
  onNudgeIn,
  onNudgeOut,
  onStraighten,
  onAddCorner,
  onRemoveCorner,
  onSetLength,
  onRoundCorner,
  onDone,
}: Props) {
  const hasWall = wallLabel != null;
  const [lengthText, setLengthText] = useState('');
  const [radiusText, setRadiusText] = useState(() => formatLength(2 * 120, units));
  useEffect(() => {
    setLengthText(wallLength == null ? '' : formatLength(wallLength, units));
  }, [wallLength, wallLabel, units]);
  useEffect(() => {
    setRadiusText((current) => {
      const was = parseLength(current, units === 'metric' ? 'imperial' : 'metric');
      return was == null ? formatLength(2 * 120, units) : formatLength(was, units);
    });
  }, [units]);
  const radius = parseLength(radiusText, units);
  const commitLength = () => {
    const next = parseLength(lengthText, units);
    if (wallLength == null) return;
    if (next == null || !(next > 0)) setLengthText(formatLength(wallLength, units));
    else if (formatLength(next, units) !== formatLength(wallLength, units)) onSetLength(next);
  };
  const nudgeBlocked = !editable || !hasWall || (gesture !== 'curve' && curved);

  return (
    <div
      className={`room-layout-toolbar${compact ? ' is-compact' : ''}`}
      aria-label="Wall edit tools"
    >
      <span className="text-context-mode">
        <IconDrawPolygon size={14} />
        <b>{compact ? 'Walls' : focus === 'walls' ? 'Edit walls' : 'Room layout'}</b>
      </span>

      {!compact && (
        <>
          <div className="seg" role="group" aria-label="Workspace focus">
            <button
              type="button"
              className={focus === 'walls' ? 'is-on' : ''}
              aria-pressed={focus === 'walls'}
              onClick={() => onFocus('walls')}
            >
              Walls
            </button>
            <button
              type="button"
              className={focus === 'room' ? 'is-on' : ''}
              aria-pressed={focus === 'room'}
              onClick={() => onFocus('room')}
            >
              Room
            </button>
          </div>

          <span className="seg-divider" aria-hidden />
        </>
      )}

      <div className="seg" role="group" aria-label="Wall gesture">
        {(
          [
            ['push', 'Push'],
            ['curve', 'Curve'],
            ['length', 'Length'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={gesture === id ? 'is-on' : ''}
            aria-pressed={gesture === id}
            disabled={!editable}
            title={
              id === 'push'
                ? 'Push / pull the wall (1″ · Shift fine · Alt free)'
                : id === 'curve'
                  ? 'Curve the wall (1″ · Shift fine · Alt free)'
                  : 'Stretch wall length (1″ · Shift fine · Alt free)'
            }
            onClick={() => onGesture(id)}
          >
            {label}
          </button>
        ))}
      </div>

          {/* The same width with and without a wall, so nothing beside it slides. */}
          <span className={`room-layout-wall-chip${hasWall ? '' : ' is-empty'}`} title={wallLabel ?? undefined}>
            <IconRuler size={13} />
            {hasWall ? <b>{wallLabel}</b> : <span>Click a wall</span>}
            <input
              className="num"
              aria-label="Wall length"
              value={lengthText}
              disabled={!editable || !hasWall || curved}
              title={
                curved
                  ? 'Length along the curve. Straighten the wall to type a length'
                  : 'Wall length. The first corner stays where it is and square corners stay square'
              }
              onChange={(e) => setLengthText(e.target.value)}
              onBlur={commitLength}
              onKeyDown={(e) => {
                keepTyping(e);
                if (e.key === 'Enter') commitLength();
                if (e.key === 'Escape' && wallLength != null) setLengthText(formatLength(wallLength, units));
              }}
            />
          </span>
          <div className="seg room-layout-wall-actions" role="group" aria-label="Wall actions">
            <button
              type="button"
              disabled={nudgeBlocked}
              title={
                gesture === 'curve'
                  ? 'Nudge curve into the room (1″)'
                  : gesture === 'length'
                    ? 'Shorten wall (1″)'
                    : 'Pull wall in (1″)'
              }
              onClick={onNudgeIn}
            >
              −1″
            </button>
            <button
              type="button"
              disabled={nudgeBlocked}
              title={
                gesture === 'curve'
                  ? 'Nudge curve out of the room (1″)'
                  : gesture === 'length'
                    ? 'Lengthen wall (1″)'
                    : 'Push wall out (1″)'
              }
              onClick={onNudgeOut}
            >
              +1″
            </button>
            <button
              type="button"
              disabled={!editable || !hasWall || !curved}
              title={curved ? 'Straighten this wall' : 'Wall is already straight'}
              onClick={onStraighten}
            >
              Straighten
            </button>
            <button
              type="button"
              disabled={!editable || !hasWall || curved}
              title={curved ? 'Straighten before adding a corner' : 'Add a corner in the middle of this wall'}
              onClick={onAddCorner}
            >
              Add corner
            </button>
            <button
              type="button"
              disabled={!editable || !hasWall}
              title="Remove this wall's first corner, the filled square on the plan"
              onClick={onRemoveCorner}
            >
              Remove corner
            </button>
            <button
              type="button"
              disabled={!editable || !hasWall || curved || radius == null || !(radius > 0)}
              title={curved ? 'Straighten before rounding' : "Round this wall's first corner, the filled square on the plan"}
              onClick={() => radius != null && onRoundCorner(radius)}
            >
              Round
            </button>
            <input
              className="num"
              aria-label="Corner radius"
              title="Corner radius"
              value={radiusText}
              disabled={!editable || !hasWall || curved}
              onChange={(e) => setRadiusText(e.target.value)}
              onKeyDown={(e) => {
                keepTyping(e);
                if (e.key === 'Enter' && radius != null && radius > 0) onRoundCorner(radius);
              }}
            />
          </div>

      <span className="spacer" />
      <button type="button" className="primary" onClick={onDone}>
        Done
      </button>
    </div>
  );
}
