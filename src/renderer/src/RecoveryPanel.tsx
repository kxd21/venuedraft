/**
 * Work that was never saved because the app closed first. Shown on Home and in
 * Plans → Files, so nobody has to know to go looking for it.
 */

import type { RecoveryEntry } from '../../main/recovery.js';
import { IconWarning } from './icons.js';
import { planTitle } from './plan-title.js';

interface Props {
  entries: RecoveryEntry[];
  busy: boolean;
  /** "5 min ago" for a time. */
  when: (timestamp: number) => string;
  onOpen: (entry: RecoveryEntry) => void;
  onDiscard: (entry: RecoveryEntry) => void;
}

export default function RecoveryPanel({ entries, busy, when, onOpen, onDiscard }: Props) {
  if (!entries.length) return null;
  return (
    <section className="recovery-panel" aria-label="Unsaved work">
      <div className="section-title">
        <span>Unsaved work</span>
        <span className="num">{entries.length}</span>
      </div>
      <ul className="recovery-list">
        {entries.map((entry) => {
          const updatedAt = Date.parse(entry.updatedAt);
          const name = planTitle(entry.displayName);
          return (
            <li className="recovery-item" key={entry.id} title={entry.sourcePath}>
              <IconWarning size={14} />
              <span className="recovery-copy">
                <strong>{name}</strong>
                <span>
                  {entry.kind === 'plan' ? 'Plan' : 'Gear list'}
                  {Number.isFinite(updatedAt) ? ` · ${when(updatedAt)}` : ''}
                </span>
              </span>
              <span className="recovery-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => onOpen(entry)}
                  disabled={busy}
                  aria-label={`Bring back ${name}`}
                >
                  Bring back
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => onDiscard(entry)}
                  disabled={busy}
                  aria-label={`Discard ${name}`}
                >
                  Discard
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
