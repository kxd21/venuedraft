/**
 * The pictures match_photo sends back: the photo with a pixel grid to read
 * marks from, the marks and plan outlines drawn over it, and the 3D view from
 * the same spot beside it. SVG text in, drawn to a PNG by the caller.
 */
import { projectPoint, type PhotoSolve } from '../format/photo-match.js';

export interface PhotoPicture {
  /** data: URL of the part of the photo shown. */
  href: string;
  /** The whole upright photo's size, in the pixels every mark is given in. */
  width: number;
  height: number;
  /** The part shown, same pixels. */
  region: { x1: number; y1: number; x2: number; y2: number };
}

export interface PlanBox {
  label: string;
  /** Footprint corners in feet (x right, y down), in order. */
  corners: Array<{ xFt: number; yFt: number }>;
  bottomFt: number;
  topFt: number;
}

export interface PhotoLayers {
  marks?: Array<{ label: string; px: number; py: number; landsPx?: number; landsPy?: number; suspect?: boolean }>;
  measured?: Array<{ label: string; px: number; py: number }>;
  boxes?: PlanBox[];
  camera?: PhotoSolve;
  /** The 3D view from the solved camera, upright, with its vertical field as a slope (tan of half). */
  render?: { href: string; width: number; height: number; halfTan: number };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const r = (n: number) => Math.round(n * 10) / 10;

/** A round grid step that gives 8 to 16 lines across. */
function gridStep(span: number): number {
  return [10, 20, 25, 50, 100, 200].find((s) => span / s <= 16) ?? 200;
}

export function photoSvg(photo: PhotoPicture, layers: PhotoLayers): string {
  const { x1, y1, x2, y2 } = photo.region;
  const w = x2 - x1;
  const h = y2 - y1;
  // Everything drawn over the photo is sized to the part shown.
  const u = Math.max(w, h) / 1000;
  const text = (x: number, y: number, s: string, color: string, size = 15, anchor = 'start') =>
    `<text x="${r(x)}" y="${r(y)}" font-family="Helvetica, Arial, sans-serif" font-size="${r(size * u)}" font-weight="700" text-anchor="${anchor}" fill="${color}" stroke="#000" stroke-width="${r(3 * u)}" paint-order="stroke">${esc(s)}</text>`;

  let grid = '';
  const step = gridStep(Math.max(w, h));
  for (let x = Math.ceil(x1 / step) * step; x <= x2; x += step) {
    grid += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/>`;
  }
  for (let y = Math.ceil(y1 / step) * step; y <= y2; y += step) {
    grid += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/>`;
  }
  grid = `<g stroke="#fff" stroke-opacity="0.35" stroke-width="${r(u)}">${grid}</g>`;
  for (let x = Math.ceil(x1 / step) * step; x <= x2 - step / 2; x += step) grid += text(x + 2 * u, y1 + 15 * u, String(x), '#fff', 13);
  for (let y = Math.ceil((y1 + 25 * u) / step) * step; y <= y2; y += step) grid += text(x1 + 3 * u, y - 3 * u, String(y), '#fff', 13);

  let over = '';
  const camera = layers.camera;
  if (camera) {
    for (const box of layers.boxes ?? []) {
      const at = (c: { xFt: number; yFt: number }, heightFt: number) => projectPoint(camera, { ...c, heightFt }, photo.width, photo.height);
      const low = box.corners.map((c) => at(c, box.bottomFt));
      const high = box.corners.map((c) => at(c, box.topFt));
      let lines = '';
      const join = (a: (typeof low)[number], b: (typeof low)[number]) => {
        if (a && b) lines += `<line x1="${r(a.px)}" y1="${r(a.py)}" x2="${r(b.px)}" y2="${r(b.py)}"/>`;
      };
      low.forEach((_, i) => {
        const j = (i + 1) % low.length;
        join(low[i]!, low[j]!);
        join(high[i]!, high[j]!);
        join(low[i]!, high[i]!);
      });
      over += `<g stroke="#00e5ff" stroke-width="${r(2.2 * u)}">${lines}</g>`;
      const top = high.filter((p) => p !== null).sort((a, b) => a.py - b.py)[0];
      if (top) over += text(top.px, top.py - 6 * u, box.label, '#00e5ff', 14, 'middle');
    }
  }
  for (const m of layers.marks ?? []) {
    const color = m.suspect ? '#ff3b30' : '#ffd60a';
    if (m.landsPx !== undefined && m.landsPy !== undefined) {
      over += `<line x1="${r(m.px)}" y1="${r(m.py)}" x2="${r(m.landsPx)}" y2="${r(m.landsPy)}" stroke="${color}" stroke-width="${r(2 * u)}"/>`;
    }
    over += `<circle cx="${r(m.px)}" cy="${r(m.py)}" r="${r(6 * u)}" fill="none" stroke="${color}" stroke-width="${r(2.5 * u)}"/>`;
    over += text(m.px + 9 * u, m.py + 5 * u, m.label, color, 14);
  }
  for (const m of layers.measured ?? []) {
    over += `<path d="M${r(m.px - 8 * u)} ${r(m.py)}h${r(16 * u)}M${r(m.px)} ${r(m.py - 8 * u)}v${r(16 * u)}" stroke="#30d158" stroke-width="${r(3 * u)}"/>`;
    over += text(m.px + 10 * u, m.py - 6 * u, m.label, '#30d158', 14);
  }

  const clip = `<clipPath id="shown"><rect x="${x1}" y="${y1}" width="${w}" height="${h}"/></clipPath>`;
  const left = `<g clip-path="url(#shown)"><image href="${photo.href}" x="${x1}" y="${y1}" width="${w}" height="${h}" preserveAspectRatio="none"/>${grid}${over}</g>`;
  if (!layers.render || !camera) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x1} ${y1} ${w} ${h}"><defs>${clip}</defs>${left}</svg>`;
  }

  // The 3D camera looks the same way through the same lens but never leans, so
  // its picture is turned back by the phone's lean and scaled to the lens.
  const { render } = layers;
  const tall = 2 * render.halfTan * camera.focalPx;
  const wide = (tall * render.width) / render.height;
  const [cx, cy] = [photo.width / 2, photo.height / 2];
  const gap = 12 * u;
  const across = `transform="translate(${r(w + gap)} 0)"`;
  const right =
    `<g ${across}><g clip-path="url(#shown)">` +
    `<image href="${render.href}" x="${r(cx - wide / 2)}" y="${r(cy - tall / 2)}" width="${r(wide)}" height="${r(tall)}" preserveAspectRatio="none" transform="rotate(${r(-camera.rollDeg)} ${cx} ${cy})"/>` +
    `${over}</g></g>`;
  const total = w * 2 + gap;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${r(total)}" height="${h}" viewBox="${x1} ${y1} ${r(total)} ${h}"><defs>${clip}</defs>${left}${right}</svg>`;
}

/** The vertical field (tan of half) a level 3D picture needs to cover a leaning photo. */
export function coverHalfTan(camera: PhotoSolve, width: number, height: number): number {
  const lean = (camera.rollDeg * Math.PI) / 180;
  const [hw, hh] = [width / 2 / camera.focalPx, height / 2 / camera.focalPx];
  const across = Math.abs(Math.cos(lean)) * hw + Math.abs(Math.sin(lean)) * hh;
  const up = Math.abs(Math.sin(lean)) * hw + Math.abs(Math.cos(lean)) * hh;
  // The 3D picture may be as narrow as it is tall.
  return Math.max(across, up) * 1.02;
}
