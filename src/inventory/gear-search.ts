/**
 * Finding gear by what a person types.
 *
 * A size is written many ways: the library says `Screen 9' x 16'` and people
 * type "9x16". Both sides lose their foot and inch marks and the spaces around
 * the x, and the words may come in any order ("screen 9x16").
 */
const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/['"′″‘’“”]/g, '')
    .replace(/(\d)\s*(?:ft|feet|foot|in|inch|inches)\b(?=\s*[x×]|\s*$)/g, '$1')
    .replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1x')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function gearMatches(query: string, item: { name: string; category?: string | null }): boolean {
  const words = plain(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const text = `${plain(item.name)} ${plain(item.category ?? '')}`;
  // A number typed is a number of its own: 8 finds 8x30, not 6x18.
  return words.every((word) =>
    /^\d/.test(word) ? new RegExp(`(?<![\\d.])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text) : text.includes(word),
  );
}
