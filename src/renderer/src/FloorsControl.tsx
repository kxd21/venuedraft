/**
 * Floors on the plan: a small floor picker over the canvas (like the buttons
 * in an elevator) and a panel to add, name and raise floors and to add the
 * stairs and elevators that join them.
 *
 * The picker shows once the plan has two or more floors. On a one-floor plan
 * the panel still opens (Room > Floors): it lists the one floor and offers to
 * add another, and nothing changes until that is pressed.
 */
import { useEffect, useRef, useState } from 'react';

import { floorsByHeight, type Floor, type FloorsInfo } from '../../format/floors.js';
import { formatLength, parseLength, type UnitSystem } from '../../format/units.js';
import { IconPlus, IconTrash } from './icons.js';
import './floors.css';

export interface FloorsControlProps {
  info: FloorsInfo;
  units: UnitSystem;
  editable: boolean;
  /** Placed items selected now (to move them to a floor). */
  selectionCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActive: (id: string) => void;
  onAdd: () => void;
  onUpdate: (id: string, patch: { name?: string; elevation?: number; height?: number }) => void;
  onRemove: (id: string) => void;
  onAddLink: (kind: 'stair' | 'elevator') => void;
  onMoveSelection: (id: string) => void;
  /** Make the selection's outline this floor's area (a mezzanine or raised area); null = whole room. */
  onArea: (id: string, fromSelection: boolean) => void;
}

/** "2", "1", "B1": what the floor button shows. */
export function floorBadge(floor: Floor, floors: readonly Floor[]): string {
  const sorted = floorsByHeight(floors);
  const ground = sorted.findIndex((f) => f.elevation >= 0);
  const at = sorted.findIndex((f) => f.id === floor.id);
  const num = /(\d+)\s*$/.exec(floor.name);
  if (num && floor.name.length <= 9) return num[1]!;
  if (ground < 0) return String(at + 1);
  if (at < ground) return `B${ground - at}`;
  return String(at - ground + 1);
}

