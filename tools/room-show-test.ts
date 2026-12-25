/**
 * Export to Room App: names, lasting ids and pixels, where each picture is in
 * the Room App's room, the 3D room without its screens, and the plan's side
 * file while there are unsaved moves.
 *
 *   npx tsx tools/room-show-test.ts
 */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { moveNode, renameNode } from '../src/format/edit.js';
import { companionPathFor } from '../src/format/companion.js';
import { applyChoices, buildRoomShow, isNotFinal, nameScreens, parseScreenRecord, plainScreenName, recordFor, stretchOf, withPixels, type ScreenGeometry } from '../src/format/room-show.js';
import { UNITS_PER_FOOT as F } from '../src/format/rv.js';
import {
  addLedWall,
  captureModelForUndo,
  forgetRoomShowId,
  elevationOverrides,
  keepScreenRecords,
  openPlanModel,
  overrideKeysById,
  persistSavedViews,
  placedItems,
  planScreenFacts,
  rekeyOverrides,
  resetPlanModel,
  restoreModelFromUndo,
  roomShowId,
  savePlanModel,
  setElevations,
} from '../src/main/plan-model.js';
import { copyPlanSidecars, movePlanFiles } from '../src/main/plan-files.js';
import { writeRoomShowFolder } from '../src/main/room-show-folder.js';
import { Session } from '../src/main/session.js';
import { fixturePlanBuffer } from './test-fixture.js';

// Plan3DView pulls in stylesheets, and the glTF writer reads blobs the browser's way.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions['.css'] = () => undefined;
(globalThis as unknown as { FileReader: unknown }).FileReader = class {
  result: ArrayBuffer | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then((bytes) => {
      this.result = bytes;
      this.onloadend?.();
    });
  }
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildRoomExport } = require('../src/renderer/src/room-export.js') as typeof import('../src/renderer/src/room-export.js');

let passed = 0;
const check = (name: string, ok: boolean, detail?: unknown): void => {
  assert.ok(ok, detail === undefined ? name : `${name}: ${JSON.stringify(detail)}`);
  passed++;
};
const near = (a: number, b: number, by = 0.02): boolean => Math.abs(a - b) <= by;

const dir = mkdtempSync(join(tmpdir(), 'vd-room-app-'));
async function open(walls = false): Promise<Session> {
  resetPlanModel();
  const path = join(dir, `Room ${Math.random().toString(36).slice(2)}.rv4`);
  writeFileSync(path, fixturePlanBuffer({ walls }));
  const session = new Session(path, readFileSync(path));
  await openPlanModel(path, session.loaded.document, 'imperial');
  return session;
}
const exportOf = (s: Session, stageEnd?: 'top' | 'bottom' | 'left' | 'right') =>
  buildRoomExport({ scene: s.scene, ceiling: 0, elevations: new Map(elevationOverrides(s).map((r) => [r.id, r.elevation])), stageEnd });
const wall = (s: Session, x: number, y: number, request: Parameters<typeof addLedWall>[3]): number[] => {
  s.checkpoint();
  const made = addLedWall(s, x, y, request);
  assert.ok(made.ok, made.reason);
  s.refresh();
  return made.created!;
};

