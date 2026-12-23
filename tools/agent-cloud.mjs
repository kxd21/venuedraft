#!/usr/bin/env node
/**
 * Runs VenueDraft for an AI on a machine with no screen (a cloud container, CI)
 * and calls its AI bridge from the shell. One command instead of starting
 * Xvfb, turning on AI assistants in settings, launching the dev app, finding
 * the bridge token and waiting for it to answer.
 *
 *   node tools/agent-cloud.mjs start [plan.vd]   start (or restart) the app; waits until the bridge answers (WEBGL=1 for 3D pictures)
 *   node tools/agent-cloud.mjs call <tool> ['{"json":"args"}' | -]   one tool call; - reads args from stdin
 *   node tools/agent-cloud.mjs stop
 *
 * The app runs from source (electron-vite dev), so renderer edits reload by
 * themselves; main-process or library edits need `start` again (about 15 s).
 * Logs go to /tmp/venuedraft-agent.log.
 */

import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, openSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const USER_DATA = process.env.VENUEDRAFT_USER_DATA || path.join(homedir(), '.config', 'groundplan-development');
const BRIDGE = path.join(USER_DATA, 'agent-bridge.json');
const PID_FILE = '/tmp/venuedraft-agent.pid';
const LOG = '/tmp/venuedraft-agent.log';
const DISPLAY = process.env.DISPLAY || ':99';

function call(tool, args = {}, timeoutMs = 600_000) {
  const bridge = JSON.parse(readFileSync(BRIDGE, 'utf8'));
  const body = JSON.stringify({ tool, args });
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: bridge.port,
        path: '/call',
        method: 'POST',
        timeout: timeoutMs,
        headers: { Authorization: `Bearer ${bridge.token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(text));
          } catch {
            reject(new Error(`bridge answered ${res.statusCode}: ${text.slice(0, 200)}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('bridge call timed out')));
    req.end(body);
  });
}

function stop() {
  if (existsSync(PID_FILE)) {
    const pid = Number(readFileSync(PID_FILE, 'utf8'));
    try {
      // The dev server and its Electron child share the group we started.
      process.kill(-pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
    rmSync(PID_FILE, { force: true });
  }
  rmSync(BRIDGE, { force: true });
}

function ensureDisplay() {
  if (process.platform !== 'linux' || process.env.DISPLAY) return;
  const socket = `/tmp/.X11-unix/X${DISPLAY.replace(':', '')}`;
  const lock = `/tmp/.X${DISPLAY.replace(':', '')}-lock`;
  if (existsSync(socket)) {
    // A display that was killed leaves its socket behind. Only trust one whose owner still runs.
    let owner = 0;
    try {
      owner = Number(readFileSync(lock, 'utf8').trim());
      process.kill(owner, 0);
      return;
    } catch (error) {
      if (!owner || error.code !== 'ESRCH') return;
      rmSync(socket, { force: true });
      rmSync(lock, { force: true });
    }
  }
  const xvfb = spawn('Xvfb', [DISPLAY, '-screen', '0', '1920x1200x24', '-nolisten', 'tcp'], { detached: true, stdio: 'ignore' });
  xvfb.unref();
  for (let i = 0; i < 50 && !existsSync(socket); i++) execSync('sleep 0.1');
}

function allowAssistants() {
  mkdirSync(USER_DATA, { recursive: true });
  const file = path.join(USER_DATA, 'settings.json');
  let settings = {};
  try {
    settings = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    /* new */
  }
  settings.assistants = { ...(settings.assistants ?? {}), allowLocalAgents: true };
  writeFileSync(file, JSON.stringify(settings, null, 2));
}

async function start(plan) {
  const t0 = Date.now();
  stop();
  ensureDisplay();
  allowAssistants();
  // WEBGL=1 draws the 3D view with SwiftShader (slow, about 6 s a frame) so 3D screenshots work.
  const gpu = process.env.WEBGL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu'];
  const args = ['electron-vite', 'dev', '--', '--no-sandbox', ...gpu, '--remote-debugging-port=9222'];
  if (plan) args.push(path.resolve(plan));
  const out = openSync(LOG, 'w');
  const child = spawn('npx', args, {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', out, out],
    // GROUNDPLAN_E2E skips the launch-time update and catalog prompts, which
    // nobody is there to answer.
    env: { ...process.env, DISPLAY, CI: '1', GROUNDPLAN_E2E: '1' },
  });
  child.unref();
  writeFileSync(PID_FILE, String(child.pid));
  for (let i = 0; i < 240; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      process.kill(child.pid, 0);
    } catch {
      console.error(`VenueDraft stopped while starting:\n${readFileSync(LOG, 'utf8').split('\n').slice(-15).join('\n')}`);
      process.exit(1);
    }
    if (!existsSync(BRIDGE)) continue;
    try {
      const reply = await call('get_app_info', {}, 5000);
      if (reply.ok) {
        // The window opens the plan once it has loaded, a moment after the bridge is up.
        let opened = null;
        for (let n = 0; plan && !opened?.file && n < 40; n++) {
          if (n) await new Promise((r) => setTimeout(r, 250));
          opened = (await call('get_plan', { limit: 0 }, 20_000)).result ?? null;
        }
        console.log(
          JSON.stringify({
            ready: true,
            seconds: Math.round((Date.now() - t0) / 100) / 10,
            version: reply.result?.version,
            plan: opened?.file ?? null,
            call: 'node tools/agent-cloud.mjs call <tool> \'{...}\'',
          }),
        );
        return;
      }
    } catch {
      /* not up yet */
    }
  }
  console.error(`VenueDraft did not answer within 2 minutes; see ${LOG}`);
  process.exit(1);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'start') {
  await start(rest[0]);
} else if (command === 'stop') {
  stop();
  console.log('stopped');
} else if (command === 'call' && rest[0]) {
  const raw = rest[1] === '-' ? readFileSync(0, 'utf8') : (rest[1] ?? '{}');
  const reply = await call(rest[0], JSON.parse(raw));
  if (reply.imagePng && process.env.IMAGE_OUT) {
    writeFileSync(process.env.IMAGE_OUT, Buffer.from(reply.imagePng, 'base64'));
    reply.imagePng = `written to ${process.env.IMAGE_OUT}`;
  }
  console.log(JSON.stringify(reply, null, 1));
  if (!reply.ok) process.exit(2);
} else {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(2, 15).join('\n'));
  process.exit(command ? 1 : 0);
}
