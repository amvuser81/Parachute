const { app, BrowserWindow, ipcMain, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const isDev = process.env.PA_DEV === '1';
const DEV_URL = process.env.PA_DEV_URL || 'http://127.0.0.1:5173';
const SMOKE = process.argv.includes('--smoke');
if (SMOKE) process.env.PA_SMOKE = '1';
const SCRIPTS_DIR = path.join(app.getPath('userData'), 'scripts');
const POPUP_W = 400;
const POPUP_H = 216;

let mainWindow = null;
let overlayWin = null;
let overlayReady = false;
let pendingOverlay = null;
let pendingPick = null;

/* ---------------- Helpers ---------------- */

function copyScripts() {
  try {
    fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
    for (const name of ['input.ps1', 'speech.ps1', 'screen.ps1']) {
      fs.copyFileSync(path.join(__dirname, 'scripts', name), path.join(SCRIPTS_DIR, name));
    }
  } catch (err) {
    console.error('[parachute] could not copy scripts:', err.message);
  }
}

/* ---------------- Native input helper ---------------- */

let inputProc = null;
let inputSeq = 0;
const pendingInput = new Map();

function startInput() {
  if (inputProc) return;
  const script = path.join(SCRIPTS_DIR, 'input.ps1');
  if (!fs.existsSync(script)) return;
  inputProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    windowsHide: true,
  });
  if (inputProc.stdin) inputProc.stdin.on('error', () => {});
  let buf = '';
  inputProc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        const done = pendingInput.get(msg.id);
        if (done) {
          pendingInput.delete(msg.id);
          done(msg);
        }
      } catch (_err) {
        /* ignore malformed line */
      }
    }
  });
  inputProc.stderr.on('data', () => {});
  inputProc.on('exit', () => {
    inputProc = null;
    for (const [, done] of pendingInput) done({ ok: false, error: 'Input helper stopped' });
    pendingInput.clear();
  });
}

function sendInput(cmd) {
  return new Promise((resolve) => {
    startInput();
    if (!inputProc || !inputProc.stdin.writable) {
      resolve({ ok: false, error: 'Input helper is not running' });
      return;
    }
    const id = ++inputSeq;
    const timer = setTimeout(() => {
      if (pendingInput.delete(id)) resolve({ ok: false, error: 'The action timed out' });
    }, 25000);
    pendingInput.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
    inputProc.stdin.write(JSON.stringify(Object.assign({}, cmd, { id })) + '\n');
  });
}

/* ---------------- Speech helper ---------------- */

let speechProc = null;
let speechState = 'idle'; // idle | starting | ready | error
let speechError = null;

function sendSpeechEvent(ev) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('speech:event', ev);
  }
}

function startSpeech() {
  if (speechProc) return { ok: true };
  const script = path.join(SCRIPTS_DIR, 'speech.ps1');
  if (!fs.existsSync(script)) {
    speechState = 'error';
    speechError = 'The voice helper script is missing.';
    sendSpeechEvent({ type: 'error', message: speechError });
    return { ok: false, error: speechError };
  }
  speechState = 'starting';
  speechError = null;
  let proc;
  try {
    proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-ParentPid', String(process.pid)], {
      windowsHide: true,
    });
  } catch (err) {
    speechState = 'error';
    speechError = err && err.message ? err.message : 'The voice helper could not start.';
    sendSpeechEvent({ type: 'error', message: speechError });
    return { ok: false, error: speechError };
  }
  speechProc = proc;
  if (proc.stdin) proc.stdin.on('error', () => {});
  let buf = '';
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (_err) {
        continue;
      }
      if (msg.type === 'ready') {
        speechState = 'ready';
        speechError = null;
      } else if (msg.type === 'error') {
        speechState = 'error';
        speechError = msg.message || 'Windows speech recognition failed.';
      }
      sendSpeechEvent(msg);
    }
  });
  proc.stderr.on('data', () => {});
  proc.on('error', (err) => {
    if (speechProc !== proc) return;
    speechProc = null;
    speechState = 'error';
    speechError = err && err.message ? err.message : 'The voice helper failed.';
    sendSpeechEvent({ type: 'error', message: speechError });
  });
  proc.on('exit', () => {
    if (speechProc !== proc) return;
    speechProc = null;
    if (speechState !== 'error') {
      speechState = 'error';
      speechError = 'The voice helper stopped. Click Retry.';
      sendSpeechEvent({ type: 'error', message: speechError });
    }
  });
  return { ok: true };
}

