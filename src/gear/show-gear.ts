/**
 * Show gear described once as a list of parts, so its plan symbol, Front and
 * Side views and 3D look always agree: the 200A distro, multiview stand,
 * wireless rack, com base stations, small video boxes, soca box, battery
 * backup, printer, clear acrylic tables and forklift.
 *
 * Parts are in inches: x from the middle (right as you face the front), y up
 * from the floor or table, z towards the front. The drawing is stretched to
 * the footprint an item has on the plan. No three.js here: the main process
 * and the Front/Side views read it too.
 */

type Vec3 = readonly [number, number, number];

export type GearPart =
  /** `at` is the middle of the bottom face. */
  | { s: 'box'; at: Vec3; size: Vec3; mat: string; r?: number; d3?: boolean; top?: boolean }
  /** Round part along `axis`; `at` is its middle, `len` its length. */
  | { s: 'cyl'; at: Vec3; radius: number; len: number; axis: 'x' | 'y' | 'z'; mat: string; d3?: boolean; top?: boolean }
  /** Straight bar with a round section. */
  | { s: 'bar'; a: Vec3; b: Vec3; radius: number; mat: string; d3?: boolean; top?: boolean };

export interface ShowGear {
  id: string;
  match: RegExp;
  /** Real size in inches: across the front, front to back, height. */
  w: number;
  d: number;
  h: number;
  /** Small enough to work on a table. */
  desk?: boolean;
  source: string;
  parts: () => GearPart[];
}

interface PartOptions {
  r?: number;
  /** Detail for the 3D view only. */
  d3?: boolean;
  /** Also a line on the plan symbol. */
  top?: boolean;
}

const box = (x: number, y: number, z: number, w: number, h: number, d: number, mat: string, o: PartOptions = {}): GearPart => ({ s: 'box', at: [x, y, z], size: [w, h, d], mat, ...o });
const knob = (x: number, y: number, z: number, radius: number, len: number, mat: string, o: PartOptions = {}): GearPart => ({ s: 'cyl', at: [x, y, z], radius, len, axis: 'z', mat, ...o });
const post = (x: number, y: number, z: number, radius: number, len: number, mat: string, o: PartOptions = {}): GearPart => ({ s: 'cyl', at: [x, y + len / 2, z], radius, len, axis: 'y', mat, ...o });
const wheel = (x: number, y: number, z: number, radius: number, len: number, mat: string, o: PartOptions = {}): GearPart => ({ s: 'cyl', at: [x, y, z], radius, len, axis: 'x', mat, ...o });
const bar = (a: Vec3, b: Vec3, radius: number, mat: string, o: PartOptions = {}): GearPart => ({ s: 'bar', a, b, radius, mat, ...o });
const across = (n: number, pitch: number): number[] => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * pitch);

const BLACK = 'satin:#1b1c1e';
const INK = 'matte:#0c0c0d';
const PLATE = 'satin:#4a4e54';
const EDGE = 'metal:aluminium';
const STEEL = 'metal:silver';