function names(): void {
  check('size and bend are not part of the name', plainScreenName("SL LED Wing 13.1' W x 14.8' H Curved -68°") === 'SL LED Wing');
  check('a name that is only a size stays', plainScreenName("9' x 16'") === "9' x 16'");
  check('a diagonal stays', plainScreenName('65" Display') === '65" Display');
  const flat = (id: number, label: string, kind: ScreenGeometry['kind'] = 'led', wide = 4): ScreenGeometry => ({
    nodeIds: [id],
    label,
    kind,
    path: [
      [wide / 2, 0],
      [-wide / 2, 0],
    ],
    bottom: 1,
    height: (wide * 9) / 16,
    assumed: [],
  });
  const first = nameScreens([flat(1, 'LED Wall'), flat(2, 'LED Wall')], []);
  check('two of one name get two names and ids', first[0]!.name === 'LED Wall' && first[1]!.name === 'LED Wall 2' && first[1]!.id === 'led-wall-2', first);
  // The first is renamed on the plan, and a third arrives.
  const facts = first.map((s) => ({ nodeId: s.nodeIds[0]!, record: recordFor(s) }));
  const again = nameScreens([flat(3, 'LED Wall'), flat(1, 'Center Wall'), flat(2, 'LED Wall')], facts);
  check('a renamed screen keeps its id', again[1]!.id === 'led-wall' && again[1]!.name === 'Center Wall', again);
  check('the other keeps its name', again[2]!.id === 'led-wall-2' && again[2]!.name === 'LED Wall 2');
  check('a new one takes neither', again[0]!.id === 'led-wall-3' && again[0]!.name === 'LED Wall', again[0]);
  const twin = nameScreens([flat(1, 'LED Wall'), flat(2, 'LED Wall')], [facts[0]!, { ...facts[0]!, nodeId: 2 }]);
  check('a copy that carried an id gets its own', twin[0]!.id !== twin[1]!.id && twin[0]!.name !== twin[1]!.name, twin);

  const px = nameScreens([flat(1, 'A LED Wall'), flat(2, 'B LED Wall'), flat(3, 'Screen', 'projection')], [
    { nodeId: 1, notes: '162 × 2.3mm · 500×500 · 3888×1944 px · 2:1' },
  ]);
  check("an older wall's pixels come from its note", px[0]!.pixels.join() === '3888,1944' && px[0]!.tile?.join() === '216,216', px[0]);
  check('an unknown wall is guessed on the same panel, and says so', px[1]!.pixels.join() === '1728,1080' && px[1]!.assumed.includes('pixels'), px[1]);
  check('a 16:9 picture is 1920 x 1080', px[2]!.pixels.join() === '1920,1080' && px[2]!.pixelsFrom === 'guess');
  const typed = withPixels(px[1]!, [1680, 1050]);
  check('typed pixels are not a guess', typed.pixelsFrom === 'typed' && !typed.assumed.includes('pixels'));
  check('typed pixels are kept', recordFor(typed).pixels?.join() === '1680,1050');
  const retyped = applyChoices(px, [{ screen: 1, pixels: [3780, 1680] }])[0]!;
  check('typed pixels its tiles do not fit leave the tile size out', retyped.pixels.join() === '3780,1680' && !('tile' in retyped), retyped);
  check('typed pixels its tiles fit keep it', applyChoices(px, [{ screen: 1, pixels: [3888, 1728] }])[0]!.tile?.join() === '216,216');
  const standIn = applyChoices(px, [{ screen: 1, pixels: [3780, 1680], final: false }])[0]!;
  check('pixels can be marked as not final', isNotFinal(standIn) && buildRoomShow({ width: 20, depth: 10, model: false, screens: [standIn] }).surfaces[0]!.assumed?.join() === 'pixel size', standIn);
  const kept = nameScreens([flat(1, 'A LED Wall')], [{ nodeId: 1, record: parseScreenRecord(JSON.parse(JSON.stringify(recordFor(standIn)))) }])[0]!;
  check('and that is remembered with the plan', isNotFinal(kept) && kept.pixels.join() === '3780,1680', kept);
  const settled = applyChoices([kept], [{ screen: 1, final: true }])[0]!;
  check('until they are final', !isNotFinal(settled) && settled.pixels.join() === '3780,1680' && !recordFor(settled).notFinal, settled);
  const across = Math.hypot(kept.path[1]![0] - kept.path[0]![0], kept.path[1]![1] - kept.path[0]![1]);
  const wideAs = (ratio: number) => stretchOf({ ...kept, pixels: [Math.round((across / kept.height) * 1000 * ratio), 1000] });
  check('a wall that is not the shape of its pixels is noticed', wideAs(1) === 0 && wideAs(1.02) === 0 && wideAs(0.9) === 11 && wideAs(1.25) === -20, [wideAs(1), wideAs(0.9), wideAs(1.25)]);
  const desk = nameScreens([flat(1, '27" Monitor', 'monitor', 0.6), flat(2, 'LED Wall')], []);
  check('a desk monitor starts left out', !desk[0]!.include && desk[1]!.include);
  check('ticking one is remembered', recordFor(applyChoices(desk, [{ screen: 1, include: true }])[0]!).skip === false);
  assert.throws(() => applyChoices(desk, [{ screen: 'nope' }]), /no screen "nope"/);
  const show = buildRoomShow({ width: 20, depth: 10, model: false, screens: desk });
  check('only ticked screens are written', show.surfaces.length === 1 && !('glb' in show.room) && !('role' in show.surfaces[0]!));
}

