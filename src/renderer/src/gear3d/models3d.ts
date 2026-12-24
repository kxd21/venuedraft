/**
 * 3D looks for named gear models (gear-models.ts): moving heads by family,
 * a compact sub, an LED batten, digital consoles, a broadcast camera and a
 * PTZ camera. Same frame as recipes.ts: metres, y up, standing on y = 0,
 * front towards +z. Consoles and cameras have their operator at -z.
 *
 * Proportions follow the makers' spec sheets and product photos; the parts
 * are our own primitives, not copied model files.
 */

import { gearModel, moverLook, type GearModel, type ModelLook } from '../gear-models.js';
import { FT, IN, Kit } from './kit.js';
import { lensRings, moverHead, moverHeight } from './models3d-shape.js';

const DEG = Math.PI / 180;

export interface ModelInput {
  name: string;
  /** The gear kind recipes.ts settled on: family looks only apply to moving lights. */
  kind: string;
  w: number;
  d: number;
  hung?: boolean;
  tilt?: number;
  mounted?: boolean;
}

/** Builds the named model's look. Returns false when the name has no look of its own. */
export function buildModel(k: Kit, input: ModelInput): boolean {
  const model = gearModel(input.name);
  const look = model?.look ?? (input.kind === 'moving-light' ? moverLook(input.name) : null);
  if (!look) return false;
  const { w, d } = input;
  switch (look) {
    case 'mover-profile':
    case 'mover-wash':
    case 'mover-pixel': {
      const h = model ? model.h * IN : moverHeight(look, w, d, IN);
      if (input.hung) {
        // Clamp on the pipe, then the whole fixture upside down under it.
        k.box(0.06, 0.06, 0.06, { at: [0, -0.06, 0], mat: 'metal:#2a2a2a' });
        k.group({ at: [0, -0.06, 0], rot: [0, 0, 180] }, (k) => mover(k, look, w, d, h, input.tilt ?? 45, model));
      } else mover(k, look, w, d, h, 30, model);
      return true;
    }
    case 'sub-compact':
      subCompact(k, w, d, model!.h * IN);
      return true;
    case 'monitor-compact':
      monitorCompact(k, w, d, model!.h * IN);
      return true;
    case 'batten-cells':
      battenCells(k, w, d, model!);
      return true;
    case 'mixer-digital':
    case 'console-screens':
      consoleModel(k, w, d, look, model!, input.mounted);
      return true;
    case 'camera-broadcast':
      broadcastCamera(k, w, d, !!input.mounted);
      return true;
    case 'camera-ptz':
      ptzCamera(k, w, d, input.name, !!input.mounted);
      return true;
  }
  return false;
}

function mover(k: Kit, look: ModelLook, w: number, d: number, h: number, tilt: number, model: GearModel | null): void {
  const { r, len, axis, base } = moverHead(look, w, h);
  // Base: housing, display and menu keys on the front, handles on the sides.
  k.box(w, base, d, { mat: 'satin:#1d1e20', r: 0.02 });
  k.box(w * 0.2, base * 0.28, 0.004, { at: [-w * 0.2, base * 0.42, d / 2], mat: 'screen:#1d3550' });
  k.array(4, [0.018, 0, 0], (k) => k.box(0.012, 0.008, 0.004, { at: [-w * 0.05, base * 0.5, d / 2], mat: 'satin:#555' }));
  k.array(5, [0, base * 0.12, 0], (k) => k.box(w * 0.22, 0.006, 0.004, { at: [w * 0.22, base * 0.25, d / 2], mat: 'matte:ink' }));
  k.mirrorX((k) => k.box(0.012, base * 0.35, d * 0.5, { at: [w / 2 + 0.006, base * 0.35, 0], mat: 'metal:#2a2a2a', r: 0.004 }));
  k.cyl(Math.min(w, d) * 0.42, 0.03, { at: [0, base, 0], mat: 'satin:#26272a' });
  // Yoke: a bridge over the base and two arms to the tilt axis.
  const armX = r * (look === 'mover-profile' ? 1.05 : 1.02) + 0.035;
  const armD = Math.min(d * 0.6, r * 1.3);
  k.box(armX * 2 + 0.05, 0.05, armD, { at: [0, base + 0.03, 0], mat: 'satin:black', r: 0.015 });
  k.mirrorX((k) => {
    k.box(0.05, axis - base + 0.02, armD, { at: [armX, base + 0.03, 0], mat: 'satin:black', r: 0.02 });
    k.group({ at: [armX - 0.025, axis, 0], rot: [0, 0, 90] }, (k) => k.cyl(0.04, 0.02, { mat: 'metal:#2a2a2a' }));
  });
  k.group({ at: [0, axis, 0], rot: [-tilt, 0, 0] }, (k) => {
    if (look === 'mover-profile') profileHead(k, r, len);
    else washHead(k, r, len, look === 'mover-pixel', model?.extra?.lenses ?? (look === 'mover-pixel' ? 19 : 27));
  });
}