function stopSpeech() {
  if (speechProc) {
    const proc = speechProc;
    speechProc = null;
    speechState = 'idle';
    try {
      proc.kill();
    } catch (_err) {
      /* already gone */
    }
  }
  return { ok: true };
}

/* ---------------- Fast screen reader (Windows OCR) ---------------- */

let readerProc = null;
let readerState = 'idle'; // idle | starting | ready | error
let readerError = null;
let readerWarmMs = 0;
let readerSeq = 0;
const pendingReader = new Map();

function readerStatus() {
  return { state: readerState, error: readerError, warmMs: readerWarmMs };
}

function pushReaderStatus() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('reader:event', readerStatus());
  }
}

function setReaderState(state, error = null) {
  readerState = state;
  readerError = error;
  pushReaderStatus();
}

function stopReader() {
  const proc = readerProc;
  readerProc = null;
  const err = readerError || 'The screen reader stopped.';
  for (const [, job] of pendingReader) job({ ok: false, error: err });
  pendingReader.clear();
  if (proc) {
    try {
      proc.kill();
    } catch (_err) {
      /* already gone */
    }
  }
  if (readerState !== 'error') {
    readerState = 'idle';
    readerError = null;
  }
}

function startReader() {
  if (readerProc) return;
  const script = path.join(SCRIPTS_DIR, 'screen.ps1');
  if (!fs.existsSync(script)) {
    setReaderState('error', 'The screen reader script is missing.');
    return;
  }
  setReaderState('starting');
  let proc;
  try {
    proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
      windowsHide: true,
    });
  } catch (err) {
    setReaderState('error', err && err.message ? err.message : 'The screen reader could not start.');
    return;
  }
  readerProc = proc;
  if (proc.stdin) proc.stdin.on('error', () => {});
  let buf = '';
  proc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch (_err) {
        continue;
      }
      if (msg.type === 'ready') {
        readerWarmMs = msg.ms || 0;
        setReaderState('ready');
        continue;
      }
      if (msg.type === 'error') {
        setReaderState('error', msg.message || 'Windows OCR is not available.');
        continue;
      }
      const job = pendingReader.get(msg.id);
      if (job) {
        pendingReader.delete(msg.id);
        job(msg);
      }
    }
  });
  proc.stderr.on('data', () => {});
  proc.on('error', (err) => {
    if (readerProc !== proc) return;
    readerProc = null;
    setReaderState('error', err && err.message ? err.message : 'The screen reader failed.');
    for (const [, job] of pendingReader) job({ ok: false, error: 'The screen reader failed.' });
    pendingReader.clear();
  });
  proc.on('exit', () => {
    if (readerProc !== proc) return;
    readerProc = null;
    const err = readerError || 'The screen reader stopped.';
    for (const [, job] of pendingReader) job({ ok: false, error: err });
    pendingReader.clear();
    if (readerState !== 'error') setReaderState('error', err);
  });
}

function readScreen(options) {
  return new Promise((resolve) => {
    startReader();
    if (!readerProc) {
      resolve({ ok: false, error: readerError || 'The screen reader is not available.' });
      return;
    }
    // Mask the Parachute popup so the reader never picks up Parachute's own text.
    let exclude = { x: 0, y: 0, w: 0, h: 0 };
    if (mainWindow && !mainWindow.isDestroyed()) {
      const b = mainWindow.getBounds();
      const display = screen.getPrimaryDisplay();
      const pb = display.bounds;
      const sc = display.scaleFactor || 1;
      const ix = Math.max(b.x, pb.x);
      const iy = Math.max(b.y, pb.y);
      const ir = Math.min(b.x + b.width, pb.x + pb.width);
      const ib = Math.min(b.y + b.height, pb.y + pb.height);
      if (ir > ix && ib > iy) {
        exclude = {
          x: Math.round((ix - pb.x) * sc),
          y: Math.round((iy - pb.y) * sc),
          w: Math.round((ir - ix) * sc),
          h: Math.round((ib - iy) * sc),
        };
      }
    }
    if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible()) overlayWin.hide();
    const id = ++readerSeq;
    const started = Date.now();
    const timer = setTimeout(() => {
      if (pendingReader.delete(id)) resolve({ ok: false, error: 'The screen reader took too long.' });
    }, 20000);
    pendingReader.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg.ok ? { ...msg, ms: Date.now() - started } : { ok: false, error: msg.error || 'The screen reader failed.' });
    });
    const withWords = !(options && options.words === false);
    try {
      readerProc.stdin.write(JSON.stringify({ id, op: 'read', exclude, words: withWords }) + '\n');
    } catch (err) {
      clearTimeout(timer);
      pendingReader.delete(id);
      resolve({ ok: false, error: err && err.message ? err.message : 'The screen reader is busy.' });
    }
  });
}