function LengthField(props: { value: number; units: UnitSystem; label: string; disabled?: boolean; allowNegative?: boolean; onCommit: (v: number) => void }) {
  const text = (v: number) => (v < 0 ? `-${formatLength(-v, props.units)}` : formatLength(v, props.units));
  const [draft, setDraft] = useState(text(props.value));
  useEffect(() => setDraft(text(props.value)), [props.value, props.units]);
  const cancelled = useRef(false);
  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const raw = draft.trim();
    const neg = raw.startsWith('-');
    const parsed = parseLength(neg ? raw.slice(1) : raw, props.units);
    if (parsed == null || (neg && !props.allowNegative)) {
      setDraft(text(props.value));
      return;
    }
    const v = neg ? -parsed : parsed;
    if (v !== props.value) props.onCommit(v);
    // A height that is turned down shows the old one again.
    setDraft(text(props.value));
  };
  return (
    <input
      className="floors-length num"
      aria-label={props.label}
      value={draft}
      disabled={props.disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          e.stopPropagation();
          cancelled.current = true;
          setDraft(text(props.value));
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

/** What a plan nobody has added a floor to reads as. */
const ONE_FLOOR: Floor = { id: 'floor-1', name: 'Floor 1', elevation: 0 };

export function FloorsControl(props: FloorsControlProps) {
  const { info, units, editable, open } = props;
  const panelRef = useRef<HTMLDivElement>(null);
  const single = info.floors.length < 2;
  const floors = single ? [info.floors[0] ?? ONE_FLOOR] : info.floors;
  const top = [...floors].reverse();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const el = panelRef.current;
      if (el && !el.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.floors-stack')) props.onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') props.onOpenChange(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, props]);

  if (single && !open) return null;
  const active = floors.find((f) => f.id === info.active) ?? floors[0]!;

  return (
    <>
      {!single && (
      <div className="floors-stack" role="group" aria-label="Floors">
        {top.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={f.id === active.id}
            className={f.id === active.id ? 'is-on' : ''}
            title={`${f.name} · ${f.elevation < 0 ? '-' : '+'}${formatLength(Math.abs(f.elevation), units)}`}
            aria-label={f.name}
            onClick={() => props.onActive(f.id)}
          >
            {floorBadge(f, floors)}
          </button>
        ))}
        <span className="floors-stack-sep" aria-hidden />
        <button
          type="button"
          className={open ? 'is-open' : ''}
          title="Floors, stairs and elevators"
          aria-label="Floors, stairs and elevators"
          aria-expanded={open}
          onClick={() => props.onOpenChange(!open)}
        >
          Floors
        </button>
      </div>
      )}
      {open && (
        <div ref={panelRef} className="floors-panel" role="dialog" aria-label="Floors">
          <header className="floors-head">
            <h3>Floors</h3>
            {single ? (
              <p role="status">This plan has one floor. Add another for a balcony, a mezzanine or a second level.</p>
            ) : (
              <>
                <p role="status">Editing {active.name} · Page Up / Page Down to switch</p>
                <p>Heights are from the main floor. Items and drawn shapes on other floors are dimmed; walls, labels and dimensions show on every floor.</p>
              </>
            )}
          </header>
          <div className="floors-rows" role="list">
            <div className="floors-row floors-row-head" aria-hidden>
              <span />
              <span>Name</span>
              <span>Height</span>
              <span />
            </div>
            {top.map((f) => (
              <div key={f.id} role="listitem" className={`floors-row${f.id === active.id ? ' is-active' : ''}`}>
                <input
                  type="radio"
                  name="floors-active"
                  aria-label={`Edit ${f.name}`}
                  checked={f.id === active.id}
                  onChange={() => props.onActive(f.id)}
                />
                <input
                  className="floors-name"
                  aria-label="Floor name"
                  defaultValue={f.name}
                  key={`${f.id}:${f.name}`}
                  disabled={!editable || !info.floors.length}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== f.name) props.onUpdate(f.id, { name: v });
                    else e.target.value = f.name;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      e.currentTarget.value = f.name;
                      e.currentTarget.blur();
                    }
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                />
                <LengthField
                  label={`${f.name} height above the main floor`}
                  value={f.elevation}
                  units={units}
                  allowNegative
                  disabled={!editable || !info.floors.length}
                  onCommit={(v) => props.onUpdate(f.id, { elevation: v })}
                />
                {!single && <button
                  type="button"
                  className="btn-ghost btn-danger icon-btn floors-remove"
                  aria-label={`Remove ${f.name}`}
                  title={`Remove ${f.name} (its items move to the first floor)`}
                  disabled={!editable}
                  onClick={() => props.onRemove(f.id)}
                >
                  <IconTrash size={14} />
                </button>}
              </div>
            ))}
          </div>
          <div className="floors-actions">
            <button type="button" className="btn-outline" disabled={!editable} onClick={props.onAdd}>
              <IconPlus size={13} /> Add floor
            </button>
            {!single && (
              <>
                <button type="button" className="btn-outline" disabled={!editable} onClick={() => props.onAddLink('stair')}>
                  Add stairs
                </button>
                <button type="button" className="btn-outline" disabled={!editable} onClick={() => props.onAddLink('elevator')}>
                  Add elevator
                </button>
              </>
            )}
          </div>
          {!single && props.selectionCount > 0 && (
            <div className="floors-selection">
              <span>
                Move {props.selectionCount === 1 ? 'the selection' : `${props.selectionCount} items`} to
              </span>
              <div className="floors-chips">
                {top.map((f) => (
                  <button key={f.id} type="button" className="btn-outline" disabled={!editable} onClick={() => props.onMoveSelection(f.id)}>
                    {f.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!single && <details className="ds-more">
            <summary>Ceiling and floor area · {active.name}</summary>
            <div className="floors-more">
              <label>
                <span>Ceiling height</span>
                <LengthField
                  label={`${active.name} ceiling height`}
                  value={active.height ?? 0}
                  units={units}
                  disabled={!editable}
                  onCommit={(v) => props.onUpdate(active.id, { height: v })}
                />
              </label>
              <div className="floors-area">
                <span>Covers {active.area ? 'part of the room' : 'the whole room'}</span>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={!editable || props.selectionCount === 0}
                  title="Draw a rectangle where the mezzanine or raised area is, select it, then click"
                  onClick={() => props.onArea(active.id, true)}
                >
                  Use selection
                </button>
                {active.area && (
                  <button type="button" className="btn-ghost" disabled={!editable} onClick={() => props.onArea(active.id, false)}>
                    Whole room
                  </button>
                )}
              </div>
            </div>
          </details>}
        </div>
      )}
    </>
  );
}
