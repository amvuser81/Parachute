/* Parachute skills: the safe, declarative file format that Parachute can run and users can import. */

import type { Step } from './agent';
import { normText } from './reader';

export type SkillButton = 'left' | 'right';
export type SkillSource = 'local' | 'imported' | 'freebuff';

export type SkillStep =
  | { op: 'launch'; target: string }
  | { op: 'focus'; target: string }
  | { op: 'clickText'; text: string; button?: SkillButton; double?: boolean }
  | { op: 'clickPoint'; x: number; y: number; button?: SkillButton; double?: boolean }
  | { op: 'type'; text: string }
  | { op: 'keys'; keys: string }
  | { op: 'scroll'; delta: number; amount: number; horizontal?: boolean }
  | { op: 'wait'; ms: number }
  | { op: 'openUrl'; url: string }
  | { op: 'verifyText'; text: string }
  | { op: 'say'; text: string };

export interface Skill {
  schema: 1;
  id: string;
  name: string;
  description?: string;
  phrases: string[];
  steps: SkillStep[];
  createdAt: string;
  updatedAt: string;
  source: SkillSource;
}

export const SKILL_SCHEMA_VERSION = 1;
export const SKILL_CONFIDENCE = 0.8;
export const MAX_SKILL_FILE_CHARS = 300000;
export const MAX_SKILL_FILE_BYTES = 300 * 1024;
export const MAX_SKILL_STEPS = 80;

