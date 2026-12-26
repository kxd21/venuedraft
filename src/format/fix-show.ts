/**
 * "Fix this show": repairs found in old Room Viewer plans that are worth
 * writing into the plan (Prince, Dec 10); main/fix-plan.ts makes them. Everything the 3D
 * view can read correctly as drawn (loose drape, lights over truss, lifts,
 * stage decks, speaker names) is handled when the plan is shown, not here.
 *
 * That leaves, besides steps facing away from the stage (show-health), two repairs: the same item drawn twice on the same spot, which
 * double-counts gear and seats (the later copy is removed), and consoles,
 * chairs and lecterns placed from drawings that were upside down in the
 * library up to 1.4.10 (the drawing is turned round; the item's turn stays).
 */
import { isDrawnBackwards } from './drawn-front.js';
import type { Scene } from './scene.js';

export interface ShowFix {
  /** Node to delete. */
  id: number;
  /** What it duplicates. */
  keeps: number;
  name: string;
}

/**
 * Items drawn twice: the same name, the same outline to within half an inch.
 * `levels` is how high each item stands (its floor and its own height): a chair
 * right above another floor's chair, or a speaker stacked on its twin, is not a
 * second drawing of it.
 */
export function findDuplicateItems(scene: Scene, levels?: ReadonlyMap<number, number>): ShowFix[] {
  const boxes = new Map<number, { name: string; x0: number; y0: number; x1: number; y1: number }>();
  for (const prim of scene.primitives) {
    if (!prim.owner || prim.layer === 'annotation' || prim.layer === 'region') continue;
    if (prim.type === 'text' || prim.type === 'dimension') continue;
    const id = prim.selectId || prim.nodeId;
    if (!id) continue;
    const b = boxes.get(id) ?? { name: prim.owner, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const pts = prim.pts ?? [];
    for (let i = 0; i + 1 < pts.length; i += 2) {
      b.x0 = Math.min(b.x0, pts[i]!);
      b.x1 = Math.max(b.x1, pts[i]!);
      b.y0 = Math.min(b.y0, pts[i + 1]!);
      b.y1 = Math.max(b.y1, pts[i + 1]!);
    }
    boxes.set(id, b);
  }
  const TOL = 5; // tenths of an inch
  const seen = new Map<string, Array<{ id: number; x0: number; y0: number; x1: number; y1: number }>>();
  const fixes: ShowFix[] = [];
  for (const [id, b] of [...boxes.entries()].sort((p, q) => p[0] - q[0])) {
    if (!Number.isFinite(b.x0) || b.x1 - b.x0 + (b.y1 - b.y0) < 1) continue;
    const key = `${b.name.trim().toLowerCase()}|${Math.round(b.x0 / 60)}|${Math.round(b.y0 / 60)}|${Math.round(levels?.get(id) ?? 0)}`;
    const list = seen.get(key) ?? [];
    const twin = list.find((o) => Math.abs(o.x0 - b.x0) <= TOL && Math.abs(o.y0 - b.y0) <= TOL && Math.abs(o.x1 - b.x1) <= TOL && Math.abs(o.y1 - b.y1) <= TOL);
    if (twin) fixes.push({ id, keeps: twin.id, name: b.name.trim() });
    else list.push({ id, ...b });
    seen.set(key, list);
  }
  return fixes;
}

/** Items whose drawing faces the opposite way to their turn (drawn-front.ts). */
export function findBackwardDrawings(scene: Scene): Array<{ id: number; name: string }> {
  const items = new Map<number, { name: string; paths: number[][] }>();
  for (const prim of scene.primitives) {
    if (!prim.owner || prim.type === 'text' || prim.type === 'dimension' || !prim.pts) continue;
    const id = prim.selectId || prim.nodeId;
    if (!id) continue;
    // Take the item's turn off, so every drawing is read as the library drew it.
    const turn = scene.turns?.[id];
    if (turn == null) continue;
    const c = Math.cos(-turn);
    const s = Math.sin(-turn);
    const path: number[] = [];
    for (let i = 0; i + 1 < prim.pts.length; i += 2) {
      const x = prim.pts[i]!;
      const y = prim.pts[i + 1]!;
      path.push(x * c - y * s, x * s + y * c);
    }
    const item = items.get(id);
    if (item) item.paths.push(path);
    else items.set(id, { name: prim.owner.trim(), paths: [path] });
  }
  return [...items].filter(([, it]) => isDrawnBackwards(it.name, it.paths)).map(([id, it]) => ({ id, name: it.name }));
}
