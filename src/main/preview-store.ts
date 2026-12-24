/**
 * Pictures of recent plans, kept between launches.
 *
 * Reading a big plan takes a moment, and Home asks for eight at once, so each
 * picture is made once and kept until its file changes.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { loadBuffer } from '../format/index.js';
import { planPreview, type PlanPreview } from '../format/plan-preview.js';
import { buildScene } from '../format/scene.js';

/** Raise when the picture itself changes, so old ones are made again. */
const VERSION = 1;
const KEEP = 60;
/** Reading more than this would hold the window up for a decoration. */
const MAX_BYTES = 40 * 1024 * 1024;

export async function readPlanPreview(folder: string, path: string): Promise<PlanPreview | null> {
  const info = await stat(path);
  if (!info.isFile() || info.size > MAX_BYTES) return null;
  const key = createHash('sha256').update(`${VERSION}\n${path}\n${info.mtimeMs}\n${info.size}`).digest('hex').slice(0, 32);
  const kept = join(folder, `${key}.json`);
  try {
    return JSON.parse(await readFile(kept, 'utf8')) as PlanPreview | null;
  } catch {
    // Not made yet, or half written: make it.
  }
  const preview = planPreview(buildScene(loadBuffer(await readFile(path), path).document));
  await mkdir(folder, { recursive: true });
  await writeFile(kept, JSON.stringify(preview));
  await prune(folder);
  return preview;
}

async function prune(folder: string): Promise<void> {
  const names = (await readdir(folder)).filter((name) => /^[a-f0-9]{32}\.json$/.test(name));
  if (names.length <= KEEP) return;
  const aged = await Promise.all(names.map(async (name) => ({ name, at: (await stat(join(folder, name))).mtimeMs })));
  aged.sort((a, b) => b.at - a.at);
  await Promise.all(aged.slice(KEEP).map(({ name }) => unlink(join(folder, name)).catch(() => undefined)));
}
