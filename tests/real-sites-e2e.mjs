/* Guarded real-website end-to-end checks.
   - Starts a separate Chrome with a temporary profile and remote debugging.
   - Starts Parachute (test build) with hooks that send every launch to that Chrome.
   - A local control server checks the foreground window before every real click, so a
     click can only land on the maximized test Chrome window, never on Freebuff or the
     user's own browser window. */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const electron = require('electron');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOOKS_PATH = path.join(ROOT, 'tests', 'real-sites-hooks.cjs');
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
// One shared site list: src/lib/sites.data.mjs is plain JavaScript read by the app and this test.
const { SITE_SPECS } = await import(pathToFileURL(path.join(ROOT, 'src', 'lib', 'sites.data.mjs')).href);
const SITE_URLS = {};
for (const site of SITE_SPECS) {
  SITE_URLS[site.id] = site.url;
  for (const alias of site.aliases) {
    const key = alias.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (key) SITE_URLS[key] = site.url;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function hasTestBuild() {
  const assets = path.join(ROOT, 'dist', 'assets');
  return (
    fs.existsSync(path.join(ROOT, 'dist', 'index.html')) &&
    fs.existsSync(assets) &&
    fs.readdirSync(assets).some((name) => name.startsWith('ocr-e2e-renderer-'))
  );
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
    'PA_REAL_SITES_TEST',
    'PA_REAL_CONTROL_PORT',
    'PA_REAL_CHROME_PID',
    'PA_REAL_SCREENSHOT',
    'PA_REAL_SCREENSHOT_OCR',
    'PA_REAL_SCREENSHOT_NOLINKS',
    'PA_TEST_SAY',
    'PA_TEST_EXTERNAL',
    'PA_TEST_FREEBUFF',
    'ELECTRON_RUN_AS_NODE',
  ]) {
    delete env[key];
  }
  return env;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function killTree(child) {
  if (!child || !child.pid) return;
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

class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('CDP connect timeout'));
        }
      }, 12000);
      ws.addEventListener('open', () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve();
        }
      });
      ws.addEventListener('error', () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(new Error('CDP socket error'));
        }
      });
      ws.addEventListener('close', () => {
        for (const { reject: rej } of this.pending.values()) rej(new Error('CDP closed'));
        this.pending.clear();
      });
      ws.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(String(ev.data));
        } catch (_err) {
          return;
        }
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || 'CDP error'));
          else res(msg.result);
        } else if (msg.method) {
          const cbs = this.listeners.get(msg.method) || [];
          for (const cb of cbs) {
            try {
              cb(msg.params || {});
            } catch (_err) {
              /* ignore listener errors */
            }
          }
        }
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) {
        reject(new Error('CDP is not connected'));
        return;
      }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  on(method, cb) {
    const arr = this.listeners.get(method) || [];
    arr.push(cb);
    this.listeners.set(method, arr);
  }

  off(method, cb) {
    const arr = this.listeners.get(method) || [];
    this.listeners.set(
      method,
      arr.filter((f) => f !== cb),
    );
  }

  close() {
    try {
      if (this.ws) this.ws.close();
    } catch (_err) {
      /* ignore */
    }
  }
}

function resolveTarget(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  if (/^https?:\/\//i.test(text)) return text;
  const key = text
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\/+$/, '');
  const direct = SITE_URLS[key] || SITE_URLS[key.replace(/\.(com|org|net)$/i, '')];
  if (direct) return direct;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(?:\/\S*)?$/i.test(text)) return 'https://' + text;
  return null;
}

