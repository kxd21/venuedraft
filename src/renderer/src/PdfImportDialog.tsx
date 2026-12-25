import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { describeFoundation, foundationSeatCount } from '../../format/pdf-foundation.js';
import type { PdfPageVectors } from '../../format/pdf-vectors.js';
import type { PixelPoint } from '../../format/raster-room.js';
import { formatLength, parseLength, type UnitSystem } from '../../format/units.js';
import { IconFile, IconLayers } from './icons.js';
import {
  analyzePage,
  buildFoundation,
  isPicturePage,
  loadFurnitureNames,
  type FurnitureNames,
  readPageVectors,
  renderPdfPage,
  type BuildResult,
  type PageAnalysis,
  type RenderedPage,
} from './pdf-import.js';
import SheetHeader from './SheetHeader.js';
import './pdf-import.css';

const api = window.groundplan;

interface Props {
  units: UnitSystem;
  /** A plan is open and editable, so "draw into this plan" is offered. */
  canReplaceRoom: boolean;
  /** Items already on the open plan, which a build into it is drawn on top of. */
  openPlanItems?: number;
  /** A file chosen before the dialog opened (drag and drop, Background Studio). */
  initialFile?: File | null;
  onClose: () => void;
  onError: (message: string) => void;
  onBuilt: (result: BuildResult) => void;
}

const MAX_BYTES = 60 * 1024 * 1024;

function baseName(name: string): string {
  return name.replace(/\.pdf$/i, '').trim() || 'Floor plan';
}

/** Plain words for a file that did not open. */
function unreadablePdf(name: string, error: unknown): string {
  return error instanceof Error && error.name === 'PasswordException'
    ? `“${name}” has a password. Save a copy without one and try again.`
    : `“${name}” could not be opened. It may be damaged.`;
}

/**
 * Build plan from PDF.
 *
 * One sheet: the page on the left, what was found on the right. Lines and
 * labels on a CAD or Room Viewer printout set the room and the scale by
 * themselves; on a picture of a plan you click inside the room and type one
 * length. Build lays the walls and furniture down at true size with the page
 * locked underneath, so gear can be placed and walls measured against it.
 */
