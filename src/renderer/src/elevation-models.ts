/**
 * Front and Side line art for named gear models (gear-models.ts), drawn in the
 * same frame as elevation-profiles.ts: x from 0 to `span` along the view, y up
 * from the floor, logical units (tenths of an inch). Proportions match the 3D
 * looks in gear3d/models3d.ts, so a MAC Aura PXL reads the same in both.
 */

import { UNITS_PER_INCH } from '../../format/units.js';
import { outlines, showGear } from '../../gear/show-gear.js';
import { gearModel, moverLook, type GearModel, type ModelLook } from './gear-models.js';
import type { ProfileOp } from './elevation-profiles.js';
import { DISTRO, lensRings, moverHead, moverHeight } from './gear3d/models3d-shape.js';

const IN = UNITS_PER_INCH;
const FT = 12 * IN;
const DEG = Math.PI / 180;

const rect = (x0: number, y0: number, x1: number, y1: number, fill?: 'sheet' | 'ink'): ProfileOp => ({ k: 'shape', pts: [x0, y0, x1, y0, x1, y1, x0, y1], ...(fill ? { fill } : {}) });
const thin = (...pts: number[]): ProfileOp => ({ k: 'line', pts, thin: true });
const line = (...pts: number[]): ProfileOp => ({ k: 'line', pts });
const circle = (cx: number, cy: number, r: number, fill?: 'sheet' | 'ink', isThin = false): ProfileOp => ({ k: 'circle', cx, cy, r, ...(fill ? { fill } : {}), ...(isThin ? { thin: true } : {}) });

export interface ModelProfileInput {
  name: string;
  /** Kind the elevation settled on: family looks only apply to moving lights. */
  category: string;
  span: number;
  across: number;
  facing: 'front' | 'side';
  /** A console on a table: drawn without its own desk. */
  mounted?: boolean;
}

/** Adds a named model's line art to `ops`. False when the name has no look of its own. */
export function pushModelProfile(ops: ProfileOp[], input: ModelProfileInput): boolean {
  const art = modelProfile(input);
  if (!art) return false;
  ops.push(...art);
  return true;
}

/** Line art for a named model, or null when the name has no look of its own. */
export function modelProfile(input: ModelProfileInput): ProfileOp[] | null {
  const shown = showGear(input.name);
  if (shown) {
    const front = input.facing === 'front';
    const mid = input.span / 2;
    return outlines(shown, front ? 'front' : 'side', front ? input.span : input.across, front ? input.across : input.span, IN).map((o) =>
      o.circle
        ? circle(mid + o.circle.x, o.circle.y, o.circle.r, 'sheet')
        : o.open
          ? line(...o.pts.map((n, i) => (i % 2 ? n : mid + n)))
          : { k: 'shape', fill: 'sheet', pts: o.pts.map((n, i) => (i % 2 ? n : mid + n)) },
    );
  }
  const model = gearModel(input.name);
  const look = model?.look ?? (input.category === 'moving-light' ? moverLook(input.name) : null);
  if (!look) return null;
  const { span, across, facing } = input;
  switch (look) {
    case 'mover-profile':
    case 'mover-wash':
    case 'mover-pixel':
      return mover(look, span, across, facing, model);
    case 'sub-compact':
      return sub(span, model!.h * IN, facing);
    case 'monitor-compact':
      return monitor(span, model!.h * IN, facing);
    case 'batten-cells':
      return batten(span, model!, facing);
    case 'mixer-digital':
    case 'console-screens':
      return consoleArt(look, span, model!, facing, input.mounted);
    case 'camera-broadcast':
      return broadcastCamera(span, facing);
    case 'camera-ptz':
      return ptz(span, input.name, facing);
    case 'power-distro':
      return powerDistro(span, model!.h * IN, facing);
  }
  return null;
}

function tripodLines(cx: number, top: number, spread: number, facing: 'front' | 'side'): ProfileOp[] {
  const half = spread / 2;
  const collar = Math.min(top * 0.42, 32 * IN);
  const ops: ProfileOp[] = [line(cx, collar, cx, top)];
  if (facing === 'front') ops.push(line(cx, collar, cx - half, 0), line(cx, collar, cx + half, 0), line(cx, collar, cx, 0));
  else ops.push(line(cx, collar, cx - half * 0.5, 0), line(cx, collar, cx + half, 0));
  return ops;
}

