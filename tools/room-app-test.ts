/**
 * Handing a show to the Room App: which copy opens it, and which folder it goes in.
 *
 *   npx tsx tools/room-app-test.ts
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, posix } from 'node:path';

import { findRoomApp, openInRoomApp, roomAppFolder, type Run } from '../src/main/room-app.js';

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`  ok  ${name}`);
};

interface Copy {
  build: string;
  version: string;
  id?: string;
}

/** A pretend Mac with these copies on disk, some running, some Spotlight can see. */
function mac(copies: Record<string, Copy>, running: string[], listed: string[]) {
  const calls: Array<[string, string[]]> = [];
  const run: Run = async (command, args) => {
    calls.push([command, args]);
    if (command.endsWith('/ps')) return { ok: true, stdout: running.map((line) => `${line}\n`).join('') };
    if (command.endsWith('/mdfind')) return { ok: true, stdout: listed.join('\n') };
    if (command.endsWith('/plutil')) {
      const copy = copies[posix.dirname(posix.dirname(args[3]!))];
      if (!copy) return { ok: false, stdout: '' };
      const value = { CFBundleIdentifier: copy.id ?? 'local.roomapp.mac', CFBundleVersion: copy.build, CFBundleShortVersionString: copy.version }[args[1]!];
      return { ok: true, stdout: `${value}\n` };
    }
    return { ok: true, stdout: '' };
  };
  return { run, calls };
}

const HOME = '/Users/sam';
const NEW = '/Users/sam/build/Room App.app';
const OLD = '/Users/sam/old/Room App.app';
const BACKUP = `${HOME}/Library/Application Support/Room App/Before/Room App.app`;
const copies = { [NEW]: { build: '10', version: '0.3.7' }, [OLD]: { build: '2', version: '0.2' }, [BACKUP]: { build: '99', version: '0.9' } };

async function main(): Promise<void> {
  const running = mac(copies, ['/sbin/launchd', `${OLD}/Contents/MacOS/RoomApp`], [NEW]);
  const fromRunning = await findRoomApp(HOME, 'darwin', running.run);
  check('the running copy is the one used, even when a newer one is on disk', () => {
    assert.deepEqual(fromRunning, { state: 'old', version: '0.2', app: OLD });
    assert.ok(!running.calls.some(([command]) => command.endsWith('/mdfind')));
  });

  const idle = await findRoomApp(HOME, 'darwin', mac(copies, ['/sbin/launchd'], [OLD, NEW, BACKUP]).run);
  check('with none running, the newest wins and its own backups are left alone', () => assert.deepEqual(idle, { state: 'ready', version: '0.3.7', app: NEW }));

  const other = '/Applications/Room App.app';
  const stranger = await findRoomApp(HOME, 'darwin', mac({ [other]: { build: '50', version: '5', id: 'com.example.rooms' } }, [`${other}/Contents/MacOS/RoomApp`], []).run);
  check('another app with the same name is not it', () => assert.deepEqual(stranger, { state: 'none' }));

  const windows = mac(copies, [], [NEW]);
  const onWindows = await findRoomApp(HOME, 'win32', windows.run);
  check('off a Mac nothing is run', () => {
    assert.deepEqual(onWindows, { state: 'none' });
    assert.equal(windows.calls.length, 0);
  });

  const opening = mac(copies, [], []);
  await openInRoomApp(NEW, '/tmp/a "show"', opening.run);
  check('the show opens in that copy, by path', () => assert.deepEqual(opening.calls, [['/usr/bin/open', ['-a', NEW, '/tmp/a "show"/show.json']]]));

  const support = mkdtempSync(join(tmpdir(), 'room-app-'));
  try {
    const put = (folder: string, id: string) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, 'show.json'), JSON.stringify({ format: 'venuedraft-room', show_id: id }));
    };
    const first = await roomAppFolder(support, 'Spring: Gala/Main', 'one');
    check('a plan gets a folder with its name, safe on disk', () => {
      assert.equal(dirname(first), join(support, 'Room App', 'From VenueDraft'));
      assert.equal(basename(first), 'Spring- Gala-Main');
    });
    put(first, 'one');
    const renamed = await roomAppFolder(support, 'Autumn Gala', 'one');
    check('a renamed plan keeps its folder', () => assert.equal(renamed, first));
    const twin = await roomAppFolder(support, 'Spring: Gala/Main', 'two');
    check('another plan with the same name gets its own', () => assert.equal(basename(twin), 'Spring- Gala-Main 2'));
    const dots = await roomAppFolder(support, '../..', 'three');
    check('a name cannot leave the folder', () => assert.equal(dirname(dots), dirname(first)));
    check('looking makes nothing', () => assert.deepEqual(readdirSync(dirname(first)), [basename(first)]));
  } finally {
    rmSync(support, { recursive: true, force: true });
  }

  console.log(`room-app: ${checks} checks passed`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