// Launch targets from a shared skill are limited to the same built-in apps, folders,
// sites, allowed protocol links and web URLs that Parachute already supports.
// Local paths and arbitrary programs are not allowed in skill files.
export const SAFE_LAUNCH_TARGETS = new Set([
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

export const SAFE_LAUNCH_PROTOCOLS = [
  'ms-settings:', 'ms-windows-store:', 'ms-photos:', 'ms-clock:', 'outlookcal:', 'outlookmail:',
  'spotify:', 'whatsapp:', 'discord:', 'msteams:', 'xbox:', 'steam://open/main', 'microsoft.windows.camera:',
];

export function isSafeLaunchTarget(raw: string): boolean {
  const t = raw.trim().toLowerCase();
  if (!t || t.length > 300) return false;
  if (/^https?:\/\/[^\s]+$/i.test(t)) return true;
  if (SAFE_LAUNCH_PROTOCOLS.some((p) => t.startsWith(p))) return true;
  return SAFE_LAUNCH_TARGETS.has(t);
}
export const SKILL_OPS = [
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
] as const;

export type ParseSkillResult = { ok: true; skill: Skill } | { ok: false; error: string };

function slugify(s: string): string {
  const out = s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return out || 'skill';
}

function makeId(name: string): string {
  return `${slugify(name)}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

function isoOrNow(v: unknown, fallback: string): string {
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(v);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  return fallback;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function posInt(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= min && r <= max ? r : null;
}

function buttonOf(v: unknown): SkillButton {
  return String(v ?? '').toLowerCase() === 'right' ? 'right' : 'left';
}

function extractJson(text: string): string | null {
  const raw = text.trim();
  if (!raw) return null;
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1].trim()) return fence[1].trim();
  const start = raw.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return raw.slice(start, i + 1);
    }
  }
  return null;
}

function normalizeStep(raw: unknown, index: number): { ok: true; step: SkillStep } | { ok: false; error: string } {
  const n = index + 1;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: `Step ${n} is not an object.` };
  const o = raw as Record<string, unknown>;
  let op = str(o.op);
  if (!op) return { ok: false, error: `Step ${n} has no "op".` };
  const low = op.toLowerCase();

  if (low === 'click' || low === 'clicktext' || low === 'doubleclick' || low === 'double_click' || low === 'rightclick') {
    const text = str(o.text ?? o.target ?? o.query);
    if (!text) return { ok: false, error: `Step ${n} (${op}) needs "text" with the label to click.` };
    if (text.length > 120) return { ok: false, error: `Step ${n} text is too long (120 characters max).` };
    const step: SkillStep = { op: 'clickText', text };
    const btn = buttonOf(o.button);
    if (btn === 'right' || low === 'rightclick') step.button = 'right';
    if (o.double === true || low === 'doubleclick' || low === 'double_click') step.double = true;
    return { ok: true, step };
  }
  if (low === 'clickpoint' || low === 'point') {
    const x = posInt(o.x, 0, 20000);
    const y = posInt(o.y, 0, 20000);
    if (x === null || y === null) return { ok: false, error: `Step ${n} (clickPoint) needs numeric "x" and "y" screen pixels.` };
    const step: SkillStep = { op: 'clickPoint', x, y, button: buttonOf(o.button) };
    if (o.double === true) step.double = true;
    return { ok: true, step };
  }
  if (low === 'type' || low === 'typetext' || low === 'write') {
    const text = typeof o.text === 'string' ? o.text : '';
    if (!text.trim()) return { ok: false, error: `Step ${n} (type) needs non-empty "text".` };
    if (text.length > 4000) return { ok: false, error: `Step ${n} type text is too long (4000 characters max).` };
    return { ok: true, step: { op: 'type', text } };
  }
  if (low === 'keys' || low === 'press' || low === 'key') {
    const keys = str(o.keys ?? o.key);
    if (!keys) return { ok: false, error: `Step ${n} (keys) needs "keys", for example "^s" or "{ENTER}".` };
    if (keys.length > 200 || /[\r\n\t]/.test(keys) || /[^\x20-\x7E]/.test(keys)) {
      return { ok: false, error: `Step ${n} (keys) has an unsupported key string. Use printable SendKeys syntax such as "^s" or "{ENTER}".` };
    }
    return { ok: true, step: { op: 'keys', keys } };
  }
  if (low === 'launch' || low === 'open') {
    const target = str(o.target ?? o.text);
    if (!target || target.length > 300) return { ok: false, error: `Step ${n} (launch) needs "target" (app, folder, site name or URL).` };
    if (!isSafeLaunchTarget(target)) {
      return {
        ok: false,
        error: `Step ${n} (launch) target "${target}" is not allowed. Use a built-in app name, folder, site name, or an http(s) URL. Local paths and other programs are not allowed in skills.`,
      };
    }
    return { ok: true, step: { op: 'launch', target } };
  }
  if (low === 'focus' || low === 'switchto') {
    const target = str(o.target ?? o.text);
    if (!target || target.length > 300) return { ok: false, error: `Step ${n} (focus) needs "target" (window title or app name).` };
    return { ok: true, step: { op: 'focus', target } };
  }
  if (low === 'openurl' || low === 'url') {
    const url = str(o.url ?? o.target);
    if (!/^https?:\/\/\S+$/i.test(url) || url.length > 500) {
      return { ok: false, error: `Step ${n} (openUrl) needs an http:// or https:// URL.` };
    }
    return { ok: true, step: { op: 'openUrl', url } };
  }
  if (low === 'scroll') {
    const amount = posInt(o.amount ?? 3, 1, 50);
    if (amount === null) return { ok: false, error: `Step ${n} (scroll) needs "amount" from 1 to 50.` };
    const horizontal = o.horizontal === true;
    let delta = Number(o.delta ?? -120);
    if (!Number.isFinite(delta)) delta = -120;
    delta = delta < 0 ? -120 : 120;
    return { ok: true, step: { op: 'scroll', delta, amount, horizontal } };
  }
  if (low === 'wait' || low === 'sleep') {
    const ms = posInt(o.ms, 0, 60000);
    if (ms === null) return { ok: false, error: `Step ${n} (wait) needs "ms" from 0 to 60000.` };
    return { ok: true, step: { op: 'wait', ms } };
  }
  if (low === 'verifytext' || low === 'verify' || low === 'check') {
    const text = str(o.text ?? o.target ?? o.query);
    if (!text || text.length > 120) return { ok: false, error: `Step ${n} (verifyText) needs "text" (120 characters max).` };
    return { ok: true, step: { op: 'verifyText', text } };
  }
  if (low === 'say' || low === 'reply') {
    const text = str(o.text);
    if (!text || text.length > 300) return { ok: false, error: `Step ${n} (say) needs non-empty "text" (300 characters max).` };
    return { ok: true, step: { op: 'say', text } };
  }
  return {
    ok: false,
    error: `Step ${n} has an unsupported "op": "${op}". Allowed ops: ${SKILL_OPS.join(', ')}.`,
  };
}

