import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { MAX_ASK, canOpenWithPrompt } from '../../../agent/ask.js';
import { IconCheck, IconClose, IconUndo, IconWarning } from '../icons.js';
import { Select } from '../ui/Select.js';
import { foldActivity } from './activity-log.js';
import { restoreFocus } from '../ui/dialog-focus.js';
import { Sparkle } from './Sparkle.js';
import { suggestions, type AskSituation } from './suggest.js';
import { shortAppName, type AskReply, type Assistant, type AssistantApp } from './useAssistant.js';
import './ai.css';

const api = window.groundplan;

/** "your AI" at the start of a line. */
export const sentence = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

interface Props {
  assistant: Assistant;
  situation: AskSituation;
  draft: string;
  onDraft: (text: string) => void;
  /** Sends the draft to the user's AI app. */
  onAsk: (text: string) => Promise<AskReply>;
  onUndoAll: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

/**
 * Ask AI: type what you want, send it to the AI app you already use, watch it
 * work and take it all back in one click.
 *
 * VenueDraft has no AI of its own and says so by naming the app on the button.
 * Before an app is connected the panel has one job: connect one.
 */
export function AskAiPanel({ assistant, situation, draft, onDraft, onAsk, onUndoAll, onOpenSettings, onClose }: Props) {
  const { apps, connected, app, chooseApp, refreshApps, work, undoable, working, heard, restarted, setRestarted, name } = assistant;
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const box = useRef<HTMLTextAreaElement | null>(null);
  // An assistant that is already talking to us needs no pairing (Claude Code,
  // for one, is set up from its own command line).
  const ready = !!app || heard;

  useEffect(() => {
    void refreshApps();
  }, [refreshApps]);
  const panel = useRef<HTMLElement | null>(null);
  const [cameFrom] = useState(() => document.activeElement);
  useEffect(() => {
    if (ready) box.current?.focus();
    else panel.current?.focus();
  }, [ready]);
  // Closing it while typing in it puts the keyboard back where it was.
  useLayoutEffect(
    () => () => {
      const now = document.activeElement;
      if (now?.closest('.ask-ai')) restoreFocus(cameFrom);
    },
    [cameFrom],
  );
  // The notice is about the request that was sent, not the next one.
  useEffect(() => {
    if (draft) setNotice(null);
  }, [draft]);

  const connect = async (target: AssistantApp) => {
    setBusy(target.id);
    setNotice(null);
    try {
      const reply = (await api.agentConnectApp(target.id)) as { ok: boolean; reason?: string };
      if (reply.ok) {
        setRestarted(false);
        chooseApp(target.id);
      } else setNotice({ text: reply.reason ?? 'Could not connect. Try Settings.', error: true });
    } catch (error) {
      setNotice({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(null);
      void refreshApps();
    }
  };

  const ask = async () => {
    if (!draft.trim() || busy) return;
    setBusy('ask');
    try {
      const reply = await onAsk(draft);
      if (!reply.ok) setNotice({ text: reply.reason ?? 'That did not work. Try again.', error: true });
      else
        setNotice({
          text:
            reply.how === 'opened' && app
              ? `Ready in ${shortAppName(app)}. Press send there.`
              : `Copied. Paste it into ${app ? shortAppName(app) : name}.`,
        });
    } finally {
      setBusy(null);
    }
  };

  const found = apps.filter((a) => a.installed || a.stale);
  const offered = found.length ? found : apps.slice(0, 3);
  const folded = foldActivity(work).slice(-3).reverse();
  const target = app ? shortAppName(app) : name;

  return (
    <aside
      ref={panel}
      tabIndex={-1}
      className="ask-ai"
      role="complementary"
      aria-label="Ask AI"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="ask-ai-head">
        <Sparkle size={16} />
        <strong>Ask AI</strong>
        {ready && (
          <span className={`ask-ai-state${working ? ' is-working' : ''}`} role="status">
            {working ? `${sentence(name)} is working` : heard ? `${sentence(name)} is connected` : `Set up with ${target}`}
          </span>
        )}
        <button type="button" className="ask-ai-close" aria-label="Close Ask AI" onClick={onClose}>
          <IconClose size={14} />
        </button>
      </header>

      <div className="ask-ai-body">
        {!ready ? (
          <section className="ask-ai-connect" aria-label="Connect your AI app">
            <h2>Let your AI draw it</h2>
            <p>Connect the AI app you already use. No API key.</p>
            <ul>
              {offered.map((a) => (
                <li key={a.id}>
                  <span>
                    <strong>{a.label}</strong>
                    <small>{a.stale ? 'Connected to another copy' : a.installed ? 'On this computer' : 'Not found on this computer'}</small>
                  </span>
                  <button
                    type="button"
                    className={a.installed || a.stale ? 'btn-primary' : 'btn-outline'}
                    aria-label={`Connect ${a.label}`}
                    disabled={busy != null}
                    onClick={() => void connect(a)}
                  >
                    {busy === a.id ? 'Connecting…' : 'Connect'}
                  </button>
                </li>
              ))}
            </ul>
            {notice?.error && <p className="ask-ai-notice is-error" role="alert">{notice.text}</p>}
            <button type="button" className="ask-ai-link" onClick={onOpenSettings}>
              Other AI apps and setup
            </button>
            {draft.trim() && <p className="ask-ai-kept">Your request is kept: “{draft.trim().slice(0, 120)}”</p>}
          </section>
        ) : (
          <>
            {!restarted && app && (
              <div className="ask-ai-restart" role="note">
                <span>
                  <strong>One last step.</strong> {app.finish}
                </span>
                <button type="button" className="btn-outline" onClick={() => setRestarted(true)}>
                  Done
                </button>
              </div>
            )}
            <form
              className="ask-ai-form"
              onSubmit={(event) => {
                event.preventDefault();
                void ask();
              }}
            >
              <textarea
                ref={box}
                aria-label="What should your AI do?"
                placeholder={situation.selected ? `What should change about ${situation.selected === 1 ? 'this' : 'these'}?` : situation.hasDoc ? 'What should change on this plan?' : 'Describe the room you need'}
                value={draft}
                maxLength={MAX_ASK}
                rows={2}
                onChange={(event) => onDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void ask();
                  }
                }}
              />
              <div className="ask-ai-form-foot">
                <small>
                  {situation.selected
                    ? `About the ${situation.selected === 1 ? 'selected item' : `${situation.selected.toLocaleString()} selected items`}`
                    : situation.hasDoc
                      ? 'About this plan'
                      : 'Starts a new plan'}
                </small>
                {connected.length > 1 && (
                  <Select aria-label="AI app" value={app?.id ?? ''} onChange={(event) => chooseApp(event.target.value)}>
                    {connected.map((a) => (
                      <option key={a.id} value={a.id}>
                        {shortAppName(a)}
                      </option>
                    ))}
                  </Select>
                )}
                <button type="submit" className="btn-primary" disabled={!draft.trim() || busy != null}>
                  {app && canOpenWithPrompt(app.id) ? `Ask ${target}` : `Copy for ${target}`}
                </button>
              </div>
            </form>
            {notice && (
              <p className={`ask-ai-notice${notice.error ? ' is-error' : ''}`} role={notice.error ? 'alert' : 'status'}>
                {!notice.error && <IconCheck size={13} />}
                {notice.text}
              </p>
            )}

            {folded.length > 0 && (
              <section className="ask-ai-log" aria-label="What your AI did">
                <header>
                  <h3>What {name} did</h3>
                  {undoable > 0 && (
                    <button type="button" className="btn-outline" onClick={onUndoAll} disabled={working}>
                      <IconUndo size={13} />
                      {undoable === 1 ? 'Undo change' : `Undo all ${undoable}`}
                    </button>
                  )}
                </header>
                <ol>
                  {folded.map((entry) => (
                    <li
                      key={entry.id}
                      className={`${entry.running ? 'is-running' : ''}${entry.changes ? ' is-change' : ''}${entry.ok ? '' : ' is-failed'}${entry.undone ? ' is-undone' : ''}`}
                    >
                      <span className="ask-ai-log-mark" aria-hidden>
                        {entry.ok ? null : <IconWarning size={12} />}
                      </span>
                      <span>
                        {entry.label}
                        {entry.running ? '…' : ''}
                        {entry.count > 1 && <em> ×{entry.count}</em>}
                        {entry.undone && <em> (undone)</em>}
                        {!entry.ok && <small>Didn’t work: {entry.reason}</small>}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <section className="ask-ai-ideas" aria-label="Ideas">
              <h3>Try</h3>
              <ul>
                {suggestions(situation).map((idea) => (
                  <li key={idea.title}>
                    <button
                      type="button"
                      title={idea.ask}
                      onClick={() => {
                        onDraft(idea.ask);
                        box.current?.focus();
                      }}
                    >
                      {idea.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>

      {ready && (
        <footer className="ask-ai-foot">
          <button type="button" className="ask-ai-link" onClick={onOpenSettings}>
            Manage AI apps
          </button>
        </footer>
      )}
    </aside>
  );
}
