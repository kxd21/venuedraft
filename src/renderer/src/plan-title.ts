/**
 * How plan files and errors read on screen.
 */

/**
 * A plan's name as people read it: no file extension and no "VD." prefix.
 * The prefix stays in the file name on disk; it is noise everywhere else.
 */
export function planTitle(name: string): string {
  return name.replace(/\.(vd|rv4|rs4|se4|ds4|rsd)$/i, '').replace(/^(VD\.)+/i, '').trim() || name;
}

/** Files that are plans, so renaming one can take its companion files along. */
export function isPlanFile(extension: string): boolean {
  return /^\.?(vd|rv4|rs4|se4|ds4|rsd)$/i.test(extension);
}

/**
 * An error without the wrapper Electron puts around it. "Error invoking remote
 * method 'file:open': Error: that plan…" helps nobody; "That plan…" does.
 */
export function plainError(message: string): string {
  const text = message
    .replace(/^(?:Uncaught )?(?:Error: )?Error invoking remote method '[^']*': /, '')
    .replace(/^(?:[A-Z]\w*)?Error: /, '')
    .trim();
  return text ? text[0]!.toUpperCase() + text.slice(1) : message;
}