export function parseSkillJson(text: string): ParseSkillResult {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'The skill text is empty.' };
  if (text.length > MAX_SKILL_FILE_CHARS) return { ok: false, error: 'The skill file is too large (300 KB max).' };
  const json = extractJson(text);
  if (!json) return { ok: false, error: 'No JSON object was found. Paste the skill JSON, or a code block that contains it.' };
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch (err) {
    return { ok: false, error: `The skill JSON is not valid: ${err instanceof Error ? err.message : 'parse error'}.` };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: 'The skill must be a JSON object.' };
  const o = data as Record<string, unknown>;
  if (o.schema !== undefined && Number(o.schema) !== SKILL_SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported skill schema "${String(o.schema)}". This version of Parachute reads schema 1.` };
  }
  const name = str(o.name).slice(0, 80);
  if (!name) return { ok: false, error: 'The skill needs a non-empty "name".' };
  const rawId = str(o.id);
  const id = (rawId || makeId(name)).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || makeId(name);
  const now = new Date().toISOString();
  let phrases: string[] = [];
  if (Array.isArray(o.phrases)) {
    phrases = o.phrases.map((p) => str(p)).filter(Boolean);
  } else if (typeof o.phrases === 'string') {
    phrases = o.phrases.split(',').map((p) => p.trim()).filter(Boolean);
  }
  phrases = Array.from(new Set(phrases)).slice(0, 12);
  if (!phrases.length) phrases = [name.toLowerCase()];
  if (phrases.some((p) => p.length > 120)) return { ok: false, error: 'Each voice phrase must be 120 characters or fewer.' };
  if (!Array.isArray(o.steps) || !o.steps.length) return { ok: false, error: 'The skill needs a non-empty "steps" list.' };
  if (o.steps.length > MAX_SKILL_STEPS) return { ok: false, error: `The skill has too many steps (${MAX_SKILL_STEPS} max).` };
  const steps: SkillStep[] = [];
  for (let i = 0; i < o.steps.length; i++) {
    const r = normalizeStep(o.steps[i], i);
    if (!r.ok) return { ok: false, error: r.error };
    steps.push(r.step);
  }
  const srcRaw = str(o.source).toLowerCase();
  const source: SkillSource = srcRaw === 'local' ? 'local' : srcRaw === 'freebuff' ? 'freebuff' : 'imported';
  const description = str(o.description).slice(0, 300) || undefined;
  return {
    ok: true,
    skill: {
      schema: SKILL_SCHEMA_VERSION,
      id,
      name,
      ...(description ? { description } : {}),
      phrases,
      steps,
      createdAt: isoOrNow(o.createdAt, now),
      updatedAt: isoOrNow(o.updatedAt, now),
      source,
    },
  };
}

export function newSkillId(name: string): string {
  return makeId(name);
}

/* ---------------- Matching a spoken phrase to a skill ---------------- */

function lev(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let cur = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const t = prev;
    prev = cur;
    cur = t;
  }
  return prev[b.length];
}

const FILLER_WORDS = new Set([
  'the', 'a', 'an', 'my', 'our', 'your', 'this', 'that', 'it', 'to', 'for', 'of', 'on', 'in',
  'and', 'please', 'now', 'some', 'me',
]);

export function phraseSimilarity(a: string, b: string): number {
  const na = normText(a);
  const nb = normText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const ta = na.split(' ');
  const tb = nb.split(' ');
  // Compare the important words so filler words ("the", "my", "please") are forgiven.
  // A short command like "save" must NOT match a longer skill phrase such as "save my invoice":
  // it covers too little of the phrase, so the built-in command keeps control.
  const ca = ta.filter((t) => !FILLER_WORDS.has(t));
  const cb = tb.filter((t) => !FILLER_WORDS.has(t));
  const wa = ca.length ? ca : ta;
  const wb = cb.length ? cb : tb;
  let overlap = 0;
  const pool = [...wb];
  for (const t of wa) {
    const i = pool.indexOf(t);
    if (i >= 0) {
      overlap++;
      pool.splice(i, 1);
    }
  }
  const dice = (2 * overlap) / (wa.length + wb.length);
  const levSim = 1 - lev(na, nb) / Math.max(na.length, nb.length);
  return Math.max(dice * 0.92, levSim * 0.95);
}

export interface SkillMatch {
  skill: Skill;
  confidence: number;
  phrase: string;
}

export function matchSkill(raw: string, skills: Skill[] | undefined | null): SkillMatch | null {
  if (!skills || !skills.length) return null;
  let best: SkillMatch | null = null;
  for (const skill of skills) {
    for (const phrase of [...skill.phrases, skill.name]) {
      const c = phraseSimilarity(raw, phrase);
      if (!best || c > best.confidence) best = { skill, confidence: c, phrase };
    }
  }
  return best;
}

/* ---------------- Skill to execution steps ---------------- */

function clickVerb(button: SkillButton | undefined, double: boolean | undefined): string {
  if (double) return 'Double-clicked';
  if (button === 'right') return 'Right-clicked';
  return 'Clicked';
}

export function skillStepToStep(step: SkillStep): Step {
  switch (step.op) {
    case 'launch':
      return {
        kind: 'native',
        cmd: { op: 'launch', target: step.target },
        note: `Opening ${step.target}`,
        done: `Opened ${step.target}.`,
      };
    case 'focus':
      return {
        kind: 'native',
        cmd: { op: 'focus', target: step.target },
        note: `Switching to ${step.target}`,
        done: `Switched to ${step.target}.`,
      };
    case 'openUrl':
      return {
        kind: 'native',
        cmd: { op: 'launch', target: step.url },
        note: `Opening ${step.url}`,
        done: `Opened ${step.url}.`,
      };
    case 'clickText':
      return {
        kind: 'screen',
        action: step.double ? 'doubleclick' : step.button === 'right' ? 'rightclick' : 'click',
        query: step.text,
      };
    case 'verifyText':
      return { kind: 'screen', action: 'verify', query: step.text };
    case 'clickPoint':
      return {
        kind: 'native',
        cmd: {
          op: 'click',
          x: step.x,
          y: step.y,
          button: step.button ?? 'left',
          double: step.double === true,
        },
        note: `Clicking at ${step.x}, ${step.y}`,
        done: `${clickVerb(step.button, step.double)} at ${step.x}, ${step.y}.`,
      };
    case 'type':
      return {
        kind: 'native',
        cmd: { op: 'type', text: step.text },
        note: 'Typing',
        done: `Typed ${step.text.length} character${step.text.length === 1 ? '' : 's'}.`,
      };
    case 'keys':
      return {
        kind: 'native',
        cmd: { op: 'keys', keys: step.keys },
        note: 'Pressing keys',
        done: 'Pressed keys.',
      };
    case 'scroll':
      return {
        kind: 'native',
        cmd: { op: 'scroll', delta: step.delta, amount: step.amount, horizontal: step.horizontal === true },
        note: `Scrolling ${step.horizontal ? (step.delta > 0 ? 'right' : 'left') : step.delta > 0 ? 'up' : 'down'}`,
        done: 'Scrolled.',
      };
    case 'wait':
      return { kind: 'wait', ms: step.ms };
    case 'say':
      return { kind: 'say', text: step.text };
    default:
      return { kind: 'say', text: 'Done.' };
  }
}

function gapAfter(step: SkillStep): number {
  if (step.op === 'launch' || step.op === 'openUrl') return 450;
  if (step.op === 'focus') return 320;
  if (step.op === 'clickText' || step.op === 'clickPoint' || step.op === 'type' || step.op === 'keys') return 240;
  if (step.op === 'wait') return 0;
  return 120;
}

export function skillToSteps(skill: Skill): Step[] {
  const out: Step[] = [];
  for (let i = 0; i < skill.steps.length; i++) {
    const raw = skill.steps[i];
    out.push(skillStepToStep(raw));
    if (i < skill.steps.length - 1) {
      const gap = gapAfter(raw);
      if (gap > 0) out.push({ kind: 'wait', ms: gap });
    }
  }
  return out;
}

