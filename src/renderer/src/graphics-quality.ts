// Graphics quality: how hard the 3D view and the plan push the graphics chip.
//
// Built-in graphics (Intel UHD/Iris on older Macs and most Windows laptops)
// share memory with the processor and fill a Retina screen several times
// slower than a separate graphics card. "Fast" keeps every feature but draws
// the 3D view at 1x while it moves, with smaller shadow maps, so turning and
// walking stay smooth. "Auto" picks Fast on built-in Intel or software
// graphics and High everywhere else.

export type GraphicsSetting = 'auto' | 'high' | 'fast';
export type GraphicsQuality = 'high' | 'fast';

const KEY = 'groundplan:graphics';
const listeners = new Set<() => void>();

export function isGraphicsSetting(value: unknown): value is GraphicsSetting {
  return value === 'auto' || value === 'high' || value === 'fast';
}

export function graphicsSetting(): GraphicsSetting {
  try {
    const stored = localStorage.getItem(KEY);
    return isGraphicsSetting(stored) ? stored : 'auto';
  } catch {
    return 'auto';
  }
}

export function setGraphicsSetting(next: GraphicsSetting): void {
  if (!isGraphicsSetting(next)) throw new Error('graphics must be "auto", "high" or "fast"');
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode: keep it for this run only */
  }
  current = next;
  for (const fn of listeners) fn();
}

let current: GraphicsSetting | null = null;

/** For useSyncExternalStore. */
export function subscribeGraphics(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function graphicsSnapshot(): GraphicsSetting {
  if (current == null) current = graphicsSetting();
  return current;
}

/** True for graphics that share memory with the processor, or no graphics chip at all. */
export function isWeakGpuName(name: string): boolean {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return true;
  // Apple silicon reports "Apple M1" and is fast; Intel built-in graphics
  // reports "Intel(R) UHD Graphics 630", "Intel Iris Plus" or "Intel HD".
  return /\bintel\b|\biris\b|uhd graphics|hd graphics/i.test(name);
}

let gpuName: string | null = null;

/** The graphics chip's name as WebGL reports it ('' when it can't be read). */
export function graphicsChipName(): string {
  if (gpuName != null) return gpuName;
  gpuName = '';
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      gpuName = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    gpuName = '';
  }
  return gpuName;
}

/** What Auto (or the user's choice) comes to on this computer. */
export function graphicsQuality(setting: GraphicsSetting = graphicsSnapshot(), chip = graphicsChipName()): GraphicsQuality {
  if (setting === 'high' || setting === 'fast') return setting;
  return isWeakGpuName(chip) ? 'fast' : 'high';
}

/**
 * Pixel ratios for a 3D view. `rest` is the still picture, `moving` is used
 * while the camera moves. Fast keeps a Retina screen's sharp still picture
 * but never moves at more than 1x; software graphics stays at 1x throughout.
 */
export function viewPixelRatios(quality: GraphicsQuality, devicePixelRatio: number, software: boolean): { rest: number; moving: number } {
  const dpr = Math.max(1, devicePixelRatio || 1);
  if (software) return { rest: 1, moving: 1 };
  if (quality === 'fast') return { rest: Math.min(dpr, 1.5), moving: 1 };
  return { rest: Math.min(dpr, 2), moving: Math.min(dpr, 2) };
}

/** Sun shadow map size: smaller maps fill much faster on built-in graphics. */
export function shadowMapSize(quality: GraphicsQuality): number {
  return quality === 'fast' ? 1024 : 2048;
}
