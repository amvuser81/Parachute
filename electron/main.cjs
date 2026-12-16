const { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, nativeImage, dialog, clipboard, session } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const net = require('net');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const isDev = process.env.PA_DEV === '1';
const DEV_URL = process.env.PA_DEV_URL || 'http://127.0.0.1:5173';
const SMOKE = process.argv.includes('--smoke');
if (SMOKE) process.env.PA_SMOKE = '1';
// Test-only module hook. Test runners set PA_TEST_HOOKS to a module path; normal runs load nothing.
// The module can isolate user data before the paths below are resolved.
const testHooks = process.env.PA_TEST_HOOKS ? require(path.resolve(process.env.PA_TEST_HOOKS)) : null;
const SCRIPTS_DIR = path.join(app.getPath('userData'), 'scripts');
const SKILLS_DIR = path.join(app.getPath('userData'), 'skills');
const LOG_DIR = path.join(app.getPath('userData'), 'logs');
const LOG_PATH = path.join(LOG_DIR, 'parachute.log');
const MIC_PREF_PATH = path.join(app.getPath('userData'), 'mic.json');
const ICON_PATH = path.join(__dirname, 'assets', 'icon.png');
const PARAKEET_DIR = app.isPackaged ? path.join(process.resourcesPath, 'parakeet') : path.join(__dirname, '..', 'parakeet');
const PARAKEET_SERVER = path.join(PARAKEET_DIR, 'parakeet-server.exe');
const PARAKEET_MODEL = path.join(PARAKEET_DIR, 'tdt-0.6b-v3-q8_0.gguf');
const MAX_WAV_BYTES = 4 * 1024 * 1024;
const POPUP_W = 400;
const POPUP_H = 216;
const FREEBUFF_REF_URL =
  'https://freebuff.com/?ref=ref-a2003921-d867-4925-8cb8-aa6253500891&via=rewards_link';
const ALLOWED_SKILL_OPS = new Set([
  'launch',
  'focus',
  'clickText',
  'clickPoint',
  'type',
  'keys',
  'scroll',
  'wait',
  'openUrl',
  'verifyText',
  'say',
]);
const MAX_SKILL_FILE_BYTES = 300 * 1024;
const MAX_SKILL_JSON_CHARS = 300000;
const SAFE_LAUNCH_TARGETS = new Set([
  'notepad', 'notes', 'calculator', 'calc', 'paint', 'explorer', 'file explorer', 'files',
  'edge', 'microsoft edge', 'chrome', 'google chrome', 'browser', 'firefox', 'settings',
  'terminal', 'powershell', 'cmd', 'command prompt', 'task manager', 'snipping tool',
  'store', 'microsoft store', 'camera', 'photos', 'clock', 'calendar', 'mail', 'spotify',
  'whatsapp', 'word', 'excel', 'powerpoint', 'outlook', 'onenote', 'discord', 'steam',
  'teams', 'xbox', 'control panel', 'device manager', 'visual studio code', 'vscode', 'registry editor',
  'notepad.exe', 'calc.exe', 'mspaint.exe', 'explorer.exe', 'msedge.exe', 'chrome.exe',
  'firefox.exe', 'wt.exe', 'powershell.exe', 'cmd.exe', 'taskmgr.exe', 'snippingtool.exe',
  'winword.exe', 'excel.exe', 'powerpnt.exe', 'outlook.exe', 'onenote.exe', 'control.exe',
  'devmgmt.msc', 'code.cmd', 'regedt32.exe',
  'youtube', 'google', 'gmail', 'github', 'reddit', 'netflix', 'amazon', 'wikipedia',
  'twitter', 'x', 'facebook', 'instagram', 'maps', 'google maps', 'linkedin', 'twitch', 'weather',
  'downloads', 'documents', 'desktop', 'pictures', 'music', 'videos', 'home', 'user folder',
  'recycle bin', 'recycle',
]);
const SAFE_LAUNCH_PROTOCOLS = [
  'ms-settings:', 'ms-windows-store:', 'ms-photos:', 'ms-clock:', 'outlookcal:', 'outlookmail:',
  'spotify:', 'whatsapp:', 'discord:', 'msteams:', 'xbox:', 'steam://open/main', 'microsoft.windows.camera:',
];

function isSafeLaunchTarget(raw) {
  const t = String(raw || '').trim().toLowerCase();
  if (!t || t.length > 300) return false;
  if (/^https?:\/\/[^\s]+$/i.test(t)) return true;
  if (SAFE_LAUNCH_PROTOCOLS.some((p) => t.startsWith(p))) return true;
  return SAFE_LAUNCH_TARGETS.has(t);
}

let mainWindow = null;
let overlayWin = null;
let overlayReady = false;
let pendingOverlay = null;
let pendingPick = null;
let teachOverlayActive = false;
let pendingTeachOverlay = null;
let teachWin = null;
let teachWinReady = false;
let latestTeachState = null;
let teachClosingByApp = false;
let isQuitting = false;
let tray = null;
let trayPaused = false;
let lastExternalUrl = null;
let freebuffProbeChecks = 0;
let freebuffDetectedLogged = false;
let sayProc = null;
let skillsWatcher = null;
let skillsPollTimer = null;
let skillsScanTimer = null;
let skillsWatcherStarted = false;
let skillWatchMap = new Map();

/* ---------------- Local log (error tracking) ---------------- */

function paLog(msg) {
  const line = `[${new Date().toISOString()}] ${String(msg).replace(/\r?\n/g, ' ').slice(0, 1800)}\n`;
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    if (fs.existsSync(LOG_PATH) && fs.statSync(LOG_PATH).size > 512 * 1024) {
      try {
        fs.copyFileSync(LOG_PATH, LOG_PATH + '.old');
      } catch (_err) {
        /* ignore */
      }
      fs.writeFileSync(LOG_PATH, '');
    }
    fs.appendFileSync(LOG_PATH, line);
  } catch (_err) {
    /* logging must never break the app */
  }
  try {
    console.log('[parachute] ' + line.trim());
  } catch (_err) {
    /* ignore */
  }
}

ipcMain.on('app:log', (_event, msg) => {
  if (typeof msg === 'string' && msg.trim()) paLog('[app] ' + msg.trim());
});

ipcMain.handle('clipboard:write', (_event, text) => {
  if (process.env.PA_TEST_CLIPBOARD === 'fail') return { ok: false, error: 'Simulated clipboard failure' };
  if (typeof text !== 'string') return { ok: false, error: 'Clipboard text must be a string.' };
  if (text.length > 200000) return { ok: false, error: 'Clipboard text is too long.' };
  try {
    clipboard.writeText(text);
    return { ok: true };
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    paLog(`clipboard write failed: ${msg}`);
    return { ok: false, error: `Could not write to the clipboard: ${msg}` };
  }
});

/* ---------------- Skills (stored locally as JSON files) ---------------- */

