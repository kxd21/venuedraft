/** Settings → Graphics: Auto picks Fast on built-in Intel or software graphics. */
import * as THREE from 'three';
import { Kit } from '../src/renderer/src/gear3d/kit.js';
import { buildGear } from '../src/renderer/src/gear3d/recipes.js';
import { graphicsQuality, isGraphicsSetting, isWeakGpuName, shadowMapSize, viewPixelRatios } from '../src/renderer/src/graphics-quality.js';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed++;
};

const UHD630 = 'ANGLE (Intel, ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)';
check('Intel UHD 630 (Metal) is weak', isWeakGpuName(UHD630));
check('Intel UHD 630 (OpenGL) is weak', isWeakGpuName('ANGLE (Intel Inc., Intel(R) UHD Graphics 630, OpenGL 4.1)'));
check('Intel Iris Plus is weak', isWeakGpuName('ANGLE (Intel, ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics, Unspecified Version)'));
check('Windows Intel HD is weak', isWeakGpuName('ANGLE (Intel, Intel(R) HD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)'));
check('SwiftShader is weak', isWeakGpuName('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'));
check('Apple M1 is not weak', !isWeakGpuName('ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)'));
check('Radeon Pro 555X is not weak', !isWeakGpuName('ANGLE (ATI Technologies Inc., AMD Radeon Pro 555X OpenGL Engine, OpenGL 4.1)'));
check('NVIDIA is not weak', !isWeakGpuName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'));
check('unknown chip is not weak', !isWeakGpuName(''));

check('Auto on UHD 630 is Fast', graphicsQuality('auto', UHD630) === 'fast');
check('Auto on Apple silicon is High', graphicsQuality('auto', 'Apple M2') === 'high');
check('a choice beats Auto', graphicsQuality('high', UHD630) === 'high' && graphicsQuality('fast', 'Apple M2') === 'fast');
check('settings are checked', isGraphicsSetting('fast') && !isGraphicsSetting('low') && !isGraphicsSetting(undefined));

const fastRetina = viewPixelRatios('fast', 2, false);
check('Fast moves at 1x on Retina', fastRetina.moving === 1, JSON.stringify(fastRetina));
check('Fast still picture stays fairly sharp', fastRetina.rest === 1.5);
const highRetina = viewPixelRatios('high', 2, false);
check('High keeps 2x on Retina', highRetina.rest === 2 && highRetina.moving === 2);
check('High caps a 3x screen at 2x', viewPixelRatios('high', 3, false).rest === 2);
check('software graphics is always 1x', viewPixelRatios('high', 2, true).rest === 1);
check('a 1x screen stays 1x', viewPixelRatios('fast', 1, false).rest === 1);
check('Fast shadows are smaller', shadowMapSize('fast') < shadowMapSize('high'));

// Lite detail: the same gear in far fewer triangles, at the same size.
const chair = (lite: boolean) => {
  const k = new Kit({ lite });
  const w = 0.52, d = 0.59;
  buildGear(k, { name: 'Chair 20.5W X 23.23D', w, d, trim: 5, outline: [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] });
  const model = k.build();
  const tris = model.pieces.reduce((n, p) => n + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position!.count) / 3, 0);
  return { tris, size: model.box.getSize(new THREE.Vector3()) };
};
const full = chair(false);
const lite = chair(true);
check('lite chair has under a third of the triangles', lite.tris * 3 < full.tris, `${full.tris} → ${lite.tris}`);
check('lite chair is the same size', lite.size.distanceTo(full.size) < 0.02, `${full.size.toArray().map((v) => v.toFixed(3))} vs ${lite.size.toArray().map((v) => v.toFixed(3))}`);

if (failed) {
  console.error(`${failed} graphics quality check(s) failed`);
  process.exit(1);
}
console.log('graphics quality: all checks passed');
