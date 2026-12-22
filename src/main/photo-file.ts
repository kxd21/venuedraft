/**
 * Reads what match_photo needs out of a camera file: which way up it was
 * taken, the lens, and a picture this app can draw. iPhone ProRAW (.dng) files
 * cannot be decoded here, but each carries a full JPEG inside.
 *
 * Works on bytes only, so tests can run it without Electron.
 */

export interface PhotoFacts {
  /** EXIF orientation, 1 to 8 (1 = as stored). */
  orientation: number;
  /** 35 mm-equivalent focal length, when the camera wrote one. */
  lensMm?: number;
  /** The JPEG or PNG to decode: the file itself, or the preview inside a raw file. */
  image: Buffer;
}

/** Orientation and lens from a TIFF block (EXIF in a JPEG, or a whole DNG). */
function readTiff(tiff: Buffer): { orientation?: number; lensMm?: number } {
  const order = tiff.toString('latin1', 0, 2);
  if (tiff.length < 8 || (order !== 'II' && order !== 'MM')) return {};
  const little = order === 'II';
  const u16 = (at: number) => (at + 2 > tiff.length ? 0 : little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at: number) => (at + 4 > tiff.length ? 0 : little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const tags = (at: number): Map<number, number> => {
    const out = new Map<number, number>();
    if (!at) return out;
    for (let i = 0, n = u16(at); i < n && at + 14 + i * 12 <= tiff.length; i++) {
      const entry = at + 2 + i * 12;
      out.set(u16(entry), u16(entry + 2) === 3 ? u16(entry + 8) : u32(entry + 8));
    }
    return out;
  };
  const main = tags(u32(4));
  const exif = tags(main.get(0x8769) ?? 0);
  return { orientation: main.get(0x0112), lensMm: exif.get(0xa405) || undefined };
}

/** Walks a JPEG's headers: its size (0 when this decoder cannot show it) and its EXIF block. */
function readJpeg(file: Buffer, start: number): { pixels: number; exif?: Buffer } {
  let at = start + 2;
  let exif: Buffer | undefined;
  while (at + 9 < file.length && file[at] === 0xff) {
    const marker = file[at + 1]!;
    if (marker === 0xff) {
      at++;
      continue;
    }
    const length = file.readUInt16BE(at + 2);
    if (marker === 0xe1 && !exif && file.toString('latin1', at + 4, at + 8) === 'Exif') exif = file.subarray(at + 10, at + 2 + length);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      // Baseline and progressive only: raw data inside a DNG is a lossless JPEG.
      const shows = marker <= 0xc2 && file[at + 4] === 8;
      return { pixels: shows ? file.readUInt16BE(at + 5) * file.readUInt16BE(at + 7) : 0, exif };
    }
    if (marker === 0xda || length < 2) break;
    at += 2 + length;
  }
  return { pixels: 0, exif };
}

export function readPhotoFile(file: Buffer): PhotoFacts {
  const facts = (image: Buffer, found: { orientation?: number; lensMm?: number }): PhotoFacts => ({
    image,
    orientation: found.orientation && found.orientation >= 1 && found.orientation <= 8 ? found.orientation : 1,
    lensMm: found.lensMm && found.lensMm >= 8 && found.lensMm <= 600 ? found.lensMm : undefined,
  });
  if (file[0] === 0xff && file[1] === 0xd8) {
    const { exif } = readJpeg(file, 0);
    return facts(file, exif ? readTiff(exif) : {});
  }
  if (file.toString('latin1', 1, 4) === 'PNG') return facts(file, {});
  if (/^(II\*\0|MM\0\*)/.test(file.toString('latin1', 0, 4))) {
    let best = { pixels: 0, at: -1 };
    for (let at = file.indexOf('\xff\xd8\xff', 0, 'latin1'); at >= 0; at = file.indexOf('\xff\xd8\xff', at + 3, 'latin1')) {
      const { pixels } = readJpeg(file, at);
      if (pixels > best.pixels) best = { pixels, at };
    }
    if (best.at < 0) throw new Error('that raw file has no picture inside this app can read; export it as a JPEG');
    return facts(file.subarray(best.at), readTiff(file));
  }
  if (/ftyp(heic|heix|mif1|msf1|heif)/.test(file.toString('latin1', 4, 16))) {
    throw new Error('HEIC photos cannot be read here; export it as a JPEG (Photos: File > Export) and give that path');
  }
  throw new Error('that file is not a photo this app can read; give a JPEG, PNG or DNG');
}

/** Size once turned the right way up. */
export const uprightSize = (width: number, height: number, orientation: number): { width: number; height: number } =>
  orientation >= 5 ? { width: height, height: width } : { width, height };

/** For an upright pixel, the stored pixel it comes from. Sizes are the stored ones. */
export function storedPixel(x: number, y: number, width: number, height: number, orientation: number): [number, number] {
  switch (orientation) {
    case 2:
      return [width - 1 - x, y];
    case 3:
      return [width - 1 - x, height - 1 - y];
    case 4:
      return [x, height - 1 - y];
    case 5:
      return [y, x];
    case 6:
      return [y, height - 1 - x];
    case 7:
      return [width - 1 - y, height - 1 - x];
    case 8:
      return [width - 1 - y, x];
    default:
      return [x, y];
  }
}

/** Turns a 4-byte-per-pixel bitmap the right way up. */
export function uprightBitmap(pixels: Buffer, width: number, height: number, orientation: number): { pixels: Buffer; width: number; height: number } {
  if (orientation <= 1) return { pixels, width, height };
  const size = uprightSize(width, height, orientation);
  const from = new Uint32Array(pixels.buffer.slice(pixels.byteOffset, pixels.byteOffset + width * height * 4));
  const to = new Uint32Array(from.length);
  for (let y = 0; y < size.height; y++) {
    for (let x = 0; x < size.width; x++) {
      const [sx, sy] = storedPixel(x, y, width, height, orientation);
      to[y * size.width + x] = from[sy * width + sx]!;
    }
  }
  return { pixels: Buffer.from(to.buffer), ...size };
}
