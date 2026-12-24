/**
 * Named gear models (gear-models.ts) get their own 3D look and Front/Side
 * line art, at their spec-sheet heights: the Bentley show gear (MAC Aura PXL,
 * ERA 800, Maverick MK3 Wash, SolaFrame 1500, Color Force II 72, SB15m, QL5,
 * Road Hog 4, URSA Broadcast G2, PTZ on a pipe stand).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import type { CatalogProduct } from '../src/catalog/model.js';
import { generateSymbol } from '../src/catalog/symbols.js';
import { SHOW_GEAR, showGear } from '../src/gear/show-gear.js';
import { supportFor } from '../src/main/overlap-check.js';
import { GEAR_MODELS, gearModel, moverLook } from '../src/renderer/src/gear-models.js';
import { elevationCategory, elevationProfile } from '../src/renderer/src/elevation-profiles.js';
import { Kit } from '../src/renderer/src/gear3d/kit.js';
import { buildGear, gearKind } from '../src/renderer/src/gear3d/recipes.js';

const M = 0.0254; // one inch in metres
const UNITS = 10; // one inch in plan units

// Catalog names (resources/modern-gear.json) and the kind each draws as.
const names: Array<[string, string, string]> = [
  ['L-Acoustics SB15m', 'subwoofer', 'l-acoustics-sb15m'],
  ['Behringer B205D', 'speaker', 'behringer-b205d'],
  ['Martin MAC Aura PXL', 'moving-light', 'martin-mac-aura-pxl'],
  ['Martin MAC ERA 800 Performance', 'moving-light', 'martin-era-800'],
  ['Chroma-Q Color Force II 72', 'light-batten', 'chroma-q-color-force-ii-72'],
  ['Chauvet Maverick MK3 Wash', 'moving-light', 'chauvet-maverick-mk3-wash'],
  ['High End Systems SolaFrame 1500', 'moving-light', 'hes-solaframe-1500'],
  ['Yamaha QL5', 'mixer', 'yamaha-ql5'],
  ['High End Systems Road Hog 4', 'lighting-console', 'hes-road-hog-4'],
  ['Blackmagic URSA Broadcast G2 Camera on Tripod', 'camera', 'blackmagic-ursa-broadcast'],
  ['400A Power Distribution', 'rack', 'power-distro-400a'],
  ['Datavideo PTC-200 PTZ Camera on Pipe Stand', 'camera', 'ptz-camera'],
];
for (const [name, kind, id] of names) {
  assert.equal(gearModel(name)?.id, id, `${name} matches its model`);
  assert.equal(gearKind(name), kind, `${name} draws in 3D as ${kind}`);
  assert.equal(elevationCategory(name), kind === 'rack' ? 'not-drawn' : kind, `${name} draws in Front/Side as ${kind}`);
}
// However the shop writes it, but not its cable or the smaller distro.
for (const name of ['400A Power Distro', '400A DISTRO', '400 Amp Distro']) assert.equal(gearModel(name)?.id, 'power-distro-400a', name);
for (const name of ['400A Distro Feeder Cable', '1400A distro']) assert.equal(gearModel(name), null, name);
// Look-alikes stay on their own models.
assert.equal(gearModel('Yamaha QL1'), null);
assert.equal(gearModel('High End Systems SolaFrame 1000'), null);
assert.equal(gearModel('Martin MAC Aura XB'), null);
assert.equal(moverLook('High End Systems SolaFrame 1000'), 'mover-profile', 'family look for other SolaFrames');
assert.equal(moverLook('Martin MAC Aura XB'), 'mover-pixel');
assert.equal(moverLook('Chauvet Maverick MK3 Spot'), 'mover-profile');
assert.equal(moverLook('Robe BMFL Spot'), 'mover-profile');

// Every model builds, stands on the floor, fills its footprint and is as tall as its spec sheet says.
for (const m of GEAR_MODELS) {
  const name = names.find(([, , id]) => id === m.id)![0];
  const k = new Kit();
  assert.ok(buildGear(k, { name, w: m.w * M, d: m.d * M }), `${name} builds`);
  const b = k.build().box;
  assert.ok(b.min.y > -0.01, `${name} stands on the floor`);
  const tall = b.max.y / M;
  if (m.kind === 'moving-light' || m.kind === 'subwoofer' || m.look === 'power-distro') {
    assert.ok(Math.abs(tall - m.h) / m.h < 0.12, `${name}: ${tall.toFixed(1)} in tall, spec ${m.h.toFixed(1)} in`);
    assert.ok(Math.abs((b.max.x - b.min.x) / M - m.w) < 1.5, `${name} is as wide as its spec`);
  }
  if (m.kind === 'mixer' || m.kind === 'lighting-console') {
    // On a 30" desk: the console's own height on top.
    assert.ok(tall > 30 + m.h * 0.8 && tall < 30 + m.h + 12, `${name}: ${tall.toFixed(1)} in with the desk`);
  }
  // Front/Side line art at the same height.
  for (const facing of ['front', 'side'] as const) {
    const p = elevationProfile({ name, span: (facing === 'front' ? m.w : m.d) * UNITS, across: (facing === 'front' ? m.d : m.w) * UNITS, facing });
    assert.ok(p.ops.length >= 4, `${name} ${facing} has line art`);
    const h = p.height / UNITS;
    if (m.kind === 'moving-light' || m.kind === 'subwoofer' || m.look === 'power-distro') assert.ok(Math.abs(h - m.h) / m.h < 0.12, `${name} ${facing}: ${h.toFixed(1)} in, spec ${m.h.toFixed(1)}`);
    const k3 = new Kit();
    buildGear(k3, { name, w: m.w * M, d: m.d * M });
    const h3 = k3.build().box.max.y / M;
    assert.ok(Math.abs(h - h3) < Math.max(4, h3 * 0.12), `${name} ${facing}: elevation ${h.toFixed(1)} in vs 3D ${h3.toFixed(1)} in`);
  }
}

// Show gear (src/gear/show-gear.ts): one parts list draws the plan symbol, Front, Side and 3D at the real size.
{
  const rows = JSON.parse(readFileSync('resources/modern-gear.json', 'utf8')) as CatalogProduct[];
  for (const g of SHOW_GEAR) {
    const row = rows.find((r) => showGear(r.name ?? '')?.id === g.id);
    assert.ok(row?.name, `${g.id} has a library row`);
    const name = row.name;
    const { width, depth, height } = row.dimensions!;
    assert.ok(Math.abs(width! / UNITS - g.w) < 0.6 && Math.abs(depth! / UNITS - g.d) < 0.6, `${name}: library size matches the model`);
    if (height) assert.ok(Math.abs(height / UNITS - g.h) < 0.6, `${name}: library height matches the model`);
    assert.equal(gearKind(name), 'rack', `${name} faces the way it is drawn`);
    const k = new Kit();
    assert.ok(buildGear(k, { name, w: g.w * M, d: g.d * M }), `${name} builds`);
    const b = k.build().box;
    // A wireless rack's antennas stand above its case.
    const tall = g.id === 'wireless-rack' ? b.max.y / M - 8 : b.max.y / M;
    assert.ok(b.min.y > -0.01 && Math.abs(tall - g.h) < Math.max(1.2, g.h * 0.06), `${name}: ${tall.toFixed(1)} in tall, spec ${g.h}`);
    for (const [size, want] of [[b.max.x - b.min.x, g.w], [b.max.z - b.min.z, g.d]] as const) assert.ok(Math.abs(size / M - want) < 0.6, `${name}: ${(size / M).toFixed(1)} in, spec ${want}`);
    for (const facing of ['front', 'side'] as const) {
      const p = elevationProfile({ name, span: (facing === 'front' ? g.w : g.d) * UNITS, across: (facing === 'front' ? g.d : g.w) * UNITS, facing });
      assert.ok(Math.abs(p.height / UNITS - tall) < Math.max(1.2, tall * 0.35), `${name} ${facing}: ${(p.height / UNITS).toFixed(1)} in vs 3D ${tall.toFixed(1)}`);
    }
    assert.equal(generateSymbol(row).basis, g.id, `${name} has its own plan symbol`);
  }
  // As pull sheets write them, and the spare parts that must not match.
  for (const [name, id] of [['200 Amp Distro', 'power-distro-200a'], ['Roland V-160HD SDI/HDMI Streaming Video Switcher', 'roland-v-160hd'], ['Show Printer - HP Laser', 'show-printer'], ['Media Server with Resolume', 'show-computer'], ['Clearcom 2-Channel Intercom Base Station', 'com-base'], ['Forklift', 'forklift'], ['Battery Backup UPS | 1350-1500 VA', 'battery-backup']] as const) assert.equal(showGear(name)?.id, id, name);
  for (const name of ['Roland V-160HD Case', 'DSAN Limitimer Power Supply', 'Analog Way Aquilon 12G-SDI Output Card', 'Decimator DMON-6S Multiviewer', 'Genie Lift', 'SOCA Edison Break-out 12\'', '65" Display on Chief Stand', 'DMX Cable', 'Amp Rack 14RU (LA4X)', '1200A distro']) assert.equal(showGear(name), null, name);
  // Desk gear lands on the table it is put on; a multiview stand and a forklift stay on the floor.
  const table = [{ id: 1, name: "6' x 30\"", minX: 0, minY: 0, maxX: 720, maxY: 300, elevation: 0, top: 300 }];
  const spot = { minX: 300, minY: 100, maxX: 400, maxY: 200 };
  assert.equal(supportFor('AJA Ki Pro Go', spot, table)?.how, 'on');
  assert.equal(supportFor('Multiview Monitor Package', spot, table), null);
  assert.equal(supportFor('Electric Forklift 3,500 lb', spot, table), null);
}

// The PTZ on a pipe stand sits on 10 ft of pipe, like the catalog says; on a tripod it is at eye level.
{
  const k = new Kit();
  buildGear(k, { name: 'Datavideo PTC-200 PTZ Camera on Pipe Stand', w: 18 * M, d: 18 * M });
  assert.ok(Math.abs(k.build().box.max.y / M - 120) < 3, 'PTZ tops out at 10 ft');
  const t = new Kit();
  buildGear(t, { name: 'PTZ Camera', w: 30 * M, d: 30 * M });
  assert.ok(t.build().box.max.y / M < 80, 'PTZ on a tripod');
}

// Hung under a truss, a mover hangs below its clamp, aimed down.
{
  const k = new Kit();
  buildGear(k, { name: 'Martin MAC Aura PXL', w: 16.1 * M, d: 9.1 * M, hung: true });
  const b = k.build().box;
  assert.ok(b.max.y <= 0.001 && b.min.y < -0.4, `hung Aura PXL: ${b.min.y.toFixed(2)}..${b.max.y.toFixed(2)} m`);
}

// On a lift, cameras drop their stands.
{
  const k = new Kit();
  buildGear(k, { name: 'Blackmagic URSA Broadcast G2 Camera on Tripod', w: 0.5, d: 0.5, mounted: true });
  assert.ok(k.build().box.max.y < 0.6, 'URSA on a lift has no tripod');
}

// A "wash" par stays a par: family looks only apply to moving lights.
assert.notEqual(gearKind('LED Wash Par'), 'moving-light');

console.log('gear models: ok');