function mover(look: ModelLook, span: number, across: number, facing: 'front' | 'side', model: GearModel | null): ProfileOp[] {
  const bw = facing === 'front' ? span : across;
  const w = model ? model.w * IN : bw;
  const h = model ? model.h * IN : moverHeight(look, span, across, IN);
  const { r, len, axis, base } = moverHead(look, w, h);
  const mid = span / 2;
  const ops: ProfileOp[] = [];
  const b = Math.min(span, facing === 'front' ? w : model ? model.d * IN : span);
  ops.push(rect(mid - b / 2, 0, mid + b / 2, base, 'sheet'));
  ops.push(thin(mid - b / 2 + 1 * IN, 1 * IN, mid + b / 2 - 1 * IN, 1 * IN));
  ops.push(rect(mid - b * 0.4, base, mid + b * 0.4, base + 1.2 * IN, 'sheet')); // turntable
  if (facing === 'front') {
    ops.push(rect(mid - w * 0.32, base * 0.3, mid - w * 0.12, base * 0.6)); // display
    const armX = r * (look === 'mover-profile' ? 1.05 : 1.02) + 1.4 * IN;
    ops.push(rect(mid - armX - 1 * IN, base + 1.2 * IN, mid + armX + 1 * IN, base + 3 * IN, 'sheet'));
    for (const s of [-1, 1]) ops.push(rect(mid + s * armX - 1 * IN, base + 1.2 * IN, mid + s * armX + 1 * IN, axis + 1.5 * IN, 'sheet'));
    // Head tipped 30° up toward the viewer: the lens rises above the tilt axis.
    const cy = axis + len * 0.5 * Math.sin(30 * DEG);
    const hr = look === 'mover-profile' ? r * 0.95 : r;
    ops.push(rect(mid - hr, axis - hr * 0.9, mid + hr, cy, 'sheet')); // drum / housing behind
    if (look === 'mover-profile') {
      ops.push(circle(mid, cy, r * 0.9, 'sheet'), circle(mid, cy, r * 0.82, undefined, true), circle(mid, cy, r * 0.74));
    } else {
      const pixel = look === 'mover-pixel';
      ops.push(circle(mid, cy, r * 1.02, 'sheet'), circle(mid, cy, r * 0.95, undefined, true));
      const lenses = model?.extra?.lenses ?? (pixel ? 19 : 27);
      const lr = r * (pixel ? 0.16 : 0.12);
      for (const [n, f] of lensRings(lenses)) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          ops.push(circle(mid + Math.sin(a) * r * 0.95 * f, cy + Math.cos(a) * r * 0.95 * f, lr, undefined, true));
        }
      }
    }
  } else {
    const armD = Math.min(b * 0.6, r * 1.3);
    ops.push(rect(mid - armD / 2, base + 1.2 * IN, mid + armD / 2, axis + 1.5 * IN, 'sheet'));
    // Head tipped 30° up toward the front (+x).
    const a = 30 * DEG;
    const at = (u: number, v: number): [number, number] => [mid + u * Math.cos(a) - v * Math.sin(a), axis + u * Math.sin(a) + v * Math.cos(a)];
    const rr = look === 'mover-profile' ? r * 0.95 : r;
    const fr = look === 'mover-profile' ? r * 0.88 : r * 1.02;
    const pts = [at(-len * 0.45, -rr * 0.75), at(-len * 0.3, -rr), at(len * 0.55, -fr), at(len * 0.55, fr), at(-len * 0.3, rr), at(-len * 0.45, rr * 0.75)];
    ops.push({ k: 'shape', fill: 'sheet', pts: pts.flat() });
    const l0 = at(len * 0.5, -fr * 0.95);
    const l1 = at(len * 0.5, fr * 0.95);
    ops.push(thin(l0[0], l0[1], l1[0], l1[1])); // lens / bezel
    if (look === 'mover-profile') {
      for (const u of [-0.05, 0.22]) {
        const p0 = at(len * u, -rr);
        const p1 = at(len * u, rr);
        ops.push(thin(p0[0], p0[1], p1[0], p1[1])); // module joints
      }
    }
    ops.push(circle(mid, axis, 1.5 * IN)); // tilt hub
  }
  return ops;
}

