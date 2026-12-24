/**
 * 3D looks for the small floor and desk gear in format/small-gear.ts. Each is
 * built to its plan footprint and to the height that file gives, front to +z.
 */

import type { SmallGearKind } from '../../../format/small-gear.js';
import { FT, IN, type Kit } from './kit.js';

export function buildSmallGear(k: Kit, kind: SmallGearKind, name: string, w: number, d: number, h: number, ceiling?: number): void {
  switch (kind) {
    case 'stanchion':
      return stanchion(k, w, d, h, name);
    case 'stanchion-rope':
      return stanchionRope(k, w, d, h, name);
    case 'laptop':
      return laptop(k, w, d, h);
    case 'desk-monitor':
      return deskMonitor(k, w, h);
    case 'road-case':
      return roadCase(k, w, d, h);
    case 'surround':
      return surround(k, w, d, h, name);
    case 'cable-ramp':
      return cableRamp(k, w, d, h);
    case 'chain-hoist':
      return chainHoist(k, w, d, h, ceiling);
  }
}

function stanchion(k: Kit, w: number, d: number, h: number, name: string): void {
  const metal = /\bblack\b/i.test(name) ? 'satin:black' : /\b(gold|brass)\b/i.test(name) ? 'metal:gold' : 'metal:chrome';
  const base = Math.min(w, d, 14 * IN) / 2;
  k.cyl(base, 0.6 * IN, { mat: metal });
  k.cyl(base * 0.9, 0.8 * IN, { at: [0, 0.6 * IN, 0], r2: 1.4 * IN, mat: metal });
  k.cyl(1 * IN, h - 3.4 * IN, { at: [0, 1.4 * IN, 0], mat: metal });
  // Collar the ropes hook on, then the ball top.
  k.cyl(1.4 * IN, 1 * IN, { at: [0, h - 3.6 * IN, 0], mat: metal });
  k.sphere(1.2 * IN, { at: [0, h - 2.4 * IN, 0], mat: metal });
}

function stanchionRope(k: Kit, w: number, d: number, h: number, name: string): void {
  const cloth = /\bblack\b/i.test(name) ? 'fabric:#141416' : /\bblue\b/i.test(name) ? 'fabric:#1c2f66' : 'fabric:#6d1420';
  const r = Math.min(Math.max(d / 2, 0.5 * IN), 0.75 * IN);
  const sag = Math.min(w * 0.18, 14 * IN);
  const end = w / 2 - 2 * IN;
  const top = h - r;
  const points = Array.from({ length: 13 }, (_, i): [number, number, number] => {
    const t = i / 6 - 1;
    return [end * t, top - sag * (1 - t * t), 0];
  });
  k.tube(points, r, { mat: cloth });
  k.mirrorX((k) => k.rod([end, top, 0], [w / 2, top, 0], r * 0.6, { mat: 'metal:chrome' }));
}

/** Open, screen tipped back, keyboard towards the person using it (+z). */
function laptop(k: Kit, w: number, d: number, h: number): void {
  const lw = Math.min(w, 14 * IN);
  const base = 0.6 * IN;
  const tip = 12;
  const lid = (h - base) / Math.cos((tip * Math.PI) / 180);
  // The lid leans out behind its hinge, inside the plan footprint.
  const lean = (h - base) * Math.tan((tip * Math.PI) / 180);
  const ld = Math.max(Math.min(d - lean, lw * 0.7), 3 * IN);
  k.group({ at: [0, 0, lean / 2] }, (k) => {
    k.box(lw, base, ld, { mat: 'metal:silver', r: 0.004 });
    k.box(lw * 0.86, 0.002, ld * 0.42, { at: [0, base, -ld * 0.12], mat: 'matte:#1b1c1e' });
    k.box(lw * 0.36, 0.001, ld * 0.26, { at: [0, base, ld * 0.3], mat: 'metal:#b9bcc0' });
    k.group({ at: [0, base, -ld / 2 + 0.1 * IN], rot: [-tip, 0, 0] }, (k) => {
      k.box(lw, lid, 0.2 * IN, { mat: 'metal:silver', r: 0.004 });
      k.box(lw * 0.94, lid * 0.9, 0.002, { at: [0, lid * 0.05, 0.11 * IN], mat: 'screen:#2f5f9a' });
    });
  });
}

/** A computer monitor on its foot, screen towards the person using it (+z). */
function deskMonitor(k: Kit, w: number, h: number): void {
  const panel = h * 0.75;
  const pw = Math.min(w, (panel * 16) / 9);
  k.box(Math.min(pw * 0.45, 10 * IN), 0.5 * IN, Math.min(pw * 0.36, 8 * IN), { mat: 'satin:black', r: 0.004 });
  k.box(2 * IN, h - panel / 2, 1 * IN, { at: [0, 0, -1.2 * IN], mat: 'satin:black' });
  k.box(pw, panel, 1.2 * IN, { at: [0, h - panel, 0], mat: 'satin:black', r: 0.005 });
  k.box(pw - 0.6 * IN, panel - 0.9 * IN, 0.003, { at: [0, h - panel + 0.5 * IN, 0.61 * IN], mat: 'screen:#2f5f9a' });
}