function validateSkillStep(s, index) {
  const n = index + 1;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return `Step ${n} is not an object.`;
  const op = typeof s.op === 'string' ? s.op : '';
  if (!op || !ALLOWED_SKILL_OPS.has(op)) {
    return `Step ${n} has an unsupported "op": "${String(s.op)}". Allowed ops: ${[...ALLOWED_SKILL_OPS].join(', ')}.`;
  }
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  if (op === 'launch') {
    const target = text(s.target);
    if (!target || target.length > 300) return `Step ${n} (launch) needs "target" (app, folder, site name or URL).`;
    if (!isSafeLaunchTarget(target)) {
      return `Step ${n} (launch) target "${target}" is not allowed. Use a built-in app name, folder, site name, or an http(s) URL. Local paths and other programs are not allowed in skills.`;
    }
  } else if (op === 'focus') {
    const target = text(s.target);
    if (!target || target.length > 300) return `Step ${n} (focus) needs "target" (window title or app name).`;
  } else if (op === 'clickText') {
    const t = text(s.text);
    if (!t || t.length > 120) return `Step ${n} (clickText) needs "text" (120 characters max).`;
    if (s.button !== undefined && s.button !== 'left' && s.button !== 'right') return `Step ${n} (clickText) "button" must be left or right.`;
    if (s.double !== undefined && typeof s.double !== 'boolean') return `Step ${n} (clickText) "double" must be true or false.`;
  } else if (op === 'clickPoint') {
    const okInt = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.round(v) === v && v >= 0 && v <= max;
    if (!okInt(s.x, 20000) || !okInt(s.y, 20000)) return `Step ${n} (clickPoint) needs numeric "x" and "y" screen pixels.`;
    if (s.button !== undefined && s.button !== 'left' && s.button !== 'right') return `Step ${n} (clickPoint) "button" must be left or right.`;
    if (s.double !== undefined && typeof s.double !== 'boolean') return `Step ${n} (clickPoint) "double" must be true or false.`;
  } else if (op === 'type') {
    if (typeof s.text !== 'string' || !s.text.trim() || s.text.length > 4000) return `Step ${n} (type) needs non-empty "text" (4000 characters max).`;
  } else if (op === 'keys') {
    if (typeof s.keys !== 'string' || !s.keys || s.keys.length > 200 || /[\x00-\x1F\x7F-\uFFFF]/.test(s.keys)) {
      return `Step ${n} (keys) needs a printable key string, for example "^s" or "{ENTER}".`;
    }
  } else if (op === 'scroll') {
    if (s.delta !== -120 && s.delta !== 120) return `Step ${n} (scroll) "delta" must be -120 or 120.`;
    if (!Number.isInteger(s.amount) || s.amount < 1 || s.amount > 50) return `Step ${n} (scroll) needs "amount" from 1 to 50.`;
    if (s.horizontal !== undefined && typeof s.horizontal !== 'boolean') return `Step ${n} (scroll) "horizontal" must be true or false.`;
  } else if (op === 'wait') {
    if (!Number.isInteger(s.ms) || s.ms < 0 || s.ms > 60000) return `Step ${n} (wait) needs "ms" from 0 to 60000.`;
  } else if (op === 'openUrl') {
    if (typeof s.url !== 'string' || s.url.length > 500 || !/^https?:\/\/\S+$/i.test(s.url)) return `Step ${n} (openUrl) needs an http:// or https:// URL.`;
  } else if (op === 'verifyText') {
    const t = text(s.text);
    if (!t || t.length > 120) return `Step ${n} (verifyText) needs "text" (120 characters max).`;
  } else if (op === 'say') {
    const t = text(s.text);
    if (!t || t.length > 300) return `Step ${n} (say) needs non-empty "text" (300 characters max).`;
  }
  return null;
}

function validateSkillShape(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return 'A skill must be a JSON object.';
  if (o.schema !== 1) return 'Unsupported skill schema. Parachute reads schema 1.';
  if (typeof o.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(o.id)) return 'The skill id is missing or invalid.';
  if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 80) return 'The skill needs a name (80 characters max).';
  if (o.description !== undefined && (typeof o.description !== 'string' || o.description.length > 300)) {
    return 'The skill description must be text (300 characters max).';
  }
  const isoTime = (v) =>
    typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
  if (o.createdAt !== undefined && !isoTime(o.createdAt)) return 'The skill createdAt must be an ISO 8601 timestamp.';
  if (o.updatedAt !== undefined && !isoTime(o.updatedAt)) return 'The skill updatedAt must be an ISO 8601 timestamp.';
  if (o.source !== undefined && !['local', 'imported', 'freebuff'].includes(o.source)) {
    return 'The skill source must be local, imported, or freebuff.';
  }
  if (!Array.isArray(o.phrases) || !o.phrases.length || o.phrases.length > 12) return 'The skill needs 1 to 12 voice phrases.';
  if (o.phrases.some((p) => typeof p !== 'string' || !p.trim() || p.length > 120)) return 'Each voice phrase must be text of 120 characters or fewer.';
  if (!Array.isArray(o.steps) || !o.steps.length || o.steps.length > 80) return 'The skill needs 1 to 80 steps.';
  for (let i = 0; i < o.steps.length; i++) {
    const err = validateSkillStep(o.steps[i], i);
    if (err) return err;
  }
  if (JSON.stringify(o).length > MAX_SKILL_JSON_CHARS) return 'The skill file is too large (300 KB max).';
  const pretty = JSON.stringify(o, null, 2);
  if (Buffer.byteLength(pretty, 'utf8') > MAX_SKILL_FILE_BYTES) return 'The skill file is too large (300 KB max).';
  return null;
}