function sub(span: number, h: number, facing: 'front' | 'side'): ProfileOp[] {
  const ops: ProfileOp[] = [rect(0, 0, span, h, 'sheet')];
  if (facing === 'front') {
    ops.push(rect(0.4 * IN, 0.6 * IN, span - 0.4 * IN, h - 0.6 * IN)); // grille
    for (let y = 3 * IN; y < h - 2 * IN; y += 2.5 * IN) ops.push(thin(1 * IN, y, span - 1 * IN, y));
    ops.push(rect(span * 0.11, 0.8 * IN, span * 0.89, 2 * IN, 'ink')); // vent slot
    ops.push(rect(span * 0.75, h - 2.5 * IN, span * 0.88, h - 1.8 * IN)); // badge
  } else {
    ops.push(rect(span * 0.32, h * 0.58, span * 0.68, h * 0.7)); // handle
    ops.push(thin(1 * IN, 0.5 * IN, 1 * IN, h - 0.5 * IN)); // grille edge
  }
  ops.push(rect(span * 0.15, h, span * 0.85, h + 0.5 * IN, 'sheet')); // coupling bars
  ops.push(rect(span / 2 - 1 * IN, h, span / 2 + 1 * IN, h + 0.6 * IN, 'sheet')); // pole cup
  return ops;
}

function monitor(span: number, h: number, facing: 'front' | 'side'): ProfileOp[] {
  if (facing === 'side') {
    return [
      { k: 'shape', fill: 'sheet', pts: [0, 0, span, h * 0.12, span, h * 0.88, 0, h] },
      thin(0.5 * IN, 0.2 * IN, 0.5 * IN, h - 0.2 * IN), // baffle edge
      circle(span * 0.5, h / 2, 0.5 * IN), // stand mount
      circle(span * 0.5, h / 2, 0.2 * IN, undefined, true),
    ];
  }
  const r = Math.min(span * 0.28, h * 0.4);
  return [
    rect(0, 0, span, h, 'sheet'),
    circle(span * 0.36, h / 2, r),
    circle(span * 0.36, h / 2, r * 0.35, undefined, true),
    rect(span * 0.72, h * 0.5, span * 0.94, h * 0.85), // horn
    ...[0.15, 0.25, 0.35].map((y) => circle(span * 0.83, h * y, 0.25 * IN)), // level knobs
  ];
}

function batten(span: number, model: GearModel, facing: 'front' | 'side'): ProfileOp[] {
  const bh = Math.min(model.h * IN * 0.65, 5 * IN);
  const bd = Math.min(model.d * IN * 0.85, 6 * IN);
  const pivot = 6.7 * IN;
  const ops: ProfileOp[] = [];
  if (facing === 'front') {
    const cells = model.extra?.cells ?? Math.max(4, Math.round(span / (3 * IN)));
    const tiltH = bh * Math.cos(30 * DEG) + bd * Math.sin(30 * DEG);
    for (const x of [0, span - 1.4 * IN]) ops.push(rect(x, 0, x + 1.4 * IN, 0.5 * IN, 'sheet'), rect(x + 0.2 * IN, 0.5 * IN, x + 0.7 * IN, pivot + 1.2 * IN, 'sheet'));
    ops.push(rect(0.8 * IN, pivot - tiltH / 2, span - 0.8 * IN, pivot + tiltH / 2, 'sheet'));
    const pitch = (span - 3.2 * IN) / cells;
    for (let i = 0; i < cells; i++) {
      const x = 1.6 * IN + i * pitch;
      ops.push(rect(x + 0.15 * IN, pivot - bh * 0.3, x + pitch - 0.15 * IN, pivot + bh * 0.3));
    }
  } else {
    const mid = span / 2;
    ops.push(rect(mid - 5 * IN, 0, mid + 5 * IN, 0.5 * IN, 'sheet'), rect(mid - 1.2 * IN, 0.5 * IN, mid + 1.2 * IN, pivot + 1.2 * IN, 'sheet'));
    const a = 30 * DEG;
    const at = (u: number, v: number): number[] => [mid + u * Math.cos(a) - v * Math.sin(a), pivot + u * Math.sin(a) + v * Math.cos(a)];
    ops.push({ k: 'shape', fill: 'sheet', pts: [...at(-bd / 2, -bh / 2), ...at(bd / 2, -bh / 2), ...at(bd / 2, bh / 2), ...at(-bd / 2, bh / 2)] });
    ops.push(thin(...at(bd / 2 - 0.5 * IN, -bh * 0.35), ...at(bd / 2 - 0.5 * IN, bh * 0.35))); // lens face
    ops.push(circle(mid, pivot, 1 * IN));
  }
  return ops;
}