/** Laminate panels in aluminum edging, ball corners, latches, handles, casters. */
function roadCase(k: Kit, w: number, d: number, h: number): void {
  const wheel = h >= 18 * IN ? 4.5 * IN : 0;
  const body = h - wheel;
  const edge = Math.min(1.2 * IN, w * 0.08, d * 0.08);
  const at = (x: number, y: number, z: number): [number, number, number] => [x, wheel + y, z];
  k.box(w - edge * 0.6, body - edge * 0.6, d - edge * 0.6, { at: at(0, edge * 0.3, 0), mat: 'matte:#26282c' });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - edge / 2);
      const z = sz * (d / 2 - edge / 2);
      k.box(edge, body, edge, { at: at(x, 0, z), mat: 'metal:aluminium' });
      for (const y of [0, body - edge * 1.6]) k.box(edge * 1.6, edge * 1.6, edge * 1.6, { at: at(sx * (w / 2 - edge * 0.8), y, sz * (d / 2 - edge * 0.8)), mat: 'metal:silver', r: edge * 0.5 });
      if (wheel) {
        const cx = sx * (w / 2 - 4 * IN);
        const cz = sz * (d / 2 - 4 * IN);
        k.box(3 * IN, 0.4 * IN, 3 * IN, { at: [cx, wheel - 0.4 * IN, cz], mat: 'metal:silver' });
        k.cyl(wheel / 2 - 0.2 * IN, 1.3 * IN, { at: [cx - 0.65 * IN, wheel / 2 - 0.2 * IN, cz], rot: [0, 0, -90], mat: 'rubber:#1a3f8c' });
      }
    }
  }
  // Rails round the bottom, the lid seam and the top.
  const seam = body * 0.72;
  for (const y of [0, seam, body - edge]) {
    for (const sz of [-1, 1]) k.box(w - edge, edge, edge, { at: at(0, y, sz * (d / 2 - edge / 2)), mat: 'metal:aluminium' });
    for (const sx of [-1, 1]) k.box(edge, edge, d - edge, { at: at(sx * (w / 2 - edge / 2), y, 0), mat: 'metal:aluminium' });
  }
  for (const sz of [-1, 1]) {
    for (const x of w > 2 * FT ? [-w * 0.3, w * 0.3] : [0]) k.box(4 * IN, 4 * IN, 0.3 * IN, { at: at(x, seam - 1.5 * IN, sz * (d / 2 - 0.1 * IN)), mat: 'metal:silver', r: 0.004 });
  }
  for (const sx of [-1, 1]) {
    k.box(0.3 * IN, 4.5 * IN, 6.5 * IN, { at: at(sx * (w / 2 - 0.1 * IN), body * 0.38, 0), mat: 'metal:silver', r: 0.004 });
    k.box(0.5 * IN, 1 * IN, 4.5 * IN, { at: at(sx * (w / 2 - 0.05 * IN), body * 0.38 + 1.7 * IN, 0), mat: 'rubber:#111' });
  }
}

/** Smooth hard panels, butted every 4 ft, with a brace behind each joint. */
function surround(k: Kit, w: number, d: number, h: number, name: string): void {
  const mat = /\bblack\b/i.test(name) ? 'matte:black' : 'matte:white';
  const panels = Math.max(1, Math.round(w / (4 * FT)));
  const pw = w / panels;
  const t = Math.min(d, 1.5 * IN);
  for (let i = 0; i < panels; i++) k.box(pw - 0.003, h, t, { at: [-w / 2 + pw * (i + 0.5), 0, d / 2 - t / 2], mat });
  if (d < 4 * IN) return;
  // Deep enough to be a box round the monitors: returns at both ends.
  k.mirrorX((k) => k.box(t, h, d - t, { at: [w / 2 - t / 2, 0, -t / 2], mat }));
}

/** Low black ramps up to a flat yellow lid over the cable channels. */
function cableRamp(k: Kit, w: number, d: number, h: number): void {
  const top = d * 0.42;
  const deck = h * 0.92;
  // The end profile, stood on its side so it extrudes along the ramp.
  k.slab([[0, -d / 2], [0, d / 2], [-deck, top / 2], [-deck, -top / 2]], w, { at: [-w / 2, 0, 0], rot: [0, 0, -90], mat: 'rubber:#17181a' });
  k.box(w - 0.4 * IN, h - deck, top, { at: [0, deck, 0], mat: 'satin:#e8b90a' });
}

/** Motor hooked to the truss, its chain running up to the ceiling (`ceiling` above the hoist's own base). */
function chainHoist(k: Kit, w: number, d: number, h: number, ceiling?: number): void {
  const hook = 0.12;
  const bw = Math.min(w, 11 * IN);
  const bd = Math.min(d, 9 * IN);
  k.rod([0, 0, 0], [0, hook, 0], 0.012, { mat: 'metal:grey' });
  k.box(bw, h - hook, bd, { at: [0, hook, 0], mat: 'matte:black', r: 0.02 });
  if (ceiling != null && ceiling > h) k.rod([0, h, 0], [0, ceiling, 0], 0.01, { mat: 'metal:grey' });
}