async function placed(): Promise<void> {
  const s = await open();
  const [center, sl, sr] = wall(s, 0, 0, { panel: 'p2.3-500', columns: 16, rows: 8, name: 'Center', wings: { columns: 8, curveDeg: -60 } });
  assert.ok(setElevations(s, [center!], 3 * F, 'imperial').ok);
  // Built facing the audience at +y: the stage is at the bottom of the plan.
  const model = exportOf(s, 'bottom');
  const facts = planScreenFacts(s);
  const screens = nameScreens(model.screens, facts);
  const of = (id: number) => screens.find((x) => x.nodeIds.includes(id))!;
  check('all three walls are found', screens.length === 3, screens.map((x) => x.name));
  const c = of(center!);
  check("a house-facing wall runs from +x to -x", c.path[0]![0] > c.path.at(-1)![0] && c.role === 'audience', c.path);
  check('8 m wide, 4 m high', near(c.path[0]![0] - c.path.at(-1)![0], 8) && near(c.height, 4));
  check('a hand-set height is its bottom', near(c.bottom, 0.9144) && !c.assumed.includes('bottom'), c);
  check('no height set: the bottom is marked', near(of(sl!).bottom, 0) && of(sl!).assumed.includes('bottom'));
  check('pixels come from its panels', c.pixels.join() === '3456,1728' && c.pixelsFrom === 'panels' && c.tile?.join() === '216,216', c);
  const wing = of(sr!);
  check('a curved wall has a point at every column edge', wing.path.length === 9);
  check('stage right is house left', wing.name === 'SR LED Wing' && wing.path[0]![0] > 0 && of(sl!).path[0]![0] < 0, wing);
  check('the wings stand in front of the center, toward the house', wing.path.every(([, z]) => z < c.path[0]![1]), wing.path);

  // The same plan looked at from the other end.
  const over = exportOf(s, 'top').screens.find((x) => x.nodeIds.includes(center!))!;
  check('turned round, everything is at the mirrored spot of a half turn', near(over.path[0]![0], -c.path[0]![0]) && near(over.path[0]![1], -c.path[0]![1]), over.path);
  const side = exportOf(s, 'left');
  check('a sideways stage swaps width and depth', near(side.width, model.depth) && near(side.depth, model.width));

  // The 3D room.
  const glb = new Uint8Array(await model.toGlb(screens));
  const head = new DataView(glb.buffer);
  const json = JSON.parse(Buffer.from(glb.subarray(20, 20 + head.getUint32(12, true))).toString('utf8')) as {
    materials: Array<{ name?: string }>;
    nodes: Array<{ name?: string }>;
    images?: unknown[];
    meshes: Array<{ primitives: Array<{ indices?: number; attributes: Record<string, number> }> }>;
  };
  const made = json.materials.map((m) => m.name ?? '');
  check('the pictures are left out of the 3D room', !made.some((m) => /^(led|satin):/.test(m)), made);
  check('their truss towers stay', made.some((m) => m.startsWith('metal:')) && json.nodes.some((n) => n.name?.startsWith('Center')), made);
  check('no textures', !json.images);
  const parts = json.meshes.flatMap((m) => m.primitives);
  check('every part is indexed triangles', parts.length > 0 && parts.every((p) => p.indices != null && !('TEXCOORD_0' in p.attributes)));
  const guessed = buildRoomShow({ width: 1, depth: 1, model: false, screens: [{ ...of(sl!), assumed: ['tilt', 'bottom', 'pixels'] }] });
  check('guesses are in plain words', guessed.surfaces[0]!.assumed?.join() === 'pixel size,height off the floor,tilt', guessed.surfaces[0]);
  const all = await model.toGlb([]);
  check('a screen left out of the export stays in the room as a model', all.byteLength > glb.byteLength);

  // Saved with the plan, and still the same screens after a move and a rename.
  await keepScreenRecords(s, screens.map((x) => ({ nodeIds: x.nodeIds, record: recordFor(x) })), 'imperial');
  const before = overrideKeysById(s)!;
  assert.ok(moveNode(s.loaded.document, s.index.byId.get(center!)!, 5 * F, 0).ok);
  s.refresh();
  rekeyOverrides(s, before);
  const moved = nameScreens(exportOf(s, 'bottom').screens, planScreenFacts(s)).find((x) => x.nodeIds.includes(center!))!;
  check('a moved wall keeps its id and panels', moved.id === c.id && moved.pixelsFrom === 'panels', moved);

  const folder = join(dir, 'Show Room App');
  const show = buildRoomShow({ show: 'Test', width: model.width, depth: model.depth, model: true, screens });
  const files = await writeRoomShowFolder(folder, show, glb);
  check('the folder holds both files', files.length === 2 && existsSync(join(folder, 'room.glb')));
  await writeRoomShowFolder(folder, show, null);
  const other = join(dir, 'other');
  await writeRoomShowFolder(other, show, null);
  writeFileSync(join(other, 'show.json'), '{"format":"something-else"}');
  await assert.rejects(writeRoomShowFolder(other, show, null), /another app/);
}

