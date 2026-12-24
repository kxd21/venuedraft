/** Builds show gear (src/gear/show-gear.ts) in 3D from its parts list. */

import { fitTo, type ShowGear } from '../../../gear/show-gear.js';
import { IN, type Kit } from './kit.js';

export function buildShowGear(k: Kit, gear: ShowGear, w: number, d: number): void {
  const { parts, kx, kz, x, z } = fitTo(gear, w, d);
  const at = (p: readonly [number, number, number]): [number, number, number] => [x(p[0]), p[1] * IN, z(p[2])];
  for (const p of parts) {
    if (p.s === 'box') {
      k.box(p.size[0] * kx, p.size[1] * IN, p.size[2] * kz, { at: at(p.at), mat: p.mat, r: (p.r ?? 0) * IN });
    } else if (p.s === 'bar') {
      k.rod(at(p.a), at(p.b), p.radius * IN, { mat: p.mat });
    } else {
      const len = p.len * (p.axis === 'x' ? kx : p.axis === 'z' ? kz : IN);
      const rot: [number, number, number] = p.axis === 'x' ? [0, 0, -90] : p.axis === 'z' ? [90, 0, 0] : [0, 0, 0];
      k.group({ at: at(p.at), rot }, (k) => k.cyl(p.radius * IN, len, { at: [0, -len / 2, 0], mat: p.mat }));
    }
  }
}