/** Rolling road case: casters, body and aluminum edging, front opening `ow` wide. Returns the parts and the opening's bottom. */
function roadCase(w: number, d: number, h: number, ow: number): { parts: GearPart[]; y0: number; oh: number; face: number } {
  const c = 4;
  const parts: GearPart[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(wheel(sx * (w / 2 - 3), 1.8, sz * (d / 2 - 3), 1.8, 1.4, 'rubber:#222'));
  parts.push(box(0, c, 0, w, h - c, d, BLACK, { r: 0.3, top: true }));
  for (const sx of [-1, 1]) for (const z of [-d / 2 + 0.4, d / 2 - 0.4]) parts.push(box(sx * (w / 2 - 0.4), c, z, 0.9, h - c, 0.9, EDGE, { d3: true }));
  for (const y of [c, h - 0.9]) for (const z of [-d / 2 + 0.4, d / 2 - 0.4]) parts.push(box(0, y, z, w, 0.9, 0.9, EDGE, { d3: true }));
  for (const sx of [-1, 1]) {
    for (const y of [c, h - 0.9]) parts.push(box(sx * (w / 2 - 0.4), y, 0, 0.9, 0.9, d, EDGE, { d3: true }));
    parts.push(box(sx * (w / 2 + 0.05), c + (h - c) * 0.55, 0, 0.3, 3.4, 6, INK, { top: true })); // side handle
  }
  // Door seams, front and back.
  for (const s of [-1, 1]) parts.push(box(0, h - 0.05, s * (d / 2 - 3), w - 0.4, 0.1, 0.12, EDGE, { top: true }));
  const y0 = c + 1.75;
  const oh = h - 1.75 - y0;
  parts.push(box(0, y0, d / 2, ow, oh, 0.2, INK));
  return { parts, y0, oh, face: d / 2 + 0.15 };
}

/** One 200A rolling rack: meter and main, breakers, duplex Edison, L21-30, multipins; five cam-lock inlets on the back. */
function distro200(): GearPart[] {
  const [w, d, h] = [24, 26, 30];
  const { parts, y0, face } = roadCase(w, d, h, 19);
  for (const [a, b] of [[0, 6.8], [6.8, 11], [11, 17.8], [17.8, 22.4]] as const) parts.push(box(0, y0 + a, face, 19, b - a - 0.12, 0.15, PLATE));
  const f = face + 0.15;
  // Six-circuit multipins: 120V over 208V, told apart by their collars.
  for (const [y, mat] of [[5.05, STEEL], [1.8, 'metal:#8d6a2f']] as const) {
    for (const x of across(4, 4.4)) parts.push(knob(x, y0 + y, f, 1.15, 1.1, mat), knob(x, y0 + y, f + 0.6, 0.75, 0.1, INK));
  }
  for (const x of across(3, 2.7)) parts.push(knob(x + 5.4, y0 + 8.9, f, 1.15, 0.9, BLACK), knob(x + 5.4, y0 + 8.9, f + 0.5, 0.8, 0.1, 'satin:#9a9da2'));
  for (const x of across(6, 1.7)) parts.push(box(x - 4.2, y0 + 7.6, f, 1.45, 2.6, 0.2, 'satin:#e8e8e4'));
  for (const y of [11.8, 14.9]) for (let i = 0; i < 18; i++) {
    const x = (i - 8.5) * 0.92 + (i < 9 ? -0.4 : 0.4);
    parts.push(box(x, y0 + y, f, 0.74, 2.1, 0.3, 'satin:#121314'), box(x, y0 + y + 0.9, f + 0.2, 0.32, 0.6, 0.3, 'satin:#e8e8e4', { d3: true }));
  }
  parts.push(box(-5.5, y0 + 19.2, f, 4.4, 1.8, 0.2, INK), box(5, y0 + 18.5, f, 5.4, 3, 0.7, 'satin:#111'), box(5, y0 + 19.5, f + 0.5, 1.2, 1.1, 0.8, 'satin:#c8322b'));
  for (const x of across(3, 1.2)) parts.push(box(x - 5.5, y0 + 19.7, f + 0.12, 0.8, 0.8, 0.1, 'glow:#ff3b30', { d3: true }));
  // Back: cam-lock inlets in phase colors.
  parts.push(box(0, y0, -d / 2, 19, 22.4, 0.3, PLATE));
  ['#2f8f4e', '#ececea', '#0f1011', '#c8322b', '#2f62c4'].forEach((c, i) => parts.push(knob((2 - i) * 3.5, y0 + 5, -d / 2 - 0.9, 1.15, 1.6, `satin:${c}`, { top: true })));
  return parts;
}

/** Four 27" monitors, two over two, on a rolling display stand. */
function multiview(): GearPart[] {
  const parts: GearPart[] = [];
  const [pw, ph] = [24.1, 14.2];
  // Stand: H base on casters, two uprights, cross rails.
  for (const x of [-14, 14]) {
    parts.push(box(x, 2.6, 0, 2, 2, 28, 'metal:#2a2a2a', { top: true }));
    for (const z of [-12.5, 12.5]) parts.push(wheel(x, 1.3, z, 1.3, 1, 'rubber:#222'));
  }
  parts.push(box(0, 2.6, -2, 28, 2, 2.4, 'metal:#2a2a2a'));
  for (const x of [-4, 4]) parts.push(box(x, 4.6, -2, 2, 62, 2, 'metal:#2a2a2a', { top: true }));
  for (const y of [47.5, 62.5]) parts.push(box(0, y, -0.4, 34, 2, 1.2, 'metal:#2a2a2a'));
  for (const y of [42.8, 57.6]) for (const s of [-1, 1]) {
    const x = s * (pw / 2 + 0.2);
    parts.push(box(x, y, 1.6, pw, ph, 1.8, BLACK, { r: 0.2, top: y > 50 }));
    parts.push(box(x, y + 0.7, 2.5, pw - 0.8, ph - 1.2, 0.15, 'screen:#16202e'));
    // Quad split with one program picture lit.
    for (const [i, c] of (['#33557f', '#5b4a3a', '#2f5e4c', '#6a3a44'] as const).entries()) {
      parts.push(box(x + (i % 2 ? 1 : -1) * 5.75, y + (i < 2 ? 7.5 : 1.1), 2.6, 11, 5.8, 0.1, `glow:${c}`, { d3: true }));
    }
  }
  return parts;
}

/** Ten dual receivers (20 channels) over a paddle-antenna splitter in a 12RU rolling case. */
function wirelessRack(): GearPart[] {
  const [w, d, h] = [23, 24, 28.5];
  const { parts, y0, face } = roadCase(w, d, h, 19);
  for (let u = 0; u < 12; u++) {
    const y = y0 + u * 1.74;
    const antenna = u === 5 || u === 11; // antenna distribution
    parts.push(box(0, y, face, 19, 1.66, 0.15, antenna ? 'satin:#26282b' : 'metal:#3a3d42'));
    if (antenna) continue;
    for (const x of [-3.6, 3.2]) parts.push(box(x, y + 0.35, face + 0.12, 3.2, 1, 0.1, 'glow:#7fc8ff'));
    for (const x of [-0.6, 6.2]) parts.push(knob(x, y + 0.85, face + 0.3, 0.42, 0.5, STEEL, { d3: true }));
    parts.push(box(-8, y + 0.65, face + 0.12, 0.35, 0.35, 0.1, 'glow:#3bd16f', { d3: true }));
  }
  // Two whip antennas on the back corners.
  for (const s of [-1, 1]) parts.push(bar([s * 8, h, -d / 2 + 2], [s * 10, h + 8, -d / 2 + 2], 0.2, 'rubber:#111', { top: true }));
  return parts;
}

interface UnitOptions {
  mat?: string;
  /** Draws the front panel, between `z` (the panel) and the viewer. */
  panel: (z: number) => GearPart[];
  /** Cooling slots on the lid. */
  vents?: number;
}

/** A 19" rack unit out of its rack: body, ears and its own front panel. */
function rackUnit(w: number, d: number, h: number, o: UnitOptions): GearPart[] {
  const foot = 0.3;
  const parts: GearPart[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(sx * (w / 2 - 2), 0, sz * (d / 2 - 1), 1, foot, 0.8, 'rubber:#111', { d3: true }));
  parts.push(box(0, foot, -0.1, w - 1.7, h - foot, d - 0.2, o.mat ?? BLACK, { top: true }));
  parts.push(box(0, foot, d / 2 - 0.15, w, h - foot, 0.3, o.mat ?? BLACK, { top: true })); // front panel with ears
  for (const x of across(o.vents ?? 5, (w * 0.6) / (o.vents ?? 5))) parts.push(box(x, h - 0.02, -d * 0.15, 0.25, 0.06, d * 0.4, INK, { top: true }));
  parts.push(...o.panel(d / 2));
  return parts;
}

const comPanel = (channels: number) => (z: number): GearPart[] => {
  const parts: GearPart[] = [knob(-8.2, 1.05, z + 0.2, 0.42, 0.4, STEEL)]; // headset jack
  for (const x of across(9, 0.32)) parts.push(box(x - 6, 0.6, z + 0.03, 0.12, 0.9, 0.05, INK, { d3: true })); // speaker grille
  for (let i = 0; i < channels; i++) {
    const x = -2.9 + (i * 10) / channels;
    parts.push(knob(x, 1.05, z + 0.3, 0.36, 0.6, 'satin:#d9d9d9'));
    parts.push(box(x + 0.85, 0.7, z + 0.08, 0.6, 0.7, 0.2, 'glow:#3bd16f'), box(x + 1.55, 0.7, z + 0.08, 0.6, 0.7, 0.2, 'glow:#ff5a4d'));
  }
  parts.push(box(7.9, 0.65, z + 0.1, 0.6, 0.8, 0.2, 'satin:#c8322b')); // power
  return parts;
};

/** Desktop switcher: a raked deck with crosspoint rows, a T-bar and knobs. */
function videoSwitcher(): GearPart[] {
  const parts: GearPart[] = [box(0, 0.4, 0, 17.2, 1.8, 10, BLACK, { r: 0.3, top: true })];
  // The operator sits at the back of the drawing (-z); the far part rises to the connectors.
  parts.push(box(0, 2.2, 1.8, 17, 0.6, 6.2, 'satin:#26282b'), box(0, 2.8, 3.6, 16.8, 0.7, 2.6, 'satin:#2c2e32', { top: true }));
  for (const [row, z, mat] of [[0, -3.9, 'glow:#ff5a4d'], [1, -2.8, 'glow:#3bd16f']] as const) {
    for (const [i, x] of across(8, 1.2).entries()) parts.push(box(x - 2.4, 2.2, z, 0.95, 0.35, 0.85, i === 2 + row ? mat : 'satin:#d9d9d9', { top: true }));
  }
  for (const x of across(8, 1.2)) parts.push(box(x - 2.4, 2.8, 0, 0.95, 0.3, 0.7, 'satin:#8a8d92', { top: true }));
  for (const x of across(6, 1.6)) parts.push(post(x - 2.4, 3.5, 3.4, 0.4, 0.55, 'satin:#111'));
  parts.push(box(6, 2.2, -2.4, 0.5, 0.1, 4, INK, { top: true }), box(6, 2.3, -1.6, 0.35, 1.3, 0.35, STEEL), box(6, 3.5, -1.6, 2, 0.6, 0.6, BLACK, { top: true })); // T-bar
  parts.push(box(6, 3.5, 3.5, 3.4, 0.12, 1.9, 'screen:#1d3550', { top: true }));
  for (const x of [-7.4, 7.4]) for (const z of [-4, 4]) parts.push(box(x, 0, z, 1, 0.4, 1, 'rubber:#111', { d3: true }));
  // Rear connectors, seen from the front of the desk.
  for (const x of across(12, 1.25)) parts.push(knob(x, 1.3, 5.1, 0.3, 0.35, STEEL));
  return parts;
}

/** Portable recorder: carry handle, picture on the left, transport keys and dial on the right. */
function recorder(): GearPart[] {
  const [w, d, h] = [8.64, 10.59, 3.31];
  const parts: GearPart[] = [box(0, 0.25, 0, w, h - 0.25, d - 0.3, 'satin:#5a5d62', { r: 0.25, top: true })];
  for (const s of [-1, 1]) parts.push(box(s * (w / 2 - 1), 0, 3.6, 0.9, 0.25, 0.9, 'rubber:#111', { d3: true }), box(s * (w / 2 - 1), 0, -3.6, 0.9, 0.25, 0.9, 'rubber:#111', { d3: true }));
  const z = d / 2 - 0.12;
  parts.push(box(0, 0.4, z, w - 0.3, h - 0.55, 0.15, BLACK), box(-1.7, 0.75, z + 0.1, 4.4, 2.2, 0.1, 'screen:#1d3550'));
  for (const x of across(3, 0.75)) for (const y of [0.75, 1.45]) parts.push(box(x + 1.75, y, z + 0.1, 0.6, 0.5, 0.15, y < 1 && x > 0.5 ? 'glow:#ff3b30' : 'satin:#d9d9d9'));
  parts.push(knob(3.45, 1.75, z + 0.2, 0.5, 0.35, STEEL));
  for (const x of across(5, 1)) parts.push(box(x, h - 0.02, -1, 0.3, 0.06, 4.5, INK, { top: true }));
  return parts;
}

/** Six duplex Edison along a steel box, the 19-pin inlet on the end. */
function socaBox(): GearPart[] {
  const parts: GearPart[] = [box(-0.5, 0, 0, 16, 4.625, 3.8, 'satin:#23252a', { r: 0.1, top: true })];
  for (const x of across(6, 2.55)) {
    parts.push(box(x - 0.5, 0.9, 1.9, 1.5, 2.8, 0.15, 'satin:#111'));
    for (const y of [1.25, 2.55]) for (const dx of [-0.25, 0.25]) parts.push(box(x - 0.5 + dx, y, 1.98, 0.12, 0.6, 0.08, 'satin:#e8e8e4', { d3: true }));
    parts.push(box(x - 0.5, 4.6, 0, 1.5, 0.05, 2.6, 'satin:#111', { top: true, d3: true }));
  }
  parts.push(wheel(7.9, 2.3, 0, 1.15, 1.2, STEEL, { top: true }));
  return parts;
}

/** Tower battery backup: status screen up front, two banks of outlets on the back. */
function batteryBackup(): GearPart[] {
  const [w, d, h] = [3.94, 14.49, 10.24];
  const parts: GearPart[] = [box(0, 0, 0, w, h, d, BLACK, { r: 0.3, top: true })];
  parts.push(box(0, 6.2, d / 2 - 0.02, 2.6, 2.2, 0.1, 'glow:#7fc8ff'), knob(0, 5.1, d / 2 + 0.03, 0.4, 0.15, 'satin:#d9d9d9'), box(0, 1.4, d / 2 - 0.02, 1.6, 0.7, 0.1, INK));
  for (const x of [-0.85, 0.85]) for (const y of across(5, 1.6)) parts.push(box(x, y + 4.4, -d / 2 + 0.02, 1.2, 1.2, 0.1, 'satin:#e8e8e4', { d3: true }));
  for (const y of across(5, 0.7)) for (const s of [-1, 1]) parts.push(box(s * (w / 2), y + 7, -2, 0.05, 0.25, 6, INK, { d3: true }));
  parts.push(box(0, h - 0.02, d / 2 - 2.2, w - 0.6, 0.05, 0.12, PLATE, { top: true }));
  return parts;
}

/** Laser printer: paper trays in the base, scanner lid and feeder on top, touch screen at the front. */
function printer(): GearPart[] {
  const [w, d, h] = [16.4, 18.6, 15.7];
  const WHITE = 'satin:#e4e5e6';
  const parts: GearPart[] = [box(0, 0, 0, w, 9.4, d, WHITE, { r: 0.4, top: true })];
  parts.push(box(0, 9.4, -1.6, w - 0.6, 1.3, d - 3.4, 'satin:#3a3d42'), box(0, 10.7, -0.6, w, 1.9, d - 1.4, WHITE, { r: 0.3 }));
  parts.push(box(-0.6, 12.6, -1.6, w - 2.4, h - 12.6, 13, 'satin:#3a3d42', { r: 0.4, top: true }), box(1.6, h, -0.6, 9, 0.12, 8.6, 'satin:#f4f4f2', { top: true })); // feeder and its paper tray
  parts.push(box(0, 0.8, d / 2 - 0.02, w - 1, 3, 0.1, 'satin:#d3d5d7'), box(0, 2.8, d / 2 + 0.05, 4, 0.5, 0.15, INK), box(0, 4.6, d / 2 - 0.02, w - 1, 3.6, 0.1, 'satin:#d3d5d7'));
  parts.push(box(-4.4, 9.5, d / 2 - 0.4, 5.6, 2.9, 0.9, BLACK, { r: 0.2, top: true }), box(-4.4, 9.8, d / 2 + 0.08, 4.8, 2.2, 0.1, 'screen:#2f5e9a'));
  return parts;
}

/** 17" production monitor on its feet, connectors at the back. */
function productionMonitor(): GearPart[] {
  const parts: GearPart[] = [];
  for (const s of [-1, 1]) parts.push(box(s * 5.6, 0, 0, 1.2, 0.5, 6.4, 'metal:#2a2a2a', { top: true }), box(s * 5.6, 0.5, 0, 1, 1.2, 1.4, 'metal:#2a2a2a'));
  parts.push(box(0, 1, 0.4, 17.25, 10.75, 2, 'satin:#2c2e32', { r: 0.2, top: true }), box(0, 2.6, 1.42, 15.2, 8.6, 0.1, 'screen:#24405f'));
  for (const x of across(9, 1.3)) parts.push(knob(x + 1.4, 1.75, 1.48, 0.26, 0.2, 'satin:#8a8d92'));
  parts.push(box(0, 3, -1.2, 11, 5.5, 1.4, BLACK, { top: true }));
  return parts;
}

/** Tower computer with a glass side. */
function showComputer(): GearPart[] {
  const [w, d, h] = [9, 18.5, 18.5];
  const parts: GearPart[] = [box(0, 0.6, 0, w, h - 0.6, d, BLACK, { r: 0.2, top: true })];
  for (const s of [-1, 1]) parts.push(box(s * 3, 0, 0, 1.2, 0.6, d - 2, 'rubber:#111'));
  for (const y of [3.6, 9, 14.4]) parts.push(knob(0, y, d / 2 + 0.03, 2.4, 0.1, 'satin:#2c2e32'), knob(0, y, d / 2 + 0.08, 0.7, 0.1, INK));
  parts.push(box(w / 2 + 0.02, 2, 0.5, 0.06, h - 4, d - 3, 'screen:#1d3550'));
  for (const z of across(6, 1.7)) parts.push(box(0, h - 0.02, z, w - 2.4, 0.06, 0.5, INK, { top: true }));
  return parts;
}

/** Speaker timer: tilted readout and preset keys. */
function speakerTimer(): GearPart[] {
  const parts: GearPart[] = [box(0, 0, 0, 10.5, 2.2, 7, 'satin:#2c2e32', { r: 0.2, top: true })];
  // Operated from the back edge (-z), so the keys sit there.
  parts.push(box(-1.6, 2.2, 1.6, 6.4, 0.9, 1.9, INK, { top: true }), box(-1.6, 2.4, 0.62, 5.4, 0.55, 0.05, 'glow:#ff5a4d', { d3: true }));
  for (const [i, c] of ['#3bd16f', '#ffb347', '#ff3b30'].entries()) parts.push(post(3.6, 2.2, 2.4 - i * 0.9, 0.3, 0.3, `glow:${c}`));
  for (const x of across(4, 1.7)) for (const z of [-0.8, -2.3]) parts.push(box(x - 0.8, 2.2, z, 1.2, 0.35, 0.9, 'satin:#d9d9d9', { top: true }));
  return parts;
}

/** Three-wheel electric counterbalance truck: mast and forks to the front. */
function forklift(): GearPart[] {
  const YELLOW = 'satin:#e0822b';
  const DARK = 'metal:#2a2a2a';
  const parts: GearPart[] = [];
  // The whole truck with its forks is 120 in long; the forks reach z = +60.
  for (const s of [-1, 1]) parts.push(wheel(s * 17.6, 9, 4, 9, 6.4, 'rubber:#1a1a1a', { top: true }), wheel(s * 17.6 + s * 3.3, 9, 4, 4.2, 0.4, 'satin:#d9d9d9', { d3: true }));
  for (const s of [-1, 1]) parts.push(wheel(s * 3.2, 7.4, -44, 7.4, 5, 'rubber:#1a1a1a'));
  parts.push(box(0, 6, -19, 38, 22, 44, YELLOW, { r: 1.5, top: true }), box(0, 9, -48, 39, 30, 22, 'satin:#33363b', { r: 4, top: true })); // body, counterweight
  parts.push(box(0, 5, 6, 27, 9, 12, DARK), box(0, 28, 4, 34, 11, 7, YELLOW, { r: 1 })); // floor and cowl
  parts.push(box(0, 28, -26, 19, 5, 19, 'satin:#161719', { r: 1.5, top: true }), box(0, 32, -35.5, 19, 20, 4.5, 'satin:#161719', { r: 1.5, top: true })); // seat
  parts.push(bar([-3, 38, 3], [-3, 46, -6], 0.9, DARK), { s: 'cyl', at: [-3, 46.4, -6.4], radius: 6.4, len: 1, axis: 'y', mat: 'rubber:#111', top: true }); // steering wheel
  // Overhead guard: four posts and roof bars.
  for (const s of [-1, 1]) {
    parts.push(bar([s * 17.5, 34, 7], [s * 16.5, 79.5, -6], 1.2, DARK), bar([s * 17.5, 34, -46], [s * 16.5, 79.5, -40], 1.2, DARK));
    parts.push(box(s * 16.5, 78.5, -23, 2.4, 2.4, 36, DARK, { top: true }));
  }
  for (const z of across(7, 5.6)) parts.push(box(0, 78.8, z - 23, 33, 1.7, 1.6, DARK, { top: true }));
  // Mast: two channels each side, cross ties and lift cylinders.
  for (const s of [-1, 1]) {
    parts.push(box(s * 13.5, 3, 13, 2.6, 80, 5, DARK, { top: true }), box(s * 10.6, 3.5, 13.6, 2, 78, 3.6, 'metal:#3a3d42'), post(s * 7.6, 5, 12, 1.1, 62, STEEL));
  }
  for (const y of [22, 60, 80.4]) parts.push(box(0, y, 11.8, 27, 2.6, 2, DARK));
  // Carriage, load backrest and forks.
  for (const y of [6, 20]) parts.push(box(0, y, 16.8, 36, 3.4, 1.6, DARK, { top: y > 10 }));
  for (const x of across(6, 6.8)) parts.push(box(x, 23.4, 16.8, 1, 24, 1, DARK));
  parts.push(box(0, 47, 16.8, 36, 1.4, 1.2, DARK));
  for (const s of [-1, 1]) parts.push(box(s * 9, 2, 18.6, 4, 21, 1.7, 'metal:#3a3d42'), box(s * 9, 2, 39, 4, 1.6, 42, 'metal:#3a3d42', { top: true }));
  return parts;
}

/** `match` never takes the item's own cable, case or spare part. */
const PIECES = /\b(cables?|feeders?|tails?|looms?|case|cover|suppl(y|ies)|adapters?|license|paper|toner)\b/i;

/** Clear acrylic table: a tube at each corner, a top, and a lower shelf when it has two tiers. */
function acrylicTable(w: number, h: number, shelf?: number): GearPart[] {
  const e = w / 2 - 1.2;
  const parts: GearPart[] = [box(0, h - 0.6, 0, w, 0.6, w, 'glass:#cfe0ea', { r: 0.2, top: true })];
  for (const x of [-e, e]) for (const z of [-e, e]) {
    parts.push(post(x, 0, z, 0.8, 0.5, INK), post(x, 0.5, z, 0.7, h - 1.1, 'glass:#cfe0ea', { top: true }));
    // A bright collar where each tube meets a tier, so clear tables still read on a white stage.
    for (const y of shelf ? [shelf, h - 1.2] : [h - 1.2]) parts.push(post(x, y, z, 0.95, 0.6, STEEL, { d3: true }));
  }
  // Polished edges catch the light.
  for (const y of shelf ? [shelf, h - 0.6] : [h - 0.6]) for (const s of [-1, 1]) {
    parts.push(box(0, y, s * (w / 2 - 0.1), w, 0.6, 0.2, 'satin:#8fb0c2', { d3: true }), box(s * (w / 2 - 0.1), y, 0, 0.2, 0.6, w, 'satin:#8fb0c2', { d3: true }));
  }
  if (shelf) parts.push(box(0, shelf, 0, w, 0.6, w, 'glass:#cfe0ea', { r: 0.2 }));
  return parts;
}

export const SHOW_GEAR: ShowGear[] = [
  { id: 'power-distro-200a', match: /\b200\s*-?\s*a(mps?)?\b(?=.*\b(distro|distribution|power\s*rack)\b)/i, w: 24, d: 26, h: 30, parts: distro200, source: 'https://www.markertek.com/product/lex-prmk12dmr4u2/lex-prmk12d-mr4u-2lv-rb-200-amp-viceroy-rolling-powerrack-with-19-pin-l21-30-duplex-receptacles' },
  { id: 'multiview-stand', match: /\bmulti\s*-?\s*view\b(?=.*\b(monitors?|package|stand|displays?)\b)/i, w: 48.6, d: 28, h: 72, parts: multiview, source: 'four 27" monitors on a display stand, typical size' },
  { id: 'wireless-rack', match: /\b(wireless|axient|ulx-?d|rf)\b(?=.*\brack\b)/i, w: 23, d: 24, h: 28.5, parts: wirelessRack, source: 'https://www.adorama.com/shad4dus.html' },
  {
    id: 'com-base-wireless',
    match: /\bfree\s*speak\b(?=.*\b(base|station)\b)/i,
    w: 19,
    d: 14,
    h: 1.75,
    desk: true,
    source: '1RU base station; depth is typical',
    parts: () => rackUnit(19, 14, 1.75, { panel: comPanel(4) }),
  },
  {
    id: 'com-base',
    match: /\bms-?702\b|\b(inter)?com\b(?=.*\b(base|main|master)\s*station\b)/i,
    w: 19,
    d: 6.5,
    h: 1.75,
    desk: true,
    source: 'https://www.fullcompass.com/common/files/7096-MS702Datasheet.pdf',
    parts: () => rackUnit(19, 6.5, 1.75, { panel: comPanel(2) }),
  },
  { id: 'roland-v-160hd', match: /\bv\s*-?\s*160\s*hd\b/i, w: 17.2, d: 10, h: 4.1, desk: true, parts: videoSwitcher, source: 'https://www.lensrentals.com/rent/roland-v-160hd-sdi-hdmi-streaming-video-switcher' },
  { id: 'aja-ki-pro-go', match: /\bki\s*pro\s*go/i, w: 8.64, d: 10.59, h: 3.31, desk: true, parts: recorder, source: 'https://www.aja.com/products/ki-pro-go/spec-sheet.pdf' },
  {
    id: 'aquilon-rs2',
    match: /\baquilon\b(?!.*\b(output|input|card|control)\b)/i,
    w: 18.9,
    d: 27.6,
    h: 7,
    desk: true,
    source: 'https://www.rentex.com/wp-content/uploads/2025/05/Aquilon-RS2-datasheet-en-20250328.pdf',
    parts: () => rackUnit(18.9, 27.6, 7, {
      vents: 9,
      panel: (z) => [
        box(0, 0.8, z + 0.02, 16.4, 5.6, 0.1, INK),
        ...across(16, 0.95).map((x) => box(x, 1.2, z + 0.1, 0.5, 3, 0.1, PLATE)),
        box(-4.4, 4.7, z + 0.1, 5, 1.4, 0.1, 'screen:#2f5e9a'),
        knob(5.6, 5.4, z + 0.25, 0.55, 0.5, STEEL),
        box(7.4, 5, z + 0.1, 0.8, 0.8, 0.1, 'glow:#3b8fff'),
        ...[-1, 1].map((s) => box(s * 9.1, 1.2, z + 0.7, 0.5, 4.8, 1.2, STEEL, { top: true })),
      ],
    }),
  },
  { id: 'soca-break-out', match: /\bsoca\w*\b(?=.*\b(break\s*-?\s*out|stringer)\b)(?=.*\bbox\b)/i, w: 17.5, d: 3.875, h: 4.625, parts: socaBox, source: 'https://filmandvideolighting.com/motion-labs-stringer-box-19-pin-socapex-6-edison-duplex-dog-house.html' },
  { id: 'battery-backup', match: /\bbattery\s*back\s*-?\s*ups?\b|\bback-ups\b|\buninterruptible\b/i, w: 3.94, d: 14.49, h: 10.24, parts: batteryBackup, source: 'https://content.abt.com/documents/158109/apc-surge-protector-BR1500MS2-spec-sheet.pdf' },
  {
    id: 'dmx-splitter',
    match: /\bdmx\b(?=.*\b(splitter|opto)\b)|\bopto\s*-?\s*splitter\b/i,
    w: 19,
    d: 7,
    h: 1.75,
    desk: true,
    source: '1RU five-way splitter; depth is typical',
    parts: () => rackUnit(19, 7, 1.75, {
      panel: (z) => across(6, 2.5).flatMap((x, i) => [knob(x - 1, 1.02, z + 0.12, 0.5, 0.2, i ? STEEL : 'metal:#8d6a2f'), knob(x - 1, 1.02, z + 0.2, 0.34, 0.1, INK), box(x + 0.1, 0.9, z + 0.05, 0.22, 0.22, 0.1, 'glow:#3bd16f', { d3: true })]),
    }),
  },
  { id: 'show-printer', match: /\b(laser\s*jet|m479\w*|(show|office|laser)\s+printer)\b/i, w: 16.4, d: 18.6, h: 15.7, desk: true, parts: printer, source: 'HP Color LaserJet Pro M479fdw data sheet' },
  { id: 'production-monitor-17', match: /\bpvm\s*-?\s*a?170\b|\b17\s*["”]?\s*(in(ch)?\s*)?production\s*monitor\b/i, w: 17.25, d: 6.5, h: 11.75, desk: true, parts: productionMonitor, source: 'https://www.bpm-media.de/media/pdf/23/6c/d7/EN_Sony_PVM-A170_PVM-A250.pdf' },
  { id: 'show-computer', match: /\bmedia\s*server\b|\bshow\s*computer\b|\b(computer|desktop|pc)\s*tower\b|\btower\s*(computer|pc)\b/i, w: 9, d: 18.5, h: 18.5, parts: showComputer, source: 'typical tower computer, no single model' },
  { id: 'speaker-timer', match: /\blimitimer\b/i, w: 10.5, d: 7, h: 3.1, desk: true, parts: speakerTimer, source: 'typical desk timer, no published size found' },
  { id: 'acrylic-side-table', match: /\b(acrylic|lucite|plexi\w*)\b(?=.*\b(side|end)\s*tables?\b)/i, w: 18, d: 18, h: 30, parts: () => acrylicTable(18, 30, 14), source: 'two-tier clear table at bar-stool seat height, judged from show photos' },
  { id: 'acrylic-water-table', match: /\b(acrylic|lucite|plexi\w*)\b(?=.*\bwater\s*tables?\b)/i, w: 18, d: 18, h: 36, parts: () => acrylicTable(18, 36), source: 'tall clear water table, judged from show photos' },
  { id: 'forklift', match: /\bfork\s*-?\s*(lift|truck)\b/i, w: 41.5, d: 120, h: 83, parts: forklift, source: 'https://www.toyotaforklift.com/forklifts/3-wheel-electric-forklift' },
];

/** The show gear a name means, or null. Cables, cases and spare parts are never it. */
export function showGear(name: string): ShowGear | null {
  if (PIECES.test(name)) return null;
  return SHOW_GEAR.find((g) => g.match.test(name)) ?? null;
}

/** The corners of the box a part fills. */
function reach(p: GearPart): { lo: Vec3; hi: Vec3 } {
  if (p.s === 'bar') return { lo: [Math.min(p.a[0], p.b[0]), Math.min(p.a[1], p.b[1]), Math.min(p.a[2], p.b[2])], hi: [Math.max(p.a[0], p.b[0]), Math.max(p.a[1], p.b[1]), Math.max(p.a[2], p.b[2])] };
  const [x, y, z] = p.at;
  if (p.s === 'box') return { lo: [x - p.size[0] / 2, y, z - p.size[2] / 2], hi: [x + p.size[0] / 2, y + p.size[1], z + p.size[2] / 2] };
  const e = (axis: 'x' | 'y' | 'z'): number => (p.axis === axis ? p.len / 2 : p.radius);
  return { lo: [x - e('x'), y - e('y'), z - e('z')], hi: [x + e('x'), y + e('y'), z + e('z')] };
}

/** Maps part inches to a `w` by `d` footprint, plugs and handles included, so nothing sticks out of the plan size. */
export function fitTo(gear: ShowGear, w: number, d: number): { parts: GearPart[]; kx: number; kz: number; x: (v: number) => number; z: (v: number) => number } {
  const parts = gear.parts();
  const ends = parts.map(reach);
  const span = (i: 0 | 2): [number, number] => [Math.min(...ends.map((e) => e.lo[i])), Math.max(...ends.map((e) => e.hi[i]))];
  const [x0, x1] = span(0);
  const [z0, z1] = span(2);
  const kx = w / (x1 - x0);
  const kz = d / (z1 - z0);
  return { parts, kx, kz, x: (v) => (v - (x0 + x1) / 2) * kx, z: (v) => (v - (z0 + z1) / 2) * kz };
}

type View = 'front' | 'side' | 'top';

export interface Outline {
  /** Closed corner points, or a plain line when `open`. */
  pts: number[];
  circle?: { x: number; y: number; r: number };
  open?: boolean;
}

/**
 * The parts as seen from one side, nearest last, scaled to a footprint: front
 * looks at +z, side has the front to the right, top has the front up the page.
 */
export function outlines(gear: ShowGear, view: View, w: number, d: number, unit: number): Outline[] {
  const fit = fitTo(gear, w, d);
  // Screen axes [across, up] and the depth towards the viewer.
  const see = ([x, y, z]: Vec3): [number, number, number] =>
    view === 'front' ? [fit.x(x), y * unit, z] : view === 'side' ? [fit.z(z), y * unit, x] : [fit.x(x), fit.z(z), y];
  const drawn = fit.parts.filter((p) => (view === 'top' ? p.top : !p.d3)).map((p) => {
    if (p.s === 'bar') {
      const a = see(p.a);
      const b = see(p.b);
      return { near: Math.max(a[2], b[2]), pts: [a[0], a[1], b[0], b[1]], open: true };
    }
    const ends = reach(p);
    const lo = see(ends.lo);
    const hi = see(ends.hi);
    if (p.s === 'cyl' && p.axis === (view === 'front' ? 'z' : view === 'side' ? 'x' : 'y')) {
      const c = see(p.at);
      return { near: hi[2], pts: [], circle: { x: c[0], y: c[1], r: p.radius * unit } };
    }
    return { near: hi[2], pts: [lo[0], lo[1], hi[0], lo[1], hi[0], hi[1], lo[0], hi[1]] };
  });
  return drawn.map((o, i) => ({ o, i })).sort((a, b) => a.o.near - b.o.near || a.i - b.i).map(({ o: { near: _near, ...rest } }) => rest);
}
