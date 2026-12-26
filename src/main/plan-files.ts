/**
 * Every file that belongs to one plan, so the set can be moved together.
 *
 * A plan is the .vd or .rv4 file plus what VenueDraft keeps beside it: room
 * and seating data, dimensions, links, gear notes, the show link, backups and
 * named versions. Renaming only the plan in Finder leaves the rest behind and
 * quietly loses them, which is why the app offers it.
 *
 * No Electron imports, so the tests can use this.
 */

import { existsSync } from 'node:fs';
import { copyFile, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

import { VD_EXTENSION, planBaseName, vdFileName } from './brand.js';
import { versionDirFor } from './version-store.js';

/** What VenueDraft writes beside a plan, as suffixes on the plan's own path. */
export const PLAN_SIDECAR_SUFFIXES = [
  '.groundplan.json',
  '.groundplan-data.json',
  '.groundplan-dimensions.json',
  '.groundplan-links.json',
  '.groundplan-show.json',
] as const;

/** Adds the plan type when a typed name has none, so the file opens again. */
export function withPlanExtension(path: string, source: string, known: readonly string[], picked?: string): string {
  if (known.includes(extname(path).toLowerCase())) return path;
  if (picked) return `${path}${picked}`;
  const own = extname(source).toLowerCase();
  return `${path}${known.includes(own) && own !== '.rv4' ? own : VD_EXTENSION}`;
}

/** The path a plan gets when it is called `name`. Its folder and type stay. */
export function renamedPlanPath(path: string, name: string): string {
  const extension = extname(path);
  const typed = planBaseName(name);
  if (!typed || /^\.+$/.test(typed)) throw new Error('type a name for the plan');
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(name)) throw new Error('a plan name cannot contain \\ / : * ? " < > |');
  if (typed.length > 120) throw new Error('that name is too long');
  const file = extension.toLowerCase() === VD_EXTENSION ? vdFileName(typed) : `${typed}${extension}`;
  return join(dirname(path), file);
}

function companions(from: string, to: string): Array<[string, string]> {
  return [
    ...PLAN_SIDECAR_SUFFIXES.flatMap((suffix): Array<[string, string]> => [
      [`${from}${suffix}`, `${to}${suffix}`],
      [`${from}${suffix}.bak`, `${to}${suffix}.bak`],
    ]),
    [`${from}.bak`, `${to}.bak`],
    [versionDirFor(from), versionDirFor(to)],
  ];
}

/**
 * Copies what belongs to a plan beside its copy. Versions and backups stay
 * with the original, and so does the id the Room App knows the show by.
 */
export async function copyPlanSidecars(from: string, to: string): Promise<void> {
  for (const suffix of PLAN_SIDECAR_SUFFIXES) {
    if (existsSync(`${from}${suffix}`)) await copyFile(`${from}${suffix}`, `${to}${suffix}`);
  }
  const own = `${to}${PLAN_SIDECAR_SUFFIXES[0]}`;
  if (!existsSync(own)) return;
  const data = await readFile(own, 'utf8')
    .then((text) => JSON.parse(text) as { showId?: unknown } | null)
    .catch(() => null);
  if (!data?.showId) return;
  delete data.showId;
  await writeFile(own, JSON.stringify(data, null, 2));
}

/**
 * Renames a plan and everything that belongs to it. All of it or none of it:
 * if one file cannot be moved, the ones already moved go back.
 */
export async function movePlanFiles(from: string, to: string): Promise<void> {
  if (from === to) return;
  if (!existsSync(from)) throw new Error('that plan is no longer there');
  if (existsSync(to)) {
    // On a Mac or Windows, "gala" and "Gala" are one file: only the letters change.
    const [a, b] = await Promise.all([stat(from), stat(to)]);
    if (a.ino !== b.ino || a.dev !== b.dev || a.ino === 0) {
      throw new Error(`“${planBaseName(basename(to))}” already exists in this folder`);
    }
  }
  const done: Array<[string, string]> = [];
  try {
    for (const [source, target] of [[from, to] as [string, string], ...companions(from, to)]) {
      if (!existsSync(source)) continue;
      await rename(source, target);
      done.push([source, target]);
    }
  } catch (error) {
    for (const [source, target] of done.reverse()) await rename(target, source).catch(() => undefined);
    throw error;
  }
}
