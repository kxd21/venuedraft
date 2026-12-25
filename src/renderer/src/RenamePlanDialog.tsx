/** Asks for a name. Renames a plan file where it is (its data files, folders and recents follow), or names something new. */

import { useEffect, useState } from 'react';

import SheetHeader from './SheetHeader.js';
import { planTitle } from './plan-title.js';

interface Props {
  /** The file's name as listed, e.g. "VD.Gala.vd". */
  name: string;
  /** Resolves to a reason when the plan could not be renamed. */
  onRename: (name: string) => Promise<string | null>;
  onClose: () => void;
  /** Naming something new: its heading and button. The suggested name can be kept. */
  title?: string;
  action?: string;
}

export default function RenamePlanDialog({ name, onRename, onClose, title, action }: Props) {
  const current = action ? name : planTitle(name);
  const [value, setValue] = useState(current);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = value.trim() !== '' && (!!action || value.trim() !== current) && !busy;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  return (
    <div className="sheet-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <div className="sheet rename-plan-sheet" role="dialog" aria-modal="true" aria-labelledby="rename-plan-title">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          setBusy(true);
          void onRename(value.trim())
            .then((reason) => {
              if (reason) setProblem(reason);
              else onClose();
            })
            .finally(() => setBusy(false));
        }}
      >
        <SheetHeader title={title ?? 'Rename plan'} titleId="rename-plan-title" onClose={onClose} closeDisabled={busy} />
        <div className="rename-plan-body">
          <label htmlFor="rename-plan-name">Name</label>
          <input
            id="rename-plan-name"
            value={value}
            maxLength={120}
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              setValue(event.target.value);
              setProblem(null);
            }}
            aria-invalid={!!problem}
            aria-describedby={problem ? 'rename-plan-problem' : undefined}
          />
          {problem && <p id="rename-plan-problem" className="rename-plan-problem" role="alert">{problem}</p>}
        </div>
        <div className="rename-plan-foot">
          <button type="button" className="btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!ready}>{action ?? 'Rename'}</button>
        </div>
      </form>
      </div>
    </div>
  );
}
