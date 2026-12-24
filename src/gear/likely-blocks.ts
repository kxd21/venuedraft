/**
 * What a drawing's repeated symbols probably are, from the pull sheet: a block
 * drawn 14 times at 5.8 x 0.6 ft is the 14 lights on the sheet whose library
 * drawing is that size. Guesses to check against the picture, best first.
 */
export interface BlockSize {
  id: string;
  copies: number;
  widthFt: number;
  depthFt: number;
}

export interface SheetGear {
  /** Library name to place. */
  library: string;
  /** Quantity on the pull sheet. */
  listed: number;
  widthFt: number;
  depthFt: number;
}

export interface LikelyGear {
  name: string;
  listed: number;
  widthFt: number;
  depthFt: number;
}

/** How far off a size is, as a share of the larger; small gear is given a few inches. */
function sizeError(block: BlockSize, gear: SheetGear): number {
  const off = (a: number, b: number) => Math.max(0, Math.abs(a - b) - 0.2) / Math.max(a, b, 0.5);
  const [long, short] = [Math.max(block.widthFt, block.depthFt), Math.min(block.widthFt, block.depthFt)];
  return Math.max(off(long, Math.max(gear.widthFt, gear.depthFt)), off(short, Math.min(gear.widthFt, gear.depthFt)));
}

export function likelyGear(block: BlockSize, sheet: readonly SheetGear[], most = 3): LikelyGear[] {
  return sheet
    .map((gear) => {
      const error = sizeError(block, gear);
      // The same count, a drawing that shows part of the pull, or more drawn than pulled.
      const count = gear.listed === block.copies ? 0 : gear.listed > block.copies ? 0.25 : 0.5;
      return { gear, error, score: error + count };
    })
    // A different count needs a close size; the same count forgives a rougher one.
    .filter((r) => r.error <= (r.gear.listed === block.copies ? 0.35 : 0.12))
    .sort((a, b) => a.score - b.score || a.gear.library.localeCompare(b.gear.library))
    .slice(0, most)
    .map(({ gear }) => ({ name: gear.library, listed: gear.listed, widthFt: gear.widthFt, depthFt: gear.depthFt }));
}