/** Older plans draw a curved wall as loose columns: one screen, one path. */
async function columns(): Promise<void> {
  const s = await open();
  const ids: number[] = [];
  const r = 14 * F;
  for (let i = 0; i < 6; i++) {
    const a = ((i - 2.5) * 6.7 * Math.PI) / 180;
    // A bend that wraps toward the audience at +y.
    ids.push(...wall(s, r * Math.sin(a), r - r * Math.cos(a), { panel: 'p2.3-500', columns: 1, rows: 8, name: 'LED Wing', rotationDeg: (-a * 180) / Math.PI }));
  }
  const model = exportOf(s, 'bottom');
  check('loose columns are one screen', model.screens.length === 1 && model.screens[0]!.nodeIds.length === 6, model.screens);
  const { path } = model.screens[0]!;
  check("walked the viewer's way, with a point at each joint", path.length === 7 && path[0]![0] > path[6]![0], path);
  check('and it bends toward the house', path[0]![1] < path[3]![1] && path[6]![1] < path[3]![1], path);
  const [one] = nameScreens(model.screens, planScreenFacts(s));
  check('its pixels are all the columns together', one!.pixels.join() === '1296,1728', one);
  const whole = planScreenFacts(s).map((f) => ({ nodeId: f.nodeId, notes: '1296×1728 px · 500×500 · one piece per column' }));
  const [noted] = nameScreens(model.screens, whole);
  check('pixels noted for the whole wall on every column count once', noted!.pixels.join() === '1296,1728', noted);
}

/** A side file written between saves must match the plan that is on disk. */
async function sidecar(): Promise<void> {
  const s = await open();
  const [id] = wall(s, 0, 0, { panel: 'p2.3-500', columns: 4, rows: 4, name: 'Wall' });
  assert.ok(setElevations(s, [id!], 3 * F, 'imperial').ok);
  const body = s.body();
  writeFileSync(s.path, body);
  s.markSaved(body);
  await savePlanModel(s.path, body);
  check('the plan is saved', !s.dirty);
  const onDisk = () => (JSON.parse(readFileSync(companionPathFor(s.path), 'utf8')) as { overrides: Array<{ key: string; elevation?: number }> }).overrides;
  const key = placedItems(s.loaded.document).find((i) => i.nodeId === id)!.key;
  const before = overrideKeysById(s)!;
  s.checkpoint();
  assert.ok(moveNode(s.loaded.document, s.index.byId.get(id!)!, 9 * F, 0).ok);
  s.refresh();
  rekeyOverrides(s, before);
  check('the move is unsaved', s.dirty);
  await persistSavedViews(s);
  check('a height still matches the saved plan', onDisk().some((o) => o.key === key && o.elevation === 3 * F), onDisk());
  check('and the open plan has it at the new spot', elevationOverrides(s)[0]?.elevation === 3 * F);
}

