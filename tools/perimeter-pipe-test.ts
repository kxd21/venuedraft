/**
 * Perimeter / side-wall lighting pipes: names (incl. the pull-sheet spelling
 * "Valence"), valance drop, plan size, weight and rating, lights hanging under
 * the pipe in 3D and in Front/Side, and the AI's add_perimeter_pipe.
 *
 *   npx tsx tools/perimeter-pipe-test.ts
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { classify, isListOnly } from '../src/inventory/classify.js';
import {
  isFlownPipe,
  pipeLengthFt,
  pipeName,
  pipePicks,
  pipeRating,
  pipeTrimFt,
  pipeValanceFt,
  pipeWeight,
  valancePieces,
} from '../src/inventory/flown-pipe.js';
import { suggestLayer } from '../src/format/layers.js';
import { inferSpec } from '../src/format/definition.js';
import { gearSize } from '../src/format/place.js';
import { ratingFor, spatialCheck, weightOf, type SpatialItem } from '../src/format/load-check.js';
import { buildGear, gearKind, trussSize } from '../src/renderer/src/gear3d/recipes.js';
import { Kit } from '../src/renderer/src/gear3d/kit.js';
import { M } from '../src/renderer/src/gear3d/frame.js';
import type { Room3D } from '../src/renderer/src/gear3d/placement.js';
import { elevationCategory, elevationProfile } from '../src/renderer/src/elevation-profiles.js';
import { createAgentDispatcher } from '../src/main/agent-tools.js';
import { createBlankPlan } from '../src/format/blank.js';
import { Session } from '../src/main/session.js';

// Plan3DView and ElevationCanvas pull in stylesheets; node only needs their builders.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require.extensions['.css'] = () => undefined;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildScene } = require('../src/renderer/src/Plan3DView.js') as typeof import('../src/renderer/src/Plan3DView.js');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { drapeJoins, placeItems } = require('../src/renderer/src/ElevationCanvas.js') as typeof import('../src/renderer/src/ElevationCanvas.js');

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? '  ok ' : ' FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 400)}` : ''}`);
};
const near = (a: number | undefined, b: number, tol = 0.01) => a != null && Math.abs(a - b) <= tol;

const IN = 10;
const FT = 120;
const PIPE = "Perimeter Pipe 40' White Valance 3'";
const VALENCE = "Perimeter Pipe 40' White Valence 1'";

// --- names ----------------------------------------------------------------
for (const name of [PIPE, VALENCE, 'Lighting Pipe', "Pipe Batten 30'", 'Hanging Pipe 20\'', 'Side-Wall Pipe']) {
  check(`"${name}" is a flown pipe`, isFlownPipe(name));
  check(`"${name}" classifies as rigging (truss)`, classify(name).category === 'truss', classify(name));
  check(`"${name}" goes on the Rigging layer`, suggestLayer(name) === 'rigging', suggestLayer(name));
  check(`"${name}" is drawn, not soft goods`, !isListOnly({ name }) && elevationCategory(name) === 'truss');
  check(`"${name}" is truss in 3D`, gearKind(name) === 'truss');
}
for (const name of ["White Valence Tie On 3'H x 10'W", 'Chauvet COLORdash Batten', 'Pipe Light Tree', 'Pipe Clamp', "Schedule 40 Pipe 10'"]) {
  check(`"${name}" is not a flown pipe`, !isFlownPipe(name));
}
check('a valance on its own stays soft goods', classify("White Valence Tie On 3'H x 10'W").category === 'not-drawn');

// --- valance drop and length ----------------------------------------------
check('"Valance 3\'" is a 3 ft drop', pipeValanceFt(PIPE) === 3);
check('"Valence 1\'" is a 1 ft drop', pipeValanceFt(VALENCE) === 1);
check('"1\' White Valance" before the word', pipeValanceFt("Perimeter Pipe 40' 1' White Valance") === 1);
check('no drop named: 3 ft, not the pipe length', pipeValanceFt("Perimeter Pipe 40' White Valance") === 3);
check('no valance: undefined', pipeValanceFt("Lighting Pipe 20'") === undefined);
check('length from the name', pipeLengthFt(PIPE) === 40 && pipeLengthFt(VALENCE) === 40 && pipeLengthFt("Pipe Batten 30'") === 30);
check('pipeName round trips', pipeName(40, 3) === PIPE && pipeName(25, 0) === "Perimeter Pipe 25'" && pipeName(30, 1, 'black') === "Perimeter Pipe 30' Black Valance 1'");
check('valance pieces are 10 ft wide', valancePieces(40) === 4 && valancePieces(41) === 5 && valancePieces(37) === 4 && valancePieces(40, 0) === 0);

// --- plan and spec ---------------------------------------------------------
const size = gearSize(PIPE);
check('plan symbol is a 40 ft strip, 2 in deep', size.width === 40 * FT && size.height === 2 * IN, size);
check('unnamed length: 10 ft', gearSize('Lighting Pipe').width === 10 * FT);
const spec = inferSpec(PIPE);
check('spec: rigging at trim, its valance under it', spec.category === 'rigging' && spec.height === 3 * FT && spec.elevation === 13 * FT, spec);
check('trim: 1.5 ft under the ceiling, 16 ft unknown', pipeTrimFt(20) === 18.5 && pipeTrimFt(0) === 16 && pipeTrimFt(null) === 16);

// --- weight and rating -----------------------------------------------------
const w = pipeWeight(40, 3);
check('schedule 40 1-1/2 in: 2.72 lb/ft', w.pipeLb === 108.8, w);
check('valance estimate 0.15 lb/sq ft', w.valanceLb === 18 && w.estimated, w);
check('bare pipe weight is published, not estimated', !pipeWeight(20, 0).estimated && pipeWeight(20, 0).totalLb === 54.4);
check('one pick every 10 ft, ends included', pipePicks(40) === 5 && pipePicks(10) === 2);
check('planning rating 25 lb/ft', pipeRating(40).ratedLb === 1000 && /schedule 40/.test(pipeRating(40).basis));
check('ratingFor reads a pipe by name', ratingFor(PIPE, 'truss')?.ratedLb === 1000);

// Lights hung under a pipe load it; they do not clash with its valance.
const trim = 16 * FT;
const pipeItem: SpatialItem = { id: 1, name: PIPE, category: 'truss', minX: 0, maxX: 40 * FT, minY: 0, maxY: 2 * IN, bottom: trim - 3 * FT, top: trim };
const lights: SpatialItem[] = [5, 15, 25, 35].map((x, i) => ({
  id: 10 + i,
  name: 'Wash Light',
  category: 'moving-light',
  minX: x * FT - 6 * IN,
  maxX: x * FT + 6 * IN,
  minY: -5 * IN,
  maxY: 7 * IN,
  bottom: trim - 2 * IN - 20 * IN,
  top: trim - 2 * IN,
}));
const report = spatialCheck([pipeItem, ...lights]);
const load = report.loads.find((l) => l.id === 1);
check('the pipe carries its lights', load?.carries.length === 4 && load.carries.every((c) => c.how === 'hangs-from'), report);
check('the pipe rating uses its length, not a truss table', load?.ratedLb === 1000 && /schedule 40/.test(load.note), load);
check('lights in the valance are not clashes', report.conflicts.length === 0, report.conflicts);
const weighed = weightOf(pipeItem);
check('weightOf a pipe: pipe + valance, estimated', near(weighed.weightLb, 126.8, 0.1) && weighed.estimated, weighed);

// --- 3D: the recipe and lights under it -----------------------------------
const kit = new Kit();
buildGear(kit, { name: PIPE, w: 40 * 0.3048, d: 0.05, trim: 16 * 0.3048 });
const box = kit.build().box;
check('3D pipe top at trim', near(box.max.y, 16 * 0.3048, 0.02) || box.max.y > 16 * 0.3048, box);
check('3D valance hangs 3 ft under trim', near(box.min.y, 13 * 0.3048, 0.02), box);
check('pipe section is 2 in, so lights hang right under it', near(trussSize(PIPE, 12, 0.05), 2 * 0.0254, 1e-6));

const item = (id: number, name: string, kind: string, x: number, y: number, w: number, d: number, facing: number) =>
  ({ id, name, kind, x: x * FT, y: y * FT, w: w * FT, d: d * FT, facing, outline: [] }) as unknown as Room3D['items'][number];
const room = (items: Room3D['items']): Room3D => ({
  walls: [],
  partitions: [],
  floorLines: [],
  drapes: [],
  items,
  minX: 0,
  minY: -10 * FT,
  maxX: 50 * FT,
  maxY: 40 * FT,
  stage: [25 * FT, 0],
  audience: [25 * FT, 20 * FT],
});
const scene3d = buildScene(room([item(1, PIPE, 'truss', 20, 38, 40, 2 / 12, -Math.PI / 2), item(2, 'Moving Light Wash', 'moving-light', 20, 38, 1.2, 1.2, -Math.PI / 2)]), 20 * FT, true);
const pipeBox = scene3d.footprints.get(1);
const lightBox = scene3d.footprints.get(2);
check('3D: the light over the pipe hangs under it', !!pipeBox && !!lightBox && lightBox.max.y <= 16 * FT * M - 0.04 && lightBox.max.y > 16 * FT * M - 0.15, {
  pipe: pipeBox?.max.y,
  light: lightBox?.max.y,
});
check('3D: hung light is up in the air', !!lightBox && lightBox.min.y > 10 * FT * M);
scene3d.dispose();
// A pipe given its own height (its underside, the valance hem) takes its lights with it.
const raised = buildScene(
  room([item(1, PIPE, 'truss', 20, 38, 40, 2 / 12, -Math.PI / 2), item(2, 'Moving Light Wash', 'moving-light', 20, 38, 1.2, 1.2, -Math.PI / 2)]),
  30 * FT,
  true,
  undefined,
  undefined,
  'high',
  new Map([[1, 20 * FT]]),
);
const rp = raised.footprints.get(1)!;
const rl = raised.footprints.get(2)!;
check('3D: a set height puts the valance hem there', near(rp.min.y, 20 * FT * M, 0.02), rp.min.y);
check('3D: and its lights hang under the raised pipe', rl.max.y > 22.5 * FT * M && rl.max.y < 23 * FT * M, rl.max.y);
raised.dispose();

// --- Front/Side ------------------------------------------------------------
const profile = elevationProfile({ name: PIPE, span: 40 * FT, across: 2 * IN, facing: 'front', trimHeight: 16 * FT });
const pts = profile.ops.flatMap((op) => (op.k === 'shape' ? [op] : []));
check('elevation: a thin pipe line at trim', pts.some((op) => op.fill === 'ink' && Math.min(...op.pts.filter((_, i) => i % 2)) === 16 * FT - 2 * IN));
check('elevation: the valance hangs 3 ft below', pts.some((op) => op.fill === 'sheet' && Math.min(...op.pts.filter((_, i) => i % 2)) === 13 * FT));
const edge = elevationProfile({ name: PIPE, span: 2 * IN, across: 40 * FT, facing: 'side', trimHeight: 16 * FT });
check('elevation edge-on: the pipe section', edge.ops.some((op) => op.k === 'circle'));
const elev = placeItems(
  [
    { id: 1, name: PIPE, x: 20 * FT, y: 38 * FT, width: 40 * FT, height: 2 * IN },
    { id: 2, name: 'Moving Light Wash', x: 20 * FT, y: 38 * FT, width: 14 * IN, height: 14 * IN },
  ],
  'front',
  new Set(),
  16 * FT,
);
const ep = elev.find((p) => p.id === 2)!;
check('elevation: a light over the pipe hangs under it', near(ep.bottom + ep.profile.height, 16 * FT - 2 * IN, 0.5), { bottom: ep.bottom, h: ep.profile.height });

// Drape: joined sections read as one cloth, with uprights only at the open ends.
{
  const D = "Black Velour Drape 5'H x 5'W";
  const sec = (id: number, x: number, y: number, turned = false, name = D) => ({ id, name, x: x * FT, y: y * FT, width: turned ? 2 * IN : 5 * FT, height: turned ? 5 * FT : 2 * IN });
  const line = [sec(1, 2.5, 10), sec(2, 7.5, 10), sec(3, 12.5, 10), sec(4, 15, 7.5, true)];
  const join = (i: number, view: 'front' | 'side' = 'front') => drapeJoins(line[i]!, line, view);
  check('drape joins: open at the left end', !join(0).left && join(0).right, join(0));
  check('drape joins: the middle carries on both ways', join(1).left && join(1).right, join(1));
  check('drape joins: a corner carries on too', join(2).left && join(2).right, join(2));
  check('drape joins: edge-on from the audience, the open end is nearest', !join(3).near, join(3));
  const seen = placeItems([...line, { id: 5, name: "Triple Upright 10'-25' on 24\" Base", x: 5 * FT, y: 10 * FT, width: 2 * FT, height: 2 * FT }], 'front', new Set(), 16 * FT);
  // A pole is a stroked line standing the height of the drape.
  const poles = (id: number) =>
    seen.find((p) => p.id === id)!.profile.ops.filter((op) => op.k === 'line' && !op.thin && op.pts[0] === op.pts[2] && Math.abs(op.pts[3]! - op.pts[1]!) > 4 * FT).length;
  check('front view: no pole in the middle section', poles(2) === 0, poles(2));
  check('front view: the open end keeps its pole', poles(1) > 0);
  check('front view: a placed upright is painted before the cloth', seen.findIndex((p) => p.id === 5) < seen.findIndex((p) => p.id === 1));
}

// --- the AI tool ---------------------------------------------------------
async function tool() {
  const dir = mkdtempSync(join(tmpdir(), 'gp-pipe-'));
  const blank = createBlankPlan({ room: { width: 60 * FT, depth: 40 * FT }, roomName: 'Hall' });
  const planPath = join(dir, 'Hall.rv4');
  writeFileSync(planPath, blank.file!);
  const session = new Session(planPath, blank.file!);
  const extent = session.scene.roomExtent!;
  let next = 500;
  const invoked: Array<{ channel: string; args: unknown[] }> = [];
  const dispatch = createAgentDispatcher({
    invoke: async (channel, ...args) => {
      invoked.push({ channel, args });
      if (channel === 'plan:place-gear') return { ok: true, created: [next++], method: 'synth', doc: { fake: true } };
      if (channel === 'plan:selection-elevations') return (args[0] as number[]).map((id) => ({ id, key: `k${id}` }));
      return { ok: true, doc: { fake: true } };
    },
    session: () => session,
    capturePng: async () => null,
    showDoc: () => undefined,
    openPlan: async () => null,
  });
  const reply = await dispatch('add_perimeter_pipe', { wall: 'left', fixture: 'Moving Light Wash', fixtureSpacingFt: 10 });
  check('add_perimeter_pipe succeeds', reply.ok, reply);
  const r = reply.result as {
    pipe: { id: number; name: string; lengthFt: number; from: { xFt: number; yFt: number }; to: { xFt: number; yFt: number }; trimFt: number; elevationFt: number };
    valance: { pieces: number; dropFt: number };
    fixtures: { count: number; ids: number[]; spacingFt: number; elevationFt: number };
    weight: { pipeLb: number; valanceLb: number; totalLb: number };
    picks: number;
  };
  const places = invoked.filter((c) => c.channel === 'plan:place-gear');
  check('the pipe runs down the left wall, 1.5 ft in', r.pipe.from.xFt === 1.5 && r.pipe.to.xFt === 1.5 && r.pipe.from.yFt === 1.5 && r.pipe.to.yFt === 38.5, r.pipe);
  check('length: the wall less clearance', r.pipe.lengthFt === 37 && r.pipe.name === "Perimeter Pipe 37' White Valance 3'", r.pipe);
  check('it is placed at the run\'s middle', places[0]?.args[0] === r.pipe.name && places[0]?.args[1] === extent.minX + 1.5 * FT && places[0]?.args[2] === extent.maxY - 20 * FT, places[0]?.args);
  check('sized to the run, 2 in deep', invoked.some((c) => c.channel === 'plan:resize' && c.args[1] === 37 * FT && Math.abs((c.args[2] as number) - 20) < 0.01));
  check('turned to run down the wall, front into the room', invoked.some((c) => c.channel === 'plan:rotate' && c.args[0] === r.pipe.id && c.args[1] === 90));
  check('trim 16 ft with no ceiling known; elevation is its hem', r.pipe.trimFt === 16 && r.pipe.elevationFt === 13, r.pipe);
  check('valance: 4 pieces of 10 ft', r.valance.pieces === 4 && r.valance.dropFt === 3, r.valance);
  check('fixtures every 10 ft, centered', r.fixtures.count === 3 && r.fixtures.spacingFt === 10, r.fixtures);
  const lightsAt = places.slice(1).map((c) => (extent.maxY - (c.args[2] as number)) / FT);
  check('fixtures spread evenly along the pipe', lightsAt.length === 3 && near(lightsAt[0], 10, 0.01) && near(lightsAt[1], 20, 0.01) && near(lightsAt[2], 30, 0.01), lightsAt);
  check('fixtures hang under the pipe at trim', near(r.fixtures.elevationFt, 16 - 2 / 12 - 1.5, 0.01), r.fixtures);
  check('weight: pipe and valance', near(r.weight.pipeLb, 100.6, 0.1) && near(r.weight.valanceLb, 16.7, 0.1), r.weight);
  check('picks every 10 ft', r.picks === 5);

  invoked.length = 0;
  const top = await dispatch('add_perimeter_pipe', { wall: 'top', lengthFt: 40, valanceFt: 1, fixture: 'Par', fixtureCount: 4, heightFt: 18 });
  const t = top.result as typeof r;
  check('top wall: across the room, centered', t.pipe.from.yFt === 1.5 && t.pipe.from.xFt === 10 && t.pipe.to.xFt === 50, t.pipe);
  check('top wall: front faces down into the room', invoked.some((c) => c.channel === 'plan:rotate' && c.args[0] === t.pipe.id && c.args[1] === 180));
  check('1 ft valance: hem 1 ft under trim', t.pipe.elevationFt === 17 && t.valance.pieces === 4, t);
  check('fixtureCount spreads them evenly', t.fixtures.count === 4 && t.fixtures.spacingFt === 10, t.fixtures);

  const ends = await dispatch('add_perimeter_pipe', { x1Ft: 58.5, y1Ft: 5, x2Ft: 58.5, y2Ft: 25, valanceFt: 0 });
  const e = ends.result as typeof r;
  check('explicit ends, no valance', ends.ok && e.pipe.lengthFt === 20 && e.valance.pieces === 0 && e.pipe.name === "Perimeter Pipe 20'", e);
  check('no valance: elevation is the pipe itself', near(e.pipe.elevationFt, 16 - 2 / 12, 0.001), e.pipe);
  check('right side faces left into the room', invoked.some((c) => c.channel === 'plan:rotate' && c.args[0] === e.pipe.id && c.args[1] === 270));

  const both = await dispatch('add_perimeter_pipe', { wall: 'left', x1Ft: 1, y1Ft: 1, x2Ft: 1, y2Ft: 2 });
  check('wall and ends together are refused', !both.ok);
  const lonely = await dispatch('add_perimeter_pipe', { wall: 'left', fixtureCount: 3 });
  check('fixtureCount without a fixture is refused', !lonely.ok);
}

tool()
  .then(() => {
    console.log(`\nperimeter pipe: ${passed} passed, ${failed} failed`);
    if (failed) process.exit(1);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
