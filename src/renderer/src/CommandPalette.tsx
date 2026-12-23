/**
 * ⌘K command palette — search and run structured shell actions.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { filterCommands, formatShortcut, type CommandDef, type CommandContext } from './commands.js';
import { Sparkle } from './ai/Sparkle.js';
import './ui/command-palette.css';

export interface RunnableCommand extends CommandDef {
  run: () => void;
}

interface Props {
  open: boolean;
  catalog: RunnableCommand[];
  context: CommandContext;
  onClose: () => void;
  platform: 'darwin' | 'win32' | 'linux' | string;
  /**
   * Looks the query up in the gear library. Offered as the last row whenever
   * something is typed, so "truss" or "chair" lands on the gear instead of
   * "No matching actions".
   */
  onSearchGear?: (query: string) => void;
  /** Sends what was typed to the user's own AI. First in the list when it reads like a sentence. */
  onAsk?: (query: string) => void;
  /** Who gets it: "Claude", or "your AI" before one is connected. */
  askName?: string;
}

const ASK_ROW_ID = 'ai.ask-query';
const isAskRow = (row: { id: string }): boolean => row.id === ASK_ROW_ID;

// Keep only command ids for this window. Never retain file or gear queries.
let recentIds: string[] = [];

export function CommandPalette({ open, catalog, context, onClose, platform, onSearchGear, onAsk, askName = 'your AI' }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const runCommand = (cmd: RunnableCommand) => {
    if (catalog.includes(cmd)) recentIds = [cmd.id, ...recentIds.filter((id) => id !== cmd.id)].slice(0, 5);
    onClose();
    queueMicrotask(() => cmd.run());
  };

  const matches = useMemo(() => {
    const found = filterCommands(catalog, context, query) as RunnableCommand[];
    const typed = query.trim();
    if (!typed) {
      const recent = recentIds.flatMap((id) => found.filter((cmd) => cmd.id === id));
      return [...recent, ...found.filter((cmd) => !recentIds.includes(cmd.id))];
    }
    const askRow = onAsk
      ? ({
          id: ASK_ROW_ID,
          title: `Ask ${askName}: “${typed}”`,
          section: 'AI',
          run: () => onAsk(typed),
        } as unknown as RunnableCommand)
      : null;
    // A sentence is a request, not the name of a command.
    const sentence = typed.split(/\s+/).length >= 3;
    const withAsk = (rows: RunnableCommand[]) => (!askRow ? rows : sentence && !found.length ? [askRow, ...rows] : [...rows, askRow]);
    if (!onSearchGear) return withAsk(found);
    const gearRow = {
      id: 'gear.search',
      title: `Find “${typed}” in the gear library`,
      section: 'Show',
      run: () => onSearchGear(typed),
    } as unknown as RunnableCommand;
    return withAsk([...found, gearRow]);
  }, [catalog, context, query, onSearchGear, onAsk, askName, open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Tab') {
        event.preventDefault();
        inputRef.current?.focus();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActive((i) => matches.length ? (i + 1) % matches.length : 0);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActive((i) => matches.length ? (i + matches.length - 1) % matches.length : 0);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const cmd = matches[active];
        if (!cmd) return;
        if (!event.repeat) runCommand(cmd);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, matches, active, onClose]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-index="${active}"]`);
    if (el instanceof HTMLElement) el.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const mod = platform === 'darwin' ? '⌘' : 'Ctrl+';
  const keys = (shortcut: string) => formatShortcut(shortcut, platform);

  return createPortal(
    <div className="command-palette-backdrop" onClick={onClose} role="presentation">
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="command-palette-header">
          <input
            ref={inputRef}
            className="command-palette-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={onSearchGear ? 'Search commands or gear, or ask your AI…' : 'Search commands, or ask your AI…'}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="vd-command-results"
            aria-activedescendant={matches[active] ? `vd-action-${active}` : undefined}
            aria-label="Search commands"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="command-palette-kbd">{mod}K</kbd>
        </header>
        <div className="command-palette-list" id="vd-command-results" ref={listRef} role="listbox" aria-label="Commands">
          {matches.length === 0 ? (
            <p className="command-palette-empty">No matching actions. Try another word.</p>
          ) : (
            matches.map((cmd, index) => (
              <button
                key={cmd.id}
                type="button"
                role="option"
                id={`vd-action-${index}`}
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                data-index={index}
                aria-selected={index === active}
                className={`command-palette-item${index === active ? ' is-active' : ''}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => runCommand(cmd)}
              >
                <span className="command-palette-item-copy">
                  <strong>
                    {isAskRow(cmd) && <Sparkle size={14} />}
                    {cmd.title}
                  </strong>
                  {cmd.subtitle ? <small>{cmd.subtitle}</small> : null}
                </span>
                <span className="command-palette-item-meta">
                  <em>{!query.trim() && recentIds.includes(cmd.id) ? 'Recent' : cmd.section}</em>
                  {cmd.shortcut ? <kbd>{keys(cmd.shortcut)}</kbd> : null}
                </span>
              </button>
            ))
          )}
        </div>
        <footer className="command-palette-footer">
          <span role="status">{matches.length} {matches.length === 1 ? 'result' : 'results'}</span>
          <span>↑↓ to move</span>
          <span>↵ run</span>
          <span>esc close</span>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

export default CommandPalette;