/** The show and its screens stay the same ones to the Room App. */
async function lasting(): Promise<void> {
  const s = await open();
  s.sideState = {
    capture: () => captureModelForUndo(),
    restore: (saved) => void restoreModelFromUndo(saved as ReturnType<typeof captureModelForUndo>, s.loaded.document),
  };
  const edit = (change: () => { ok: boolean }): void => {
    const before = overrideKeysById(s);
    s.checkpoint();
    assert.ok(change().ok);
    s.refresh();
    if (before) rekeyOverrides(s, before);
  };
  const save = async (path = s.path): Promise<void> => {
    const body = s.body();
    writeFileSync(path, body);
    s.path = path;
    s.markSaved(body);
    await savePlanModel(path, body);
  };
  const facts = () => planScreenFacts(s).find((f) => f.nodeId === id)?.record;
  const [id] = wall(s, 0, 0, { panel: 'p2.3-500', columns: 4, rows: 4, name: 'Wall' });
  await save();
  edit(() => renameNode(s.loaded.document, s.index.byId.get(id!)!, 'Main LED Wall'));
  edit(() => moveNode(s.loaded.document, s.index.byId.get(id!)!, 9 * F, 0));
  const named = nameScreens(exportOf(s, 'bottom').screens, planScreenFacts(s));
  const showId = await roomShowId(s, 'imperial');
  await keepScreenRecords(s, named.map((x) => ({ nodeIds: x.nodeIds, record: recordFor(x) })), 'imperial');
  const screenId = named[0]!.id;
  check('the show id is a uuid', /^[0-9a-f-]{36}$/.test(showId));
  check('and is not made twice', (await roomShowId(s, 'imperial')) === showId);
  const onDisk = (path = s.path) => (JSON.parse(readFileSync(companionPathFor(path), 'utf8')) as { showId?: string }).showId;
  check('it is beside the plan at once, unsaved moves or not', s.dirty && onDisk() === showId);

  s.undo();
  s.undo();
  check('undoing past the export keeps both ids', (await roomShowId(s, 'imperial')) === showId && facts()?.id === screenId, facts());
  s.redo();
  s.redo();
  check('and so does redo', (await roomShowId(s, 'imperial')) === showId && facts()?.id === screenId, facts());
  edit(() => renameNode(s.loaded.document, s.index.byId.get(id!)!, 'Stage LED Wall'));
  const again = nameScreens(exportOf(s, 'bottom').screens, planScreenFacts(s))[0]!;
  check('a renamed screen has a new name and its old id', again.name === 'Stage LED Wall' && again.id === screenId, again);

  await save();
  const moved = join(dir, 'Renamed.rv4');
  await movePlanFiles(s.path, moved);
  await openPlanModel(moved, s.loaded.document, 'imperial');
  check('a renamed plan is the same show', (await roomShowId(s, 'imperial')) === showId);
  const copy = join(dir, 'Copy.rv4');
  writeFileSync(copy, readFileSync(moved));
  await copyPlanSidecars(moved, copy);
  check('a duplicate is another show, with its screens as they were', onDisk(copy) === undefined && readFileSync(companionPathFor(copy), 'utf8').includes(screenId));
  forgetRoomShowId();
  check('so is a plan saved as a copy', (await roomShowId(s, 'imperial')) !== showId);
}

async function main(): Promise<void> {
  names();
  await placed();
  await columns();
  await sidecar();
  await lasting();
  console.log(`room-show: ${passed} checks passed`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