/* ---------------- Overlay window ---------------- */

function ensureOverlay() {
  if (overlayWin && !overlayWin.isDestroyed()) return overlayWin;
  const display = screen.getPrimaryDisplay();
  overlayWin = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setIgnoreMouseEvents(true, { forward: true });
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayReady = false;
  overlayWin.webContents.on('did-finish-load', () => {
    overlayReady = true;
    if (pendingOverlay) {
      overlayWin.webContents.send('overlay:render', pendingOverlay);
      pendingOverlay = null;
    }
  });
  overlayWin.on('closed', () => {
    overlayWin = null;
    overlayReady = false;
    if (pendingPick) {
      const p = pendingPick;
      pendingPick = null;
      p({ ok: false, cancelled: true });
    }
  });
  if (isDev) overlayWin.loadURL(`${DEV_URL}/overlay.html`);
  else overlayWin.loadFile(path.join(__dirname, '..', 'dist', 'overlay.html'));
  return overlayWin;
}

function showOverlay() {
  const win = ensureOverlay();
  win.showInactive();
  return { ok: true };
}

function drawOverlay(items) {
  const win = ensureOverlay();
  if (!overlayReady) {
    pendingOverlay = items;
    win.showInactive();
    return;
  }
  win.webContents.send('overlay:render', items);
  if (Array.isArray(items) && items.length > 0) win.showInactive();
}

function endPick() {
  if (pendingPick) {
    const done = pendingPick;
    pendingPick = null;
    done({ ok: false, cancelled: true });
  }
  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.setFocusable(false);
    overlayWin.webContents.send('overlay:pickmode', false);
    overlayWin.hide();
  }
  return { ok: true };
}

/* ---------------- IPC ---------------- */

ipcMain.handle('native:input', (_event, cmd) => {
  if (!cmd || typeof cmd !== 'object') return { ok: false, error: 'Bad command' };
  return sendInput(cmd);
});

ipcMain.handle('native:screen', () => {
  const d = screen.getPrimaryDisplay();
  return {
    width: Math.round(d.bounds.width * d.scaleFactor),
    height: Math.round(d.bounds.height * d.scaleFactor),
    scaleFactor: d.scaleFactor,
    dipWidth: d.bounds.width,
    dipHeight: d.bounds.height,
  };
});

ipcMain.handle('shell:open', (_event, url) => {
  if (typeof url !== 'string') return { ok: false };
  if (!/^(https?:\/\/|ms-settings:)/i.test(url)) return { ok: false };
  shell.openExternal(url);
  return { ok: true };
});

ipcMain.on('app:quit', () => app.quit());

ipcMain.on('window:move', (_event, pos) => {
  if (!mainWindow || mainWindow.isDestroyed() || !pos) return;
  const x = Math.round(Number(pos.x));
  const y = Math.round(Number(pos.y));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  mainWindow.setPosition(x, y);
});

ipcMain.handle('overlay:show', () => showOverlay());
ipcMain.handle('overlay:hide', () => {
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.hide();
  return { ok: true };
});
ipcMain.on('overlay:draw', (_event, items) => drawOverlay(items));
ipcMain.on('overlay:clear', () => {
  pendingOverlay = [];
  if (overlayWin && !overlayWin.isDestroyed() && overlayReady) {
    overlayWin.webContents.send('overlay:render', []);
  }
});

