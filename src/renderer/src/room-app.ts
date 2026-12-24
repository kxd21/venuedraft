/**
 * One export to the Room App, from the open plan to what gets written. The
 * dialog and an AI assistant both go through here, so they export the same.
 *
 * room-export.ts brings in the 3D engine, so it is loaded only when used.
 */
import type { FloorsInfo } from '../../format/floors.js';
import { buildRoomShow, nameScreens, recordFor, type RoomScreen, type RoomShow, type ScreenRecord, type StageEnd } from '../../format/room-show.js';
import type { Scene } from '../../format/scene.js';
import type { RoomExportModel } from './room-export.js';

const api = window.groundplan;

export interface RoomAppPlan {
  scene: Scene;
  /** Plan units, 0 when none is set. */
  ceiling: number;
  hiddenIds?: ReadonlySet<number>;
  floors?: FloorsInfo;
}

export interface RoomAppDraft {
  model: RoomExportModel;
  show?: string;
  venue?: string;
  screens: RoomScreen[];
  /** This plan went to the Room App before, so somebody has seen its pixels. */
  seen: boolean;
}

export interface RoomAppPayload {
  show: RoomShow;
  glb: Uint8Array | null;
  records: Array<{ nodeIds: number[]; record: ScreenRecord }>;
}

/** Reads the plan and stands the room up. Call `model.dispose()` when done with it. */
export async function draftRoomApp(plan: RoomAppPlan, stageEnd?: StageEnd): Promise<RoomAppDraft> {
  // Heights and aims are read fresh: the window only keeps them while 3D is open.
  const [{ buildRoomExport }, info, heights, aims, rises] = await Promise.all([
    import('./room-export.js'),
    api.roomShowInfo(),
    api.elevationOverrides(),
    api.aims(),
    api.cableRises(),
  ]);
  const model = buildRoomExport({
    ...plan,
    elevations: new Map(heights.map((row) => [row.id, row.elevation])),
    aims: new Map(aims.map((row) => [row.id, row])),
    cableRises: new Map(rises.map((row) => [row.id, row.z])),
    stageEnd,
  });
  return { model, show: info.show, venue: info.venue, screens: nameScreens(model.screens, info.screens), seen: info.screens.some((s) => s.record?.id) };
}

/**
 * One click from plan to Room App, with the screens as they were last picked.
 * False when there is something to look at first, so nothing was sent: the
 * plan has no screens, or its pixel sizes were never looked at.
 */
export async function openPlanInRoomApp(plan: RoomAppPlan): Promise<boolean> {
  const draft = await draftRoomApp(plan);
  try {
    if (!draft.seen || !draft.screens.some((s) => s.include)) return false;
    const reply = await api.saveRoomShow({ ...(await finishRoomApp(draft, draft.screens, true)), open: true });
    if (!reply.ok) throw new Error(reply.reason ?? 'The Room App did not open');
    return true;
  } finally {
    draft.model.dispose();
  }
}

/** The files, and what the plan should remember about its screens. */
export async function finishRoomApp(draft: RoomAppDraft, screens: RoomScreen[], room3d: boolean): Promise<RoomAppPayload> {
  const { model, show, venue } = draft;
  return {
    show: buildRoomShow({ show, venue, width: model.width, depth: model.depth, model: room3d, screens }),
    glb: room3d ? new Uint8Array(await model.toGlb(screens.filter((s) => s.include))) : null,
    records: screens.map((s) => ({ nodeIds: s.nodeIds, record: recordFor(s) })),
  };
}
