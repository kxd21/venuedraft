/**
 * Front and Side line art for the small gear in format/small-gear.ts, in the
 * same frame as elevation-profiles.ts and at the same heights and proportions
 * as the 3D looks in gear3d/props.ts.
 */

import type { SmallGearKind } from '../../format/small-gear.js';
import { UNITS_PER_INCH } from '../../format/units.js';
import type { ProfileOp } from './elevation-profiles.js';

const IN = UNITS_PER_INCH;
const FT = 12 * IN;

const poly = (...pts: number[]): ProfileOp => ({ k: 'shape', pts, fill: 'sheet' });
const rect = (x0: number, y0: number, x1: number, y1: number): ProfileOp => poly(x0, y0, x1, y0, x1, y1, x0, y1);
const thin = (...pts: number[]): ProfileOp => ({ k: 'line', pts, thin: true });

export function smallGearProfile(kind: SmallGearKind, span: number, across: number, h: number, facing: 'front' | 'side'): ProfileOp[] {
  const mid = span / 2;
  // Long gear can be drawn either way round: across the view, or end-on.
  const long = span >= across;
  switch (kind) {
    case 'stanchion': {
      const base = Math.min(span, across, 14 * IN) / 2;
      return [
        poly(mid - base, 0, mid + base, 0, mid + base, 0.6 * IN, mid + 1.4 * IN, 1.4 * IN, mid - 1.4 * IN, 1.4 * IN, mid - base, 0.6 * IN),
        rect(mid - 1 * IN, 1.4 * IN, mid + 1 * IN, h - 2 * IN),
        rect(mid - 1.4 * IN, h - 3.6 * IN, mid + 1.4 * IN, h - 2.6 * IN),
        { k: 'circle', cx: mid, cy: h - 1.2 * IN, r: 1.2 * IN, fill: 'sheet' },
      ];
    }
    case 'stanchion-rope': {
      const r = 0.75 * IN;
      const sag = Math.min(Math.max(span, across) * 0.18, 14 * IN);
      if (!long) return [rect(mid - r, h - sag - 2 * r, mid + r, h)];
      const under: number[] = [];
      const over: number[] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 6 - 1;
        const y = h - 2 * r - sag * (1 - t * t);
        under.push(mid + mid * t, y);
        over.unshift(mid + mid * t, y + 2 * r);
      }
      return [poly(...under, ...over)];
    }
    case 'laptop': {
      const base = 0.6 * IN;
      if (facing === 'front') {
        const w = Math.min(span, 14 * IN) / 2;
        return [rect(mid - w, 0, mid + w, base), rect(mid - w, base, mid + w, h), thin(mid - w + 0.5 * IN, base + 0.6 * IN, mid + w - 0.5 * IN, base + 0.6 * IN, mid + w - 0.5 * IN, h - 0.5 * IN, mid - w + 0.5 * IN, h - 0.5 * IN, mid - w + 0.5 * IN, base + 0.6 * IN)];
      }
      const lean = (h - base) * Math.tan((12 * Math.PI) / 180);
      const d = Math.max(Math.min(span - lean, 10 * IN), 3 * IN);
      const x0 = mid - (d + lean) / 2;
      const hinge = x0 + d;
      return [rect(x0, 0, hinge, base), poly(hinge - 0.3 * IN, base, hinge, base, hinge + lean, h, hinge + lean - 0.3 * IN, h)];
    }
    case 'desk-monitor': {
      const panel = h * 0.75;
      const foot = Math.min(span, 9 * IN) / 2;
      if (facing === 'front') {
        const w = Math.min(span, (panel * 16) / 9) / 2;
        return [rect(mid - foot, 0, mid + foot, 0.5 * IN), rect(mid - 1 * IN, 0.5 * IN, mid + 1 * IN, h - panel), rect(mid - w, h - panel, mid + w, h), thin(mid - w + 0.4 * IN, h - panel + 0.4 * IN, mid + w - 0.4 * IN, h - panel + 0.4 * IN, mid + w - 0.4 * IN, h - 0.4 * IN, mid - w + 0.4 * IN, h - 0.4 * IN, mid - w + 0.4 * IN, h - panel + 0.4 * IN)];
      }
      return [rect(mid - foot, 0, mid + foot, 0.5 * IN), rect(mid + 0.5 * IN, 0.5 * IN, mid + 1.5 * IN, h - panel / 2), rect(mid - 1 * IN, h - panel, mid + 0.5 * IN, h)];
    }
    case 'road-case': {
      const wheel = h >= 18 * IN ? 4.5 * IN : 0;
      const edge = Math.min(1.2 * IN, span * 0.08);
      const seam = wheel + (h - wheel) * 0.72;
      const ops: ProfileOp[] = [];
      if (wheel) for (const x of [4 * IN, span - 4 * IN]) ops.push({ k: 'circle', cx: x, cy: wheel / 2, r: wheel / 2, fill: 'sheet' });
      ops.push(rect(0, wheel, span, h));
      ops.push(thin(edge, wheel, edge, h), thin(span - edge, wheel, span - edge, h), thin(0, wheel + edge, span, wheel + edge), thin(0, h - edge, span, h - edge));
      ops.push(thin(0, seam, span, seam), thin(0, seam + edge, span, seam + edge));
      if (facing === 'front') for (const x of span > 2 * FT ? [span * 0.2, span * 0.8] : [mid]) ops.push(rect(x - 2 * IN, seam - 1.5 * IN, x + 2 * IN, seam + 2.5 * IN));
      else ops.push(rect(mid - 3.25 * IN, wheel + (h - wheel) * 0.38, mid + 3.25 * IN, wheel + (h - wheel) * 0.38 + 4.5 * IN));
      return ops;
    }
    case 'surround': {
      const ops: ProfileOp[] = [rect(0, 0, span, h)];
      const panels = Math.max(1, Math.round(span / (4 * FT)));
      for (let i = 1; i < panels; i++) ops.push(thin((span * i) / panels, 0, (span * i) / panels, h));
      return ops;
    }
    case 'chain-hoist': {
      const hw = Math.min(span, 11 * IN) / 2;
      return [thin(mid, 0, mid, 4.7 * IN), rect(mid - hw, 4.7 * IN, mid + hw, h), thin(mid - hw, h * 0.6, mid + hw, h * 0.6)];
    }
    case 'cable-ramp': {
      if (long) return [rect(0, 0, span, h), thin(0, h * 0.92, span, h * 0.92)];
      const top = span * 0.21;
      return [poly(0, 0, span, 0, mid + top, h, mid - top, h)];
    }
  }
}