function sortSkills(skills) {
  return skills.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function sha256Text(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function readSkillFile(fileName) {
  const full = path.join(SKILLS_DIR, fileName);
  const stat = fs.statSync(full);
  if (!stat.isFile()) return { valid: false, error: 'not a file', sig: null };
  if (stat.size > MAX_SKILL_FILE_BYTES) return { valid: false, error: 'too large', sig: `big:${stat.size}:${stat.mtimeMs}` };
  const raw = fs.readFileSync(full, 'utf8');
  // Windows PowerShell 5 "Set-Content -Encoding UTF8" writes a BOM; accept it for direct Freebuff writes.
  const text = raw.replace(/^\uFEFF/, '');
  const sig = sha256Text(text);
  if (text.length > MAX_SKILL_JSON_CHARS) return { valid: false, error: 'The skill file is too large (300 KB max).', sig };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { valid: false, error: `invalid JSON: ${err && err.message ? err.message : String(err)}`, sig };
  }
  const err = validateSkillShape(parsed);
  if (err) return { valid: false, error: err, sig };
  if (fileName !== parsed.id + '.json') {
    return { valid: false, error: `The file name must match the skill id (${parsed.id}.json).`, sig };
  }
  return { valid: true, raw: text, sig, skill: parsed };
}

function listSkillsFromDisk() {
  const skills = [];
  try {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
    const files = fs.readdirSync(SKILLS_DIR).filter((f) => f.toLowerCase().endsWith('.json'));
    for (const f of files.slice(0, 250)) {
      try {
        const r = readSkillFile(f);
        if (r.valid) skills.push(r.skill);
        else paLog(`skills: skipped invalid file ${f}: ${r.error}`);
      } catch (err) {
        paLog(`skills: could not read ${f}: ${err && err.message ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    paLog(`skills: could not list skills: ${err && err.message ? err.message : String(err)}`);
  }
  return sortSkills(skills);
}

function saveSkillToDisk(skill) {
  const err = validateSkillShape(skill);
  if (err) return { ok: false, error: err };
  try {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
    const clean = { ...skill, schema: 1, updatedAt: new Date().toISOString() };
    const file = path.join(SKILLS_DIR, clean.id + '.json');
    const tmp = file + '.tmp';
    const json = JSON.stringify(clean, null, 2);
    fs.writeFileSync(tmp, json, 'utf8');
    try {
      fs.renameSync(tmp, file);
    } catch (_err) {
      fs.copyFileSync(tmp, file);
      fs.rmSync(tmp, { force: true });
    }
    if (skillsWatcherStarted) {
      skillWatchMap.set(clean.id + '.json', { sig: sha256Text(json), valid: true, skill: clean });
    }
    paLog(`skills: saved "${clean.name}" id=${clean.id} steps=${clean.steps.length} source=${clean.source || 'unknown'}`);
    return { ok: true, skill: clean };
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    paLog(`skills: save failed: ${msg}`);
    return { ok: false, error: `Could not save the skill: ${msg}` };
  }
}

/* ---------------- Live skills folder watcher (direct Freebuff writes) ---------------- */

function initSkillsWatchMap() {
  skillWatchMap = new Map();
  let files = [];
  try {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
    files = fs.readdirSync(SKILLS_DIR).filter((f) => /\.json$/i.test(f)).slice(0, 250);
  } catch (err) {
    paLog(`skills: could not list skills: ${err && err.message ? err.message : String(err)}`);
    return;
  }
  for (const f of files) {
    try {
      const r = readSkillFile(f);
      skillWatchMap.set(f, r.valid ? { sig: r.sig, valid: true, skill: r.skill } : { sig: r.sig || 'invalid', valid: false });
    } catch (err) {
      paLog(`skills: could not read ${f}: ${err && err.message ? err.message : String(err)}`);
    }
  }
}

function scanSkillsForChanges() {
  if (!skillsWatcherStarted || isQuitting) return;
  let files = [];
  try {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
    files = fs.readdirSync(SKILLS_DIR).filter((f) => /\.json$/i.test(f)).slice(0, 250);
  } catch (err) {
    paLog(`skills: could not list skills: ${err && err.message ? err.message : String(err)}`);
    return;
  }
  const next = new Map();
  const added = [];
  const updated = [];
  const removed = [];
  for (const f of files) {
    const prev = skillWatchMap.get(f);
    let r;
    try {
      r = readSkillFile(f);
    } catch (err) {
      paLog(`skills: could not read ${f}: ${err && err.message ? err.message : String(err)}`);
      // Keep the last known entry through a transient read/lock error; retry next scan.
      if (prev) next.set(f, prev);
      continue;
    }
    if (r.valid) {
      next.set(f, { sig: r.sig, valid: true, skill: r.skill });
      if (prev && prev.sig === r.sig) continue;
      if (prev && prev.valid && prev.skill && prev.skill.id === r.skill.id) {
        updated.push(r.skill);
      } else {
        if (prev && prev.valid && prev.skill && prev.skill.id !== r.skill.id) removed.push(prev.skill.id);
        added.push(r.skill);
      }
    } else {
      if (r.sig) next.set(f, { sig: r.sig, valid: false });
      else next.set(f, { sig: prev ? prev.sig : 'unreadable', valid: false });
      if (prev && prev.valid) {
        if (prev.skill) removed.push(prev.skill.id);
        paLog(`skills: skipped invalid file ${f}: ${r.error}`);
      } else if (!prev || prev.sig !== r.sig) {
        paLog(`skills: skipped invalid file ${f}: ${r.error}`);
      }
    }
  }
  for (const [f, prev] of skillWatchMap) {
    if (next.has(f)) continue;
    paLog(`skills: file removed ${f}`);
    if (prev && prev.valid && prev.skill) removed.push(prev.skill.id);
    else if (!files.includes(f)) removed.push(f.replace(/\.json$/i, ''));
  }
  skillWatchMap = next;
  if (!added.length && !updated.length && !removed.length) return;
  const uniqueRemoved = Array.from(new Set(removed.filter(Boolean)));
  const skills = sortSkills(Array.from(next.values()).filter((e) => e.valid && e.skill).map((e) => e.skill));
  paLog(
    `skills: changed added=${added.map((s) => s.id).join(',') || 'none'} updated=${updated.map((s) => s.id).join(',') || 'none'} removed=${uniqueRemoved.join(',') || 'none'}`,
  );
  sendMain('skills:changed', { skills, added, updated, removed: uniqueRemoved, dir: SKILLS_DIR });
}

function scheduleSkillsScan() {
  if (skillsScanTimer) return;
  skillsScanTimer = setTimeout(() => {
    skillsScanTimer = null;
    scanSkillsForChanges();
  }, 140);
}

function startSkillsWatcher() {
  if (skillsWatcherStarted) return;
  skillsWatcherStarted = true;
  initSkillsWatchMap();
  paLog(`skills: watcher started dir=${SKILLS_DIR} files=${skillWatchMap.size}`);
  try {
    skillsWatcher = fs.watch(SKILLS_DIR, (_evt, filename) => {
      const f = filename ? String(filename) : '';
      if (!f || /\.json$/i.test(f)) scheduleSkillsScan();
    });
    skillsWatcher.on('error', (err) => {
      paLog(`skills: watcher error: ${err && err.message ? err.message : String(err)}`);
      try {
        if (skillsWatcher) skillsWatcher.close();
      } catch (_err) {
        /* ignore */
      }
      skillsWatcher = null;
    });
  } catch (err) {
    paLog(`skills: watcher unavailable, using polling: ${err && err.message ? err.message : String(err)}`);
    skillsWatcher = null;
  }
  if (!skillsPollTimer) skillsPollTimer = setInterval(scanSkillsForChanges, 1000);
}

function stopSkillsWatcher() {
  skillsWatcherStarted = false;
  if (skillsWatcher) {
    try {
      skillsWatcher.close();
    } catch (_err) {
      /* ignore */
    }
    skillsWatcher = null;
  }
  if (skillsPollTimer) {
    clearInterval(skillsPollTimer);
    skillsPollTimer = null;
  }
  if (skillsScanTimer) {
    clearTimeout(skillsScanTimer);
    skillsScanTimer = null;
  }
}

ipcMain.handle('skills:list', () => ({ ok: true, skills: listSkillsFromDisk(), dir: SKILLS_DIR }));

ipcMain.handle('skills:save', (_event, skill) => saveSkillToDisk(skill));

ipcMain.handle('skills:import-dialog', async () => {
  const parent = teachWin && !teachWin.isDestroyed() ? teachWin : mainWindow;
  try {
    const picked = await dialog.showOpenDialog(parent, {
      title: 'Import a Parachute skill',
      properties: ['openFile'],
      filters: [{ name: 'Parachute skill', extensions: ['json'] }],
    });
    if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) return { ok: false, cancelled: true };
    const file = picked.filePaths[0];
    const stat = fs.statSync(file);
    if (stat.size > MAX_SKILL_FILE_BYTES) return { ok: false, error: 'That file is too large. Skill files must be under 300 KB.' };
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    paLog(`skills: import file selected ${path.basename(file)} (${stat.size} bytes)`);
    return { ok: true, text, path: file };
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    paLog(`skills: import dialog failed: ${msg}`);
    return { ok: false, error: msg };
  }
});

ipcMain.handle('skills:open-folder', async () => {
  try {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });
    const err = await shell.openPath(SKILLS_DIR);
    return err ? { ok: false, error: err } : { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  }
});

/* ---------------- Freebuff wait probe ---------------- */

function freebuffRunning() {
  try {
    const out = execFileSync('tasklist.exe', ['/FO', 'CSV', '/NH'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 2500,
    });
    const lines = out.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^"([^"]+)"/);
      if (m && /freebuff/i.test(m[1]) && !/uninstall/i.test(m[1])) return m[1];
    }
    return null;
  } catch (_err) {
    return null;
  }
}

function freebuffInstalled() {
  const la = process.env.LOCALAPPDATA || '';
  const ad = process.env.APPDATA || '';
  const pf = process.env.ProgramFiles || '';
  const pf86 = process.env['ProgramFiles(x86)'] || '';
  const candidates = [];
  const exeNames = ['Freebuff.exe', 'freebuff.exe'];
  const roots = [];
  if (la) roots.push(path.join(la, 'Programs'));
  try {
    if (la) {
      for (const entry of fs.readdirSync(path.join(la, 'Programs'), { withFileTypes: true })) {
        if (entry.isDirectory() && /freebuff/i.test(entry.name)) roots.push(path.join(la, 'Programs', entry.name));
      }
    }
  } catch (_err) {
    /* ignore */
  }
  if (la) roots.push(path.join(la, 'Freebuff'), path.join(la, 'Programs', 'Freebuff'));
  if (ad) roots.push(path.join(ad, 'Freebuff'));
  if (pf) roots.push(path.join(pf, 'Freebuff'));
  if (pf86) roots.push(path.join(pf86, 'Freebuff'));
  const seen = new Set();
  for (const root of roots) {
    if (seen.has(root)) continue;
    seen.add(root);
    for (const exe of exeNames) candidates.push(path.join(root, exe));
    try {
      for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        if (entry.isFile() && /freebuff.*\.exe$/i.test(entry.name) && !/uninstall/i.test(entry.name)) {
          candidates.push(path.join(root, entry.name));
        }
      }
    } catch (_err) {
      /* folder missing */
    }
  }
  for (const c of candidates) {
    try {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    } catch (_err) {
      /* ignore */
    }
  }
  return null;
}

function freebuffDownloadInfo() {
  let downloading = false;
  let downloaded = null;
  try {
    const dir = app.getPath('downloads');
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !/freebuff/i.test(entry.name)) continue;
      if (/\.(crdownload|part|tmp)$/i.test(entry.name)) downloading = true;
      else if (/\.(exe|msi)$/i.test(entry.name)) downloaded = entry.name;
    }
  } catch (err) {
    return { downloading: false, downloaded: null, error: err && err.message ? err.message : String(err) };
  }
  return { downloading, downloaded, error: null };
}

ipcMain.handle('freebuff:open', () => {
  if (testHooks && typeof testHooks.freebuffOpen === 'function') return testHooks.freebuffOpen();
  return openExternalLogged(FREEBUFF_REF_URL);
});

ipcMain.handle('freebuff:probe', () => {
  freebuffProbeChecks++;
  const checks = freebuffProbeChecks;
  const testMode = process.env.PA_TEST_FREEBUFF || '';
  let result;
  if (testMode === 'missing') {
    result = { ok: true, found: false, evidence: null, downloading: false, checks, error: null, simulated: true };
  } else if (testMode === 'found') {
    result = {
      ok: true,
      found: true,
      evidence: 'running',
      detail: 'Simulated Freebuff window',
      downloading: false,
      checks,
      error: null,
      simulated: true,
    };
  } else if (testMode === 'delay2') {
    if (checks < 3) {
      result = { ok: true, found: false, evidence: null, downloading: false, checks, error: null, simulated: true };
    } else {
      result = {
        ok: true,
        found: true,
        evidence: 'running',
        detail: 'Simulated Freebuff window',
        downloading: false,
        checks,
        error: null,
        simulated: true,
      };
    }
  } else {
    const errors = [];
    let proc = null;
    try {
      proc = freebuffRunning();
    } catch (err) {
      errors.push('process: ' + (err && err.message ? err.message : String(err)));
    }
    let exe = null;
    try {
      exe = freebuffInstalled();
    } catch (err) {
      errors.push('install: ' + (err && err.message ? err.message : String(err)));
    }
    let dl = { downloading: false, downloaded: null, error: null };
    try {
      dl = freebuffDownloadInfo();
      if (dl.error) errors.push('downloads: ' + dl.error);
    } catch (err) {
      errors.push('downloads: ' + (err && err.message ? err.message : String(err)));
    }
    if (proc) {
      result = { ok: true, found: true, evidence: 'running', detail: `${proc} is running`, downloading: false, checks, error: null };
    } else if (exe) {
      result = { ok: true, found: true, evidence: 'installed', detail: exe, downloading: false, checks, error: null };
    } else if (dl.downloaded) {
      result = { ok: true, found: true, evidence: 'downloaded', detail: dl.downloaded, downloading: false, checks, error: null };
    } else if (dl.downloading) {
      result = { ok: true, found: false, evidence: null, detail: 'Freebuff download in progress', downloading: true, checks, error: null };
    } else {
      result = {
        ok: errors.length < 3,
        found: false,
        evidence: null,
        downloading: false,
        checks,
        error: errors.length ? errors.join('; ') : null,
      };
    }
  }
  if (result.found && !freebuffDetectedLogged) {
    freebuffDetectedLogged = true;
    paLog(`freebuff: detected via ${result.evidence}${result.detail ? ` (${result.detail})` : ''} on check ${checks}`);
  }
  return result;
});

/* ---------------- Helpers ---------------- */

function copyScripts() {
  try {
    fs.mkdirSync(SCRIPTS_DIR, { recursive: true });
    for (const name of ['input.ps1', 'screen.ps1', 'say.ps1']) {
      fs.copyFileSync(path.join(__dirname, 'scripts', name), path.join(SCRIPTS_DIR, name));
    }
  } catch (err) {
    paLog(`could not copy scripts: ${err.message}`);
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
    paLog('input helper exited');
  });
}

async function sendInput(cmd) {
  if (testHooks && typeof testHooks.interceptInput === 'function') {
    try {
      const hooked = await testHooks.interceptInput(cmd);
      if (hooked) return hooked;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Test input hook failed' };
    }
  }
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

/* ---------------- Speech input (local Parakeet server) ---------------- */

let speechProc = null;
let speechPort = null;
let speechState = 'idle'; // idle | starting | ready | error
let speechError = null;
let speechStartPromise = null;
let speechLogLines = [];

function sendSpeechEvent(ev) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    try {
      mainWindow.webContents.send('speech:event', ev);
    } catch (_err) {
      /* window is closing */
    }
  }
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

function waitForSpeechServer(port, proc, timeoutMs) {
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
      if (speechProc !== proc) return finish(false);
      if (Date.now() > deadline) return finish(false);
      const socket = net.connect({ host: '127.0.0.1', port });
      socket.setTimeout(450);
      socket.once('connect', () => {
        socket.destroy();
        finish(true);
      });
      const retry = () => {
        socket.destroy();
        setTimeout(attempt, 150);
      };
      socket.once('error', retry);
      socket.once('timeout', retry);
    };
    attempt();
  });
}

function silentWav(ms = 200) {
  const rate = 16000;
  const samples = Math.floor((rate * ms) / 1000);
  const dataBytes = samples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

// Load the model once at startup so a bad model fails early and the first command is fast.
async function warmParakeet(port) {
  const form = new FormData();
  form.append('file', new Blob([silentWav()], { type: 'audio/wav' }), 'warmup.wav');
  form.append('response_format', 'json');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/v1/audio/transcriptions`, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function startSpeech() {
  if (testHooks && testHooks.skipSpeech) {
    speechState = 'ready';
    speechError = null;
    return { ok: true };
  }
  if (speechProc && speechState === 'ready') return { ok: true };
  if (speechStartPromise) return speechStartPromise;
  speechStartPromise = doStartSpeech().finally(() => {
    speechStartPromise = null;
  });
  return speechStartPromise;
}

async function doStartSpeech() {
  if (!fs.existsSync(PARAKEET_SERVER) || !fs.existsSync(PARAKEET_MODEL)) {
    speechState = 'error';
    speechError = 'The Parakeet voice files are missing. Reinstall Parachute.';
    paLog(`voice helper error: ${speechError} (dir=${PARAKEET_DIR})`);
    sendSpeechEvent({ type: 'error', message: speechError });
    return { ok: false, error: speechError };
  }
  speechState = 'starting';
  speechError = null;
  let port;
  let proc;
  const threads = Math.max(2, Math.min(4, os.cpus().length || 2));
  try {
    port = await freePort();
    if (!port) throw new Error('No local port is free for Parakeet.');
    proc = spawn(
      PARAKEET_SERVER,
      [
        '--model', PARAKEET_MODEL,
        '--host', '127.0.0.1',
        '--port', String(port),
        '--threads', String(threads),
      ],
      { cwd: PARAKEET_DIR, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (err) {
    speechState = 'error';
    speechError = err && err.message ? err.message : 'Parakeet could not start.';
    paLog(`voice helper start failed: ${speechError}`);
    sendSpeechEvent({ type: 'error', message: speechError });
    return { ok: false, error: speechError };
  }

  speechProc = proc;
  speechPort = port;
  speechLogLines = [];
  const keepLog = (chunk) => {
    const text = chunk.toString('utf8');
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      speechLogLines.push(t);
      if (speechLogLines.length > 20) speechLogLines.shift();
    }
  };
  if (proc.stdout) proc.stdout.on('data', keepLog);
  if (proc.stderr) proc.stderr.on('data', keepLog);
  proc.on('error', (err) => {
    if (speechProc !== proc) return;
    speechProc = null;
    speechPort = null;
    if (isQuitting) return;
    speechState = 'error';
    speechError = err && err.message ? err.message : 'Parakeet failed.';
    paLog(`voice helper failed: ${speechError}`);
    sendSpeechEvent({ type: 'error', message: speechError });
  });
  proc.on('exit', (code) => {
    if (speechProc !== proc) return;
    speechProc = null;
    speechPort = null;
    if (isQuitting) return;
    if (speechState !== 'error') {
      speechState = 'error';
      speechError = 'Parakeet stopped. Click Retry.';
      const tail = speechLogLines.length ? ` (${speechLogLines[speechLogLines.length - 1]})` : '';
      paLog(`voice helper exited unexpectedly code=${code == null ? 'unknown' : code}${tail}`);
      sendSpeechEvent({ type: 'error', message: speechError });
    }
  });

  const ready = await waitForSpeechServer(port, proc, 20000);
  if (!ready) {
    if (speechProc === proc) {
      speechProc = null;
      speechPort = null;
      try {
        proc.kill();
      } catch (_err) {
        /* already gone */
      }
    }
    if (speechState === 'idle') return { ok: false, error: 'Voice stopped.' };
    if (speechState === 'error') return { ok: false, error: speechError || 'Parakeet could not start.' };
    speechState = 'error';
    speechError = 'Parakeet did not start in time. Click Retry.';
    paLog('voice helper error: Parakeet startup timed out');
    sendSpeechEvent({ type: 'error', message: speechError });
    return { ok: false, error: speechError };
  }
  try {
    await warmParakeet(port);
  } catch (err) {
    if (speechProc === proc) {
      speechProc = null;
      speechPort = null;
      speechState = 'error';
      const detail = err && err.message ? err.message : 'unknown error';
      const tail = speechLogLines.length ? ` (${speechLogLines[speechLogLines.length - 1]})` : '';
      speechError = 'Parakeet could not load the model. Click Retry.';
      paLog(`voice helper error: Parakeet warm-up failed: ${detail}${tail}`);
      sendSpeechEvent({ type: 'error', message: speechError });
      try {
        proc.kill();
      } catch (_err) {
        /* already gone */
      }
    }
    return { ok: false, error: speechError || 'Parakeet could not load the model. Click Retry.' };
  }
  speechState = 'ready';
  speechError = null;
  paLog(`voice ready (parakeet local, model=parakeet-tdt-0.6b-v3-q8_0, threads=${threads})`);
  sendSpeechEvent({ type: 'ready' });
  return { ok: true };
}

function stopSpeech() {
  if (speechProc) {
    const proc = speechProc;
    speechProc = null;
    speechPort = null;
    speechState = 'idle';
    try {
      proc.kill();
    } catch (_err) {
      /* already gone */
    }
  }
  return { ok: true };
}

async function transcribeSpeech(wav) {
  const started = Date.now();
  try {
    if (!(wav instanceof Uint8Array) && !(wav instanceof ArrayBuffer) && !ArrayBuffer.isView(wav)) {
      return { ok: false, error: 'The microphone recording was missing.' };
    }
    const buffer = Buffer.from(wav instanceof ArrayBuffer ? new Uint8Array(wav) : wav.buffer ? Buffer.from(wav.buffer, wav.byteOffset, wav.byteLength) : wav);
    if (buffer.length < 44 || buffer.length > MAX_WAV_BYTES) {
      return { ok: false, error: 'The microphone recording was not valid audio.' };
    }
    if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
      return { ok: false, error: 'The microphone recording was not valid audio.' };
    }
    if (speechState !== 'ready' || !speechPort) {
      const startedSpeech = await startSpeech();
      if (!startedSpeech.ok) return startedSpeech;
    }
    if (!speechPort) return { ok: false, error: 'Parakeet is not ready. Click Retry.' };
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: 'audio/wav' }), 'command.wav');
    form.append('response_format', 'json');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    let response;
    try {
      response = await fetch(`http://127.0.0.1:${speechPort}/v1/audio/transcriptions`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    if (!response.ok) throw new Error(`Parakeet returned HTTP ${response.status}`);
    const data = await response.json();
    const raw = data && typeof data.text === 'string' ? data.text : '';
    const text = raw.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
    return { ok: true, text, ms: Date.now() - started };
  } catch (err) {
    const message = err && err.message ? err.message : 'Parakeet could not transcribe the command.';
    paLog(`voice transcribe failed: ${message}`);
    return { ok: false, error: 'Parakeet could not transcribe the command. Click Retry.' };
  }
}

/* ---------------- Speech output (audible confirmations) ---------------- */

function stopSay() {
  if (!sayProc) return;
  const proc = sayProc;
  sayProc = null;
  try {
    proc.kill();
  } catch (_err) {
    /* already gone */
  }
}

function speakText(raw) {
  const text = String(raw == null ? '' : raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
  if (!text) return { ok: false, error: 'There is no text to speak.' };
  if (process.env.PA_TEST_SAY === '1') {
    paLog(`say [test]: ${text}`);
    return { ok: true, simulated: true, text };
  }
  const script = path.join(SCRIPTS_DIR, 'say.ps1');
  if (!fs.existsSync(script)) {
    paLog('say failed: say.ps1 is missing');
    return { ok: false, error: 'The speech output helper is missing.' };
  }
  stopSay();
  let proc;
  try {
    proc = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, Buffer.from(text, 'utf8').toString('base64')],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (err) {
    const msg = err && err.message ? err.message : 'The speech output helper could not start.';
    paLog(`say failed: ${msg}`);
    return { ok: false, error: msg };
  }
  sayProc = proc;
  paLog(`say start: ${text}`);
  let errText = '';
  if (proc.stdout) proc.stdout.on('data', () => {});
  if (proc.stderr) {
    proc.stderr.on('data', (chunk) => {
      if (errText.length < 400) errText += chunk.toString('utf8');
    });
  }
  proc.on('error', (err) => {
    if (sayProc !== proc) return;
    sayProc = null;
    const msg = err && err.message ? err.message : 'The speech output helper failed.';
    paLog(`say failed: ${msg}`);
  });
  proc.on('exit', (code) => {
    if (sayProc !== proc) return;
    sayProc = null;
    if (code === 0) {
      paLog('say done');
    } else {
      const brief = errText.trim().replace(/\s+/g, ' ').slice(0, 180);
      paLog(`say failed code=${code}${brief ? `: ${brief}` : ''}`);
    }
  });
  return { ok: true, text };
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
    try {
      mainWindow.webContents.send('reader:event', readerStatus());
    } catch (_err) {
      /* window is closing */
    }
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
      env: Object.assign({}, process.env, { PA_OWN_PID: String(process.pid) }),
    });
  } catch (err) {
    const msg = err && err.message ? err.message : 'The screen reader could not start.';
    paLog(`screen reader start failed: ${msg}`);
    setReaderState('error', msg);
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
        paLog(`screen reader ready in ${readerWarmMs} ms`);
        continue;
      }
      if (msg.type === 'error') {
        paLog(`screen reader error: ${msg.message || 'unknown error'}`);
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
    const msg = err && err.message ? err.message : 'The screen reader failed.';
    paLog(`screen reader failed: ${msg}`);
    setReaderState('error', msg);
    for (const [, job] of pendingReader) job({ ok: false, error: msg });
    pendingReader.clear();
  });
  proc.on('exit', () => {
    if (readerProc !== proc) return;
    readerProc = null;
    const err = readerError || 'The screen reader stopped.';
    paLog('screen reader exited');
    for (const [, job] of pendingReader) job({ ok: false, error: err });
    pendingReader.clear();
    if (readerState !== 'error') setReaderState('error', err);
  });
}

function popupExcludeRect() {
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
  return exclude;
}

function readerJob(payload, timeoutMs = 20000) {
  return new Promise((resolve) => {
    startReader();
    if (!readerProc) {
      resolve({ ok: false, error: readerError || 'The screen reader is not available.' });
      return;
    }
    const id = ++readerSeq;
    const started = Date.now();
    const timer = setTimeout(() => {
      if (pendingReader.delete(id)) resolve({ ok: false, error: 'The screen reader took too long.' });
    }, timeoutMs);
    pendingReader.set(id, (msg) => {
      clearTimeout(timer);
      resolve(msg.ok ? { ...msg, ms: Date.now() - started } : { ok: false, error: msg.error || 'The screen reader failed.' });
    });
    try {
      readerProc.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
    } catch (err) {
      clearTimeout(timer);
      pendingReader.delete(id);
      resolve({ ok: false, error: err && err.message ? err.message : 'The screen reader is busy.' });
    }
  });
}

function readScreen(options) {
  // Keep the teach overlay visible while it reads the screen for a recorded click.
  if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible() && !teachOverlayActive) overlayWin.hide();
  const withWords = !(options && options.words === false);
  const job = readerJob({ op: 'read', exclude: popupExcludeRect(), words: withWords }, 20000);
  return testHooks && testHooks.afterScreenRead ? testHooks.afterScreenRead(job) : job;
}

function verifyScreen(rect) {
  const simulated = testHooks && testHooks.verifyScreen ? testHooks.verifyScreen(rect) : null;
  if (simulated) return Promise.resolve(simulated);
  if (!rect || typeof rect !== 'object') return Promise.resolve({ ok: false, error: 'The OCR check needs a screen region.' });
  const x = Math.round(Number(rect.x));
  const y = Math.round(Number(rect.y));
  const w = Math.round(Number(rect.w));
  const h = Math.round(Number(rect.h));
  if (![x, y, w, h].every(Number.isFinite) || w < 4 || h < 4) {
    return Promise.resolve({ ok: false, error: 'The OCR check region is empty.' });
  }
  if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible() && !teachOverlayActive) overlayWin.hide();
  return readerJob({ op: 'verify', exclude: popupExcludeRect(), rect: { x, y, w, h } }, 8000);
}

function readUia() {
  if (overlayWin && !overlayWin.isDestroyed() && overlayWin.isVisible() && !teachOverlayActive) overlayWin.hide();
  return readerJob({ op: 'uia', exclude: popupExcludeRect() }, 12000).then((res) => {
    if (res && res.ok) return res;
    return { ok: false, error: (res && res.error) || 'Accessibility could not read the controls.', elements: [], ms: res && res.ms ? res.ms : 0 };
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
    if (pendingTeachOverlay) {
      overlayWin.webContents.send('overlay:teachstate', pendingTeachOverlay);
      pendingTeachOverlay = null;
    }
  });
  overlayWin.on('closed', () => {
    overlayWin = null;
    overlayReady = false;
    teachOverlayActive = false;
    pendingTeachOverlay = null;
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
  if (teachOverlayActive) return;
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
  if (overlayWin && !overlayWin.isDestroyed() && !teachOverlayActive) {
    overlayWin.setIgnoreMouseEvents(true, { forward: true });
    overlayWin.setFocusable(false);
    overlayWin.webContents.send('overlay:pickmode', false);
    overlayWin.hide();
  }
  return { ok: true };
}

function setTeachOverlay(state) {
  const active = !!(state && state.active);
  if (!active) {
    teachOverlayActive = false;
    pendingTeachOverlay = null;
    if (overlayWin && !overlayWin.isDestroyed()) {
      if (overlayReady) overlayWin.webContents.send('overlay:teachstate', { active: false });
      overlayWin.setIgnoreMouseEvents(true, { forward: true });
      overlayWin.setFocusable(false);
      overlayWin.hide();
    }
    return;
  }
  if (pendingPick) {
    const p = pendingPick;
    pendingPick = null;
    p({ ok: false, cancelled: true });
  }
  teachOverlayActive = true;
  const win = ensureOverlay();
  win.setIgnoreMouseEvents(false);
  win.setFocusable(true);
  win.show();
  win.focus();
  if (overlayReady) win.webContents.send('overlay:teachstate', state);
  else pendingTeachOverlay = state;
}

/* ---------------- Teach window ---------------- */

function sendMain(channel, data) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    try {
      mainWindow.webContents.send(channel, data);
    } catch (_err) {
      /* window is closing */
    }
  }
}

function ensureTeachWindow() {
  if (teachWin && !teachWin.isDestroyed()) return teachWin;
  const display = screen.getPrimaryDisplay();
  const wa = display.workArea;
  const w = Math.min(840, Math.max(660, wa.width - 80));
  const h = Math.min(860, Math.max(600, wa.height - 80));
  teachWin = new BrowserWindow({
    width: w,
    height: h,
    x: Math.round(wa.x + (wa.width - w) / 2),
    y: Math.round(wa.y + (wa.height - h) / 2),
    minWidth: 640,
    minHeight: 560,
    frame: false,
    backgroundColor: '#0a1017',
    title: 'Teach Parachute with Freebuff',
    icon: ICON_PATH,
    show: false,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  teachWin.setMenuBarVisibility(false);
  teachWinReady = false;
  teachWin.webContents.on('did-finish-load', () => {
    teachWinReady = true;
    if (latestTeachState && teachWin && !teachWin.isDestroyed()) {
      teachWin.webContents.send('teach:state', latestTeachState);
    }
  });
  teachWin.on('close', (e) => {
    if (isQuitting || teachClosingByApp) return;
    e.preventDefault();
    sendMain('teach:event', { type: 'window-closed' });
  });
  teachWin.on('closed', () => {
    teachWin = null;
    teachWinReady = false;
    teachClosingByApp = false;
  });
  if (isDev) teachWin.loadURL(`${DEV_URL}/teach.html`);
  else teachWin.loadFile(path.join(__dirname, '..', 'dist', 'teach.html'));
  return teachWin;
}

function showTeachWindow(options) {
  const focus = !options || options.focus !== false;
  const win = ensureTeachWindow();
  const reveal = () => {
    if (win.isDestroyed()) return;
    if (focus) {
      win.show();
      win.focus();
    } else {
      win.showInactive();
    }
  };
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', () => {
      if (latestTeachState && !win.isDestroyed()) win.webContents.send('teach:state', latestTeachState);
      setTimeout(reveal, 30);
    });
  } else {
    if (latestTeachState && teachWinReady && !win.isDestroyed()) win.webContents.send('teach:state', latestTeachState);
    reveal();
  }
  return { ok: true };
}

