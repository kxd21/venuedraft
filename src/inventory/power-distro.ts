/** "400A Power Distribution", "400A Power Distro", "400 Amp Distro": the rolling rack, not its cable or case. */
export const POWER_DISTRO_400 = /\b400\s*-?\s*a(mps?)?\b(?=.*\b(distro|distribution|power\s*rack)\b)(?!.*\b(cables?|feeders?|tails?|case|cover)\b)/i;

/** Pull sheets write "Power Distro" and the library "Power Distribution" for one thing: both read as "distro". */
export const sameDistro = (normalised: string): string => normalised.replace(/\bpower distribution\b/g, 'power distro');
