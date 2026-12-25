/**
 * Seat ratings for the plan seen from the top.
 *
 * The same room, built the same way, judged by the same rules as Rate seats in
 * the 3D view (seat-sightlines.ts), so a seat cannot be red in one and green in
 * the other. Needs no WebGL. Loaded on demand: it brings the 3D code with it.
 */
import type { FloorsInfo } from '../../format/floors.js';
import type { Scene } from '../../format/scene.js';
import { buildScene, CABLE_NAME } from './Plan3DView.js';
import { floors3d } from './gear3d/floors3d.js';
import { M } from './gear3d/frame.js';
import { readRoom } from './gear3d/placement.js';
import { rateSeats, type Moved } from './seat-sightlines.js';
import type { SeatGrade } from './seat-ratings.js';

export interface PlanSeatInput {
  scene: Scene;
  /** Ceiling height in plan units, 0 when none is set. */
  ceiling: number;
  hiddenIds?: ReadonlySet<number>;
  /** Hand-set heights above each item's own floor, plan units. */
  elevations?: ReadonlyMap<number, number>;
  floors?: FloorsInfo;
}

export interface PlanSeatRating {
  id: number;
  x: number;
  y: number;
  grade: SeatGrade;
  reasons: string[];
}

export function ratePlanSeats({ scene, ceiling, hiddenIds, elevations, floors }: PlanSeatInput): PlanSeatRating[] {
  const room = readRoom(scene);
  room.items = room.items.filter((it) => !CABLE_NAME.test(it.name));
  if (!room.items.some((it) => it.kind === 'chair')) return [];
  const stacked = floors ? floors3d(floors) : undefined;
  const lifts = new Map([...(elevations ?? [])].map(([id, e]) => [id, e + (stacked?.base.get(id) ?? 0)] as const));
  const built = buildScene(room, ceiling, false, hiddenIds, stacked, 'fast', lifts);
  try {
    built.scene.updateMatrixWorld(true);
    // Stood at their hand-set heights, as the 3D view stands them.
    const moved = new Map<number, Moved>();
    for (const [id, at] of lifts) {
      const box = built.footprints.get(id);
      if (!box || built.underside.has(id)) continue;
      const dy = at * M - box.min.y;
      if (Math.abs(dy) > 1e-5) moved.set(id, { dx: 0, dz: 0, dy });
    }
    const rated = rateSeats({ room, footprints: built.footprints, pick: built.pick, moved, floors: built.walk.floors });
    return room.items.flatMap((it) => {
      const r = rated.get(it.id);
      return r ? [{ id: it.id, x: it.x, y: it.y, grade: r.grade, reasons: r.reasons }] : [];
    });
  } finally {
    built.dispose();
  }
}
