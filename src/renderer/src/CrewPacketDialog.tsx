/**
 * Crew packet: one PDF for the crew, or the pull sheet on its own.
 *
 * Calm by default: every part that has content is ticked, the company name is
 * remembered, and the one main button saves the PDF. Parts with nothing to
 * show (no patch list yet) say so instead of printing an empty page.
 */

import { useEffect, useState } from 'react';

import SheetHeader from './SheetHeader.js';
import { IconPrint } from './icons.js';
import { planTitle } from './plan-title.js';

export type PacketPart = 'cover' | 'info' | 'plan' | 'elevations' | 'signal-flow' | 'patch' | 'pull-sheet';

const PARTS: Array<{ id: PacketPart; label: string; hint: string }> = [
  { id: 'cover', label: 'Cover', hint: 'Show, dates and venue' },
  { id: 'info', label: 'Show info', hint: 'Dates, venue, contacts and notes from Show setup' },
  { id: 'plan', label: 'Plan', hint: 'The floor plan with a title block' },
  { id: 'elevations', label: 'Front and Side', hint: 'Both elevation views' },
  { id: 'signal-flow', label: 'Signal flow', hint: 'The patch list drawn by area' },
  { id: 'patch', label: 'Patch list', hint: 'Every cable, its length and the stock cable to pull' },
  { id: 'pull-sheet', label: 'Pull sheet', hint: 'Company layout, with sub-rent counts and weight' },
];

interface Props {
  planName: string;
  /** Cables in the plan's patch list; signal flow and patch list need some. */
  cables: number;
  busy: boolean;
  onClose: () => void;
  onExport: (sections: PacketPart[], company: string) => void;
  onPullSheet: (company: string) => void;
  loadCompany: () => Promise<string>;
}

export default function CrewPacketDialog({ planName, cables, busy, onClose, onExport, onPullSheet, loadCompany }: Props) {
  const needsCables = (id: PacketPart) => id === 'signal-flow' || id === 'patch';
  // Every part starts ticked; parts with nothing to show are left out when saving.
  const [picked, setPicked] = useState<Set<PacketPart>>(() => new Set(PARTS.map((p) => p.id)));
  const [company, setCompany] = useState('');

  useEffect(() => {
    let live = true;
    void loadCompany()
      .then((c) => {
        if (live) setCompany((current) => current || c);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // Once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: PacketPart) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const sections = PARTS.map((p) => p.id).filter((id) => picked.has(id) && !(needsCables(id) && cables === 0));

  return (
    <div className="sheet-backdrop" role="presentation" onClick={() => !busy && onClose()}>
      <div
        className="sheet crew-packet-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crew-packet-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onClose();
        }}
      >
        <SheetHeader
          eyebrow="Export"
          title="Crew packet"
          titleId="crew-packet-title"
          subtitle={`One PDF for the crew from ${planTitle(planName)}.`}
          mark={<IconPrint size={18} />}
          onClose={onClose}
          closeDisabled={busy}
        />
        <div className="sheet-body">
          <div className="field">
            <label htmlFor="cp-company">Company</label>
            <input
              id="cp-company"
              value={company}
              maxLength={80}
              placeholder="Printed on the cover and pull sheet"
              disabled={busy}
              onChange={(e) => setCompany(e.target.value)}
            />
          </div>
          <fieldset className="crew-packet-parts">
            <legend>Include</legend>
            {PARTS.map((part) => {
              const empty = needsCables(part.id) && cables === 0;
              return (
                <label key={part.id} className={`check-row${empty ? ' is-empty' : ''}`}>
                  <input
                    type="checkbox"
                    checked={picked.has(part.id) && !empty}
                    disabled={busy || empty}
                    onChange={() => toggle(part.id)}
                  />
                  <span>
                    <strong>{part.label}</strong>
                    <small>{empty ? 'Add a patch list in Cable mode first' : part.hint}</small>
                  </span>
                </label>
              );
            })}
          </fieldset>
        </div>
        <div className="sheet-actions crew-packet-actions">
          <button type="button" disabled={busy} onClick={() => onPullSheet(company)}>
            Pull sheet only…
          </button>
          <span className="crew-packet-spacer" />
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || sections.length === 0}
            onClick={() => onExport(sections, company)}
          >
            {busy ? 'Making PDF…' : 'Save PDF…'}
          </button>
        </div>
      </div>
    </div>
  );
}