/** Spot/profile head along +z: finned rear housing, framing module, zoom tube, big front lens. */
function profileHead(k: Kit, r: number, len: number): void {
  k.box(r * 2, r * 1.9, len * 0.45, { at: [0, -r * 0.95, -len * 0.225], mat: 'satin:#1d1e20', r: 0.03 });
  // Cooling fins on top and the back cap.
  k.array(5, [0, 0, len * 0.07], (k) => k.box(r * 1.6, 0.012, 0.012, { at: [0, r * 0.95, -len * 0.25], mat: 'satin:#2c2d30' }));
  k.box(r * 1.5, r * 1.4, 0.02, { at: [0, -r * 0.7, -len * 0.47], mat: 'matte:ink', r: 0.008 });
  k.group({ rot: [90, 0, 0] }, (k) => {
    k.cyl(r * 0.98, len * 0.25, { at: [0, 0, 0], r2: r * 0.92, mat: 'satin:#1d1e20' }); // framing module
    k.cyl(r * 0.88, len * 0.28, { at: [0, len * 0.25, 0], r2: r * 0.86, mat: 'satin:black' }); // zoom tube
    k.cyl(r * 0.9, 0.02, { at: [0, len * 0.53, 0], mat: 'metal:#2a2a2a' }); // lens rim
    k.sphere(r * 0.8, { at: [0, len * 0.55 - r * 0.8 * 0.1, 0], squash: 0.1, mat: 'glow:lamp' }); // front lens
  });
}

/** Wash drum along +z with a face of LED lenses (pixel: big lenses over a lit backlight). */
function washHead(k: Kit, r: number, len: number, pixel: boolean, lenses: number): void {
  const front = len * 0.55;
  k.group({ rot: [90, 0, 0] }, (k) => {
    k.cyl(r * 0.7, len * 0.2, { at: [0, -len * 0.45, 0], r2: r * 0.97, mat: 'satin:#1d1e20' }); // rear cap
    k.cyl(r, len * 0.8, { at: [0, -len * 0.25, 0], mat: 'satin:#1d1e20' }); // drum
    k.cyl(r * 1.02, 0.025, { at: [0, front - 0.025, 0], mat: 'metal:#2a2a2a' }); // bezel
    k.cyl(r * 0.95, 0.004, { at: [0, front, 0], mat: pixel ? 'glow:#3f7fe0' : 'matte:#111' }); // face / backlight
    const lr = r * (pixel ? 0.16 : 0.12);
    for (const [n, f] of lensRings(lenses)) {
      if (n === 1 && f === 0) k.sphere(lr, { at: [0, front, 0], squash: 0.45, mat: 'glow:lamp' });
      else k.ring(n, r * 0.95 * f, (k) => k.sphere(lr, { at: [0, front, 0], squash: 0.45, mat: 'glow:lamp' }));
    }
  });
}