function deskLines(x0: number, x1: number, top: number): ProfileOp[] {
  return [rect(x0, top - 1.2 * IN, x1, top, 'sheet'), line(x0 + 2 * IN, 0, x0 + 2 * IN, top - 1.2 * IN), line(x1 - 2 * IN, 0, x1 - 2 * IN, top - 1.2 * IN)];
}

function consoleArt(look: ModelLook, span: number, model: GearModel, facing: 'front' | 'side', onTable = false): ProfileOp[] {
  const desk = onTable ? 0 : 30 * IN;
  const screens = look === 'console-screens';
  const hf = (screens ? 0.07 : 0.08) / 0.0254 * IN;
  const hb = screens ? 0.12 / 0.0254 * IN : Math.min(model.h * IN, 0.3 / 0.0254 * IN);
  const ops: ProfileOp[] = onTable ? [] : [...deskLines(-4 * IN, span + 4 * IN, desk)];
  if (facing === 'front') {
    const cw = Math.min(span * 0.94, model.w * IN);
    const x0 = (span - cw) / 2;
    ops.push(rect(x0, desk, x0 + cw, desk + hb, 'sheet'));
    ops.push(thin(x0, desk + hf, x0 + cw, desk + hf)); // fader deck edge
    if (screens) {
      const sw = Math.min(15 * IN, cw * 0.47);
      for (const c of [x0 + cw * 0.25, x0 + cw * 0.75]) {
        ops.push(rect(c - sw / 2, desk + hb - 1 * IN, c + sw / 2, desk + hb + 8.8 * IN, 'sheet'));
        ops.push(rect(c - sw / 2 + 0.6 * IN, desk + hb, c + sw / 2 - 0.6 * IN, desk + hb + 7.8 * IN));
      }
    } else {
      const sw = Math.min(8.7 * IN, cw * 0.3);
      const c = x0 + cw * 0.45;
      ops.push(rect(c - sw / 2, desk + hb * 0.55, c + sw / 2, desk + hb * 0.95)); // touch screen seen over the deck
      const n = model.extra?.faders ?? 16;
      for (let i = 0; i < n; i++) {
        const x = x0 + ((i + 0.5) * cw) / n;
        ops.push(thin(x, desk + 0.6 * IN, x, desk + hf - 0.6 * IN));
      }
    }
  } else {
    const cd = Math.min(span * 0.9, model.d * IN);
    const z0 = (span - cd) / 2;
    const zm = z0 + cd * (screens ? 0.6 : 0.45);
    ops.push({ k: 'shape', fill: 'sheet', pts: [z0, desk, z0 + cd, desk, z0 + cd, desk + hb, z0 + cd - 1.6 * IN, desk + hb, zm, desk + hf + 0.5 * IN, z0, desk + hf] });
    if (screens) {
      // Screen standing at the back, leaning 20° away from the operator.
      const a = 20 * DEG;
      const bx = z0 + cd - 3 * IN;
      const by = desk + hb;
      const sh = 9.4 * IN;
      ops.push({ k: 'shape', fill: 'sheet', pts: [bx, by, bx + 0.8 * IN, by, bx + 0.8 * IN + sh * Math.sin(a), by + sh * Math.cos(a), bx + sh * Math.sin(a), by + sh * Math.cos(a)] });
    } else {
      ops.push(thin(zm + 2 * IN, desk + hf + 1.2 * IN, z0 + cd - 3 * IN, desk + hb - 0.8 * IN)); // screen on the raked panel
    }
  }
  return ops;
}

