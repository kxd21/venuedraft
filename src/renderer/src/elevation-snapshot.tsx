/**
 * Front and Side views as pictures, for the crew packet.
 *
 * The elevations are drawn on a canvas by ElevationCanvas. To print them the
 * same component is mounted off screen on a white sheet, painted once, and
 * read back as PNG, so the packet shows exactly what the Front and Side tabs
 * show.
 */

import { createRoot } from 'react-dom/client';

import type { Scene } from '../../format/scene.js';
import type { UnitSystem } from '../../format/units.js';
import { ElevationCanvas, type ElevationItem, type ElevationRoom } from './ElevationCanvas.js';

/** The standing things on the plan, one box per object, for the elevation views. */
export function elevationItemsFromScene(scene: Scene): ElevationItem[] {
  const byOwner = new Map<number, ElevationItem>();
  for (const prim of scene.primitives) {
    if (prim.layer === 'walls' || prim.layer === 'region' || prim.layer === 'annotation') {
      continue;
    }
    const id = prim.selectId || prim.nodeId;
    if (!id) continue;
    // Flat drawing (bare lines, rectangles, arcs) and cable
    // runs lie on the floor; they have nothing to stand up.
    if (!prim.owner || /^(power|signal) run\b/i.test(prim.owner)) continue;
    const pts = prim.pts;
    if (!pts || pts.length < 4) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    if (!Number.isFinite(minX)) continue;
    const existing = byOwner.get(id);
    const width = Math.max(120, maxX - minX);
    const height = Math.max(120, maxY - minY);
    const next: ElevationItem = {
      id,
      name: prim.owner || prim.cls || `Object ${id}`,
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      width,
      height,
      elevation: existing?.elevation ?? 0,
    };
    if (
      !existing ||
      next.width * next.height > existing.width * existing.height
    ) {
      byOwner.set(id, next);
    }
  }
  return [...byOwner.values()];
}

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
  scene: Scene;
  room: ElevationRoom | null;
  units: UnitSystem;
  inventory?: Array<{ name: string; view?: string | null }>;
  width?: number;
  height?: number;
}): Promise<Array<{ label: string; dataUrl: string }>> {
  const items = elevationItemsFromScene(options.scene);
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