/** Compact sub (L-Acoustics SB15m class): dark cabinet, full grille, vent slot, handles, coupling bars, pole cup. */
function subCompact(k: Kit, w: number, d: number, h: number): void {
  k.box(w, h, d, { mat: 'satin:#2a2b2c', r: 0.01 });
  k.box(w - 0.02, h - 0.03, 0.008, { at: [0, 0.015, d / 2], mat: 'matte:#18191a', r: 0.003 });
  k.array(9, [0, (h - 0.08) / 8, 0], (k) => k.box(w - 0.04, 0.003, 0.002, { at: [0, h / 2, d / 2 + 0.004], mat: 'matte:#2a2c2e' }));
  k.box(w * 0.78, 0.028, 0.004, { at: [0, 0.035, d / 2 + 0.005], mat: 'matte:ink' }); // vent slot
  k.box(0.07, 0.016, 0.003, { at: [w * 0.34, h - 0.05, d / 2 + 0.006], mat: 'metal:silver' }); // badge
  k.mirrorX((k) => {
    k.box(0.012, 0.035, d * 0.35, { at: [w / 2 + 0.004, h * 0.62, 0], mat: 'metal:#3a3a3a', r: 0.004 }); // handle
    k.box(0.03, 0.012, d * 0.7, { at: [w * 0.3, h, 0], mat: 'metal:#3a3a3a', r: 0.003 }); // coupling bar
  });
  k.cyl(0.025, 0.012, { at: [0, h, 0], mat: 'metal:#3a3a3a' }); // 35 mm pole cup
}

/** Small active monitor (B205D class), on its rubber feet. */
function monitorCompact(k: Kit, w: number, d: number, h: number): void {
  k.box(w, h, d, { mat: 'satin:#1c1d1f', r: 0.02 });
  const woofer = Math.min(w * 0.28, h * 0.4);
  k.group({ at: [-w * 0.14, h / 2, d / 2], rot: [90, 0, 0] }, (k) => {
    k.cyl(woofer, 0.004, { mat: 'metal:#3a3c3f' });
    k.cyl(woofer * 0.9, 0.006, { mat: 'matte:#101113' });
    k.cyl(woofer * 0.35, 0.009, { mat: 'satin:#26282b' });
  });
  k.box(w * 0.22, h * 0.35, 0.005, { at: [w * 0.33, h * 0.5, d / 2], mat: 'matte:#0d0e0f', r: 0.002 }); // horn
  for (const y of [0.15, 0.25, 0.35]) k.group({ at: [w * 0.33, h * y, d / 2], rot: [90, 0, 0] }, (k) => k.cyl(0.006, 0.01, { mat: 'metal:silver' }));
}

/** LED batten (Color Force class) tilted up on end trunnions with floor feet; square cells along the face. */
function battenCells(k: Kit, w: number, d: number, model: GearModel): void {
  const long = Math.max(w, d, 0.3);
  const bh = Math.min(model.h * IN * 0.65, 0.13);
  const bd = Math.min(model.d * IN * 0.85, 0.15);
  const pivot = 0.17;
  k.mirrorX((k) => {
    k.box(0.035, 0.012, 0.26, { at: [long / 2 - 0.02, 0, 0.02], mat: 'metal:#2a2a2a', r: 0.003 }); // foot
    k.box(0.012, pivot + 0.03, 0.06, { at: [long / 2 + 0.006, 0, 0], mat: 'metal:#2a2a2a', r: 0.003 }); // trunnion
    k.group({ at: [long / 2 + 0.013, pivot, 0], rot: [0, 0, 90] }, (k) => k.cyl(0.025, 0.012, { mat: 'metal:#555' })); // lever
  });
  k.group({ at: [0, pivot, 0], rot: [-30, 0, 0] }, (k) => {
    k.box(long - 0.04, bh, bd, { at: [0, -bh / 2, 0], mat: 'satin:#1d1e20', r: 0.012 });
    k.mirrorX((k) => k.box(0.02, bh + 0.01, bd + 0.01, { at: [long / 2 - 0.02, -bh / 2 - 0.005, 0], mat: 'matte:ink', r: 0.004 })); // end caps
    const cells = model.extra?.cells ?? Math.max(4, Math.round(long / (3 * IN)));
    const pitch = (long - 0.08) / cells;
    k.array(cells, [pitch, 0, 0], (k) => k.box(pitch - 0.008, bh * 0.62, 0.004, { at: [0, -bh * 0.31, bd / 2], mat: 'glow:lamp', r: 0 }));
  });
}

/**
 * Console on a desk. Operator at -z: the near part carries the faders, the far
 * part rises to the screens.
 */