export default function PdfImportDialog({ units, canReplaceRoom, openPlanItems = 0, initialFile, onClose, onError, onBuilt }: Props) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [rendered, setRendered] = useState<RenderedPage | null>(null);
  const [vectors, setVectors] = useState<PdfPageVectors | null>(null);
  const [clicks, setClicks] = useState<PixelPoint[]>([]);
  const [widthDraft, setWidthDraft] = useState('');
  const [gap, setGap] = useState(0.8);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState('');
  /** Why the last file or page could not be read, shown in the dialog. */
  const [problem, setProblem] = useState<string | null>(null);
  /** The last file that opened, to go back to when the next one does not. */
  const readable = useRef<{ name: string; bytes: Uint8Array } | null>(null);
  /** The keyboard's crosshair on the page, in page pixels. */
  const [cursor, setCursor] = useState<PixelPoint | null>(null);
  const [intoOpenPlan, setIntoOpenPlan] = useState(false);
  const [names, setNames] = useState<FurnitureNames | null>(null);
  const [include, setInclude] = useState({
    underlay: true,
    dividers: true,
    tables: true,
    items: true,
    stages: true,
    screens: false,
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy) return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, busy]);

  // Chairs and tables from the company inventory, as the seating tools pick them.
  useEffect(() => {
    let cancelled = false;
    void loadFurnitureNames(api).then((loaded) => {
      if (!cancelled) setNames(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadFile = useCallback(
    async (picked: File) => {
      if (!/\.pdf$/i.test(picked.name) && picked.type !== 'application/pdf') {
        setProblem('That is not a PDF. Choose a PDF floor plan.');
        return;
      }
      if (picked.size > MAX_BYTES) {
        setProblem('Choose a PDF smaller than 60 MB.');
        return;
      }
      const bytes = new Uint8Array(await picked.arrayBuffer());
      setProblem(null);
      setFile({ name: picked.name, bytes });
      setPageNumber(1);
      setName(baseName(picked.name));
    },
    [],
  );

  useEffect(() => {
    if (initialFile) void loadFile(initialFile);
  }, [initialFile, loadFile]);

  // Render and read the page whenever the file or page changes.
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    setBusy('Reading the page…');
    setClicks([]);
    setCursor(null);
    setWidthDraft('');
    void Promise.all([renderPdfPage(file.bytes, pageNumber), readPageVectors(file.bytes, pageNumber)])
      .then(([page, lines]) => {
        if (cancelled) return;
        readable.current = file;
        setRendered(page);
        setPageCount(page.pageCount);
        setVectors(lines);
      })
      .catch((error) => {
        if (cancelled) return;
        setBusy(null);
        // Never leave the last page up under the name of a file that did not open.
        setRendered(null);
        setVectors(null);
        const samePlan = readable.current === file;
        setProblem(samePlan ? `Page ${pageNumber} could not be read. Try another page.` : unreadablePdf(file.name, error));
        if (samePlan) return;
        setFile(readable.current);
        setName(readable.current ? baseName(readable.current.name) : '');
      })
      .finally(() => {
        if (!cancelled) setBusy(null);
      });
    return () => {
      cancelled = true;
    };
  }, [file, pageNumber]);

  const knownWidth = useMemo(() => {
    const value = widthDraft.trim() ? parseLength(widthDraft, units) : null;
    return value && value > 0 ? value : undefined;
  }, [widthDraft, units]);

  const badWidth = widthDraft.trim() !== '' && knownWidth === undefined;

  const analysis: PageAnalysis | null = useMemo(() => {
    if (!rendered || !vectors) return null;
    const edge = Math.max(rendered.image.width, rendered.image.height);
    return analyzePage(rendered, vectors, clicks, {
      knownRoomWidth: knownWidth,
      gapPx: Math.max(1, Math.round((edge * gap) / 100)),
    });
  }, [rendered, vectors, clicks, knownWidth, gap]);

  const foundation = analysis?.foundation ?? null;
  const picture = vectors ? isPicturePage(vectors) : false;

  useEffect(() => {
    if (foundation?.roomName && file) setName(foundation.roomName);
  }, [foundation?.roomName, file]);

  // Draw the page and what was found on it.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !rendered) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    canvas.width = rendered.image.width;
    canvas.height = rendered.image.height;
    context.putImageData(rendered.image, 0, 0);
    const f = foundation;
    const s = rendered.pxPerPt;
    const H = rendered.heightPt;
    const line = Math.max(2, canvas.width / 600);
    const accent = '#0a84ff';
    if (f?.room) {
      const k = f.scale.unitsPerPoint || 1;
      const toPx = (p: { x: number; y: number }) => ({
        x: (p.x / k + f.anchor.x) * s,
        y: (H - (p.y / k + f.anchor.y)) * s,
      });
      // With no scale yet the outline is still in page points about the anchor.
      const plan = f.scale.unitsPerPoint ? toPx : (p: { x: number; y: number }) => ({
        x: (p.x + f.anchor.x) * s,
        y: (H - (p.y + f.anchor.y)) * s,
      });
      context.save();
      context.beginPath();
      f.room.forEach((p, i) => {
        const q = plan(p);
        if (i === 0) context.moveTo(q.x, q.y);
        else context.lineTo(q.x, q.y);
      });
      context.closePath();
      context.fillStyle = 'rgba(10, 132, 255, 0.12)';
      context.fill();
      context.lineWidth = line * 1.6;
      context.strokeStyle = accent;
      context.stroke();
      if (f.scale.unitsPerPoint) {
        context.setLineDash([line * 4, line * 3]);
        for (const d of f.dividers) {
          const a = toPx(d.a);
          const b = toPx(d.b);
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
        context.setLineDash([]);
        context.lineWidth = line;
        context.strokeStyle = '#ff9f0a';
        for (const t of f.tables) {
          const c = toPx(t);
          context.beginPath();
          context.arc(c.x, c.y, ((t.diameter / k) * s) / 2, 0, Math.PI * 2);
          context.stroke();
        }
        for (const item of f.items) {
          const c = toPx(item);
          context.save();
          context.translate(c.x, c.y);
          context.rotate((-item.rotation * Math.PI) / 180);
          const w = (item.width / k) * s;
          const d = (item.depth / k) * s;
          context.strokeStyle = item.kind === 'chair' ? '#bf5af2' : '#ff9f0a';
          context.strokeRect(-w / 2, -d / 2, w, d);
          context.restore();
        }
        context.strokeStyle = '#30d158';
        for (const stage of f.stages) {
          const c = toPx(stage);
          context.save();
          context.translate(c.x, c.y);
          context.rotate((-stage.rotation * Math.PI) / 180);
          const w = (stage.width / k) * s;
          const d = (stage.depth / k) * s;
          context.lineWidth = line * 1.4;
          context.strokeRect(-w / 2, -d / 2, w, d);
          context.restore();
        }
      }
      context.restore();
    }
    // Where the user clicked.
    context.fillStyle = accent;
    for (const c of clicks) {
      context.beginPath();
      context.arc(c.x, c.y, line * 3, 0, Math.PI * 2);
      context.fill();
    }
    if (cursor) {
      const arm = line * 9;
      context.lineWidth = line;
      context.strokeStyle = accent;
      context.beginPath();
      context.arc(cursor.x, cursor.y, line * 5, 0, Math.PI * 2);
      context.moveTo(cursor.x - arm, cursor.y);
      context.lineTo(cursor.x + arm, cursor.y);
      context.moveTo(cursor.x, cursor.y - arm);
      context.lineTo(cursor.x, cursor.y + arm);
      context.stroke();
    }
  }, [rendered, foundation, clicks, cursor]);

  const pick = (point: PixelPoint, add: boolean) => {
    setProblem(null);
    setClicks((previous) => (add ? [...previous, point] : [point]));
  };

  const onCanvasClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !rendered) return;
    // The page is letterboxed inside the element (object-fit: contain).
    const box = canvas.getBoundingClientRect();
    const fit = Math.min(box.width / canvas.width, box.height / canvas.height);
    const left = box.left + (box.width - canvas.width * fit) / 2;
    const top = box.top + (box.height - canvas.height * fit) / 2;
    const x = (event.clientX - left) / fit;
    const y = (event.clientY - top) / fit;
    if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) return;
    setCursor(null);
    pick({ x, y }, event.shiftKey || event.metaKey || event.ctrlKey);
  };

  // The same pick without a mouse: arrows move a crosshair, Enter picks.
  const onCanvasKey = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !rendered) return;
    const at = cursor ?? clicks[clicks.length - 1] ?? { x: canvas.width / 2, y: canvas.height / 2 };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setCursor(at);
      pick(at, event.shiftKey);
      return;
    }
    const step = Math.max(canvas.width, canvas.height) * (event.shiftKey ? 0.005 : 0.025);
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    setCursor({
      x: Math.min(canvas.width, Math.max(0, at.x + dx)),
      y: Math.min(canvas.height, Math.max(0, at.y + dy)),
    });
  };

  const canBuild = !!foundation?.ok && !!foundation.room && foundation.scale.unitsPerPoint > 0 && !badWidth && !busy;

  const build = async () => {
    if (!foundation || !rendered || !file || !canBuild) return;
    setBusy('Building the plan…');
    try {
      // A sharper copy for the background than the one used for picking.
      const underlay = include.underlay ? await renderPdfPage(file.bytes, pageNumber, 4096) : null;
      const result = await buildFoundation(api as never, foundation, {
        newPlan: !(intoOpenPlan && canReplaceRoom),
        name: name.trim() || baseName(file.name),
        room: true,
        underlay: include.underlay,
        dividers: include.dividers,
        tables: include.tables,
        items: include.items,
        stages: include.stages,
        screens: include.screens,
        chair: names?.chair || 'Banquet Chair',
        roundName: names?.roundName ?? ((d: number) => `Round ${d}"`),
        tableName: names?.tableName,
        underlayDataUrl: underlay?.dataUrl,
        underlayName: `${file.name} · page ${pageNumber}`,
      });
      if (!result.ok) {
        if (result.reason !== 'cancelled') onError(result.reason ?? 'The plan could not be built.');
        return;
      }
      onBuilt(result);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const scaleLine = (() => {
    if (!foundation) return '';
    if (foundation.scale.source === 'known-length') return 'Scale set from the width you typed.';
    if (foundation.scale.unitsPerPoint) return foundation.scale.note;
    return picture
      ? 'This page is a picture, so it has no measurements to read. Type the room’s real width below.'
      : 'No dimension labels found. Type the room’s real width below.';
  })();

  // The one thing left to do, beside the button it unlocks.
  const nextStep = !file || !rendered || busy || canBuild
    ? null
    : !foundation?.room
      ? 'Next: click inside the room.'
      : badWidth
        ? 'Next: fix the room width.'
        : 'Next: type the room width.';

  const seats = foundation ? foundationSeatCount(foundation) : 0;
  const chairs = foundation?.items.filter((i) => i.kind === 'chair').length ?? 0;
  const loose = (foundation?.items.length ?? 0) - chairs;

  return (
    <div className="sheet-backdrop pdf-import-backdrop" role="presentation" onClick={busy ? undefined : onClose}>
      <section
        className="sheet pdf-import"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-import-title"
        onClick={(event) => event.stopPropagation()}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const dropped = event.dataTransfer.files?.[0];
          if (dropped && !busy) void loadFile(dropped);
        }}
      >
        <SheetHeader
          eyebrow="Import"
          title="Build plan from PDF"
          subtitle="Walls, scale and furniture from a venue floor plan, with the PDF locked underneath"
          titleId="pdf-import-title"
          mark={<IconLayers size={18} />}
          onClose={onClose}
          closeDisabled={!!busy}
        />
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = '';
            if (picked) void loadFile(picked);
          }}
        />
        {!file ? (
          <div className="pdf-import-empty">
            <IconFile size={28} />
            <p className="pdf-import-empty-title">Drop a floor plan PDF here</p>
            <p className="pdf-import-empty-copy">
              CAD and Room Viewer PDFs are read exactly. For a picture, click the room and enter one length.
            </p>
            {problem ? <p className="pdf-import-problem" role="alert">{problem}</p> : null}
            <button type="button" className="btn-primary" onClick={() => inputRef.current?.click()}>
              Choose PDF…
            </button>
          </div>
        ) : (
          <div className="pdf-import-body">
            <div className="pdf-import-stage">
              {rendered ? (
                <canvas
                  ref={canvasRef}
                  className="pdf-import-canvas"
                  onClick={onCanvasClick}
                  onKeyDown={onCanvasKey}
                  onBlur={() => setCursor(null)}
                  tabIndex={0}
                  role="application"
                  aria-label="Floor plan page. Arrow keys move the crosshair, Enter picks the room under it, Shift+Enter adds another area."
                />
              ) : null}
              <span className="sr-only" role="status">
                {cursor && rendered
                  ? `${Math.round((cursor.x / rendered.image.width) * 100)}% across, ${Math.round((cursor.y / rendered.image.height) * 100)}% down`
                  : ''}
              </span>
              {busy ? <div className="pdf-import-busy" role="status">{busy}</div> : null}
            </div>
            <aside className="pdf-import-side">
              <div className="pdf-import-file">
                <span title={file.name}>{file.name}</span>
                <button type="button" className="pdf-import-link" onClick={() => inputRef.current?.click()}>
                  Change…
                </button>
              </div>
              {problem ? <p className="pdf-import-problem" role="alert">{problem}</p> : null}
              {pageCount > 1 ? (
                <div className="pdf-import-pages" role="group" aria-label="Page">
                  {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={n === pageNumber ? 'is-active' : ''}
                      aria-pressed={n === pageNumber}
                      onClick={() => {
                        setProblem(null);
                        setPageNumber(n);
                      }}
                      disabled={!!busy}
                    >
                      Page {n}
                    </button>
                  ))}
                </div>
              ) : null}

              <section className="pdf-import-step">
                <h3>1. Room</h3>
                {foundation?.room ? (
                  <p className="pdf-import-found" role="status">{describeFoundation(foundation)}</p>
                ) : null}
                <p className="pdf-import-hint">
                  {clicks.length
                    ? 'Shift-click to join another area (both halves of a divided ballroom). Click again to start over.'
                    : foundation?.room
                      ? 'Found from the drawing. Click inside a different room to use that one instead.'
                      : picture
                        ? 'Click inside the room you want. Its walls are traced from the picture.'
                        : foundation?.reason ?? 'Click inside the room you want.'}
                </p>
                {clicks.length && foundation && !foundation.room && foundation.reason ? (
                  <p className="pdf-import-problem" role="alert">{foundation.reason}</p>
                ) : null}
                {picture || clicks.length ? (
                  <label className="pdf-import-field">
                    <span>Bridge door openings up to</span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.5}
                      step={0.1}
                      value={gap}
                      onChange={(event) => setGap(Number(event.target.value))}
                      aria-valuetext={`${gap.toFixed(1)}% of the page`}
                    />
                  </label>
                ) : null}
                {clicks.length ? (
                  <button type="button" className="pdf-import-link" onClick={() => setClicks([])}>
                    Clear clicks
                  </button>
                ) : null}
              </section>

              <section className="pdf-import-step">
                <h3>2. Scale</h3>
                <p className={foundation?.scale.unitsPerPoint ? 'pdf-import-found' : 'pdf-import-hint'}>{scaleLine}</p>
                <label className="pdf-import-field">
                  <span>Room width, left to right</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={widthDraft}
                    placeholder={
                      foundation?.roomWidth && foundation.scale.source !== 'known-length'
                        ? formatLength(Math.round(foundation.roomWidth / 10) * 10, units)
                        : units === 'metric'
                          ? 'e.g. 18.3m'
                          : `e.g. 60' 0"`
                    }
                    onChange={(event) => setWidthDraft(event.target.value)}
                    aria-invalid={badWidth || undefined}
                    aria-describedby="pdf-import-width-help"
                  />
                </label>
                <p id="pdf-import-width-help" className={badWidth ? 'pdf-import-problem' : 'pdf-import-hint'}>
                  {badWidth
                    ? `That is not a length. Try ${units === 'metric' ? '18.3m' : `60' 6"`}.`
                    : foundation?.scale.source === 'dimensions'
                    ? 'Only type a width to override the labels.'
                    : 'One real measurement sets the scale for everything on the page.'}
                </p>
              </section>

              <section className="pdf-import-step">
                <h3>3. Bring in</h3>
                <label className="pdf-import-check">
                  <input type="checkbox" checked disabled />
                  <span>Walls (room outline)</span>
                </label>
                <label className="pdf-import-check">
                  <input
                    type="checkbox"
                    checked={include.underlay}
                    onChange={(event) => setInclude({ ...include, underlay: event.target.checked })}
                  />
                  <span>The PDF underneath, locked, to trace and measure against</span>
                </label>
                {foundation?.dividers.length ? (
                  <label className="pdf-import-check">
                    <input
                      type="checkbox"
                      checked={include.dividers}
                      onChange={(event) => setInclude({ ...include, dividers: event.target.checked })}
                    />
                    <span>{foundation.dividers.length} airwall line{foundation.dividers.length === 1 ? '' : 's'}</span>
                  </label>
                ) : null}
                {foundation?.tables.length ? (
                  <label className="pdf-import-check">
                    <input
                      type="checkbox"
                      checked={include.tables}
                      onChange={(event) => setInclude({ ...include, tables: event.target.checked })}
                    />
                    <span>
                      {foundation.tables.length} round table{foundation.tables.length === 1 ? '' : 's'} with {seats} chairs
                    </span>
                  </label>
                ) : null}
                {foundation?.items.length ? (
                  <label className="pdf-import-check">
                    <input
                      type="checkbox"
                      checked={include.items}
                      onChange={(event) => setInclude({ ...include, items: event.target.checked })}
                    />
                    <span>
                      {[loose ? `${loose} table${loose === 1 ? '' : 's'}` : '', chairs ? `${chairs} chair${chairs === 1 ? '' : 's'}` : '']
                        .filter(Boolean)
                        .join(' and ')}
                    </span>
                  </label>
                ) : null}
                {foundation?.stages.length ? (
                  <label className="pdf-import-check">
                    <input
                      type="checkbox"
                      checked={include.stages}
                      onChange={(event) => setInclude({ ...include, stages: event.target.checked })}
                    />
                    <span>
                      Stage{foundation.stages.length === 1 ? '' : 's'}:{' '}
                      {foundation.stages
                        .map((st) => `${formatLength(st.width, units)} × ${formatLength(st.depth, units)}`)
                        .join(', ')}
                    </span>
                  </label>
                ) : null}
                {foundation?.screens.length ? (
                  <label className="pdf-import-check">
                    <input
                      type="checkbox"
                      checked={include.screens}
                      onChange={(event) => setInclude({ ...include, screens: event.target.checked })}
                    />
                    <span>{foundation.screens.map((sc) => sc.label).join(', ')}</span>
                  </label>
                ) : null}
                {foundation?.statedTotals.length ? (
                  <p className="pdf-import-hint">The page says: {foundation.statedTotals.join(' · ')}</p>
                ) : null}
              </section>

              <section className="pdf-import-step">
                <h3>4. Plan</h3>
                <label className="pdf-import-field">
                  <span>Name</span>
                  <input type="text" value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                {canReplaceRoom ? (
                  <label className="pdf-import-check">
                    <input type="checkbox" checked={intoOpenPlan} onChange={(event) => setIntoOpenPlan(event.target.checked)} />
                    <span>Draw into the open plan instead of a new one (replaces its room)</span>
                  </label>
                ) : null}
                {canReplaceRoom && intoOpenPlan && openPlanItems > 0 ? (
                  <p className="pdf-import-hint">
                    {openPlanItems === 1 ? 'The item already on this plan stays' : `The ${openPlanItems} items already on this plan stay`} where{' '}
                    {openPlanItems === 1 ? 'it is' : 'they are'}, under the new ones.
                  </p>
                ) : null}
              </section>
            </aside>
          </div>
        )}
        <div className="sheet-actions pdf-import-footer">
          <span role="status">{nextStep ?? 'One Undo takes the whole build back.'}</span>
          <button type="button" onClick={onClose} disabled={!!busy}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void build()} disabled={!canBuild}>
            Build plan
          </button>
        </div>
      </section>
    </div>
  );
}
