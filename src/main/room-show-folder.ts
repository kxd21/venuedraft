/**
 * Writes a Room App show folder: show.json beside an optional room.glb.
 *
 * show.json is written last, so an app watching the folder never reads one
 * whose room is still on its way.
 */
import { existsSync, statSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { ROOM_MODEL_FILE, ROOM_SHOW_FILE, ROOM_SHOW_FORMAT, type RoomShow } from '../format/room-show.js';
import { atomicWriteFile } from './storage.js';

export async function writeRoomShowFolder(folder: string, show: RoomShow, glb: Uint8Array | null): Promise<string[]> {
  if (show?.format !== ROOM_SHOW_FORMAT || !Array.isArray(show.surfaces)) throw new Error('that is not a Room App show');
  if (existsSync(folder) && !statSync(folder).isDirectory()) throw new Error('there is already a file with that name');
  const showPath = join(folder, ROOM_SHOW_FILE);
  if (existsSync(showPath)) {
    // A folder of ours is updated in place; somebody else's show.json is not touched.
    const there = await readFile(showPath, 'utf8')
      .then((text) => (JSON.parse(text) as { format?: unknown } | null)?.format)
      .catch(() => undefined);
    if (there !== ROOM_SHOW_FORMAT) throw new Error('that folder already has a show.json from another app; pick a new folder');
  }
  if (glb && Buffer.from(glb.buffer, glb.byteOffset, 4).toString('latin1') !== 'glTF') throw new Error('the 3D room is damaged');
  await mkdir(folder, { recursive: true });
  if (glb) await atomicWriteFile(join(folder, ROOM_MODEL_FILE), Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength));
  await atomicWriteFile(showPath, `${JSON.stringify(show, null, 2)}\n`);
  return glb ? [ROOM_SHOW_FILE, ROOM_MODEL_FILE] : [ROOM_SHOW_FILE];
}
