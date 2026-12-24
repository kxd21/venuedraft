/**
 * Characters the plan format can actually carry.
 *
 * It stores one byte per character, so anything outside latin1 has no
 * representation at all. `Buffer.from(text, 'latin1')` does not say so: it
 * silently keeps the low byte, so `6′ × 30″` came back from a save as
 * `62 × 303`. Substituting is the honest failure: the name comes back slightly
 * wrong rather than as bytes that are not the name at all.
 */
export function toLatin1(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 0xff) {
      out += ch;
      continue;
    }
    // The punctuation people actually paste in from documents, mapped to the
    // nearest thing the format can hold.
    const swap =
      ch === '\u2013' || ch === '\u2014' || ch === '\u2212' || ch === '\u2011' ? '-' :
      ch === '\u2018' || ch === '\u2019' || ch === '\u2032' ? "'" :
      ch === '\u201c' || ch === '\u201d' || ch === '\u2033' ? '"' :
      ch === '\u2026' ? '...' :
      ch === '\u2022' ? '\u00b7' :
      ch === '\u2009' || ch === '\u202f' || ch === '\u2002' || ch === '\u2003' ? ' ' :
      '?';
    out += swap;
  }
  return out;
}

/** Half the width and height of a text's box, square to the page, in plan units. */
export function labelHalfBox(text: string, fontHeight: number, angle = 0): { halfWidth: number; halfHeight: number } {
  const lines = text.replace(/\r/g, '').split('\n');
  const size = Math.abs(fontHeight) || 90;
  // Capitals in Arial average about two thirds of the height, mixed text half.
  const wide = Math.max(1, ...lines.map((line) => [...line].reduce((sum, ch) => sum + (/[A-Z0-9]/.test(ch) ? 0.66 : 0.5), 0)));
  const w = (wide * size) / 2;
  const h = Math.max(60, (lines.length * size * 1.2) / 2);
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  return { halfWidth: w * c + h * s, halfHeight: w * s + h * c };
}