async function main() {
  if (!hasTestBuild()) {
    console.error('[real-sites] dist is missing or was built without test hooks. Run npm run build:test first.');
    process.exit(1);
  }
  if (!CHROME) {
    console.error('[real-sites] Chrome was not found. Set CHROME_PATH to chrome.exe.');
    process.exit(1);
  }

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'parachute-real-'));
  const userData = path.join(base, 'userData');
  const profile = path.join(base, 'chrome-profile');
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(profile, { recursive: true });
  const screenshot = path.join(os.tmpdir(), 'pa-real-circle.png');
  const screenshotOcr = path.join(os.tmpdir(), 'pa-real-circle-ocr.png');
  const screenshotNoLinks = path.join(os.tmpdir(), 'pa-real-circle-nolinks.png');

  const debugPort = await freePort();
  let chromePid = 0;
  let chrome = null;
  let cdp = null;
  let child = null;
  let server = null;
  let controlPort = 0;
  let guardTotal = 0;
  let guardAllowed = 0;
  let lastGuardedClick = null;
  let uiaMode = 'normal';
  let output = '';
  let cleaned = false;

  const runWindowScript = (mode, extra = []) => {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        path.join(ROOT, 'tests', 'chrome-window.ps1'),
        '-Mode',
        mode,
        '-ExpectedPid',
        String(chromePid),
        ...extra,
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 30000 },
    );
    const lines = String(out || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      try {
        return JSON.parse(lines[i]);
      } catch (_err) {
        /* keep looking */
      }
    }
    throw new Error(`No JSON from chrome-window.ps1: ${String(out).slice(0, 200)}`);
  };

  const evalPage = async (expression) => {
    const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) {
      throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text || 'Page evaluation failed');
    }
    return r && r.result ? r.result.value : undefined;
  };

  const pageInfo = async () => {
    try {
      const info = await evalPage(`(() => {
        const body = document.body && document.body.innerText ? document.body.innerText : '';
        const h1 = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, h1 yt-formatted-string, h1');
        return {
          url: location.href,
          title: document.title,
          ready: document.readyState,
          isWatch: /\\/watch/.test(location.href),
          watchTitle: h1 ? String(h1.innerText || '').trim().slice(0, 200) : '',
          watchLinks: document.querySelectorAll('a[href*="/watch"]').length,
          hasZebra: /zebra/i.test(body.slice(0, 30000)),
          text: body.slice(0, 160),
        };
      })()`);
      return { ok: true, ...info };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  };

  const waitYouTubeResults = async () => {
    const started = Date.now();
    let last = '';
    while (Date.now() - started < 18000) {
      try {
        const state = await evalPage(`(() => {
          const body = document.body && document.body.innerText ? document.body.innerText : '';
          if (/before you continue/i.test(body.slice(0, 1500))) {
            const btn = [...document.querySelectorAll('button')].find((b) => /reject all|accept all/i.test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')));
            if (btn && /reject all/i.test((btn.innerText || '') + ' ' + (btn.getAttribute('aria-label') || ''))) {
              btn.click();
              return { ready: false, consent: true };
            }
          }
          const links = [...document.querySelectorAll('a[href*="/watch"]')].filter((a) => (a.innerText || '').trim().length > 2);
          return { ready: links.length >= 3 && /zebra/i.test(body), watch: links.length };
        })()`);
        last = JSON.stringify(state);
        if (state && state.ready) return;
      } catch (err) {
        last = err && err.message ? err.message : String(err);
      }
      await sleep(450);
    }
    console.log('[real-sites] YouTube results readiness timed out; last=' + last);
  };

  const focusChrome = async () => {
    let last = null;
    for (let i = 0; i < 12; i++) {
      try {
        last = runWindowScript('focus');
      } catch (err) {
        last = { ok: false, reason: err && err.message ? err.message : String(err) };
      }
      if (last && last.ok) return last;
      await sleep(400);
    }
    return last || { ok: false, reason: 'no focus result' };
  };

  const navigate = async (url) => {
    if (!cdp) return { ok: false, error: 'Chrome is not ready' };
    let nav;
    try {
      nav = await cdp.send('Page.navigate', { url });
    } catch (err) {
      return { ok: false, error: `Page.navigate failed: ${err && err.message ? err.message : String(err)}` };
    }
    if (nav && nav.errorText) return { ok: false, error: `Page.navigate error: ${nav.errorText}` };
    const started = Date.now();
    let ready = false;
    while (Date.now() - started < 16000) {
      try {
        if ((await evalPage('document.readyState')) === 'complete') {
          ready = true;
          break;
        }
      } catch (_err) {
        /* navigation in progress */
      }
      await sleep(150);
    }
    if (!ready) return { ok: false, error: `Timed out loading ${url}` };
    await sleep(650);
    if (/youtube\.com\/results/i.test(url)) await waitYouTubeResults();
    const focus = await focusChrome();
    if (!focus || !focus.ok) return { ok: false, error: `Could not focus test Chrome: ${(focus && focus.reason) || 'unknown'}` };
    await sleep(250);
    const page = await pageInfo();
    if (!page.ok) return { ok: false, error: page.error || 'Could not read page info' };
    return { ok: true, url: page.url, title: page.title };
  };

  server = http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 200000) req.destroy();
    });
    req.on('end', async () => {
      const send = (obj, code = 200) => {
        try {
          res.writeHead(code, { 'content-type': 'application/json' });
          res.end(JSON.stringify(obj));
        } catch (_err) {
          /* client went away */
        }
      };
      let data = {};
      try {
        data = body ? JSON.parse(body) : {};
      } catch (_err) {
        return send({ ok: false, error: 'Bad JSON body' }, 400);
      }
      try {
        if (req.url === '/navigate') {
          const raw = String(data.url || data.target || '');
          if (/freebuff/i.test(raw)) return send({ ok: false, error: 'Blocked Freebuff navigation' });
          const url = resolveTarget(raw);
          if (!url) return send({ ok: false, error: `Test cannot open launch target "${raw}"` });
          const result = await navigate(url);
          return send(result);
        }
        if (req.url === '/focus') {
          let result;
          try {
            result = runWindowScript('focus');
          } catch (err) {
            result = { ok: false, reason: err && err.message ? err.message : String(err) };
          }
          return send(result);
        }
        if (req.url === '/guarded-click') {
          guardTotal++;
          let result;
          try {
            const extra = ['-Button', data.button === 'right' ? 'right' : 'left'];
            if (typeof data.x === 'number') extra.push('-X', String(Math.round(data.x)));
            if (typeof data.y === 'number') extra.push('-Y', String(Math.round(data.y)));
            if (data.double === true) extra.push('-Double');
            result = runWindowScript('click', extra);
          } catch (err) {
            result = { ok: false, reason: err && err.message ? err.message : String(err) };
          }
          if (result && result.ok) {
            guardAllowed++;
            lastGuardedClick = {
              x: typeof data.x === 'number' ? Math.round(data.x) : null,
              y: typeof data.y === 'number' ? Math.round(data.y) : null,
              button: data.button === 'right' ? 'right' : 'left',
              double: data.double === true,
              at: Date.now(),
            };
            console.log(`[real-sites] guard OK click ${data.x},${data.y}`);
          } else {
            console.log(`[real-sites] guard BLOCKED click ${data.x},${data.y}: ${(result && result.reason) || 'unknown'}`);
          }
          return send(result);
        }
        if (req.url === '/last-click') {
          if (data.reset === true) {
            lastGuardedClick = null;
            return send({ ok: true, click: null });
          }
          return send({ ok: true, click: lastGuardedClick });
        }
        if (req.url === '/uia-mode') {
          if (typeof data.mode === 'string') {
            if (!['normal', 'off', 'no-links'].includes(data.mode)) {
              return send({ ok: false, error: 'Unknown accessibility mode' }, 400);
            }
            uiaMode = data.mode;
            console.log(`[real-sites] accessibility mode: ${uiaMode}`);
          }
          return send({ ok: true, mode: uiaMode });
        }
        if (req.url === '/page') {
          return send(await pageInfo());
        }
        return send({ ok: false, error: 'Unknown control route' }, 404);
      } catch (err) {
        return send({ ok: false, error: err && err.message ? err.message : String(err) });
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  controlPort = server.address().port;

  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    try {
      if (child && child.exitCode === null) killTree(child);
    } catch (_err) {
      /* ignore */
    }
    try {
      if (chrome && chrome.exitCode === null) killTree(chrome);
    } catch (_err) {
      /* ignore */
    }
    try {
      if (cdp) cdp.close();
    } catch (_err) {
      /* ignore */
    }
    try {
      server.close();
    } catch (_err) {
      /* ignore */
    }
    await sleep(700);
    try {
      fs.rmSync(base, { recursive: true, force: true });
    } catch (_err) {
      /* ignore */
    }
  };

  let exitCode = 1;
  try {
    chrome = spawn(
      CHROME,
      [
        `--user-data-dir=${profile}`,
        `--remote-debugging-port=${debugPort}`,
        '--remote-debugging-address=127.0.0.1',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-default-apps',
        '--disable-sync',
        '--disable-extensions',
        '--lang=en-US',
        '--start-maximized',
        '--window-size=1920,1080',
        'about:blank',
      ],
      { stdio: 'ignore', windowsHide: false },
    );
    chrome.on('error', (err) => console.error('[real-sites] Chrome spawn error:', err && err.message ? err.message : String(err)));
    chromePid = chrome.pid || 0;
    if (!chromePid) throw new Error('Chrome did not start');
    console.log(`[real-sites] test Chrome pid=${chromePid} debug port=${debugPort}`);

    const version = await (async () => {
      const started = Date.now();
      while (Date.now() - started < 20000) {
        try {
          const r = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
          if (r.ok) return await r.json();
        } catch (_err) {
          /* retry */
        }
        await sleep(250);
      }
      return null;
    })();
    if (!version) throw new Error('Chrome remote debugging did not become ready');

    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    let target = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!target) {
      const created = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json();
      target = created && created.webSocketDebuggerUrl ? created : null;
    }
    if (!target || !target.webSocketDebuggerUrl) throw new Error('No Chrome page target found');
    cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    console.log(`[real-sites] connected to Chrome: ${version.Browser || 'Chrome'}`);

    const initialFocus = await focusChrome();
    if (!initialFocus || !initialFocus.ok) throw new Error(`Test Chrome window is not ready: ${JSON.stringify(initialFocus).slice(0, 240)}`);

    const env = {
      ...cleanEnv(),
      PA_USER_DATA: userData,
      PA_TEST_HOOKS: HOOKS_PATH,
      PA_REAL_SITES_TEST: '1',
      PA_REAL_CONTROL_PORT: String(controlPort),
      PA_REAL_CHROME_PID: String(chromePid),
      PA_REAL_SCREENSHOT: screenshot,
      PA_REAL_SCREENSHOT_OCR: screenshotOcr,
      PA_REAL_SCREENSHOT_NOLINKS: screenshotNoLinks,
      PA_READER_TEST: '1',
      PA_TEST_SAY: '1',
      PA_TEST_EXTERNAL: '1',
      PA_TEST_FREEBUFF: 'found',
    };
    child = spawn(electron, [ROOT], { cwd: ROOT, env, windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] });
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
    const timeoutMs = 330000;
    const timer = setTimeout(() => {
      console.error(`[real-sites] TIMEOUT after ${timeoutMs} ms`);
      killTree(child);
    }, timeoutMs);

    exitCode = await new Promise((resolve) => {
      child.on('error', (err) => {
        console.error('[real-sites] Electron spawn error:', err && err.message ? err.message : String(err));
        resolve(1);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve(code === null || code === undefined ? 1 : code);
      });
    });
    const pageAtEnd = await pageInfo();
    console.log(`[real-sites] guard results: ${guardAllowed}/${guardTotal} clicks allowed; final page: ${pageAtEnd && pageAtEnd.url}`);
    for (const [label, file] of [
      ['screenshot', screenshot],
      ['OCR-only screenshot', screenshotOcr],
      ['no-link screenshot', screenshotNoLinks],
    ]) {
      if (fs.existsSync(file)) console.log(`[real-sites] ${label} kept at ${file} (${fs.statSync(file).size} bytes)`);
    }
    const ok = exitCode === 0 && output.includes('REAL_SITES_PASS') && !output.includes('REAL_SITES_FAIL');
    console.log(ok ? '[real-sites] E2E_PASS' : '[real-sites] E2E_FAIL');
    exitCode = ok ? 0 : 1;
  } catch (err) {
    console.error('[real-sites] SETUP_FAIL', err && err.stack ? err.stack : String(err));
    exitCode = 1;
  } finally {
    await cleanup();
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error('[real-sites] FATAL', err && err.stack ? err.stack : String(err));
  process.exit(1);
});
