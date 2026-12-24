/**
 * Matching gear names written by different people.
 *
 * A pull sheet says "L-Acoustics KIVA II Passive Speaker", the plan says
 * "Kiva II array x8" and the library says "L-Acoustics Kiva II". They are the
 * same box. Matching is done on words ("tokens") with sizes spelled one way,
 * and a model number ("SB15m", "MK3", "K8.2") counts for more than a word
 * like "speaker" that half the list shares.
 *
 * Shared by the AI bridge's gear_list match (pull sheet vs library) and by
 * reconcile (pull sheet vs plan). Main-process safe: no renderer imports.
 */

/**
 * Words of a name, with sizes spelled one way: 60in, 60 inch, 60″ and 60" are
 * all `60"`; 6ft, 6 foot and 6′ are all `6'`.
 */
export function searchTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[″”“]/g, '"')
    .replace(/[′’‘]/g, "'")
    .replace(/(\d+(?:\.\d+)?)\s*(?:inches|inch|in)\b/g, '$1"')
    .replace(/(\d+(?:\.\d+)?)\s*(?:feet|foot|ft)\b/g, "$1'")
    .replace(/(\d)\s*[x×]\s*(\d)/g, '$1 $2')
    .replace(/[^a-z0-9'".]+/g, ' ')
    .split(' ')
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter((t) => t && !['a', 'an', 'the', 'of', 'with', 'and', 'for'].includes(t))
    .map((t) => (t.length > 3 && t.endsWith('s') && !/\d/.test(t) ? t.slice(0, -1) : t));
}

/** Pull sheet rows that say nothing on their own ("Package", "Case"). */
export const GENERIC_ROW_WORDS = new Set(['package', 'case', 'bag', 'kit', 'box', 'each', 'contain', 'item', 'misc']);

/** How many query words a name holds; a bare number matches that size in inches or feet. */
export function matchScore(query: string[], name: string[]): number {
  let score = 0;
  for (const q of query) {
    const bare = /^\d+(\.\d+)?$/.test(q);
    if (
      name.some(
        (n) => n === q || (bare && (n === `${q}"` || n === `${q}'`)) || (!/\d/.test(q) && q.length >= 3 && n.startsWith(q)),
      )
    ) {
      score++;
    }
  }
  return score;
}

/**
 * A model number ("SB15m", "ULXD2", "K8.2", "MK3") says more than "speaker".
 * Not "4k", "1080p", "60hz", "12ru" or "nl4": those are specs any number of
 * products share.
 */
export function isModelToken(t: string): boolean {
  return (
    t.length >= 3 &&
    /\d/.test(t) &&
    /[a-z]/.test(t) &&
    !/^\d+(k|p|hz|w|v|a|u|ru|ch|mm|cm|m|lb|lbs|out|pin)$/.test(t) &&
    !/^(nl|xlr|cat|dmx|sdi|hdmi|usb)\d+$/.test(t) &&
    !/^\d+(\.\d+)?['"]/.test(t)
  );
}

// ---------------------------------------------------------------- reconcile

/**
 * Brand and filler words. "Chauvet Professional Maverick MK3 Wash" and
 * "Maverick MK3 Wash" are the same light; the brand is optional on either side.
 */
const BRAND_WORDS = new Set([
  'l', 'acoustic', 'acoustics', 'chauvet', 'professional', 'martin', 'clay', 'paky', 'robe', 'glp', 'high', 'end',
  'system', 'yamaha', 'shure', 'sennheiser', 'qsc', 'meyer', 'sound', 'd&b', 'jbl', 'ev', 'electro', 'voice', 'chroma',
  'q', 'blackmagic', 'barco', 'panasonic', 'epson', 'christie', 'samsung', 'lg', 'sony', 'infiled', 'absen', 'roe',
  'elation', 'ayrton', 'vari', 'lite', 'adj', 'etc', 'altman', 'nec', 'k&m', 'ultimate', 'support', 'behringer',
  'intellistage', 'staging', 'dimension', 'global', 'tomcat', 'applied', 'cm', 'lodestar', 'columbus', 'mckinnon',
  // Filler that both sides drop at will.
  'passive', 'active', 'powered', 'unit', 'fixture', 'light', 'loudspeaker', 'speaker', 'performance', 'standard',
  'white', 'black', 'w', 'tie', 'on', 'pocket', 'hang', 'array', 'flown', 'fly', 'delay', 'main', 'left', 'right',
  'dell', 'viewsonic', 'computer', 'datavideo', 'set', 'pair', 'paired', 'front', 'fill',
  'sl', 'sr', 'dsl', 'dsr', 'usl', 'usr', 'center', 'centre', 'c18', 'piece', 'pc', 'x', 'h', 'each',
]);

/**
 * Accessories: a word one side has and the other lacks that makes them
 * different gear. A Kiva II case is not a Kiva II.
 */
const ACCESSORY_WORDS = new Set([
  'case', 'cart', 'cable', 'adapter', 'amplifier', 'amp', 'barrel', 'clamp', 'bracket', 'cover', 'stand', 'pole',
  'plate', 'bag', 'sock', 'bar', 'coupling', 'supply', 'remote', 'mount', 'yoke', 'hood', 'lens', 'safetie', 'safety',
  'frame', 'kibu', 'kiet', 'jumper', 'loom', 'base', 'pin', 'weight', 'key', 'clip', 'skirt', 'leg', 'charger',
  'battery', 'strap', 'controller', 'converter', 'module', 'trunk', 'slip', 'len', 'drive', 'desk', 'crossbar', 'upright',
]);

/** Light and speaker kinds: a clash only when both sides name one and they differ. */
const STYLE_WORDS = new Set(['wash', 'spot', 'beam', 'profile', 'hybrid']);

const ROMAN = new Set(['ii', 'iii', 'iv', 'v', 'vi']);

/**
 * The same thing written two ways by the shop and by the plan. What gear
 * stands on is left off too: a "65\" Display on Floor Stand" is the display,
 * and the "stand" in it is not an accessory row.
 */
function oneSpelling(text: string): string {
  const said = text
    // A rental shop's own code in front: "(C18) Set of ...".
    .replace(/^\s*\([A-Z]{1,2}\d{1,3}\)\s*/, '')
    .replace(/\bon\s+(?:an?\s+)?(?:(?:floor|pipe|chief|speaker|sub|\d+(?:\.\d+)?["”″])\s*)*(?:stand|base|tripod|pole)\b/gi, ' ')
    .replace(/\bsola\s*-?\s*(?:spot\s*)?frame\b/gi, 'solaframe')
    .replace(/\bdata\s*video\b/gi, 'datavideo')
    .replace(/\ball[-\s]in[-\s]one\b/gi, ' ')
    // A ladder's own frame, not a gel frame.
    .replace(/\ba\s*-?\s*frame\s+(?=ladders?\b)/gi, ' ')
    .replace(/\b(?:down\s*stage|confidence)\s+monitors?\b/gi, 'dsm')
    .replace(/\b(?:tvs?|televisions?|displays?)\b/gi, 'monitor');
  // "Stage Deck" and "Deck" are the same platform.
  return /\bdecks?\b/i.test(said) ? said.replace(/\bstage\s+(?=decks?\b)/gi, ' ') : said;
}

/**
 * Sizes written two ways: 14'6" is 14.5', and the W in "16'H x 14.5W" is feet
 * like the H before it.
 */
function oneSizes(text: string): string {
  return text
    .replace(/[′’‘]/g, "'")
    .replace(/[″”“]/g, '"')
    .replace(/(\d+)\s*'\s*-?\s*(\d{1,2})\s*"/g, (whole, feet: string, inches: string) =>
      Number(inches) < 12 ? `${Math.round((Number(feet) + Number(inches) / 12) * 100) / 100}'` : whole,
    )
    .replace(/('\s*[HWL]?\s*[x×]\s*\d+(?:\.\d+)?)\s*(?=[HWL]\b)/gi, "$1'");
}

/** Things one pull sheet row counts for: a "Set of Paired Steps" is two step units. */
export function unitsPerRow(name: string): number {
  return /\bpair(?:ed|s)?\b|\bset of (?:2|two)\b/i.test(name) ? 2 : 1;
}

/**
 * Tokens for reconcile: searchTokens, with a trailing roman numeral or mark
 * fused to the model word ("Kiva II" is `kiva-ii`, which is not a plain Kiva),
 * size letters dropped ("30'H" is `30'`) and plan multipliers removed.
 */
export function gearTokens(text: string): string[] {
  const cleaned = oneSizes(oneSpelling(text))
    .replace(/\b(valence)\b/gi, 'valance')
    .replace(/(\d)\s*['’]\s*-\s*(\d)/g, '$1-$2')
    .replace(MULTIPLIER, ' ');
  const raw = searchTokens(cleaned);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let t = raw[i];
    // 30'h, 10'w, 24"x → 30', 10', 24"
    const size = t.match(/^(\d+(?:\.\d+)?['"])[a-z]*$/);
    if (size) t = size[1];
    if (t === 'x' || t === "'" || t === '"') continue;
    const next = raw[i + 1];
    if (next && ROMAN.has(next) && /^[a-z][a-z0-9]{2,}$/.test(t) && !BRAND_WORDS.has(t)) {
      out.push(`${t}-${next}`);
      i++;
      continue;
    }
    out.push(t);
  }
  return out;
}

/** Plan-name multipliers: "array x4", "x8", "(8) boxes", "8-box hang", "8 box". */
const MULTIPLIER =
  /(?<![\d'"”″.]\s*)\b[x×]\s?(\d{1,3})\b(?!\s*(?:['"”″.]|\d|ft\b|in\b|feet|foot))|\(\s*(\d{1,3})\s*\)\s*(?:boxes|box|cabinets?|elements?)\b|\b(\d{1,3})\s*-?\s*(?:boxes|box|cabinets?|elements?)\b/gi;

/** Units each drawn item stands for: "Kiva II array x8" is eight boxes. */
export function unitsPerItem(name: string): number {
  let units = 1;
  for (const m of name.matchAll(MULTIPLIER)) {
    const n = Number(m[1] ?? m[2] ?? m[3]);
    if (Number.isFinite(n) && n > 1) units = n;
  }
  return units;
}

/** Tokens that identify a product: model numbers, fused roman marks, and upper-case model words like PXL. */
export function modelTokens(text: string, tokens = gearTokens(text)): string[] {
  const upper = new Set(
    (text.match(/\b[A-Z]{2,5}\b/g) ?? [])
      .map((w) => w.toLowerCase())
      .filter((w) => !COMMON_UPPER.has(w)),
  );
  return tokens.filter((t) => isModelToken(t) || /^[a-z0-9]+-(ii|iii|iv|v|vi)$/.test(t) || upper.has(t));
}

/** Upper-case words that are specs or shop shorthand, not product names. */
const COMMON_UPPER = new Set([
  'led', 'tv', 'dsm', 'hd', 'usb', 'sdi', 'hdmi', 'dmx', 'xlr', 'ata', 'pc', 'ac', 'dc', 'ptz', 'ups', 'foh', 'dsl',
  'dsr', 'usl', 'usr', 'sl', 'sr', 'ii', 'iii', 'iv', 'vi', 'rgb', 'rgbw', 'av', 'lcd', 'oled', 'dlp', 'wh', 'bk',
  'blk', 'wht', 'mm', 'ft', 'in', 'pa', 'di', 'ip', 'mac', 'lemg', 'aja', 'bmd', 'ssd', 'pdf', 'vp', 'gs', 'vs',
  'qty', 'pin', 'out', 'lc', 'max', 'mic', 'mics',
]);

export interface NameMatch {
  /** 0..1 — how well the two names agree, both ways. */
  score: number;
  /** Shared model numbers, when there are any. */
  models: string[];
  /** Why the pair was refused, if it was. */
  clash?: string;
}

const weight = (t: string, models: Set<string>) => (models.has(t) ? 3 : /\d/.test(t) ? 1 : 1.5);

/** Sizes, and what a distro is rated for: a 400A one is not a 200A one. */
const sizeOf = (tokens: string[]) => tokens.filter((t) => /^\d+(\.\d+)?['"]$|^\d+a$/.test(t));

interface ReadName {
  all: string[];
  models: Set<string>;
  /** The words that say what it is: no brands, no filler. */
  telling: string[];
}

/** Names already read: a pull sheet is checked against thousands of library names. */
const readNames = new Map<string, ReadName>();

function readName(name: string): ReadName {
  const known = readNames.get(name);
  if (known) return known;
  const all = gearTokens(name);
  const models = new Set(modelTokens(name, all));
  const read = { all, models, telling: all.filter((t) => (!BRAND_WORDS.has(t) && !GENERIC_ROW_WORDS.has(t)) || models.has(t)) };
  if (readNames.size > 20_000) readNames.clear();
  readNames.set(name, read);
  return read;
}

/** Whether two names share a telling word or number; without one they cannot be the same gear. */
export function shareAWord(a: string, b: string): boolean {
  const { telling } = readName(b);
  return readName(a).telling.some((t) => telling.includes(t));
}

/**
 * How well a pull sheet row names a drawn item.
 *
 * Accepts brand words on one side only; refuses a different size
 * (30' drape vs 8' drape), a different light style (wash vs spot), a
 * different model (SB15m vs SB18) and an accessory of the thing (a case).
 */
export function compareNames(listName: string, planName: string): NameMatch {
  const { all: aAll, models: aModels, telling: a } = readName(listName);
  const { all: bAll, models: bModels, telling: b } = readName(planName);
  if (!a.length || !b.length) return { score: 0, models: [] };

  const has = (list: string[], t: string) => matchScore([t], list) > 0;
  const shared = [...aModels].filter((t) => bModels.has(t));

  // A different model is a different product, however alike the rest reads.
  const aOnlyModels = [...aModels].filter((t) => !bModels.has(t) && !has(bAll, t));
  const bOnlyModels = [...bModels].filter((t) => !aModels.has(t) && !has(aAll, t));
  if (aOnlyModels.length && bOnlyModels.length) return { score: 0, models: shared, clash: 'different model' };

  const sizesA = sizeOf(aAll);
  const sizesB = sizeOf(bAll);
  if (sizesA.length && sizesB.length && !sizesB.every((s) => sizesA.includes(s)) && !sizesA.every((s) => sizesB.includes(s))) {
    return { score: 0, models: shared, clash: 'different size' };
  }
  const styleA = aAll.filter((t) => STYLE_WORDS.has(t));
  const styleB = bAll.filter((t) => STYLE_WORDS.has(t));
  if (styleA.length && styleB.length && !styleA.some((s) => styleB.includes(s))) {
    return { score: 0, models: shared, clash: 'different kind' };
  }
  const accessory = (x: string[], y: string[]) => x.some((t) => ACCESSORY_WORDS.has(t) && !y.includes(t));
  if (accessory(aAll, bAll) || accessory(bAll, aAll)) return { score: 0, models: shared, clash: 'an accessory, not the item' };

  const share = (from: string[], fromModels: Set<string>, into: string[]) => {
    let total = 0;
    let hit = 0;
    for (const t of from) {
      const w = weight(t, fromModels);
      total += w;
      if (has(into, t)) hit += w;
    }
    return total ? hit / total : 0;
  };
  const sa = share(a, aModels, bAll);
  const sb = share(b, bModels, aAll);
  let score: number;
  if (shared.length && !(aOnlyModels.length && bOnlyModels.length)) {
    // A shared model number carries it, as long as the plan name is mostly that model.
    score = sb >= 0.5 ? Math.max(0.75, (sa + sb) / 2) : 0;
  } else if (aModels.size || bModels.size) {
    // One side names a model the other never mentions: only a near-exact name
    // will do, or one that differs just by leaving the model off.
    score = Math.min(sa, sb) >= 0.9 ? Math.min(sa, sb) : modelLeftOff(aAll, bAll, aModels, bModels) ? 0.6 : 0;
  } else {
    // One name inside the other ("Round 60\"" in "60\" Round Table") will do,
    // but not a single word: a plain "Chair" is not a "Director's Chair".
    const contained = Math.max(sa, sb) >= 0.99 && Math.min(sa, sb) >= 0.5 && Math.min(a.length, b.length) >= 2;
    score = Math.min(sa, sb) >= 0.75 || contained ? (sa + sb) / 2 : 0;
  }
  return { score, models: shared };
}

/**
 * One side says less than the other about the same product:
 *  - "Color Force 72" for a "Color Force II 72": the mark is dropped, and
 *    another word and the number agree. (A plain "Kiva" is still not a Kiva II.)
 *  - "Datavideo PTZ Camera" for a "Datavideo PTC-200 PTZ Camera": same brand,
 *    and at least two more words agree.
 */
function modelLeftOff(a: string[], b: string[], aModels: Set<string>, bModels: Set<string>): boolean {
  const tryPair = (named: string[], models: Set<string>, plain: string[], plainModels: Set<string>): boolean => {
    if (plainModels.size) return false;
    const mark = [...models].filter((t) => /-(?:ii|iii|iv|v|vi)$/.test(t));
    const rest = named.filter((t) => !models.has(t) && !BRAND_WORDS.has(t));
    const agree = rest.filter((t) => plain.includes(t));
    if (mark.length && mark.length === models.size) {
      const bases = mark.map((t) => t.slice(0, t.lastIndexOf('-')));
      return bases.every((t) => plain.includes(t)) && agree.length === rest.length && agree.some((t) => /^\d+$/.test(t)) && agree.some((t) => /^[a-z]+$/.test(t));
    }
    const words = rest.filter((t) => /^[a-z]+$/.test(t));
    const brand = named.some((t) => MAKER_WORDS.has(t) && plain.includes(t));
    return brand && words.length >= 2 && words.every((t) => plain.includes(t));
  };
  return tryPair(a, aModels, b, bModels) || tryPair(b, bModels, a, aModels);
}

/** Brand words that are a maker on their own (not "high", "sound" or "light"). */
const MAKER_WORDS = new Set([
  'chauvet', 'martin', 'robe', 'glp', 'yamaha', 'shure', 'sennheiser', 'qsc', 'meyer', 'jbl', 'blackmagic', 'barco',
  'panasonic', 'epson', 'christie', 'samsung', 'lg', 'sony', 'infiled', 'absen', 'roe', 'elation', 'ayrton', 'nec',
  'behringer', 'intellistage', 'datavideo',
]);

// ---------------------------------------------------------------- valances

/** Valance and the common misspelling. */
export const VALANCE = /\bval[ae]nce/i;

/**
 * The drop of a valance, in feet: "White Valence Tie On 3'H x 10'W" is 3,
 * "Valance 3'" and "3' Valance" are 3. Undefined when the name gives none.
 */
export function valanceDrop(name: string): number | undefined {
  const text = name.replace(/[′’‘]/g, "'").replace(/[″”“]/g, '"');
  const feet = (n: string, inches?: string) => Number(n) + (inches ? Number(inches) / 12 : 0);
  let m = text.match(/(\d+(?:\.\d+)?)\s*'\s*(?:(\d+)\s*")?\s*H\b/i);
  if (m) return feet(m[1], m[2]);
  m = text.match(/(\d+(?:\.\d+)?)\s*"\s*H\b/i);
  if (m) return Number(m[1]) / 12;
  m = text.match(/val[ae]nce\s*(?:drop\s*)?(\d+(?:\.\d+)?)\s*(?:'|ft\b)/i) ?? text.match(/(\d+(?:\.\d+)?)\s*(?:'|ft\b)\s*(?:drop\s*)?val[ae]nce/i);
  if (m) return Number(m[1]);
  return undefined;
}

/** Width of one valance panel in feet ("3'H x 10'W" is 10). */
export function valancePanelWidth(name: string): number | undefined {
  const m = name.replace(/[′’‘]/g, "'").match(/(\d+(?:\.\d+)?)\s*'\s*W\b/i);
  return m ? Number(m[1]) : undefined;
}

/**
 * Length of a dressed pipe from its plan name, in feet: "Perimeter Pipe 40'
 * White Valance 3'" is 40. The valance drop is not the length.
 */
export function pipeLength(name: string): number | undefined {
  const text = name.replace(/[′’‘]/g, "'");
  const withoutDrop = text
    .replace(/val[ae]nce\s*(?:drop\s*)?\d+(?:\.\d+)?\s*(?:'|ft\b)/gi, 'valance')
    .replace(/\d+(?:\.\d+)?\s*(?:'|ft\b)\s*(?:drop\s*)?val[ae]nce/gi, 'valance')
    .replace(/\d+(?:\.\d+)?\s*'\s*H\b/gi, '');
  const m = withoutDrop.match(/(\d+(?:\.\d+)?)\s*(?:'|ft\b|feet|foot)/i);
  return m ? Number(m[1]) : undefined;
}
