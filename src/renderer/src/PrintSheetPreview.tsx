/**
 * The sheet that will print, drawn by the page the PDF is made from.
 *
 * The preview used to be its own sketch of a sheet: a different frame, no
 * legend, one page whatever the scale, and cut off at the bottom in portrait.
 * It shows the real page now, shrunk whole into the space there is.
 */
import { useEffect, useRef, useState } from 'react';
import type { BuiltSheets } from '../../format/print-sheet.js';

const CSS_INCH = 96;

export function PrintSheetPreview({ sheets }: { sheets: BuiltSheets }) {
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [page, setPage] = useState(0);
  const total = sheets.layout.pages.length;
  const at = Math.min(page, total - 1);
  // The sheet buttons get a strip of their own, so they never cover the title block.
  const strip = total > 1 ? 40 : 0;

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => setRoom({ width: element.clientWidth - 24, height: element.clientHeight - 24 - strip });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [strip]);

  // A frame handed a second page while it is still loading the first keeps the
  // first: the window opened on a landscape sheet inside a portrait outline.
  // Each page gets a frame of its own.
  const html = sheets.page(at);
  const shown = useRef({ html, id: 0 });
  if (shown.current.html !== html) shown.current = { html, id: shown.current.id + 1 };

  const width = sheets.pageWidth * CSS_INCH;
  const height = sheets.pageHeight * CSS_INCH;
  const scale = Math.max(0.05, Math.min(room.width / width, room.height / height));

  return (
    <div className="print-preview-stage" ref={stage} style={{ paddingBottom: strip || undefined }}>
      <div className="print-sheet" style={{ width: width * scale, height: height * scale }}>
        <iframe
          key={shown.current.id}
          title={`Sheet ${at + 1} of ${total}`}
          sandbox=""
          tabIndex={-1}
          srcDoc={html}
          style={{ width, height, transform: `scale(${scale})` }}
        />
      </div>
      {total > 1 && (
        <div className="print-pager" role="group" aria-label="Sheets">
          <button type="button" aria-label="Previous sheet" disabled={at === 0} onClick={() => setPage(at - 1)}>
            ‹
          </button>
          <span aria-live="polite">
            Sheet {at + 1} of {total}
          </span>
          <button type="button" aria-label="Next sheet" disabled={at === total - 1} onClick={() => setPage(at + 1)}>
            ›
          </button>
        </div>
      )}
    </div>
  );
}
