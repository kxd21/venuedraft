/**
 * The frame around the plan: step tiles, the options under them, the bar at
 * the top right, the block on the right and the bar along the bottom.
 *
 * Only layout lives here. What each step holds comes from steps.ts, and every
 * press runs a command or handler App already had.
 */
import type { ReactNode, Ref } from 'react';

import { IconCablePower, IconChair, IconCheck, IconExport, IconGearCase, IconHome, IconRoomOutline, IconSearch } from '../icons.js';
import { STEPS, type StepContent, type StepId, type StepOption } from './steps.js';

const STEP_ICONS: Record<StepId, ReactNode> = {
  room: <IconRoomOutline size={18} />,
  seating: <IconChair size={18} />,
  gear: <IconGearCase size={18} />,
  cables: <IconCablePower size={18} />,
  check: <IconCheck size={18} />,
  paperwork: <IconExport size={18} />,
  plans: <IconHome size={18} />,
};

interface StepTilesProps {
  active: StepId;
  disabled?: Partial<Record<StepId, boolean>>;
  /** Shown on the tile: how many things need a look. */
  badge?: Partial<Record<StepId, number>>;
  /** Steps whose badge counts something bad (red), not only worth a look (yellow). */
  bad?: Partial<Record<StepId, boolean>>;
  onPick: (step: StepId) => void;
}

export function StepTiles({ active, disabled, badge, bad, onPick }: StepTilesProps) {
  return (
    <nav className="rs-steps rs-bar" aria-label="Steps">
      {STEPS.map(({ id, label }) => {
        const n = badge?.[id] ?? 0;
        return (
          <button
            key={id}
            type="button"
            className={`rs-step${active === id ? ' is-on' : ''}`}
            data-step={id}
            aria-current={active === id ? 'step' : undefined}
            aria-label={n ? `${label}, ${n}` : label}
            disabled={disabled?.[id]}
            onClick={() => onPick(id)}
          >
            <span className="rs-step-icon" aria-hidden>
              {STEP_ICONS[id]}
            </span>
            <span className="rs-step-label">
              {label}
            </span>
            {n > 0 && (
              <span className={`rs-badge num${bad?.[id] ? ' is-bad' : ''}`} aria-hidden>
                {n > 99 ? '99+' : n}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

export function OptionRow({ label, options }: { label: string; options: StepOption[] }) {
  if (!options.length) return null;
  return (
    <div className="rs-options rs-bar" role="toolbar" aria-label={`${label} options`}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          data-option={option.id}
          className={option.active ? 'is-on' : ''}
          aria-pressed={option.active == null ? undefined : option.active}
          data-tooltip={option.hint}
          disabled={option.disabled}
          onClick={option.run}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

interface StepPanelProps {
  title: string;
  content: StepContent;
  /** The step's own list: warnings, the patch list. */
  children?: ReactNode;
}

export function StepPanel({ title, content, children }: StepPanelProps) {
  const { figure, groups, note, actions } = content;
  return (
    <section className="rs-panel" aria-label={title}>
      <div className="rs-panel-scroll">
        {figure && (
          <p className={`rs-figure${figure.value.length > 7 ? ' is-long' : ''}`}>
            <strong className="num">{figure.value}</strong>
            {figure.unit && <span>{figure.unit}</span>}
          </p>
        )}
        {groups.map((group, index) => (
          <div className="rs-group" key={group.heading ?? index}>
            {group.heading && <h3>{group.heading}</h3>}
            {group.rows.map((row) => {
              const isSwitch = row.on != null;
              const value = isSwitch ? (row.on ? 'On' : 'Off') : row.value;
              const inner = (
                <>
                  <span>{row.label}</span>
                  {value != null && <span className="rs-row-value num">{value}</span>}
                  {value == null && row.shortcut && <kbd>{row.shortcut}</kbd>}
                </>
              );
              return row.run ? (
                <button
                  key={row.id}
                  type="button"
                  className="rs-row"
                  data-row={row.id}
                  role={isSwitch ? 'switch' : undefined}
                  aria-checked={isSwitch ? row.on : undefined}
                  disabled={row.disabled}
                  onClick={row.run}
                >
                  {inner}
                </button>
              ) : (
                <div key={row.id} className="rs-row is-fact" data-row={row.id}>
                  {inner}
                </div>
              );
            })}
          </div>
        ))}
        {children}
        {note && <p className="rs-note">{note}</p>}
      </div>
      {actions.length > 0 && (
        <div className="rs-actions">
          {actions.map((action, index) => (
            <button
              key={action.id}
              type="button"
              className={index === 0 ? 'rs-action is-main' : 'rs-action'}
              aria-pressed={action.active || undefined}
              disabled={action.disabled}
              onClick={action.run}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

interface AskBoxProps {
  /** Who gets a question: "Claude", or "your AI" before one is connected. */
  askName: string;
  working: boolean;
  workingText: string;
  askOpen: boolean;
  shortcutSearch: string;
  shortcutAsk: string;
  onSearch: () => void;
  onAsk: () => void;
  boxRef?: Ref<HTMLDivElement>;
}

/** One place to look for anything: a command, a piece of gear, or a request for your own AI. */
export function AskBox({ askName, working, workingText, askOpen, shortcutSearch, shortcutAsk, onSearch, onAsk, boxRef }: AskBoxProps) {
  return (
    <div className={`rs-ask rs-bar${working ? ' is-working' : ''}`} ref={boxRef}>
      <button type="button" className="rs-ask-field" aria-label="Search or ask" aria-haspopup="dialog" data-tooltip={`Find anything, or ask ${askName} (${shortcutSearch})`} onClick={onSearch}>
        <IconSearch size={15} />
        <span>{working ? workingText : 'Find'}</span>
      </button>
      <button
        type="button"
        className={`rs-ask-go${askOpen ? ' is-on' : ''}`}
        aria-label="Ask AI"
        aria-pressed={askOpen}
        data-tooltip={`Tell your own AI what to draw (${shortcutAsk})`}
        onClick={onAsk}
      >
        Ask
      </button>
    </div>
  );
}
