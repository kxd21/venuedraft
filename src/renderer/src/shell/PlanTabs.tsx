/**
 * The open plans, as tabs across the top of the window. The row shows once two
 * plans are open; with one, its name in the bar at the top right is enough.
 *
 * Only layout and keys live here. Opening, closing and putting a plan beside
 * this one are App's own handlers.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

import { IconClose, IconPlus, IconSideBySide } from '../icons.js';

export interface PlanTabInfo {
  path: string;
  title: string;
  active: boolean;
  dirty: boolean;
}

interface Props {
  tabs: PlanTabInfo[];
  busy: boolean;
  /** Which of this row's menus is open, for aria-expanded. */
  menu: 'open' | 'beside' | 'tab' | null;
  onShow: (path: string) => void;
  onClose: (path: string) => void;
  /** Dragged, or moved with Control+Shift+Page Up / Page Down. */
  onMove: (path: string, to: number) => void;
  onTabMenu: (path: string, tab: HTMLElement) => void;
  onOpenMenu: (button: HTMLElement) => void;
  onSideBySide: (button: HTMLElement) => void;
}

export function PlanTabs({ tabs, busy, menu, onShow, onClose, onMove, onTabMenu, onOpenMenu, onSideBySide }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const active = tabs.find((tab) => tab.active)?.path;

  // Ten plans do not fit: keep the one showing in sight.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, tabs.length]);

  // A press that travels moves the tab; one that does not is a click.
  const press = useRef<{ path: string; x: number; pointer: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const onPointerDown = (event: PointerEvent<HTMLElement>, path: string) => {
    if (event.button !== 0 || tabs.length < 2) return;
    press.current = { path, x: event.clientX, pointer: event.pointerId, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const held = press.current;
    if (!held || held.pointer !== event.pointerId) return;
    if (!held.moved) {
      if (Math.abs(event.clientX - held.x) < 6) return;
      held.moved = true;
      list.current?.setPointerCapture(event.pointerId);
      setDragging(held.path);
    }
    const from = tabs.findIndex((tab) => tab.path === held.path);
    const boxes = [...(list.current?.children ?? [])].map((child) => child.getBoundingClientRect());
    if (from === -1 || boxes.length !== tabs.length) return;
    // Past the middle of a neighbor, and far enough that it stays put there.
    const width = boxes[from]!.width;
    let to = from;
    while (to < boxes.length - 1 && event.clientX > Math.max(boxes[to + 1]!.left + boxes[to + 1]!.width / 2, boxes[to + 1]!.right - width)) to++;
    while (to > 0 && event.clientX < Math.min(boxes[to - 1]!.left + boxes[to - 1]!.width / 2, boxes[to - 1]!.left + width)) to--;
    if (to !== from) onMove(held.path, to);
  };
  const onPointerEnd = () => {
    // The click that ends a drag does not also open the plan.
    if (press.current?.moved) {
      justDragged.current = true;
      setTimeout(() => (justDragged.current = false), 0);
    }
    press.current = null;
    setDragging(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, tab: PlanTabInfo) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (step) {
      event.preventDefault();
      event.stopPropagation();
      const all = [...(list.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
      all[(all.indexOf(event.currentTarget) + step + all.length) % all.length]?.focus();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      // Closes the tab; without this the plan would delete what is selected.
      event.preventDefault();
      event.stopPropagation();
      onClose(tab.path);
    }
  };

  return (
    <div className="rs-tabs-row">
      <div className="rs-tabs rs-bar">
        <div className="rs-tabs-list" role="tablist" aria-label="Open plans" ref={list} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
          {tabs.map((tab) => {
            // A long name is cut in the middle, so "... Day 1" and "... Day 2",
            // or "(fixed)", still tell two plans apart.
            const ending = /\s*\([^()]{1,16}\)$/.exec(tab.title)?.[0] ?? (tab.title.length > 20 ? tab.title.slice(-8).trimStart() : '');
            return (
            <div
              key={tab.path}
              role="presentation"
              className={`rs-tab${tab.active ? ' is-on' : ''}${dragging === tab.path ? ' is-dragged' : ''}`}
              onPointerDown={(event) => onPointerDown(event, tab.path)}
              onContextMenu={(event) => {
                event.preventDefault();
                onTabMenu(tab.path, event.currentTarget);
              }}
              onAuxClick={(event) => {
                if (event.button === 1) onClose(tab.path);
              }}
            >
              <button
                type="button"
                role="tab"
                className="rs-tab-name"
                aria-selected={tab.active}
                aria-label={tab.dirty ? `${tab.title}, edited` : tab.title}
                tabIndex={tab.active ? 0 : -1}
                aria-disabled={(busy && !tab.active) || undefined}
                data-tooltip={tab.title}
                // Not `disabled` while a plan opens: that would drop keyboard focus.
                onClick={() => {
                  if (!busy && !justDragged.current) onShow(tab.path);
                }}
                onKeyDown={(event) => onKeyDown(event, tab)}
              >
                {tab.dirty && <span className="rs-dot" aria-hidden />}
                <span className="rs-tab-words">
                  <span className="rs-tab-title">{ending ? tab.title.slice(0, -ending.length) : tab.title}</span>
                  {ending && <span className="rs-tab-ending">{ending}</span>}
                </span>
              </button>
              <button
                type="button"
                className="rs-tab-close"
                aria-label={`Close ${tab.title}`}
                tabIndex={tab.active ? 0 : -1}
                disabled={busy}
                onClick={() => onClose(tab.path)}
              >
                <IconClose size={12} />
              </button>
            </div>
            );
          })}
        </div>
        <button
          type="button"
          className="rs-tabs-add"
          aria-label="Open another plan"
          aria-haspopup="menu"
          aria-expanded={menu === 'open'}
          data-tooltip="Open another plan"
          onClick={(event) => onOpenMenu(event.currentTarget)}
        >
          <IconPlus size={14} />
        </button>
        <button
          type="button"
          className="rs-tabs-beside"
          aria-haspopup={tabs.length > 2 ? 'menu' : undefined}
          aria-expanded={tabs.length > 2 ? menu === 'beside' : undefined}
          disabled={busy}
          data-tooltip="Show two plans next to each other"
          onClick={(event) => onSideBySide(event.currentTarget)}
        >
          <IconSideBySide size={15} />
          Side by side
        </button>
      </div>
    </div>
  );
}
