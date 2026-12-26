/**
 * The 3D half of the Room App export: where each screen's picture is, and the
 * rest of the room as a glTF file (room.glb).
 *
 * Both come from the same scene the 3D view draws, so what the Room App gets
 * is what is on screen in VenueDraft: heights set by hand, drape, truss
 * towers, floors and cables included. Nothing here needs WebGL, so an AI
 * assistant can export without opening the 3D view.
 *
 * The 3D world is turned in quarter turns so the stage is at +z, and moved so
 * 0,0,0 is on the floor in the middle of the room (format/room-show.ts).
 */
import * as THREE from 'three';

import type { FloorsInfo } from '../../format/floors.js';
import type { ScreenGeometry, StageEnd } from '../../format/room-show.js';
import type { Scene } from '../../format/scene.js';
import { addCables, buildScene, CABLE_NAME, type Built } from './Plan3DView.js';
import { floors3d } from './gear3d/floors3d.js';
import { dirToWorld, M, worldX, worldZ, yawFacing } from './gear3d/frame.js';
import { ledColumnChains, readRoom, type Item3D, type Room3D } from './gear3d/placement.js';
import { ledFaceLine } from './gear3d/recipes.js';

export interface RoomExportInput {
  scene: Scene;
  /** Ceiling height in plan units, 0 when none is set. */
  ceiling: number;
  hiddenIds?: ReadonlySet<number>;
  /** Hand-set heights above each item's own floor, plan units. */
  elevations: ReadonlyMap<number, number>;
  floors?: FloorsInfo;
  aims?: ReadonlyMap<number, { x: number; y: number; z: number }>;
  cableRises?: ReadonlyMap<number, readonly number[]>;
  /** Which side of the plan the stage is at; worked out from the plan when left out. */
  stageEnd?: StageEnd;
}

export interface RoomExportModel {
  screens: ScreenGeometry[];
  /** The side used, asked for or worked out. */
  stageEnd: StageEnd;
  /** Room size in meters: house left to right, and front to back. */
  width: number;
  depth: number;
  /** The room without these screens, as a binary glTF file. */
  toGlb: (leaveOut: readonly ScreenGeometry[]) => Promise<ArrayBuffer>;
  dispose: () => void;
}

/** Turn about +y that brings each side of the plan to +z (upstage). */
const TURN: Record<StageEnd, number> = { bottom: 0, top: Math.PI, right: -Math.PI / 2, left: Math.PI / 2 };

type Side = [number, number];
const turned = ([x, z]: Side, angle: number): Side => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c + z * s, -x * s + z * c];
};

const SCREEN_KINDS = new Set(['led-wall', 'screen', 'flat-panel', 'confidence-monitor', 'desk-monitor']);

