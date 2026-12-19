/**
 * Photo-match camera: set_view stands the 3D camera where a photographer stood.
 *
 *   npx tsx tools/photo-camera-test.ts
 *
 * A show review found the AI could only sit in the nearest chair or orbit and
 * guess, which put it in the front row when the photo came from a lift 25 ft
 * up. These checks pin the lens maths (35 mm-equivalent → vertical field of
 * view), the pose built from plan feet through gear3d/frame.ts, which side of
 * the screen things land on, and what set_view sends the window.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';

import { describePose, lensFovDeg, photoCameraPose } from '../src/renderer/src/photo-camera.js';
import { M, worldX, worldZ } from '../src/renderer/src/gear3d/frame.js';
import { createAgentDispatcher } from '../src/main/agent-tools.js';
import { createBlankPlan } from '../src/format/blank.js';
import { Session } from '../src/main/session.js';
import { unknownArguments } from '../src/agent/protocol.js';

let pass = 0;
let fail = 0;
const ok = (name: string, cond: boolean, detail: unknown = '') => {
  if (cond) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`  FAIL ${name} — ${JSON.stringify(detail)}`); }
};
const near = (a: number, b: number, tol = 0.05) => Math.abs(a - b) <= tol;
const FT = 120; // plan units per foot

// --- Lens → vertical field of view ----------------------------------------
// 50 mm on 3:2 full frame: 2·atan(12/50) = 26.99°.
ok('50 mm on a 3:2 frame is 27.0° tall', near(lensFovDeg(50, 3 / 2), 26.99), lensFovDeg(50, 3 / 2));
// iPhone main, 26 mm equivalent, 4:3 photo: the frame is 25.96 mm tall.
ok('iPhone 26 mm (4:3) is 53.0° tall', near(lensFovDeg(26), 53.0, 0.1), lensFovDeg(26));
ok('a longer lens sees less', lensFovDeg(77) < lensFovDeg(26) && lensFovDeg(13) > lensFovDeg(26));

// --- Pose from plan units ---------------------------------------------------
// Eye 25 ft up on a lift at plan (10 ft, −20 ft), facing the top of the plan.
const lift = photoCameraPose({ x: 10 * FT, y: -20 * FT, heightFt: 25, look: { turnDeg: 0, tiltDeg: -20 }, fovDeg: 50 });
ok('eye x goes through worldX', near(lift.position[0], worldX(10 * FT), 1e-9), lift.position);
ok('eye z is −plan y (worldZ)', near(lift.position[2], worldZ(-20 * FT), 1e-9) && lift.position[2] > 0, lift.position);
ok('25 ft up is 7.62 m', near(lift.position[1], 7.62, 0.001), lift.position[1]);
ok('turn 0 faces the top of the plan (world −z)', lift.target[2] < lift.position[2] && near(lift.target[0], lift.position[0], 1e-9), lift);
ok('tilt −20 looks down', lift.target[1] < lift.position[1]);
const right = photoCameraPose({ x: 0, y: 0, heightFt: 5.5, look: { turnDeg: 90, tiltDeg: 0 }, fovDeg: 50 });
ok('turn 90 faces the right of the plan (clockwise)', right.target[0] > 0 && near(right.target[2], 0, 1e-9), right);
const back = describePose(lift);
ok('the pose reads back as given', near(back.turnDeg, 0) && near(back.tiltDeg, -20) && near(back.heightFt, 25) && near(back.x, 10 * FT, 1e-6) && near(back.y, -20 * FT, 1e-6), back);
ok('turn 270 reads back 270', near(describePose(photoCameraPose({ x: 0, y: 0, heightFt: 5, look: { turnDeg: -90, tiltDeg: 0 }, fovDeg: 40 })).turnDeg, 270));

// Looking at a point: what is right of it on the plan shows right on screen.
const eye = { x: 0, y: -40 * FT };
const target = { x: 0, y: 0, heightFt: 4 };
const pose = photoCameraPose({ ...eye, heightFt: 25, look: target, fovDeg: lensFovDeg(26) });
const cam = new THREE.PerspectiveCamera(pose.fov, 4 / 3, 0.05, 500);
cam.position.set(...pose.position);
cam.lookAt(new THREE.Vector3(...pose.target));
cam.updateMatrixWorld(true);
const centre = new THREE.Vector3(...pose.target).project(cam);
ok('the look-at point is mid-screen', near(centre.x, 0, 1e-6) && near(centre.y, 0, 1e-6), centre);
const planRight = new THREE.Vector3(worldX(10 * FT), 4 * FT * M, worldZ(0)).project(cam);
ok('plan right of the target shows screen right', planRight.x > 0.1, planRight);
const planUp = new THREE.Vector3(0, 4 * FT * M, worldZ(15 * FT)).project(cam);
ok('further up the plan (away from the camera) shows higher', planUp.y > 0.05, planUp);
ok('the camera stands 25 ft up', near(cam.position.y / (FT * M), 25, 1e-6));

// --- set_view sends the pose to the window -------------------------------
async function viaSetView() {
  const blank = createBlankPlan({ room: { width: 100 * FT, depth: 50 * FT }, roomName: 'Photo Hall' });
  const dir = mkdtempSync(join(tmpdir(), 'vd-photo-'));
  const planPath = join(dir, 'Photo Hall.rv4');
  writeFileSync(planPath, blank.file!);
  const session = new Session(planPath, blank.file!);
  const extent = session.scene.roomExtent!;
  const ops: Array<{ op: string; args: Record<string, unknown> }> = [];
  const dispatch = createAgentDispatcher({
    invoke: async () => ({ ok: true }),
    session: () => session,
    capturePng: async () => null,
    showDoc: () => undefined,
    openPlan: async () => null,
    ui: async (op: string, args: Record<string, unknown>) => {
      ops.push({ op, args });
      return { mode: '3d' };
    },
  } as unknown as Parameters<typeof createAgentDispatcher>[0]);

  ok('set_view takes the photo camera arguments',
    unknownArguments('set_view', { xFt: 1, yFt: 2, heightFt: 25, lookAtXFt: 3, lookAtYFt: 4, lookAtHeightFt: 5, turnDeg: 0, tiltDeg: 0, lensMm: 26, fovDeg: 50 }) === null);

  const reply = await dispatch('set_view', { xFt: 50, yFt: 45, heightFt: 25, lookAtXFt: 50, lookAtYFt: 5, lensMm: 26 });
  const sent = ops.find((o) => o.op === 'view.camera')?.args.pose as { position: number[]; target: number[]; fov: number } | undefined;
  ok('set_view succeeds', reply.ok, reply);
  ok('the window gets a pose', !!sent, ops);
  if (sent) {
    // 50 ft from the left, 45 ft down from the top edge (maxY): plan y = maxY − 45 ft.
    ok('the eye goes through frame.ts from plan feet',
      near(sent.position[0], worldX(extent.minX + 50 * FT), 1e-9) && near(sent.position[2], worldZ(extent.maxY - 45 * FT), 1e-9), { sent, extent });
    ok('the eye is 25 ft up', near(sent.position[1], 25 * FT * M, 1e-9));
    ok('it looks toward the top of the room (world −z)', sent.target[2] < sent.position[2]);
    ok('the lens sets the field of view', near(sent.fov, lensFovDeg(26), 1e-9), sent.fov);
  }
  const report = (reply.result as { photoCamera?: Record<string, number> }).photoCamera;
  ok('the reply reads the spot back', report?.xFt === 50 && report?.yFt === 45 && near(report?.turnDeg ?? -1, 0) && (report?.tiltDeg ?? 0) < 0 && report?.lensMm === 26, report);
  ok('nothing else in set_view goes to view.set as a photo key',
    !Object.keys(ops.find((o) => o.op === 'view.set')?.args ?? {}).some((k) => k === 'xFt' || k === 'lensMm'), ops);

  ops.length = 0;
  const standing = await dispatch('set_view', { xFt: 10, yFt: 10, turnDeg: 90 });
  const p2 = ops.find((o) => o.op === 'view.camera')?.args.pose as { position: number[]; target: number[]; fov: number } | undefined;
  ok('standing defaults: 5.5 ft, 26 mm', standing.ok && !!p2 && near(p2.position[1], 5.5 * FT * M, 1e-9) && near(p2.fov, lensFovDeg(26), 1e-9), p2);
  ok('turnDeg with xFt is a clockwise heading (90 = right)', !!p2 && p2.target[0] > p2.position[0] && near(p2.target[2], p2.position[2], 1e-9), p2);

  ops.length = 0;
  await dispatch('set_view', { turnDeg: 30 });
  const orbit = ops.find((o) => o.op === 'view.camera')?.args;
  ok('turnDeg alone still orbits', orbit?.turnDeg === 30 && orbit?.pose === undefined, orbit);

  const bad = await dispatch('set_view', { heightFt: 25 });
  ok('a height without a spot is refused', !bad.ok && /xFt and yFt/.test(String((bad as { reason?: string }).reason)), bad);
  const both = await dispatch('set_view', { xFt: 1, yFt: 1, lensMm: 26, fovDeg: 50 });
  ok('lensMm and fovDeg together are refused', !both.ok, both);
}

viaSetView()
  .catch((err) => { fail++; console.log(`  FAIL set_view threw — ${String(err)}`); })
  .finally(() => {
    console.log(`\nphoto camera: ${pass} passed, ${fail} failed`);
    if (fail) process.exit(1);
  });
