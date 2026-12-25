import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { platformText, type CommandId } from '../commands.js';
import { IconCheck, IconClose, IconSearch } from '../icons.js';
import {
  MORE_TOOLS,
  PLAN_STEPS,
  QUICK_DRAW_STEPS,
  TOOL_TOUR,
  firstOpenStep,
  type GuideAction,
  type GuideContext,
} from './guide-content.js';
import {
  activeDrawAssistant,
  subscribeDrawAssistant,
  type DrawAssistResult,
} from './draw-assist.js';
import './guide.css';

export type GuideTab = 'quick' | 'tools' | 'ai';

interface Props {
  open: boolean;
  tab: GuideTab;
  onTab: (tab: GuideTab) => void;
  onClose: () => void;
  context: GuideContext;
  onRunCommand: (id: CommandId) => void;
  notify: (message: string) => void;
  /** process.platform: help text shows Ctrl on Windows and Linux. */
  platform?: string;
  /** Opens Settings on the AI assistants section. */
  onConnectAi?: () => void;
}

/** Ticks by plan path: one plan's finished walkthrough says nothing about the next. */
const DONE_KEY = 'groundplan.guide.quickDraw.doneByPlan';
const PLANS_KEPT = 30;
export const GUIDE_SEEN_KEY = 'groundplan.guide.seen';

function readAll(): Record<string, string[]> {
  try {
    return (JSON.parse(localStorage.getItem(DONE_KEY) ?? '{}') as Record<string, string[]> | null) ?? {};
  } catch {
    return {};
  }
}

function readDone(plan: string): Set<string> {
  const saved = readAll()[plan];
  return new Set(Array.isArray(saved) ? saved : []);
}

function writeDone(plan: string, done: Set<string>): void {
  try {
    const all = readAll();
    delete all[plan];
    if (done.size) all[plan] = [...done];
    localStorage.setItem(DONE_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-PLANS_KEPT))));
  } catch {
    /* storage unavailable: ticks last until the window closes */
  }
}

function focusGearSearch(tries = 10): void {
  const field = document.querySelector<HTMLInputElement>('.inventory-palette-search input');
  if (field && field.offsetParent) {
    field.focus();
    field.select();
  } else if (tries > 0) window.setTimeout(() => focusGearSearch(tries - 1), 50);
}

/** Ring drawn over the control a step is talking about. */
function Spotlight({ selector }: { selector: string | null }) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!selector) {
      setRect(null);
      return;
    }
    const measure = () => {
      const el = document.querySelector(selector);
      const next = el instanceof HTMLElement && el.offsetParent !== null ? el.getBoundingClientRect() : null;
      setRect((prev) =>
        prev && next && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height
          ? prev
          : next,
      );
    };
    measure();
    const timer = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, [selector]);
  if (!rect) return null;
  const pad = 4;
  return (
    <div
      className="gp-guide-spotlight"
      aria-hidden
      style={{
        left: rect.left - pad,
        top: rect.top - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }}
    />
  );
}

/**
 * The Guide: a docked panel with three tabs.
 *
 * - Quick draw walks through redrawing a sectioned ballroom, one tool per
 *   step, ticking steps off as the plan changes.
 * - All tools lists every tool with what it does and its shortcut; "Show"
 *   rings it on screen and "Try" picks it.
 * - Ask AI sends a plain-language request to whichever drawing assistant is
 *   registered (see draw-assist.ts).
 */
