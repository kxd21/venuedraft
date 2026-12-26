/**
 * Plan check: one list of everything that needs a look, shown in the Check step.
 *
 * It joins two checks that used to disagree: health (drape, chairs, items
 * drawn twice, 3D models) and space (overloads and clashes). Each row has
 * Show, and a row with a safe one-click fix has Fix. The step tile carries the
 * count, so the plan says it needs a look before the list is open.
 *
 * The health half reads the plan the way the 3D view does, so it loads with
 * the 3D code (three.js stays out of the first paint) and re-reads after each
 * edit, a moment after the plan settles.
 */
import { useEffect, useMemo, useState } from 'react';

import type { Scene } from '../../format/scene.js';
import type { SpaceWarning } from '../../format/load-check.js';
import { seatIssue } from '../../format/readiness.js';
import type { HealthCheckId, ShowHealth } from './gear3d/show-health.js';
import './show-health.css';

export async function readShowHealth(scene: Scene, levels?: ReadonlyMap<number, number>): Promise<ShowHealth> {
  const [{ readRoom }, { showHealth }, { findBackwardDrawings, findDuplicateItems }] = await Promise.all([
    import('./gear3d/placement.js'),
    import('./gear3d/show-health.js'),
    import('../../format/fix-show.js'),
  ]);
  return showHealth(readRoom(scene), findDuplicateItems(scene, levels), findBackwardDrawings(scene), levels);
}

/** One row of the list, whichever check found it. */
export interface PlanCheckRow {
  key: string;
  /** Short word for the kind of problem. */
  tag: string;
  /** A clash or an overload (red), not only worth a look (yellow). */
  bad?: boolean;
  /** What it is about (an item name), when the text does not already say. */
  name?: string;
  text: string;
  ids: number[];
  /** Show opens this step, for a row about the whole plan. */
  step?: 'seating';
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
export function planCheckRows(health: ShowHealth | null, warnings: SpaceWarning[], seats = 0, expected?: number): PlanCheckRow[] {
  const rows: PlanCheckRow[] = [];
  // A plan with no seats yet is unfinished, not wrong.
  const seating = seats > 0 ? seatIssue(seats, expected) : null;
  if (seating) {
    rows.push({ key: seating.id, tag: 'Seats', text: `${seats.toLocaleString()} seats for ${expected!.toLocaleString()} people`, ids: [], step: 'seating' });
  }
  warnings.forEach((warning, index) => {
    rows.push({
      key: `w-${warning.kind}-${warning.ids.join('-')}-${index}`,
      tag: warning.kind === 'load' ? 'Load' : 'Clash',
      bad: true,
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
          : issue.check === 'drawings' || issue.turnAround
            ? { label: 'Turn around', run: 'fix-show' }
            : undefined,
    });
  });
  return rows;
}

export interface PlanCheck {
  /** False until the first read of the plan is in. */
  ready: boolean;
  rows: PlanCheckRow[];
  health: ShowHealth | null;
}

/** Both checks, re-read a moment after the plan settles. */
export function usePlanCheck(scene: Scene | null | undefined, warnings: SpaceWarning[], seats = 0, expected?: number, readLevels?: () => Promise<ReadonlyMap<number, number>>): PlanCheck {
  const [health, setHealth] = useState<ShowHealth | null>(null);

  useEffect(() => {
    if (!scene) {
      setHealth(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      Promise.resolve(readLevels?.())
        .then((levels) => readShowHealth(scene, levels))
        .then((h) => live && setHealth(h))
        .catch(() => live && setHealth(null));
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [scene, readLevels]);

  const rows = useMemo(() => planCheckRows(health, warnings, seats, expected), [health, warnings, seats, expected]);
  return { ready: !!health || warnings.length > 0, rows, health };
}

interface Props {
  check: PlanCheck;
  /** Select the row's objects and centre the view on it. */
  onShow: (row: PlanCheckRow) => void;
  onFix: (row: PlanCheckRow) => void;
}

export function PlanCheckList({ check, onShow, onFix }: Props) {
  const { rows, health, ready } = check;
  if (!ready) return null;
  if (!rows.length) {
    return (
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
    );
  }
  return (
    <ul className="plan-check-rows" aria-label="Plan check">
      {rows.map((row) => (
        <li key={row.key}>
          <span className={row.bad ? 'plan-check-tag is-bad' : 'plan-check-tag'}>{row.tag}</span>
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
  );
}
