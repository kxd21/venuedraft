// The AI connector's hidden copy hands icon clicks to a real VenueDraft (src/main/mcp-handoff.ts).
import assert from 'node:assert/strict';
import { bundlePathFromExec, handoffOpenArgs, makeHandoffGate } from '../src/main/mcp-handoff.js';

assert.equal(bundlePathFromExec('/Applications/VenueDraft.app/Contents/MacOS/VenueDraft'), '/Applications/VenueDraft.app');
assert.equal(bundlePathFromExec('/Users/p/My Apps/VenueDraft.app/Contents/MacOS/VenueDraft'), '/Users/p/My Apps/VenueDraft.app');
assert.equal(bundlePathFromExec('/home/p/node_modules/electron/dist/electron'), null);

assert.deepEqual(handoffOpenArgs('/Applications/VenueDraft.app'), ['-n', '/Applications/VenueDraft.app']);
assert.deepEqual(handoffOpenArgs('/A.app', { file: '/x/plan.vd' }), ['-n', '-a', '/A.app', '/x/plan.vd']);
assert.deepEqual(handoffOpenArgs('/A.app', { url: 'groundplan://run/fit' }), ['-n', '-a', '/A.app', 'groundplan://run/fit']);

let t = 0;
const gate = makeHandoffGate(3000, () => t);
assert.equal(gate(), true);
t = 1000;
assert.equal(gate(), false, 'a second event from the same click is ignored');
t = 4500;
assert.equal(gate(), true, 'a later click opens again');

console.log('mcp handoff: all checks passed');