function broadcastCamera(span: number, facing: 'front' | 'side'): ProfileOp[] {
  const head = 47 * IN;
  const mid = span / 2;
  const spread = Math.min(Math.max(span, 24 * IN), 43 * IN);
  const ops: ProfileOp[] = [...tripodLines(mid, head - 4 * IN, spread, facing)];
  ops.push(rect(mid - 3 * IN, head - 4 * IN, mid + 3 * IN, head, 'sheet')); // fluid head
  if (facing === 'front') {
    ops.push(rect(mid - 3 * IN, head + 0.8 * IN, mid + 3 * IN, head + 7.5 * IN, 'sheet')); // body
    ops.push(circle(mid, head + 4.1 * IN, 2.6 * IN, 'sheet'), circle(mid, head + 4.1 * IN, 1.8 * IN)); // lens hood and glass
    ops.push(rect(mid + 2 * IN, head + 0.5 * IN, mid + 4 * IN, head + 4.8 * IN, 'sheet')); // servo grip
    ops.push(rect(mid - 4.1 * IN, head + 8 * IN, mid + 4.1 * IN, head + 13.9 * IN, 'sheet')); // viewfinder
    ops.push(line(mid - 2.4 * IN, head, mid - 9.5 * IN, head - 4.7 * IN), line(mid + 2.4 * IN, head, mid + 9.5 * IN, head - 4.7 * IN)); // pan bars
  } else {
    ops.push(rect(mid - 6.5 * IN, head + 0.8 * IN, mid + 3.3 * IN, head + 7.5 * IN, 'sheet')); // body
    ops.push({ k: 'shape', fill: 'sheet', pts: [mid + 3.3 * IN, head + 2.1 * IN, mid + 12.6 * IN, head + 1.6 * IN, mid + 12.6 * IN, head + 6.6 * IN, mid + 3.3 * IN, head + 6.1 * IN] }); // zoom lens and hood
    ops.push(rect(mid + 4 * IN, head + 0.5 * IN, mid + 9 * IN, head + 4.8 * IN)); // servo grip
    ops.push(rect(mid - 6 * IN, head + 8 * IN, mid - 1.6 * IN, head + 13.9 * IN, 'sheet')); // viewfinder
    ops.push(thin(mid - 2.4 * IN, head + 7.5 * IN, mid - 2.4 * IN, head + 9.6 * IN, mid + 2.4 * IN, head + 9.6 * IN, mid + 2.4 * IN, head + 7.5 * IN)); // handle
    ops.push(line(mid - 4 * IN, head, mid - 22 * IN, head - 4.7 * IN)); // pan bar
  }
  return ops;
}

function ptz(span: number, name: string, facing: 'front' | 'side'): ProfileOp[] {
  const mid = span / 2;
  const pipe = /\bpipe\s*(stand|base)\b|\bon\s*(a\s*)?pipe\b/i.test(name);
  const top = pipe ? 10 * FT - 8.3 * IN : 66 * IN;
  const ops: ProfileOp[] = [];
  if (pipe) {
    const b = Math.min(Math.max(span, 12 * IN), 24 * IN);
    ops.push(rect(mid - b / 2, 0, mid + b / 2, 0.5 * IN, 'sheet'), rect(mid - 1 * IN, 0.5 * IN, mid + 1 * IN, top, 'sheet'));
  } else ops.push(...tripodLines(mid, top, Math.min(Math.max(span, 24 * IN), 36 * IN), facing));
  ops.push(rect(mid - 3.3 * IN, top, mid + 3.3 * IN, top + 1.8 * IN, 'sheet')); // base
  const hw = facing === 'front' ? 4.3 * IN : 6.7 * IN;
  if (facing === 'front') for (const s of [-1, 1]) ops.push(rect(mid + s * 2.8 * IN - 0.45 * IN, top + 1.8 * IN, mid + s * 2.8 * IN + 0.45 * IN, top + 6.5 * IN, 'sheet'));
  ops.push({ k: 'shape', fill: 'sheet', pts: [mid - hw / 2, top + 4 * IN, mid + hw / 2 - 1 * IN, top + 4 * IN, mid + hw / 2, top + 5 * IN, mid + hw / 2, top + 7.6 * IN, mid + hw / 2 - 1 * IN, top + 8.3 * IN, mid - hw / 2, top + 8.3 * IN] });
  if (facing === 'front') ops.push(circle(mid, top + 6.1 * IN, 1.5 * IN, 'sheet'), circle(mid, top + 6.1 * IN, 1 * IN));
  else ops.push(rect(mid + hw / 2, top + 4.8 * IN, mid + hw / 2 + 0.5 * IN, top + 7.4 * IN, 'sheet'));
  return ops;
}

