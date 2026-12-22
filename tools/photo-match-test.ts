/** Photo match: `npx tsx tools/photo-match-test.ts` */
import { focalPxToLens, lensToFocalPx, photoPointHeight, photoPointToPlan, projectPoint, solvePhoto, type PhotoMark, type PhotoSolve } from '../src/format/photo-match.js';

let passed = 0;
let total = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  total++;
  if (ok) passed++;
  else console.log(`  FAIL  ${name}${detail === undefined ? '' : ` — ${JSON.stringify(detail)}`}`);
}
const near = (a: number, b: number, by: number) => Math.abs(a - b) <= by;

const W = 1200;
const H = 1600;
/** A stage, its screens and a truss: corners anyone could find in a photo. */
const spots: [string, number, number, number][] = [
  ['stage left front, floor', 45, 40, 0],
  ['stage right front, floor', 77, 40, 0],
  ['stage left front, top', 45, 40, 2],
  ['stage right front, top', 77, 40, 2],
  ['screen left top', 48, 52, 16],
  ['screen right top', 74, 52, 16],
  ['column foot', 30, 60, 0],
  ['truss end', 40, 36, 21],
];
const shoot = (camera: PhotoSolve, noise = 0): PhotoMark[] =>
  spots.flatMap(([name, xFt, yFt, heightFt], i) => {
    const at = projectPoint(camera, { xFt, yFt, heightFt }, W, H);
    if (!at) return [];
    return [{ name, xFt, yFt, heightFt, px: at.px + noise * Math.sin(i * 7.1), py: at.py + noise * Math.cos(i * 3.7) }];
  });

const phone: PhotoSolve = { xFt: 58, yFt: 95, heightFt: 5.5, turnDeg: 3, tiltDeg: 4, rollDeg: 2, focalPx: lensToFocalPx(26, W, H) };

check('lens and focal length agree both ways', near(focalPxToLens(lensToFocalPx(26, W, H), W, H), 26, 1e-9));
{
  const straight = { ...phone, turnDeg: 0, tiltDeg: 0, rollDeg: 0 };
  const right = projectPoint(straight, { xFt: 60, yFt: 40, heightFt: 5.5 }, W, H)!;
  check('facing the top of the plan, plan right is photo right', right.px > W / 2 && near(right.py, H / 2, 1e-6), right);
  const up = projectPoint(straight, { xFt: 58, yFt: 40, heightFt: 10 }, W, H)!;
  check('higher is up the photo', up.py < H / 2, up);
  check('behind the camera is nowhere', projectPoint(straight, { xFt: 58, yFt: 120, heightFt: 5 }, W, H) === null);
}
{
  const fit = solvePhoto(shoot(phone), W, H, { lensMm: 26, known: true });
  check('finds where the photographer stood', near(fit.camera.xFt, 58, 0.1) && near(fit.camera.yFt, 95, 0.3) && near(fit.camera.heightFt, 5.5, 0.1), fit.camera);
  check('and the way the phone leaned', near(fit.camera.rollDeg, 2, 0.1) && near(fit.camera.turnDeg, 3, 0.1), fit.camera);
  const steps = projectPoint(phone, { xFt: 42.3, yFt: 40, heightFt: 0 }, W, H)!;
  const back = photoPointToPlan(fit.camera, { ...steps, heightFt: 0 }, W, H);
  check('reads a floor spot back to the inch', !!back && near(back.xFt, 42.3, 0.1) && near(back.yFt, 40, 0.1), back);
  check('a point above the horizon never meets the floor', photoPointToPlan(fit.camera, { px: 600, py: 10, heightFt: 0 }, W, H) === null);
}
{
  const top = projectPoint(phone, { xFt: 50, yFt: 45, heightFt: 17.8 }, W, H)!;
  const up = photoPointHeight(phone, { ...top, xFt: 50, yFt: 45 }, W, H);
  check('reads a height when the spot is known', !!up && near(up.heightFt, 17.8, 1e-6) && up.offPx < 1e-6, up);
  const off = photoPointHeight(phone, { ...top, xFt: 54, yFt: 45 }, W, H);
  check('and says when the spot cannot be right', !!off && off.offPx > 40, off);
}
{
  const fit = solvePhoto(shoot(phone, 3), W, H, { lensMm: 26, known: true });
  const steps = projectPoint(phone, { xFt: 42.3, yFt: 40, heightFt: 0 }, W, H)!;
  const back = photoPointToPlan(fit.camera, { ...steps, heightFt: 0 }, W, H);
  check('a few pixels of slop costs under a foot and a half', !!back && Math.hypot(back.xFt - 42.3, back.yFt - 40) < 1.5, back);
  check('slop alone is nobody’s fault', fit.suspect === null, fit);
}
{
  const lift: PhotoSolve = { ...phone, xFt: 20, yFt: 80, heightFt: 24, turnDeg: 45, tiltDeg: -14, rollDeg: -3, focalPx: lensToFocalPx(48, W, H) };
  const marks = shoot(lift);
  const fit = solvePhoto(marks, W, H, { lensMm: 26, known: false });
  check('from a lift with an unknown lens', near(fit.camera.xFt, 20, 1) && near(fit.camera.yFt, 80, 1) && near(fit.camera.heightFt, 24, 1), fit.camera);
}
{
  const marks = shoot(phone, 1);
  const wrong = marks.findIndex((m) => m.name === 'column foot');
  marks[wrong] = { ...marks[wrong]!, xFt: 36 };
  const fit = solvePhoto(marks, W, H, { lensMm: 26, known: true });
  check('the thing the plan has 6 ft off stands out', fit.suspect === wrong, fit);
  check('and does not spoil the camera', near(fit.camera.xFt, 58, 1) && near(fit.camera.yFt, 95, 2), fit.camera);
}
for (const [name, marks] of [
  ['too few marks', shoot(phone).slice(0, 3)],
  ['marks bunched together', shoot(phone).slice(0, 5).map((m, i) => ({ ...m, px: 600 + i, py: 800 + i }))],
] as const) {
  let said = '';
  try {
    solvePhoto([...marks], W, H, { lensMm: 26, known: true });
  } catch (e) {
    said = (e as Error).message;
  }
  check(`${name} is refused in words`, said.length > 10, said);
}

console.log(`${passed}/${total} checks passed`);
if (passed !== total) process.exit(1);
