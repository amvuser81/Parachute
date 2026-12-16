/* Test-only main-process hooks for the real-OCR end-to-end run.
   electron/main.cjs loads this module only when PA_TEST_HOOKS points to it. */

const path = require('path');
const { app, BrowserWindow, screen } = require('electron');

// Tests use an isolated user-data folder so they never touch real skills or logs.
if (process.env.PA_USER_DATA) {
  try {
    app.setPath('userData', process.env.PA_USER_DATA);
  } catch (_err) {
    /* ignore bad test path */
  }
}

let fixtureWin = null;

// Let the fixture page swap an armed label after the primary read and wait for it
// to paint, so the second OCR pass reads the new text.
function afterScreenRead(job) {
  if (!fixtureWin || fixtureWin.isDestroyed() || process.env.PA_OCR_FIXTURE !== '1') return job;
  return job.then(async (res) => {
    if (res && res.ok) {
      try {
        await fixtureWin.webContents.executeJavaScript(
          'window.__fixture && window.__fixture.afterRead ? window.__fixture.afterRead() : false',
          true,
        );
      } catch (_err) {
        /* fixture not ready or closing */
      }
    }
    return res;
  });
}

function verifyScreen(rect) {
  if (process.env.PA_TEST_OCR === 'mismatch') {
    return { ok: true, text: 'Simulated mismatch', ms: 2, captureMs: 1, ocrMs: 1, verifyMs: 2 };
  }
  if (process.env.PA_TEST_OCR === 'error') {
    return { ok: false, error: 'Simulated OCR check failure' };
  }
  return null;
}

function createOcrFixture() {
  if (process.env.PA_OCR_FIXTURE !== '1' || fixtureWin) return fixtureWin;
  const display = screen.getPrimaryDisplay();
  const area = display.bounds;
  // Cover the primary display so other windows cannot add text to the OCR sample,
  // and stay wide enough for the long label at 150% display scale.
  fixtureWin = new BrowserWindow({
    x: area.x,
    y: area.y,
    width: Math.max(area.width, 1240),
    height: Math.max(area.height, 470),
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    backgroundColor: '#050b14',
    title: 'Parachute OCR test fixture',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  fixtureWin.setAlwaysOnTop(true, 'screen-saver');
  fixtureWin.setMenuBarVisibility(false);
  fixtureWin.once('ready-to-show', () => {
    if (!fixtureWin || fixtureWin.isDestroyed()) return;
    fixtureWin.showInactive();
    fixtureWin.moveTop();
  });
  fixtureWin.on('closed', () => {
    fixtureWin = null;
  });
  fixtureWin.loadFile(path.join(__dirname, 'ocr-fixture.html'));
  return fixtureWin;
}

function onReady(ctx) {
  createOcrFixture();
  if (!process.env.PA_OCR_E2E) return;
  let finished = false;
  const finish = (code) => {
    if (finished) return;
    finished = true;
    ctx.finish(code);
  };
  try {
    const testModule = require(path.join(__dirname, 'ocr-e2e-main.cjs'));
    setTimeout(() => {
      Promise.resolve(
        testModule.run({
          mode: process.env.PA_OCR_E2E,
          logPath: ctx.logPath,
          fixture: () => fixtureWin,
          finish,
        }),
      ).catch((err) => {
        console.error('[ocr-e2e] CRASH', err && err.stack ? err.stack : String(err));
        finish(1);
      });
    }, 500);
  } catch (err) {
    console.error('[ocr-e2e] LOAD_FAILED', err && err.stack ? err.stack : String(err));
    finish(1);
  }
}

/* The OCR fixture window belongs to this process, so the real accessibility reader
   skips it and reads whichever app is behind it. During the OCR fixture run, ignore
   background windows so open apps like Chrome cannot add controls to the test. */
async function readerUia() {
  if (process.env.PA_OCR_FIXTURE === '1') {
    return { ok: true, elements: [], window: null, ms: 0 };
  }
  return null;
}

module.exports = {
  afterScreenRead,
  verifyScreen,
  readerUia,
  onReady,
  // Simulated phrases come from window.__paTest, so keep the real microphone out of tests.
  skipSpeech: process.env.PA_READER_TEST === '1' || process.env.PA_SELFTEST === '1',
  // Tests never open a browser for the teach flow.
  freebuffOpen: () => ({ ok: true, opened: false, url: 'https://freebuff.com/' }),
};