ipcMain.handle('overlay:pick', () => {
  return new Promise((resolve) => {
    const win = ensureOverlay();
    win.setIgnoreMouseEvents(false);
    win.setFocusable(true);
    win.show();
    win.focus();
    if (pendingPick) {
      const old = pendingPick;
      pendingPick = null;
      old({ ok: false, cancelled: true });
    }
    pendingPick = resolve;
    const sendPickMode = () => {
      if (win.isDestroyed()) return;
      win.webContents.send('overlay:pickmode', true);
    };
    if (overlayReady) sendPickMode();
    else win.webContents.once('did-finish-load', sendPickMode);
  });
});

ipcMain.handle('overlay:cancelpick', () => endPick());

ipcMain.on('overlay:picked', (_event, payload) => {
  const scale = screen.getPrimaryDisplay().scaleFactor;
  if (pendingPick) {
    const done = pendingPick;
    pendingPick = null;
    if (payload && payload.cancel) {
      done({ ok: false, cancelled: true });
    } else {
      const x = Math.round(Number(payload.x || 0) * scale);
      const y = Math.round(Number(payload.y || 0) * scale);
      done({ ok: true, x, y });
    }
  }
  if (overlayWin && !overlayWin.isDestroyed()) {
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.setFocusable(false);
    overlayWin.webContents.send('overlay:pickmode', false);
  }
});

ipcMain.handle('speech:start', () => startSpeech());
ipcMain.handle('speech:stop', () => stopSpeech());
ipcMain.handle('speech:status', () => ({ state: speechState, error: speechError }));

ipcMain.handle('reader:status', () => readerStatus());
ipcMain.handle('reader:load', () => {
  startReader();
  return readerStatus();
});
ipcMain.handle('reader:read', (_event, options) => readScreen(options));

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  electron: process.versions.electron,
  packaged: app.isPackaged,
}));

/* ---------------- Popup window ---------------- */

function createWindow() {
  const display = screen.getPrimaryDisplay();
  const wa = display.workArea;
  mainWindow = new BrowserWindow({
    width: POPUP_W,
    height: POPUP_H,
    x: Math.round(wa.x + wa.width - POPUP_W - 16),
    y: Math.round(wa.y + wa.height - POPUP_H - 16),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    maximizable: false,
    minimizable: true,
    fullscreenable: false,
    alwaysOnTop: true,
    hasShadow: false,
    skipTaskbar: false,
    // Never take focus from the user's open app, so typing, keys and window
    // commands act on that app and not on the popup.
    focusable: false,
    title: 'Parachute',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setMenuBarVisibility(false);

  mainWindow.once('ready-to-show', () => mainWindow.showInactive());
  mainWindow.on('closed', () => {
    mainWindow = null;
    app.quit();
  });

  // Stream renderer console to stdout when running smoke tests.
  if (SMOKE) {
    mainWindow.webContents.on('console-message', (_e, _level, message) => {
      console.log('[renderer]', message);
      if (typeof message === 'string' && (message.indexOf('SELFTEST_DONE') >= 0 || message.indexOf('READERTEST_DONE') >= 0)) {
        setTimeout(() => app.quit(), 300);
      }
    });
  }

  if (isDev) mainWindow.loadURL(DEV_URL);
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Dev helper: save a PNG of the popup and quit (PA_SHOT=<path>).
  if (process.env.PA_SHOT) {
    const shotDelay = Number(process.env.PA_SHOT_DELAY || 3200);
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await mainWindow.webContents.capturePage();
          fs.writeFileSync(process.env.PA_SHOT, img.toPNG());
          console.log('SHOT_WRITTEN ' + process.env.PA_SHOT);
        } catch (err) {
          console.error('SHOT_FAILED', err.message);
        }
        app.quit();
      }, shotDelay);
    });
  }

  if (SMOKE && process.env.PA_SELFTEST !== '1' && process.env.PA_READER_TEST !== '1') {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        console.log('PARACHUTE_SMOKE_OK');
        app.quit();
      }, 2600);
    });
  }
}

/* ---------------- Startup ---------------- */

function shutdownHelpers() {
  stopSpeech();
  stopReader();
  if (inputProc) {
    try {
      inputProc.kill();
    } catch (_err) {
      /* ignore */
    }
    inputProc = null;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.showInactive();
    }
  });

  // Start every helper at once, before the window even loads, so OCR, input and
  // voice are warm by the time the popup appears or the first command arrives.
  copyScripts();
  startReader();
  startInput();
  sendInput({ op: 'ping' });
  startSpeech();

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  shutdownHelpers();
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy();
});
