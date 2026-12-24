/**
 * Hands a show to the Room App on this Mac.
 *
 * Each plan has one folder in the Room App's own support folder. The show is
 * written there and the Room App is asked to open it; it works out by itself
 * what changed in a show it already has.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { join, posix } from 'node:path';

import { ROOM_SHOW_FILE, ROOM_SHOW_FORMAT, type RoomAppStatus } from '../format/room-show.js';

const BUNDLE_ID = 'local.roomapp.mac';
/** 0.3, the first that opens shows from VenueDraft. */
const FIRST_BUILD = 3;

export interface RoomAppFound extends RoomAppStatus {
  /** The .app to open. */
  app?: string;
}

export type Run = (command: string, args: string[]) => Promise<{ ok: boolean; stdout: string }>;

const run: Run = (command, args) =>
  new Promise((resolve) => {
    execFile(command, args, { timeout: 15_000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => resolve({ ok: !error, stdout: String(stdout ?? '') }));
  });

/** The .app a program runs from: "/x/Room App.app/Contents/MacOS/RoomApp" is "/x/Room App.app". */
const bundleOf = (program: string): string | null => /^(\/.*\.app)\/Contents\/MacOS\/[^/]+$/.exec(program)?.[1] ?? null;

async function infoOf(app: string, exec: Run): Promise<{ app: string; build: number; version: string } | null> {
  const read = async (key: string) => (await exec('/usr/bin/plutil', ['-extract', key, 'raw', posix.join(app, 'Contents', 'Info.plist')])).stdout.trim();
  if ((await read('CFBundleIdentifier')) !== BUNDLE_ID) return null;
  return { app, build: Number.parseInt(await read('CFBundleVersion'), 10) || 0, version: await read('CFBundleShortVersionString') };
}

/**
 * Finds the Room App: the running copy if there is one, so a second is never
 * started beside it, otherwise the newest on this Mac.
 */
export async function findRoomApp(home: string, platform: NodeJS.Platform = process.platform, exec: Run = run): Promise<RoomAppFound> {
  if (platform !== 'darwin') return { state: 'none' };
  const newest = async (paths: string[]) => {
    const found = await Promise.all([...new Set(paths)].map((path) => infoOf(path, exec)));
    return found.filter((f) => f !== null).sort((a, b) => b.build - a.build)[0];
  };
  const programs = (await exec('/bin/ps', ['-axo', 'comm='])).stdout.split('\n').map((line) => bundleOf(line.trim()));
  let best = await newest(programs.filter((path): path is string => !!path && /room ?app/i.test(path)));
  if (!best) {
    const listed = (await exec('/usr/bin/mdfind', [`kMDItemCFBundleIdentifier == '${BUNDLE_ID}'`])).stdout.split('\n').map((line) => line.trim());
    // Its updater keeps the previous and the next copy in its support folder.
    const own = posix.join(home, 'Library', 'Application Support', 'Room App');
    const installed = [...listed.filter((path) => path && !path.startsWith(`${own}/`)), '/Applications/Room App.app', posix.join(home, 'Applications', 'Room App.app')];
    best = await newest(installed);
  }
  if (!best) return { state: 'none' };
  return { state: best.build >= FIRST_BUILD ? 'ready' : 'old', version: best.version, app: best.app };
}

export async function openInRoomApp(app: string, folder: string, exec: Run = run): Promise<boolean> {
  return (await exec('/usr/bin/open', ['-a', app, posix.join(folder, ROOM_SHOW_FILE)])).ok;
}

/**
 * The folder a plan's show goes in: the one that already holds it, whatever
 * the plan was called then, or a new one with the plan's name. Two plans with
 * one name never share a folder.
 */
export async function roomAppFolder(support: string, planName: string, showId: string): Promise<string> {
  const root = join(support, 'Room App', 'From VenueDraft');
  const idIn = async (folder: string): Promise<unknown> =>
    readFile(join(root, folder, ROOM_SHOW_FILE), 'utf8')
      .then((text) => JSON.parse(text) as { format?: unknown; show_id?: unknown })
      .then((show) => (show?.format === ROOM_SHOW_FORMAT ? show.show_id : undefined))
      .catch(() => undefined);
  for (const folder of (await readdir(root).catch(() => [] as string[])).sort()) {
    if ((await idIn(folder)) === showId) return join(root, folder);
  }
  const base =
    planName
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .slice(0, 100) || 'Show';
  let name = base;
  for (let n = 2; existsSync(join(root, name)); n++) name = `${base} ${n}`;
  return join(root, name);
}
