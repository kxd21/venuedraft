/**
 * Flown lighting pipe: perimeter / side-wall pipes, lighting pipes, pipe battens.
 *
 * A production hangs a schedule 40 pipe along a wall near the ceiling, dresses
 * it with a tie-on valance (3 ft or 1 ft drop, sold as 10 ft wide pieces) and
 * hangs wash lights under it. Names seen on real plans and pull sheets:
 * "Perimeter Pipe 40' White Valance 3'", "Lighting Pipe", "Pipe Batten",
 * "Hanging Pipe"; pull sheets also spell it "Valence".
 *
 * Shared by the classifier, the plan, the 3D and elevation views, the load
 * check and the AI bridge. No renderer or Electron imports: main loads this.
 */

/** A flown pipe for lights, by name. */
export const PIPE_BATTEN = /\b(perimeter|lighting|hanging|flown|val[ae]nce|side[-\s]?wall)\s+pipes?\b|\bpipe\s+batten\b|\bbatten\s+pipe\b/i;

/** Parts and hardware that name a pipe but are not one. */
const NOT_A_PIPE = /\b(tree|base|upright|stand|clamp|coupler|cheeseborough|cheeseboro|sleeve|cover|sock|tie-?line)\b/i;

/** "Valance" and the pull-sheet spelling "Valence". */
export const VALANCE = /\bval[ae]nce\b/i;

/** True for a flown lighting pipe ("Perimeter Pipe 40' White Valance 3'"). */
export function isFlownPipe(name: string): boolean {
  return PIPE_BATTEN.test(name) && !NOT_A_PIPE.test(name);
}

/**
 * The valance drop from the name, in feet: "Valance 3'", "3' Valance",
 * "1'H Valence". 3 ft when the name has a valance and no drop; undefined
 * when it has none.
 */
export function pipeValanceFt(name: string): number | undefined {
  if (!VALANCE.test(name)) return undefined;
  const after = /val[ae]nce\s*(\d+(?:\.\d+)?)\s*(?:ft|'|’)/i.exec(name);
  // A number before "valance" that is not the pipe's own length ("Pipe 40' White Valance").
  const before = /(?<!pipes?\s*)\b(\d+(?:\.\d+)?)\s*(?:ft|'|’)\s*(?:h\s*)?(?:(?:white|black|tie[-\s]?on)\s*)*val[ae]nce/i.exec(name);
  const m = after ?? before;
  const v = m ? Number(m[1]) : 3;
  return Math.min(Math.max(v, 0.5), 8);
}

/** The pipe's length from its name, in feet ("Perimeter Pipe 40' ..."), or undefined. */
export function pipeLengthFt(name: string): number | undefined {
  const rest = name
    .replace(/val[ae]nce\s*\d+(?:\.\d+)?\s*(?:ft|'|’)\s*(?:h\b)?/gi, ' ')
    .replace(/(?<!pipes?\s*)\b\d+(?:\.\d+)?\s*(?:ft|'|’)\s*(?:h\s*)?(?:(?:white|black|tie[-\s]?on)\s*)*val[ae]nce/gi, ' ');
  const m = /\b(\d+(?:\.\d+)?)\s*(?:ft|'|’)(?!\s*h\b)/i.exec(rest);
  const v = m ? Number(m[1]) : NaN;
  return v > 0 && v <= 400 ? v : undefined;
}

/** Valance pieces a run needs: sold 10 ft wide, so ceil(length / 10). 0 with no valance. */
export function valancePieces(lengthFt: number, valanceFt = 3): number {
  if (!(valanceFt > 0) || !(lengthFt > 0)) return 0;
  return Math.ceil(lengthFt / 10 - 1e-9);
}

/** 1-1/2 in schedule 40 steel pipe (1.9 in OD): 2.72 lb per foot (published pipe tables). */
export const PIPE_LB_PER_FT = 2.72;
/** Tie-on valance fabric, an estimate: about 0.15 lb per square foot. */
export const VALANCE_LB_PER_SQFT = 0.15;
/** Cable picks every 10 ft along a pipe. */
export const PICK_SPACING_FT = 10;
/**
 * Planning load for 1-1/2 in schedule 40 on picks 10 ft apart: bending allows
 * about 50 lb/ft spread evenly (S = 0.326 in³, 0.66 Fy for A53 grade B);
 * half that is kept for point loads.
 */
export const PIPE_RATED_LB_PER_FT = 25;

/** What a pipe and its valance weigh. The valance figure is an estimate. */
export function pipeWeight(lengthFt: number, valanceFt = 0): { pipeLb: number; valanceLb: number; totalLb: number; estimated: boolean } {
  const pipeLb = Math.round(lengthFt * PIPE_LB_PER_FT * 10) / 10;
  const valanceLb = valanceFt > 0 ? Math.round(lengthFt * valanceFt * VALANCE_LB_PER_SQFT * 10) / 10 : 0;
  return { pipeLb, valanceLb, totalLb: Math.round((pipeLb + valanceLb) * 10) / 10, estimated: valanceLb > 0 };
}

/** Cable picks for a run: one every 10 ft, ends included. */
export function pipePicks(lengthFt: number): number {
  return Math.max(2, Math.ceil(lengthFt / PICK_SPACING_FT - 1e-9) + 1);
}

/** A conservative planning rating for a pipe on cable picks. */
export function pipeRating(lengthFt: number): { ratedLb: number; picks: number; basis: string } {
  const picks = pipePicks(lengthFt);
  const ratedLb = Math.round(lengthFt * PIPE_RATED_LB_PER_FT);
  return {
    ratedLb,
    picks,
    basis:
      `1-1/2 in schedule 40 pipe on ${picks} cable picks about ${PICK_SPACING_FT} ft apart: kept to ${PIPE_RATED_LB_PER_FT} lb/ft ` +
      `(${ratedLb.toLocaleString('en-US')} lb over ${Math.round(lengthFt)} ft), half what the pipe takes spread evenly, to cover point loads. ` +
      'Each pick and its ceiling point must carry its share; the venue rigger signs off the points.',
  };
}

/** The trim (pipe height) to use, in feet: 1.5 ft under a known ceiling, else 16 ft. */
export function pipeTrimFt(ceilingFt?: number | null): number {
  if (ceilingFt != null && ceilingFt > 0) return Math.max(8, Math.round((ceilingFt - 1.5) * 100) / 100);
  return 16;
}

/** How far the pipe's underside sits below its top, feet: the valance drop, or the pipe itself (2 in). */
export function pipeUndersideFt(name: string): number {
  return Math.max(pipeValanceFt(name) ?? 0, 2 / 12);
}

const feet = (v: number): string => `${Math.round(v * 10) / 10}'`;

/** The plan name for a run: "Perimeter Pipe 40' White Valance 3'" or "Perimeter Pipe 40'". */
export function pipeName(lengthFt: number, valanceFt = 3, color: 'white' | 'black' = 'white'): string {
  const base = `Perimeter Pipe ${feet(lengthFt)}`;
  return valanceFt > 0 ? `${base} ${color === 'black' ? 'Black' : 'White'} Valance ${feet(valanceFt)}` : base;
}