function closeTeachWindow() {
  if (!teachWin || teachWin.isDestroyed()) return { ok: true };
  teachClosingByApp = true;
  try {
    teachWin.close();
  } catch (_err) {
    teachWin = null;
    teachWinReady = false;
    teachClosingByApp = false;
  }
  return { ok: true };
}

/* ---------------- Tray icon ---------------- */

function showPopupFromTray() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  const wa = screen.getPrimaryDisplay().workArea;
  const b = mainWindow.getBounds();
  const offscreen =
    b.x + b.width < wa.x + 60 || b.y + b.height < wa.y + 60 || b.x > wa.x + wa.width - 60 || b.y > wa.y + wa.height - 60;
  if (offscreen) {
    mainWindow.setPosition(Math.round(wa.x + wa.width - POPUP_W - 16), Math.round(wa.y + wa.height - POPUP_H - 16));
  }
  mainWindow.showInactive();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Show Parachute', click: () => showPopupFromTray() },
    { label: 'Teach Parachute new tasks with Freebuff', click: () => sendMain('tray:event', { type: 'teach' }) },
    {
      label: trayPaused ? 'Resume listening' : 'Pause listening',
      click: () => sendMain('tray:event', { type: 'toggle-pause' }),
    },
    { type: 'separator' },
    { label: 'Quit Parachute', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  try {
    let image = nativeImage.createFromPath(ICON_PATH);
    if (image.isEmpty()) {
      image = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'));
    }
    if (!image.isEmpty()) image = image.resize({ width: 32, height: 32 });
    tray = new Tray(image);
    tray.setToolTip('Parachute — voice control');
    rebuildTrayMenu();
    tray.on('click', () => showPopupFromTray());
    tray.on('double-click', () => showPopupFromTray());
    paLog('tray icon created');
  } catch (err) {
    tray = null;
    paLog(`tray icon failed: ${err && err.message ? err.message : String(err)}`);
  }
}

