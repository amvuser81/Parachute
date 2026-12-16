/* Test-only hooks for the guarded real-website end-to-end run.
   Electron loads this only when PA_TEST_HOOKS points here. Every launch goes to the
   isolated test Chrome through the local control server, and every real click first
   asks the control server to prove that test Chrome covers the screen and is in front. */

const path = require('path');
const http = require('http');
const { app } = require('electron');

if (process.env.PA_USER_DATA) {
  try {
    app.setPath('userData', process.env.PA_USER_DATA);
  } catch (_err) {
    /* ignore bad test path */
  }
}

function controlPost(route, body) {
  return new Promise((resolve, reject) => {
    const port = Number(process.env.PA_REAL_CONTROL_PORT || 0);
    if (!port) {
      reject(new Error('PA_REAL_CONTROL_PORT is not set'));
      return;
    }
    const data = Buffer.from(JSON.stringify(body || {}), 'utf8');
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: route,
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': data.length },
        timeout: 45000,
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          text += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(text || '{}'));
          } catch (_err) {
            reject(new Error(`Bad control response (${res.statusCode}): ${text.slice(0, 120)}`));
          }
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('control request timed out')));
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function interceptInput(cmd) {
  const op = String((cmd && cmd.op) || '').toLowerCase();
  if (op === 'launch') {
    const target = String((cmd && cmd.target) || '');
    if (/freebuff/i.test(target)) return { ok: false, error: 'Blocked Freebuff launch in real-site test' };
    try {
      const res = await controlPost('/navigate', { target });
      if (res && res.ok) return { ok: true, target: res.url || target, kind: 'test-chrome', title: res.title || 'Test Chrome' };
      return { ok: false, error: (res && res.error) || 'Test navigation failed' };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Test navigation failed' };
    }
  }
  if (op === 'click') {
    try {
      // The control server runs a helper that verifies the foreground window and
      // sends the mouse click in the same process, right after the check passes.
      const guard = await controlPost('/guarded-click', {
        x: typeof cmd.x === 'number' ? cmd.x : -99999,
        y: typeof cmd.y === 'number' ? cmd.y : -99999,
        button: cmd.button === 'right' ? 'right' : 'left',
        double: cmd.double === true,
      });
      if (guard && guard.ok) return { ok: true, kind: 'guarded-click', x: cmd.x, y: cmd.y };
      return { ok: false, error: `Safety guard blocked the click: ${(guard && guard.reason) || 'test Chrome is not in front'}` };
    } catch (err) {
      return { ok: false, error: `Safety guard could not verify the window: ${err && err.message ? err.message : String(err)}` };
    }
  }
  // No other input is needed by these checks; block it so nothing can touch other apps.
  return { ok: false, error: `Blocked input "${op}" in real-site test` };
}

function onReady(ctx) {
  if (!process.env.PA_REAL_SITES_TEST) return;
  let finished = false;
  const finish = (code) => {
    if (finished) return;
    finished = true;
    ctx.finish(code);
  };
  try {
    const testModule = require(path.join(__dirname, 'real-sites-main.cjs'));
    setTimeout(() => {
      Promise.resolve(
        testModule.run({
          logPath: ctx.logPath,
          finish,
          control: controlPost,
        }),
      ).catch((err) => {
        console.error('[real-sites] CRASH', err && err.stack ? err.stack : String(err));
        finish(1);
      });
    }, 500);
  } catch (err) {
    console.error('[real-sites] LOAD_FAILED', err && err.stack ? err.stack : String(err));
    finish(1);
  }
}

/* Live-site accessibility modes:
   - normal: use real UI Automation.
   - off: return an unavailable result so the OCR-only path runs.
   - no-links: use real UI Automation but drop link controls, so a page exposes
     text fields/buttons/tabs but no result link. */
async function readerUia(realUia) {
  try {
    const state = await controlPost('/uia-mode', {});
    const mode = state && state.mode;
    if (mode === 'off') {
      return { ok: false, error: 'Accessibility is disabled by the live-site test.', elements: [], ms: 0 };
    }
    if (mode === 'no-links') {
      const res = await realUia();
      if (res && res.ok) {
        return {
          ...res,
          elements: (res.elements || []).filter((e) => String((e && e.role) || '').toLowerCase() !== 'link'),
        };
      }
      return res;
    }
  } catch (_err) {
    /* control server not ready: use real UI Automation */
  }
  return null;
}

module.exports = {
  interceptInput,
  readerUia,
  onReady,
  // Test commands come from window.__paTest; keep the real microphone out of tests.
  skipSpeech: true,
};
