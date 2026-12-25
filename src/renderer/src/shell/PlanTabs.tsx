/**
 * The open plans, as tabs across the top of the window. The row shows once two
 * plans are open; with one, its name in the bar at the top right is enough.
 *
 * Only layout and keys live here. Opening, closing and putting a plan beside
 * this one are App's own handlers.
 */
import { useEffect, useRef, type KeyboardEvent } from 'react';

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
  onTabMenu: (path: string, tab: HTMLElement) => void;
  onOpenMenu: (button: HTMLElement) => void;
  onSideBySide: (button: HTMLElement) => void;
}

export function PlanTabs({ tabs, busy, menu, onShow, onClose, onTabMenu, onOpenMenu, onSideBySide }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const active = tabs.find((tab) => tab.active)?.path;

  // Ten plans do not fit: keep the one showing in sight.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, tabs.length]);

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
        <div className="rs-tabs-list" role="tablist" aria-label="Open plans" ref={list}>
          {tabs.map((tab) => {
            // "(fixed)" stays readable when a long name is cut short.
            const ending = /\s*\([^()]{1,16}\)$/.exec(tab.title)?.[0] ?? '';
            return (
            <div
              key={tab.path}
              role="presentation"
              className={`rs-tab${tab.active ? ' is-on' : ''}`}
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
                  if (!busy) onShow(tab.path);
                }}
                onKeyDown={(event) => onKeyDown(event, tab)}
              >
                {tab.dirty && <span className="rs-dot" aria-hidden />}
                <span className="rs-tab-title">{ending ? tab.title.slice(0, -ending.length) : tab.title}</span>
                {ending && <span className="rs-tab-ending">{ending}</span>}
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
