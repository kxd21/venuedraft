/**
 * Moving-head proportions shared by the 3D looks (models3d.ts) and the
 * Front/Side line art (elevation-models.ts). No three.js here, so the
 * elevation code can use it without pulling the 3D bundle in.
 */

import type { ModelLook } from '../gear-models.js';

/** Height for a moving light with no spec entry, from its footprint, in the same unit; `inch` is one inch in that unit. */
export function moverHeight(look: ModelLook, w: number, d: number, inch: number): number {
  const s = Math.max(w, d);
  return Math.min(Math.max(s * (look === 'mover-profile' ? 1.9 : 1.35), 17.7 * inch), 35.4 * inch);
}

/** Head geometry for a moving light `w` wide and `h` tall (any unit): radius, length, tilt-axis height, base height. */
export function moverHead(look: ModelLook, w: number, h: number): { r: number; len: number; axis: number; base: number } {
  const base = h * (look === 'mover-pixel' ? 0.3 : 0.27);
  if (look === 'mover-profile') {
    const len = h * 0.6;
    const r = Math.min(w * 0.34, h * 0.19);
    return { r, len, axis: h - len * 0.55, base };
  }
  const r = Math.min(w * (look === 'mover-pixel' ? 0.38 : 0.4), h * 0.31);
  const len = look === 'mover-pixel' ? r * 1.0 : r * 1.3;
  return { r, len, axis: h - r * 1.03, base };
}

/** LED lens rings for a face of `count` lenses: [lenses in the ring, ring radius as a share of the face]. */
export function lensRings(count: number): Array<[number, number]> {
  if (count === 19) return [[1, 0], [6, 0.38], [12, 0.76]];
  if (count === 27) return [[3, 0.2], [9, 0.5], [15, 0.8]];
  if (count <= 7) return [[1, 0], [count - 1, 0.6]];
  const outer = Math.round(count * 0.6);
  return [[1, 0], [count - 1 - outer, 0.42], [outer, 0.8]];
}

/** Cam-lock colors for 120/208V three-phase: ground, neutral, phases A, B and C. */
export const CAM_COLORS = ['#2f8f4e', '#ececea', '#0f1011', '#c8322b', '#2f62c4'] as const;

const across = (n: number, pitch: number): number[] => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * pitch);

/**
 * Panels of the 400A distro rack, in panel inches: x from the middle, y up
 * from the bottom of a 19" wide, 32.5" tall rack opening. Shared by the 3D
 * model and the Front view, so both show the same connectors.
 */
export const DISTRO = {
  caster: 4,
  panelW: 19,
  panelH: 32.5,
  /** Plates (bottom, top) on the front and the back. */
  front: [[0, 7], [7, 11], [11, 15], [15, 27.5], [27.5, 32.5]],
  back: [[0, 9], [9, 18], [18, 32.5]],
  multipinY: [5, 2],
  twistY: 9,
  duplexY: 13,
  breakerY: [17.2, 21.2, 25.2],
  breakersPerRow: 20,
  /** Breakers sit in two banks of ten. */
  breakerX: (i: number): number => (i - 9.5) * 0.86 + (i < 10 ? -0.4 : 0.4),
  camY: [13.5, 4.5],
  five: across(5, 3.5),
  six: across(6, 3),
  eight: across(8, 2.25),
} as const;
