/**
 * Export to Room App: the show folder Prince's Room App opens.
 *
 * Calm by default: every wall and screen is found and ticked, pixels are
 * filled in from the LED panels, and a guess says so. The one thing worth
 * checking is the pixel sizes, so that is all a row asks for.
 */
import { useEffect, useRef, useState } from 'react';

import { isPixels, withPixels, type RoomScreen, type RoomScreenKind, type StageEnd } from '../../format/room-show.js';
import { draftRoomApp, finishRoomApp, type RoomAppDraft, type RoomAppPlan } from './room-app.js';
import SheetHeader from './SheetHeader.js';
import { Select } from './ui/Select.js';
import { IconExport } from './icons.js';
import './room-app.css';

const api = window.groundplan;

const KIND_LABEL: Record<RoomScreenKind, string> = { led: 'LED wall', monitor: 'Monitor', projection: 'Projection' };
const STAGE_LABEL: Record<StageEnd, string> = { bottom: 'Bottom', top: 'Top', left: 'Left', right: 'Right' };

interface Props {
  plan: RoomAppPlan;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onSaved: (folder: string) => void;
}

/** A row as edited: the text stays as typed until it is a number. */
interface Row {
  screen: RoomScreen;
  wide: string;
  high: string;
}

const rowOf = (screen: RoomScreen): Row => ({ screen, wide: String(screen.pixels[0]), high: String(screen.pixels[1]) });
const pixelsIn = (row: Row): [number, number] | null => {
  const px = [Number(row.wide), Number(row.high)];
  return isPixels(px) ? px : null;
};
const reasonOf = (err: unknown): string => (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

export default function RoomAppDialog({ plan, onBusy, onClose, onSaved }: Props) {
  // The plan as it was when the dialog opened: exporting must not redraw the list.
  const source = useRef(plan).current;
  const [stageEnd, setStageEnd] = useState<StageEnd | undefined>();
  const [draft, setDraft] = useState<RoomAppDraft | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [room3d, setRoom3d] = useState(true);
  const [busy, setBusyState] = useState(false);
  const [problem, setProblem] = useState('');
  const setBusy = (next: boolean) => {
    setBusyState(next);
    onBusy(next);
  };

  useEffect(() => {
    let live = true;
    let made: RoomAppDraft | null = null;
    setDraft(null);
    setProblem('');
    draftRoomApp(source, stageEnd)
      .then((next) => {
        if (!live) return next.model.dispose();
        made = next;
        setDraft(next);
        // Turning the room round keeps what was ticked and typed.
        setRows((current) =>
          next.screens
            .map((screen) => {
              const was = current.find((row) => row.screen.id === screen.id);
              return was ? { ...was, screen: { ...screen, include: was.screen.include } } : rowOf(screen);
            })
            // What is going out comes first; desk monitors wait at the end.
            .sort((a, b) => Number(b.screen.include) - Number(a.screen.include)),
        );
      })
      .catch((err: unknown) => {
        if (live) setProblem(reasonOf(err));
      });
    return () => {
      live = false;
      made?.model.dispose();
    };
  }, [source, stageEnd]);

  const change = (id: string, patch: (row: Row) => Row) => setRows((current) => current.map((row) => (row.screen.id === id ? patch(row) : row)));
  const picked = rows.filter((row) => row.screen.include);
  const unreadable = picked.some((row) => !pixelsIn(row));

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setProblem('');
    try {
      const screens = rows.map((row) => {
        const px = pixelsIn(row);
        return px && (px[0] !== row.screen.pixels[0] || px[1] !== row.screen.pixels[1]) ? withPixels(row.screen, px) : row.screen;
      });
      const reply = await api.saveRoomShow(await finishRoomApp(draft, screens, room3d));
      if (reply.ok && reply.path) onSaved(reply.path);
      else if (!reply.cancelled) setProblem(reply.reason ?? 'Could not export');
    } catch (err) {
      setProblem(reasonOf(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <div
        className="sheet room-app-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-app-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onClose();
        }}
      >
        <SheetHeader
          eyebrow="Export"
          title="Room App"
          titleId="room-app-title"
          subtitle="Your screens and room, ready to open in the Room App."
          mark={<IconExport size={18} />}
          onClose={onClose}
          closeDisabled={busy}
        />
        <div className="sheet-body">
          {!draft && !problem && rows.length === 0 && (
            <p className="field-help" role="status">
              Finding your screens…
            </p>
          )}
          {draft && rows.length === 0 && <p className="field-help">No screens on this plan yet. Add an LED wall, a screen or a monitor first.</p>}
          {rows.length > 0 && (
            <fieldset className="room-app-screens" disabled={busy}>
              <legend>
                <span>Screens</span>
                <span>Pixels, wide × high</span>
              </legend>
              <div className="room-app-list">
                {rows.map((row) => {
                  const { screen } = row;
                  const edited = Number(row.wide) !== screen.pixels[0] || Number(row.high) !== screen.pixels[1];
                  const guess = screen.include && screen.pixelsFrom === 'guess' && !edited;
                  const bad = screen.include && !pixelsIn(row);
                  return (
                    <div key={screen.id} className={`room-app-row${screen.include ? '' : ' is-off'}`}>
                      <label>
                        <input
                          type="checkbox"
                          checked={screen.include}
                          onChange={(e) => {
                            const include = e.target.checked;
                            change(screen.id, (r) => ({ ...r, screen: { ...r.screen, include } }));
                          }}
                        />
                        <span>
                          <strong>{screen.name}</strong>
                          <small>
                            {KIND_LABEL[screen.kind]}
                            {guess && <em> · pixels are a guess</em>}
                          </small>
                        </span>
                      </label>
                      <span className="room-app-pixels">
                        <input
                          inputMode="numeric"
                          aria-label={`${screen.name}, pixels wide`}
                          aria-invalid={bad || undefined}
                          value={row.wide}
                          disabled={!screen.include}
                          onChange={(e) => {
                            const wide = e.target.value;
                            change(screen.id, (r) => ({ ...r, wide }));
                          }}
                        />
                        <span aria-hidden="true">×</span>
                        <input
                          inputMode="numeric"
                          aria-label={`${screen.name}, pixels high`}
                          aria-invalid={bad || undefined}
                          value={row.high}
                          disabled={!screen.include}
                          onChange={(e) => {
                            const high = e.target.value;
                            change(screen.id, (r) => ({ ...r, high }));
                          }}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
            </fieldset>
          )}
          {(draft || rows.length > 0) && (
            <details className="ds-more">
              <summary>More options</summary>
              <label className="check-row">
                <input type="checkbox" checked={room3d} disabled={busy} onChange={(e) => setRoom3d(e.target.checked)} />
                <span>Include the 3D room</span>
              </label>
              <div className="field">
                <label htmlFor="room-app-stage">Stage is at the plan&apos;s</label>
                <Select
                  id="room-app-stage"
                  value={stageEnd ?? draft?.model.stageEnd ?? 'bottom'}
                  disabled={busy || !draft}
                  onChange={(e) => setStageEnd(e.target.value as StageEnd)}
                >
                  {(Object.keys(STAGE_LABEL) as StageEnd[]).map((end) => (
                    <option key={end} value={end}>
                      {STAGE_LABEL[end]}
                    </option>
                  ))}
                </Select>
              </div>
            </details>
          )}
          {(problem || unreadable) && (
            <p className="room-app-problem" role="alert">
              {problem || 'Type whole numbers for the pixels.'}
            </p>
          )}
        </div>
        <div className="sheet-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" disabled={busy || !draft || picked.length === 0 || unreadable} onClick={() => void save()}>
            {busy ? 'Exporting…' : 'Export…'}
          </button>
        </div>
      </div>
    </div>
  );
}
