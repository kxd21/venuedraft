/**
 * Over the plan while the user's AI is drawing, and just after: who it is,
 * what it is doing, and one click to take it all back.
 */
import { useEffect, useState } from 'react';

import { IconClose } from '../icons.js';
import { sentence } from './AskAiPanel.js';
import { Sparkle } from './Sparkle.js';
import type { Assistant } from './useAssistant.js';

/** How long the "made N changes" message stays once the assistant stops. */
const STAY_MS = 20_000;

interface Props {
  assistant: Assistant;
  onUndoAll: () => void;
  onOpen: () => void;
}

export function AssistantPill({ assistant, onUndoAll, onOpen }: Props) {
  const { working, last, name, undoable } = assistant;
  const [shown, setShown] = useState(false);
  const lastId = last?.id ?? 0;

  useEffect(() => {
    if (working) {
      setShown(true);
      return;
    }
    const timer = window.setTimeout(() => setShown(false), STAY_MS);
    return () => window.clearTimeout(timer);
  }, [working, lastId]);

  if (!shown || !last) return null;
  if (!working && !undoable) return null;
  return (
    <div className={`ai-pill-live${working ? ' is-working' : ''}`} role="status">
      <Sparkle size={14} />
      <button type="button" className="ai-pill-live-text" onClick={onOpen} title="Open Ask AI">
        <strong>{sentence(name)}</strong>
        <span>
          {working
            ? last.running
              ? `${last.label}…`
              : last.label
            : `made ${undoable} ${undoable === 1 ? 'change' : 'changes'}`}
        </span>
      </button>
      {!working && (
        <>
          <button type="button" className="ai-pill-live-undo" onClick={onUndoAll}>
            Undo all
          </button>
          <button type="button" className="ai-pill-live-close" aria-label="Dismiss" onClick={() => setShown(false)}>
            <IconClose size={12} />
          </button>
        </>
      )}
    </div>
  );
}
