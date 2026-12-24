/**
 * The user's own AI, as the window sees it: which apps are connected, whether
 * one is working right now, and what it did. One hook feeds the title bar
 * button, the pill over the plan and the Ask AI panel, so they always agree.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { AgentActivity, AgentActivityState } from '../../../agent/activity.js';
import { SHORT_APP_NAMES } from '../../../agent/ask.js';

const api = window.groundplan;

export interface AssistantApp {
  id: string;
  label: string;
  installed: boolean;
  connected: boolean;
  stale: boolean;
  finish: string;
}

export interface AskReply {
  ok: boolean;
  how?: 'opened' | 'copied';
  reason?: string;
  message?: string;
}

const APP_KEY = 'venuedraft.ai.app';
/** Same key Settings uses: "I've restarted it". */
export const RESTARTED_KEY = 'groundplan.ai.restarted';
/** Assistants pause to think between calls; this long still counts as working. */
const WORKING_MS = 6000;

export const shortAppName = (app: Pick<AssistantApp, 'id' | 'label'>): string => SHORT_APP_NAMES[app.id] ?? app.label;

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* only the remembered choice is lost */
  }
}

/** `planRevision` changes with every edit, so "Undo all" goes stale when the user edits on top. */
export function useAssistant(planRevision: unknown) {
  const [apps, setApps] = useState<AssistantApp[]>([]);
  const [activity, setActivity] = useState<AgentActivityState>({ recent: [], undoable: 0 });
  const [working, setWorking] = useState(false);
  const [chosen, setChosen] = useState(() => stored(APP_KEY));
  const [restarted, setRestartedState] = useState(() => stored(RESTARTED_KEY) === '1');
  const seen = useRef(0);
  const quiet = useRef<number | undefined>(undefined);

  const refreshApps = useCallback(async () => {
    try {
      const pairing = (await api.agentPairing()) as { apps?: AssistantApp[] };
      setApps(pairing.apps ?? []);
    } catch {
      /* no pairing information: the panel offers Settings */
    }
    // Settings can change this too.
    setRestartedState(stored(RESTARTED_KEY) === '1');
  }, []);

  useEffect(() => {
    void refreshApps();
    return api.onAgentActivity((raw) => {
      const state = raw as AgentActivityState;
      setActivity(state);
      const latest = state.recent.at(-1);
      // "Undo all" reports here too, with nothing new to show.
      const moved = latest && (latest.running || latest.id !== seen.current);
      if (!moved || latest.tool === 'get_app_info') return;
      if (!latest.running) seen.current = latest.id;
      setWorking(true);
      window.clearTimeout(quiet.current);
      if (!latest.running) quiet.current = window.setTimeout(() => setWorking(false), WORKING_MS);
    });
  }, [refreshApps]);
  useEffect(() => () => window.clearTimeout(quiet.current), []);

  useEffect(() => {
    let live = true;
    api
      .agentActivity()
      .then((state) => live && setActivity(state as AgentActivityState))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [planRevision]);

  const connected = useMemo(() => apps.filter((app) => app.connected), [apps]);
  const app = connected.find((a) => a.id === chosen) ?? connected[0] ?? null;
  // Saying hello is not work: it proves the connection but is not listed.
  const heard = activity.recent.some((entry) => entry.client || entry.tool !== 'get_app_info');
  const client = activity.recent.at(-1)?.client;
  const work = useMemo(() => activity.recent.filter((entry) => entry.tool !== 'get_app_info'), [activity]);
  const last: AgentActivity | undefined = work.at(-1);

  return {
    apps,
    connected,
    /** Where requests go. */
    app,
    chooseApp: useCallback((id: string) => {
      setChosen(id);
      store(APP_KEY, id);
    }, []),
    refreshApps,
    /** Its calls so far, oldest first. */
    work,
    undoable: activity.undoable,
    last,
    working,
    /** An assistant has made at least one call since the app started. */
    heard,
    restarted: restarted || heard,
    setRestarted: useCallback((value: boolean) => {
      setRestartedState(value);
      store(RESTARTED_KEY, value ? '1' : null);
    }, []),
    /** "Claude", from the assistant itself, else from the app it is paired with. Fits mid-sentence. */
    name: client ?? (app ? shortAppName(app) : 'your AI'),
  };
}

export type Assistant = ReturnType<typeof useAssistant>;