export default function GuidePanel({ open, tab, onTab, onClose, context, onRunCommand, notify, platform = 'darwin', onConnectAi }: Props) {
  const keys = (text: string) => platformText(text, platform);
  const plan = context.planPath ?? '';
  const [done, setDone] = useState<Set<string>>(() => readDone(plan));
  const [stepIndex, setStepIndex] = useState(() => firstOpenStep(QUICK_DRAW_STEPS, context, done));
  const [shownPlan, setShownPlan] = useState(plan);
  if (shownPlan !== plan) {
    // Another plan: its own ticks, from its own first open step.
    const its = readDone(plan);
    setShownPlan(plan);
    setDone(its);
    setStepIndex(firstOpenStep(QUICK_DRAW_STEPS, context, its));
  }
  const isStepDone = (s: { id: string; done?: (ctx: GuideContext, start: GuideContext) => boolean }) =>
    done.has(s.id) || (PLAN_STEPS.has(s.id) && !!s.done?.(context, context));
  const [spot, setSpot] = useState<string | null>(null);
  const [toolQuery, setToolQuery] = useState('');
  const assistant = useSyncExternalStore(subscribeDrawAssistant, activeDrawAssistant);
  /* Only call it Ask AI when a real AI is listening; otherwise it is keyword quick actions. */
  const aiLabel = assistant.ai ? 'Ask AI' : 'Quick actions';
  const stepStart = useRef<GuideContext>(context);
  const step = QUICK_DRAW_STEPS[stepIndex]!;

  useEffect(() => {
    if (open) {
      try {
        localStorage.setItem(GUIDE_SEEN_KEY, '1');
      } catch {
        /* storage unavailable: the launcher keeps its dot, nothing else */
      }
    }
  }, [open]);

  // Arriving on a step records the editor state it is measured against.
  useEffect(() => {
    stepStart.current = context;
    // Only on arrival: `context` here is the value then. Opening the Guide is
    // arriving too, or work done while it was closed would tick a step.
  }, [stepIndex, plan, open]);

  const markDone = useCallback((id: string) => {
    setDone((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      writeDone(plan, next);
      return next;
    });
  }, [plan]);

  // Tick the current step as soon as the editor shows it happened, then move
  // on after a beat so the tick is seen.
  const [autoDone, setAutoDone] = useState<number | null>(null);
  useEffect(() => {
    if (!open || done.has(step.id)) return;
    if (step.done?.(context, stepStart.current)) {
      markDone(step.id);
      setAutoDone(stepIndex);
    }
  }, [open, context, step, stepIndex, done, markDone]);
  useEffect(() => {
    if (autoDone == null) return;
    const timer = window.setTimeout(() => {
      setAutoDone(null);
      setStepIndex((current) =>
        current === autoDone && current < QUICK_DRAW_STEPS.length - 1 ? current + 1 : current,
      );
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [autoDone]);

  // Spotlight follows the current step on the Quick draw tab.
  useEffect(() => {
    if (!open) setSpot(null);
    else if (tab === 'quick') setSpot(step.target ?? null);
    else setSpot(null);
  }, [open, tab, step]);

  const act = useCallback(
    (action: GuideAction | undefined) => {
      if (!action) return;
      if (action.kind === 'command') {
        onRunCommand(action.id);
        // "Search door" is what comes next, so typing must land in the search.
        if (action.id === 'insert.open') focusGearSearch();
        return;
      }
      let el = document.querySelector(action.selector);
      if (!el) {
        // Folded away behind "More tools": open that first.
        const more = document.querySelector<HTMLButtonElement>(`${MORE_TOOLS}[aria-expanded="false"]`);
        if (more) flushSync(() => more.click());
        el = document.querySelector(action.selector);
      }
      if (el instanceof HTMLButtonElement && !el.disabled) el.click();
      else if (el instanceof HTMLButtonElement) notify('That tool is not available yet. Open a plan with a room first.');
      else notify('Open a plan first, then try again.');
    },
    [onRunCommand, notify],
  );

  if (!open) return null;

  const doneCount = QUICK_DRAW_STEPS.filter(isStepDone).length;

  return (
    <>
      <Spotlight selector={spot} />
      <aside
        className="gp-guide"
        role="complementary"
        aria-label="Guide"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="gp-guide-head">
          <strong>Guide</strong>
          <div className="gp-guide-tabs" role="tablist" aria-label="Guide sections">
            {(
              [
                ['quick', 'Quick draw'],
                ['tools', 'All tools'],
                ['ai', aiLabel],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'is-on' : ''}
                onClick={() => onTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="gp-guide-close" aria-label="Close guide" onClick={onClose}>
            <IconClose size={14} />
          </button>
        </header>

        {tab === 'quick' && (
          <div className="gp-guide-body">
            <p className="gp-guide-intro">
              Redraw a sectioned ballroom in {QUICK_DRAW_STEPS.length} steps: room, airwalls, doors, labels,
              fixtures, dimensions, print.
            </p>
            <div className="gp-guide-progress" aria-label={`${doneCount} of ${QUICK_DRAW_STEPS.length} steps done`}>
              <span style={{ width: `${(doneCount / QUICK_DRAW_STEPS.length) * 100}%` }} />
            </div>
            <ol className="gp-guide-steps">
              {QUICK_DRAW_STEPS.map((s, i) => {
                const current = i === stepIndex;
                const isDone = isStepDone(s);
                return (
                  <li key={s.id} className={`${current ? 'is-current' : ''}${isDone ? ' is-done' : ''}`}>
                    <button
                      type="button"
                      className="gp-guide-step-head"
                      aria-expanded={current}
                      onClick={() => setStepIndex(i)}
                    >
                      <span className="gp-guide-step-num" aria-hidden>
                        {isDone ? <IconCheck size={12} /> : i + 1}
                      </span>
                      <span className="gp-guide-step-title">{s.title}</span>
                      {s.shortcut && <kbd>{keys(s.shortcut)}</kbd>}
                    </button>
                    {current && (
                      <div className="gp-guide-step-body">
                        <p>{keys(s.body)}</p>
                        {s.tips && (
                          <ul>
                            {s.tips.map((tip) => (
                              <li key={tip}>{keys(tip)}</li>
                            ))}
                          </ul>
                        )}
                        <div className="gp-guide-actions">
                          {s.action && (
                            <button type="button" className="gp-guide-primary" onClick={() => act(s.action)}>
                              {s.actionLabel ?? 'Show me'}
                            </button>
                          )}
                          {isDone ? null : (
                            <button type="button" onClick={() => markDone(s.id)}>
                              Mark done
                            </button>
                          )}
                          <span className="gp-guide-spacer" />
                          <button type="button" disabled={i === 0} onClick={() => setStepIndex(i - 1)}>
                            Back
                          </button>
                          <button
                            type="button"
                            disabled={i === QUICK_DRAW_STEPS.length - 1}
                            onClick={() => setStepIndex(i + 1)}
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <footer className="gp-guide-foot">
              <button type="button" onClick={() => onTab('ai')}>
                Rather type what you want? Try {aiLabel.toLowerCase()} →
              </button>
              {doneCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDone(new Set());
                    setStepIndex(0);
                    writeDone(plan, new Set());
                  }}
                >
                  Start over
                </button>
              )}
            </footer>
          </div>
        )}

        {tab === 'tools' && (
          <ToolTour
            query={toolQuery}
            onQuery={setToolQuery}
            onShow={(selector) => setSpot(selector)}
            onTry={act}
            keys={keys}
          />
        )}

        {tab === 'ai' && <AskAi context={context} onRunCommand={onRunCommand} notify={notify} onConnectAi={onConnectAi} />}
      </aside>
    </>
  );
}

function ToolTour({
  query,
  onQuery,
  onShow,
  onTry,
  keys,
}: {
  keys: (text: string) => string;
  query: string;
  onQuery: (q: string) => void;
  onShow: (selector: string | null) => void;
  onTry: (action: GuideAction | undefined) => void;
}) {
  const q = query.trim().toLowerCase();
  const groups = useMemo(
    () =>
      TOOL_TOUR.map((group) => ({
        ...group,
        tools: q
          ? group.tools.filter((t) => `${t.name} ${t.what}`.toLowerCase().includes(q))
          : group.tools,
      })).filter((group) => group.tools.length),
    [q],
  );
  return (
    <div className="gp-guide-body">
      <label className="gp-guide-search">
        <IconSearch size={13} />
        <input
          aria-label="Find a tool"
          placeholder="Find a tool: door, circle, measure…"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
        />
      </label>
      {groups.map((group) => (
        <section key={group.id} className="gp-guide-group">
          <h3>{group.title}</h3>
          <p>{group.blurb}</p>
          <ul>
            {group.tools.map((tool) => (
              <li
                key={tool.id}
                onMouseEnter={() => onShow(tool.target ?? null)}
                onMouseLeave={() => onShow(null)}
                onFocus={() => onShow(tool.target ?? null)}
              >
                <div>
                  <strong>{tool.name}</strong>
                  {tool.shortcut && <kbd>{keys(tool.shortcut)}</kbd>}
                  <small>{keys(tool.what)}</small>
                </div>
                {tool.action && (
                  <button type="button" onClick={() => onTry(tool.action)} aria-label={`Try ${tool.name}`}>
                    Try
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!groups.length && <p className="gp-guide-empty">No tool matches “{query}”. Try {keys('⌘K')} to search every command.</p>}
    </div>
  );
}

const EXAMPLES = [
  'Dimension the room',
  'Seating for 200 guests in rounds',
  'Build a stage on the short wall',
  'Add a double door',
];

interface AiTurn {
  prompt: string;
  result?: DrawAssistResult;
  pending?: boolean;
}

function AskAi({
  context,
  onRunCommand,
  notify,
  onConnectAi,
}: {
  onConnectAi?: () => void;
  context: GuideContext;
  onRunCommand: (id: CommandId) => void;
  notify: (message: string) => void;
}) {
  const assistant = useSyncExternalStore(subscribeDrawAssistant, activeDrawAssistant);
  const [prompt, setPrompt] = useState('');
  const [turns, setTurns] = useState<AiTurn[]>([]);
  const busy = turns.some((t) => t.pending);

  const send = async (text: string) => {
    const clean = text.trim();
    if (!clean || busy) return;
    setPrompt('');
    setTurns((prev) => [...prev, { prompt: clean, pending: true }]);
    let result: DrawAssistResult;
    try {
      result = await assistant.draw(
        { prompt: clean, context, source: 'guide' },
        { runCommand: onRunCommand, notify },
      );
    } catch (error) {
      result = { ok: false, summary: error instanceof Error ? error.message : String(error) };
    }
    setTurns((prev) => prev.map((t) => (t.pending && t.prompt === clean ? { prompt: clean, result } : t)));
  };

  return (
    <div className="gp-guide-body gp-guide-ai">
      <p className="gp-guide-intro">
        {assistant.ai
          ? 'Describe what you want on the plan and your assistant starts it. Undo reverses anything.'
          : 'Pick an action or type a short request like the ones below. Undo reverses anything.'}
      </p>
      <p className="gp-guide-ai-who">
        {assistant.ai ? (
          <>Using <strong>{assistant.label}</strong></>
        ) : (
          <>
            For anything bigger, connect an AI you already use, like Claude or ChatGPT. It draws in this window.{' '}
            <button type="button" className="gp-guide-link" onClick={() => (onConnectAi ? onConnectAi() : onRunCommand('settings.open'))}>
              Connect your AI
            </button>
          </>
        )}
      </p>
      <div className="gp-guide-chips">
        {EXAMPLES.map((example) => (
          <button key={example} type="button" disabled={busy} onClick={() => void send(example)}>
            {example}
          </button>
        ))}
      </div>
      <ol className="gp-guide-ai-log" aria-live="polite">
        {turns.map((turn, i) => (
          <li key={`${i}-${turn.prompt}`}>
            <p className="gp-guide-ai-prompt">{turn.prompt}</p>
            {turn.pending ? (
              <p className="gp-guide-ai-pending">Working…</p>
            ) : (
              <>
                <p className={turn.result?.ok ? 'gp-guide-ai-ok' : 'gp-guide-ai-miss'}>{turn.result?.summary}</p>
                {turn.result?.next?.length ? (
                  <ul>
                    {turn.result.next.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ol>
      <form
        className="gp-guide-ai-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(prompt);
        }}
      >
        <textarea
          aria-label={assistant.ai ? 'Describe what to draw' : 'Type a quick action'}
          placeholder={
            assistant.ai ? 'e.g. Split the ballroom into sections A to H with airwalls' : 'e.g. Seating for 150 guests in rounds'
          }
          value={prompt}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send(prompt);
            }
          }}
        />
        <button type="submit" className="gp-guide-primary" disabled={busy || !prompt.trim()}>
          {assistant.ai ? 'Draw it' : 'Run'}
        </button>
      </form>
    </div>
  );
}
