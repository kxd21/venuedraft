/**
 * Build an LED wall: panel type and count, an optional curve, optional wings.
 *
 * The same request the AI's add_led_wall sends, so a wall drawn here and a
 * wall the assistant draws come out identical.
 */

import { useEffect, useMemo, useState } from 'react';

import { arcChord, HD_PANEL, PANEL_TYPES, panelSpec, panelsForPixels, parsePixels, solveWall, type BuiltLedWall, type LedWallRequest } from '../../format/led.js';
import SheetHeader from './SheetHeader.js';
import { Select } from './ui/Select.js';
import './led-wall.css';

const api = window.groundplan;

const MM_PER_FOOT = 304.8;

interface Props {
  open: boolean;
  /** Center of the wall, in plan units, and its turn when the room is the other way up. */
  origin: { x: number; y: number; rotationDeg?: number };
  /** A wall that stands, to build again with other numbers in the same place. */
  rebuild?: (BuiltLedWall & { nodeId: number }) | null;
  /** Room width in feet, 0 when there is no room. */
  roomWidthFt?: number;
  disabled?: boolean;
  onClose: () => void;
  onBuilt: (doc?: unknown, created?: number[]) => void;
  onError: (message: string) => void;
  onStatus: (message: string) => void;
}

function IconLedWall({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="5" width="18" height="11" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 5v11M15 5v11M3 10.5h18" stroke="currentColor" strokeWidth="1.2" opacity="0.6" />
      <path d="M12 16v3M8 19h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** A whole number from a text box, or null when it is not one. */
function count(text: string): number | null {
  const n = Math.floor(Number(text));
  return Number.isFinite(n) && n >= 1 ? n : null;
}

function num(text: string): number | null {
  if (text.trim() === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function feet(mm: number): string {
  const ft = mm / MM_PER_FOOT;
  return `${ft >= 10 ? ft.toFixed(1) : ft.toFixed(2)}′`;
}

export default function BuildLedWallDialog({
  open,
  origin,
  rebuild = null,
  roomWidthFt = 0,
  disabled,
  onClose,
  onBuilt,
  onError,
  onStatus,
}: Props) {
  const [name, setName] = useState('Center LED Wall');
  const [panel, setPanel] = useState(HD_PANEL);
  const [columnsText, setColumnsText] = useState('8');
  const [rowsText, setRowsText] = useState('8');
  const [picture, setPicture] = useState('1920x1080');
  const [curveText, setCurveText] = useState('0');
  const [wingsOn, setWingsOn] = useState(false);
  const [wingColumnsText, setWingColumnsText] = useState('12');
  const [wingCurveText, setWingCurveText] = useState('20');
  const [overlapText, setOverlapText] = useState('1');
  const [gapText, setGapText] = useState('3');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBusy(false);
    if (!rebuild) return;
    setName(rebuild.name);
    setPanel(rebuild.panel);
    setColumnsText(String(rebuild.columns));
    setRowsText(String(rebuild.rows));
    setPicture('');
    setCurveText(String(rebuild.curveDeg));
    const wings = rebuild.wings;
    setWingsOn(!!wings);
    if (!wings) return;
    setWingColumnsText(String(wings.columns));
    setWingCurveText(String(wings.curveDeg ?? 0));
    setOverlapText(String(wings.overlapFt ?? 1));
    setGapText(String(wings.walkGapFt ?? 3));
  }, [open, rebuild]);

  const columns = count(columnsText);
  const rows = count(rowsText);
  const wingColumns = count(wingColumnsText);

  const solved = useMemo(
    () => (columns && rows ? solveWall({ panel, columns, rows }) : null),
    [panel, columns, rows],
  );
  // Wings built taller or lower than their wall stay so; the rest follow its rows.
  const wingRows = rebuild?.wings?.rows && rebuild.wings.rows !== rebuild.rows ? rebuild.wings.rows : rows;
  const wingSolved = useMemo(
    () =>
      wingsOn && wingColumns && wingRows ? solveWall({ panel, columns: wingColumns, rows: wingRows }) : null,
    [wingsOn, panel, wingColumns, wingRows],
  );

  if (!open) return null;

  /** Panel counts that show the picked picture, on whichever panel is picked. */
  const fit = (size: string, panelId: string) => {
    const px = parsePixels(size);
    const counts = px && panelsForPixels(panelId, px.wide, px.high);
    if (!counts) return;
    setColumnsText(String(counts.columns));
    setRowsText(String(counts.rows));
  };

  /** Whether whole panels make this picture with no pixels left over. */
  const tiles = (size: string, panelId: string): boolean => {
    const px = parsePixels(size);
    const spec = panelSpec(panelId);
    return !px || (!!spec && px.wide % spec.pixelsWide === 0 && px.high % spec.pixelsHigh === 0);
  };

  /** Straight across, wings and all. */
  const acrossFt = solved
    ? (arcChord(solved.widthMm, ((num(curveText) ?? 0) * Math.PI) / 180) +
        2 * Math.max(0, arcChord(wingSolved?.widthMm ?? 0, ((num(wingCurveText) ?? 0) * Math.PI) / 180) - (wingSolved ? num(overlapText) ?? 0 : 0) * MM_PER_FOOT)) / MM_PER_FOOT
    : 0;
  const totals = solved
    ? {
        panels: solved.panels + 2 * (wingSolved?.panels ?? 0),
        weightLb: solved.weightLb + 2 * (wingSolved?.weightLb ?? 0),
        amps: solved.ampsAt208V + 2 * (wingSolved?.ampsAt208V ?? 0),
      }
    : null;

  const build = async () => {
    if (!columns || !rows) {
      onError('Enter columns and rows');
      return;
    }
    const curveDeg = num(curveText);
    if (curveDeg == null) {
      onError('Enter the curve in degrees, or 0');
      return;
    }
    const request: LedWallRequest = {
      panel,
      columns,
      rows,
      name: name.trim() || undefined,
      curveDeg: curveDeg || undefined,
      rotationDeg: origin.rotationDeg,
      ...(rebuild ? { replace: rebuild.nodeId } : {}),
    };
    if (wingsOn) {
      const wingCurve = num(wingCurveText);
      const overlapFt = num(overlapText);
      const walkGapFt = num(gapText);
      if (!wingColumns || wingCurve == null || overlapFt == null || walkGapFt == null) {
        onError('Enter wing columns, curve, overlap and gap');
        return;
      }
      request.wings = {
        columns: wingColumns,
        ...(wingRows ? { rows: wingRows } : {}),
        curveDeg: wingCurve,
        overlapFt,
        walkGapFt,
        ...(rebuild?.wings ? { angleDeg: rebuild.wings.angleDeg, names: rebuild.wings.names } : {}),
      };
    }
    setBusy(true);
    try {
      const reply = await api.ledWall(origin.x, origin.y, request);
      if (!reply.ok) {
        onError(reply.reason ?? 'LED wall could not be built');
        return;
      }
      const warn = Array.isArray(reply.warnings) ? reply.warnings.filter(Boolean) : [];
      const note = reply.note ?? (rebuild ? 'LED wall rebuilt' : 'LED wall added');
      onStatus(warn.length ? `${note}: ${warn.join(' · ')}` : note);
      onBuilt(reply.doc, reply.created);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const off = disabled || busy;

  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="sheet stage-sheet led-wall-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={rebuild ? 'Edit LED wall' : 'Build LED wall'}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            if (!off) void build();
          }
        }}
      >
        <SheetHeader
          eyebrow="Video"
          title={rebuild ? 'Edit LED wall' : 'Build LED wall'}
          subtitle={rebuild ? (rebuild.wings ? 'Replaces this wall and its wings where they stand.' : 'Replaces this wall where it stands.') : 'Pick a panel and a count.'}
          mark={<IconLedWall />}
          onClose={onClose}
          closeDisabled={busy}
        />
        <div className="sheet-body">
          <div className="stage-section">
            <div className="field">
              <label htmlFor="lw-name">Name</label>
              <input
                id="lw-name"
                value={name}
                disabled={off}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="lw-panel">Panel</label>
              <Select
                id="lw-panel"
                value={panel}
                disabled={off}
                onChange={(e) => {
                  setPanel(e.target.value);
                  fit(picture, e.target.value);
                }}
              >
                {PANEL_TYPES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="field">
              <label htmlFor="lw-picture">Picture</label>
              <Select
                id="lw-picture"
                value={picture}
                disabled={off}
                onChange={(e) => {
                  const size = e.target.value;
                  setPicture(size);
                  // Picking a picture means that picture exactly, so a panel
                  // that would overshoot it gives way to one that tiles it.
                  const next = tiles(size, panel) ? panel : HD_PANEL;
                  setPanel(next);
                  fit(size, next);
                }}
              >
                <option value="">Any size</option>
                <option value="1920x1080">1920 × 1080</option>
                <option value="3840x2160">3840 × 2160</option>
              </Select>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="lw-cols">Columns</label>
                <input
                  id="lw-cols"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={columnsText}
                  disabled={off}
                  onChange={(e) => {
                    setColumnsText(e.target.value);
                    setPicture('');
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="lw-rows">Rows</label>
                <input
                  id="lw-rows"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={rowsText}
                  disabled={off}
                  onChange={(e) => {
                    setRowsText(e.target.value);
                    setPicture('');
                  }}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="lw-curve">Curve degrees</label>
              <input
                id="lw-curve"
                type="number"
                step={1}
                inputMode="decimal"
                value={curveText}
                disabled={off}
                onChange={(e) => setCurveText(e.target.value)}
              />
              <p className="field-help">Positive wraps the ends toward the audience.</p>
            </div>
          </div>

          <details className="ds-more led-wall-more" open={rebuild?.wings ? true : undefined}>
            <summary>Wings{wingsOn ? ' · on' : ''}</summary>
            <label className="check-row">
              <input
                type="checkbox"
                checked={wingsOn}
                disabled={off}
                onChange={(e) => setWingsOn(e.target.checked)}
              />
              <span>Add wings</span>
            </label>
            {wingsOn && (
              <>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="lw-wcols">Wing columns</label>
                    <input
                      id="lw-wcols"
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={wingColumnsText}
                      disabled={off}
                      onChange={(e) => setWingColumnsText(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="lw-wcurve">Wing curve</label>
                    <input
                      id="lw-wcurve"
                      type="number"
                      step={1}
                      inputMode="decimal"
                      value={wingCurveText}
                      disabled={off}
                      onChange={(e) => setWingCurveText(e.target.value)}
                    />
                  </div>
                </div>
                <div className="field-row">
                  <div className="field">
                    <label htmlFor="lw-overlap">Overlap ft</label>
                    <input
                      id="lw-overlap"
                      type="number"
                      min={0}
                      step={0.5}
                      inputMode="decimal"
                      value={overlapText}
                      disabled={off}
                      onChange={(e) => setOverlapText(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="lw-gap">Walk-on gap ft</label>
                    <input
                      id="lw-gap"
                      type="number"
                      min={0}
                      step={0.5}
                      inputMode="decimal"
                      value={gapText}
                      disabled={off}
                      onChange={(e) => setGapText(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}
            <p className="field-help">
              Wings sit in front of the center wall&apos;s edges, with a gap behind to walk onto the
              stage.
            </p>
          </details>

          <div className="stage-summary led-wall-summary" role="status">
            {solved && totals ? (
              <dl>
                <dt>Size</dt>
                <dd>
                  {feet(solved.widthMm)} × {feet(solved.heightMm)}
                </dd>
                {wingSolved && (
                  <>
                    <dt>Wings</dt>
                    <dd>
                      2 × {feet(wingSolved.widthMm)} wide
                    </dd>
                  </>
                )}
                <dt>Resolution</dt>
                <dd>
                  {solved.pixelsWide.toLocaleString()} × {solved.pixelsHigh.toLocaleString()} ·{' '}
                  {solved.aspectLabel}
                </dd>
                <dt>Panels</dt>
                <dd>{totals.panels.toLocaleString()}</dd>
                <dt>Weight</dt>
                <dd>{Math.round(totals.weightLb).toLocaleString()} lb</dd>
                <dt>Power</dt>
                <dd>{totals.amps.toFixed(1)} A at 208V</dd>
              </dl>
            ) : (
              'Enter columns and rows'
            )}
            {solved && roomWidthFt > 0 && acrossFt > roomWidthFt && (
              <div className="stage-caution">
                {acrossFt.toFixed(1)}′ across is wider than the {roomWidthFt.toFixed(1).replace(/\.0$/, '')}′ room.
              </div>
            )}
          </div>

          <div className="actions-row stage-actions led-wall-actions">
            <button type="button" className="btn-outline" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-solid"
              disabled={off || !solved}
              onClick={() => void build()}
            >
              {busy ? 'Building…' : rebuild ? 'Rebuild' : 'Build'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
