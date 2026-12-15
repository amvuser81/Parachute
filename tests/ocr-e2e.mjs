import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electron = require('electron');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOKS_PATH = path.join(ROOT, 'tests', 'ocr-e2e-hooks.cjs');

function hasTestBuild() {
  const assets = path.join(ROOT, 'dist', 'assets');
  return (
    fs.existsSync(path.join(ROOT, 'dist', 'index.html')) &&
    fs.existsSync(assets) &&
    fs.readdirSync(assets).some((name) => name.startsWith('ocr-e2e-renderer-'))
  );
}

if (!hasTestBuild()) {
  console.error('[ocr-e2e] dist is missing or was built without test hooks. Run npm run test:ocr first.');
  process.exit(1);
}

const SCENARIOS = [
  {
    mode: 'real',
    args: [],
    timeoutMs: 120000,
    env: {
      PA_OCR_FIXTURE: '1',
      PA_READER_TEST: '1',
      PA_TEST_SAY: '1',
      PA_TEST_EXTERNAL: '1',
      PA_TEST_FREEBUFF: 'found',
    },
  },
  {
    mode: 'unavailable',
    args: [],
    timeoutMs: 60000,
    env: {
      PA_OCR_FIXTURE: '1',
      PA_READER_TEST: '1',
      PA_TEST_SAY: '1',
      PA_TEST_OCR: 'error',
    },
  },
  {
    mode: 'dpi',
    args: ['--force-device-scale-factor=1.5'],
    timeoutMs: 60000,
    env: {
      PA_OCR_FIXTURE: '1',
      PA_READER_TEST: '1',
      PA_TEST_SAY: '1',
      PA_TEST_EXTERNAL: '1',
      PA_TEST_FREEBUFF: 'found',
    },
  },
];

function cleanEnv() {
  const env = { ...process.env };
  for (const key of [
    'PA_SELFTEST',
    'PA_READER_TEST',
    'PA_SMOKE',
    'PA_TEST_OCR',
    'PA_OCR_FIXTURE',
    'PA_OCR_E2E',
    'PA_TEST_HOOKS',
    'PA_TEST_HOOKS_BUILD',
    'PA_USER_DATA',
    'ELECTRON_RUN_AS_NODE',
  ]) {
    delete env[key];
  }
  return env;
}

function killTree(child) {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    } else {
      child.kill('SIGKILL');
    }
  } catch (_err) {
    try {
      child.kill();
    } catch (_err2) {
      /* ignore */
    }
  }
}

function runScenario(scenario) {
  return new Promise((resolve) => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), `parachute-ocr-e2e-${scenario.mode}-`));
    const env = {
      ...cleanEnv(),
      PA_USER_DATA: userData,
      PA_TEST_HOOKS: HOOKS_PATH,
      PA_OCR_E2E: scenario.mode,
      ...scenario.env,
    };
    let output = '';
    let timedOut = false;
    const child = spawn(electron, [...scenario.args, ROOT], {
      cwd: ROOT,
      env,
      windowsHide: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      output += text;
      process.stdout.write(text);
    });
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      output += text;
      process.stderr.write(text);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      console.error(`[ocr-e2e] TIMEOUT ${scenario.mode} after ${scenario.timeoutMs} ms`);
      killTree(child);
    }, scenario.timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      console.error(`[ocr-e2e] SPAWN_ERROR ${scenario.mode}: ${err && err.message ? err.message : String(err)}`);
      try {
        fs.rmSync(userData, { recursive: true, force: true });
      } catch (_err) {
        /* ignore */
      }
      resolve(false);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const passed = !timedOut && code === 0 && output.includes(`OCR_E2E_PASS ${scenario.mode}`);
      if (!passed && !output.includes(`OCR_E2E_FAIL ${scenario.mode}`)) {
        console.error(`[ocr-e2e] ${scenario.mode} exited with code ${code}`);
      }
      setTimeout(() => {
        try {
          fs.rmSync(userData, { recursive: true, force: true });
        } catch (_err) {
          /* ignore locked temp folder */
        }
        resolve(passed);
      }, 250);
    });
  });
}

const onlyArg = process.argv.find((arg) => arg.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : '';
const scenarios = only ? SCENARIOS.filter((s) => s.mode === only) : SCENARIOS;
if (!scenarios.length) {
  console.error(`[ocr-e2e] unknown --only value: ${only}. Use real, unavailable or dpi.`);
  process.exit(1);
}

let failed = 0;
for (const scenario of scenarios) {
  console.log(`\n[ocr-e2e] ===== ${scenario.mode} =====`);
  const ok = await runScenario(scenario);
  console.log(`[ocr-e2e] ${scenario.mode}: ${ok ? 'PASS' : 'FAIL'}`);
  if (!ok) failed++;
}
if (failed) {
  console.error(`[ocr-e2e] OCR_E2E_ALL_FAIL (${failed} scenario(s) failed)`);
  process.exit(1);
}
console.log('[ocr-e2e] OCR_E2E_ALL_PASS');