function consoleModel(k: Kit, w: number, d: number, look: ModelLook, model: GearModel, onTable = false): void {
  const top = onTable ? 0 : 30 * IN;
  if (!onTable) {
    k.box(w, 0.03, d, { at: [0, top - 0.03, 0], mat: 'matte:black' });
    k.legs(w, d, top - 0.03, { mat: 'metal:black', r: 0.015 });
  }
  const cw = Math.min(w * 0.94, model.w * IN);
  const cd = Math.min(d * 0.9, model.d * IN);
  const screens = look === 'console-screens';
  const hf = screens ? 0.07 : 0.08;
  const hb = screens ? 0.12 : Math.min(model.h * IN, 0.3);
  const zm = screens ? cd * 0.1 : -cd * 0.05; // where the fader deck meets the raked upper panel
  const hm = hf + 0.012;
  const z0 = -cd / 2;
  const z1 = cd / 2 - 0.04;
  // Side profile (y, z) extruded across the width.
  const outline: Array<[number, number]> = [[0, z0], [hf, z0], [hm, zm], [hb, z1], [hb, cd / 2], [0, cd / 2]];
  k.group({ at: [cw / 2, top, 0], rot: [0, 0, 90] }, (k) => k.slab(outline, cw, { mat: 'satin:#26282b' }));
  const lower = Math.hypot(zm - z0, hm - hf);
  const upper = Math.hypot(z1 - zm, hb - hm);
  const aLow = Math.atan2(hm - hf, zm - z0) / DEG;
  const aUp = Math.atan2(hb - hm, z1 - zm) / DEG;
  const faders = model.extra?.faders ?? 16;
  // Fader deck.
  k.group({ at: [0, top + hf + 0.001, z0], rot: [-aLow, 0, 0] }, (k) => {
    if (screens) {
      // Playback faders on the left, keypad and trackball on the right.
      const pitch = (cw * 0.5) / faders;
      k.array(faders, [pitch, 0, 0], (k, i) => {
        k.box(0.007, 0.002, lower * 0.45, { at: [-cw * 0.22, 0, lower * 0.4], mat: 'matte:ink' });
        k.box(0.016, 0.012, 0.012, { at: [-cw * 0.22, 0.002, lower * (0.45 + 0.3 * ((i * 7) % 10) / 10)], mat: 'satin:#d9d9d9' });
        k.box(0.014, 0.004, 0.01, { at: [-cw * 0.22, 0, lower * 0.9], mat: 'glow:#7fc8ff' });
      });
      k.array(4, [0.022, 0, 0], (k) => k.array(5, [0, 0, 0.02], (k) => k.box(0.016, 0.006, 0.014, { at: [cw * 0.18, 0, lower * 0.3], mat: 'satin:#3a3c40' })));
      k.sphere(0.022, { at: [cw * 0.38, -0.01, lower * 0.45], mat: 'satin:#111' });
    } else {
      // Bays of eight channel strips, masters at the right.
      const bays = model.extra?.bays ?? 2;
      const masters = Math.max(0, faders - bays * 8);
      const pitch = (cw * 0.92) / (faders + bays);
      let x = -cw * 0.46;
      for (let i = 0; i < faders; i++) {
        if (i > 0 && i % 8 === 0 && i <= bays * 8) x += pitch; // gap between bays
        k.box(0.006, 0.002, lower * 0.45, { at: [x, 0, lower * 0.35], mat: 'matte:ink' });
        k.box(Math.min(0.016, pitch * 0.8), 0.012, 0.012, { at: [x, 0.002, lower * (0.38 + 0.3 * ((i * 7) % 10) / 10)], mat: i >= faders - masters ? 'satin:#c33' : 'satin:#e6e6e6' });
        k.box(Math.min(0.012, pitch * 0.6), 0.004, 0.008, { at: [x, 0, lower * 0.84], mat: 'satin:#555' });
        k.box(Math.min(0.016, pitch * 0.85), 0.002, 0.01, { at: [x, 0, lower * 0.93], mat: 'screen:#1d3550' });
        x += pitch;
      }
    }
  });
  // Upper panel.
  k.group({ at: [0, top + hm + 0.001, zm], rot: [-aUp, 0, 0] }, (k) => {
    if (screens) {
      // Two big touch screens standing up at the back, leaning away from the operator.
      for (const sx of [-0.25, 0.25]) {
        k.group({ at: [cw * sx, 0, upper * 0.75], rot: [20 - aUp, 0, 0] }, (k) => {
          k.box(Math.min(0.38, cw * 0.47), 0.24, 0.02, { mat: 'satin:#1d1e20', r: 0.008 });
          k.box(Math.min(0.35, cw * 0.44), 0.2, 0.002, { at: [0, 0.02, -0.011], mat: 'screen:#26456b' });
        });
      }
      k.array(6, [cw * 0.12, 0, 0], (k) => k.cyl(0.014, 0.02, { at: [0, 0, upper * 0.25], mat: 'satin:#111' })); // encoders
    } else {
      const sw = Math.min(0.22, cw * 0.3);
      k.box(sw + 0.02, 0.006, 0.15, { at: [-cw * 0.05, 0, upper * 0.5], mat: 'satin:#111', r: 0.004 });
      k.box(sw, 0.002, 0.13, { at: [-cw * 0.05, 0.006, upper * 0.5], mat: 'screen:#26456b' });
      for (const sx of [-1, 1]) {
        k.array(2, [0, 0, 0.04], (k) => k.array(6, [0.03, 0, 0], (k) => k.cyl(0.008, 0.014, { at: [sx < 0 ? -cw * 0.36 : cw * 0.28, 0, upper * 0.35], mat: 'satin:#111' })));
      }
    }
  });
}