/** Rolling 400A distro: the front panel's breakers and connectors, or the road case from the side. */
function powerDistro(span: number, h: number, facing: 'front' | 'side'): ProfileOp[] {
  const wheel = DISTRO.caster * IN;
  const ops: ProfileOp[] = [];
  for (const x of [3 * IN, span - 3 * IN]) ops.push(circle(x, wheel * 0.45, wheel * 0.45, 'sheet'), rect(x - 1.8 * IN, wheel * 0.85, x + 1.8 * IN, wheel, 'sheet'));
  ops.push(rect(0, wheel, span, h, 'sheet'));
  const edge = 1 * IN;
  ops.push({ k: 'line', thin: true, pts: [edge, wheel + edge, span - edge, wheel + edge, span - edge, h - edge, edge, h - edge, edge, wheel + edge] });
  const mid = span / 2;
  if (facing === 'side') {
    // Recessed handle, and the seams where the front and back doors come off.
    const y = wheel + (h - wheel) * 0.6;
    ops.push(rect(mid - 3.5 * IN, y - 2.5 * IN, mid + 3.5 * IN, y + 2.5 * IN), rect(mid - 2.2 * IN, y + 0.4 * IN, mid + 2.2 * IN, y + 1.2 * IN, 'ink'));
    for (const x of [3 * IN, span - 3 * IN]) ops.push(thin(x, wheel + edge, x, h - edge));
    return ops;
  }
  const u = Math.min(DISTRO.panelW * IN, span - 2.4 * IN) / DISTRO.panelW;
  const v = (h - wheel - 3 * IN) / DISTRO.panelH;
  const X = (x: number): number => mid + x * u;
  const Y = (y: number): number => wheel + 1.5 * IN + y * v;
  const box = (x: number, y: number, w: number, t: number, fill?: 'sheet' | 'ink'): ProfileOp => rect(X(x - w / 2), Y(y - t / 2), X(x + w / 2), Y(y + t / 2), fill);
  for (const [, top] of DISTRO.front.slice(0, -1)) ops.push(thin(X(-DISTRO.panelW / 2), Y(top), X(DISTRO.panelW / 2), Y(top)));
  ops.push(box(-6, 30.3, 4.2, 1.8, 'ink'), box(5.4, 30.3, 5.4, 3), box(5.4, 30.3, 1.2, 1.2, 'ink')); // meter, main breaker
  for (const y of DISTRO.breakerY) for (let i = 0; i < DISTRO.breakersPerRow; i++) ops.push(thin(X(DISTRO.breakerX(i)), Y(y - 0.95), X(DISTRO.breakerX(i)), Y(y + 0.95)));
  for (const x of DISTRO.six) {
    ops.push(box(x, DISTRO.duplexY, 1.7, 2.7), thin(X(x - 0.85), Y(DISTRO.duplexY), X(x + 0.85), Y(DISTRO.duplexY)));
    ops.push(circle(X(x), Y(DISTRO.twistY), 1.2 * u), circle(X(x), Y(DISTRO.twistY), 0.7 * u, undefined, true));
  }
  for (const y of DISTRO.multipinY) for (const x of DISTRO.eight) ops.push(circle(X(x), Y(y), 0.95 * u), circle(X(x), Y(y), 0.5 * u, undefined, true));
  return ops;
}
