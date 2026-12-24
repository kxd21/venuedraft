/**
 * Sending a request to the user's own AI.
 *
 * VenueDraft has no AI of its own. The Ask AI panel takes what the user typed,
 * adds one line that points the assistant at VenueDraft's tools, and opens the
 * AI app with it already in the message box. The user presses send there, so
 * nothing is ever sent for them. Apps without a link get the text copied.
 *
 * Link formats checked December 2026:
 *  - Claude Desktop: claude://claude.ai/new?q= (support.claude.com, "Open
 *    Claude Desktop with a link"; about 14,000 characters)
 *  - ChatGPT desktop / Codex: codex://threads/new?prompt=
 *    (learn.chatgpt.com, Commands)
 *  - Cursor: cursor://anysphere.cursor-deeplink/prompt?text= (10,000
 *    characters once encoded)
 */

/** Long enough for a run of show; short enough for every app's link limit. */
export const MAX_ASK = 4000;

/** Encoded links longer than this are copied instead. */
const MAX_LINK = 9500;

const LINKS: Record<string, (text: string) => string> = {
  'claude-desktop': (text) => `claude://claude.ai/new?q=${text}`,
  chatgpt: (text) => `codex://threads/new?prompt=${text}`,
  cursor: (text) => `cursor://anysphere.cursor-deeplink/prompt?text=${text}`,
};

export const SHORT_APP_NAMES: Record<string, string> = {
  'claude-desktop': 'Claude',
  chatgpt: 'ChatGPT',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  'gemini-cli': 'Gemini',
  'grok-cli': 'Grok',
  'copilot-cli': 'Copilot',
  'lm-studio': 'LM Studio',
};

/** Whether the app can be opened with the request already typed. */
export const canOpenWithPrompt = (appId: string): boolean => appId in LINKS;

export interface AskContext {
  /** Open plan's name, or null on Home. */
  plan: string | null;
  /** How many items are selected. */
  selected: number;
}

/** The whole message: where to work, then the user's words untouched. */
export function composeAsk(request: string, context: AskContext): string {
  const where = context.plan
    ? `Use the VenueDraft tools on the plan I have open (${context.plan.replace(/\s+/g, ' ').trim().slice(0, 120)}).`
    : 'Use the VenueDraft tools. No plan is open yet, so start one if you need it.';
  const selection =
    context.selected > 0
      ? context.selected === 1
        ? ' "This" means the item I have selected (get_selection).'
        : ` "These" means the ${context.selected} items I have selected (get_selection).`
      : '';
  return `${where}${selection}\n\n${request.trim().slice(0, MAX_ASK)}`;
}

/** The link that opens the app with the message typed, or null when it has to be pasted. */
export function askLink(appId: string, message: string): string | null {
  const make = Object.hasOwn(LINKS, appId) ? LINKS[appId] : undefined;
  if (!make) return null;
  const link = make(encodeURIComponent(message));
  return link.length > MAX_LINK ? null : link;
}