/** Broadcast camera (URSA class) on a heavy tripod: fluid head, box lens with servo grip, studio viewfinder, two pan bars. */
function broadcastCamera(k: Kit, w: number, d: number, mounted: boolean): void {
  // Lens height about 4'3"; the viewfinder tops out near 5'3", the catalog height.
  const head = mounted ? 0 : 47 * IN;
  if (!mounted) {
    k.tripod(head - 0.1, Math.min(Math.max(Math.min(w, d), 0.6), 1.1));
    // Mid-level spreader.
    for (let i = 0; i < 3; i++) {
      const a = (i * 120 + 60) * DEG;
      k.rod([0, 0.35, 0], [Math.sin(a) * 0.3, 0.3, Math.cos(a) * 0.3], 0.008, { mat: 'metal:black' });
    }
    k.cyl(0.08, 0.06, { at: [0, head - 0.16, 0], r2: 0.06, mat: 'metal:#2a2a2a' }); // bowl
    k.box(0.16, 0.1, 0.16, { at: [0, head - 0.1, 0], mat: 'satin:black', r: 0.015 }); // fluid head
  }
  k.group({ at: [0, head, 0] }, (k) => {
    k.box(0.13, 0.02, 0.32, { at: [0, 0, -0.03], mat: 'metal:#2a2a2a' }); // plate
    k.box(0.15, 0.17, 0.25, { at: [0, 0.02, -0.04], mat: 'satin:#2c2d30', r: 0.012 }); // body
    k.box(0.004, 0.1, 0.12, { at: [-0.077, 0.06, -0.06], mat: 'screen:#20314a' }); // fold-out monitor, closed
    k.tube([[0, 0.19, 0.06], [0, 0.245, 0.06], [0, 0.245, -0.14], [0, 0.19, -0.14]], 0.011, { mat: 'satin:black' }); // handle
    k.group({ at: [0, 0.105, 0.085], rot: [90, 0, 0] }, (k) => {
      k.cyl(0.05, 0.04, { mat: 'metal:#2a2a2a' }); // B4 mount
      k.cyl(0.045, 0.2, { at: [0, 0.04, 0], r2: 0.05, mat: 'satin:black' }); // zoom
      k.cyl(0.055, 0.04, { at: [0, 0.24, 0], r2: 0.065, mat: 'satin:black' }); // hood
      k.cyl(0.045, 0.003, { at: [0, 0.278, 0], mat: 'glass:#9fc1e8' });
    });
    k.box(0.05, 0.11, 0.13, { at: [0.075, 0.05, 0.17], mat: 'satin:#1b1c1e', r: 0.015 }); // servo grip
    k.box(0.21, 0.15, 0.11, { at: [0, 0.25, -0.1], mat: 'satin:#1b1c1e', r: 0.012 }); // studio viewfinder
    k.box(0.17, 0.11, 0.003, { at: [0, 0.27, -0.157], mat: 'screen:#20314a' });
    k.box(0.012, 0.01, 0.02, { at: [0, 0.4, -0.06], mat: 'glow:#ff3030' }); // tally
    k.mirrorX((k) => {
      k.rod([0.06, 0.0, -0.1], [0.24, -0.12, -0.56], 0.011, { mat: 'metal:black' }); // pan bar
      k.box(0.04, 0.04, 0.08, { at: [0.24, -0.14, -0.56], mat: 'satin:#1b1c1e', r: 0.01 }); // zoom/focus demand
    });
  });
}

