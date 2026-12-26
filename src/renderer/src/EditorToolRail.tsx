import { useEffect, useRef, useState, type ReactNode } from 'react';

import { IconMore } from './icons.js';

export interface EditorRailAction {
  id: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  shortcut?: string;
  /**
   * The section this entry belongs to. A new group starts a new section: a
   * small heading when names are shown, a thin rule when the rail is icons
   * only. Grouping is what keeps twenty buttons scannable.
   */
  group?: string;
  /** Used less often: behind "More tools" until someone asks for the full rail. */
  more?: boolean;
  /** Optional split-button secondary (e.g. Room → Room layout). */
  secondary?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
  };
}

interface Props {
  workspaces: EditorRailAction[];
  tools: EditorRailAction[];
}

/**
 * The canvas tools, in the bar along the bottom.
 *
 * Everyday tools sit in the bar; "More tools" opens the rest, by name, with
 * the panels each job uses under them. A tool in use always shows in the bar,
 * so a shortcut never lights up nothing.
 */
const LABELS_KEY = 'venuedraft.toolNames';

export default function EditorToolRail({ workspaces, tools }: Props) {
  const [open, setOpen] = useState(false);
  const shell = useRef<HTMLElement | null>(null);
  const [labelled, setLabelled] = useState(() => {
    try {
      return localStorage.getItem(LABELS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleLabels = () => {
    const next = !labelled;
    setLabelled(next);
    try {
      localStorage.setItem(LABELS_KEY, next ? '1' : '0');
    } catch {
      /* storage unavailable: keep the in-memory choice */
    }
  };
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!shell.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [open]);
  const action = (item: EditorRailAction, compact = false) => {
    const tip = `${item.label}${item.shortcut ? ` (${item.shortcut})` : ''}`;
    const button = (
      <button
        key={item.secondary ? undefined : item.id}
        type="button"
        className={`${compact ? 'editor-tool-action' : 'editor-workspace-action'}${item.active ? ' is-active' : ''}`}
        onClick={() => {
          setOpen(false);
          item.onClick();
        }}
        disabled={item.disabled}
        aria-label={item.label}
        aria-keyshortcuts={item.shortcut}
        aria-pressed={Boolean(item.active)}
        data-tool-id={compact ? item.id : undefined}
        title={tip}
        data-tooltip={tip}
      >
        <span className="editor-rail-icon" aria-hidden>
          {item.icon}
        </span>
        {/* The accessible name stays on aria-label (the UI gate finds tools by
            it); the printed name is decoration and only shows when labelled. */}
        <span className="editor-rail-label" aria-hidden>
          {item.label}
        </span>
      </button>
    );

    if (compact || !item.secondary) return button;

    return (
      <div
        key={item.id}
        className={`editor-workspace-split${item.active ? ' is-active' : ''}`}
      >
        {button}
        <button
          type="button"
          className="editor-workspace-secondary"
          onClick={() => {
            setOpen(false);
            item.secondary?.onClick();
          }}
          disabled={item.secondary.disabled ?? item.disabled}
          aria-label={item.secondary.label}
          title={item.secondary.label}
          data-tooltip={item.secondary.label}
        >
          ▾
        </button>
      </div>
    );
  };

  /** Entries with a heading (or a rule) wherever the group changes. */
  const grouped = (items: EditorRailAction[], compact: boolean) => {
    const out: ReactNode[] = [];
    let current: string | undefined;
    items.forEach((item, index) => {
      if (item.group && item.group !== current) {
        out.push(
          <div
            key={`group-${item.group}`}
            className={`editor-rail-group${index === 0 ? ' is-first' : ''}`}
            role="presentation"
          >
            <span className="editor-rail-group-label">{item.group}</span>
          </div>,
        );
        current = item.group;
      }
      out.push(action(item, compact));
    });
    return out;
  };

  const inBar = tools.filter((item) => !item.more || item.active);
  const rest = tools.filter((item) => item.more && !item.active);
  // Front, Side and 3D leave out the drawing tools: what is left joins the one column.
  const few = rest.length < 4;
  return (
    <aside ref={shell} className={`editor-tool-rail rs-tools rs-bar${labelled ? ' is-labelled' : ''}`} aria-label="Plan tools">
      <div className="editor-tool-actions" role="toolbar" aria-label="Canvas tools">
        {inBar.map((item) => action(item, true))}
      </div>
      <button
        type="button"
        className={`editor-rail-more${open ? ' is-on' : ''}`}
        onClick={() => setOpen((on) => !on)}
        aria-expanded={open}
        aria-label={open ? 'Fewer tools' : 'More tools'}
        data-tooltip={open ? undefined : 'More tools'}
      >
        <span className="editor-rail-icon" aria-hidden>
          <IconMore size={16} />
        </span>
        <span className="editor-rail-label" aria-hidden>
          More
        </span>
      </button>
      {open && (
        <div className={`editor-rail-pop rs-pop${few ? ' is-one-column' : ''}`} role="group" aria-label="More tools">
          {rest.length > 0 && (
            <div className="editor-tool-rest" role="toolbar" aria-label="More canvas tools">
              {grouped(rest, true)}
            </div>
          )}
          <nav className="editor-workspace-actions" aria-label="Plan workspaces">
            {grouped(workspaces, false)}
          </nav>
          <button type="button" className="editor-rail-toggle" role="switch" onClick={toggleLabels} aria-checked={labelled}>
            <span>Show tool names</span>
            <span className="rs-row-value">{labelled ? 'On' : 'Off'}</span>
          </button>
        </div>
      )}
    </aside>
  );
}