/** The picture and its housing, by kind of screen: the Room App draws these itself. */
const SCREEN_PARTS: Record<string, RegExp> = {
  'led-wall': /^(led:|satin:black$|matte:#0b0b0b$)/,
  screen: /^(screen:|matte:black$)/,
  'flat-panel': /^(screen:|satin:black$)/,
  'confidence-monitor': /^(screen:|satin:black$)/,
  'desk-monitor': /^(screen:|satin:black$)/,
};

/** Which side of the plan a world direction points at. */
function sideOf([x, z]: Side): StageEnd | null {
  if (Math.hypot(x, z) < 1e-6) return null;
  if (Math.abs(z) >= Math.abs(x)) return z > 0 ? 'bottom' : 'top';
  return x > 0 ? 'right' : 'left';
}

/** The side the stage is at: from the seats to the stage, else behind the screens. */
function findStageEnd(room: Room3D, screens: Item3D[]): StageEnd {
  if (room.stage) {
    const from = room.audience ?? [(room.minX + room.maxX) / 2, (room.minY + room.maxY) / 2];
    const side = sideOf(dirToWorld(room.stage[0] - from[0], room.stage[1] - from[1]));
    if (side) return side;
  }
  let x = 0;
  let y = 0;
  for (const it of screens) {
    if (it.kind === 'confidence-monitor') continue;
    x -= Math.cos(it.facing) * it.w;
    y -= Math.sin(it.facing) * it.w;
  }
  return sideOf(dirToWorld(x, y)) ?? 'bottom';
}

/** The room's own size: its walls, not gear drawn outside them. World meters. */
function roomRect(room: Room3D): { minX: number; maxX: number; minZ: number; maxZ: number } {
  const xs = room.walls.flatMap((w) => [w.x0, w.x1]);
  const ys = room.walls.flatMap((w) => [w.y0, w.y1]);
  const walled = xs.length >= 6 && Math.max(...xs) - Math.min(...xs) > 1 / M && Math.max(...ys) - Math.min(...ys) > 1 / M;
  const [minX, maxX, minY, maxY] = walled
    ? [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    : [room.minX, room.maxX, room.minY, room.maxY];
  return { minX: worldX(minX), maxX: worldX(maxX), minZ: worldZ(maxY), maxZ: worldZ(minY) };
}

interface Face {
  line: Side[];
  bottom: number;
  height: number;
  tilt: number;
}

/** A flat picture read off the model itself: its lower edge, height and lean. */
function pictureOf(built: Built, id: number): Face | null {
  for (const mesh of built.items.children) {
    if (!(mesh instanceof THREE.InstancedMesh) || !(mesh.material as THREE.Material).name.startsWith('screen:')) continue;
    const index = (mesh.userData.ids as number[] | undefined)?.indexOf(id) ?? -1;
    if (index < 0) continue;
    const at = mesh.geometry.getAttribute('position');
    const box = new THREE.Box3().setFromBufferAttribute(at as THREE.BufferAttribute);
    // The face plate is a few millimeters thick: its front is the most forward
    // point at each edge.
    const frontAt = (y: number): number => {
      let z = -Infinity;
      for (let i = 0; i < at.count; i++) if (Math.abs(at.getY(i) - y) < 0.006) z = Math.max(z, at.getZ(i));
      return z;
    };
    const low = frontAt(box.min.y);
    const high = frontAt(box.max.y);
    const rise = box.max.y - box.min.y;
    const back = low - high;
    const place = new THREE.Matrix4();
    mesh.getMatrixAt(index, place);
    const line = [box.min.x, box.max.x].map((x): Side => {
      const p = new THREE.Vector3(x, 0, low).applyMatrix4(place);
      return [p.x, p.z];
    });
    const tilt = Math.abs(back) < 0.01 ? 0 : (Math.atan2(back, rise) * 180) / Math.PI;
    return { line, bottom: box.min.y + place.elements[13]!, height: Math.hypot(rise, back), tilt };
  }
  return null;
}

/** An LED wall's picture line in the world, viewer's left to right. */
function ledLine(it: Item3D): { line: Side[]; height: number; named: boolean } {
  const face = ledFaceLine(it.w * M, it.d * M, it.name);
  const yaw = yawFacing(it.facing);
  const line = face.line.map((p): Side => {
    const [x, z] = turned(p, yaw);
    return [x + worldX(it.x), z + worldZ(it.y)];
  });
  return { ...face, line };
}

const middle = (a: Side, b: Side): Side => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** One path along columns that stand side by side: their outer ends, and the joints between. */
function chainLine(pieces: Item3D[]): Side[] {
  const ends = pieces.map((it) => ledLine(it).line);
  const first = ends[0]!;
  const last = ends[ends.length - 1]!;
  // Walk it the way its viewer reads it.
  const across: Side = [first[1]![0] - first[0]![0], first[1]![1] - first[0]![1]];
  const along: Side = [last[0]![0] - first[0]![0], last[0]![1] - first[0]![1]];
  if (across[0] * along[0] + across[1] * along[1] < 0) ends.reverse();
  return [ends[0]![0]!, ...ends.slice(1).map((e, i) => middle(ends[i]![1]!, e[0]!)), ends[ends.length - 1]![1]!];
}

/** "9' x 12'" in a screen's name: both its sizes are known. */
const TWO_SIZES = /\d\s*(?:['’"”]|ft|feet|in|m)?\s*w?\s*[x×]\s*\d/i;

export function buildRoomExport(input: RoomExportInput): RoomExportModel {
  const { scene, ceiling, hiddenIds, elevations, aims } = input;
  const room = readRoom(scene);
  room.items = room.items.filter((it) => !CABLE_NAME.test(it.name));
  for (const it of room.items) {
    const aim = aims?.get(it.id);
    if (aim && Math.hypot(aim.x - it.x, aim.y - it.y) > 1) it.facing = Math.atan2(aim.y - it.y, aim.x - it.x);
  }
  const floors = input.floors ? floors3d(input.floors) : undefined;
  const lifts = new Map([...elevations].map(([id, e]) => [id, e + (floors?.base.get(id) ?? 0)] as const));
  const built = buildScene(room, ceiling, false, hiddenIds, floors, 'fast', lifts);
  addCables(built, scene, input.cableRises, hiddenIds);

  /** How far a hand-set height moves an item from where the room stood it (plan3d-edit's rule). */
  const liftBy = (id: number): number => {
    const want = lifts.get(id);
    const box = built.footprints.get(id);
    return want == null || !box || built.underside.has(id) ? 0 : want * M - box.min.y;
  };

  /** Is a display's picture exactly at the height somebody set, not above it on a stand? */
  const atSetHeight = (id: number): boolean => {
    const set = lifts.get(id);
    const at = built.underside.get(id);
    return set != null && at != null && Math.abs(set * M - at) < 0.01;
  };

  // Where the room stood each item: on the floor, or on the deck under it.
  const stood = new Map<number, number>();
  for (const mesh of built.items.children) {
    if (!(mesh instanceof THREE.InstancedMesh)) continue;
    const place = new THREE.Matrix4();
    (mesh.userData.ids as number[]).forEach((id, i) => {
      mesh.getMatrixAt(i, place);
      stood.set(id, place.elements[13]!);
    });
  }

  const found = room.items.filter((it) => SCREEN_KINDS.has(it.kind) && built.footprints.has(it.id));
  const stageEnd = input.stageEnd ?? findStageEnd(room, found);
  const angle = TURN[stageEnd];
  const rect = roomRect(room);
  const center = turned([(rect.minX + rect.maxX) / 2, (rect.minZ + rect.maxZ) / 2], angle);
  const toRoom = (p: Side): Side => {
    const [x, z] = turned(p, angle);
    return [x - center[0], z - center[1]];
  };
  const sideways = stageEnd === 'left' || stageEnd === 'right';
  const across = rect.maxX - rect.minX;
  const down = rect.maxZ - rect.minZ;

  const kindOf = new Map(found.map((it) => [it.id, it.kind] as const));
  const screens: ScreenGeometry[] = [];
  /** Does a picture face the house (away from the stage)? */
  const facesHouse = (path: Side[]): boolean => {
    const a = path[0]!;
    const b = path[path.length - 1]!;
    return b[0] - a[0] < -0.3 * Math.hypot(b[0] - a[0], b[1] - a[1]);
  };

  const chains = ledColumnChains(found);
  const inChain = new Set(chains.flat().map((it) => it.id));
  const walls = [...chains, ...found.filter((it) => it.kind === 'led-wall' && !inChain.has(it.id)).map((it) => [it])];
  for (const pieces of walls) {
    const lead = pieces[0]!;
    const { height, named } = ledLine(lead);
    const path = (pieces.length > 1 ? chainLine(pieces) : ledLine(lead).line).map(toRoom);
    const bottom = Math.min(...pieces.map((it) => (lifts.has(it.id) ? lifts.get(it.id)! * M : (stood.get(it.id) ?? 0))));
    screens.push({
      nodeIds: pieces.map((it) => it.id),
      label: lead.called ?? lead.name,
      kind: 'led',
      ...(facesHouse(path) ? { role: 'audience' as const } : {}),
      path,
      bottom,
      height,
      assumed: [...(pieces.every((it) => lifts.has(it.id)) ? [] : (['bottom'] as const)), ...(named ? [] : (['height'] as const))],
    });
  }
  for (const it of found) {
    if (it.kind === 'led-wall') continue;
    const face = pictureOf(built, it.id);
    if (!face) continue;
    const path = face.line.map(toRoom);
    const presenter = it.kind === 'confidence-monitor';
    const projection = it.kind === 'screen';
    screens.push({
      nodeIds: [it.id],
      label: it.called ?? it.name,
      kind: projection ? 'projection' : 'monitor',
      ...(presenter ? { role: 'presenter' as const } : projection && facesHouse(path) ? { role: 'audience' as const } : {}),
      path,
      bottom: face.bottom + liftBy(it.id),
      height: face.height,
      ...(face.tilt ? { tilt: face.tilt } : {}),
      // With no height set, a stand is drawn at its usual height, so where the picture sits is a guess.
      assumed: [
        ...(atSetHeight(it.id) ? [] : (['bottom'] as const)),
        ...(projection && !TWO_SIZES.test(it.name) ? (['height'] as const) : []),
        ...(face.tilt ? (['tilt'] as const) : []),
      ],
    });
  }
  // House left to right, then front to back: the order somebody would call them in.
  const mid = (s: ScreenGeometry): Side => middle(s.path[0]!, s.path[s.path.length - 1]!);
  const rank = { led: 0, projection: 1, monitor: 2 };
  screens.sort((a, b) => rank[a.kind] - rank[b.kind] || mid(b)[0] - mid(a)[0] || mid(b)[1] - mid(a)[1]);

  const toGlb = async (leaveOut: readonly ScreenGeometry[]): Promise<ArrayBuffer> => {
    const out = new Set(leaveOut.flatMap((s) => s.nodeIds));
    // The Room App reads indexed triangles in one color, no textures. Pieces
    // that share a shape still share it in the file.
    const { mergeVertices } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
    const shapes = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    const shapeOf = (source: THREE.BufferGeometry): THREE.BufferGeometry => {
      let shape = shapes.get(source);
      if (!shape) {
        shape = source.clone();
        shape.deleteAttribute('uv');
        if (!shape.index) shape = mergeVertices(shape, 1e-5);
        shapes.set(source, shape);
      }
      return shape;
    };
    const root = new THREE.Group();
    root.name = 'room';
    root.rotation.y = angle;
    root.position.set(-center[0], 0, -center[1]);
    const nodes = new Map<number, THREE.Group>();
    const drapeNames = new Map(room.drapes.flatMap((run) => run.sectionIds.map((id, i) => [id, run.sectionNames[i] ?? ''] as const)));
    const nodeOf = (id: number): THREE.Group => {
      let node = nodes.get(id);
      if (!node) {
        node = new THREE.Group();
        node.name = built.names.get(id) || drapeNames.get(id) || 'Item';
        nodes.set(id, node);
        root.add(node);
      }
      return node;
    };
    const cutOut = leaveOut
      .filter((s) => s.kind === 'projection')
      .flatMap((s) => s.nodeIds)
      .map((id) => found.find((it) => it.id === id)!)
      .map((it) => ({ x: worldX(it.x), z: worldZ(it.y) }));
    const add = (source: THREE.Mesh, matrix: THREE.Matrix4, id: number | undefined): void => {
      const material = source.material as THREE.Material | THREE.Material[];
      const name = Array.isArray(material) ? '' : material.name;
      if (id != null && out.has(id) && SCREEN_PARTS[kindOf.get(id) ?? '']?.test(name)) return;
      const mesh = new THREE.Mesh(shapeOf(source.geometry), material);
      matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      if (id != null) mesh.position.y += liftBy(id);
      mesh.name = source.name;
      (id == null ? root : nodeOf(id)).add(mesh);
    };
    built.scene.updateMatrixWorld(true);
    built.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.visible) return;
      const material = o.material as THREE.Material | THREE.Material[];
      // The ground only catches shadows, and cable strokes are drawn in screen pixels.
      if (!Array.isArray(material) && (material instanceof THREE.ShadowMaterial || material instanceof THREE.ShaderMaterial)) return;
      // A picture set into drape stands in for its screen: gone with it, frame and all.
      const cut = o.userData.cutScreen as { x: number; z: number } | undefined;
      if (cut && cutOut.some((s) => Math.hypot(s.x - cut.x, s.z - cut.z) < 0.95)) return;
      const ids = o.userData.ids as number[] | undefined;
      if (o instanceof THREE.InstancedMesh) {
        const at = new THREE.Matrix4();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, at);
          add(o, at, ids?.[i]);
        }
      } else add(o, o.matrixWorld, ids?.length === 1 ? ids[0] : undefined);
    });
    // Loaded only when somebody exports.
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const file = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true });
    for (const shape of shapes.values()) shape.dispose();
    if (!(file instanceof ArrayBuffer)) throw new Error('the 3D room could not be written');
    return file;
  };

  return {
    screens,
    stageEnd,
    width: sideways ? down : across,
    depth: sideways ? across : down,
    toGlb,
    dispose: built.dispose,
  };
}
