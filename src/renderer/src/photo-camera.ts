/**
 * Photo-match camera: stand the 3D camera where a photographer stood.
 *
 * Site photos come from lifts (20–30 ft up), the back of house or a standing
 * spot, so the AI gives the eye in plan feet and a phone's lens rather than
 * guessing orbit angles. Positions are plan units (the main process turns the
 * AI's feet-from-the-top-left into those) and go to the world through
 * gear3d/frame.ts only.
 *
 * Turns are degrees clockwise on screen, as everywhere people and AIs type
 * them: 0 faces the top of the plan, 90 the right. Tilt is up from level.
 */
import { UNITS_PER_FOOT } from '../../format/units.js';
import { M, dirToWorld, planX, planY, worldX, worldZ } from './gear3d/frame.js';

/** A 36 × 24 mm frame's diagonal: what "35 mm-equivalent" focal lengths are measured against. */
const FULL_FRAME_DIAGONAL_MM = Math.hypot(36, 24);

/** Phone photos are 4:3 landscape. */
export const PHOTO_ASPECT = 4 / 3;

/** The main camera on recent iPhones, 35 mm-equivalent. */
export const PHONE_LENS_MM = 26;

/** Standing eye height, feet. */
export const STANDING_EYE_FT = 5.5;

/**
 * Vertical field of view (degrees) of a 35 mm-equivalent focal length, for a
 * landscape photo of the given aspect (width / height). The equivalence is by
 * diagonal, so a 4:3 phone frame is 25.96 mm tall where 3:2 film is 24 mm.
 */
export function lensFovDeg(lensMm: number, aspect = PHOTO_ASPECT): number {
  const height = FULL_FRAME_DIAGONAL_MM / Math.hypot(aspect, 1);
  return (2 * Math.atan(height / (2 * lensMm)) * 180) / Math.PI;
}

/** Feet off the main floor → world metres. */
export const worldY = (feet: number): number => feet * UNITS_PER_FOOT * M;

export type PhotoLook =
  | { x: number; y: number; heightFt: number }
  | { turnDeg: number; tiltDeg: number };

export interface PhotoCameraAsk {
  /** Eye, plan units. */
  x: number;
  y: number;
  heightFt: number;
  look: PhotoLook;
  fovDeg: number;
}

export interface PhotoPose {
  /** World metres, as a saved view keeps them. */
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

/** Where the camera stands and looks, in world metres. */
export function photoCameraPose(ask: PhotoCameraAsk): PhotoPose {
  const position: [number, number, number] = [worldX(ask.x), worldY(ask.heightFt), worldZ(ask.y)];
  let target: [number, number, number];
  if ('turnDeg' in ask.look) {
    const turn = (ask.look.turnDeg * Math.PI) / 180;
    const tilt = (ask.look.tiltDeg * Math.PI) / 180;
    // Clockwise from the top of the plan: 0 is plan +y (up the page), 90 is +x.
    const [dx, dz] = dirToWorld(Math.sin(turn), Math.cos(turn));
    const reach = 10; // metres; only the direction matters
    target = [
      position[0] + dx * Math.cos(tilt) * reach,
      position[1] + Math.sin(tilt) * reach,
      position[2] + dz * Math.cos(tilt) * reach,
    ];
  } else {
    target = [worldX(ask.look.x), worldY(ask.look.heightFt), worldZ(ask.look.y)];
  }
  return { position, target, fov: ask.fovDeg };
}

/** A pose read back the way the AI gives it: plan units, feet, clockwise degrees. */
export function describePose(pose: PhotoPose): { x: number; y: number; heightFt: number; turnDeg: number; tiltDeg: number; fovDeg: number } {
  const [px, py, pz] = pose.position;
  const [tx, ty, tz] = pose.target;
  const east = tx - px;
  const north = -(tz - pz); // world −z is plan +y
  const r = (n: number, d = 10) => Math.round(n * d) / d;
  const turn = (Math.atan2(east, north) * 180) / Math.PI;
  return {
    x: planX(px),
    y: planY(pz),
    heightFt: r(py / (UNITS_PER_FOOT * M), 100),
    turnDeg: r((turn + 360) % 360),
    tiltDeg: r((Math.atan2(ty - py, Math.hypot(east, north)) * 180) / Math.PI),
    fovDeg: r(pose.fov),
  };
}
