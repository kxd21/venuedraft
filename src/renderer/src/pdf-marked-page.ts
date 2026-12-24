/**
 * The page an assistant reads, marked up: the room with a foot grid over it
 * and every repeated block's id beside its copies, so "B8, 14 copies, 5.8 x
 * 0.6 ft" can be seen to be the lights along the truss instead of guessed.
 */
import { UNITS_PER_FOOT } from '../../format/units.js';
import type { PdfFoundation } from '../../format/pdf-foundation.js';
import type { PdfBlock } from '../../format/pdf-symbols.js';
import type { RenderedPage } from './pdf-import.js';

const COLORS = ['#d32f2f', '#1565c0', '#2e7d32', '#ad1457', '#6a1b9a', '#00838f', '#e65100', '#4e342e'];
/** Past this many copies only some carry the id; every copy is still outlined. */
const LABEL_ALL = 40;
const LONG_EDGE = 1800;

/** A PNG (base64, no prefix), or null when the page has no room or scale to mark. */
export function markedPage(f: PdfFoundation, rendered: RenderedPage, blocks: PdfBlock[]): string | null {
  const k = f.scale.unitsPerPoint;
  if (!f.room || !k) return null;
  const whole = document.createElement('canvas');
  whole.width = rendered.image.width;
  whole.height = rendered.image.height;
  whole.getContext('2d')?.putImageData(rendered.image, 0, 0);

  const perFoot = (UNITS_PER_FOOT / k) * rendered.pxPerPt;
  // The room's top-left corner, in the picture's pixels.
  const left = (f.anchor.x - f.roomWidth / 2 / k) * rendered.pxPerPt;
  const top = (rendered.heightPt - (f.anchor.y + f.roomDepth / 2 / k)) * rendered.pxPerPt;
  const [widthFt, depthFt] = [f.roomWidth / UNITS_PER_FOOT, f.roomDepth / UNITS_PER_FOOT];
  const margin = perFoot * Math.max(3, widthFt * 0.03);
  const [w, h] = [widthFt * perFoot + 2 * margin, depthFt * perFoot + 2 * margin];
  const zoom = Math.min(2, LONG_EDGE / Math.max(w, h));

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * zoom);
  canvas.height = Math.round(h * zoom);
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.globalAlpha = 0.6;
  c.drawImage(whole, left - margin, top - margin, w, h, 0, 0, canvas.width, canvas.height);
  c.globalAlpha = 1;

  const px = (ft: number) => (ft * perFoot + margin) * zoom;
  c.font = '600 15px sans-serif';
  c.lineWidth = 1;
  const step = Math.max(widthFt, depthFt) > 60 ? 10 : 5;
  c.strokeStyle = 'rgba(0,90,200,0.28)';
  c.fillStyle = '#0050b4';
  for (let ft = 0; ft <= widthFt; ft += step) {
    c.beginPath();
    c.moveTo(px(ft), px(0));
    c.lineTo(px(ft), px(depthFt));
    c.stroke();
    c.fillText(`${ft}'`, px(ft) + 2, 14);
  }
  for (let ft = 0; ft <= depthFt; ft += step) {
    c.beginPath();
    c.moveTo(px(0), px(ft));
    c.lineTo(px(widthFt), px(ft));
    c.stroke();
    if (ft) c.fillText(`${ft}'`, 1, px(ft) - 2);
  }

  blocks.forEach((block, n) => {
    const color = COLORS[n % COLORS.length]!;
    const [bw, bd] = [block.width, block.depth].map((v) => v * rendered.pxPerPt * zoom) as [number, number];
    const every = block.instances.length > LABEL_ALL ? Math.ceil(block.instances.length / 12) : 1;
    block.instances.forEach((copy, i) => {
      const x = (copy.x * rendered.pxPerPt - left + margin) * zoom;
      const y = ((rendered.heightPt - copy.y) * rendered.pxPerPt - top + margin) * zoom;
      c.save();
      c.translate(x, y);
      c.rotate((-copy.rotation * Math.PI) / 180);
      c.strokeStyle = color;
      c.lineWidth = every > 1 ? 0.75 : 2;
      c.strokeRect(-bw / 2, -bd / 2, bw, bd);
      c.restore();
      if (i % every) return;
      c.lineWidth = 4;
      c.strokeStyle = '#fff';
      c.strokeText(block.id, x + 4, y - 4);
      c.fillStyle = color;
      c.fillText(block.id, x + 4, y - 4);
    });
  });
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}