/* ---------------- External links ---------------- */

async function openExternalLogged(url) {
  lastExternalUrl = url;
  if (process.env.PA_TEST_EXTERNAL === '1') {
    console.log('PARACHUTE_EXTERNAL_BLOCKED ' + url);
    paLog(`external blocked by test flag: ${url}`);
    return { ok: true, url, opened: false, blocked: true };
  }
  try {
    await shell.openExternal(url);
    paLog(`external opened: ${url}`);
    return { ok: true, url, opened: true };
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    paLog(`external open failed: ${msg}`);
    return { ok: false, url, opened: false, error: msg };
  }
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
  return openExternalLogged(url);
});

ipcMain.on('app:quit', () => app.quit());

ipcMain.on('window:move', (_event, pos) => {
  if (!mainWindow || mainWindow.isDestroyed() || !pos) return;
  const x = Math.round(Number(pos.x));
  const y = Math.round(Number(pos.y));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  mainWindow.setPosition(x, y);
});

ipcMain.handle('overlay:show', () => (teachOverlayActive ? { ok: true } : showOverlay()));
ipcMain.handle('overlay:hide', () => {
  if (!teachOverlayActive && overlayWin && !overlayWin.isDestroyed()) overlayWin.hide();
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

/* Teach overlay (screen capture for recording a workflow) */
ipcMain.on('overlay:teachstate', (_event, state) => setTeachOverlay(state));
ipcMain.on('overlay:teachclick', (_event, payload) => {
  if (!teachOverlayActive || !payload) return;
  const scale = screen.getPrimaryDisplay().scaleFactor;
  const x = Math.round(Number(payload.x || 0) * scale);
  const y = Math.round(Number(payload.y || 0) * scale);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  sendMain('overlay:teach-event', { type: 'click', x, y });
});
ipcMain.on('overlay:teachaction', (_event, payload) => {
  if (!teachOverlayActive || !payload) return;
  const type = String(payload.type || '');
  if (!['proceed', 'undo', 'approve', 'stop'].includes(type)) return;
  sendMain('overlay:teach-event', { type });
});

/* ---------------- Microphone preference ---------------- */

function readMicPref() {
  try {
    const data = JSON.parse(fs.readFileSync(MIC_PREF_PATH, 'utf8'));
    return {
      ok: true,
      deviceId: typeof data.deviceId === 'string' ? data.deviceId.slice(0, 300) : '',
      label: typeof data.label === 'string' ? data.label.slice(0, 300) : '',
    };
  } catch (_err) {
    return { ok: true, deviceId: '', label: '' };
  }
}

function writeMicPref(pref) {
  try {
    const deviceId = pref && typeof pref.deviceId === 'string' ? pref.deviceId.slice(0, 300) : '';
    const label = pref && typeof pref.label === 'string' ? pref.label.slice(0, 300) : '';
    if (!deviceId) {
      fs.rmSync(MIC_PREF_PATH, { force: true });
      return { ok: true, deviceId: '', label: '' };
    }
    fs.writeFileSync(MIC_PREF_PATH, JSON.stringify({ deviceId, label }, null, 2));
    return { ok: true, deviceId, label };
  } catch (err) {
    paLog(`mic preference save failed: ${err && err.message ? err.message : String(err)}`);
    return { ok: false, error: 'Could not save the microphone choice.', deviceId: '', label: '' };
  }
}

ipcMain.handle('mic:get', () => readMicPref());
ipcMain.handle('mic:set', (_event, pref) => writeMicPref(pref));

ipcMain.handle('speech:start', () => startSpeech());
ipcMain.handle('speech:stop', () => stopSpeech());
ipcMain.handle('speech:status', () => ({ state: speechState, error: speechError }));
  ipcMain.handle('speech:transcribe', (_event, wav) => transcribeSpeech(wav));
ipcMain.handle('speech:say', (_event, text) => speakText(text));

ipcMain.handle('reader:status', () => readerStatus());
ipcMain.handle('reader:load', () => {
  startReader();
  return readerStatus();
});
ipcMain.handle('reader:read', (_event, options) => readScreen(options));
ipcMain.handle('reader:verify', (_event, rect) => verifyScreen(rect));
ipcMain.handle('reader:uia', async () => {
  if (testHooks && typeof testHooks.readerUia === 'function') {
    try {
      const hooked = await testHooks.readerUia(() => readUia());
      if (hooked) return hooked;
    } catch (_err) {
      /* fall back to the real accessibility reader */
    }
  }
  return readUia();
});

/* Teach window IPC */
ipcMain.handle('teach:show', (_event, options) => showTeachWindow(options));
ipcMain.handle('teach:hide', () => {
  if (teachWin && !teachWin.isDestroyed()) teachWin.hide();
  return { ok: true };
});
ipcMain.handle('teach:close', () => closeTeachWindow());
ipcMain.handle('teach:get-state', () => latestTeachState);
ipcMain.on('teach:set-state', (_event, state) => {
  const prevStage = latestTeachState && latestTeachState.stage;
  latestTeachState = state || null;
  if (latestTeachState && latestTeachState.stage !== prevStage) {
    paLog(`teach stage: ${prevStage || 'none'} -> ${latestTeachState.stage}`);
  }
  if (teachWinReady && teachWin && !teachWin.isDestroyed()) {
    try {
      teachWin.webContents.send('teach:state', state);
    } catch (_err) {
      /* teach window is closing */
    }
  }
});
ipcMain.on('teach:action', (_event, action) => {
  if (!action || typeof action !== 'object') return;
  sendMain('teach:event', action);
});

/* Tray state from renderer */
ipcMain.on('tray:paused', (_event, paused) => {
  const next = !!paused;
  if (next === trayPaused) return;
  trayPaused = next;
  rebuildTrayMenu();
});

ipcMain.handle('app:info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  electron: process.versions.electron,
  packaged: app.isPackaged,
  tray: !!tray,
  trayTooltip: tray ? 'Parachute — voice control' : null,
  skillsWatcher: skillsWatcherStarted,
  skillsDir: SKILLS_DIR,
  userData: app.getPath('userData'),
  logPath: LOG_PATH,
  lastExternalUrl,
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
    icon: ICON_PATH,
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

  // Keep the popup on its own page: no child windows and no navigation away.
  const popupUrlPrefix = isDev
    ? DEV_URL
    : require('url').pathToFileURL(path.join(__dirname, '..', 'dist') + path.sep).href;
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!String(url).startsWith(popupUrlPrefix)) event.preventDefault();
  });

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
  stopSay();
  stopSkillsWatcher();
  if (inputProc) {
    try {
      inputProc.kill();
    } catch (_err) {
      /* ignore */
    }
    inputProc = null;
  }
}

