import type { AgentActivity } from '../../../agent/activity.js';

/** Repeats in a row become one line with a count: "Placed gear ×12". */
export function foldActivity(entries: readonly AgentActivity[]): Array<AgentActivity & { count: number }> {
  const out: Array<AgentActivity & { count: number }> = [];
  for (const entry of entries) {
    const last = out.at(-1);
    if (last && last.label === entry.label && last.ok === entry.ok && last.undone === entry.undone && !last.running && !entry.running) {
      last.count++;
      last.at = entry.at;
      last.id = entry.id;
      last.reason = entry.reason;
    } else {
      out.push({ ...entry, count: 1 });
    }
  }
  return out;
}
