/**
 * The AI connector's hidden copy (`VenueDraft --mcp`) hands the user's clicks
 * to a real VenueDraft.
 *
 * On macOS the connector starts the app's own binary with no window. If the
 * user then clicks the VenueDraft icon, Launch Services sees a copy of the app
 * already running and sends the click to the hidden one, so no window ever
 * appears (Prince, Dec 18). The hidden copy now answers a click, a
 * double-clicked plan or a control-surface link by starting a real copy with
 * `open -n` and passing the file or link on.
 */

/** `/Applications/VenueDraft.app/Contents/MacOS/VenueDraft` → `/Applications/VenueDraft.app`. */
export function bundlePathFromExec(execPath: string): string | null {
  const m = /^(.*\.app)\/Contents\/MacOS\/[^/]+$/.exec(execPath);
  return m ? m[1]! : null;
}

/** The `open` arguments that start a fresh, visible copy, handing it a file or link. */
export function handoffOpenArgs(bundle: string, target?: { file?: string; url?: string }): string[] {
  if (target?.url) return ['-n', '-a', bundle, target.url];
  if (target?.file) return ['-n', '-a', bundle, target.file];
  return ['-n', bundle];
}

/** Ignore repeat events (one click can bring activate and reopen together). */
export function makeHandoffGate(windowMs = 3000, now: () => number = Date.now): () => boolean {
  let last = -Infinity;
  return () => {
    const t = now();
    if (t - last < windowMs) return false;
    last = t;
    return true;
  };
}
