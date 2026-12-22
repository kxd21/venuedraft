/** Reading camera files and drawing over photos: `npx tsx tools/photo-file-test.ts` */
import assert from 'node:assert/strict';
import { readPhotoFile, storedPixel, uprightBitmap, uprightSize } from '../src/main/photo-file.js';
import { coverHalfTan, photoSvg } from '../src/main/photo-overlay.js';

/** A TIFF block with an orientation and a 35 mm lens, either byte order. */
function tiff(little: boolean, orientation: number, lens: number): Buffer {
  const b = Buffer.alloc(64);
  const u16 = (at: number, v: number) => (little ? b.writeUInt16LE(v, at) : b.writeUInt16BE(v, at));
  const u32 = (at: number, v: number) => (little ? b.writeUInt32LE(v, at) : b.writeUInt32BE(v, at));
  b.write(little ? 'II' : 'MM', 0, 'latin1');
  u16(2, 42);
  u32(4, 8);
  u16(8, 2);
  u16(10, 0x0112), u16(12, 3), u32(14, 1), u16(18, orientation);
  u16(22, 0x8769), u16(24, 4), u32(26, 1), u32(30, 40);
  u16(40, 1);
  u16(42, 0xa405), u16(44, 3), u32(46, 1), u16(50, lens);
  return b;
}
const segment = (marker: number, body: Buffer) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};
const frame = (marker: number, w: number, h: number) => {
  const b = Buffer.alloc(15);
  b[0] = 8;
  b.writeUInt16BE(h, 1);
  b.writeUInt16BE(w, 3);
  return segment(marker, b);
};
const jpeg = (...parts: Buffer[]) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts, Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])]);

for (const little of [true, false]) {
  const file = jpeg(segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff(little, 6, 26)])), frame(0xc0, 40, 30));
  const facts = readPhotoFile(file);
  assert.equal(facts.orientation, 6);
  assert.equal(facts.lensMm, 26);
}
assert.deepEqual([readPhotoFile(jpeg(frame(0xc0, 4, 3))).orientation, readPhotoFile(jpeg(frame(0xc0, 4, 3))).lensMm], [1, undefined]);

// A raw file: the biggest JPEG a decoder can show, not the lossless raw data.
{
  const [thumb, preview, raw] = [jpeg(frame(0xc0, 160, 120)), jpeg(frame(0xc0, 4000, 3000)), jpeg(frame(0xc3, 8000, 6000))];
  const dng = Buffer.concat([tiff(true, 6, 13), thumb, preview, raw]);
  const facts = readPhotoFile(dng);
  assert.equal(facts.lensMm, 13);
  assert.equal(facts.orientation, 6);
  assert.ok(facts.image.subarray(0, preview.length).equals(preview));
  assert.throws(() => readPhotoFile(Buffer.concat([tiff(true, 1, 26), raw])), /export it as a JPEG/);
}
assert.throws(() => readPhotoFile(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0', 'latin1')), /HEIC/);
assert.throws(() => readPhotoFile(Buffer.from('hello there, not a photo')), /not a photo/);

// Orientation 6 (phone upright): the stored picture's left edge is the top.
{
  const px = Buffer.from(new Uint32Array([1, 2, 3, 4, 5, 6]).buffer); // 3 wide, 2 tall
  const up = uprightBitmap(px, 3, 2, 6);
  assert.deepEqual([up.width, up.height], [2, 3]);
  assert.deepEqual([...new Uint32Array(up.pixels.buffer)], [4, 1, 5, 2, 6, 3]);
  for (let o = 1; o <= 8; o++) {
    const size = uprightSize(3, 2, o);
    const seen = new Set<string>();
    for (let y = 0; y < size.height; y++) for (let x = 0; x < size.width; x++) seen.add(storedPixel(x, y, 3, 2, o).join());
    assert.equal(seen.size, 6, `orientation ${o} covers every pixel once`);
  }
}

// The overlay: names are escaped, and the 3D picture sits beside the photo.
{
  const photo = { href: 'data:,', width: 1200, height: 1600, region: { x1: 0, y1: 0, x2: 1200, y2: 1600 } };
  const camera = { xFt: 0, yFt: 0, heightFt: 5, turnDeg: 0, tiltDeg: 0, rollDeg: 3, focalPx: 1000 };
  const svg = photoSvg(photo, { camera, marks: [{ label: 'A <b> & "c"', px: 5, py: 5 }], render: { href: 'data:,', width: 100, height: 50, halfTan: coverHalfTan(camera, 1200, 1600) } });
  assert.ok(!svg.includes('<b>') && svg.includes('A &lt;b&gt; &amp;'));
  assert.match(svg, /rotate\(-3 600 800\)/);
  assert.equal(svg.match(/<image /g)?.length, 2);
  assert.ok(coverHalfTan(camera, 1200, 1600) > 0.8);
}
console.log('photo files and overlays: ok');
