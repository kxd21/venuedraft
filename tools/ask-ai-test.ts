/**
 * Ask AI: the request sent to the user's own AI, and what the window shows
 * while it works.
 *
 *   npx tsx tools/ask-ai-test.ts
 */

import { activityChanges, activityLabel, clientLabel, failureReason, hasActivityWords, type AgentActivity } from '../src/agent/activity.js';
import { MAX_ASK, askLink, canOpenWithPrompt, composeAsk } from '../src/agent/ask.js';
import { AGENT_TOOLS } from '../src/agent/protocol.js';
import { foldActivity } from '../src/renderer/src/ai/activity-log.js';
import { suggestions, type AskSituation } from '../src/renderer/src/ai/suggest.js';

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) {
    passed++;
    console.log(`  pass  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? `: ${detail}` : ''}`);
  }
}

console.log('What it did, in plain words');
const wordless = AGENT_TOOLS.map((tool) => tool.name).filter((name) => !hasActivityWords(name));
check('every tool has words (src/agent/activity.ts)', wordless.length === 0, wordless.join(', '));
check('running and done read differently', activityLabel('place_items', true) === 'Placing gear' && activityLabel('place_items', false) === 'Placed gear');
check('an unknown tool still reads as words', activityLabel('brand_new_tool', false) === 'Brand new tool');
check('looking is not a change', !activityChanges('get_plan') && activityChanges('place_items'));
check('apps are named the way people know them', clientLabel('claude-ai') === 'Claude' && clientLabel(undefined) === undefined);
check(
  'a failure drops the data meant for the assistant',
  failureReason('nothing was placed: [{"name":"","ok":false}]') === 'nothing was placed',
  failureReason('nothing was placed: [{"name":"","ok":false}]'),
);
check('a failure is never blank', failureReason(undefined).length > 0 && failureReason('{"ok":false}').length > 0);

const entry = (id: number, label: string, more: Partial<AgentActivity> = {}): AgentActivity => ({
  id, tool: 'x', label, changes: true, running: false, ok: true, at: id, ...more,
});
const folded = foldActivity([entry(1, 'Placed gear'), entry(2, 'Placed gear'), entry(3, 'Read the plan'), entry(4, 'Placed gear', { ok: false }), entry(5, 'Placed gear', { running: true })]);
check('repeats fold into one line', folded.map((e) => e.count).join() === '2,1,1,1', JSON.stringify(folded.map((e) => [e.label, e.count])));

console.log('The request');
const onPlan = composeAsk('  Add two screens  ', { plan: 'Spring Gala', selected: 0 });
check('says which plan, then the words as typed', onPlan.includes('(Spring Gala)') && onPlan.endsWith('\n\nAdd two screens'), onPlan);
check('says what "this" and "these" mean', composeAsk('Turn this', { plan: 'A', selected: 1 }).includes('"This" means the item') && composeAsk('Turn these', { plan: 'A', selected: 4 }).includes('the 4 items'));
check('works with no plan open', composeAsk('A ballroom', { plan: null, selected: 0 }).includes('No plan is open'));
const claude = askLink('claude-desktop', onPlan);
check('opens Claude with the request typed in', claude === `claude://claude.ai/new?q=${encodeURIComponent(onPlan)}`, String(claude));
check('awkward characters survive the link', decodeURIComponent(askLink('chatgpt', '40% & 24\' × "8"?#')!.split('prompt=')[1]!) === '40% & 24\' × "8"?#');
check('an app with no link copies instead', !canOpenWithPrompt('gemini-cli') && askLink('gemini-cli', 'hi') === null);
check('a request too long for a link copies instead', askLink('cursor', '×'.repeat(MAX_ASK)) === null);

console.log('Ideas');
const plan: AskSituation = { hasDoc: true, hasRoom: true, chairs: 100, selected: 0, warnings: 0 };
const cases: AskSituation[] = [
  { ...plan, hasDoc: false },
  { ...plan, hasRoom: false },
  { ...plan, selected: 1 },
  { ...plan, selected: 5 },
  { ...plan, warnings: 3 },
  plan,
];
check('two to four ideas for every screen', cases.every((c) => suggestions(c).length >= 2 && suggestions(c).length <= 4));
check('warnings come first', suggestions({ ...plan, warnings: 3 })[0]!.title.includes('Plan check'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
