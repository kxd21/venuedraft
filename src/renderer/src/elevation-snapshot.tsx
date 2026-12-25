/**
 * Front and Side views as pictures, for the crew packet.
 *
 * The elevations are drawn on a canvas by ElevationCanvas. To print them the
 * same component is mounted off screen on a white sheet, painted once, and
 * read back as PNG, so the packet shows exactly what the Front and Side tabs
 * show.
 */

import { createRoot } from 'react-dom/client';

import type { UnitSystem } from '../../format/units.js';
import type { PlanSide } from './show-side.js';
import { ElevationCanvas, type ElevationItem, type ElevationRoom } from './ElevationCanvas.js';

const nextPaint = () =>
  new Promise<void>((resolve) => {
    // A window in the background may never paint; don't wait for it forever.
    const timer = setTimeout(resolve, 250);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    });
  });

export async function elevationPictures(options: {
  items: ElevationItem[];
  room: ElevationRoom | null;
  units: UnitSystem;
  /** The side of the page the audience is on, as in the Front and Side tabs. */
  audience: PlanSide;
  inventory?: Array<{ name: string; view?: string | null }>;
  width?: number;
  height?: number;
}): Promise<Array<{ label: string; dataUrl: string }>> {
  const items = options.items;
  if (!items.length && !options.room) return [];
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${options.width ?? 1800}px;height:${options.height ?? 720}px;pointer-events:none;`;
  document.body.appendChild(host);
  const out: Array<{ label: string; dataUrl: string }> = [];
  try {
    for (const view of ['front', 'side'] as const) {
      const root = createRoot(host);
      root.render(
        <ElevationCanvas
          items={items}
          planView={view}
          paper
          audience={options.audience}
          room={options.room}
          selectedIds={[]}
          units={options.units}
          onSelect={() => undefined}
          inventory={options.inventory}
        />,
      );
      await nextPaint();
      await nextPaint();
      const canvas = host.querySelector('canvas');
      if (canvas && canvas.width > 1) out.push({ label: view === 'front' ? 'Front view' : 'Side view', dataUrl: canvas.toDataURL('image/png') });
      root.unmount();
    }
  } finally {
    host.remove();
  }
  return out;
}
