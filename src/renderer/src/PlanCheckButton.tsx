/**
 * Plan check: one chip in the status bar for everything that needs a look.
 *
 * It used to be two chips that disagreed: "Health 100" (drape, chairs, items
 * drawn twice, 3D models) beside "50 warnings" (overloads and clashes). Now
 * both lists are one, each row has Show, and a row with a safe one-click fix
 * has Fix. The chip is green with no number when the plan is clean.
 *
 * The health half reads the plan the way the 3D view does, so it loads with
 * the 3D code (three.js stays out of the first paint) and re-reads after each
 * edit, a moment after the plan settles.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import type { Scene } from '../../format/scene.js';
import type { SpaceWarning } from '../../format/load-check.js';
import type { HealthCheckId, ShowHealth } from './gear3d/show-health.js';
import { Sparkle } from './ai/Sparkle.js';
import './show-health.css';

export async function readShowHealth(scene: Scene): Promise<ShowHealth> {
  const [{ readRoom }, { showHealth }, { findBackwardDrawings, findDuplicateItems }] = await Promise.all([
    import('./gear3d/placement.js'),
    import('./gear3d/show-health.js'),
    import('../../format/fix-show.js'),
  ]);
  return showHealth(readRoom(scene), findDuplicateItems(scene), findBackwardDrawings(scene));
}

/** One row of the list, whichever check found it. */
export interface PlanCheckRow {
  key: string;
  /** Short word for the kind of problem. */
  tag: string;
  /** What it is about (an item name), when the text does not already say. */
  name?: string;
  text: string;
  ids: number[];
  x?: number;
  y?: number;
  fix?: { label: string; run: 'fix-show' } | { label: string; run: 'set-height'; ids: number[]; heightUnits: number };
}

const HEALTH_TAG: Record<HealthCheckId, string> = {
  drape: 'Drape',
  chairs: 'Chair',
  stacked: 'Twice',
  drawings: 'Facing',
  models: '3D',
  led: 'LED',
  steps: 'Steps',
};

/** Health issues and space warnings as one list, the ones with a fix first within each kind. */
export function planCheckRows(health: ShowHealth | null, warnings: SpaceWarning[]): PlanCheckRow[] {
  const rows: PlanCheckRow[] = [];
  warnings.forEach((warning, index) => {
    rows.push({
      key: `w-${warning.kind}-${warning.ids.join('-')}-${index}`,
      tag: warning.kind === 'load' ? 'Load' : 'Clash',
      text: warning.text,
      ids: warning.ids,
      x: warning.x,
      y: warning.y,
      fix: warning.fix ? { label: warning.fix.label, run: 'set-height', ids: warning.fix.ids, heightUnits: warning.fix.heightUnits } : undefined,
    });
  });
  (health?.issues ?? []).slice(0, 200).forEach((issue, index) => {
    rows.push({
      key: `h-${issue.check}-${issue.ids.join('-')}-${index}`,
      tag: HEALTH_TAG[issue.check],
      name: issue.name,
      text: issue.note,
      ids: issue.ids,
      x: issue.x,
      y: issue.y,
      fix:
        issue.check === 'stacked'
          ? { label: 'Remove copy', run: 'fix-show' }
          : issue.check === 'drawings'
            ? { label: 'Turn around', run: 'fix-show' }
            : undefined,
    });
  });
  return rows;
}

interface Props {
  scene: Scene | null | undefined;
  /** Overloads and clashes, from the main process. */
  warnings: SpaceWarning[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Select the row's objects and centre the view on it. */
  onShow: (row: PlanCheckRow) => void;
  onFix: (row: PlanCheckRow) => void;
  /** Hands the whole list to the user's own AI. */
  onAsk: () => void;
}

export function PlanCheckButton({ scene, warnings, open, onOpenChange, onShow, onFix, onAsk }: Props) {
  const [health, setHealth] = useState<ShowHealth | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!scene) {
      setHealth(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      readShowHealth(scene)
        .then((h) => live && setHealth(h))
        .catch(() => live && setHealth(null));
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [scene]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      // A click on the plan is part of using the list (Show selects there), so it stays open.
      if (boxRef.current?.contains(target) || target?.closest('.canvas-with-palette')) return;
      onOpenChange(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
    };
  }, [open, onOpenChange]);

  const rows = useMemo(() => planCheckRows(health, warnings), [health, warnings]);
  if (!health && !warnings.length) return null;
  const count = rows.length;
  const good = count === 0;
  const summary = good ? 'Nothing needs a look' : `${count} ${count === 1 ? 'thing needs' : 'things need'} a look`;

  return (
    <div className="show-health plan-check" ref={boxRef}>
      <button
        type="button"
        className={`show-health-chip plan-check-chip${good ? ' is-good' : ' is-warn'}`}
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-label={`Plan check: ${summary}`}
        title={summary}
      >
        <span className="show-health-dot" aria-hidden />
        Plan check
        {!good && <span className="plan-check-count">{count}</span>}
      </button>
      {open && (
        <div className="show-health-pop plan-check-pop" role="dialog" aria-label="Plan check">
          <div className="show-health-head">
            <strong>Plan check</strong>
            <span>{good ? 'Nothing needs a look.' : `${summary}. A planning check, not a rigging sign-off.`}</span>
          </div>
          {good ? (
            <ul className="show-health-checks">
              {(health?.checks ?? [])
                .filter((c) => c.total > 0)
                .map((c) => (
                  <li key={c.id} className="is-ok">
                    <span>{c.label}</span>
                    <span className="num">
                      {c.ok}/{c.total}
                    </span>
                  </li>
                ))}
              <li className="is-ok">
                <span>Clashes and loads</span>
                <span className="num">OK</span>
              </li>
            </ul>
          ) : (
            <ul className="plan-check-rows">
              {rows.map((row) => (
                <li key={row.key}>
                  <span className="plan-check-tag">{row.tag}</span>
                  <span className="plan-check-text">
                    {row.name && <span className="show-health-name">{row.name}</span>}
                    <span className={row.name ? 'show-health-note' : undefined}>{row.text}</span>
                  </span>
                  <span className="plan-check-actions">
                    <button type="button" onClick={() => onShow(row)}>
                      Show
                    </button>
                    {row.fix && (
                      <button type="button" className="plan-check-fix" onClick={() => onFix(row)} title={row.fix.label}>
                        Fix
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!good && (
            <button type="button" className="plan-check-ask" onClick={onAsk}>
              <Sparkle size={13} />
              Ask AI to fix these
            </button>
          )}
        </div>
      )}
    </div>
  );
}
