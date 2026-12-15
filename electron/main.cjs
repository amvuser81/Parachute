const { app, BrowserWindow, ipcMain, screen, desktopCapturer, session, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const isDev = process.env.PA_DEV === '1';
const DEV_URL = process.env.PA_DEV_URL || 'http://127.0.0.1:5173';
const SMOKE = process.argv.includes('--smoke');
const SCRIPTS_DIR = path.join(app.getPath('userData'), 'scripts');

let mainWindow = null;
let overlayWin = null;
let overlayReady = false;
let pendingOverlay = null;
let pendingPick = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function copyScripts() {
  try {
    fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
    for (const name of ['input.ps1', 'speech.ps1']) {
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
  inputProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    windowsHide: true,
  });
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

function startSpeech() {
  if (speechProc) return { ok: true };
  const script = path.join(SCRIPTS_DIR, 'speech.ps1');
  speechProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    windowsHide: true,
  });
  let buf = '';
  speechProc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('speech:event', msg);
      } catch (_err) {
        /* ignore malformed line */
      }
    }
  });
  speechProc.stderr.on('data', () => {});
  speechProc.on('exit', () => {
    speechProc = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('speech:event', { type: 'stopped' });
    }
  });
  return { ok: true };
}

function stopSpeech() {
  if (speechProc) {
    try {
      speechProc.kill();
    } catch (_err) {
      /* already gone */
    }
    speechProc = null;
  }
  return { ok: true };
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
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  }
});

ipcMain.handle('speech:start', () => startSpeech());
ipcMain.handle('speech:stop', () => stopSpeech());

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  electron: process.versions.electron,
  packaged: app.isPackaged,
}));

// Keep the Parachute window out of its own screen feed (and out of screenshots)
// while the live feed runs, so the feed never shows itself. If the window covers
// most of the screen, dock it to the right side first so the feed has room.
let preLiveBounds = null;

ipcMain.handle('feed:active', (_event, active) => {
  if (!mainWindow || mainWindow.isDestroyed()) return { ok: false };
  if (active) {
    mainWindow.setContentProtection(true);
    const b = mainWindow.getBounds();
    const display = screen.getDisplayMatching(b);
    const wa = display.workArea;
    const covers = mainWindow.isMaximized() || (b.width * b.height) / (wa.width * wa.height) > 0.4;
    if (covers) {
      preLiveBounds = { bounds: mainWindow.getNormalBounds(), maximized: mainWindow.isMaximized() };
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      const width = Math.min(wa.width, Math.max(1060, Math.round(wa.width * 0.45)));
      mainWindow.setBounds({ x: wa.x + wa.width - width, y: wa.y, width, height: wa.height });
    }
  } else {
    mainWindow.setContentProtection(false);
    if (preLiveBounds) {
      mainWindow.setBounds(preLiveBounds.bounds);
      if (preLiveBounds.maximized) mainWindow.maximize();
      preLiveBounds = null;
    }
  }
  return { ok: true };
});

// Screen and window bounds, so the feed can show only the part of the screen
// that the Parachute window does not cover.
ipcMain.handle('feed:region', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const b = mainWindow.getBounds();
  const display = screen.getDisplayMatching(b);
  return { screen: display.bounds, window: b };
});

/* ---------------- Main window ---------------- */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 930,
    minWidth: 1060,
    minHeight: 680,
    backgroundColor: '#10141c',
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

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
    stopSpeech();
    if (overlayWin && !overlayWin.isDestroyed()) overlayWin.close();
    if (inputProc) {
      try {
        inputProc.kill();
      } catch (_err) {
        /* ignore */
      }
    }
    app.quit();
  });

  // Stream renderer console to stdout when running smoke tests.
  if (SMOKE) {
    mainWindow.webContents.on('console-message', (_e, _level, message) => {
      console.log('[renderer]', message);
      if (typeof message === 'string' && (message.indexOf('SELFTEST_DONE') >= 0 || message.indexOf('LIVETEST_DONE') >= 0)) {
        setTimeout(() => app.quit(), 300);
      }
    });
  }

  if (isDev) mainWindow.loadURL(DEV_URL);
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // Dev helper: save a PNG of the window and quit (PA_SHOT=<path>).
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

  if (SMOKE && process.env.PA_SELFTEST !== '1' && process.env.PA_LIVE_TEST !== '1') {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        console.log('PARACHUTE_SMOKE_OK');
        app.quit();
      }, 2600);
    });
  }
}

app.whenReady().then(() => {
  copyScripts();

  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    desktopCapturer
      .getSources({ types: ['screen'] })
      .then((sources) => {
        if (sources.length > 0) callback({ video: sources[0] });
        else callback({});
      })
      .catch(() => callback({}));
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  stopSpeech();
  if (inputProc) {
    try {
      inputProc.kill();
    } catch (_err) {
      /* ignore */
    }
  }
});