function exitApp(code) {
  isQuitting = true;
  try {
    shutdownHelpers();
  } catch (_err) {
    /* ignore */
  }
  app.exit(code ? 1 : 0);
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
  fs.mkdirSync(SKILLS_DIR, { recursive: true });
  paLog(`starting Parachute ${app.getVersion()} (packaged=${app.isPackaged})`);
  startReader();
  startInput();
  sendInput({ op: 'ping' });
  startSpeech();

  app.whenReady().then(() => {
    // Allow audio-only microphone capture in the popup page. Camera and all other
    // windows, origins and permissions stay denied.
    const isPopupContents = (wc) => !!(mainWindow && !mainWindow.isDestroyed() && wc && mainWindow.webContents && wc === mainWindow.webContents);
    try {
      session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
        const types = details && Array.isArray(details.mediaTypes) ? details.mediaTypes : [];
        callback(permission === 'media' && isPopupContents(wc) && types.length > 0 && types.every((t) => t === 'audio'));
      });
      session.defaultSession.setPermissionCheckHandler((wc, permission, _origin, details) => {
        return permission === 'media' && isPopupContents(wc) && !!details && details.mediaType === 'audio' && details.isMainFrame === true;
      });
    } catch (err) {
      paLog(`voice permission setup failed: ${err && err.message ? err.message : String(err)}`);
    }
    if (testHooks && testHooks.onReady) {
      try {
        testHooks.onReady({ logPath: LOG_PATH, finish: exitApp });
      } catch (err) {
        console.error('[test-hooks] onReady failed', err && err.stack ? err.stack : String(err));
      }
    }
    createWindow();
    createTray();
    startSkillsWatcher();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  isQuitting = true;
  shutdownHelpers();
  if (overlayWin && !overlayWin.isDestroyed()) overlayWin.destroy();
  if (teachWin && !teachWin.isDestroyed()) teachWin.destroy();
  if (tray) {
    try {
      tray.destroy();
    } catch (_err) {
      /* ignore */
    }
    tray = null;
  }
});
