import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PARAKEET_DIR = path.join(ROOT, 'parakeet');
const SERVER = path.join(PARAKEET_DIR, 'parakeet-server.exe');
const MODEL = path.join(PARAKEET_DIR, 'tdt-0.6b-v3-q8_0.gguf');
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'click-save.wav');

function fail(message) {
  console.error(`[parakeet-e2e] FAIL ${message}`);
  console.error('[parakeet-e2e] PARAKEET_E2E_FAIL');
  process.exit(1);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = address && typeof address === 'object' ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function waitForServer(port, child, timeoutMs) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const attempt = () => {
      if (settled) return;
      if (child.exitCode !== null) return finish(false);
      if (Date.now() > deadline) return finish(false);
      const socket = net.connect({ host: '127.0.0.1', port });
      socket.setTimeout(400);
      socket.once('connect', () => {
        socket.destroy();
        finish(true);
      });
      const retry = () => {
        socket.destroy();
        setTimeout(attempt, 120);
      };
      socket.once('error', retry);
      socket.once('timeout', retry);
    };
    attempt();
  });
}

if (!fs.existsSync(SERVER)) fail(`missing ${SERVER}`);
if (!fs.existsSync(MODEL)) fail(`missing ${MODEL}`);
if (!fs.existsSync(FIXTURE)) fail(`missing ${FIXTURE}`);

const port = await freePort();
if (!port) fail('could not open a local port');
const threads = Math.max(2, Math.min(4, os.cpus().length || 2));
const child = spawn(
  SERVER,
  ['--model', MODEL, '--host', '127.0.0.1', '--port', String(port), '--threads', String(threads)],
  { cwd: PARAKEET_DIR, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
);
let serverLog = '';
child.stdout.on('data', (chunk) => {
  serverLog += chunk.toString('utf8');
  if (serverLog.length > 4000) serverLog = serverLog.slice(-4000);
});
child.stderr.on('data', (chunk) => {
  serverLog += chunk.toString('utf8');
  if (serverLog.length > 4000) serverLog = serverLog.slice(-4000);
});

const killChild = () => {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill();
    }
  } catch (_err) {
    try {
      child.kill();
    } catch (_err2) {
      /* ignore */
    }
  }
};

try {
  const ready = await waitForServer(port, child, 25000);
  if (!ready) {
    throw new Error(`Parakeet server did not become ready. ${serverLog.split(/\r?\n/).filter(Boolean).slice(-3).join(' | ')}`);
  }
  const wav = fs.readFileSync(FIXTURE);
  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'click-save.wav');
  form.append('response_format', 'json');
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/v1/audio/transcriptions`, { method: 'POST', body: form, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  const text = String((data && data.text) || '').replace(/\s+/g, ' ').trim();
  const norm = text.toLowerCase().replace(/[^a-z ]+/g, '').replace(/\s+/g, ' ').trim();
  if (!norm.includes('click save')) throw new Error(`unexpected transcript: ${JSON.stringify(text)}`);
  console.log(`[parakeet-e2e] PASS local Parakeet transcript: "${text}" (${Date.now() - started} ms)`);
  console.log('[parakeet-e2e] PARAKEET_E2E_PASS');
} catch (err) {
  killChild();
  fail(err && err.message ? err.message : String(err));
}
killChild();
process.exit(0);
