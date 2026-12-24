/**
 * Template library: ready-made rooms (theater, classroom, banquet, general
 * session) and the ones you save, each with its stage, seating, gear and an
 * optional cable package.
 *
 * Templates are the layout kits underneath (src/inventory/layout-kits.ts);
 * this is the place to browse, apply, save and remove them. Applying fits the
 * template to the open room; its cable package joins the plan's patch list.
 */

import { useMemo, useState } from 'react';

import SheetHeader from './SheetHeader.js';
import type { ShowKitInfo } from './ShowSetupPanel.js';

interface Props {
  kits: ShowKitInfo[];
  busy: boolean;
  canApply: boolean;
  canSave: boolean;
  onClose: () => void;
  onApply: (kitId: string, includeCables: boolean) => void;
  onSave: (name: string) => void;
  onDelete: (kit: ShowKitInfo) => void;
  onImport: () => void;
}

const SETUP_ORDER = ['General Session', 'Theater', 'Classroom', 'Banquet', 'Boardroom', 'Arena', 'Other'];

export default function TemplateLibrary({ kits, busy, canApply, canSave, onClose, onApply, onSave, onDelete, onImport }: Props) {
  const [selected, setSelected] = useState('');
  const [withCables, setWithCables] = useState(true);
  const [naming, setNaming] = useState<string | null>(null);

  const groups = useMemo(() => {
    const by = new Map<string, ShowKitInfo[]>();
    for (const kit of kits) {
      const key = kit.setup && SETUP_ORDER.includes(kit.setup) ? kit.setup : kit.setup || 'Other';
      by.set(key, [...(by.get(key) ?? []), kit]);
    }
    const rank = (setup: string) => {
      const i = SETUP_ORDER.indexOf(setup);
      return i < 0 ? SETUP_ORDER.length : i;
    };
    return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]));
  }, [kits]);

  // The list can arrive after the window opens: fall back to the first one.
  const kit = kits.find((k) => k.id === selected) ?? groups[0]?.[1][0];
  const current = kit?.id;
  const facts = (k: ShowKitInfo) =>
    [
      k.chairs ? `${k.chairs.toLocaleString()} chairs` : null,
      k.hasStage ? 'stage' : null,
      k.gear ? `${k.gear} gear` : null,
      k.cables ? `${k.cables} cables` : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="sheet-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <div
        className="sheet template-library-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="template-library-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onClose();
        }}
      >
        <SheetHeader
          eyebrow="Plan"
          title="Templates"
          titleId="template-library-title"
          subtitle="Start a room from a saved setup."
          onClose={onClose}
          closeDisabled={busy}
        />
        <div className="sheet-body template-library-body">
          <div className="template-list" role="listbox" aria-label="Templates">
            {groups.map(([setup, list]) => (
              <section key={setup} className="template-group" role="group" aria-label={setup}>
                <h3 aria-hidden="true">{setup}</h3>
                {list.map((k) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected={k.id === current}
                    key={k.id}
                    className={`template-row${k.id === current ? ' is-selected' : ''}`}
                    onClick={() => setSelected(k.id)}
                    onDoubleClick={() => canApply && !busy && onApply(k.id, withCables)}
                  >
                    <strong>{k.name}</strong>
                    <small>{facts(k) || 'Empty'}</small>
                  </button>
                ))}
              </section>
            ))}
            {!kits.length && <p className="field-help">No templates yet.</p>}
          </div>
          <div className="template-detail">
            {kit ? (
              <>
                <h3>{kit.name}</h3>
                <p className="template-facts">{facts(kit)}</p>
                {kit.description && <p className="field-help">{kit.description}</p>}
                {(kit.cables ?? 0) > 0 && (
                  <label className="check-row">
                    <input type="checkbox" checked={withCables} disabled={busy} onChange={(e) => setWithCables(e.target.checked)} />
                    <span>
                      <strong>Add the cable package</strong>
                      <small>{kit.cables} cables join the patch list</small>
                    </span>
                  </label>
                )}
                <div className="template-detail-actions">
                  {kit.source === 'user' && (
                    <button type="button" className="btn-danger" disabled={busy} onClick={() => onDelete(kit)}>
                      Delete
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy || !canApply}
                    title={canApply ? undefined : 'Open an editable plan first'}
                    onClick={() => onApply(kit.id, withCables)}
                  >
                    {busy ? 'Applying…' : 'Apply to this plan'}
                  </button>
                </div>
              </>
            ) : (
              <p className="field-help">Pick a template.</p>
            )}
          </div>
        </div>
        <footer className="sheet-actions template-library-actions">
          {naming === null ? (
            <>
              <button type="button" disabled={busy || !canSave} onClick={() => setNaming('')}>
                Save this plan as a template…
              </button>
              <button type="button" disabled={busy} onClick={onImport}>
                Import…
              </button>
            </>
          ) : (
            <form
              className="template-name-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (naming.trim()) {
                  onSave(naming.trim());
                  setNaming(null);
                }
              }}
            >
              <input
                autoFocus
                aria-label="Template name"
                placeholder="Template name"
                value={naming}
                maxLength={64}
                onChange={(e) => setNaming(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    setNaming(null);
                  }
                }}
              />
              <button type="button" onClick={() => setNaming(null)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={!naming.trim()}>
                Save
              </button>
            </form>
          )}
        </footer>
      </div>
    </div>
  );
}
