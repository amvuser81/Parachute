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
  console.error('[tests] dist is missing or was built without test hooks. Run npm test first.');
  process.exit(1);
}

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

function runSelfTest() {
  return new Promise((resolve) => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'parachute-selftest-'));
    const env = {
      ...cleanEnv(),
      PA_TEST_HOOKS: HOOKS_PATH,
      PA_SELFTEST: '1',
      PA_USER_DATA: userData,
    };
    let output = '';
    const child = spawn(electron, [ROOT, '--smoke'], {
      cwd: ROOT,
      env,
      windowsHide: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const onData = (chunk) => {
      const text = chunk.toString('utf8');
      output += text;
      process.stdout.write(text);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      output += text;
      process.stderr.write(text);
    });
    const timer = setTimeout(() => {
      console.error('[tests] self-test timed out');
      try {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } catch (_err) {
        child.kill();
      }
    }, 60000);
    child.on('error', (err) => {
      clearTimeout(timer);
      console.error('[tests] self-test spawn error:', err && err.message ? err.message : String(err));
      try {
        fs.rmSync(userData, { recursive: true, force: true });
      } catch (_err) {
        /* ignore */
      }
      resolve(false);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const pass = code === 0 && output.includes('SELFTEST_PASS') && !output.includes('SELFTEST_FAIL');
      setTimeout(() => {
        try {
          fs.rmSync(userData, { recursive: true, force: true });
        } catch (_err) {
          /* ignore */
        }
        resolve(pass);
      }, 250);
    });
  });
}

function runNodeTest(file, label) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'tests', file)], {
      cwd: ROOT,
      env: cleanEnv(),
      stdio: 'inherit',
    });
    child.on('error', (err) => {
      console.error(`[tests] ${label} spawn error:`, err && err.message ? err.message : String(err));
      resolve(false);
    });
    child.on('close', (code) => resolve(code === 0));
  });
}

console.log('[tests] ===== built-in self-test =====');
const selftestOk = await runSelfTest();
console.log(`[tests] self-test: ${selftestOk ? 'PASS' : 'FAIL'}`);
console.log('\n[tests] ===== local Parakeet transcription check =====');
const parakeetOk = await runNodeTest('parakeet-e2e.mjs', 'Parakeet e2e');
console.log(`[tests] Parakeet e2e: ${parakeetOk ? 'PASS' : 'FAIL'}`);
console.log('\n[tests] ===== real-OCR end-to-end checks =====');
const ocrOk = await runNodeTest('ocr-e2e.mjs', 'OCR e2e');
console.log(`[tests] OCR e2e: ${ocrOk ? 'PASS' : 'FAIL'}`);
if (!selftestOk || !parakeetOk || !ocrOk) {
  console.error('[tests] TESTS_FAIL');
  process.exit(1);
}
console.log('[tests] TESTS_PASS');
