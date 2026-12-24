/**
 * Export to Room App: the show folder Prince's Room App opens.
 *
 * Calm by default: every wall and screen is found and ticked, pixels are
 * filled in from the LED panels, and a guess says so. The one thing worth
 * checking is the pixel sizes, so that is all a row asks for.
 */
import { useEffect, useRef, useState } from 'react';

import { isNotFinal, isPixels, stretchOf, withPixels, type RoomAppStatus, type RoomScreen, type RoomScreenKind, type StageEnd } from '../../format/room-show.js';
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
  /** Whether the Room App on this computer can open the show. */
  roomApp: RoomAppStatus;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
  onSaved: (folder: string, opened: boolean) => void;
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

export default function RoomAppDialog({ plan, roomApp, onBusy, onClose, onSaved }: Props) {
  // The plan as it was when the dialog opened: exporting must not redraw the list.
  const source = useRef(plan).current;
  const [stageEnd, setStageEnd] = useState<StageEnd | undefined>();
  const [draft, setDraft] = useState<RoomAppDraft | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [room3d, setRoom3d] = useState(true);
  /** Unset until the box is clicked, so each screen keeps what it had. */
  const [notFinal, setNotFinal] = useState<boolean | undefined>();
  const [busy, setBusyState] = useState<'' | 'export' | 'open'>('');
  const [problem, setProblem] = useState('');
  const setBusy = (next: '' | 'export' | 'open') => {
    setBusyState(next);
    onBusy(next !== '');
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

  /** The row's screen with what was typed. */
  const screenOf = (row: Row): RoomScreen => {
    const px = pixelsIn(row);
    if (!px) return row.screen;
    const edited = px[0] !== row.screen.pixels[0] || px[1] !== row.screen.pixels[1];
    if (!edited && row.screen.pixelsFrom !== 'typed') return row.screen;
    return withPixels(row.screen, px, !(notFinal ?? isNotFinal(row.screen)));
  };
  const screens = rows.map(screenOf);
  const typed = screens.filter((s) => s.include && s.pixelsFrom === 'typed');
  const canOpen = roomApp.state === 'ready';

  const save = async (open: boolean) => {
    if (!draft) return;
    setBusy(open ? 'open' : 'export');
    setProblem('');
    try {
      const reply = await api.saveRoomShow({ ...(await finishRoomApp(draft, screens, room3d)), ...(open ? { open } : {}) });
      if (reply.ok && reply.path) onSaved(reply.path, open);
      else if (!reply.cancelled) setProblem(reply.reason ?? 'Could not export');
    } catch (err) {
      setProblem(reasonOf(err));
    } finally {
      setBusy('');
    }
  };

  const blocked = !!busy || !draft || picked.length === 0 || unreadable;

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
          closeDisabled={!!busy}
        />
        <div className="sheet-body">
          {!draft && !problem && rows.length === 0 && (
            <p className="field-help" role="status">
              Finding your screens…
            </p>
          )}
          {draft && rows.length === 0 && <p className="field-help">No screens on this plan yet. Add an LED wall, a screen or a monitor first.</p>}
          {rows.length > 0 && (
            <fieldset className="room-app-screens" disabled={!!busy}>
              <legend>
                <span>Screens</span>
                <span>Pixels, wide × high</span>
              </legend>
              <div className="room-app-list">
                {rows.map((row) => {
                  const screen = screenOf(row);
                  const bad = screen.include && !pixelsIn(row);
                  const stretch = screen.include && !bad ? stretchOf(screen) : 0;
                  const notes = [
                    screen.include && screen.pixelsFrom === 'guess' && 'pixels are a guess',
                    screen.include && isNotFinal(screen) && 'not final',
                    stretch !== 0 && `picture ${Math.abs(stretch)}% too ${stretch > 0 ? 'wide' : 'narrow'}`,
                  ].filter((note) => note !== false);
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
                            {notes.length > 0 && <em> · {notes.join(' · ')}</em>}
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
                <input type="checkbox" checked={room3d} disabled={!!busy} onChange={(e) => setRoom3d(e.target.checked)} />
                <span>Include the 3D room</span>
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={typed.length > 0 && typed.every(isNotFinal)}
                  disabled={!!busy || typed.length === 0}
                  onChange={(e) => setNotFinal(e.target.checked)}
                />
                <span>Pixels I typed are not final</span>
              </label>
              <div className="field">
                <label htmlFor="room-app-stage">Stage is at the plan&apos;s</label>
                <Select
                  id="room-app-stage"
                  value={stageEnd ?? draft?.model.stageEnd ?? 'bottom'}
                  disabled={!!busy || !draft}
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
          {roomApp.state === 'old' && <p className="field-help">Update the Room App to 0.3 or newer to open shows from here.</p>}
          {(problem || unreadable) && (
            <p className="room-app-problem" role="alert">
              {problem || 'Type whole numbers for the pixels.'}
            </p>
          )}
        </div>
        <div className="sheet-actions">
          <button type="button" disabled={!!busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={canOpen ? undefined : 'btn-primary'} disabled={blocked} onClick={() => void save(false)}>
            {busy === 'export' ? 'Exporting…' : 'Export…'}
          </button>
          {canOpen && (
            <button type="button" className="btn-primary" disabled={blocked} onClick={() => void save(true)}>
              {busy === 'open' ? 'Opening…' : 'Open in Room App'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
