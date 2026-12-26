/**
 * "Fix this show": the repairs VenueDraft can make by itself, applied to the
 * open plan. One place for the button, the Fix on a single row of the Check
 * list, and the assistant's fix_show, so they never disagree about what was
 * fixed. The caller makes it one undo step (applyEdit).
 */
import { deleteNode, indexDocument, moveNode, nodeCentre, rotateNode, turnDrawingRound } from '../format/edit.js';
import { findBackwardDrawings, findDuplicateItems } from '../format/fix-show.js';
import type { RVDocument } from '../format/rv.js';
import { buildScene, type Scene } from '../format/scene.js';
import { readRoom } from '../renderer/src/gear3d/placement.js';
import { showHealth } from '../renderer/src/gear3d/show-health.js';

export interface ShowFixes {
  /** Drawn a second time on the same spot: the later copy goes. */
  removed: Array<{ id: number; keeps: number; name: string }>;
  /** The library drawing was upside down: turned, the item's own turn stays. */
  turnedRound: Array<{ id: number; name: string }>;
  /** Steps climbing away from the stage: turned half round where they stand. */
  stepsTurned: Array<{ id: number; name: string }>;
}

/** What Fix this show would do to this plan. */
export function findShowFixes(scene: Scene, levels?: ReadonlyMap<number, number>): ShowFixes {
  const removed = findDuplicateItems(scene, levels);
  const gone = new Set(removed.map((f) => f.id));
  const turnedRound = findBackwardDrawings(scene).filter((b) => !gone.has(b.id));
  const stepsTurned = showHealth(readRoom(scene), [], [], levels)
    .issues.filter((issue) => issue.turnAround && !gone.has(issue.ids[0]!))
    .map((issue) => ({ id: issue.ids[0]!, name: issue.name }));
  return { removed, turnedRound, stepsTurned };
}

/** Turns steps half round on their own spot; false when the plan would not hold it. */
function turnSteps(doc: RVDocument, id: number): boolean {
  const node = indexDocument(doc).byId.get(id);
  if (!node) return false;
  const before = nodeCentre(node);
  if (!rotateNode(doc, node, Math.PI).ok) return false;
  // A drawing kept off its insertion point swings to the other side of it.
  const after = nodeCentre(node);
  if (before && after && Math.hypot(before.x - after.x, before.y - after.y) > 1) {
    return moveNode(doc, node, before.x - after.x, before.y - after.y).ok;
  }
  return true;
}

/**
 * Makes the repairs (only on `only`, when given) and says which were made.
 * Steps are read again afterwards: any that still do not meet the stage are
 * turned back and left for a person.
 */
export function applyShowFixes(doc: RVDocument, scene: Scene, only?: readonly number[], levels?: ReadonlyMap<number, number>): ShowFixes {
  const wanted = only ? new Set(only) : null;
  const pick = <T extends { id: number }>(list: T[]) => (wanted ? list.filter((f) => wanted.has(f.id)) : list);
  const found = findShowFixes(scene, levels);
  const done: ShowFixes = { removed: [], turnedRound: [], stepsTurned: [] };

  for (const fix of pick(found.turnedRound)) {
    const node = indexDocument(doc).byId.get(fix.id);
    if (node && turnDrawingRound(doc, node).ok) done.turnedRound.push(fix);
  }
  const turned = pick(found.stepsTurned).filter((fix) => turnSteps(doc, fix.id));
  if (turned.length) {
    const left = new Set(showHealth(readRoom(buildScene(doc)), [], [], levels).issues.filter((i) => i.check === 'steps').flatMap((i) => i.ids));
    for (const fix of turned) {
      if (left.has(fix.id)) turnSteps(doc, fix.id);
      else done.stepsTurned.push(fix);
    }
  }
  for (const fix of pick(found.removed)) {
    const index = indexDocument(doc);
    const node = index.byId.get(fix.id);
    if (node && deleteNode(doc, index, node).ok) done.removed.push(fix);
  }
  return done;
}

export const fixCount = (fixes: ShowFixes): number => fixes.removed.length + fixes.turnedRound.length + fixes.stepsTurned.length;

/** One plain line per repair. */
export function describeFixes(fixes: ShowFixes): string[] {
  return [
    ...fixes.removed.map((f) => `Removed a second “${f.name}” drawn on top of another`),
    ...fixes.turnedRound.map((f) => `Turned the “${f.name}” drawing the right way round`),
    ...fixes.stepsTurned.map((f) => `Turned “${f.name}” to climb to the stage`),
  ];
}

/** How many things Check would still list for this drawing. */
export function leftToCheck(scene: Scene, levels?: ReadonlyMap<number, number>): number {
  return showHealth(readRoom(scene), findDuplicateItems(scene, levels), findBackwardDrawings(scene), levels).issues.length;
}
