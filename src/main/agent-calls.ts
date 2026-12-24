/**
 * What an assistant's own calls did to a plan, in undo steps.
 *
 * One place_items call is a step per item, so an assistant that wants to take
 * its last two calls back cannot count the steps: "undo 2" removed two truss
 * sections of a run of ten. Each changing call is kept with the point in the
 * plan's undo history before and after it.
 */

/** The parts of a plan's undo history this needs (Session). */
export interface CallHistory {
  historyMark(): object | null;
  stepsSince(mark: object | null): number | null;
}

interface AgentCall {
  before: object | null;
  after: object | null;
  tool: string;
}

const MOST = 100;
const byPlan = new WeakMap<CallHistory, AgentCall[]>();

/** Notes a call that ran while this plan was open; `before` is the plan's mark when it started. */
export function noteAgentCall(plan: CallHistory, before: object | null, tool: string): void {
  if (plan.historyMark() === before) return;
  const calls = byPlan.get(plan) ?? [];
  if (tool === 'undo') {
    // Calls undone past drop off the end.
    while (calls.length && plan.stepsSince(calls.at(-1)!.after) === null) calls.pop();
  } else if (tool !== 'redo') {
    calls.push({ before, after: plan.historyMark(), tool });
  }
  byPlan.set(plan, calls.slice(-MOST));
}

/** How many undo steps the last `count` calls take, or why that cannot be said. */
export function agentCallSteps(plan: CallHistory | null, count: number): { steps: number; tools: string[] } | { reason: string } {
  const calls = plan ? byPlan.get(plan) ?? [] : [];
  if (!plan || !calls.length) return { reason: 'no earlier call of yours changed this plan; use steps' };
  if (count > calls.length) return { reason: `only ${calls.length} of your calls can still be undone; use steps for more` };
  const picked = calls.slice(-count);
  // Someone else's edit on top or in between would be taken back too.
  const unbroken = picked.every((call, i) => (picked[i + 1]?.before ?? plan.historyMark()) === call.after);
  const steps = unbroken ? plan.stepsSince(picked[0]!.before) : null;
  if (!steps) return { reason: 'the plan was changed since then by something other than your calls; use steps' };
  return { steps, tools: picked.map((call) => call.tool).reverse() };
}