/** Height (m) a PTZ's stand puts it at: a pipe stand's pipe (named, else 10 ft) or a 5'6" tripod. */
export function ptzStandTop(name: string): number {
  if (!PIPE_STAND.test(name)) return 5.5 * FT;
  const ft = /(\d+(?:\.\d+)?)\s*(?:'|ft|foot|feet)\s*(?:of\s*)?pipe|pipe\s*(?:stand\s*)?(\d+(?:\.\d+)?)\s*(?:'|ft)/i.exec(name);
  const n = ft ? Number(ft[1] ?? ft[2]) : 10;
  return n * FT - 0.21;
}

const PIPE_STAND = /\bpipe\s*(stand|base)\b|\bon\s*(a\s*)?pipe\b/i;

/** Robotic PTZ camera on a stand: base, turning yoke, round-nosed head with the lens and a tally light. */
function ptzCamera(k: Kit, w: number, d: number, name: string, mounted: boolean): void {
  const top = mounted ? 0 : ptzStandTop(name);
  if (!mounted && PIPE_STAND.test(name)) {
    // Steel base plate and a schedule 40 pipe, a flange plate on top.
    const base = Math.min(Math.max(Math.min(w, d), 0.3), 0.6);
    k.box(base, 0.012, base, { mat: 'metal:#2a2a2a', r: 0.003 });
    k.cyl(0.04, 0.05, { at: [0, 0.012, 0], mat: 'metal:#2a2a2a' });
    k.cyl(0.024, top - 0.012, { at: [0, 0.012, 0], mat: 'metal:#9a9da2' });
    k.cyl(0.08, 0.012, { at: [0, top - 0.012, 0], mat: 'metal:black' });
  } else if (!mounted) {
    k.tripod(top, Math.min(Math.max(Math.min(w, d), 0.6), 0.9));
    k.cyl(0.08, 0.012, { at: [0, top, 0], mat: 'metal:black' });
  }
  k.group({ at: [0, top + (mounted ? 0 : 0.012), 0] }, (k) => {
    k.box(0.17, 0.045, 0.17, { mat: 'satin:#2a2b2e', r: 0.012 });
    k.cyl(0.07, 0.02, { at: [0, 0.045, 0], mat: 'satin:#1b1c1e' });
    k.box(0.16, 0.02, 0.08, { at: [0, 0.06, 0], mat: 'satin:#2a2b2e', r: 0.006 });
    k.mirrorX((k) => k.box(0.022, 0.12, 0.08, { at: [0.072, 0.06, 0], mat: 'satin:#2a2b2e', r: 0.008 }));
    k.box(0.11, 0.11, 0.17, { at: [0, 0.1, 0.005], mat: 'satin:#2a2b2e', r: 0.045 });
    k.group({ at: [0, 0.155, 0.09], rot: [90, 0, 0] }, (k) => {
      k.cyl(0.04, 0.012, { mat: 'metal:#1b1c1e' });
      k.cyl(0.03, 0.003, { at: [0, 0.012, 0], mat: 'glass:#9fc1e8' });
    });
    k.box(0.02, 0.008, 0.01, { at: [0, 0.21, 0.05], mat: 'glow:#ff3030' });
  });
}
