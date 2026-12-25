/** Earlier versions of the open plan: keep one under a name, or bring one back. */

import { useEffect, useState } from 'react';

import SheetHeader from './SheetHeader.js';

export interface VersionRow {
  id: string;
  name: string;
  savedAt: string;
}

interface Props {
  /** A read-only plan can be looked at, not changed. */
  editable: boolean;
  list: () => Promise<VersionRow[]>;
  /** Each resolves to a reason when it could not be done. */
  onKeep: (name: string) => Promise<string | null>;
  onRestore: (version: VersionRow) => Promise<string | null>;
  when: (time: number) => string;
  onClose: () => void;
}

export default function VersionsDialog({ editable, list, onKeep, onRestore, when, onClose }: Props) {
  const [rows, setRows] = useState<VersionRow[] | null>(null);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void list().then((next) => live && setRows(next), () => live && setRows([]));
    return () => {
      live = false;
    };
    // The list is read once; keeping a version reads it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const run = async (work: () => Promise<string | null>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    try {
      const reason = await work();
      setProblem(reason);
      return !reason;
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <div className="sheet versions-sheet" role="dialog" aria-modal="true" aria-labelledby="versions-title">
        <SheetHeader
          title="Earlier versions"
          titleId="versions-title"
          subtitle="Kept beside the plan. The app also keeps one before a template changes the plan."
          onClose={onClose}
          closeDisabled={busy}
        />
        <form
          className="versions-keep"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || busy) return;
            void run(() => onKeep(name.trim())).then(async (kept) => {
              if (!kept) return;
              setName('');
              setRows(await list());
            });
          }}
        >
          <input
            aria-label="Name for this version"
            placeholder="Name this version, e.g. Sent to client"
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="btn-primary" disabled={!name.trim() || busy}>Keep this version</button>
        </form>
        {problem && <p className="versions-note" role="alert">{problem}</p>}
        {rows && rows.length === 0 && <p className="versions-note">No earlier versions of this plan yet.</p>}
        {!!rows?.length && (
          <ul className="versions-list">
            {rows.map((row) => (
              <li key={row.id}>
                <span>
                  <strong>{row.name}</strong>
                  <small>{when(Date.parse(row.savedAt))}</small>
                </span>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={!editable || busy}
                  onClick={() => void run(() => onRestore(row)).then((done) => done && onClose())}
                >
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
